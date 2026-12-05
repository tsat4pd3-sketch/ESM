-- ══ 🧹 แก้ทะเบียนคน 2 จุดที่ค้างจากการตรวจข้อมูล 5S (2026-12-05 · คำสั่ง user "ดำเนินการให้หมด" · loop smf01) ══
-- project: MAIN "MAIN" (ewhdfqwfwofivojtsizn) · ข้อมูลล้วน ไม่แตะโครงสร้าง · ลงแล้วผ่าน execute_sql 05/12
-- ที่มา: ทะเบียนพนักงาน 16-11-69 · DatabaseStore/DataUser · DatabaseCFO/DataUser (Google Drive · ตรงกันทุกไฟล์)
--   1) 5S ทีม (รหัส 2103895) ชื่อว่าง → นายณัฐพล ดีประเสริฐ (HRM · T1)
--   2) employees "TECH-JIG-04" (รหัสชั่วคราว) = นายณัฐภัทร ถานันต๊ะ → รหัสจริง 2103570
--      ไล่ปลายทางแล้ว: ข้อความ 'TECH-JIG-04' อยู่ที่ employees.employee_id_code แถวเดียว (MAIN ทุกคอลัมน์ code/emp · DR ทุกคอลัมน์ code/emp/by/sign = 0)
--      รหัส 2103570 ไม่ชนพนักงานคนอื่น · ทีม 5S/SMF ใช้ 2103570 อยู่แล้ว ⇒ หลังแก้จับคู่กันได้
--      TECH-JIG-01..03, 05..07 ยังเป็นรหัสชั่วคราว (ไม่มีข้อมูลรหัสจริงในระบบ · ไม่แตะ)
-- ตรวจผล:
--   select employee_code, employee_name from public.act02_team where act_team = 'ac95f8c8-f2b4-415f-8f3b-b64e515e3edf';
--   select employee_id_code, name from public.employees where id = '44d33574-06ad-4ac8-8ff2-7b01580de016';
-- ย้อนกลับ:
--   update public.act02_team set employee_name = null where act_team = 'ac95f8c8-f2b4-415f-8f3b-b64e515e3edf';
--   update public.employees set employee_id_code = 'TECH-JIG-04' where id = '44d33574-06ad-4ac8-8ff2-7b01580de016' and employee_id_code = '2103570';

update public.act02_team set employee_name = 'นายณัฐพล ดีประเสริฐ'
where act_team = 'ac95f8c8-f2b4-415f-8f3b-b64e515e3edf' and employee_code = '2103895' and employee_name is null;

update public.employees set employee_id_code = '2103570'
where id = '44d33574-06ad-4ac8-8ff2-7b01580de016' and employee_id_code = 'TECH-JIG-04'
  and not exists (select 1 from public.employees where employee_id_code = '2103570');
