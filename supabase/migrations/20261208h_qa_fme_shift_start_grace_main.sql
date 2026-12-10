-- FME: เลื่อนเวลาเรียก QA ของ "งานยกยอด" ต้นกะ — MAIN project (ewhdfqwfwofivojtsizn)
-- 2026-12-08 · คำสั่ง user: "FME แจ้งเตือน Q ก่อนผลิตคอนเฟิร์ม ควรดึงจากการ confirm ปิด order แรกของกะ"
--   ถามกลับแล้ว user อธิบายอาการจริง: **"พวกงานยกยอดจะมาตั้งแต่ 8.00 แต่ผลิตจริงอาจจะ 8.30-9.00
--   ทำไห้แจ้งเตือน qa ทั้งที่ยังไม่ผลิตงาน"**
--
-- อาการ: `qa-fme-scan` ผูก `first/shift_start` กับ `prod_orders.opened_at` ซึ่งใบยกยอดถูกเปิด
--   ตอนเปิดกะ (08:00) ⇒ QA ถูกเรียกทันทีพร้อม due 30 นาที ทั้งที่เครื่องยังไม่เดิน
--   วัดผล 15/11-08/12 (`qa_fme_obligations`): `first/shift_start` **expired 85 ใบ** (done_ok 209)
--   · `first/model_change` **expired 57 ใบ** (done_ok 0) · `end/shift_end` expired 108 (done_ok 12)
--
-- ทำไมไม่ผูกกับ confirm ตามที่ user พูดตอนแรก — วัด 21 วัน (DR):
--   ใบแรกของกะ `confirmed_at - opened_at` median **485 นาที (~8 ชม.)** · 522 จาก 544 ใบเกิน 30 นาที
--   ⇒ ผูกกับ confirm = First ไปโผล่ตอนงานจบแล้ว = ตรวจย้อนหลัง ไม่ใช่ตรวจชิ้นแรก
--   สัญญาณ "เริ่มผลิตจริง" อื่นก็ใช้ไม่ได้: `qty_actual` ระหว่างใบเปิดมีค่าแค่ 8/51 ใบ ·
--   `qty_updated_at` median 207-562 นาที · ใบยกยอดในกะใหม่เป็นแถวใหม่ status `open`
--   (สถานะ `carry_over` เป็นของแถวกะเก่า) ⇒ ไม่มีสถานะไหนบอกว่า "เริ่มเดินแล้ว"
--   ⇒ เหลือทางที่ไม่ใช่การเดา = **ตัวเลขที่ QA ตั้งเองได้ในทะเบียน**
--
-- 🔴 `default 0` = ปิดกลไกนี้ = พฤติกรรมเดิมเป๊ะ (ติดตั้งใหม่/rollback ไม่เปลี่ยนอะไร)
--    แล้ว seed 30 ให้โรงงานนี้ตามที่หน้างานบอก (ผลิตจริง 08:30-09:00) — ปรับได้ทีหลังไม่ต้องแก้โค้ด
-- 🔴 เลื่อนเฉพาะ **ใบยกยอด** ที่เป็นรุ่นแรกของกะ (`carry_over_from_session_id` ไม่ว่าง)
--    รุ่นใหม่ที่เปิดต้นกะยังเรียกทันทีเหมือนเดิม (ของใหม่ = มีชิ้นแรกจริงให้ตรวจ) · กลางกะไม่แตะ
-- 🔴 ไม่แตะแถว `qa_fme_obligations` เดิมเลย — unique key ไม่มี `triggered_at`
--    ⇒ มีผลกับใบที่สร้างใหม่เท่านั้น **ไม่ backfill ของเก่า**
--
-- ย้อนกลับ (rollback) — ปิดกลไกโดยไม่ต้อง deploy edge ใหม่:
--   update public.qa_fme_config set shift_start_grace_min = 0 where id = 1;
-- ถอดคอลัมน์ (ต้อง deploy edge เวอร์ชันก่อนหน้าด้วย ไม่งั้น cfg.shift_start_grace_min = undefined → 0):
--   alter table public.qa_fme_config drop column if exists shift_start_grace_min;

alter table public.qa_fme_config
  add column if not exists shift_start_grace_min integer not null default 0;

comment on column public.qa_fme_config.shift_start_grace_min is
  'FME: เลื่อนเวลาเรียก First ของ "งานยกยอด" ต้นกะออกไปกี่นาที (0 = ไม่เลื่อน = พฤติกรรมเดิม) — ใบยกยอดเปิดตอน 08:00 แต่หน้างานเริ่มเดินจริง 08:30-09:00';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'qa_fme_config_grace_range') then
    alter table public.qa_fme_config add constraint qa_fme_config_grace_range
      check (shift_start_grace_min >= 0 and shift_start_grace_min <= 240);
  end if;
end $$;

update public.qa_fme_config set shift_start_grace_min = 30 where id = 1;
