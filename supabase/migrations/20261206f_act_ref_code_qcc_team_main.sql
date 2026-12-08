-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- 🔗 รหัสอ้างอิงข้ามกิจกรรม + 👥 ทีม QCC ปี 2569 (2026-12-06 · loop smf01)
-- user 06/12: "Kaizen กับ QCC แยกกันนะกิจกรรม แต่ถ้าจะนำกิจกรรมมาทำอีกกิจกรรม อาจจะมีเลข Code เพื่อเชื่อมโยงถึงกัน"
--             "ไฟล์ PDF QCC มีโครงสร้างทีม อ่านข้อมูลแล้วไปสร้างทีม รูปแบบทีม เหมือน 5ส"
-- 1) ref_code (text ว่างได้) บน act05_kaizen + act06_qcc = เลขทะเบียนของอีกกิจกรรม (Kaizen reg_no เช่น QA-26-001 · QCC reg_no เช่น QCC-TSAT-P4-005)
--    ไม่ผูก FK (คนละตาราง · เลขอาจออกทีหลัง) — จอค้นหาให้ว่าตรงกับใบไหน · ย้อนได้: drop column
--    ด่านเดิมไม่ต้องแก้: Kaizen = ช่องด้านหน้า (ผู้ส่งแก้ได้จนประเมิน) · QCC = ช่องเนื้อหา (แก้ได้ตอนร่าง/ไม่ผ่าน · act06_guard)
-- 2) ทีม QCC 2569 จาก "สรุปผลการดำเนินกิจกรรม QCC ประจำปี 2569 TSAT-P4 (17-Sep'26).pdf" หน้า 2 (โครงสร้างคณะกรรมการ QCC)
--    รูปแบบเดียวกับ 5ส (act_team): คณะกรรมการ (unit ว่าง) = ประธาน · รองประธาน · ผู้ประสานงาน · ที่ปรึกษา
--    ทีมย่อย "QCC Expert" · "คณะกรรมการ" = สมาชิก · คนที่ไม่อยู่ในทะเบียนพนักงาน (8 คน) ไม่ลง (รหัส 7 หลักบังคับ) — เพิ่มเองที่ Setting › ทีม
--    รหัสจับจากชื่อในทะเบียน employees (ตรวจ 06/12) · ชื่อในตาราง = ชื่อตาม PDF · ลงซ้ำได้ (on conflict team_key do nothing)
-- ตรวจผล:
--   select column_name, table_name from information_schema.columns where column_name = 'ref_code' and table_name in ('act05_kaizen','act06_qcc');
--   select unit, role, count(*) from act_team where activity = 'act06' and year = 2026 group by 1, 2 order by 1 nulls first, 2;   -- ว่าง: 3 (ที่ปรึกษาไม่อยู่ในทะเบียน) · QCC Expert: 5 · คณะกรรมการ: 7 · รวม 15
-- ย้อนกลับ: delete from act_team where activity = 'act06' and year = 2026 and updated_by_name = 'นำเข้าจาก PDF QCC 2569';
--          alter table act05_kaizen drop column ref_code; alter table act06_qcc drop column ref_code;

alter table public.act05_kaizen add column if not exists ref_code text;
alter table public.act06_qcc    add column if not exists ref_code text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'act05_kaizen_ref_code_len') then
    alter table public.act05_kaizen add constraint act05_kaizen_ref_code_len check (ref_code is null or char_length(ref_code) between 1 and 60);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'act06_qcc_ref_code_len') then
    alter table public.act06_qcc add constraint act06_qcc_ref_code_len check (ref_code is null or char_length(ref_code) between 1 and 60);
  end if;
end $$;
create index if not exists act05_kaizen_ref_code_idx on public.act05_kaizen (ref_code) where ref_code is not null;
create index if not exists act06_qcc_ref_code_idx    on public.act06_qcc (ref_code) where ref_code is not null;
create index if not exists act06_qcc_reg_no_idx      on public.act06_qcc (reg_no) where reg_no is not null;

insert into public.act_team (activity, year, employee_code, employee_name, role, unit, department, status, team_key, updated_by_name)
select 'act06', 2026, v.code, v.name, v.role, v.unit,
       nullif(coalesce(nullif(e.department, ''), e.section), ''), 'Active',
       concat_ws('|', 'act06', 2026, v.code, v.role, coalesce(v.unit, '-')), 'นำเข้าจาก PDF QCC 2569'
from (values
  ('2103699', 'เด่นดวง ดวงธนู',            'chairman', null::text),
  ('2103903', 'พิชิต แย้มเกษร',             'vice',     null),
  ('2103735', 'อุบลรัตน์ แสนสามารถ',        'admin',    null),
  ('2101280', 'อัมพร นิลจันทร์',            'member',   'QCC Expert'),
  ('2101877', 'สายใจ วังคีรี',              'member',   'QCC Expert'),
  ('2102364', 'ศักดา กาละศรี',              'member',   'QCC Expert'),
  ('2101861', 'บุญชู เขจรสัตย์',            'member',   'QCC Expert'),
  ('2103409', 'ขวัญพร กีระติจีระนันท์',      'member',   'QCC Expert'),
  ('2101991', 'กฤษณชัย บรรดาศักดิ์',        'member',   'คณะกรรมการ'),
  ('2103764', 'สุริยา ชูราศรี',             'member',   'คณะกรรมการ'),
  ('2103409', 'ขวัญพร กีระติจีระนันท์',      'member',   'คณะกรรมการ'),
  ('2103440', 'ไวชยา พุฒิเทพนรินทร์',        'member',   'คณะกรรมการ'),
  ('2102278', 'บุญชัย ทองธรรม',             'member',   'คณะกรรมการ'),
  ('2102901', 'กันต์ วงค์เทพ',              'member',   'คณะกรรมการ'),
  ('2103411', 'อภิสิทธิ์ จำปาต้น',          'member',   'คณะกรรมการ')
) as v(code, name, role, unit)
left join public.employees e on e.employee_id_code = v.code
on conflict (team_key) do nothing;
