-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- 🔑 กวาด `role === '…'` ที่เป็น "สิทธิ์จริง" ให้เป็นคีย์สิทธิ์ (2026-11-30 · ข้อ 4 ของรายการรื้อสิทธิ์ · คำสั่ง user "ไล่ข้อ 4")
--
-- ไล่ 68 บรรทัดแล้ว: ~30 ไม่ใช่สิทธิ์ผู้ใช้ (role สมาชิกทีมกิจกรรม/ข้อความ) · 15 = ตาข่ายกันตาย `role==='admin'` ในของกลาง (คงไว้)
--   · ~18 = `role==='leader'` แกนขอบเขตรายไลน์ (ไม่ใช่สิทธิ์ · รอรวมกับข้อ 7) · ที่เป็นสิทธิ์จริงซึ่ง /permissions ปรับไม่ได้มี 2 จุด:
--   ① ตั้ง Telegram Bot Token (`/notification-config` · DB `set_bot_token()` เช็ค role='admin' ตรงๆ)
--   ② แก้โครงระดับ Section ทั้งผัง (`/org-setup` · `isAdmin = role==='admin'`) — ใช้คีย์เดิม `org:manage` (seed admin อยู่แล้ว)
-- ที่ลง: คีย์ใหม่ `notification:set_token` ใน permission_catalog (จอ /permissions ต้องเห็น) + seed role admin
--   + `set_bot_token()` เปลี่ยนไปเช็ค has_perm('notification:set_token') — **ด่านบนจอกับใน DB เป็นคีย์เดียวกัน**
-- พฤติกรรมวันนี้ไม่เปลี่ยน (admin ผ่าน has_perm เสมอ · role อื่นยังไม่มีคีย์) · ต่างแค่ "แจกให้คนอื่นได้" ที่ /permissions
-- ย้อนกลับ: delete from role_permissions where permission_key='notification:set_token';
--   delete from permission_catalog where resource='notification' and action='set_token';
--   create or replace function set_bot_token … (เวอร์ชันเดิมเช็ค role='admin' อยู่ใน git history ของไฟล์นี้)

insert into public.permission_catalog (resource, action, label, group_name, sort) values
  ('notification', 'set_token', 'ตั้งค่าแจ้งเตือน: ตั้ง/เปลี่ยน Telegram Bot Token (กุญแจของบอท)', 'ตั้งค่าโปรแกรม,ฐานข้อมูล', 949)
on conflict (resource, action) do update set label = excluded.label, group_name = excluded.group_name, sort = excluded.sort;

insert into public.role_permissions (role, permission_key, allowed)
select 'admin', 'notification:set_token', true
where not exists (select 1 from public.role_permissions where role::text = 'admin' and permission_key = 'notification:set_token');

create or replace function public.set_bot_token(p_token text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not public.has_perm('notification:set_token') then
    raise exception 'forbidden: ต้องมีสิทธิ์ notification:set_token';
  end if;
  update public.notification_settings
    set bot_token = nullif(btrim(p_token), ''), updated_at = now()
    where id = 1;
end;
$$;

-- ตรวจผล:
-- select * from permission_catalog where resource='notification';                 -- 1 แถว set_token
-- select role, allowed from role_permissions where permission_key='notification:set_token';  -- admin true
-- select set_config('request.jwt.claims','{"sub":"<uuid admin>"}',true), public.has_perm('notification:set_token');  -- true
