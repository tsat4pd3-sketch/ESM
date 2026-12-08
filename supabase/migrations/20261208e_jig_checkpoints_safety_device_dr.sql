-- DR (eyhclzkifitbhbljgoav · ชื่อในจอ Supabase "Product DB") · 2026-12-08 · คำสั่ง user
-- ธง "Safety device" รายหัวข้อตรวจ AM/PM — ข้อนี้ตรวจอุปกรณ์ความปลอดภัย (เซ็นเซอร์ม่านแสง · ปุ่ม E-Stop · ประตู interlock ฯลฯ)
-- ใช้ต่อ: แท็บ Safety ของ /factory-map (ยังไม่ต่อ — งานอีก session) · กติกาอ่านผ่าน src/utils/safetyDevice.js
-- 📄 docs/modules/safety-device-check.md
-- backward-compatible: default false (= ไม่ใช่ safety device · เท่าพฤติกรรมเดิม) · ไม่มีผลกับการตรวจ/บันทึก/ผลตรวจใดๆ
-- RLS/GRANT: ไม่แตะ — คอลัมน์ใหม่ในตารางเดิม ใช้ policy เดิม (anon-open ฝั่ง DR) · audit trigger เดิมครอบอยู่แล้ว
-- ↩️ rollback (ย้อนโค้ดก่อน — โค้ดใหม่เขียนคอลัมน์นี้ตอนบันทึกใบตั้งค่า):
--    alter table public.jig_checkpoints drop column if exists is_safety_device;

alter table public.jig_checkpoints
  add column if not exists is_safety_device boolean not null default false;

comment on column public.jig_checkpoints.is_safety_device is
  'หัวข้อนี้ตรวจอุปกรณ์ความปลอดภัย (safety device) · ติ๊กที่ PM Setup · อ่านผ่าน src/utils/safetyDevice.js';

-- ตรวจผล:
-- select is_safety_device, count(*) from public.jig_checkpoints group by 1;
