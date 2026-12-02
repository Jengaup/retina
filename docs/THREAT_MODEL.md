# Modelo de amenazas básico (STRIDE)

Alcance: MVP con Next.js en Vercel y Supabase. Activos principales: identidad de pacientes, imágenes de retina, resultados y decisiones clínicas, historial de auditoría y credenciales de integración.

## Límites de confianza

1. Navegador ↔ servidor Next.js: Internet, posiblemente redes móviles rurales o Wi-Fi compartido.
2. Servidor ↔ Supabase: clave de usuario (RLS) o service role (solo servidor).
3. Servidor ↔ proveedor de IA externo: futuro, requiere contrato y BAA.
4. Personal ↔ paciente: identidad y consentimiento en persona.

## Amenazas y mitigaciones

| Categoría | Amenaza | Mitigación en el MVP | Riesgo residual |
|---|---|---|---|
| Suplantación | Robo de credenciales del personal | Contraseña de al menos 10 caracteres, registro público desactivado, alta por invitación, cierre por inactividad (30 min), cierre de sesión | Falta MFA y bloqueo por intentos (ver controles pendientes) |
| Suplantación | Paciente equivocado | Confirmación explícita de identidad antes de capturar; detección de duplicados | Error humano; no hay verificación con identificación oficial |
| Manipulación | Alterar el resultado de IA | Inserción solo por service role; trigger que bloquea UPDATE/DELETE; respuesta original en `raw_response` | Un superusuario de la BD puede desactivar triggers |
| Manipulación | Saltar pasos clínicos | Máquina de estados en BD; RPC con validación de rol y estado; FK compuestas | — |
| Manipulación | Reemplazo de imágenes | Sin políticas update/delete en Storage; SHA-256 registrado; reemplazo = nueva fila y la anterior queda no vigente | No se verifica el hash al leer (pendiente) |
| Repudio | Negar una acción | Auditoría inmutable con actor, fecha y entidad; historial de transiciones | Los registros viven en la misma BD; falta exportarlos a almacenamiento WORM |
| Divulgación | Acceso entre organizaciones | RLS en todas las tablas; pruebas automatizadas de aislamiento | Errores futuros en políticas; requiere revisión en cada migración |
| Divulgación | URL de imagen filtrada | Bucket privado; URL firmada de 60 s; acceso auditado; `Cache-Control: no-store` | La URL es válida durante 60 s si se comparte |
| Divulgación | PHI en el dispositivo | Sin PHI en localStorage; el SW no guarda API ni páginas; previsualizaciones con `revokeObjectURL`; sessionStorage guarda solo la clave de idempotencia | Caché del navegador o capturas de pantalla; dispositivos sin MDM |
| Divulgación | PHI en SMS/WhatsApp | Plantillas sin datos clínicos; `assertSafeExternalMessage` bloquea términos clínicos; solo proveedor simulado | Revisión legal de plantillas reales |
| Divulgación | Metadatos en imágenes | Se quitan EXIF, XMP, IPTC, comentarios y texto PNG; nombre de archivo original descartado | Datos incrustados en píxeles (p. ej. texto quemado por la cámara) |
| Divulgación | Envío de identidad al proveedor de IA | Solo imágenes e identificador pseudónimo del estudio | Depende del contrato del proveedor |
| Divulgación | Secretos en el navegador | Service role solo en el servidor (`server-only`); `integration_configs` rechaza claves con aspecto de secreto | Configuración incorrecta en Vercel |
| Divulgación | Fórmulas en CSV | Neutralización de `= + - @`; reportes agregados sin identificadores | — |
| Denegación de servicio | Archivos enormes o maliciosos | Límite de 15 MB en cliente, servidor y bucket; validación por firma de bytes; tipos permitidos solo JPEG y PNG | Falta límite de tasa por usuario |
| Denegación de servicio | Proveedor de IA caído | Estado `analysis_failed`, reintento idempotente y recuperación de análisis abandonados (>5 min) | — |
| Elevación de privilegios | Cambiar el propio rol | Solo el admin vía RPC; no puede degradarse a sí mismo; actualización de columnas restringida | — |
| Elevación de privilegios | Inyección SQL | Consultas parametrizadas (PostgREST/RPC); `search_path = ''` en funciones `SECURITY DEFINER` | — |
| Elevación de privilegios | XSS | React escapa contenido; sin `dangerouslySetInnerHTML` con datos del usuario | Falta CSP estricta |
