-- ถอด `qa_fme_config.shift_start_grace_min` — MAIN project (ewhdfqwfwofivojtsizn)
-- 2026-12-09 · คำสั่ง user: "ส่วน fme งานยกยอด ก็จะต้องเรียกตอน คอนเฟิมปิดออเดอร์ใบแรก"
--
-- คอลัมน์นี้เพิ่มเมื่อ 08/12 (`20261208h_qa_fme_shift_start_grace_main.sql`) เป็นกลไก
-- "เลื่อนเวลาเรียก First ของงานยกยอดออกไป N นาที" ซึ่งผมเสนอเอง เพราะวัดได้ว่า
-- `confirmed_at` ของใบแรกห่างจาก `opened_at` median 485 นาที
-- ⇒ **user ย้ำคำสั่งเดิมรอบที่ 2 ว่าต้องผูกกับ confirm จริง** ⇒ กลไกเลื่อนเวลาไม่ใช้แล้ว
--    ตัวสแกนตอนนี้อ้าง `prod_orders.confirmed_at` ของใบยกยอดใบแรกตรงๆ (ยังไม่ confirm = ยังไม่สร้างงาน)
--
-- 🔴 ปลอดภัยที่จะถอด: คอลัมน์นี้ **ไม่เคยมีผลกับหน้างานเลย** — edge `qa-fme-scan` เวอร์ชันที่รันอยู่
--    ยังไม่เคยถูก deploy ให้อ่านค่านี้ (ยังอยู่ในหน้าต่างห้าม deploy ตั้งแต่ลงคอลัมน์)
--    และไม่มีจอไหน/RPC ไหนอ่านชื่อคอลัมน์นี้ (ตรวจแล้วด้วย grep ทั้งรีโป = 0 จุดนอกไฟล์ migration)
-- 🔴 ลำดับที่ปลอดภัย: **deploy edge ตัวใหม่ก่อน แล้วค่อยรัน migration นี้**
--    (ถ้ารัน migration ก่อนแล้ว edge ตัวเก่ายังรันอยู่ → `cfg.shift_start_grace_min` = undefined
--     → `Number(undefined) || 0` = 0 = ปิดกลไก = พฤติกรรมเดิม **ไม่ error** แต่เรียงตามนี้จะตรงกว่า)
--
-- ย้อนกลับ (rollback) — เอาคอลัมน์คืนพร้อมค่าเดิมที่เคย seed:
--   alter table public.qa_fme_config
--     add column if not exists shift_start_grace_min integer not null default 0;
--   alter table public.qa_fme_config add constraint qa_fme_config_grace_range
--     check (shift_start_grace_min >= 0 and shift_start_grace_min <= 240);
--   update public.qa_fme_config set shift_start_grace_min = 30 where id = 1;
--   (+ deploy edge เวอร์ชัน 08/12 ที่อ่านค่านี้)

alter table public.qa_fme_config drop constraint if exists qa_fme_config_grace_range;
alter table public.qa_fme_config drop column if exists shift_start_grace_min;
