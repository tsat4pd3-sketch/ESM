-- ═══ ใบเคลมลูกค้า: วันผลิต + เลขใบผลิต ที่ลูกค้า/QA อ้าง · Main ("MAIN" · ewhdfqwfwofivojtsizn) ═══
-- 2026-12-15 · คำสั่ง user "ให้ QA กรอกล็อตในใบเคลมได้ด้วย" → เลือก "เพิ่มวันผลิต + เลขใบผลิต"
-- เดิมมีแค่ `lot_ref` (ข้อความอิสระ "Lot / Invoice") ⇒ AskBot สอบกลับเทียบกับวัน/ใบที่ผลิตไม่ได้
-- · `prod_date` = วันทำงานที่ผลิต (เทียบ `production_sessions.work_date` ฝั่ง DR)
-- · `prod_no`   = เลขใบผลิต (`prod_orders.prod_no` ฝั่ง DR) — 🔴 ไม่ unique (ใบคัมบังวนใช้หลายวัน) ⇒ ต้องคู่กับวันถึงชี้ใบได้
-- คอลัมน์ nullable ไม่มี default · ใบเก่าไม่เปลี่ยน · ไม่ผูก FK (ข้าม project)
-- RLS/GRANT เดิมครอบทั้งตาราง (qa:record / qa:manage) · audit trigger เดิมจับคอลัมน์ใหม่เอง

alter table public.qa_customer_claims add column if not exists prod_date date;
alter table public.qa_customer_claims add column if not exists prod_no text;

comment on column public.qa_customer_claims.prod_date is 'วันผลิต (วันทำงาน) ที่ลูกค้า/QA อ้าง · เทียบ DR production_sessions.work_date';
comment on column public.qa_customer_claims.prod_no is 'เลขใบผลิต (DR prod_orders.prod_no) ที่อ้าง · ไม่ unique ต้องคู่กับ prod_date';

-- ย้อนกลับ (revert โค้ดก่อน แล้วค่อยรัน):
--   alter table public.qa_customer_claims drop column if exists prod_no;
--   alter table public.qa_customer_claims drop column if exists prod_date;
