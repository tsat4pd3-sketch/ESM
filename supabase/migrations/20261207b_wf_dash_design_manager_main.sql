-- ══ e-Workflow แดชบอร์ด: ให้ manager สร้าง/จัดหน้าแดชบอร์ดได้ (2026-12-07 · คำสั่ง user) ══
-- Project: MAIN (ewhdfqwfwofivojtsizn)
-- ผล: manager ได้คีย์ wf:dash_design (สร้างแดชบอร์ด · แก้/ลบได้เฉพาะของตัวเอง ตาม RLS เดิมใน 20261204b)
-- ย้อนกลับ:
--   delete from public.role_permissions where role = 'manager' and permission_key = 'wf:dash_design';
insert into public.role_permissions (role, permission_key, allowed)
select 'manager'::user_role, 'wf:dash_design', true
where not exists (select 1 from public.role_permissions rp
                  where rp.role = 'manager'::user_role and rp.permission_key = 'wf:dash_design');
-- ตรวจหลังลง:
-- select role, allowed from role_permissions where permission_key = 'wf:dash_design' order by role;  -- admin, dept_admin, manager, supervisor
