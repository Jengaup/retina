# Integración de un proveedor de IA de retina

El MVP **no** usa modelos de lenguaje generales para interpretar imágenes. El análisis pasa por la interfaz `RetinalAIProvider` (`src/lib/ai/types.ts`):

```ts
interface RetinalAIProvider {
  submitStudy(input: SubmitRetinalStudyInput): Promise<ProviderSubmission>;
  getResult(externalStudyId: string): Promise<ProviderResult>;
  validateConfiguration(): Promise<ValidationResult>;
}
```

## Implementaciones

| Clase | Estado | Uso |
|---|---|---|
| `MockRetinalAIProvider` (`src/lib/ai/mock-provider.ts`) | Funcional | Desarrollo, demostración y pruebas. Todo resultado lleva `isSimulated: true` y la interfaz muestra "SIMULADO". |
| `AuthorizedRetinalAIProviderAdapter` (`src/lib/ai/authorized-provider-adapter.ts`) | Solo estructura | Punto de conexión para un sistema autorizado por la FDA. Lanza "no implementado". |

### Comportamiento del simulado

- **Determinista:** sin escenario explícito, el resultado depende del `sha256(studyReference) % 10`: 0–5 no referible, 6–7 referible, 8 amenaza la visión y 9 no evaluable. Una imagen con brillo medio menor de 25 se marca como no evaluable.
- **Escenarios** (selector visible solo con el proveedor simulado): `no_referable`, `referable`, `vision_threatening`, `ungradable`, `provider_error` (error reintentable) y `timeout` (queda pendiente).
- Simula la latencia con `MOCK_AI_LATENCY_MS` y respeta la clave de idempotencia.

## Orquestación (`src/lib/ai/analysis-service.ts`)

1. `request_analysis` con la sesión del usuario valida el rol, el estado, las dos imágenes, el consentimiento vigente y la clave de idempotencia.
2. El servidor descarga las imágenes con service role y las envía con un **identificador pseudónimo** (el UUID del estudio). Nunca envía nombre, expediente ni fecha de nacimiento.
3. Consulta el resultado cada 500 ms, hasta 15 s.
4. `record_ai_result` (solo service role) guarda la respuesta original (`raw_response`) y la normalizada: resultado global, resultado y calidad por ojo, fecha, proveedor, versión del modelo, identificador externo, limitaciones, recomendación operativa e indicador de simulación.
5. Ante un error o tiempo agotado llama a `record_ai_failure`, que deja el estudio en `analysis_failed` para reintentar.

Resultados normalizados: `no_referable_dr_detected`, `referable_dr_detected`, `vision_threatening_dr_suspected`, `ungradable` y `analysis_error`.

## Pasos para conectar un proveedor real

1. Firmar el contrato de servicio y el **BAA** con el proveedor.
2. Obtener su **documentación oficial**: autenticación, formatos, códigos de resultado y de error, webhooks y entorno de pruebas. Este repositorio no incluye endpoints ni formatos de ningún fabricante y no deben inventarse.
3. Confirmar la autorización FDA vigente, el uso indicado y las cámaras compatibles. Registrar la cámara en el estudio (`camera_model` y `camera_serial`).
4. Configurar en el servidor (nunca con `NEXT_PUBLIC_`):
   - `RETINAL_AI_PROVIDER=fda_authorized`
   - `RETINAL_AI_BASE_URL=<según el proveedor>`
   - La credencial en la variable que indique `integration_configs.secret_env_var` (por ejemplo `RETINAL_AI_API_KEY`).
5. Implementar `submitStudy`, `getResult` y `validateConfiguration` en el adaptador:
   - Enviar `idempotencyKey` como indique el proveedor.
   - Mapear los códigos del proveedor a `ProviderResult`. Lo desconocido se trata como `analysis_error`, nunca como negativo.
   - Distinguir los errores reintentables (`ProviderError(..., true)`).
   - Si el proveedor usa webhooks, verificar la firma y llamar a `record_ai_result` desde una ruta del servidor.
6. Registrar el proveedor en `src/lib/ai/registry.ts` y habilitarlo en `integration_configs` (Administración → Integraciones → Validar).
7. Validar con los estudios de prueba del proveedor y documentar la validación clínica local antes de usar pacientes reales.
