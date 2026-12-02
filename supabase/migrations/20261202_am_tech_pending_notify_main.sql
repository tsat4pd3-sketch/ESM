-- MAIN (ewhdfqwfwofivojtsizn · ชื่อในจอ Supabase "MAIN") · 2026-12-02 · คำสั่ง user "ให้เตือนข้อช่างค้างด้วย"
-- เรื่องแจ้งเตือนใหม่ `am_tech_pending` — ข้อ AM ที่ช่างต้องตรวจยังค้าง (ยิงจาก edge `pm-daily-scan` ฝั่ง DR
--   ผ่าน `send-event-notification`) · กติกาเมื่อไรเตือน: src/utils/amChecker.js `techAlertSplit`
--   ทุกกะ/รายวัน = 60 นาทีหลังเครื่องเริ่มผลิต · รายสัปดาห์/รายเดือน = วันสุดท้ายของรอบ · ไลน์ละครั้งต่อกะ
-- ผู้รับ (user เลือก 02/12) = ชุดเดียวกับเตือนส้ม AM (`pm_daily_orange` ฝั่งในแอป): leader + supervisor ของส่วนงานไลน์
-- 🔔 ในแอปอย่างเดียว (channel_ids ว่าง) — นโยบาย CLAUDE.md §Edge Functions "แจ้งเตือนใหม่ = ในแอป ห้ามเพิ่ม Telegram"
--    ปรับผู้รับ/ปิดเรื่องนี้ได้ที่ /notification-config
-- ↩️ rollback: delete from public.notification_rules where event_key = 'am_tech_pending';
insert into public.notification_rules
  (event_key, label, category, is_enabled, sort_order, channel_ids, inapp_roles, inapp_sections, inapp_depts,
   inapp_match_section, link, inapp_cast, can_mute)
values
  ('am_tech_pending', '🔧 AM ข้อช่างตรวจค้าง', 'maintenance', true, 9, '{}',
   array['leader','supervisor'], '{}', '{}', true, '/daily-checker?tab=amtech', 'always', true)
on conflict (event_key) do nothing;

-- ตรวจผล:
-- select event_key, label, channel_ids, inapp_roles, inapp_match_section, link from public.notification_rules where event_key in ('am_tech_pending','pm_daily_orange');
