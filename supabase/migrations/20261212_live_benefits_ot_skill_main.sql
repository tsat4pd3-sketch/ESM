-- 🔁 Live Benefits รอบ 4 (2026-12-12 · project MAIN ewhdfqwfwofivojtsizn) — นับสดอีก 3 ฟอร์มตามที่ user นิยาม "1 ใบ":
--   ot_booking = ไลน์ × วัน (val = คนที่จอง) · ot_compensation_report = เดือนละ 1 ใบ (val = คน-วันที่มี OT)
--   individual_skill = รอบประเมิน = คน × วันที่ตัดสินใบขอเลื่อนขั้น approved/rejected (val = ทักษะที่ตัดสิน)
--   morning_meeting ยังไม่นับ (รอ user นิยาม) · คีย์เดิมคำตอบเหมือนเดิมทุกแถว · ย้อน = รัน 20261211_live_benefits_more_forms_main.sql ซ้ำ
create or replace function public.esm_benefits_rollup(p_from date)
returns table(kind text, key text, month_key text, n bigint, val numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm('page:/live-benefits') then
    raise exception 'ไม่มีสิทธิ์ดูหน้า Live Benefits' using errcode = '42501';
  end if;
  return query
  select 'paper'::text, 'attendance_record'::text, to_char(d.work_date,'YYYY-MM'),
         count(distinct (e.line_id, coalesce(d.shift,'?')))::bigint,
         count(distinct (d.work_date, e.line_id, coalesce(d.shift,'?')))::numeric
  from daily_production_logs d left join employees e on e.id = d.employee_id
  where d.work_date >= p_from group by 3
  union all
  select 'paper', 'lpa_plan', p.month_key, count(*)::bigint, count(*)::numeric
  from lpa_plans p where p.month_key >= to_char(p_from,'YYYY-MM') group by 3
  union all
  select 'paper', 'lpa_report', x.m, max(x.sheets)::bigint, sum(x.audits)::numeric from (
    select p.month_key m, count(*) sheets, 0::bigint audits from lpa_plans p
      where p.month_key >= to_char(p_from,'YYYY-MM') group by 1
    union all
    select to_char(a.audit_date,'YYYY-MM'), 0, count(*) from lpa_audits a
      where a.audit_date >= p_from group by 1
  ) x group by 2, 3
  union all
  select 'paper', 'bbs_observation', b.month_key, count(*)::bigint, count(*)::numeric
  from bbs_sheets b where b.month_key >= to_char(p_from,'YYYY-MM') group by 3
  union all
  select 'paper', 'changing_point', to_char(f.work_date,'YYYY-MM'),
         count(distinct f.line_name)::bigint, count(*)::numeric
  from four_m_logs f where f.work_date >= p_from group by 3
  union all
  select 'paper', 'cqi15_event_log', to_char(c.work_date,'YYYY-MM'),
         count(distinct c.line_name)::bigint, count(*)::numeric
  from cqi15_event_logs c where c.work_date >= p_from group by 3
  union all
  select 'paper', 'qa_inspection_sheet', to_char(q.work_date,'YYYY-MM'), count(*)::bigint, count(*)::numeric
  from qa_inspection_sheets q where q.work_date >= p_from group by 3
  union all
  select 'paper', 'ojt', to_char(o.train_date,'YYYY-MM'), count(*)::bigint, count(*)::numeric
  from ojt_trainings o where o.train_date >= p_from group by 3
  union all
  select 'paper', 'pokayoke_check', to_char(k.check_date,'YYYY-MM'),
         count(distinct (k.device_id, coalesce(k.shift,'?')))::bigint, count(*)::numeric
  from pokayoke_checks k where k.check_date >= p_from group by 3
  union all
  select 'paper', 'multi_skill', to_char(qs.q,'YYYY-MM'), x.l, x.c::numeric
  from generate_series(date_trunc('quarter', p_from::timestamp), date_trunc('month', now() at time zone 'Asia/Bangkok'), interval '3 months') qs(q)
  cross join (select count(distinct e.line_id)::bigint l, count(*) c
              from employee_skills s join employees e on e.id = s.employee_id where e.line_id is not null) x
  where qs.q >= p_from::timestamp
  union all
  -- ── รอบ 3 (11/12) ──
  select 'paper', k.key, to_char(((a.production_order_issued_at at time zone 'Asia/Bangkok') - interval '8 hour'),'YYYY-MM'),
         count(*)::bigint, count(*)::numeric
  from mkt_awards a cross join (values ('mkt_production_order'), ('mkt_production_parts')) k(key)
  where a.production_order_issued_at >= (p_from::timestamp + interval '8 hour') at time zone 'Asia/Bangkok' group by 2, 3
  union all
  select 'paper', z.k, to_char(((now() at time zone 'Asia/Bangkok') - interval '8 hour'),'YYYY-MM'), 0::bigint, 0::numeric
  from (values ('mkt_production_order'), ('mkt_production_parts')) z(k)
  union all
  /* 🔁 12/12 user นิยาม "1 ใบ": OT booking = ไลน์ × วัน · OT compensation = เดือนละ 1 ใบ · individual skill = รอบประเมิน */
  select 'paper', 'ot_booking', to_char(b.work_date,'YYYY-MM'),
         count(distinct (coalesce(e.line_id::text,'-'), b.work_date))::bigint, count(*)::numeric
  from ot_night_bookings b left join employees e on e.id = b.employee_id
  where b.work_date >= p_from group by 3
  union all
  select 'paper', 'ot_compensation_report', to_char(d.work_date,'YYYY-MM'), 1::bigint, count(*)::numeric
  from daily_production_logs d
  where d.work_date >= p_from and (d.has_ot or d.has_extended_ot) group by 3
  union all
  /* รอบประเมิน = คน × วันที่ผู้ประเมินตัดสินใบขอเลื่อนขั้น (อนุมัติ/ตีกลับ) · val = จำนวนทักษะที่ตัดสินในรอบนั้น */
  select 'paper', 'individual_skill', to_char(r.d,'YYYY-MM'), count(distinct (r.employee_id, r.d))::bigint, count(*)::numeric
  from (select s.employee_id, ((s.reviewed_at at time zone 'Asia/Bangkok') - interval '8 hour')::date d
        from skill_level_up_requests s
        where s.status in ('approved','rejected') and s.reviewed_at is not null) r
  where r.d >= p_from group by 3
  union all
  select 'paper', z.k, to_char(((now() at time zone 'Asia/Bangkok') - interval '8 hour'),'YYYY-MM'), 0::bigint, 0::numeric
  from (values ('ot_booking'), ('ot_compensation_report'), ('individual_skill')) z(k)
  union all
  select 'flow', 'fourm_approve_h', to_char(f.work_date,'YYYY-MM'), count(*)::bigint,
         round((percentile_cont(0.5) within group (order by extract(epoch from (f.approved_at - f.created_at)) / 3600))::numeric, 1)
  from four_m_logs f
  where f.work_date >= p_from and f.status = 'approved' and f.approved_at is not null and f.approved_at >= f.created_at
  group by 3;
end $$;
