# Controles pendientes antes de usar datos reales

El MVP está **preparado para implementar controles de privacidad y seguridad**. No debe usarse con pacientes reales hasta completar, como mínimo, lo siguiente. Esta lista no es una certificación ni una opinión legal.

## Legal, regulatorio y contractual

- [ ] Evaluación legal sobre HIPAA, la Ley HITECH y la legislación de Puerto Rico aplicable (incluida la notificación de brechas).
- [ ] BAA firmado con cada proveedor que procese PHI: hospedaje de base de datos y Storage, Vercel u otro hosting, correo o SMS, y proveedor de IA.
- [ ] Contrato con un proveedor de IA **autorizado por la FDA** para cernimiento de retinopatía diabética, con su documentación oficial, indicaciones de uso, cámaras compatibles y requisitos de calidad.
- [ ] Revisión por profesionales de salud del texto de consentimiento (español e inglés), del lenguaje de resultados, de los criterios de prioridad de referido y de las plantillas de notificación.
- [ ] Política de retención y destrucción aprobada. Hoy `image_retention_days` y `retention_until` se registran, pero **no existe un proceso automático de eliminación**.
- [ ] Análisis de riesgo de seguridad formal (HIPAA Security Rule) y políticas y procedimientos escritos.

## Validación clínica y técnica

- [ ] Validación clínica en el entorno real: cámara, población y flujo de trabajo. Medir tasas de no evaluables y tiempos de referido.
- [ ] Implementar y probar el adaptador real (`src/lib/ai/authorized-provider-adapter.ts`) contra el entorno de pruebas del proveedor.
- [ ] Verificar que las imágenes enviadas cumplan los requisitos del proveedor (formato, resolución, campos).
- [ ] Pruebas de accesibilidad con usuarios reales y lectores de pantalla (WCAG 2.2 AA).

## Identidad y acceso

- [ ] MFA obligatoria para todos los roles (Supabase Auth admite TOTP).
- [ ] Bloqueo o limitación por intentos fallidos y límite de tasa en las rutas API.
- [ ] SSO o SAML con el directorio de la organización, si aplica.
- [ ] Proceso de altas y bajas de usuarios con revisión periódica de accesos.
- [ ] Tiempo de vida de sesión y de tokens configurado en producción. Hoy hay cierre por inactividad en el cliente y JWT por defecto de Supabase.

## Infraestructura y datos

- [ ] Proyecto de Supabase de producción con plan y región aptos para BAA, backups cifrados, PITR y prueba de restauración.
- [ ] Cifrado en reposo y en tránsito confirmado por el proveedor; TLS 1.2 o superior; HSTS.
- [ ] Encabezados de seguridad: CSP estricta, `frame-ancestors`, `Referrer-Policy` y `Permissions-Policy`.
- [ ] Rotación de la service role key y gestión de secretos (Vercel encrypted env o gestor de secretos).
- [ ] Separar la auditoría en almacenamiento inmutable externo (WORM) con alertas.
- [ ] Monitoreo, alertas y registro centralizado **sin PHI** en los logs.
- [ ] Verificar el SHA-256 de las imágenes al leerlas y periódicamente.
- [ ] Escaneo antimalware de archivos cargados.
- [ ] Revisión del texto incrustado en píxeles por algunas cámaras (nombre, fecha) y su eliminación si aplica.

## Dispositivos y operación en campo

- [ ] Gestión de dispositivos (MDM): cifrado, bloqueo de pantalla y borrado remoto.
- [ ] Si se requiere operación sin conexión: diseño de almacenamiento cifrado con claves gestionadas, sincronización y borrado. **Hoy está desactivado a propósito.**
- [ ] Capacitación del personal en privacidad, consentimiento y manejo de incidentes.

## Notificaciones

- [ ] Proveedor real de SMS, WhatsApp o correo con BAA, consentimiento específico para recordatorios y opción de baja.
- [ ] Revisión legal de las plantillas (no deben revelar condición médica).

## Pruebas adicionales

- [ ] Prueba de penetración externa y revisión de las políticas RLS por terceros.
- [ ] Pruebas de carga con conexiones lentas reales.
- [ ] Plan de respuesta a incidentes y ejercicio de simulación.
