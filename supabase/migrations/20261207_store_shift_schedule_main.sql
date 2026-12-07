-- ตารางกะของ STORE (ส่วนงาน Planning&Store · line_id 81) — MAIN project
-- 2026-12-07 · คำสั่ง user "ตั้งตารางกะ Planning&Store ให้ทีเลย"
--
-- ที่มา/เหตุผล:
--   ส่วนงาน Planning&Store ไม่มีแถว `shift_schedules` เลยแม้แถวเดียว ⇒ คนในหน่วย "ไม่มีกะ"
--   เงียบๆ (รอบตรวจ health check รายวันจับได้ต่อเนื่องตั้งแต่ปลาย พ.ย.)
--
-- 🔴 ทำไมไม่ให้ตัวเติมกะในแอปทำ: `ShiftAutoFillModal` ตรวจเฟสการหมุนจาก**ประวัติ**
--    แต่ STORE ไม่มีประวัติเลย ⇒ ตัวเติมจะขึ้นเป็น "ตรวจ pattern ไม่ได้" ทำต่อไม่ได้
--
-- 🔴 ทำไมต้องถาม user ก่อน (ไม่เดาเอง): โรงงานหมุนทุก 2 สัปดาห์ และแยกเป็น **2 เฟสตรงข้ามกัน**
--    (กลุ่ม QA/PD2/PD3/PD4 กับกลุ่ม PD1/Line60-61/APRON/Electric) ⇒ เลือกผิด = กะกลับข้าง
--    ทั้งหน่วยยาว 5 เดือน กระทบเช็คชื่อ + ค่าแรง OT · user เคาะ (07/12): **เฟสเดียวกับ QA**
--    · หลักฐานที่ชั่งแล้ว: STORE มีคนทีม A 6 · B 4 · C 1 (จึงเป็นหน่วยที่หมุน A/B จริง)
--      แต่ `daily_production_logs` ที่มี 22 แถว (2/11 และ 10/11 = คนละครึ่งรอบสลับ) ลงกะเช้าหมด
--      ⇒ ขัดกัน จึงไม่สรุปเอง · `day_team` มี CHECK IN ('A','B') ⇒ ตารางนี้รองรับแค่การหมุน A/B
--
-- วิธี: ลอก `day_team` รายวันจาก **QA Inspection (line_id 78)** ตั้งแต่วันนี้ถึง 02/05/2027
--   = เฟสตรงกับ QA โดยไม่ต้องคำนวณเอง (147 แถว · A 70 · B 77)
-- 🔴 ไม่ backfill อดีต — เริ่มจากวันนี้ไป (กฎโปรเจค: ห้าม backfill เดาแทนคน)
-- 🔴 `note='auto-rotate'` = ธงเดียวกับที่ตัวเติมในแอปใช้ ⇒ คนแก้ทับเองได้ และ `ShiftOrganize`
--    จะล้างธงนี้ให้เมื่อมีคนแก้มือ (ของที่คนตั้งเองชนะเสมอ)
-- 🔴 `on conflict do nothing` = ห้ามทับสัปดาห์ที่มีข้อมูลอยู่แล้ว (กฎข้อ 2 ของตัวเติม)
--
-- ย้อนกลับ (rollback):
--   delete from public.shift_schedules
--    where line_id = 81 and note = 'auto-rotate' and work_date >= '2026-12-07';

insert into public.shift_schedules (work_date, line_id, day_team, note, is_manual)
select s.work_date, 81, s.day_team, 'auto-rotate', false
  from public.shift_schedules s
 where s.line_id = 78
   and s.work_date >= date '2026-12-07'
   and s.work_date <= date '2027-05-02'
on conflict (work_date, line_id) do nothing;
