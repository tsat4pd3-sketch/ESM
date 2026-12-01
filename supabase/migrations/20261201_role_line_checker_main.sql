-- 📟 ชุดสิทธิ์ `line_checker` — บัญชีกลางบนเครื่อง PDA ให้พนักงานตรวจเครื่องจักร  (Main · ewhdfqwfwofivojtsizn · 2026-12-01)
--
-- ที่มา: หัวหน้าแผนกขอ "user กลางที่ล็อกอินเครื่อง PDA ไว้ให้พนักงานตรวจสอบเครื่องจักร เข้าได้แค่การตรวจสอบ"
--        (เดิมพนักงานใช้บัญชีหัวหน้างาน ⇒ เห็น/แก้ได้มากกว่างานตรวจ)
-- user เคาะ 01/12: ตรวจ AM ฝ่ายผลิต + Poka-Yoke · 1 บัญชีต่อไลน์ · เห็นหน้า /pm (ดูอย่างเดียว) ได้ · ไม่ให้เปิดใบแจ้งซ่อม MO
--
-- ชุดสิทธิ์ (ทั้งหมดเป็นคีย์ที่มีอยู่แล้วใน permission_catalog — ไม่มีคีย์ใหม่):
--   page:/daily-pm  · page:/pm-check · page:/pokayoke   → Daily Checker แท็บ AM / บันทึกผลตรวจ AM / Poka-Yoke
--   am:record       · pokayoke:record                   → ลงผลตรวจได้
--   ❌ ไม่ให้: am:approve · pm:setup · pokayoke:manage · mtn_repair:report · หน้าอื่นทั้งหมด
--   บัญชีกลางอนุมัติ/ลงนามผลตรวจ AM ไม่ได้อยู่แล้ว (isShared ใน PMCheckData) · ผู้ตรวจ = สแกนบัตรพนักงาน
--
-- ขอบเขต "1 บัญชีต่อไลน์" ตั้งที่ /add-user: account_kind='shared' + ติ๊ก CC ของไลน์แม่หรือแผนกช่องเดียว
--   ⇒ แก้ 01/12: ติ๊ก CC ของไลน์แม่ / แผนก (ไม่ใช่ไลน์ย่อย) — ครอบทุกไลน์ย่อยผ่านแกน CC · ไม่ต้องแก้โค้ด
--
-- ⚠️ ① ต้อง commit ก่อน ② (enum value ใหม่ใช้ใน transaction เดียวกันไม่ได้ — 55P04) · ค่า enum ลบทิ้งไม่ได้

-- ① เพิ่มค่า enum
alter type public.user_role add value if not exists 'line_checker';

-- ② seed คีย์ (รันหลัง ① สำเร็จ)
insert into public.role_permissions (role, permission_key, allowed)
select 'line_checker', k, true
from unnest(array['page:/daily-pm', 'page:/pm-check', 'page:/pokayoke', 'am:record', 'pokayoke:record']) as k
on conflict do nothing;

-- เช็คผล: ต้องได้ 5 แถว allowed=true
-- select permission_key, allowed from public.role_permissions where role = 'line_checker' order by 1;

-- ⏪ rollback (ค่า enum ลบไม่ได้ · ลบได้แค่คีย์ ⇒ role นี้เข้าอะไรไม่ได้เลย):
-- delete from public.role_permissions where role = 'line_checker';
