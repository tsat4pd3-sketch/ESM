-- ══ 🔔 แจ้ง QA เมื่อมีคนเปลี่ยนประเภทดาวไทม์ออกจาก "รอ QA ปล่อย" ══  2026-12-08
-- Project: MAIN (ชื่อในจอ Supabase = "MAIN" · ewhdfqwfwofivojtsizn)
-- คำตัดสิน user 08/12 (ข้อ 3 แบบ ข): เปลี่ยนได้ แต่ต้องพิมพ์เหตุผล + แจ้ง QA
-- ตัวยิง: src/pages/DailyReport.jsx (บันทึกดาวไทม์) → notifyEvent() → edge send-event-notification
--   ตัดสินว่าต้องมีเหตุผลไหม: src/utils/dtQaPolicy.js `qaTypeChangeNeedsReason()` (ตรงกับ trigger DR `fn_dt_qa_hold`)
-- ผู้รับ: เหมือน 2 เรื่องเดิมของดาวไทม์เกี่ยวคุณภาพ — role qa + ส่วนงานของไลน์ · `inapp_qa_line=true`
--   (ไลน์ที่ตั้ง QC ประจำไลน์ = เฉพาะ QC นั้น · migration 20261207e) · ปรับได้ที่ /notification-config
-- can_mute=false: การเปลี่ยนนี้ = ไลน์เดินต่อโดย QA ยังไม่ได้ปล่อย ⇒ QA ต้องเห็นทุกครั้ง (ปิดเสียงเองไม่ได้ · แก้ได้ที่ทะเบียน)
-- Telegram: ไม่ผูกห้อง — กฎโปรเจค "แจ้งเตือนใหม่ = ในแอปเท่านั้น"
-- ผลกับของเดิม: แถวใหม่ล้วน
--
-- ย้อนกลับ: delete from public.notification_rules where event_key = 'downtime_qa_type_change';

insert into public.notification_rules
  (event_key, label, category, is_enabled, channel_ids, inapp_roles, inapp_match_section, can_mute, link, sort_order, inapp_qa_line)
values
  ('downtime_qa_type_change', 'QA — มีคนเปลี่ยนประเภทดาวไทม์ที่รอ QA ปล่อย (พร้อมเหตุผล)', 'quality', true, '{}', '{qa}', true, false, '/daily-report', 52, true)
on conflict (event_key) do nothing;

-- ตรวจผล:
-- select event_key, is_enabled, can_mute, inapp_qa_line from notification_rules where event_key = 'downtime_qa_type_change';  -- true · false · true
