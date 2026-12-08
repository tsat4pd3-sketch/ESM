-- ══ 🔧 kpi_mtn_rollup — เพิ่มก้อน `sat` = คะแนนความพึงพอใจจากใบ MO รายเดือน/ทีม ══  2026-12-08
-- Project: DR (ชื่อในจอ Supabase = "Product DB" · eyhclzkifitbhbljgoav)
-- ต่อจาก 20261113b_kpi_mtn_rollup_mb_flag_dr.sql
--
-- user 08/12: "internal sat ไม่ขึ้นใน kpi และไม่ถูกแยกตาม cc" — KPI `Internal Satisfaction` ของหน่วยซ่อม (MTN · JIG · Tooling/DIE)
-- เคยเป็นช่องกรอกมือ ทั้งที่ผู้แจ้งให้คะแนน 5 ด้าน × 3 ในใบ MO ตอนรับมอบอยู่แล้ว (`mtn_orders.satisfaction` jsonb
-- คีย์ quality/response/problem/politeness/readiness = SAT_DIMS ใน MtnRepair.jsx) ⇒ ระบบคำนวณให้เหมือน MO Closed/MBD/MTBF/MTTR
--
-- เพิ่มเฉพาะคีย์ `sat` ในผลลัพธ์:  [{ m, team, n, score_sum, full_sum }]
--   · m    = เดือนของ `ho_at` (ผู้แจ้งรับมอบ = ตอนที่ให้คะแนน) เวลาไทย · team = mtn_dept (ทีมช่างที่ซ่อม)
--   · n    = ใบที่มีคะแนนอย่างน้อย 1 ด้าน · score_sum = Σ คะแนนที่ให้ (1–3) · full_sum = Σ คะแนนเต็ม (3 × จำนวนด้านที่ให้จริง)
--   · % = score_sum ÷ full_sum × 100 คิดใน JS (`utils/kpiAuto.js` — RPC ห้ามคำนวณ KPI) · กติกาเดียวกับ `satScore()` ใน utils/mtnMoForm.js
--     (ด้านที่เว้นว่างไม่นับเป็นคะแนนเต็ม) และแผง "ความพึงพอใจเฉลี่ย" ใน /mtn-analysis
-- 🔴 **ของเดิมทุกตัวต้องเท่าเดิมเป๊ะ** — mo · dt · machines · months · dt_gap · dt_gap_top ไม่ถูกแตะ
-- 🔴 `as materialized` ของทุก CTE lookup ห้ามถอด — เคยทำ RPC ช้าจากวินาที > 60 วินาที
-- ย้อนได้: create or replace ด้วยเวอร์ชันใน 20261113b_kpi_mtn_rollup_mb_flag_dr.sql (จอเก่าไม่อ่านคีย์ sat ก็ไม่พัง)

create or replace function public.kpi_mtn_rollup(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path to 'pg_catalog', 'public' as $$
with mo as (
  select to_char(o.repair_done_at at time zone 'Asia/Bangkok', 'YYYY-MM') as m,
         coalesce(o.mtn_dept, 'unknown') as team,
         count(*) as closed,
         count(*) filter (where o.target_done_at is not null and o.repair_done_at <= o.target_done_at) as on_target,
         count(*) filter (where o.target_done_at is null) as no_target
  from mtn_orders o
  where o.repair_done_at is not null
    and (o.repair_done_at at time zone 'Asia/Bangkok')::date between p_from and p_to
    and coalesce(o.status, '') <> 'rejected'
  group by 1, 2
),
sat as (
  select to_char(o.ho_at at time zone 'Asia/Bangkok', 'YYYY-MM') as m,
         coalesce(o.mtn_dept, 'unknown') as team,
         count(*) as n,
         sum(s.score) as score_sum,
         sum(s.full) as full_sum
  from mtn_orders o
  cross join lateral (
    select sum(x.v) as score, count(*) * 3 as full
    from jsonb_each_text(o.satisfaction) e(k, t)
    cross join lateral (select case when e.t ~ '^[0-9]+(\.[0-9]+)?$' then e.t::numeric end as v) x
    where e.k in ('quality', 'response', 'problem', 'politeness', 'readiness')
      and x.v between 1 and 3
  ) s
  where o.ho_at is not null
    and o.satisfaction is not null and jsonb_typeof(o.satisfaction) = 'object'
    and (o.ho_at at time zone 'Asia/Bangkok')::date between p_from and p_to
    and coalesce(o.status, '') <> 'rejected'
    and coalesce(s.full, 0) > 0
  group by 1, 2
),
reg_exact as materialized (
  select public.machine_key(machine_no) as k, max(equipment_kind) as kind, 1 as pri
  from machines where coalesce(is_active, true) and nullif(btrim(coalesce(machine_no,'')),'') is not null
  group by 1 having count(distinct machine_no) = 1
),
reg_prefix as materialized (
  select public.machine_key(split_part(machine_no, '/', 1)) as k, max(equipment_kind) as kind, 2 as pri
  from machines where coalesce(is_active, true) and nullif(btrim(coalesce(machine_no,'')),'') is not null
  group by 1 having count(distinct machine_no) = 1
),
map as materialized (
  select k, (array_agg(kind order by pri))[1] as kind
  from (select * from reg_exact union all select * from reg_prefix) u
  group by k
),
raw as materialized (
  select d.id,
         to_char(d.started_at at time zone 'Asia/Bangkok', 'YYYY-MM') as m,
         d.machine_no, d.started_at, d.ended_at, d.call_mtn_at, d.call_mtn_ack_at,
         t.is_machine_breakdown as mb,
         public.machine_key(d.machine_no) as k_full,
         public.machine_key(split_part(d.machine_no, '/', 1)) as k_pre,
         case when d.duration_min is not null then d.duration_min::numeric
              when d.ended_at is not null then greatest(0, extract(epoch from (d.ended_at - d.started_at)) / 60)
              else null end as mins
  from downtime_logs d
  left join dr_downtime_types t on t.id = d.downtime_type_id
  where d.started_at is not null
    and (d.started_at at time zone 'Asia/Bangkok')::date between p_from and p_to
    and coalesce(d.dt_category, t.category, '') <> 'planned'
    and (d.ended_at is not null or d.duration_min is not null)
),
rd as materialized (
  select o.source_downtime_id as id,
         min(o.report_at) as report_at, min(o.accept_at) as accept_at, max(o.repair_done_at) as repair_done_at
  from mtn_orders o
  where o.source_downtime_id is not null and o.repair_done_at is not null
  group by 1
),
seg as materialized (
  select x.m, x.machine_no, coalesce(x.mins, 0) as mins, x.mb,
         coalesce(m1.kind, m2.kind) as kind_hit,
         (r.repair_done_at is not null) as has_mo,
         extract(epoch from (coalesce(x.call_mtn_at, r.report_at) - x.started_at)) / 60 as s_precall,
         extract(epoch from (coalesce(x.call_mtn_ack_at, r.accept_at) - coalesce(x.call_mtn_at, r.report_at))) / 60 as s_mtta,
         extract(epoch from (r.repair_done_at - coalesce(x.call_mtn_ack_at, r.accept_at))) / 60 as s_ttr,
         extract(epoch from (x.ended_at - r.repair_done_at)) / 60 as s_restart
  from raw x
  left join map m1 on m1.k = x.k_full
  left join map m2 on m2.k = x.k_pre
  left join rd r on r.id = x.id
),
c1 as (select *, least(greatest(coalesce(s_precall, 0), 0), mins) as a from seg),
c2 as (select *, least(greatest(coalesce(s_mtta, 0), 0), greatest(mins - a, 0)) as b from c1),
c3 as (select *, least(greatest(coalesce(s_ttr, 0), 0), greatest(mins - a - b, 0)) as c from c2),
dtl as materialized (
  select m, machine_no, mins, kind_hit, has_mo, mb, a, b, c,
         least(greatest(coalesce(s_restart, 0), 0), greatest(mins - a - b - c, 0)) as d
  from c3
),
dt as (
  select m, coalesce(kind_hit, 'unknown') as kind, count(*) as events, sum(mins) as breakdown_min,
         sum(mins - d) as mc_breakdown_min,
         count(*) filter (where d > 0) as mc_trimmed,
         count(*) filter (where has_mo) as mo_events,
         count(*) filter (where a + b + c + d > 0) as split_events,
         sum(a) as seg_precall_min, sum(b) as seg_mtta_min,
         sum(c) as seg_ttr_min,     sum(d) as seg_restart_min,
         sum(greatest(0, mins - a - b - c - d)) as seg_unsplit_min,
         sum(mins) filter (where mb is true)  as mb_yes_min,
         sum(mins) filter (where mb is false) as mb_no_min,
         sum(mins) filter (where mb is null)  as mb_unset_min
  from dtl group by 1, 2
),
gap as (
  select m,
         case when nullif(btrim(coalesce(machine_no,'')),'') is null then 'no_machine_no'
              else 'not_in_master' end as reason,
         machine_no, mins
  from dtl where kind_hit is null
),
dt_gap as (
  select m, reason, count(*) as events, round(sum(mins)::numeric, 1) as mins
  from gap group by 1, 2
),
dt_gap_top as (
  select machine_no, count(*) as events, round(sum(mins)::numeric, 1) as mins
  from gap where reason = 'not_in_master'
  group by 1 order by sum(mins) desc nulls last limit 15
),
mach as (
  select coalesce(equipment_kind, 'unknown') as kind, count(*) as n
  from machines where coalesce(is_active, true)
  group by 1
),
mon as (
  select distinct to_char(d.started_at at time zone 'Asia/Bangkok', 'YYYY-MM') as m
  from downtime_logs d
  where d.started_at is not null and (d.started_at at time zone 'Asia/Bangkok')::date between p_from and p_to
)
select jsonb_build_object(
  'mo',         coalesce((select jsonb_agg(to_jsonb(mo) order by m, team) from mo), '[]'::jsonb),
  'sat',        coalesce((select jsonb_agg(to_jsonb(sat) order by m, team) from sat), '[]'::jsonb),
  'dt',         coalesce((select jsonb_agg(to_jsonb(dt) order by m, kind) from dt), '[]'::jsonb),
  'machines',   coalesce((select jsonb_agg(to_jsonb(mach) order by kind) from mach), '[]'::jsonb),
  'months',     coalesce((select jsonb_agg(m order by m) from mon), '[]'::jsonb),
  'dt_gap',     coalesce((select jsonb_agg(to_jsonb(dt_gap) order by m, reason) from dt_gap), '[]'::jsonb),
  'dt_gap_top', coalesce((select jsonb_agg(to_jsonb(dt_gap_top) order by mins desc) from dt_gap_top), '[]'::jsonb)
);
$$;

-- ตรวจผล (DR): ต้องเห็นก้อน sat ของทีม jig_maintenance/maintenance/die_maintenance รายเดือน · % = score_sum/full_sum
-- select x.* , round(x.score_sum / nullif(x.full_sum,0) * 100, 1) as pct
--   from jsonb_to_recordset(kpi_mtn_rollup('2026-01-01','2026-12-31')->'sat') as x(m text, team text, n int, score_sum numeric, full_sum numeric)
--   order by team, m;
