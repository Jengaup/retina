# Notificaciones

La capa está desacoplada en `src/lib/notifications/`:

- `templates.ts`: plantillas en español e inglés. Las plantillas **externas** (`EXTERNAL_TEMPLATES`) solo incluyen fecha, lugar, teléfono de la clínica y nombre de la organización. `assertSafeExternalMessage` bloquea los mensajes que contienen términos clínicos (resultado, retinopatía, diagnóstico, positivo, etc.).
- `providers.ts`: la interfaz `NotificationProvider`, el `MockNotificationProvider` (el único activo) y la estructura de los adaptadores `SmsProviderAdapter`, `WhatsAppProviderAdapter` y `EmailProviderAdapter`, que lanzan "no implementado".
- `dispatcher.ts`: procesa la cola `notifications` (estado `queued`) y marca cada mensaje como `simulated_sent`, `failed` o `blocked`.

## Reglas

- **Nunca** se incluyen diagnósticos, resultados, imágenes ni nombres de especialidad en SMS, WhatsApp o correo. El lugar de la cita se indica con la dirección, no con el nombre del proveedor de oftalmología.
- Los recordatorios al paciente solo se crean si aceptó recordatorios en el consentimiento (`accepts_reminders`). Si no, la notificación queda `blocked`. También se bloquea si el paciente no tiene teléfono o si el mensaje contiene términos clínicos.
- Las notificaciones al personal son internas (`channel = internal`) y se ven en la aplicación.
- El MVP no envía mensajes reales.

## Eventos que generan notificaciones

| Evento | Destinatario | Canal |
|---|---|---|
| Resultado positivo | Coordinadores y revisores | Interno |
| Resultado no evaluable | Coordinadores | Interno |
| Resultado no referible | Revisores | Interno |
| Revisión con referido | Coordinadores | Interno |
| Cita marcada como no asistida | Coordinadores | Interno |
| Cita programada | Paciente (si aceptó) | Según método preferido; envío simulado |

## Para activar un canal real

1. Contrato y BAA con el proveedor; plantillas aprobadas (WhatsApp exige plantillas preaprobadas).
2. Credenciales solo en variables de entorno del servidor.
3. Implementar `send()` en el adaptador correspondiente, con idempotencia y sin registrar el número completo.
4. Revisión legal de las plantillas y opción de baja.
