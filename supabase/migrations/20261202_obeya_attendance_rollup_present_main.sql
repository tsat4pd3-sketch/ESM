-- ═══ Obeya แผ่น C ค่า OT โหมดปี: วันหยุดนับ "คนที่มาจริง" (is_present) ไม่ใช่ช่องติ๊ก OT · แถวไม่มาไม่นับ (2026-12-02 · คำสั่ง user "ต้องเอาจากเช็คชื่อจริง")
-- project: MAIN (ewhdfqwfwofivojtsizn) · ย้อนได้: create or replace — ฟิลด์เดิมครบ (n/present/ppe_ok/ot/ot_day/ot_ext/ot_night/ot_hol15/ot_hol2) เปลี่ยนแค่เงื่อนไขนับ
-- 🔴 RPC คืน "จำนวนคน-วัน" เท่านั้น — ชั่วโมง/ตัวคูณ/บาท คิดใน JS (`src/utils/otCost.js` · otHoursOfLog กติกาเดียวกัน) ห้ามย้ายสูตรลง SQL
-- · `ot` (จำนวนคนติ๊ก OT · ใช้โดยแกน M) **ไม่เปลี่ยน** — เป็นคำถาม "ติ๊ก OT กี่คน" ไม่ใช่ต้นทุน
-- · ot_hol15/ot_hol2 = คนที่มาจริง (is_present) ในวันที่ปฏิทินมาร์ค ot15/ot2 — หน้างานติ๊ก OT วันหยุดไม่ครบ (304 คน-วัน/35 วัน)
--   ฟอร์ม OT ใน /report นับแบบนี้อยู่แล้ว ⇒ 2 จอต้องตอบเท่ากัน
-- · ot_day/ot_ext/ot_night เพิ่มเงื่อนไข is_present — ติ๊กค้างแต่ไม่มา ไม่นับ
create or replace function public.obeya_attendance_rollup(p_from date, p_to date)
returns jsonb language sql stable set search_path to 'pg_catalog', 'public' as $$
  select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb)
  from (
    select to_char(l.work_date, 'YYYY-MM') as m,
           l.assigned_line as line,
           count(*) as n,
           count(*) filter (where l.is_present) as present,
           count(*) filter (where l.is_present and l.has_helmet and l.has_boots and l.has_gloves) as ppe_ok,
           count(*) filter (where l.has_ot or l.has_extended_ot) as ot,
           count(*) filter (where l.is_present and c.day_type = 'ot15') as ot_hol15,
           count(*) filter (where l.is_present and c.day_type = 'ot2')  as ot_hol2,
           count(*) filter (where l.is_present and (l.has_ot or l.has_extended_ot) and coalesce(c.day_type, 'working') not in ('ot15', 'ot2') and l.shift = 'night') as ot_night,
           count(*) filter (where l.is_present and l.has_extended_ot and coalesce(c.day_type, 'working') not in ('ot15', 'ot2') and coalesce(l.shift, '') <> 'night') as ot_ext,
           count(*) filter (where l.is_present and l.has_ot and not coalesce(l.has_extended_ot, false) and coalesce(c.day_type, 'working') not in ('ot15', 'ot2') and coalesce(l.shift, '') <> 'night') as ot_day
    from public.daily_production_logs l
    left join public.company_calendar c on c.work_date = l.work_date
    where l.work_date between p_from and p_to
    group by 1, 2
  ) r;
$$;

-- ตรวจผล (MAIN): วันหยุด 14/11 (ot2) ต้องได้ ot_hol2 = คนที่มาจริง ไม่ใช่คนติ๊ก
-- select sum(ot_hol2) hol2, sum(ot_hol15) hol15, sum(ot_day) d, sum(ot_night) n
--   from jsonb_to_recordset(obeya_attendance_rollup('2026-11-01','2026-11-30')) as x(m text, ot_hol15 int, ot_hol2 int, ot_day int, ot_night int);
-- ROLLBACK: รัน create or replace จาก supabase/migrations/20261126b_obeya_ot_cost_main.sql §2 (เวอร์ชันนับจากช่องติ๊ก)
