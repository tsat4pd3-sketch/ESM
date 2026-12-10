-- 🛠️ TPM — สิทธิ์ "บันทึกผลตรวจรับรองขั้น AM" (tpm:am_audit)
-- Project: Main ("MAIN" · ewhdfqwfwofivojtsizn) · 2026-12-09 · 📄 docs/modules/tpm.md §ขั้น AM
-- ค่าเริ่มต้น = คัดลอกจากผู้ถือ tpm:assess (คนประเมินเกรดเครื่อง = ทีมวางระบบซ่อมบำรุง) — ไม่เดา role · ปรับต่อที่ /permissions
-- ย้อน:
--   delete from role_permissions where permission_key = 'tpm:am_audit';
--   delete from permission_catalog where resource = 'tpm' and action = 'am_audit';

insert into public.permission_catalog (resource, action, label, group_name, sort) values
  ('tpm', 'am_audit', 'TPM: บันทึกผลตรวจรับรองขั้น AM (1–7) รายเครื่อง', 'การตรวจสอบและซ่อมบำรุง', 641)
on conflict (resource, action) do update
  set label = excluded.label, group_name = excluded.group_name, sort = excluded.sort;

insert into public.role_permissions (role, permission_key, allowed)
select role, 'tpm:am_audit', true from public.role_permissions
 where permission_key = 'tpm:assess' and allowed
on conflict (role, permission_key) do nothing;

-- ตรวจ:
--   select string_agg(role::text, ',' order by role) from role_permissions where permission_key = 'tpm:am_audit' and allowed;
--   select * from permission_catalog where resource = 'tpm' order by sort;
