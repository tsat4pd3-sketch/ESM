-- ══ 📦 Store Usage › Receiving ส่วนเสริม (2026-12-10 · คำสั่ง user "ทำข้อ 3") ══════════════════════════════
-- project: MAIN (ewhdfqwfwofivojtsizn)
-- ① แจ้งผู้จองในแอปเมื่อสโตร์ยืนยันจำนวนใบจอง (ปรับ/ตัด = บอกรายการ + เหตุผล · ตามที่จอง = บอกว่าพร้อมจ่าย)
--    ยิงจากจอ ConfirmTab ผ่าน notifyEvent หลัง RPC su_confirm_booking สำเร็จ · ผู้รับ = คนสร้างใบจอง (extra_user_ids)
--    inapp_cast = 'fallback' ⇒ ไม่รู้ตัวคน (ไม่ควรเกิด — policy บังคับ created_by) ค่อยถอยไปหา planner_store
-- ② ไฟล์ Excel "ยอดรวมสั่งซื้อ" ลงทะเบียน /doc-forms (เลขฟอร์มอยู่ที่ชื่อไฟล์ · null = ชื่อไฟล์เดิม)
--
-- ไม่แตะตาราง/ฟังก์ชัน/สิทธิ์เดิม · ย้อน = revert โค้ดก่อน แล้ว
--   delete from public.notification_rules where event_key = 'su_booking_confirmed';
--   delete from public.doc_forms where doc_key = 'xlsx_su_purchase_sum';

insert into public.notification_rules
  (event_key, label, category, is_enabled, sort_order, channel_ids, inapp_roles, inapp_sections, inapp_depts,
   inapp_match_section, link, inapp_cast, can_mute)
values
  ('su_booking_confirmed', '📦 Store Usage: สโตร์ยืนยันจำนวนใบจองแล้ว (แจ้งผู้จอง · ปรับ/ตัดพร้อมเหตุผล)', 'stock', true, 365,
   '{}', array['planner_store'], '{}', '{}', false, '/store-usage?tab=in&sec=booking', 'fallback', true)
on conflict (event_key) do nothing;

insert into public.doc_forms (doc_key, title, form_code) values
  ('xlsx_su_purchase_sum', 'Store Usage — ยอดรวมสั่งซื้อจากใบจองรายเดือน (Excel)', null)
on conflict (doc_key) do nothing;

notify pgrst, 'reload schema';

-- ตรวจผล:
--   select event_key, category, inapp_cast, inapp_roles, is_enabled from public.notification_rules where event_key = 'su_booking_confirmed';   -- 1 แถว · stock · fallback
--   select doc_key, form_code from public.doc_forms where doc_key = 'xlsx_su_purchase_sum';                                                    -- 1 แถว
