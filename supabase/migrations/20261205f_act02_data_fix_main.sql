-- ══ 🧹 5S แก้ข้อมูลทีม (2026-12-05 · คำสั่ง user "ตรวจสอบความถูกต้องของข้อมูลด้วย และแก้ไข" · loop smf01) ══
-- project: MAIN "MAIN" (ewhdfqwfwofivojtsizn) · ข้อมูลล้วน ไม่แตะโครงสร้าง · ลงแล้วผ่าน execute_sql 05/12
--   1) ประธาน 5S (รหัส 1100487) ช่องชื่อว่าง → เติมชื่อจาก act02_task ที่รหัสเดียวกัน (5 แถว ชื่อตรงกันหมด)
-- ตรวจผล:
--   select employee_code, employee_name from public.act02_team where act_team = '8ffef79d-0434-48dd-8b83-6ca717a07bd9';
-- ย้อนกลับ:
--   update public.act02_team set employee_name = null where act_team = '8ffef79d-0434-48dd-8b83-6ca717a07bd9';

update public.act02_team set employee_name = 'นางสาวขวัญใจ ลาภจิต'
where act_team = '8ffef79d-0434-48dd-8b83-6ca717a07bd9' and employee_code = '1100487' and employee_name is null;
