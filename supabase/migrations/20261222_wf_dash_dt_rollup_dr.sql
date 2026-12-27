-- ══ 📦 wf_dash_dt_rollup — แดชบอร์ดลากวาง: ช่วงยาว รวมใบ downtime ฝั่งฐาน ══  2026-12-22
-- Project: DR (ชื่อในจอ Supabase = "Product DB" · eyhclzkifitbhbljgoav)
-- เฟส C ข้อ 17 แบบ Power BI (user 22/12 "ทำตามที่เสนอ")
--
-- ปัญหา: การ์ดสร้างเองแหล่ง Downtime ช่วง 1 ปีต้องโหลดใบดิบ ~46,000 ใบ (วัดจริง 22/12: ครึ่งปี 22,866 ใบ) ใกล้เพดาน 60,000 แถว
-- ทางแก้: ฐาน "บีบ" ใบที่หน้าตาเหมือนกันในกะเดียวกันเป็นแถวเดียว — ไม่คิดสูตรใดๆ (สูตรกลางอยู่ฝั่งจอ)
--   · ใบที่ปิดแล้ว (ended_at หรือ duration_min มีค่า) = รวม duration_min (ว่าง = 0 · เหมือน dtRawMin) + n_rows = จำนวนใบ
--   · ใบที่ยังเปิด = ส่งทีละใบพร้อม started_at (จอคิดนาทีถึงตอนนี้เอง)
--   · แยกเครื่อง (p_machine) = เก็บ machine_no + ชื่อประเภท (จอใช้นับ "ไม่ระบุเครื่อง" ด้วย dtTrashStats)
--   · แยกในแผน/นอกแผน (p_cat) = เก็บ dt_category ที่ตรึง + หมวดของประเภท (จอใช้ dtCategoryOf)
--   ⇒ จอคิดด้วย dtRawMin · dtCategoryOf · dtTrashStats ตัวเดิม ได้ตัวเลขเท่าโหลดใบดิบ
-- 🔴 ไม่มีคำอธิบาย ⇒ การ์ดที่แบ่งตาม "ประเภท downtime" (เดาจากคำอธิบาย) ไม่ใช้ฟังก์ชันนี้ (จอเช็คเอง: dtRollupPlan)
-- ผลวัดจริงครึ่งปี: ใบดิบ 22,866 → แบ่งแค่ไลน์/กะ/เวลา 3,019 แถว · + ในแผน/นอกแผน 5,048 · + เครื่อง ~13,400
-- security invoker = สิทธิ์อ่านเท่ากับที่จอโหลดใบดิบเอง (RLS เดิม) · คืน jsonb ก้อนเดียว (ไม่ติดเพดาน 1,000 แถวต่อครั้งของ API)
-- ย้อน: drop function public.wf_dash_dt_rollup(date, date, text[], boolean, boolean);  (จอถอยไปโหลดใบดิบเองเมื่อไม่มีฟังก์ชัน)

create or replace function public.wf_dash_dt_rollup(
  p_from date, p_to date, p_statuses text[], p_machine boolean default false, p_cat boolean default false
)
returns jsonb language sql stable security invoker set search_path to 'pg_catalog', 'public' as $$
with s as materialized (
  select id from production_sessions
  where work_date between p_from and p_to and status = any(p_statuses)
),
d as (
  select l.session_id, l.machine_no, l.dt_category, l.duration_min, l.started_at, l.ended_at,
         t.name_th, t.category as t_cat,
         (l.ended_at is not null or l.duration_min is not null) as closed
  from downtime_logs l
  join s on s.id = l.session_id
  left join dr_downtime_types t on t.id = l.downtime_type_id
),
g as (
  select session_id,
         case when p_machine then machine_no end as machine_no,
         case when p_cat then dt_category end as dt_category,
         case when p_machine then name_th end as name_th,
         case when p_cat then t_cat end as t_cat,
         sum(coalesce(duration_min, 0)) as duration_min,
         max(ended_at) as ended_at,
         null::timestamptz as started_at,
         count(*) as n_rows
  from d where closed
  group by 1, 2, 3, 4, 5
  union all
  select session_id,
         case when p_machine then machine_no end, case when p_cat then dt_category end,
         case when p_machine then name_th end, case when p_cat then t_cat end,
         null, null, started_at, 1
  from d where not closed
)
select coalesce(jsonb_agg(jsonb_build_object(
  'session_id', session_id, 'machine_no', machine_no, 'dt_category', dt_category,
  'duration_min', duration_min, 'ended_at', ended_at, 'started_at', started_at, 'n_rows', n_rows,
  'dr_downtime_types', jsonb_build_object('name_th', name_th, 'category', t_cat)
)), '[]'::jsonb)
from g
$$;

revoke all on function public.wf_dash_dt_rollup(date, date, text[], boolean, boolean) from public, anon;
grant execute on function public.wf_dash_dt_rollup(date, date, text[], boolean, boolean) to authenticated, service_role;
