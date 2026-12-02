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
