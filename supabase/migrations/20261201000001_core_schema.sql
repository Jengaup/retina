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
