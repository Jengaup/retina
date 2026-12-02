# RetinaRural PR (MVP de demostración)

Plataforma móvil y web para coordinar cernimientos de retinopatía diabética asistidos por IA en clínicas primarias, centros comunitarios y comunidades rurales de Puerto Rico. Cubre paciente, consentimiento, captura de imágenes, análisis, revisión clínica, referido y seguimiento.

> **Aviso.** Esto es un MVP. No lo use con pacientes reales hasta completar la validación clínica, regulatoria, contractual y de seguridad. La herramienta sirve para cernimiento, coordinación y seguimiento. **No emite diagnósticos.** El sistema está *preparado para implementar controles de privacidad y seguridad*, sujeto a configuración, contratos BAA, evaluación legal y validación técnica. Estar preparado no lo hace cumplir con HIPAA.

**¿Solo quieres verla en la web, sin instalar nada?** Sigue la guía [docs/PUBLICAR_EN_LA_WEB.md](docs/PUBLICAR_EN_LA_WEB.md) (Supabase y Vercel, desde el navegador).

## Contenido

- [Requisitos](#requisitos)
- [Instalación local](#instalación-local)
- [Credenciales de demostración](#credenciales-de-demostración)
- [Comandos](#comandos)
- [Pruebas](#pruebas)
- [Despliegue en Vercel](#despliegue-en-vercel)
- Documentación: [arquitectura](docs/ARCHITECTURE.md) · [modelo de amenazas](docs/THREAT_MODEL.md) · [controles pendientes](docs/PENDING_CONTROLS.md) · [proveedor de IA](docs/AI_PROVIDER_INTEGRATION.md) · [notificaciones](docs/NOTIFICATIONS.md)

## Stack

Next.js 15 (App Router) · TypeScript estricto · React 19 · Tailwind CSS 4 · componentes estilo shadcn/ui · Supabase (PostgreSQL, Auth, Storage, RLS) · Zod · React Hook Form · Vitest · Playwright · PWA.

## Requisitos

- Node.js 20 o más reciente (probado con 22).
- Docker en ejecución (para Supabase local).
- Supabase CLI. Viene como dependencia de desarrollo; se usa con `npx supabase`.

## Instalación local

```bash
npm install
```

```bash
npx supabase start
```

Si su red bloquea `public.ecr.aws`, use Docker Hub como registro:

```bash
SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io npx supabase start
```

Copie las variables y complete las claves con lo que muestra `npx supabase status`:

```bash
cp .env.example .env.local
```

- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: valor `PUBLISHABLE_KEY` (o `ANON_KEY`).
- `SUPABASE_SERVICE_ROLE_KEY`: valor `SERVICE_ROLE_KEY`. Solo se usa en el servidor.

Aplique las migraciones, cargue los datos ficticios y suba las imágenes sintéticas al bucket privado:

```bash
npm run db:reset
```

Inicie la aplicación:

```bash
npm run dev
```

Abra http://localhost:3000. En un teléfono de la misma red use la IP de su computadora. El service worker solo se registra en producción (`npm run build && npm start`).

## Credenciales de demostración

Todas las cuentas usan la contraseña **`RetinaDemo2026!`**. Los datos son ficticios. Con `NEXT_PUBLIC_DEMO_MODE=true`, la pantalla de inicio de sesión muestra botones para entrar con cada cuenta.

| Organización | Rol | Correo |
|---|---|---|
| Red Demo Salud Montaña (DEMO) | Administrador | admin@montana.demo.test |
| Red Demo Salud Montaña (DEMO) | Coordinadora clínica | coordinadora@montana.demo.test |
| Red Demo Salud Montaña (DEMO) | Técnico de cernimiento | tecnico@montana.demo.test |
| Red Demo Salud Montaña (DEMO) | Técnico de cernimiento | tecnico2@montana.demo.test |
| Red Demo Salud Montaña (DEMO) | Revisor clínico | revisor@montana.demo.test |
| Centro Demo Costa Sur (DEMO) | Administrador | admin@costasur.demo.test |
| Centro Demo Costa Sur (DEMO) | Coordinador clínico | coordinador@costasur.demo.test |
| Centro Demo Costa Sur (DEMO) | Técnico de cernimiento | tecnico@costasur.demo.test |
| Centro Demo Costa Sur (DEMO) | Revisor clínico | revisor@costasur.demo.test |

Datos de la semilla: 2 organizaciones, 3 ubicaciones (Utuado, Jayuya, Ponce), 30 pacientes ficticios, 4 jornadas, estudios en los 12 estados, resultados simulados de todo tipo, referidos pendientes, completados y cerrados, y 34 imágenes sintéticas. En `public/demo-images/` hay imágenes de prueba, tanto válidas como inválidas, para la carga manual.

Los correos de invitación y de recuperación de cuenta llegan a Mailpit: http://127.0.0.1:54324.

### Recorrido sugerido

1. Entre como **coordinadora**. Vaya a Pacientes y luego a Nuevo. Escriba "Ana Colón Ejemplo" con fecha 1953-04-06 y verá la advertencia de posible duplicado.
2. Registre un paciente nuevo y pulse **Iniciar cernimiento**. Confirme la identidad, registre el consentimiento y cargue `fondo-od-demo.jpg` y `fondo-oi-demo.jpg`.
3. Elija el escenario simulado "Referible" y pulse **Enviar a análisis**. Verá el resultado normalizado con proveedor, versión, fecha y limitaciones. El sistema crea un referido pendiente.
4. Entre como **revisor**, abra el estudio y registre la revisión, que se guarda aparte del resultado de IA.
5. Vuelva como **coordinadora**. Asigne un proveedor, registre un intento de contacto y una cita, marque la cita como completada y cierre la evaluación.
6. Entre como **administrador** y revise Auditoría y Reportes, incluida la exportación CSV.
7. Entre como **admin@costasur** y abra la URL de un paciente de Montaña. Recibirá "Registro no encontrado".

## Comandos

| Comando | Descripción |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm start` | Compilación y servidor de producción |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript (`tsc --noEmit`) |
| `npm run test:unit` | Pruebas unitarias (no requieren Supabase) |
| `npm run test:integration` | Pruebas contra Supabase local: RLS, flujos y almacenamiento |
| `npm test` | Unitarias e integración |
| `npm run test:e2e` | Playwright en un teléfono emulado (Pixel 7). Requiere `npm run build` |
| `npm run db:reset` | Recrea la base de datos, aplica la semilla y sube las imágenes |
| `npm run db:types` | Regenera `src/lib/supabase/database.types.ts` |
| `npm run demo:images` | Regenera las imágenes sintéticas de demostración |

## Pruebas

```bash
npm run db:reset
```

```bash
npm run lint && npm run typecheck && npm test
```

```bash
npm run build && npm run test:e2e
```

Las pruebas de integración y E2E crean pacientes nuevos y no dependen del orden. Aun así, para resultados reproducibles conviene ejecutar `npm run db:reset` antes. La tabla de cobertura de los 16 escenarios obligatorios está en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#pruebas).

## Despliegue en Vercel

1. Cree un proyecto de Supabase en una región y con un plan que permitan firmar un BAA, si lo requiere. Aplique las migraciones con `npx supabase link` y `npx supabase db push`. **No cargue `seed.sql` en producción.**
2. En Vercel defina `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (solo servidor), `NEXT_PUBLIC_SITE_URL` y `NEXT_PUBLIC_DEMO_MODE=false`.
3. En Supabase Auth, configure las URL de redirección `https://<dominio>/auth/callback` y `/auth/confirm`, y el SMTP propio.
4. Revise [docs/PENDING_CONTROLS.md](docs/PENDING_CONTROLS.md) antes de usar datos reales.

## Estructura

```
src/app/            Rutas (App Router). (app)/ = área autenticada; api/ = rutas del servidor
src/components/     Interfaz (ui/ = componentes base accesibles)
src/lib/ai/         Interfaz RetinalAIProvider, MockRetinalAIProvider, adaptador autorizado y orquestación
src/lib/images/     Validación, limpieza de metadatos y checksum
src/lib/domain/     Máquina de estados, permisos, esquemas Zod y etiquetas
src/lib/notifications/  Plantillas, proveedor simulado y adaptadores futuros
supabase/migrations/    Esquema, RLS, flujo (RPC), Storage y reportes
supabase/seed.sql       Datos ficticios
tests/unit | integration | e2e
docs/               Arquitectura, amenazas, controles pendientes e integraciones
```
