-- RetinaRural PR · Almacenamiento privado de imágenes de retina
-- Ruta obligatoria: {organization_id}/{screening_id}/{archivo}

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('retinal-images', 'retinal-images', false, 15728640, array['image/jpeg', 'image/png'])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.try_uuid(p text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;

create or replace function private.can_upload_retinal_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.screenings s
    where s.id = private.try_uuid((storage.foldername(p_name))[2])
      and s.organization_id = private.try_uuid((storage.foldername(p_name))[1])
      and s.deleted_at is null
      and s.status in ('images_pending', 'ready_for_analysis')
      and private.has_role(s.organization_id, '{org_admin,coordinator,technician}')
      and private.can_view_patient(s.patient_id, s.organization_id)
  )
$$;

create or replace function private.can_read_retinal_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.screenings s
    where s.id = private.try_uuid((storage.foldername(p_name))[2])
      and s.organization_id = private.try_uuid((storage.foldername(p_name))[1])
      and s.deleted_at is null
      and private.can_view_patient(s.patient_id, s.organization_id)
  )
$$;

grant execute on function private.try_uuid(text) to authenticated, service_role;
grant execute on function private.can_upload_retinal_object(text) to authenticated, service_role;
grant execute on function private.can_read_retinal_object(text) to authenticated, service_role;

create policy retinal_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'retinal-images' and private.can_upload_retinal_object(name));

create policy retinal_images_select on storage.objects for select to authenticated
  using (bucket_id = 'retinal-images' and private.can_read_retinal_object(name));

-- No se crean políticas de UPDATE ni DELETE: los archivos no se sobrescriben ni se borran desde la aplicación.
