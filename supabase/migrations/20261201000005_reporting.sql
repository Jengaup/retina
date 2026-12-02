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
