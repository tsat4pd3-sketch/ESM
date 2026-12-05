-- ══ 🌍 CFO แก้ข้อมูลทะเบียน (2026-12-05 · คำสั่ง user "ตรวจสอบความถูกต้องของข้อมูลด้วย และแก้ไข" · loop smf01) ══
-- project: MAIN "MAIN" (ewhdfqwfwofivojtsizn) · ข้อมูลล้วน ไม่แตะโครงสร้าง
--   1) ชื่อกิจกรรม "ีUsage" มีสระ ี ลอยติดหน้า (พิมพ์ตอนแป้นภาษาไทย) 4 แถว → "Usage"
--   2) หน่วย EF สะกดปน kg / Kg / KG (8 แถว) → "kg" ตัวเดียว — หน่วยใช้แสดงผลเท่านั้น (โค้ดไม่เทียบค่าหน่วย)
--      ⚠️ ตัวนำเข้า SAP (รอบถัดไป) ต้องเทียบหน่วยแบบไม่สนตัวพิมพ์
-- ตรวจผล:
--   select count(*) from public.act08_activity where name ~ '^[ัิีึืุู็่้๊๋์]';   -- 0
--   select unit, count(*) from public.act08_ef where lower(unit) = 'kg' group by unit;  -- เหลือ kg แถวเดียว
-- ย้อนกลับ:
--   update public.act08_activity set name = 'ีUsage' where id in (148, 149, 150, 151);
--   update public.act08_ef set unit = 'KG' where id in (36, 51, 52, 54, 56);
--   update public.act08_ef set unit = 'Kg' where id in (63, 65, 66);

update public.act08_activity set name = 'Usage' where id in (148, 149, 150, 151) and name = 'ีUsage';
update public.act08_ef set unit = 'kg' where id in (36, 51, 52, 54, 56, 63, 65, 66) and unit in ('KG', 'Kg');
