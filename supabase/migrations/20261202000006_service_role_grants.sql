-- =============================================================================
-- Permisos explícitos para service_role (solo servidor).
-- Los proyectos nuevos de Supabase en la nube no otorgan permisos de tabla por defecto,
-- a diferencia del entorno local. Sin esto, el servidor no puede leer las imágenes
-- para el análisis ni procesar notificaciones. service_role nunca se expone al navegador.
-- La inmutabilidad (resultado de IA, auditoría, revisiones) la siguen garantizando los triggers.
-- =============================================================================
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
