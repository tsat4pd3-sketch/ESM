-- 🔔 เรื่องแจ้งเตือนใหม่ `mtn_pr_released` — "ลูปจัดซื้อ (PR) ของใบ MO จบแล้ว ปิดใบได้แล้ว"
--    Main project "MAIN" (ewhdfqwfwofivojtsizn) · ตาราง public.notification_rules
--
-- 🔴 ที่มา (04/12 · คำสั่ง user จากใบจริง O-MTN.2026/11-84):
--    *"mo นี้แจ้งเตือนมาหาเราให้อนุมัติ แต่เราอนุมัติไม่ได้เพราะติด loop pr แล้วจะแจ้งมาทำไม"*
--    เดิมขั้น 7 เซ็นเสร็จ ⇒ ยิง `mtn_approved` ("รอ ผจก.ปิดใบ") ทันทีโดยไม่ดูด่าน PR
--    ⇒ ผจก.เปิดเข้ามาเจอกล่องแดง "ปิดใบยังไม่ได้ — PR ค้าง" = เสียเที่ยว และคนที่ต้องลงมือจริง
--      (ช่าง/จัดซื้อ) ไม่ถูกตาม · วัดจริง 04/12: ใบนี้ `repair_path='inhouse_pr'` แต่ PR = 0 ใบ
--
-- กติกาใหม่ (โค้ดฝั่งจอ):
--   · `MtnRepair.jsx` **กลั้น** แจ้งเตือนขั้นถัดไปเมื่อ `moPrBlocked()` เป็นจริง (เขียนบนจอว่ากลั้นไว้)
--   · `MtnPurchase.jsx` ยิงเรื่องนี้ตอนลูป PR จบจริง (`moPrReleased()` — รับของ/ยกเลิก/
--     เปลี่ยนเส้นทางเป็นไม่ต้องเปิด PR) ⇒ ใบไม่เงียบ และแจ้งตอนที่กดได้จริง
--
-- ผู้รับ: ชุดเดียวกับ `mtn_approved` ที่ถูกกลั้น (supervisor + manager) — **ไม่ขยาย ไม่ลดคนรับ**
--   เป็นแค่การย้าย "จังหวะ" ที่ยิง · ผู้รับจริงปรับได้ที่จอ /notification-config (ห้าม hardcode)
-- `can_mute=false`: คิวงานที่รอคนลงมือ (กฎ CLAUDE.md §Edge Functions) — เกณฑ์เดียวกับ `mtn_pr_waiting`
--
-- ย้อนกลับ: delete from public.notification_rules where event_key='mtn_pr_released';
--   (ลบแถว = edge ตอบ 400 แล้วไม่ส่งอะไร = พฤติกรรมก่อนมีเรื่องนี้เป๊ะ ไม่พังของเดิม)

insert into public.notification_rules
  (event_key, label, category, is_enabled, sort_order,
   inapp_roles, inapp_sections, inapp_depts,
   inapp_match_section, inapp_match_line, inapp_scope_strict, inapp_cast, can_mute, link)
values
  ('mtn_pr_released',
   '🛒 ลูปจัดซื้อ (PR) ของใบ MO จบแล้ว — ปิดใบได้แล้ว (แจ้งผู้ปิดใบ)',
   'maintenance', true, 36,
   array['supervisor', 'manager']::text[], '{}'::text[], '{}'::text[],
   false, true, false, 'always', false, '/mtn-repair')
on conflict (event_key) do nothing;

-- ── คิวรีตรวจผล (รันที่ project MAIN / ewhdfqwfwofivojtsizn) ──
-- select event_key, label, is_enabled, inapp_roles, inapp_cast, can_mute, link
-- from public.notification_rules where event_key in ('mtn_pr_released', 'mtn_approved', 'mtn_pr_waiting');
