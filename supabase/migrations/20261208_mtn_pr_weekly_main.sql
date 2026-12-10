-- 🛒 เรื่องแจ้งเตือนใหม่ `mtn_pr_stuck_weekly` — สรุปรายสัปดาห์ "ใบ MO ที่ลูปจัดซื้อ (PR) ยังไม่จบ"
--    Main project "MAIN" (ewhdfqwfwofivojtsizn) · ตาราง public.notification_rules · **apply แล้ว 08/12**
--
-- ที่มา (คำสั่ง user 08/12 · ต่อจากใบ O-MTN.2026/11-84):
--   *"ตรวจใบอื่นด้วยว่ามีใบไหนติด loop pr แบบนี้อีก"* → วัดได้ 11 ใบที่ถึงคิวปิดแต่ปิดไม่ได้
--   (เก่าสุดค้าง 45 วัน) · นับรวมใบที่ยังไม่ถึงคิวปิดด้วย = **17 ใบ**
--   แล้ว user เลือก "ทำ 1 ก่อน" = สรุปรายสัปดาห์ส่งหาหัวหน้าช่าง + จัดซื้อ
--
-- 🔴 ทำไมเป็น "สรุป" ไม่ใช่กระดิ่งรายใบ: กระดิ่งรายใบของ 11 ใบนั้นยิงครบทุกใบแล้วตั้งแต่ ต.ค.
--    **อ่าน 0 ทุกใบ ทุกเรื่อง** ⇒ เพิ่มกระดิ่งรายใบไม่ช่วย · สิ่งที่ยังไม่มีใครเห็นคือ "ค้างกี่วัน กองที่ใคร"
--
-- ผู้รับ: `mtn` (แอดมินช่าง — คนคีย์เลข PR/ตามจัดซื้อ) + `manager` (หัวหน้าช่าง/ผจก.)
--   ⚠️ **ระบบยังไม่มี role "จัดซื้อ"** — ที่ user สั่งว่า "ส่งหาจัดซื้อ" ทำได้เมื่อจัดซื้อมีบัญชีแล้ว
--      ติ๊กเพิ่มที่ /notification-config (ห้าม hardcode ผู้รับ)
-- `can_mute=false`: คิวงานที่รอคนลงมือ (กฎ CLAUDE.md §Edge Functions)
--
-- ตัวส่ง = edge **DR** `mtn-pr-weekly` (supabase/functions/mtn-pr-weekly/index.ts · deploy v1 แล้ว 08/12)
--   cron DR `mtn-pr-weekly` ทุกวันจันทร์ 08:30 ไทย (01:30 UTC) — migration 20261208_mtn_pr_weekly_cron_dr.sql
--   ไม่มีใบค้าง = ไม่ส่งอะไรเลย (ไม่สร้างกระดิ่งเปล่า)
--
-- ทดสอบแล้ว 08/12: ปิด rule → ยิง edge → ตอบ {"stuck":17,"oldest":39,"sent":true}
--   และ `notifications` ของเรื่องนี้ = **0 แถว** (rule ปิดกั้นการส่งจริงตามที่ควร) → เปิด rule คืน
--
-- ย้อนกลับ: delete from public.notification_rules where event_key='mtn_pr_stuck_weekly';
--   (+ ฝั่ง DR: select cron.unschedule('mtn-pr-weekly'); แล้วลบ edge function ถ้าต้องการ)

insert into public.notification_rules
  (event_key, label, category, is_enabled, sort_order,
   inapp_roles, inapp_sections, inapp_depts,
   inapp_match_section, inapp_match_line, inapp_scope_strict, inapp_cast, can_mute, link)
values
  ('mtn_pr_stuck_weekly',
   '🛒 สรุปรายสัปดาห์: ใบ MO ที่ลูปจัดซื้อ (PR) ยังไม่จบ',
   'maintenance', true, 37,
   array['mtn', 'manager']::text[], '{}'::text[], '{}'::text[],
   false, false, false, 'always', false, '/mtn-repair')
on conflict (event_key) do nothing;

-- ── คิวรีตรวจผล (รันที่ project MAIN / ewhdfqwfwofivojtsizn) ──
-- select event_key, label, is_enabled, inapp_roles, can_mute, link
-- from public.notification_rules where event_key = 'mtn_pr_stuck_weekly';
