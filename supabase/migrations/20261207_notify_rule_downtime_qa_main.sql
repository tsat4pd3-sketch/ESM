-- ══ 🔔 แจ้ง QA ในแอปเมื่อลงดาวไทม์เกี่ยวคุณภาพ (เฟส 2) ══  2026-12-07
-- Project: MAIN (ชื่อในจอ Supabase = "MAIN" · ewhdfqwfwofivojtsizn)
-- ตัวยิง: src/pages/DailyReport.jsx (handleSaveDT) → notifyEvent() → edge send-event-notification
-- ตัดสินว่าจะยิงไหม: src/utils/dtQaPolicy.js (qaNotifyOnSave) จากนโยบายในทะเบียนประเภท (DR dr_downtime_types.qa_policy)
--
-- 2 เรื่อง แยกเพราะ "ผู้รับปิดเองได้ไหม" ต่างกัน:
--   downtime_qa_notify — แจ้งให้รู้ · ปิดเองได้ (can_mute=true)
--   downtime_qa_hold   — ไลน์ต้องรอ QA ปล่อย = คิวงาน · ปิดเองไม่ได้ (can_mute=false)
-- ผู้รับ: role qa + ตรงส่วนงานของไลน์ (inapp_match_section) — จำลองก่อนลง 07/12:
--   PD1 = 1 คน · PD2 = 1 คน · PD3 = 13 คน · PD4 = 6 คน (ทั้ง role = 25 คน)
--   ปรับผู้รับได้ที่ /notification-config (ห้ามฮาร์ดโค้ดในโค้ด)
-- Telegram: ไม่ผูกห้อง (channel_ids ว่าง) — กฎโปรเจค "แจ้งเตือนใหม่ = ในแอปเท่านั้น"
-- ผลกับของเดิม: แถวใหม่ล้วน · ไม่แตะแถวอื่น/ฟังก์ชัน
--
-- ย้อนกลับ: delete from public.notification_rules where event_key in ('downtime_qa_notify','downtime_qa_hold');

insert into public.notification_rules
  (event_key, label, category, is_enabled, channel_ids, inapp_roles, inapp_match_section, can_mute, link, sort_order)
values
  ('downtime_qa_notify', 'QA — ลงดาวไทม์ประเภทที่ต้องแจ้ง QA', 'quality', true, '{}', '{qa}', true, true,  '/daily-report', 50),
  ('downtime_qa_hold',   'QA — ลงดาวไทม์ประเภทที่ต้องรอ QA ปล่อยก่อนผลิตต่อ', 'quality', true, '{}', '{qa}', true, false, '/daily-report', 51)
on conflict (event_key) do nothing;
