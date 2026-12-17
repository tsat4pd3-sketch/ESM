-- ══ ปิดรูรั่ว: fn_lpa_mgmt_scan ให้ anon/authenticated เรียกได้ · Main (MAIN · ewhdfqwfwofivojtsizn) · 2026-12-10 ══
-- ปัญหา: ฟังก์ชัน SECURITY DEFINER ที่สร้างใน 20261125_lpa_mgmt_notify_main.sql ไม่ได้ถอด execute จาก public
--   ⇒ ใครก็ได้ที่มี anon key (อยู่ในหน้าเว็บ) เรียก /rest/v1/rpc/fn_lpa_mgmt_scan ได้ = ยิงแจ้งเตือน LPA ซ้ำถึงหัวหน้าทั้งโรงงาน
--   (p_force=true ข้ามด่านกันซ้ำ) · ตัวพี่น้อง fn_lpa_missed_scan ปิดไว้ถูกแล้ว (เหลือ service_role)
-- ใครเรียกจริง: pg_cron 2 รอบ (รันในชื่อ postgres = เจ้าของ ไม่กระทบ) · ไม่มีจอไหนเรียก (grep src/ ไม่เจอ)
-- ย้อน: grant execute on function public.fn_lpa_mgmt_scan(text, boolean, boolean) to anon, authenticated;
revoke execute on function public.fn_lpa_mgmt_scan(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.fn_lpa_mgmt_scan(text, boolean, boolean) to service_role;
