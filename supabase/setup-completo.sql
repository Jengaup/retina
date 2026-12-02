-- =============================================================================
-- RetinaRural PR · INSTALACIÓN COMPLETA PARA SUPABASE EN LA NUBE (DEMO)
-- Pegue todo este archivo en Supabase > SQL Editor y pulse Run, una sola vez.
-- Incluye el esquema, la seguridad (RLS), el flujo, Storage, los reportes y DATOS FICTICIOS.
-- No lo use en un proyecto con datos reales. Es la unión de supabase/migrations/*.sql y supabase/seed.sql.
-- =============================================================================

-- >>> supabase/migrations/20261201000001_core_schema.sql
-- RetinaRural PR · MVP · Esquema principal
-- Todas las tablas clínicas pertenecen a una organización. Las relaciones hijas usan
-- claves foráneas compuestas (id, organization_id) para impedir referencias entre organizaciones.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tipos enumerados
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('org_admin', 'coordinator', 'technician', 'reviewer');

create type public.screening_status as enum (
  'draft', 'consent_pending', 'images_pending', 'ready_for_analysis',
  'analysis_in_progress', 'analysis_failed', 'result_available',
  'clinical_review_pending', 'referral_required', 'follow_up_in_progress',
  'completed', 'cancelled'
);

create type public.ai_result as enum (
  'no_referable_dr_detected', 'referable_dr_detected',
  'vision_threatening_dr_suspected', 'ungradable', 'analysis_error'
);

create type public.eye_side as enum ('right', 'left');
create type public.image_quality as enum ('good', 'adequate', 'poor', 'ungradable');
create type public.location_kind as enum ('primary_clinic', 'community_center', 'elderly_center', 'mobile_unit', 'other');
create type public.contact_method as enum ('phone', 'sms', 'whatsapp', 'email', 'mail');
create type public.preferred_language as enum ('es', 'en');
create type public.sex_recorded as enum ('female', 'male', 'unknown');
create type public.consent_status as enum ('granted', 'withdrawn');
create type public.event_status as enum ('planned', 'in_progress', 'completed', 'cancelled');
create type public.assignment_status as enum ('pending', 'checked_in', 'screened', 'no_show', 'cancelled');
create type public.review_decision as enum ('no_referral_needed', 'refer_routine', 'refer_urgent', 'repeat_imaging');
create type public.provider_specialty as enum ('optometry', 'ophthalmology', 'retina_specialist');
create type public.referral_priority as enum ('routine', 'priority', 'urgent');
create type public.referral_status as enum (
  'pending', 'contacting', 'scheduled', 'completed',
  'declined', 'unable_to_contact', 'cancelled'
);
create type public.follow_up_outcome as enum ('reached', 'no_answer', 'voicemail', 'wrong_number', 'declined', 'scheduled');
create type public.appointment_status as enum ('scheduled', 'completed', 'no_show', 'cancelled', 'rescheduled');
create type public.notification_channel as enum ('internal', 'sms', 'whatsapp', 'email');
create type public.notification_status as enum ('queued', 'simulated_sent', 'sent', 'failed', 'blocked');
create type public.integration_kind as enum ('retinal_ai', 'notification');

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------
create or replace function private.normalize_text(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(lower(regexp_replace(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, '')), '\s+', ' ', 'g')))
$$;

create or replace function private.digits_only(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$ select regexp_replace(coalesce(t, ''), '\D', '', 'g') $$;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Organizaciones, ubicaciones y usuarios
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 200),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  is_demo boolean not null default false,
  image_retention_days integer not null default 3650 check (image_retention_days between 30 and 36500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  name text not null check (char_length(name) between 2 and 200),
  kind public.location_kind not null default 'primary_clinic',
  municipality text not null check (char_length(municipality) between 2 and 80),
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, organization_id)
);
create index locations_org_idx on public.locations (organization_id) where deleted_at is null;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 200),
  email text,
  preferred_language public.preferred_language not null default 'es',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  default_location_id uuid,
  active boolean not null default true,
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id),
  foreign key (default_location_id, organization_id) references public.locations(id, organization_id)
);
create index organization_members_user_idx on public.organization_members (user_id) where active;

-- ---------------------------------------------------------------------------
-- Pacientes (datos mínimos; nunca número de Seguro Social)
-- ---------------------------------------------------------------------------
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  medical_record_number text check (medical_record_number is null or char_length(medical_record_number) between 1 and 40),
  first_name text not null check (char_length(first_name) between 1 and 80),
  last_name text not null check (char_length(last_name) between 1 and 120),
  date_of_birth date not null check (date_of_birth > date '1900-01-01' and date_of_birth <= current_date),
  sex public.sex_recorded,
  phone text check (phone is null or char_length(private.digits_only(phone)) between 7 and 15),
  preferred_contact_method public.contact_method not null default 'phone',
  municipality text not null check (char_length(municipality) between 2 and 80),
  preferred_language public.preferred_language not null default 'es',
  primary_location_id uuid,
  diabetes_confirmed boolean not null default false,
  last_retinal_exam_date date check (last_retinal_exam_date is null or last_retinal_exam_date <= current_date),
  needs_transport boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  full_name_normalized text generated always as (private.normalize_text(first_name || ' ' || last_name)) stored,
  phone_digits text generated always as (private.digits_only(phone)) stored,
  unique (id, organization_id),
  foreign key (primary_location_id, organization_id) references public.locations(id, organization_id)
);
create unique index patients_mrn_unique on public.patients (organization_id, medical_record_number)
  where medical_record_number is not null and deleted_at is null;
create index patients_org_idx on public.patients (organization_id) where deleted_at is null;
create index patients_name_trgm on public.patients using gin (full_name_normalized extensions.gin_trgm_ops);
create index patients_dob_idx on public.patients (organization_id, date_of_birth);
create index patients_phone_idx on public.patients (organization_id, phone_digits);

create table public.patient_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  patient_id uuid not null,
  full_name text not null check (char_length(full_name) between 2 and 200),
  relationship text check (char_length(relationship) <= 60),
  phone text check (phone is null or char_length(private.digits_only(phone)) between 7 and 15),
  authorized_for_contact boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (patient_id, organization_id) references public.patients(id, organization_id)
);
create index patient_contacts_patient_idx on public.patient_contacts (patient_id);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  patient_id uuid not null,
  document_version text not null check (char_length(document_version) between 1 and 40),
  language public.preferred_language not null default 'es',
  status public.consent_status not null default 'granted',
  accepts_reminders boolean not null default false,
  signed_name text not null check (char_length(signed_name) between 2 and 200),
  signature_data text check (signature_data is null or char_length(signature_data) <= 200000),
  obtained_by uuid not null references auth.users(id),
  obtained_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  withdrawn_by uuid references auth.users(id),
  withdrawal_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (patient_id, organization_id) references public.patients(id, organization_id),
  check ((status = 'withdrawn') = (withdrawn_at is not null))
);
create index consents_patient_idx on public.consents (patient_id, status);

-- ---------------------------------------------------------------------------
-- Jornadas y estudios
-- ---------------------------------------------------------------------------
create table public.screening_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid not null,
  name text not null check (char_length(name) between 2 and 200),
  event_date date not null,
  status public.event_status not null default 'planned',
  notes text check (char_length(notes) <= 2000),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, organization_id),
  foreign key (location_id, organization_id) references public.locations(id, organization_id)
);
create index screening_events_org_date_idx on public.screening_events (organization_id, event_date desc);

create table public.screening_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  screening_event_id uuid not null,
  patient_id uuid not null,
  technician_id uuid references auth.users(id),
  status public.assignment_status not null default 'pending',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (screening_event_id, patient_id),
  unique (id, organization_id),
  foreign key (screening_event_id, organization_id) references public.screening_events(id, organization_id),
  foreign key (patient_id, organization_id) references public.patients(id, organization_id)
);
create index screening_assignments_tech_idx on public.screening_assignments (technician_id, status);
create index screening_assignments_patient_idx on public.screening_assignments (patient_id);

create table public.screenings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  patient_id uuid not null,
  screening_event_id uuid,
  assignment_id uuid,
  location_id uuid not null,
  operator_id uuid not null references auth.users(id),
  camera_model text check (char_length(camera_model) <= 120),
  camera_serial text check (char_length(camera_serial) <= 120),
  status public.screening_status not null default 'draft',
  consent_id uuid,
  identity_verified_at timestamptz,
  identity_verified_by uuid references auth.users(id),
  analysis_idempotency_key uuid,
  analysis_attempts integer not null default 0 check (analysis_attempts >= 0),
  analysis_submitted_at timestamptz,
  ai_provider text,
  external_study_id text,
  last_error text,
  cancelled_reason text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, organization_id),
  foreign key (patient_id, organization_id) references public.patients(id, organization_id),
  foreign key (screening_event_id, organization_id) references public.screening_events(id, organization_id),
  foreign key (assignment_id, organization_id) references public.screening_assignments(id, organization_id),
  foreign key (location_id, organization_id) references public.locations(id, organization_id),
  foreign key (consent_id, organization_id) references public.consents(id, organization_id),
  check (status not in ('images_pending', 'ready_for_analysis', 'analysis_in_progress') or consent_id is not null),
  check (status <> 'completed' or completed_at is not null)
);
create unique index screenings_idem_key_unique on public.screenings (analysis_idempotency_key) where analysis_idempotency_key is not null;
create index screenings_org_status_idx on public.screenings (organization_id, status) where deleted_at is null;
create index screenings_patient_idx on public.screenings (patient_id, created_at desc);
create index screenings_event_idx on public.screenings (screening_event_id);
create index screenings_operator_idx on public.screenings (operator_id);

create table public.screening_status_transitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  screening_id uuid not null,
  from_status public.screening_status,
  to_status public.screening_status not null,
  actor_id uuid references auth.users(id),
  reason text,
  -- clock_timestamp: conserva el orden de varias transiciones dentro de una misma transacción.
  created_at timestamptz not null default clock_timestamp(),
  foreign key (screening_id, organization_id) references public.screenings(id, organization_id)
);
create index screening_transitions_screening_idx on public.screening_status_transitions (screening_id, created_at);

create table public.eye_images (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  screening_id uuid not null,
  eye public.eye_side not null,
  storage_bucket text not null default 'retinal-images',
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 15728640),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  exif_stripped boolean not null default true,
  quality_flags jsonb not null default '{}'::jsonb,
  is_current boolean not null default true,
  superseded_at timestamptz,
  superseded_reason text,
  uploaded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  retention_until date,
  unique (id, organization_id),
  foreign key (screening_id, organization_id) references public.screenings(id, organization_id),
  check (storage_path like organization_id::text || '/' || screening_id::text || '/%')
);
create unique index eye_images_one_current on public.eye_images (screening_id, eye) where is_current;

-- ---------------------------------------------------------------------------
-- Resultados de IA (inmutables) y revisión clínica (separada)
-- ---------------------------------------------------------------------------
create table public.ai_assessments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  screening_id uuid not null,
  idempotency_key uuid not null unique,
  provider text not null,
  model_version text not null,
  external_study_id text not null,
  overall_result public.ai_result not null,
  right_eye_result public.ai_result,
  left_eye_result public.ai_result,
  right_eye_quality public.image_quality,
  left_eye_quality public.image_quality,
  analyzed_at timestamptz not null,
  raw_response jsonb not null,
  limitations text not null,
  operational_recommendation text not null,
  is_simulated boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (screening_id, organization_id) references public.screenings(id, organization_id)
);
create index ai_assessments_screening_idx on public.ai_assessments (screening_id, created_at desc);

create table public.clinical_reviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  screening_id uuid not null,
  ai_assessment_id uuid not null,
  reviewer_id uuid not null references auth.users(id),
  decision public.review_decision not null,
  observations text check (char_length(observations) <= 4000),
  reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (screening_id, organization_id) references public.screenings(id, organization_id),
  foreign key (ai_assessment_id, organization_id) references public.ai_assessments(id, organization_id)
);
create index clinical_reviews_screening_idx on public.clinical_reviews (screening_id, reviewed_at desc);

-- ---------------------------------------------------------------------------
-- Referidos y seguimiento
-- ---------------------------------------------------------------------------
create table public.referral_providers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  name text not null check (char_length(name) between 2 and 200),
  specialty public.provider_specialty not null,
  phone text,
  address text,
  municipality text,
  notes text check (char_length(notes) <= 2000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, organization_id)
);

create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  screening_id uuid not null,
  patient_id uuid not null,
  referral_provider_id uuid,
  priority public.referral_priority not null default 'routine',
  reason text not null check (char_length(reason) between 3 and 2000),
  status public.referral_status not null default 'pending',
  requested_at timestamptz not null default now(),
  due_by date,
  specialist_evaluation_completed boolean not null default false,
  outcome_notes text check (char_length(outcome_notes) <= 4000),
  closure_reason text check (char_length(closure_reason) <= 2000),
  closed_at timestamptz,
  closed_by uuid references auth.users(id),
  auto_created boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (screening_id, organization_id) references public.screenings(id, organization_id),
  foreign key (patient_id, organization_id) references public.patients(id, organization_id),
  foreign key (referral_provider_id, organization_id) references public.referral_providers(id, organization_id),
  check ((status in ('completed', 'declined', 'unable_to_contact', 'cancelled')) = (closed_at is not null)),
  check (status not in ('declined', 'unable_to_contact', 'cancelled') or char_length(coalesce(closure_reason, '')) >= 10)
);
create unique index referrals_one_open_per_screening on public.referrals (screening_id)
  where status in ('pending', 'contacting', 'scheduled');
create index referrals_org_status_idx on public.referrals (organization_id, status);

create table public.follow_up_attempts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  referral_id uuid not null,
  patient_id uuid not null,
  method public.contact_method not null,
  outcome public.follow_up_outcome not null,
  notes text check (char_length(notes) <= 2000),
  attempted_by uuid not null references auth.users(id),
  attempted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (referral_id, organization_id) references public.referrals(id, organization_id),
  foreign key (patient_id, organization_id) references public.patients(id, organization_id)
);
create index follow_up_attempts_referral_idx on public.follow_up_attempts (referral_id, attempted_at desc);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  referral_id uuid not null,
  patient_id uuid not null,
  referral_provider_id uuid not null,
  scheduled_for timestamptz not null,
  status public.appointment_status not null default 'scheduled',
  transport_arranged boolean not null default false,
  notes text check (char_length(notes) <= 2000),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (referral_id, organization_id) references public.referrals(id, organization_id),
  foreign key (patient_id, organization_id) references public.patients(id, organization_id),
  foreign key (referral_provider_id, organization_id) references public.referral_providers(id, organization_id)
);
create index appointments_referral_idx on public.appointments (referral_id);
create index appointments_org_date_idx on public.appointments (organization_id, scheduled_for);

-- ---------------------------------------------------------------------------
-- Notificaciones, auditoría e integraciones
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  recipient_user_id uuid references auth.users(id),
  patient_id uuid,
  channel public.notification_channel not null default 'internal',
  template_key text not null check (template_key ~ '^[a-z0-9_.]{2,80}$'),
  payload jsonb not null default '{}'::jsonb,
  status public.notification_status not null default 'queued',
  status_detail text,
  scheduled_for timestamptz not null default now(),
  sent_at timestamptz,
  read_at timestamptz,
  provider_message_id text,
  related_entity_type text,
  related_entity_id uuid,
  created_at timestamptz not null default now(),
  foreign key (patient_id, organization_id) references public.patients(id, organization_id),
  check (channel = 'internal' or patient_id is not null)
);
create index notifications_recipient_idx on public.notifications (recipient_user_id, read_at);
create index notifications_org_status_idx on public.notifications (organization_id, status);

create table public.audit_events (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations(id) on delete restrict,
  actor_id uuid,
  action text not null check (action ~ '^[a-z_]+\.[a-z_.]+$'),
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_events_org_created_idx on public.audit_events (organization_id, created_at desc);
create index audit_events_entity_idx on public.audit_events (entity_type, entity_id);

create table public.integration_configs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  kind public.integration_kind not null,
  provider_key text not null check (provider_key ~ '^[a-z0-9_-]{2,60}$'),
  display_name text not null,
  settings jsonb not null default '{}'::jsonb,
  -- Nombre de la variable de entorno del servidor que contiene el secreto; nunca el secreto.
  secret_env_var text check (secret_env_var is null or secret_env_var ~ '^[A-Z][A-Z0-9_]{2,80}$'),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, kind, provider_key),
  check (not (settings::text ~* '(api[_-]?key|secret|password|token|bearer)'))
);
create unique index integration_one_enabled_per_kind on public.integration_configs (organization_id, kind) where enabled;

-- ---------------------------------------------------------------------------
-- Triggers updated_at
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'organizations','locations','profiles','organization_members','patients','patient_contacts',
    'consents','screening_events','screening_assignments','screenings','referral_providers',
    'referrals','appointments','integration_configs'
  ] loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', t);
  end loop;
end $$;

-- >>> supabase/migrations/20261201000002_security_rls.sql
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

-- >>> supabase/migrations/20261201000003_workflow.sql
-- RetinaRural PR · Máquina de estados y operaciones clínico-operacionales
-- Todas las transiciones se validan en la base de datos; la interfaz no puede saltarse pasos.

-- ---------------------------------------------------------------------------
-- Máquina de estados
-- ---------------------------------------------------------------------------
create or replace function public.screening_transition_allowed(
  p_from public.screening_status, p_to public.screening_status
) returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_from, p_to) in (
    ('draft'::public.screening_status, 'consent_pending'::public.screening_status),
    ('draft', 'cancelled'),
    ('consent_pending', 'images_pending'),
    ('consent_pending', 'cancelled'),
    ('images_pending', 'ready_for_analysis'),
    ('images_pending', 'cancelled'),
    ('ready_for_analysis', 'analysis_in_progress'),
    ('ready_for_analysis', 'images_pending'),
    ('ready_for_analysis', 'cancelled'),
    ('analysis_in_progress', 'result_available'),
    ('analysis_in_progress', 'analysis_failed'),
    ('analysis_failed', 'analysis_in_progress'),
    ('analysis_failed', 'images_pending'),
    ('analysis_failed', 'cancelled'),
    ('result_available', 'clinical_review_pending'),
    ('clinical_review_pending', 'completed'),
    ('clinical_review_pending', 'referral_required'),
    ('clinical_review_pending', 'images_pending'),
    ('referral_required', 'follow_up_in_progress'),
    ('follow_up_in_progress', 'completed')
  )
$$;
grant execute on function public.screening_transition_allowed(public.screening_status, public.screening_status) to authenticated, service_role;

create or replace function private.screening_status_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' and coalesce(current_setting('app.seeding', true), '') <> 'on' then
      raise exception 'Un estudio nuevo debe comenzar en estado draft' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if not public.screening_transition_allowed(old.status, new.status) then
      raise exception 'Transición no permitida: % → %', old.status, new.status
        using errcode = 'P0001', hint = 'invalid_transition';
    end if;
    if new.status = 'completed' then
      new.completed_at := coalesce(new.completed_at, now());
    end if;
    insert into public.screening_status_transitions (organization_id, screening_id, from_status, to_status, actor_id, reason)
    values (new.organization_id, new.id, old.status, new.status, (select auth.uid()), nullif(current_setting('app.transition_reason', true), ''));
  end if;
  return new;
end;
$$;
create trigger screening_status_guard before insert or update on public.screenings
  for each row execute function private.screening_status_guard();

create or replace function private.screening_initial_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.screening_status_transitions (organization_id, screening_id, from_status, to_status, actor_id, reason)
  values (new.organization_id, new.id, null, new.status, (select auth.uid()), 'Estudio creado');
  return new;
end;
$$;
create trigger screening_initial_transition after insert on public.screenings
  for each row execute function private.screening_initial_transition();

create or replace function private.set_transition_reason(p_reason text)
returns void
language sql
set search_path = ''
as $$ select set_config('app.transition_reason', coalesce(p_reason, ''), true) $$;

-- Carga un estudio bloqueado y verifica que el usuario tenga uno de los roles indicados.
create or replace function private.lock_screening(p_screening_id uuid, p_roles public.app_role[])
returns public.screenings
language plpgsql
security definer
set search_path = ''
as $$
declare v public.screenings;
begin
  select * into v from public.screenings where id = p_screening_id and deleted_at is null for update;
  if not found then
    raise exception 'Estudio no encontrado' using errcode = 'P0002';
  end if;
  if not private.has_role(v.organization_id, p_roles) or not private.can_view_patient(v.patient_id, v.organization_id) then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;
  return v;
end;
$$;

create or replace function private.notify_role(
  p_org uuid, p_roles public.app_role[], p_template text, p_payload jsonb,
  p_entity_type text, p_entity_id uuid
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (organization_id, recipient_user_id, channel, template_key, payload, related_entity_type, related_entity_id)
  select p_org, m.user_id, 'internal', p_template, p_payload, p_entity_type, p_entity_id
  from public.organization_members m
  where m.organization_id = p_org and m.active and m.role = any (p_roles);
$$;

-- ---------------------------------------------------------------------------
-- Detección de posibles duplicados (no combina registros)
-- ---------------------------------------------------------------------------
create or replace function public.find_possible_duplicates(
  p_organization_id uuid,
  p_first_name text,
  p_last_name text,
  p_date_of_birth date default null,
  p_phone text default null,
  p_medical_record_number text default null,
  p_exclude_patient_id uuid default null
) returns table (
  patient_id uuid,
  first_name text,
  last_name text,
  date_of_birth date,
  medical_record_number text,
  phone_last4 text,
  municipality text,
  score integer,
  reasons text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name text := private.normalize_text(coalesce(p_first_name, '') || ' ' || coalesce(p_last_name, ''));
  v_phone text := nullif(private.digits_only(p_phone), '');
  v_mrn text := nullif(btrim(coalesce(p_medical_record_number, '')), '');
begin
  if not private.has_role(p_organization_id, '{org_admin,coordinator}') then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select p.*,
      extensions.similarity(p.full_name_normalized, v_name) as name_sim,
      (v_mrn is not null and p.medical_record_number = v_mrn) as mrn_match,
      (p_date_of_birth is not null and p.date_of_birth = p_date_of_birth) as dob_match,
      (v_phone is not null and length(v_phone) >= 7 and right(p.phone_digits, 7) = right(v_phone, 7)) as phone_match,
      (private.normalize_text(p.last_name) = private.normalize_text(p_last_name)) as last_match
    from public.patients p
    where p.organization_id = p_organization_id and p.deleted_at is null
      and (p_exclude_patient_id is null or p.id <> p_exclude_patient_id)
  ), scored as (
    select c.*,
      least(100,
        (case when c.mrn_match then 100 else 0 end)
        + (case when c.dob_match and c.name_sim >= 0.5 then 70
                when c.dob_match and c.last_match then 50
                when c.dob_match then 20 else 0 end)
        + (case when c.phone_match then 35 else 0 end)
        + (case when c.name_sim >= 0.85 then 25 when c.name_sim >= 0.6 then 15 else 0 end)
      )::integer as total,
      array_remove(array[
        case when c.mrn_match then 'Mismo número de expediente' end,
        case when c.dob_match then 'Misma fecha de nacimiento' end,
        case when c.phone_match then 'Mismo teléfono' end,
        case when c.name_sim >= 0.6 then 'Nombre similar' end
      ], null) as why
    from candidates c
  )
  select s.id, s.first_name, s.last_name, s.date_of_birth, s.medical_record_number,
         right(s.phone_digits, 4), s.municipality, s.total, s.why
  from scored s
  where s.total >= 40
  order by s.total desc, s.last_name
  limit 10;
end;
$$;

-- ---------------------------------------------------------------------------
-- Consentimiento
-- ---------------------------------------------------------------------------
create or replace function public.record_consent(
  p_patient_id uuid,
  p_document_version text,
  p_language public.preferred_language,
  p_signed_name text,
  p_signature_data text default null,
  p_accepts_reminders boolean default false,
  p_screening_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_patient public.patients;
  v_consent_id uuid;
  v_screening public.screenings;
begin
  select * into v_patient from public.patients where id = p_patient_id and deleted_at is null;
  if not found then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  if not private.has_role(v_patient.organization_id, '{org_admin,coordinator,technician}')
     or not private.can_view_patient(v_patient.id, v_patient.organization_id) then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_signed_name, ''))) < 2 then
    raise exception 'Escriba el nombre de la persona que firma' using errcode = '22023';
  end if;

  insert into public.consents (organization_id, patient_id, document_version, language, status, accepts_reminders,
                               signed_name, signature_data, obtained_by)
  values (v_patient.organization_id, v_patient.id, p_document_version, p_language, 'granted', coalesce(p_accepts_reminders, false),
          btrim(p_signed_name), p_signature_data, (select auth.uid()))
  returning id into v_consent_id;

  if p_screening_id is not null then
    select * into v_screening from public.screenings
    where id = p_screening_id and patient_id = v_patient.id and deleted_at is null for update;
    if found and v_screening.status = 'consent_pending' then
      perform private.set_transition_reason('Consentimiento registrado');
      update public.screenings set consent_id = v_consent_id, status = 'images_pending' where id = v_screening.id;
    end if;
  end if;

  return v_consent_id;
end;
$$;

create or replace function public.withdraw_consent(p_consent_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v public.consents;
begin
  select * into v from public.consents where id = p_consent_id for update;
  if not found then
    raise exception 'Consentimiento no encontrado' using errcode = 'P0002';
  end if;
  if not private.has_role(v.organization_id, '{org_admin,coordinator}') then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Indique el motivo del retiro' using errcode = '22023';
  end if;
  update public.consents
  set status = 'withdrawn', withdrawn_at = now(), withdrawn_by = (select auth.uid()), withdrawal_reason = btrim(p_reason)
  where id = v.id;

  -- Los estudios que aún no se han analizado se cancelan; el historial se conserva.
  perform private.set_transition_reason('Consentimiento retirado');
  update public.screenings set status = 'cancelled', cancelled_reason = 'Consentimiento retirado'
  where consent_id = v.id and status in ('images_pending', 'ready_for_analysis', 'analysis_failed');
end;
$$;

-- ---------------------------------------------------------------------------
-- Estudios
-- ---------------------------------------------------------------------------
create or replace function public.create_screening(
  p_patient_id uuid,
  p_location_id uuid,
  p_screening_event_id uuid default null,
  p_camera_model text default null,
  p_camera_serial text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_patient public.patients;
  v_existing uuid;
  v_assignment uuid;
  v_id uuid;
begin
  select * into v_patient from public.patients where id = p_patient_id and deleted_at is null;
  if not found then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  if not private.has_role(v_patient.organization_id, '{org_admin,coordinator,technician}')
     or not private.can_view_patient(v_patient.id, v_patient.organization_id) then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;
  if not v_patient.diabetes_confirmed then
    raise exception 'El paciente no tiene diagnóstico de diabetes confirmado' using errcode = '22023';
  end if;

  -- Borrador recuperable: si ya existe un estudio abierto previo al análisis, se reutiliza.
  select id into v_existing from public.screenings
  where patient_id = v_patient.id and deleted_at is null
    and status in ('draft', 'consent_pending', 'images_pending', 'ready_for_analysis', 'analysis_in_progress', 'analysis_failed')
  order by created_at desc limit 1;
  if v_existing is not null then
    return v_existing;
  end if;

  if p_screening_event_id is not null then
    select id into v_assignment from public.screening_assignments
    where screening_event_id = p_screening_event_id and patient_id = v_patient.id;
  end if;

  insert into public.screenings (organization_id, patient_id, screening_event_id, assignment_id, location_id,
                                 operator_id, camera_model, camera_serial, status)
  values (v_patient.organization_id, v_patient.id, p_screening_event_id, v_assignment, p_location_id,
          (select auth.uid()), nullif(btrim(p_camera_model), ''), nullif(btrim(p_camera_serial), ''), 'draft')
  returning id into v_id;

  if v_assignment is not null then
    update public.screening_assignments set status = 'checked_in' where id = v_assignment and status = 'pending';
  end if;
  return v_id;
end;
$$;

create or replace function public.confirm_screening_identity(p_screening_id uuid)
returns public.screening_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.screenings;
  v_consent uuid;
begin
  v := private.lock_screening(p_screening_id, '{org_admin,coordinator,technician}');
  if v.status <> 'draft' then
    raise exception 'La identidad solo se confirma en un estudio en borrador' using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  perform private.set_transition_reason('Identidad confirmada');
  update public.screenings
  set identity_verified_at = now(), identity_verified_by = (select auth.uid()), status = 'consent_pending'
  where id = v.id;

  select id into v_consent from public.consents
  where patient_id = v.patient_id and status = 'granted'
  order by obtained_at desc limit 1;
  if v_consent is not null then
    perform private.set_transition_reason('Consentimiento vigente verificado');
    update public.screenings set consent_id = v_consent, status = 'images_pending' where id = v.id;
    return 'images_pending';
  end if;
  return 'consent_pending';
end;
$$;

create or replace function public.register_eye_image(
  p_screening_id uuid,
  p_eye public.eye_side,
  p_storage_path text,
  p_mime_type text,
  p_size_bytes integer,
  p_width integer,
  p_height integer,
  p_sha256 text,
  p_quality_flags jsonb default '{}'::jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.screenings;
  v_id uuid;
  v_retention integer;
begin
  v := private.lock_screening(p_screening_id, '{org_admin,coordinator,technician}');
  if v.status not in ('images_pending', 'ready_for_analysis') then
    raise exception 'El estudio no está esperando imágenes' using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  if not exists (select 1 from public.consents c where c.id = v.consent_id and c.status = 'granted') then
    raise exception 'El consentimiento no está vigente' using errcode = 'P0001';
  end if;
  if p_storage_path not like v.organization_id::text || '/' || v.id::text || '/%' then
    raise exception 'Ruta de almacenamiento inválida' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'retinal-images' and o.name = p_storage_path) then
    raise exception 'El archivo no se encuentra en el almacenamiento' using errcode = '22023';
  end if;

  update public.eye_images
  set is_current = false, superseded_at = now(), superseded_reason = 'Reemplazada por una nueva imagen'
  where screening_id = v.id and eye = p_eye and is_current;

  select image_retention_days into v_retention from public.organizations where id = v.organization_id;

  insert into public.eye_images (organization_id, screening_id, eye, storage_path, mime_type, size_bytes,
                                 width, height, sha256, quality_flags, uploaded_by, retention_until)
  values (v.organization_id, v.id, p_eye, p_storage_path, p_mime_type, p_size_bytes, p_width, p_height,
          lower(p_sha256), coalesce(p_quality_flags, '{}'::jsonb), (select auth.uid()), current_date + v_retention)
  returning id into v_id;

  if v.status = 'images_pending' and (
    select count(distinct eye) from public.eye_images where screening_id = v.id and is_current
  ) = 2 then
    perform private.set_transition_reason('Imágenes de ambos ojos cargadas');
    update public.screenings set status = 'ready_for_analysis' where id = v.id;
  end if;
  return v_id;
end;
$$;

create or replace function public.request_image_retake(p_screening_id uuid, p_eye public.eye_side, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.screenings;
  v_last_result public.ai_result;
begin
  v := private.lock_screening(p_screening_id, '{org_admin,coordinator,technician}');
  if v.status = 'clinical_review_pending' then
    select overall_result into v_last_result from public.ai_assessments
    where screening_id = v.id order by created_at desc limit 1;
    if v_last_result is distinct from 'ungradable' then
      raise exception 'Solo se repiten imágenes cuando el resultado no es evaluable' using errcode = 'P0001';
    end if;
  elsif v.status not in ('images_pending', 'ready_for_analysis', 'analysis_failed') then
    raise exception 'No se puede repetir la imagen en este estado' using errcode = 'P0001', hint = 'invalid_transition';
  end if;

  update public.eye_images
  set is_current = false, superseded_at = now(), superseded_reason = coalesce(nullif(btrim(p_reason), ''), 'Repetición solicitada')
  where screening_id = v.id and eye = p_eye and is_current;

  if v.status <> 'images_pending' then
    perform private.set_transition_reason(coalesce(nullif(btrim(p_reason), ''), 'Repetición de imagen'));
    update public.screenings set status = 'images_pending' where id = v.id;
  end if;
end;
$$;

-- Solicitud idempotente de análisis. Devuelve si el servidor debe enviar el estudio al proveedor.
create or replace function public.request_analysis(p_screening_id uuid, p_idempotency_key uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v public.screenings;
begin
  if p_idempotency_key is null then
    raise exception 'Falta la clave de idempotencia' using errcode = '22023';
  end if;
  v := private.lock_screening(p_screening_id, '{org_admin,coordinator,technician}');

  if v.analysis_idempotency_key = p_idempotency_key then
    return jsonb_build_object('submit', false, 'reason', 'duplicate_request', 'status', v.status);
  end if;
  if exists (select 1 from public.ai_assessments where idempotency_key = p_idempotency_key) then
    return jsonb_build_object('submit', false, 'reason', 'duplicate_request', 'status', v.status);
  end if;

  if v.status = 'analysis_in_progress' then
    if v.analysis_submitted_at > now() - interval '5 minutes' then
      return jsonb_build_object('submit', false, 'reason', 'already_in_progress', 'status', v.status);
    end if;
    -- Análisis abandonado: se marca como fallido antes de reintentar.
    perform private.set_transition_reason('Análisis sin respuesta por más de 5 minutos');
    update public.screenings set status = 'analysis_failed', last_error = 'Tiempo de espera agotado' where id = v.id;
    v.status := 'analysis_failed';
  end if;

  if v.status not in ('ready_for_analysis', 'analysis_failed') then
    raise exception 'El estudio no está listo para análisis' using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  if (select count(distinct eye) from public.eye_images where screening_id = v.id and is_current) <> 2 then
    raise exception 'Faltan imágenes de uno o ambos ojos' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.consents c where c.id = v.consent_id and c.status = 'granted') then
    raise exception 'El consentimiento no está vigente' using errcode = 'P0001';
  end if;

  perform private.set_transition_reason(case when v.status = 'analysis_failed' then 'Reintento de análisis' else 'Enviado a análisis' end);
  update public.screenings
  set status = 'analysis_in_progress', analysis_idempotency_key = p_idempotency_key,
      analysis_attempts = analysis_attempts + 1, analysis_submitted_at = now(), last_error = null
  where id = v.id;

  return jsonb_build_object('submit', true, 'status', 'analysis_in_progress', 'attempt', v.analysis_attempts + 1);
end;
$$;

-- Solo el servidor (service_role) registra resultados del proveedor de IA.
create or replace function public.record_ai_result(
  p_screening_id uuid,
  p_idempotency_key uuid,
  p_provider text,
  p_model_version text,
  p_external_study_id text,
  p_overall_result public.ai_result,
  p_right_eye_result public.ai_result,
  p_left_eye_result public.ai_result,
  p_right_eye_quality public.image_quality,
  p_left_eye_quality public.image_quality,
  p_analyzed_at timestamptz,
  p_raw_response jsonb,
  p_limitations text,
  p_operational_recommendation text,
  p_is_simulated boolean
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.screenings;
  v_id uuid;
  v_referral uuid;
begin
  if p_overall_result = 'analysis_error' then
    raise exception 'Use record_ai_failure para errores de análisis' using errcode = '22023';
  end if;
  select * into v from public.screenings where id = p_screening_id for update;
  if not found then
    raise exception 'Estudio no encontrado' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.ai_assessments where idempotency_key = p_idempotency_key) then
    select id into v_id from public.ai_assessments where idempotency_key = p_idempotency_key;
    return v_id;
  end if;
  if v.status <> 'analysis_in_progress' or v.analysis_idempotency_key is distinct from p_idempotency_key then
    raise exception 'El estudio no está esperando este resultado' using errcode = 'P0001', hint = 'stale_result';
  end if;

  insert into public.ai_assessments (organization_id, screening_id, idempotency_key, provider, model_version,
    external_study_id, overall_result, right_eye_result, left_eye_result, right_eye_quality, left_eye_quality,
    analyzed_at, raw_response, limitations, operational_recommendation, is_simulated)
  values (v.organization_id, v.id, p_idempotency_key, p_provider, p_model_version, p_external_study_id,
    p_overall_result, p_right_eye_result, p_left_eye_result, p_right_eye_quality, p_left_eye_quality,
    p_analyzed_at, p_raw_response, p_limitations, p_operational_recommendation, coalesce(p_is_simulated, false))
  returning id into v_id;

  perform private.set_transition_reason('Resultado recibido del proveedor de IA');
  update public.screenings set status = 'result_available', ai_provider = p_provider, external_study_id = p_external_study_id
  where id = v.id;
  perform private.set_transition_reason('Pendiente de revisión clínica');
  update public.screenings set status = 'clinical_review_pending' where id = v.id;

  if v.assignment_id is not null then
    update public.screening_assignments set status = 'screened' where id = v.assignment_id;
  end if;

  -- Tareas de seguimiento automáticas
  if p_overall_result in ('referable_dr_detected', 'vision_threatening_dr_suspected') then
    insert into public.referrals (organization_id, screening_id, patient_id, priority, reason, status, auto_created, due_by)
    values (v.organization_id, v.id, v.patient_id,
            case when p_overall_result = 'vision_threatening_dr_suspected' then 'urgent'::public.referral_priority else 'priority'::public.referral_priority end,
            'Cernimiento asistido por IA sugiere evaluación especializada. Pendiente de confirmación por revisor clínico.',
            'pending', true,
            current_date + case when p_overall_result = 'vision_threatening_dr_suspected' then 7 else 30 end)
    on conflict do nothing
    returning id into v_referral;
    perform private.notify_role(v.organization_id, '{coordinator,reviewer}', 'followup.positive_screening',
      jsonb_build_object('screening_id', v.id), 'screening', v.id);
  elsif p_overall_result = 'ungradable' then
    perform private.notify_role(v.organization_id, '{coordinator}', 'followup.repeat_imaging',
      jsonb_build_object('screening_id', v.id), 'screening', v.id);
    insert into public.notifications (organization_id, recipient_user_id, channel, template_key, payload, related_entity_type, related_entity_id)
    values (v.organization_id, v.operator_id, 'internal', 'followup.repeat_imaging', jsonb_build_object('screening_id', v.id), 'screening', v.id);
  else
    perform private.notify_role(v.organization_id, '{reviewer}', 'review.pending',
      jsonb_build_object('screening_id', v.id), 'screening', v.id);
  end if;

  return v_id;
end;
$$;

create or replace function public.record_ai_failure(p_screening_id uuid, p_idempotency_key uuid, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v public.screenings;
begin
  select * into v from public.screenings where id = p_screening_id for update;
  if not found then
    raise exception 'Estudio no encontrado' using errcode = 'P0002';
  end if;
  if v.status <> 'analysis_in_progress' or v.analysis_idempotency_key is distinct from p_idempotency_key then
    return;
  end if;
  perform private.set_transition_reason('Fallo del proveedor de IA');
  update public.screenings set status = 'analysis_failed', last_error = left(coalesce(p_error, 'Error desconocido'), 500)
  where id = v.id;
end;
$$;

-- Revisión clínica: se almacena separada del resultado de IA, que nunca se altera.
create or replace function public.submit_clinical_review(
  p_screening_id uuid, p_decision public.review_decision, p_observations text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.screenings;
  v_ai public.ai_assessments;
  v_id uuid;
begin
  v := private.lock_screening(p_screening_id, '{reviewer}');
  if v.status = 'result_available' then
    perform private.set_transition_reason('Pendiente de revisión clínica');
    update public.screenings set status = 'clinical_review_pending' where id = v.id;
    v.status := 'clinical_review_pending';
  end if;
  if v.status <> 'clinical_review_pending' then
    raise exception 'El estudio no está pendiente de revisión clínica' using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  select * into v_ai from public.ai_assessments where screening_id = v.id order by created_at desc limit 1;
  if not found then
    raise exception 'No hay resultado de IA para revisar' using errcode = 'P0001';
  end if;
  if p_decision = 'no_referral_needed' and v_ai.overall_result <> 'no_referable_dr_detected'
     and char_length(btrim(coalesce(p_observations, ''))) < 10 then
    raise exception 'Documente sus observaciones al no referir un resultado positivo o no evaluable' using errcode = '22023';
  end if;

  insert into public.clinical_reviews (organization_id, screening_id, ai_assessment_id, reviewer_id, decision, observations)
  values (v.organization_id, v.id, v_ai.id, (select auth.uid()), p_decision, nullif(btrim(p_observations), ''))
  returning id into v_id;

  if p_decision = 'no_referral_needed' then
    update public.referrals
    set status = 'cancelled', closed_at = now(), closed_by = (select auth.uid()),
        closure_reason = 'Revisor clínico determinó que no requiere referido en este momento.'
    where screening_id = v.id and status in ('pending', 'contacting', 'scheduled');
    perform private.set_transition_reason('Revisión clínica: no requiere referido');
    update public.screenings set status = 'completed' where id = v.id;
  elsif p_decision in ('refer_routine', 'refer_urgent') then
    if exists (select 1 from public.referrals where screening_id = v.id and status in ('pending', 'contacting', 'scheduled')) then
      update public.referrals
      set priority = case when p_decision = 'refer_urgent' then 'urgent'::public.referral_priority else priority end,
          reason = 'Referido confirmado por revisor clínico.'
      where screening_id = v.id and status in ('pending', 'contacting', 'scheduled');
    else
      insert into public.referrals (organization_id, screening_id, patient_id, priority, reason, status, created_by, due_by)
      values (v.organization_id, v.id, v.patient_id,
              case when p_decision = 'refer_urgent' then 'urgent'::public.referral_priority else 'routine'::public.referral_priority end,
              'Referido confirmado por revisor clínico.', 'pending', (select auth.uid()),
              current_date + case when p_decision = 'refer_urgent' then 7 else 30 end);
    end if;
    perform private.set_transition_reason('Revisión clínica: referido requerido');
    update public.screenings set status = 'referral_required' where id = v.id;
    perform private.notify_role(v.organization_id, '{coordinator}', 'referral.required',
      jsonb_build_object('screening_id', v.id), 'screening', v.id);
  else
    -- Repetir imágenes: se reemplazan las de calidad insuficiente (o ambas si no hay datos de calidad).
    update public.eye_images
    set is_current = false, superseded_at = now(), superseded_reason = 'Revisor solicitó repetición'
    where screening_id = v.id and is_current and (
      (eye = 'right' and coalesce(v_ai.right_eye_quality::text, 'ungradable') in ('poor', 'ungradable'))
      or (eye = 'left' and coalesce(v_ai.left_eye_quality::text, 'ungradable') in ('poor', 'ungradable'))
    );
    if (select count(*) from public.eye_images where screening_id = v.id and is_current) = 2 then
      update public.eye_images set is_current = false, superseded_at = now(), superseded_reason = 'Revisor solicitó repetición'
      where screening_id = v.id and is_current;
    end if;
    perform private.set_transition_reason('Revisión clínica: repetir imágenes');
    update public.screenings set status = 'images_pending' where id = v.id;
  end if;
  return v_id;
end;
$$;

create or replace function public.cancel_screening(p_screening_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v public.screenings;
begin
  v := private.lock_screening(p_screening_id, '{org_admin,coordinator}');
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Indique el motivo de la cancelación' using errcode = '22023';
  end if;
  perform private.set_transition_reason(btrim(p_reason));
  update public.screenings set status = 'cancelled', cancelled_reason = btrim(p_reason) where id = v.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Referidos y seguimiento
-- ---------------------------------------------------------------------------
create or replace function private.lock_referral(p_referral_id uuid)
returns public.referrals
language plpgsql
security definer
set search_path = ''
as $$
declare r public.referrals;
begin
  select * into r from public.referrals where id = p_referral_id for update;
  if not found then
    raise exception 'Referido no encontrado' using errcode = 'P0002';
  end if;
  if not private.has_role(r.organization_id, '{org_admin,coordinator}') then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;
  return r;
end;
$$;

create or replace function private.require_reviewed_screening(p_screening_id uuid)
returns public.screenings
language plpgsql
security definer
set search_path = ''
as $$
declare v public.screenings;
begin
  select * into v from public.screenings where id = p_screening_id for update;
  if v.status not in ('referral_required', 'follow_up_in_progress') then
    raise exception 'El estudio necesita revisión clínica antes de coordinar el referido' using errcode = 'P0001', hint = 'review_required';
  end if;
  return v;
end;
$$;

create or replace function public.create_referral(
  p_screening_id uuid, p_provider_id uuid, p_priority public.referral_priority, p_reason text, p_due_by date default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.screenings;
  v_id uuid;
begin
  v := private.lock_screening(p_screening_id, '{org_admin,coordinator}');
  if v.status not in ('clinical_review_pending', 'referral_required', 'follow_up_in_progress') then
    raise exception 'Este estudio no admite referidos en su estado actual' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Indique el motivo del referido' using errcode = '22023';
  end if;
  select id into v_id from public.referrals where screening_id = v.id and status in ('pending', 'contacting', 'scheduled');
  if v_id is not null then
    update public.referrals set referral_provider_id = coalesce(p_provider_id, referral_provider_id), priority = p_priority,
      reason = btrim(p_reason), due_by = coalesce(p_due_by, due_by)
    where id = v_id;
    return v_id;
  end if;
  insert into public.referrals (organization_id, screening_id, patient_id, referral_provider_id, priority, reason, status, created_by, due_by)
  values (v.organization_id, v.id, v.patient_id, p_provider_id, p_priority, btrim(p_reason), 'pending', (select auth.uid()),
          coalesce(p_due_by, current_date + case when p_priority = 'urgent' then 7 else 30 end))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.update_referral(
  p_referral_id uuid, p_provider_id uuid, p_priority public.referral_priority, p_due_by date default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r public.referrals;
begin
  r := private.lock_referral(p_referral_id);
  if r.status not in ('pending', 'contacting', 'scheduled') then
    raise exception 'El referido ya está cerrado' using errcode = 'P0001';
  end if;
  update public.referrals set referral_provider_id = p_provider_id, priority = p_priority, due_by = coalesce(p_due_by, due_by)
  where id = r.id;
end;
$$;

create or replace function public.log_follow_up_attempt(
  p_referral_id uuid, p_method public.contact_method, p_outcome public.follow_up_outcome, p_notes text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.referrals;
  v public.screenings;
  v_id uuid;
begin
  r := private.lock_referral(p_referral_id);
  if r.status not in ('pending', 'contacting', 'scheduled') then
    raise exception 'El referido ya está cerrado' using errcode = 'P0001';
  end if;
  v := private.require_reviewed_screening(r.screening_id);

  insert into public.follow_up_attempts (organization_id, referral_id, patient_id, method, outcome, notes, attempted_by)
  values (r.organization_id, r.id, r.patient_id, p_method, p_outcome, nullif(btrim(p_notes), ''), (select auth.uid()))
  returning id into v_id;

  if r.status = 'pending' then
    update public.referrals set status = 'contacting' where id = r.id;
  end if;
  if v.status = 'referral_required' then
    perform private.set_transition_reason('Seguimiento iniciado');
    update public.screenings set status = 'follow_up_in_progress' where id = v.id;
  end if;
  return v_id;
end;
$$;

create or replace function public.schedule_appointment(
  p_referral_id uuid,
  p_scheduled_for timestamptz,
  p_provider_id uuid default null,
  p_transport_arranged boolean default false,
  p_notes text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.referrals;
  v public.screenings;
  v_provider uuid;
  v_id uuid;
  v_patient public.patients;
  v_consent public.consents;
begin
  r := private.lock_referral(p_referral_id);
  if r.status not in ('pending', 'contacting', 'scheduled') then
    raise exception 'El referido ya está cerrado' using errcode = 'P0001';
  end if;
  v := private.require_reviewed_screening(r.screening_id);
  v_provider := coalesce(p_provider_id, r.referral_provider_id);
  if v_provider is null then
    raise exception 'Seleccione el proveedor del referido' using errcode = '22023';
  end if;
  if p_scheduled_for is null then
    raise exception 'Indique la fecha de la cita' using errcode = '22023';
  end if;

  update public.appointments set status = 'rescheduled' where referral_id = r.id and status = 'scheduled';
  insert into public.appointments (organization_id, referral_id, patient_id, referral_provider_id, scheduled_for,
                                   transport_arranged, notes, created_by)
  values (r.organization_id, r.id, r.patient_id, v_provider, p_scheduled_for, coalesce(p_transport_arranged, false),
          nullif(btrim(p_notes), ''), (select auth.uid()))
  returning id into v_id;

  update public.referrals set status = 'scheduled', referral_provider_id = v_provider where id = r.id;
  if v.status = 'referral_required' then
    perform private.set_transition_reason('Cita programada');
    update public.screenings set status = 'follow_up_in_progress' where id = v.id;
  end if;

  -- Recordatorio de cita (sin información clínica). Se bloquea si el paciente no aceptó recordatorios.
  select * into v_patient from public.patients where id = r.patient_id;
  select * into v_consent from public.consents where patient_id = r.patient_id and status = 'granted'
  order by obtained_at desc limit 1;
  insert into public.notifications (organization_id, patient_id, channel, template_key, payload, status, status_detail,
                                    scheduled_for, related_entity_type, related_entity_id)
  values (r.organization_id, r.patient_id,
          case v_patient.preferred_contact_method when 'whatsapp' then 'whatsapp'::public.notification_channel
               when 'email' then 'email'::public.notification_channel else 'sms'::public.notification_channel end,
          'appointment.reminder',
          jsonb_build_object('appointment_id', v_id, 'language', v_patient.preferred_language),
          case when coalesce(v_consent.accepts_reminders, false) then 'queued'::public.notification_status else 'blocked'::public.notification_status end,
          case when coalesce(v_consent.accepts_reminders, false) then null else 'El paciente no autorizó recordatorios' end,
          greatest(now(), p_scheduled_for - interval '2 days'), 'appointment', v_id);
  return v_id;
end;
$$;

create or replace function public.update_appointment_status(
  p_appointment_id uuid, p_status public.appointment_status, p_notes text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.appointments;
  r public.referrals;
begin
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'Cita no encontrada' using errcode = 'P0002';
  end if;
  r := private.lock_referral(a.referral_id);
  if a.status <> 'scheduled' then
    raise exception 'Solo se actualizan citas programadas' using errcode = 'P0001';
  end if;
  if p_status not in ('completed', 'no_show', 'cancelled') then
    raise exception 'Estado de cita inválido' using errcode = '22023';
  end if;
  update public.appointments set status = p_status,
    notes = coalesce(nullif(btrim(p_notes), ''), notes) where id = a.id;
  if p_status in ('no_show', 'cancelled') and r.status = 'scheduled' then
    update public.referrals set status = 'contacting' where id = r.id;
    perform private.notify_role(r.organization_id, '{coordinator}', 'followup.missed_appointment',
      jsonb_build_object('referral_id', r.id), 'referral', r.id);
  end if;
end;
$$;

create or replace function public.complete_referral(p_referral_id uuid, p_outcome_notes text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.referrals;
  v public.screenings;
begin
  r := private.lock_referral(p_referral_id);
  if r.status not in ('pending', 'contacting', 'scheduled') then
    raise exception 'El referido ya está cerrado' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.appointments where referral_id = r.id and status = 'completed') then
    raise exception 'Registre la cita como completada antes de cerrar el referido' using errcode = 'P0001';
  end if;
  v := private.require_reviewed_screening(r.screening_id);
  update public.referrals
  set status = 'completed', specialist_evaluation_completed = true, closed_at = now(), closed_by = (select auth.uid()),
      outcome_notes = nullif(btrim(p_outcome_notes), '')
  where id = r.id;
  if v.status = 'referral_required' then
    perform private.set_transition_reason('Evaluación especializada completada');
    update public.screenings set status = 'follow_up_in_progress' where id = v.id;
  end if;
  perform private.set_transition_reason('Evaluación especializada completada');
  update public.screenings set status = 'completed' where id = v.id;
end;
$$;

create or replace function public.close_referral(p_referral_id uuid, p_status public.referral_status, p_justification text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.referrals;
  v public.screenings;
begin
  r := private.lock_referral(p_referral_id);
  if p_status not in ('declined', 'unable_to_contact', 'cancelled') then
    raise exception 'Motivo de cierre inválido' using errcode = '22023';
  end if;
  if r.status not in ('pending', 'contacting', 'scheduled') then
    raise exception 'El referido ya está cerrado' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_justification, ''))) < 10 then
    raise exception 'La justificación debe tener al menos 10 caracteres' using errcode = '22023';
  end if;
  select * into v from public.screenings where id = r.screening_id for update;
  if v.status <> 'follow_up_in_progress' then
    raise exception 'Registre al menos un intento de contacto antes de cerrar el referido' using errcode = 'P0001';
  end if;
  update public.appointments set status = 'cancelled' where referral_id = r.id and status = 'scheduled';
  update public.referrals
  set status = p_status, closed_at = now(), closed_by = (select auth.uid()), closure_reason = btrim(p_justification)
  where id = r.id;
  perform private.set_transition_reason('Caso cerrado: ' || btrim(p_justification));
  update public.screenings set status = 'completed' where id = v.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Auditoría de lecturas sensibles y exportaciones (invocadas por el servidor)
-- ---------------------------------------------------------------------------
create or replace function public.log_sensitive_access(
  p_organization_id uuid, p_action text, p_entity_type text, p_entity_id text, p_details jsonb default '{}'::jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_member(p_organization_id) then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;
  if p_action not like 'view.%' and p_action not like 'export.%' and p_action not like 'download.%' then
    raise exception 'Acción de auditoría no permitida' using errcode = '22023';
  end if;
  perform private.log_audit(p_organization_id, p_action, p_entity_type, p_entity_id, p_details);
end;
$$;

-- ---------------------------------------------------------------------------
-- Administración de miembros
-- ---------------------------------------------------------------------------
create or replace function public.set_member_role(p_member_id uuid, p_role public.app_role, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare m public.organization_members;
begin
  select * into m from public.organization_members where id = p_member_id for update;
  if not found then
    raise exception 'Miembro no encontrado' using errcode = 'P0002';
  end if;
  if not private.has_role(m.organization_id, '{org_admin}') then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;
  if m.user_id = (select auth.uid()) and (p_role <> 'org_admin' or not p_active) then
    raise exception 'No puede quitarse a sí mismo el rol de administrador' using errcode = 'P0001';
  end if;
  update public.organization_members set role = p_role, active = p_active where id = m.id;
end;
$$;

create or replace function public.add_organization_member(p_organization_id uuid, p_user_id uuid, p_role public.app_role)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.has_role(p_organization_id, '{org_admin}') then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;
  insert into public.organization_members (organization_id, user_id, role, invited_by)
  values (p_organization_id, p_user_id, p_role, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos de ejecución
-- ---------------------------------------------------------------------------
grant execute on function public.find_possible_duplicates(uuid, text, text, date, text, text, uuid) to authenticated;
grant execute on function public.record_consent(uuid, text, public.preferred_language, text, text, boolean, uuid) to authenticated;
grant execute on function public.withdraw_consent(uuid, text) to authenticated;
grant execute on function public.create_screening(uuid, uuid, uuid, text, text) to authenticated;
grant execute on function public.confirm_screening_identity(uuid) to authenticated;
grant execute on function public.register_eye_image(uuid, public.eye_side, text, text, integer, integer, integer, text, jsonb) to authenticated;
grant execute on function public.request_image_retake(uuid, public.eye_side, text) to authenticated;
grant execute on function public.request_analysis(uuid, uuid) to authenticated;
grant execute on function public.submit_clinical_review(uuid, public.review_decision, text) to authenticated;
grant execute on function public.cancel_screening(uuid, text) to authenticated;
grant execute on function public.create_referral(uuid, uuid, public.referral_priority, text, date) to authenticated;
grant execute on function public.update_referral(uuid, uuid, public.referral_priority, date) to authenticated;
grant execute on function public.log_follow_up_attempt(uuid, public.contact_method, public.follow_up_outcome, text) to authenticated;
grant execute on function public.schedule_appointment(uuid, timestamptz, uuid, boolean, text) to authenticated;
grant execute on function public.update_appointment_status(uuid, public.appointment_status, text) to authenticated;
grant execute on function public.complete_referral(uuid, text) to authenticated;
grant execute on function public.close_referral(uuid, public.referral_status, text) to authenticated;
grant execute on function public.log_sensitive_access(uuid, text, text, text, jsonb) to authenticated;
grant execute on function public.set_member_role(uuid, public.app_role, boolean) to authenticated;
grant execute on function public.add_organization_member(uuid, uuid, public.app_role) to authenticated;

revoke execute on function public.record_ai_result(uuid, uuid, text, text, text, public.ai_result, public.ai_result, public.ai_result, public.image_quality, public.image_quality, timestamptz, jsonb, text, text, boolean) from authenticated, anon, public;
revoke execute on function public.record_ai_failure(uuid, uuid, text) from authenticated, anon, public;
grant execute on function public.record_ai_result(uuid, uuid, text, text, text, public.ai_result, public.ai_result, public.ai_result, public.image_quality, public.image_quality, timestamptz, jsonb, text, text, boolean) to service_role;
grant execute on function public.record_ai_failure(uuid, uuid, text) to service_role;
grant execute on all functions in schema private to authenticated, service_role;

-- >>> supabase/migrations/20261201000004_storage.sql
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

-- >>> supabase/migrations/20261201000005_reporting.sql
-- RetinaRural PR · Métricas y reportes agregados (sin identificadores de pacientes)

create or replace function public.dashboard_metrics(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v jsonb;
begin
  if not private.has_role(p_organization_id, '{org_admin,coordinator,reviewer}') then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;

  with latest_ai as (
    select distinct on (a.screening_id) a.screening_id, a.overall_result, a.analyzed_at
    from public.ai_assessments a
    where a.organization_id = p_organization_id
    order by a.screening_id, a.created_at desc
  ), scr as (
    select s.* from public.screenings s
    where s.organization_id = p_organization_id and s.deleted_at is null
  ), refs as (
    select r.* from public.referrals r where r.organization_id = p_organization_id
  )
  select jsonb_build_object(
    'patients_pending_screening', (
      select count(*) from public.patients p
      where p.organization_id = p_organization_id and p.deleted_at is null and p.diabetes_confirmed
        and (p.last_retinal_exam_date is null or p.last_retinal_exam_date < current_date - 365)
        and not exists (
          select 1 from scr s join latest_ai la on la.screening_id = s.id
          where s.patient_id = p.id and la.overall_result <> 'ungradable' and la.analyzed_at > now() - interval '365 days'
        )
    ),
    'screenings_performed', (select count(*) from latest_ai),
    'positive_results', (select count(*) from latest_ai where overall_result in ('referable_dr_detected', 'vision_threatening_dr_suspected')),
    'vision_threatening', (select count(*) from latest_ai where overall_result = 'vision_threatening_dr_suspected'),
    'ungradable_results', (select count(*) from latest_ai where overall_result = 'ungradable'),
    'pending_review', (select count(*) from scr where status = 'clinical_review_pending'),
    'referrals_pending', (select count(*) from refs where status in ('pending', 'contacting', 'scheduled')),
    'appointments_scheduled', (
      select count(*) from public.appointments ap
      where ap.organization_id = p_organization_id and ap.status = 'scheduled' and ap.scheduled_for >= now() - interval '1 day'
    ),
    'cases_without_follow_up', (
      select count(*) from refs r
      where r.status in ('pending', 'contacting')
        and r.created_at < now() - interval '7 days'
        and not exists (
          select 1 from public.follow_up_attempts f
          where f.referral_id = r.id and f.attempted_at > now() - interval '14 days'
        )
    ),
    'screening_completion_rate', (
      select case when count(*) filter (where status <> 'cancelled') = 0 then null
             else round(100.0 * count(*) filter (where status = 'completed') / count(*) filter (where status <> 'cancelled'), 1) end
      from scr
    ),
    'referral_completion_rate', (
      select case when count(*) filter (where status <> 'cancelled') = 0 then null
             else round(100.0 * count(*) filter (where status = 'completed') / count(*) filter (where status <> 'cancelled'), 1) end
      from refs
    ),
    'avg_days_screening_to_referral_completed', (
      select round(avg(extract(epoch from (r.closed_at - la.analyzed_at)) / 86400.0)::numeric, 1)
      from refs r join latest_ai la on la.screening_id = r.screening_id
      where r.status = 'completed'
    ),
    'status_counts', (
      select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
      from (select status::text, count(*) n from scr group by status) x
    ),
    'result_counts', (
      select coalesce(jsonb_object_agg(overall_result, n), '{}'::jsonb)
      from (select overall_result::text, count(*) n from latest_ai group by overall_result) x
    )
  ) into v;
  return v;
end;
$$;

-- Reporte agregado. p_group_by: organization | location | municipality | event | technician | status | result | referral_status | month
create or replace function public.screening_report(
  p_organization_id uuid,
  p_group_by text,
  p_from date default null,
  p_to date default null,
  p_location_id uuid default null,
  p_municipality text default null,
  p_event_id uuid default null,
  p_technician_id uuid default null,
  p_status public.screening_status default null,
  p_result public.ai_result default null
) returns table (
  group_key text,
  group_label text,
  screenings bigint,
  completed bigint,
  cancelled bigint,
  positive bigint,
  vision_threatening bigint,
  ungradable bigint,
  negative bigint,
  referrals bigint,
  referrals_completed bigint,
  referrals_open bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role(p_organization_id, '{org_admin,coordinator}') then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;
  if p_group_by not in ('organization','location','municipality','event','technician','status','result','referral_status','month') then
    raise exception 'Agrupación no válida' using errcode = '22023';
  end if;

  return query
  with latest_ai as (
    select distinct on (a.screening_id) a.screening_id, a.overall_result
    from public.ai_assessments a where a.organization_id = p_organization_id
    order by a.screening_id, a.created_at desc
  ), latest_ref as (
    select distinct on (r.screening_id) r.screening_id, r.status
    from public.referrals r where r.organization_id = p_organization_id
    order by r.screening_id, r.created_at desc
  ), base as (
    select s.id, s.status, la.overall_result, lr.status as ref_status,
      case p_group_by
        when 'organization' then o.id::text
        when 'location' then l.id::text
        when 'municipality' then p.municipality
        when 'event' then coalesce(e.id::text, 'none')
        when 'technician' then s.operator_id::text
        when 'status' then s.status::text
        when 'result' then coalesce(la.overall_result::text, 'none')
        when 'referral_status' then coalesce(lr.status::text, 'none')
        when 'month' then to_char(s.created_at, 'YYYY-MM')
      end as gkey,
      case p_group_by
        when 'organization' then o.name
        when 'location' then l.name
        when 'municipality' then p.municipality
        when 'event' then coalesce(e.name || ' (' || e.event_date::text || ')', 'Sin jornada')
        when 'technician' then coalesce(nullif(pr.full_name, ''), 'Usuario')
        when 'status' then s.status::text
        when 'result' then coalesce(la.overall_result::text, 'none')
        when 'referral_status' then coalesce(lr.status::text, 'none')
        when 'month' then to_char(s.created_at, 'YYYY-MM')
      end as glabel
    from public.screenings s
    join public.organizations o on o.id = s.organization_id
    join public.locations l on l.id = s.location_id
    join public.patients p on p.id = s.patient_id
    left join public.screening_events e on e.id = s.screening_event_id
    left join public.profiles pr on pr.id = s.operator_id
    left join latest_ai la on la.screening_id = s.id
    left join latest_ref lr on lr.screening_id = s.id
    where s.organization_id = p_organization_id and s.deleted_at is null
      and (p_from is null or s.created_at >= p_from)
      and (p_to is null or s.created_at < p_to + 1)
      and (p_location_id is null or s.location_id = p_location_id)
      and (p_municipality is null or p.municipality = p_municipality)
      and (p_event_id is null or s.screening_event_id = p_event_id)
      and (p_technician_id is null or s.operator_id = p_technician_id)
      and (p_status is null or s.status = p_status)
      and (p_result is null or la.overall_result = p_result)
  )
  select b.gkey, max(b.glabel),
    count(*),
    count(*) filter (where b.status = 'completed'),
    count(*) filter (where b.status = 'cancelled'),
    count(*) filter (where b.overall_result in ('referable_dr_detected', 'vision_threatening_dr_suspected')),
    count(*) filter (where b.overall_result = 'vision_threatening_dr_suspected'),
    count(*) filter (where b.overall_result = 'ungradable'),
    count(*) filter (where b.overall_result = 'no_referable_dr_detected'),
    count(*) filter (where b.ref_status is not null),
    count(*) filter (where b.ref_status = 'completed'),
    count(*) filter (where b.ref_status in ('pending', 'contacting', 'scheduled'))
  from base b
  group by b.gkey
  order by 3 desc, 2;
end;
$$;

grant execute on function public.dashboard_metrics(uuid) to authenticated;
grant execute on function public.screening_report(uuid, text, date, date, uuid, text, uuid, uuid, public.screening_status, public.ai_result) to authenticated;

-- >>> supabase/migrations/20261202000006_service_role_grants.sql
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

-- >>> supabase/seed.sql
-- =============================================================================
-- RetinaRural PR · DATOS DE DEMOSTRACIÓN
-- Todos los nombres, teléfonos y expedientes son FICTICIOS. No representan personas reales.
-- Contraseña de todos los usuarios demo: RetinaDemo2026!
-- Las imágenes de los estudios se cargan con: npm run seed:storage
-- =============================================================================

select set_config('app.seeding', 'on', false);

do $$
declare
  v_pw text := extensions.crypt('RetinaDemo2026!', extensions.gen_salt('bf'));
  u record;
  -- Organizaciones y ubicaciones
  org_a uuid := md5('org-a')::uuid;
  org_b uuid := md5('org-b')::uuid;
  loc_a1 uuid := md5('loc-a1')::uuid;
  loc_a2 uuid := md5('loc-a2')::uuid;
  loc_b1 uuid := md5('loc-b1')::uuid;
  -- Usuarios
  a_admin uuid := md5('user-a-admin')::uuid;
  a_coord uuid := md5('user-a-coord')::uuid;
  a_tech uuid := md5('user-a-tech')::uuid;
  a_tech2 uuid := md5('user-a-tech2')::uuid;
  a_rev uuid := md5('user-a-rev')::uuid;
  b_admin uuid := md5('user-b-admin')::uuid;
  b_coord uuid := md5('user-b-coord')::uuid;
  b_tech uuid := md5('user-b-tech')::uuid;
  b_rev uuid := md5('user-b-rev')::uuid;
  -- Proveedores de referido
  prov_a1 uuid := md5('prov-a1')::uuid;
  prov_a2 uuid := md5('prov-a2')::uuid;
  prov_a3 uuid := md5('prov-a3')::uuid;
  prov_b1 uuid := md5('prov-b1')::uuid;
  -- Jornadas
  ev_today uuid := md5('event-a-today')::uuid;
  ev_past uuid := md5('event-a-past')::uuid;
  ev_future uuid := md5('event-a-future')::uuid;
  ev_b uuid := md5('event-b-1')::uuid;

  first_names text[] := array['Carmen','José','Ana','Luis','Rosa','Miguel','Elena','Rafael','Lucía','Pedro',
    'Isabel','Jorge','Marta','Ángel','Teresa','Héctor','Gloria','Ramón','Nilda','Edwin','Iris','Wilfredo','Sonia','Víctor',
    'Daisy','Orlando','Migdalia','Félix','Brenda','Samuel'];
  last_names text[] := array['Rivera Demo','Torres Ficticio','Colón Ejemplo','Santiago Prueba','Ortiz Demo','Cruz Ficticio',
    'Morales Ejemplo','Reyes Prueba','Díaz Demo','Vázquez Ficticio','Rosario Ejemplo','Medina Prueba','Figueroa Demo',
    'Ramos Ficticio','Negrón Ejemplo','Acevedo Prueba','Quiñones Demo','Pagán Ficticio','Soto Ejemplo','Maldonado Prueba',
    'Burgos Demo','Nieves Ficticio','Ayala Ejemplo','Vega Prueba','Matos Demo','Lugo Ficticio','Feliciano Ejemplo',
    'Cintrón Prueba','Padilla Demo','Serrano Ficticio'];
  municipalities_a text[] := array['Utuado','Jayuya','Adjuntas','Lares','Ciales','Utuado','Jayuya','Orocovis'];
  municipalities_b text[] := array['Ponce','Juana Díaz','Peñuelas','Guayanilla','Santa Isabel','Coamo'];
  i integer;
  v_patient uuid;
  v_org uuid;
  v_loc uuid;
  v_consent uuid;
  v_scr uuid;
  v_ai uuid;
  v_ref uuid;
  v_status public.screening_status;
  v_result public.ai_result;
  v_created timestamptz;
begin
  -- ---------------------------------------------------------------- Usuarios
  for u in
    select * from (values
      (a_admin, 'admin@montana.demo.test', 'Admin Demo Montaña'),
      (a_coord, 'coordinadora@montana.demo.test', 'Coordinadora Demo Montaña'),
      (a_tech, 'tecnico@montana.demo.test', 'Técnico Demo Montaña'),
      (a_tech2, 'tecnico2@montana.demo.test', 'Técnica Demo Montaña 2'),
      (a_rev, 'revisor@montana.demo.test', 'Revisor Clínico Demo Montaña'),
      (b_admin, 'admin@costasur.demo.test', 'Admin Demo Costa Sur'),
      (b_coord, 'coordinador@costasur.demo.test', 'Coordinador Demo Costa Sur'),
      (b_tech, 'tecnico@costasur.demo.test', 'Técnico Demo Costa Sur'),
      (b_rev, 'revisor@costasur.demo.test', 'Revisora Clínica Demo Costa Sur')
    ) as t(id, email, full_name)
  loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
      phone_change, phone_change_token, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, v_pw, now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.full_name), now(), now(),
      '', '', '', '', '', '', '', '');
    insert into auth.identities (user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now());
  end loop;

  -- ---------------------------------------------------------------- Organizaciones
  insert into public.organizations (id, name, slug, is_demo) values
    (org_a, 'Red Demo Salud Montaña (DEMO)', 'demo-montana', true),
    (org_b, 'Centro Demo Costa Sur (DEMO)', 'demo-costa-sur', true);

  insert into public.locations (id, organization_id, name, kind, municipality, address) values
    (loc_a1, org_a, 'Clínica Primaria Demo Utuado', 'primary_clinic', 'Utuado', 'Calle Ficticia 1, Utuado'),
    (loc_a2, org_a, 'Centro Comunitario Demo Jayuya', 'community_center', 'Jayuya', 'Carr. Demo 144, Jayuya'),
    (loc_b1, org_b, 'Centro de Envejecientes Demo Ponce', 'elderly_center', 'Ponce', 'Ave. Ejemplo 22, Ponce');

  insert into public.organization_members (organization_id, user_id, role, default_location_id) values
    (org_a, a_admin, 'org_admin', loc_a1),
    (org_a, a_coord, 'coordinator', loc_a1),
    (org_a, a_tech, 'technician', loc_a1),
    (org_a, a_tech2, 'technician', loc_a2),
    (org_a, a_rev, 'reviewer', loc_a1),
    (org_b, b_admin, 'org_admin', loc_b1),
    (org_b, b_coord, 'coordinator', loc_b1),
    (org_b, b_tech, 'technician', loc_b1),
    (org_b, b_rev, 'reviewer', loc_b1);

  insert into public.referral_providers (id, organization_id, name, specialty, phone, address, municipality) values
    (prov_a1, org_a, 'Oftalmología Demo Arecibo', 'ophthalmology', '787-555-0101', 'Edif. Ficticio 3, Arecibo', 'Arecibo'),
    (prov_a2, org_a, 'Óptica Demo Utuado', 'optometry', '787-555-0102', 'Calle Demo 9, Utuado', 'Utuado'),
    (prov_a3, org_a, 'Especialista en Retina Demo San Juan', 'retina_specialist', '787-555-0103', 'Torre Ejemplo, San Juan', 'San Juan'),
    (prov_b1, org_b, 'Oftalmología Demo Ponce', 'ophthalmology', '787-555-0201', 'Ave. Ficticia 5, Ponce', 'Ponce');

  insert into public.integration_configs (organization_id, kind, provider_key, display_name, settings, enabled) values
    (org_a, 'retinal_ai', 'mock', 'Proveedor simulado (demostración)', '{"latency_ms": 1200}', true),
    (org_a, 'notification', 'mock', 'Notificaciones simuladas', '{}', true),
    (org_b, 'retinal_ai', 'mock', 'Proveedor simulado (demostración)', '{"latency_ms": 1200}', true),
    (org_b, 'notification', 'mock', 'Notificaciones simuladas', '{}', true);

  -- ---------------------------------------------------------------- Jornadas
  insert into public.screening_events (id, organization_id, location_id, name, event_date, status, notes, created_by) values
    (ev_today, org_a, loc_a1, 'Jornada Demo Utuado', current_date, 'in_progress', 'Jornada de demostración del día.', a_coord),
    (ev_past, org_a, loc_a2, 'Jornada Demo Jayuya', current_date - 20, 'completed', 'Jornada de demostración completada.', a_coord),
    (ev_future, org_a, loc_a2, 'Jornada Demo Centro Comunitario', current_date + 14, 'planned', null, a_coord),
    (ev_b, org_b, loc_b1, 'Jornada Demo Ponce', current_date - 5, 'in_progress', null, b_coord);

  -- ---------------------------------------------------------------- Pacientes
  for i in 1..30 loop
    v_patient := md5('patient-' || i)::uuid;
    v_org := case when i <= 24 then org_a else org_b end;
    v_loc := case when i <= 24 then (case when i % 2 = 0 then loc_a2 else loc_a1 end) else loc_b1 end;
    insert into public.patients (id, organization_id, medical_record_number, first_name, last_name, date_of_birth, sex,
      phone, preferred_contact_method, municipality, preferred_language, primary_location_id, diabetes_confirmed,
      last_retinal_exam_date, needs_transport, created_by, created_at)
    values (v_patient, v_org, 'DEMO-' || lpad(i::text, 4, '0'), first_names[i], last_names[i],
      date '1950-01-01' + (i * 397 % 9000), case when i % 2 = 0 then 'female'::public.sex_recorded else 'male'::public.sex_recorded end,
      '787-555-' || lpad((1000 + i)::text, 4, '0'),
      (array['phone','sms','whatsapp','phone']::public.contact_method[])[1 + i % 4],
      case when i <= 24 then municipalities_a[1 + i % 8] else municipalities_b[1 + i % 6] end,
      case when i % 7 = 0 then 'en'::public.preferred_language else 'es'::public.preferred_language end,
      v_loc, true,
      case when i % 3 = 0 then current_date - 500 else null end,
      i % 4 = 0,
      case when i <= 24 then a_coord else b_coord end,
      now() - interval '60 days');

    if i % 5 = 0 then
      insert into public.patient_contacts (organization_id, patient_id, full_name, relationship, phone, created_by)
      values (v_org, v_patient, 'Familiar Demo ' || i, 'Hijo/a', '787-555-' || lpad((2000 + i)::text, 4, '0'),
              case when i <= 24 then a_coord else b_coord end);
    end if;
  end loop;

  -- Paciente de ejemplo para la prueba de duplicados (mismo nombre y fecha que DEMO-0003, sin expediente)
  -- se crea en las pruebas; aquí no se duplica.

  -- ---------------------------------------------------------------- Asignaciones
  insert into public.screening_assignments (organization_id, screening_event_id, patient_id, technician_id, status, created_by)
  select org_a, ev_today, md5('patient-' || g)::uuid, a_tech, 'pending', a_coord from unnest(array[1,2,3,4,5,6,20,21,22]) g;
  insert into public.screening_assignments (organization_id, screening_event_id, patient_id, technician_id, status, created_by)
  select org_a, ev_past, md5('patient-' || g)::uuid, a_tech2, 'screened', a_coord from generate_series(7, 19) g;
  insert into public.screening_assignments (organization_id, screening_event_id, patient_id, technician_id, status, created_by)
  select org_a, ev_future, md5('patient-' || g)::uuid, a_tech, 'pending', a_coord from unnest(array[23,24]) g;
  insert into public.screening_assignments (organization_id, screening_event_id, patient_id, technician_id, status, created_by)
  select org_b, ev_b, md5('patient-' || g)::uuid, b_tech, 'pending', b_coord from generate_series(25, 27) g;

  -- ---------------------------------------------------------------- Estudios en todos los estados
  for u in
    select * from (values
      -- (paciente, estado, resultado IA)
      (1, 'draft', null),
      (2, 'consent_pending', null),
      (3, 'images_pending', null),
      (4, 'ready_for_analysis', null),
      (5, 'analysis_failed', null),
      (6, 'analysis_in_progress', null),
      (7, 'result_available', 'no_referable_dr_detected'),
      (8, 'clinical_review_pending', 'no_referable_dr_detected'),
      (9, 'clinical_review_pending', 'referable_dr_detected'),
      (10, 'clinical_review_pending', 'ungradable'),
      (11, 'clinical_review_pending', 'vision_threatening_dr_suspected'),
      (12, 'referral_required', 'referable_dr_detected'),
      (13, 'follow_up_in_progress', 'referable_dr_detected'),
      (14, 'follow_up_in_progress', 'vision_threatening_dr_suspected'),
      (15, 'completed', 'no_referable_dr_detected'),
      (16, 'completed', 'referable_dr_detected'),
      (17, 'completed', 'referable_dr_detected'),
      (18, 'cancelled', null),
      (19, 'completed', 'no_referable_dr_detected'),
      (25, 'clinical_review_pending', 'referable_dr_detected'),
      (26, 'completed', 'no_referable_dr_detected'),
      (27, 'images_pending', null)
    ) as t(pidx, status, result)
  loop
    v_patient := md5('patient-' || u.pidx)::uuid;
    v_org := case when u.pidx <= 24 then org_a else org_b end;
    v_scr := md5('screening-' || u.pidx)::uuid;
    v_status := u.status::public.screening_status;
    v_result := u.result::public.ai_result;
    v_created := case when u.pidx = 19 then now() - interval '400 days'
                      when u.pidx between 7 and 18 then (current_date - 20)::timestamptz + interval '10 hours'
                      else now() - interval '2 hours' end;
    v_consent := null;

    if v_status not in ('draft', 'consent_pending') then
      v_consent := md5('consent-' || u.pidx)::uuid;
      insert into public.consents (id, organization_id, patient_id, document_version, language, status, accepts_reminders,
                                   signed_name, obtained_by, obtained_at)
      values (v_consent, v_org, v_patient, 'es-2026.1', 'es', 'granted', u.pidx % 2 = 0,
              (select first_name || ' ' || last_name from public.patients where id = v_patient),
              case when v_org = org_a then a_tech else b_tech end, v_created - interval '5 minutes');
    end if;

    insert into public.screenings (id, organization_id, patient_id, screening_event_id, assignment_id, location_id,
      operator_id, camera_model, camera_serial, status, consent_id, identity_verified_at, identity_verified_by,
      analysis_idempotency_key, analysis_attempts, analysis_submitted_at, ai_provider, external_study_id, last_error,
      cancelled_reason, completed_at, created_at)
    values (v_scr, v_org, v_patient,
      case when v_org = org_b then ev_b when u.pidx <= 6 then ev_today else ev_past end,
      (select id from public.screening_assignments a where a.patient_id = v_patient and a.screening_event_id =
        case when v_org = org_b then ev_b when u.pidx <= 6 then ev_today else ev_past end),
      case when v_org = org_b then loc_b1 when u.pidx <= 6 then loc_a1 else loc_a2 end,
      case when v_org = org_b then b_tech when u.pidx <= 6 then a_tech else a_tech2 end,
      'Cámara de fondo de ojo DEMO', 'DEMO-CAM-00' || (1 + u.pidx % 3),
      v_status, v_consent,
      case when v_status <> 'draft' then v_created end,
      case when v_status <> 'draft' then (case when v_org = org_b then b_tech else a_tech end) end,
      case when v_result is not null or v_status in ('analysis_in_progress', 'analysis_failed') then md5('idem-' || u.pidx)::uuid end,
      case when v_result is not null or v_status in ('analysis_in_progress', 'analysis_failed') then 1 else 0 end,
      case when v_status = 'analysis_in_progress' then now() - interval '1 hour'
           when v_result is not null or v_status = 'analysis_failed' then v_created + interval '10 minutes' end,
      case when v_result is not null then 'mock' end,
      case when v_result is not null then 'MOCK-' || upper(left(md5('ext-' || u.pidx), 12)) end,
      case when v_status = 'analysis_failed' then 'Simulación: el proveedor no respondió a tiempo' end,
      case when v_status = 'cancelled' then 'Paciente no se presentó a la jornada (demo)' end,
      case when v_status = 'completed' then v_created + interval '15 days' end,
      v_created);

    if v_result is not null then
      v_ai := md5('ai-' || u.pidx)::uuid;
      insert into public.ai_assessments (id, organization_id, screening_id, idempotency_key, provider, model_version,
        external_study_id, overall_result, right_eye_result, left_eye_result, right_eye_quality, left_eye_quality,
        analyzed_at, raw_response, limitations, operational_recommendation, is_simulated, created_at)
      values (v_ai, v_org, v_scr, md5('idem-' || u.pidx)::uuid, 'mock', 'mock-retina-0.1.0',
        'MOCK-' || upper(left(md5('ext-' || u.pidx), 12)),
        v_result,
        case when v_result = 'ungradable' then 'ungradable'::public.ai_result else v_result end,
        case when v_result in ('referable_dr_detected', 'vision_threatening_dr_suspected') then 'no_referable_dr_detected'::public.ai_result else v_result end,
        case when v_result = 'ungradable' then 'ungradable'::public.image_quality else 'good'::public.image_quality end,
        case when v_result = 'ungradable' then 'poor'::public.image_quality else 'adequate'::public.image_quality end,
        v_created + interval '11 minutes',
        jsonb_build_object('simulated', true, 'scenario', v_result, 'note', 'Resultado SIMULADO para demostración'),
        'RESULTADO SIMULADO. No proviene de un dispositivo autorizado. Herramienta de cernimiento; no sustituye la evaluación de un profesional de la salud.',
        case v_result
          when 'no_referable_dr_detected' then 'Revisión clínica y nuevo cernimiento en 12 meses según criterio médico.'
          when 'referable_dr_detected' then 'Revisión clínica y referido a optometría u oftalmología.'
          when 'vision_threatening_dr_suspected' then 'Revisión clínica prioritaria y referido urgente a oftalmología.'
          else 'Repetir imágenes o referir para evaluación presencial.' end,
        true, v_created + interval '11 minutes');

      -- Revisiones clínicas para los estados posteriores a la revisión
      if v_status in ('referral_required', 'follow_up_in_progress', 'completed') then
        insert into public.clinical_reviews (organization_id, screening_id, ai_assessment_id, reviewer_id, decision, observations, reviewed_at)
        values (v_org, v_scr, v_ai, case when v_org = org_b then b_rev else a_rev end,
          case when v_result = 'no_referable_dr_detected' then 'no_referral_needed'::public.review_decision
               when v_result = 'vision_threatening_dr_suspected' then 'refer_urgent'::public.review_decision
               else 'refer_routine'::public.review_decision end,
          'Observación de demostración.', v_created + interval '1 day');
      end if;

      -- Referidos
      if v_result in ('referable_dr_detected', 'vision_threatening_dr_suspected') then
        v_ref := md5('referral-' || u.pidx)::uuid;
        insert into public.referrals (id, organization_id, screening_id, patient_id, referral_provider_id, priority, reason,
          status, requested_at, due_by, specialist_evaluation_completed, outcome_notes, closure_reason, closed_at, closed_by,
          auto_created, created_by, created_at)
        values (v_ref, v_org, v_scr, v_patient,
          case when u.pidx in (9, 11, 25) then null when v_org = org_b then prov_b1 when u.pidx = 14 then prov_a3 else prov_a1 end,
          case when v_result = 'vision_threatening_dr_suspected' then 'urgent'::public.referral_priority else 'priority'::public.referral_priority end,
          case when v_status = 'clinical_review_pending' then 'Cernimiento asistido por IA sugiere evaluación especializada. Pendiente de confirmación por revisor clínico.'
               else 'Referido confirmado por revisor clínico.' end,
          case when u.pidx = 13 then 'contacting'::public.referral_status
               when u.pidx = 14 then 'scheduled'::public.referral_status
               when u.pidx = 16 then 'completed'::public.referral_status
               when u.pidx = 17 then 'unable_to_contact'::public.referral_status
               else 'pending'::public.referral_status end,
          v_created + interval '1 day', (v_created + interval '30 days')::date,
          u.pidx = 16,
          case when u.pidx = 16 then 'Evaluación especializada completada (demo).' end,
          case when u.pidx = 17 then 'Tres intentos de contacto sin respuesta en 30 días (demo).' end,
          case when u.pidx in (16, 17) then v_created + interval '15 days' end,
          case when u.pidx in (16, 17) then a_coord end,
          v_status = 'clinical_review_pending', case when v_org = org_a then a_coord else b_coord end,
          v_created + interval '1 day');

        if u.pidx in (13, 14, 16, 17) then
          insert into public.follow_up_attempts (organization_id, referral_id, patient_id, method, outcome, notes, attempted_by, attempted_at)
          values (v_org, v_ref, v_patient, 'phone', case when u.pidx in (13, 17) then 'no_answer'::public.follow_up_outcome else 'scheduled'::public.follow_up_outcome end,
                  'Intento de contacto de demostración.', a_coord, v_created + interval '2 days');
        end if;
        if u.pidx = 17 then
          insert into public.follow_up_attempts (organization_id, referral_id, patient_id, method, outcome, notes, attempted_by, attempted_at)
          values (v_org, v_ref, v_patient, 'sms', 'no_answer', 'Segundo intento (demo).', a_coord, v_created + interval '6 days'),
                 (v_org, v_ref, v_patient, 'phone', 'wrong_number', 'Tercer intento (demo).', a_coord, v_created + interval '12 days');
        end if;
        if u.pidx = 14 then
          insert into public.appointments (organization_id, referral_id, patient_id, referral_provider_id, scheduled_for, status, transport_arranged, created_by)
          values (v_org, v_ref, v_patient, prov_a3, now() + interval '5 days', 'scheduled', true, a_coord);
        elsif u.pidx = 16 then
          insert into public.appointments (organization_id, referral_id, patient_id, referral_provider_id, scheduled_for, status, created_by)
          values (v_org, v_ref, v_patient, prov_a1, v_created + interval '10 days', 'completed', a_coord);
        end if;
      end if;
    end if;
  end loop;

  -- ---------------------------------------------------------------- Notificaciones internas de ejemplo
  insert into public.notifications (organization_id, recipient_user_id, channel, template_key, payload, related_entity_type, related_entity_id)
  values
    (org_a, a_coord, 'internal', 'followup.positive_screening', jsonb_build_object('screening_id', md5('screening-9')::uuid), 'screening', md5('screening-9')::uuid),
    (org_a, a_rev, 'internal', 'review.pending', jsonb_build_object('screening_id', md5('screening-8')::uuid), 'screening', md5('screening-8')::uuid),
    (org_a, a_tech, 'internal', 'followup.repeat_imaging', jsonb_build_object('screening_id', md5('screening-10')::uuid), 'screening', md5('screening-10')::uuid);
end $$;

select set_config('app.seeding', 'off', false);
