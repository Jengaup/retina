# Arquitectura

## Diagrama general

```mermaid
flowchart LR
  subgraph Dispositivo["Teléfono / tableta (PWA)"]
    UI["Next.js (React 19)<br/>Interfaz en español, móvil primero"]
    SW["Service worker<br/>solo recursos estáticos y /offline"]
  end

  subgraph Vercel["Servidor Next.js (Vercel)"]
    MW["Middleware<br/>sesión, no-store, 401/redirect"]
    SA["Server actions y rutas API<br/>validación con Zod"]
    IMG["Limpieza de imágenes<br/>firma de bytes, EXIF, SHA-256"]
    ORCH["Orquestador de análisis<br/>idempotencia y reintentos"]
    PROV["RetinalAIProvider"]
    MOCK["MockRetinalAIProvider<br/>(simulado, determinista)"]
    REAL["Adaptador de proveedor autorizado por la FDA<br/>(estructura, sin implementar)"]
    NOTIF["Despachador de notificaciones<br/>proveedor simulado"]
  end

  subgraph Supabase
    AUTH["Auth<br/>contraseña, invitación, recuperación"]
    DB[("PostgreSQL<br/>RLS + RPC SECURITY DEFINER<br/>máquina de estados y auditoría")]
    ST[("Storage<br/>bucket privado retinal-images")]
  end

  UI -->|HTTPS + cookie de sesión| MW --> SA
  SA -->|cliente del usuario: RLS| DB
  SA --> IMG -->|cliente del usuario: política de inserción| ST
  SA --> ORCH --> PROV
  PROV --> MOCK
  PROV -.-> REAL
  ORCH -->|service role: record_ai_result| DB
  SA -->|URL firmada de 60 s| UI
  NOTIF --> DB
  UI --> AUTH
  SW -. nunca guarda API ni PHI .- UI
```

### Decisiones clave

| Tema | Decisión |
|---|---|
| Aislamiento | Todas las tablas clínicas llevan `organization_id`. Las FK compuestas `(id, organization_id)` impiden referencias entre organizaciones. Las políticas RLS usan funciones `private.*` con `SECURITY DEFINER`. |
| Cambios de estado | Solo pasan por RPC (`create_screening`, `request_analysis`, `submit_clinical_review`…) que validan rol, estado y organización. El trigger `screening_status_guard` impide saltos no permitidos aunque se intente un `UPDATE` directo. |
| Resultado de IA | La tabla `ai_assessments` solo admite inserción, y solo `service_role` puede hacerla mediante `record_ai_result`. Un trigger `prevent_modification` bloquea `UPDATE`/`DELETE`, incluso con service role. |
| Revisión clínica | Va en `clinical_reviews`, separada e inmutable, y referencia el `ai_assessment_id` revisado. |
| Auditoría | Los triggers registran inserciones y cambios en 17 tablas. Solo guardan valores de columnas no sensibles; el resto se marca como "[modificado]". `log_sensitive_access` registra las lecturas de imágenes, las vistas de paciente, las exportaciones y las descargas. La tabla es inmutable y solo la lee el administrador. |
| Imágenes | Bucket privado. La ruta es `{org}/{estudio}/{ojo}-{uuid}.{ext}`. Se valida la firma de bytes, el tamaño, la resolución y la orientación. Se quitan EXIF y XMP sin recomprimir y se calcula SHA-256. Las imágenes se consultan solo a través de `/api/images/:id`, que audita el acceso y redirige a una URL firmada de 60 s. Ningún rol tiene políticas de `update` ni `delete`. |
| Idempotencia | El cliente genera una clave UUID por envío y la reutiliza en reintentos. `request_analysis` bloquea la fila (`FOR UPDATE`) y rechaza claves repetidas. `ai_assessments.idempotency_key` es único. |
| Secretos | Solo en variables de entorno del servidor. `integration_configs` guarda configuración no secreta y el *nombre* de la variable de entorno; una restricción `CHECK` rechaza claves con aspecto de secreto. |
| Conectividad | Hay indicador en línea/sin conexión, los botones se desactivan sin conexión, la carga muestra progreso y se reintenta hasta 3 veces, y existe la clave de idempotencia. **No hay modo offline con PHI**: se desactivó de forma explícita porque el MVP no puede cifrar almacenamiento local con garantías. |
| i18n | Interfaz en español. Hay diccionario `es`/`en` en `src/lib/i18n` y consentimiento bilingüe. |

## Flujo de cernimiento

```mermaid
stateDiagram-v2
  [*] --> draft: create_screening
  draft --> consent_pending: confirmar identidad
  draft --> cancelled
  consent_pending --> images_pending: record_consent
  consent_pending --> cancelled
  images_pending --> ready_for_analysis: ambos ojos cargados
  images_pending --> cancelled
  ready_for_analysis --> analysis_in_progress: request_analysis (idempotente)
  ready_for_analysis --> images_pending: reemplazar imagen
  ready_for_analysis --> cancelled
  analysis_in_progress --> result_available: record_ai_result
  analysis_in_progress --> analysis_failed: error / tiempo agotado
  analysis_failed --> analysis_in_progress: reintento
  analysis_failed --> images_pending: repetir imágenes
  analysis_failed --> cancelled
  result_available --> clinical_review_pending: automático
  clinical_review_pending --> completed: revisor - no requiere referido
  clinical_review_pending --> referral_required: revisor - referir
  clinical_review_pending --> images_pending: no evaluable - repetir
  referral_required --> follow_up_in_progress: contacto con paciente
  follow_up_in_progress --> completed: evaluación completada o cierre justificado
  completed --> [*]
  cancelled --> [*]
```

```mermaid
sequenceDiagram
  actor T as Técnico/Coordinador
  participant App as Next.js
  participant DB as Supabase (RLS/RPC)
  participant ST as Storage privado
  participant AI as RetinalAIProvider
  actor R as Revisor clínico
  actor C as Coordinador

  T->>App: Buscar/crear paciente
  App->>DB: find_possible_duplicates (no combina)
  T->>App: Consentimiento + iniciar estudio
  App->>DB: create_screening, confirm_screening_identity, record_consent
  T->>App: Imagen OD y OI
  App->>App: valida, quita EXIF, SHA-256
  App->>ST: upload (ruta org/estudio)
  App->>DB: register_eye_image
  T->>App: Enviar a análisis (clave idempotente)
  App->>DB: request_analysis
  App->>AI: submitStudy (solo imágenes + id pseudónimo)
  AI-->>App: resultado
  App->>DB: record_ai_result (service role)
  DB->>DB: positivo => referido + notificación interna
  R->>App: Revisión clínica
  App->>DB: submit_clinical_review (tabla separada)
  C->>App: Contacto, cita, completar
  App->>DB: log_follow_up_attempt, schedule_appointment, complete_referral
```

## Modelo de datos

Hay 20 tablas requeridas más `screening_status_transitions`. Todas usan UUID, `created_at`/`updated_at` y `organization_id`. Las que lo necesitan tienen borrado lógico (`deleted_at`).

```mermaid
erDiagram
  organizations ||--o{ locations : tiene
  organizations ||--o{ organization_members : tiene
  profiles ||--o{ organization_members : es
  organizations ||--o{ patients : posee
  patients ||--o{ patient_contacts : tiene
  patients ||--o{ consents : firma
  screening_events ||--o{ screening_assignments : incluye
  patients ||--o{ screening_assignments : asignado
  patients ||--o{ screenings : tiene
  consents ||--o{ screenings : autoriza
  screenings ||--o{ eye_images : contiene
  screenings ||--o{ ai_assessments : "resultado (inmutable)"
  ai_assessments ||--o{ clinical_reviews : revisado_por
  screenings ||--o{ screening_status_transitions : historial
  screenings ||--o{ referrals : genera
  referral_providers ||--o{ referrals : recibe
  referrals ||--o{ follow_up_attempts : tiene
  referrals ||--o{ appointments : tiene
  organizations ||--o{ notifications : emite
  organizations ||--o{ audit_events : registra
  organizations ||--o{ integration_configs : configura
```

## Roles

| Permiso | Admin | Coordinador | Técnico | Revisor |
|---|:-:|:-:|:-:|:-:|
| Ver pacientes | todos | todos | solo asignados | todos |
| Crear/editar pacientes | sí | sí | no | no |
| Consentimiento, captura y análisis | sí | sí | sí (asignados) | no |
| Revisión clínica | no | no | no | **sí** |
| Referidos y seguimiento | sí | sí | no | lectura |
| Reportes y CSV | sí | sí | no | métricas |
| Auditoría, usuarios, integraciones | **sí** | no | no | no |

La interfaz oculta lo que el rol no permite y la base de datos lo impide de todos modos (RLS y RPC).

## Pruebas

| # | Escenario obligatorio | Dónde |
|---|---|---|
| 1 | Aislamiento entre organizaciones | `tests/integration/security.test.ts` (1) · E2E "aislamiento por organización" |
| 2 | Restricciones por rol | `security.test.ts` (2) · `tests/unit/permissions.test.ts` · E2E "el técnico no accede…" |
| 3 | Posibles duplicados | `security.test.ts` (3) · E2E "duplicados" |
| 4 | Consentimiento | `security.test.ts` (4) · E2E flujo completo |
| 5 | Carga de ambos ojos | `workflow.test.ts` (5) · E2E flujo completo |
| 6 | Archivos inválidos | `tests/unit/sanitize.test.ts` · `workflow.test.ts` (6) · E2E flujo completo |
| 7 | Envío idempotente | `workflow.test.ts` (7) · `mock-provider.test.ts` |
| 8 | Positivo genera seguimiento | `workflow.test.ts` (8) |
| 9 | No evaluable solicita repetición | `workflow.test.ts` (9) · E2E "resultado no evaluable" |
| 10 | Resultado de IA inmutable | `workflow.test.ts` (10–11) |
| 11 | Revisión clínica separada | `workflow.test.ts` (10–11) · E2E flujo completo |
| 12 | Referido y seguimiento | `workflow.test.ts` (12) · E2E flujo completo |
| 13 | Auditoría | `workflow.test.ts` (13) · E2E "auditoría" |
| 14 | Sin acceso público a imágenes | `security.test.ts` (14) · E2E "auditoría" (URL firmada) |
| 15 | Flujo móvil completo | E2E "flujo móvil completo" (Pixel 7) |
| 16 | Recuperación ante falla del proveedor | `workflow.test.ts` (16) · E2E "error del proveedor" |
