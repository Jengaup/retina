-- RetinaRural PR · Seguridad: helpers de rol, auditoría, inmutabilidad y Row Level Security

-- ---------------------------------------------------------------------------
-- Helpers de pertenencia y rol (SECURITY DEFINER para evitar recursión en RLS)
-- ---------------------------------------------------------------------------
create or replace function private.user_role(p_org uuid)
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id and o.deleted_at is null
  where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.active
$$;

create or replace function private.has_role(p_org uuid, p_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce(private.user_role(p_org) = any (p_roles), false) $$;

create or replace function private.is_member(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.user_role(p_org) is not null $$;

-- El técnico solo ve pacientes asignados a él o estudios que él opera.
create or replace function private.technician_sees_patient(p_patient uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.screening_assignments a
    where a.patient_id = p_patient and a.technician_id = (select auth.uid()) and a.status <> 'cancelled'
  ) or exists (
    select 1 from public.screenings s
    where s.patient_id = p_patient and s.operator_id = (select auth.uid()) and s.deleted_at is null
  )
$$;

create or replace function private.can_view_patient(p_patient uuid, p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case private.user_role(p_org)
    when 'org_admin' then true
    when 'coordinator' then true
    when 'reviewer' then true
    when 'technician' then private.technician_sees_patient(p_patient)
    else false
  end
$$;

create or replace function private.can_view_screening(p_screening uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.screenings s
    where s.id = p_screening and s.deleted_at is null
      and private.can_view_patient(s.patient_id, s.organization_id)
  )
$$;

grant execute on all functions in schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Auditoría
-- ---------------------------------------------------------------------------
create or replace function private.log_audit(
  p_org uuid, p_action text, p_entity_type text, p_entity_id text, p_details jsonb default '{}'::jsonb
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_events (organization_id, actor_id, action, entity_type, entity_id, details)
  values (p_org, (select auth.uid()), p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

-- Columnas cuyo valor puede registrarse en la auditoría (no contienen PHI libre).
create or replace function private.audit_value_allowed(p_col text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_col = any (array[
    'status','role','active','priority','decision','deleted_at','enabled','provider_key',
    'referral_provider_id','technician_id','is_current','overall_result','specialist_evaluation_completed',
    'kind','event_date','scheduled_for','analysis_attempts','location_id','screening_event_id'
  ])
$$;

create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else null end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else null end;
  v_row jsonb := coalesce(v_new, v_old);
  v_org uuid;
  v_changes jsonb := '{}'::jsonb;
  v_key text;
  v_action text;
begin
  v_org := case when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid
                else (v_row ->> 'organization_id')::uuid end;

  if tg_op = 'UPDATE' then
    for v_key in select jsonb_object_keys(v_new) loop
      continue when v_key in ('updated_at', 'full_name_normalized', 'phone_digits');
      if (v_new -> v_key) is distinct from (v_old -> v_key) then
        v_changes := v_changes || jsonb_build_object(
          v_key,
          case when private.audit_value_allowed(v_key)
               then jsonb_build_object('from', v_old -> v_key, 'to', v_new -> v_key)
               else '"[modificado]"'::jsonb end
        );
      end if;
    end loop;
    if v_changes = '{}'::jsonb then
      return new;
    end if;
  elsif tg_op = 'INSERT' then
    for v_key in select jsonb_object_keys(v_new) loop
      if private.audit_value_allowed(v_key) and (v_new -> v_key) <> 'null'::jsonb then
        v_changes := v_changes || jsonb_build_object(v_key, v_new -> v_key);
      end if;
    end loop;
  end if;

  v_action := tg_table_name || '.' || lower(tg_op);
  insert into public.audit_events (organization_id, actor_id, action, entity_type, entity_id, details)
  values (v_org, (select auth.uid()), v_action, tg_table_name, v_row ->> 'id', jsonb_build_object('changes', v_changes));

  return coalesce(new, old);
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'organizations','locations','organization_members','patients','patient_contacts','consents',
    'screening_events','screening_assignments','screenings','eye_images','ai_assessments',
    'clinical_reviews','referral_providers','referrals','follow_up_attempts','appointments',
    'integration_configs'
  ] loop
    execute format('create trigger audit_row_change after insert or update or delete on public.%I for each row execute function private.audit_row_change()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Inmutabilidad: resultados de IA, revisiones clínicas, auditoría y transiciones
-- ---------------------------------------------------------------------------
create or replace function private.prevent_modification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Los registros de % son inmutables', tg_table_name
    using errcode = 'P0001', hint = 'immutable_record';
end;
$$;

create trigger ai_assessments_immutable before update or delete on public.ai_assessments
  for each row execute function private.prevent_modification();
create trigger clinical_reviews_immutable before update or delete on public.clinical_reviews
  for each row execute function private.prevent_modification();
create trigger audit_events_immutable before update or delete on public.audit_events
  for each row execute function private.prevent_modification();
create trigger screening_transitions_immutable before update or delete on public.screening_status_transitions
  for each row execute function private.prevent_modification();
create trigger follow_up_attempts_immutable before update or delete on public.follow_up_attempts
  for each row execute function private.prevent_modification();

-- Las imágenes solo pueden marcarse como reemplazadas; su contenido no cambia.
create or replace function private.eye_images_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las imágenes no se eliminan; se marcan como reemplazadas' using errcode = 'P0001';
  end if;
  if (to_jsonb(new) - array['is_current','superseded_at','superseded_reason'])
     is distinct from (to_jsonb(old) - array['is_current','superseded_at','superseded_reason']) then
    raise exception 'Solo se permite marcar una imagen como reemplazada' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger eye_images_guard before update or delete on public.eye_images
  for each row execute function private.eye_images_guard();

-- Consentimiento: solo se permite registrar el retiro.
create or replace function private.consents_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'El consentimiento no se elimina; se puede retirar' using errcode = 'P0001';
  end if;
  if old.status = 'withdrawn' then
    raise exception 'El consentimiento ya fue retirado' using errcode = 'P0001';
  end if;
  if (to_jsonb(new) - array['status','withdrawn_at','withdrawn_by','withdrawal_reason','updated_at'])
     is distinct from (to_jsonb(old) - array['status','withdrawn_at','withdrawn_by','withdrawal_reason','updated_at']) then
    raise exception 'Solo se permite registrar el retiro del consentimiento' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger consents_guard before update or delete on public.consents
  for each row execute function private.consents_guard();

-- Perfiles: se crean automáticamente al crear el usuario de Auth.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Coherencia: el técnico asignado debe ser técnico activo de la misma organización.
create or replace function private.assignment_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.technician_id is not null and not exists (
    select 1 from public.organization_members m
    where m.user_id = new.technician_id and m.organization_id = new.organization_id
      and m.role = 'technician' and m.active
  ) then
    raise exception 'El usuario asignado no es técnico activo de esta organización' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger screening_assignments_guard before insert or update on public.screening_assignments
  for each row execute function private.assignment_guard();

-- ---------------------------------------------------------------------------
-- Privilegios base: el rol anon no accede a nada; authenticated solo lo necesario.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from anon, public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, public;

grant select, update (name, image_retention_days) on public.organizations to authenticated;
grant select, insert, update (name, kind, municipality, address, deleted_at) on public.locations to authenticated;
grant select, update (full_name, preferred_language) on public.profiles to authenticated;
grant select on public.organization_members to authenticated;
grant select, insert, update (
  medical_record_number, first_name, last_name, date_of_birth, sex, phone, preferred_contact_method,
  municipality, preferred_language, primary_location_id, diabetes_confirmed, last_retinal_exam_date,
  needs_transport, deleted_at
) on public.patients to authenticated;
grant select, insert, update (full_name, relationship, phone, authorized_for_contact, deleted_at) on public.patient_contacts to authenticated;
grant select on public.consents to authenticated;
grant select, insert, update (name, event_date, status, notes, location_id, deleted_at) on public.screening_events to authenticated;
grant select, insert, update (technician_id, status) on public.screening_assignments to authenticated;
grant select, update (camera_model, camera_serial) on public.screenings to authenticated;
grant select on public.screening_status_transitions to authenticated;
grant select on public.eye_images to authenticated;
grant select on public.ai_assessments to authenticated;
grant select on public.clinical_reviews to authenticated;
grant select, insert, update (name, specialty, phone, address, municipality, notes, active, deleted_at) on public.referral_providers to authenticated;
grant select on public.referrals to authenticated;
grant select on public.follow_up_attempts to authenticated;
grant select on public.appointments to authenticated;
grant select, update (read_at) on public.notifications to authenticated;
grant select on public.audit_events to authenticated;
grant select, insert, update (display_name, settings, secret_env_var, enabled) on public.integration_configs to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.locations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_members enable row level security;
alter table public.patients enable row level security;
alter table public.patient_contacts enable row level security;
alter table public.consents enable row level security;
alter table public.screening_events enable row level security;
alter table public.screening_assignments enable row level security;
alter table public.screenings enable row level security;
alter table public.screening_status_transitions enable row level security;
alter table public.eye_images enable row level security;
alter table public.ai_assessments enable row level security;
alter table public.clinical_reviews enable row level security;
alter table public.referral_providers enable row level security;
alter table public.referrals enable row level security;
alter table public.follow_up_attempts enable row level security;
alter table public.appointments enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_events enable row level security;
alter table public.integration_configs enable row level security;

-- organizations
create policy org_select on public.organizations for select to authenticated
  using (deleted_at is null and private.is_member(id));
create policy org_update on public.organizations for update to authenticated
  using (private.has_role(id, '{org_admin}')) with check (private.has_role(id, '{org_admin}'));

-- locations
create policy loc_select on public.locations for select to authenticated
  using (private.is_member(organization_id));
create policy loc_insert on public.locations for insert to authenticated
  with check (private.has_role(organization_id, '{org_admin}'));
create policy loc_update on public.locations for update to authenticated
  using (private.has_role(organization_id, '{org_admin}')) with check (private.has_role(organization_id, '{org_admin}'));

-- profiles: el propio perfil y los de compañeros de organización
create policy profile_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid()) or exists (
      select 1 from public.organization_members m
      where m.user_id = profiles.id and private.is_member(m.organization_id)
    )
  );
create policy profile_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- organization_members
create policy members_select on public.organization_members for select to authenticated
  using (user_id = (select auth.uid()) or private.is_member(organization_id));

-- patients
create policy patients_select on public.patients for select to authenticated
  using (deleted_at is null and private.can_view_patient(id, organization_id));
create policy patients_insert on public.patients for insert to authenticated
  with check (private.has_role(organization_id, '{org_admin,coordinator}') and created_by = (select auth.uid()));
create policy patients_update on public.patients for update to authenticated
  using (deleted_at is null and private.has_role(organization_id, '{org_admin,coordinator}'))
  with check (private.has_role(organization_id, '{org_admin,coordinator}'));

-- patient_contacts
create policy pcontacts_select on public.patient_contacts for select to authenticated
  using (deleted_at is null and private.can_view_patient(patient_id, organization_id));
create policy pcontacts_insert on public.patient_contacts for insert to authenticated
  with check (private.has_role(organization_id, '{org_admin,coordinator}'));
create policy pcontacts_update on public.patient_contacts for update to authenticated
  using (private.has_role(organization_id, '{org_admin,coordinator}'))
  with check (private.has_role(organization_id, '{org_admin,coordinator}'));

-- consents (escritura solo vía RPC)
create policy consents_select on public.consents for select to authenticated
  using (private.can_view_patient(patient_id, organization_id));

-- screening_events
create policy events_select on public.screening_events for select to authenticated
  using (
    deleted_at is null and (
      private.has_role(organization_id, '{org_admin,coordinator,reviewer}')
      or (private.has_role(organization_id, '{technician}') and exists (
        select 1 from public.screening_assignments a
        where a.screening_event_id = screening_events.id and a.technician_id = (select auth.uid())
      ))
    )
  );
create policy events_insert on public.screening_events for insert to authenticated
  with check (private.has_role(organization_id, '{org_admin,coordinator}') and created_by = (select auth.uid()));
create policy events_update on public.screening_events for update to authenticated
  using (private.has_role(organization_id, '{org_admin,coordinator}'))
  with check (private.has_role(organization_id, '{org_admin,coordinator}'));

-- screening_assignments
create policy assignments_select on public.screening_assignments for select to authenticated
  using (
    private.has_role(organization_id, '{org_admin,coordinator,reviewer}')
    or (technician_id = (select auth.uid()) and private.has_role(organization_id, '{technician}'))
  );
create policy assignments_insert on public.screening_assignments for insert to authenticated
  with check (private.has_role(organization_id, '{org_admin,coordinator}') and created_by = (select auth.uid()));
create policy assignments_update on public.screening_assignments for update to authenticated
  using (private.has_role(organization_id, '{org_admin,coordinator}'))
  with check (private.has_role(organization_id, '{org_admin,coordinator}'));

-- screenings (cambios de estado solo vía RPC)
create policy screenings_select on public.screenings for select to authenticated
  using (deleted_at is null and private.can_view_patient(patient_id, organization_id));
create policy screenings_update_camera on public.screenings for update to authenticated
  using (status in ('draft','consent_pending','images_pending') and private.can_view_patient(patient_id, organization_id)
         and private.has_role(organization_id, '{org_admin,coordinator,technician}'))
  with check (private.has_role(organization_id, '{org_admin,coordinator,technician}'));

create policy transitions_select on public.screening_status_transitions for select to authenticated
  using (private.can_view_screening(screening_id));

create policy eye_images_select on public.eye_images for select to authenticated
  using (private.can_view_screening(screening_id));

create policy ai_select on public.ai_assessments for select to authenticated
  using (private.can_view_screening(screening_id));

create policy reviews_select on public.clinical_reviews for select to authenticated
  using (private.can_view_screening(screening_id));

-- referral_providers
create policy providers_select on public.referral_providers for select to authenticated
  using (deleted_at is null and private.is_member(organization_id));
create policy providers_insert on public.referral_providers for insert to authenticated
  with check (private.has_role(organization_id, '{org_admin}'));
create policy providers_update on public.referral_providers for update to authenticated
  using (private.has_role(organization_id, '{org_admin}')) with check (private.has_role(organization_id, '{org_admin}'));

-- referrals / seguimiento: técnicos no participan
create policy referrals_select on public.referrals for select to authenticated
  using (private.has_role(organization_id, '{org_admin,coordinator,reviewer}'));
create policy followups_select on public.follow_up_attempts for select to authenticated
  using (private.has_role(organization_id, '{org_admin,coordinator,reviewer}'));
create policy appointments_select on public.appointments for select to authenticated
  using (private.has_role(organization_id, '{org_admin,coordinator,reviewer}'));

-- notifications
create policy notifications_select on public.notifications for select to authenticated
  using (
    recipient_user_id = (select auth.uid())
    or (recipient_user_id is null and private.has_role(organization_id, '{org_admin,coordinator}'))
  );
create policy notifications_mark_read on public.notifications for update to authenticated
  using (recipient_user_id = (select auth.uid())) with check (recipient_user_id = (select auth.uid()));

-- audit_events: solo lectura para administradores
create policy audit_select on public.audit_events for select to authenticated
  using (private.has_role(organization_id, '{org_admin}'));

-- integration_configs
create policy integrations_select on public.integration_configs for select to authenticated
  using (private.has_role(organization_id, '{org_admin}'));
create policy integrations_insert on public.integration_configs for insert to authenticated
  with check (private.has_role(organization_id, '{org_admin}'));
create policy integrations_update on public.integration_configs for update to authenticated
  using (private.has_role(organization_id, '{org_admin}')) with check (private.has_role(organization_id, '{org_admin}'));
