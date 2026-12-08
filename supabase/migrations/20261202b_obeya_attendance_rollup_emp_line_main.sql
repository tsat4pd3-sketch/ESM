-- ═══ Obeya โหมดปี: แถวเช็คชื่อที่ไม่มีจุดงาน (assigned_line ว่าง) ให้ถอยไปสังกัดไลน์ (2026-12-02 · user "จะเลือกคอสเซนเตอร์ไหนก็ขึ้น 3000")
-- project: MAIN (ewhdfqwfwofivojtsizn) · ย้อนได้: create or replace — ฟิลด์เดิมครบ เพิ่ม `emp_line` (จอรุ่นเก่าไม่อ่านก็ไม่พัง)
-- · emp_line = coalesce(สังกัดที่ตรึงบนแถว emp_line_id, employees.line_id วันนี้) — กติกาเดียวกับ utils/checkinUnit.js logLineIdOf (ค่าตรึงชนะทะเบียนสด)
-- · `line` (จุดงาน) ยังอยู่และยังชนะเมื่อมี — จอถอยไป emp_line เฉพาะแถวที่ไม่รู้จุดงาน
-- 🔴 RPC คืนจำนวนเท่านั้น ไม่คิด KPI (กฎ OBEYA)
create or replace function public.obeya_attendance_rollup(p_from date, p_to date)
returns jsonb language sql stable set search_path to 'pg_catalog', 'public' as $$
  select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb)
  from (
    select to_char(l.work_date, 'YYYY-MM') as m,
           l.assigned_line as line,
           coalesce(l.emp_line_id, e.line_id) as emp_line,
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
    left join public.employees e on e.id = l.employee_id
    left join public.company_calendar c on c.work_date = l.work_date
    where l.work_date between p_from and p_to
    group by 1, 2, 3
  ) r;
$$;

-- ตรวจผล (MAIN): แถวที่ line ว่างต้องมี emp_line เกือบทั้งหมด
-- select count(*) filter (where line is null) no_station, count(*) filter (where line is null and emp_line is not null) fallback_ok
--   from jsonb_to_recordset(obeya_attendance_rollup('2026-11-01','2026-11-30')) as x(line text, emp_line int);
-- ROLLBACK: รัน create or replace จาก 20261202_obeya_attendance_rollup_present_main.sql
