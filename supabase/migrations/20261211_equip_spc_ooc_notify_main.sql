-- MAIN (ewhdfqwfwofivojtsizn · ชื่อในจอ Supabase "MAIN") · 2026-12-11 · คำสั่ง user "ทำแจ้งเตือน SPC หลุดการควบคุมด้วย"
-- เรื่องแจ้งเตือนใหม่ `equip_spc_ooc` — สรุป SPC อุปกรณ์ (ค่าตัวเลขในใบตรวจ AM/PM) ที่หลุดการควบคุมเมื่อวาน
--   ยิงจาก edge `spc-equip-scan` (DR · cron 08:35 ไทย) ผ่าน `send-event-notification` · ไลน์ละ 1 แจ้งเตือน
-- ผู้รับ (user เลือก 11/12) = QA + supervisor ของส่วนงานไลน์ · ในแอปอย่างเดียว (channel ว่าง · นโยบายแจ้งเตือนใหม่ = ในแอป)
-- ↩️ rollback: delete from public.notification_rules where event_key = 'equip_spc_ooc';
insert into public.notification_rules
  (event_key, label, category, is_enabled, sort_order, channel_ids, inapp_roles, inapp_sections, inapp_depts,
   inapp_match_section, link, inapp_cast, can_mute)
values
  ('equip_spc_ooc', '📈 SPC อุปกรณ์หลุดการควบคุม (สรุปเมื่อวาน)', 'quality', true, 423, '{}',
   array['qa','supervisor'], '{}', '{}', true, '/pm?tab=spc', 'always', true)
on conflict (event_key) do nothing;

-- ตรวจผล:
-- select event_key, label, channel_ids, inapp_roles, inapp_match_section, link, is_enabled from public.notification_rules where event_key = 'equip_spc_ooc';
