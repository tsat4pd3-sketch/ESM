-- ══ ตั้งนโยบาย QA ของประเภทดาวไทม์เกี่ยวคุณภาพ ══  2026-12-10
-- Project: DR (ชื่อในจอ Supabase = "Product DB" · eyhclzkifitbhbljgoav)
-- คำสั่ง user 10/12: "รอตรวจสอบเป็น 🔒 อีก 3 ตัว 🔔" (ข้อมูลทะเบียน · แก้ต่อได้ที่ทะเบียนประเภทดาวไทม์)
-- จำลองก่อนลง: hold 1 แถว · notify 3 แถว · แถวดาวไทม์ที่เปิดค้าง ณ วันลง 0 แถว
--   (แถวเดิมไม่กระทบอยู่แล้ว — trigger fn_dt_qa_hold ตรึง qa_policy_snap ตอน insert)
-- ลงแล้ว 10/12 ผ่าน SQL
-- ย้อนกลับ: update public.dr_downtime_types set qa_policy = null
--   where name_th in ('รอ QA ตรวจสอบงาน','แก้ไขปัญหาคุณภาพ','แก้ไขคุณภาพระหว่างผลิต','แก้ไขปัญหาคุณภาพ (Forming)');

update public.dr_downtime_types set qa_policy = 'hold'
 where name_th = 'รอ QA ตรวจสอบงาน';
update public.dr_downtime_types set qa_policy = 'notify'
 where name_th in ('แก้ไขปัญหาคุณภาพ', 'แก้ไขคุณภาพระหว่างผลิต', 'แก้ไขปัญหาคุณภาพ (Forming)');

-- ตรวจผล: select name_th, qa_policy from dr_downtime_types where qa_policy is not null;  -- 4 แถว
