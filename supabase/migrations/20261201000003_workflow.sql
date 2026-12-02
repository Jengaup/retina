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
