-- 🙈 ปุ่ม "ไม่ใช้" ของ topic ที่ระบบได้รับแต่ยังไม่ผูก (หน้า topic · EnergyMqttTopics)
-- Project: DR ("Product DB" · eyhclzkifitbhbljgoav) · 2026-12-08 · คำสั่ง user "ทำปุ่ม ไม่ใช้ ในหน้า topic ด้วย"
-- 📄 docs/modules/integration-hub.md §ปุ่มไม่ใช้ topic
--
-- ที่มา: topic ที่ต้นทางยังส่งอยู่แต่ไม่ต้องการ (battery ฯลฯ) ลบแล้วกลับมาในนาทีถัดไป
--   ⇒ เก็บแถวไว้ + ติดธง "ไม่ใช้" (ingest-energy upsert เฉพาะ topic/sample/last_seen ⇒ ธงไม่ถูกทับ)
--   · จอซ่อนแถวที่ติดธง แต่ต้องเขียนว่าซ่อนกี่รายการ + กดเอากลับได้ · ผูก topic แล้ว trigger เดิมลบแถวทิ้งเหมือนเดิม
-- additive · nullable ล้วน (ว่าง = ยังใช้ = พฤติกรรมเดิม)
-- ย้อน: alter table public.energy_topic_unmapped drop column ignored_at, drop column ignored_reason, drop column ignored_by;

alter table public.energy_topic_unmapped
  add column if not exists ignored_at     timestamptz,
  add column if not exists ignored_reason text,
  add column if not exists ignored_by     text;
