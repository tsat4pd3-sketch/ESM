-- 🤖 ผู้ช่วย AI — เปิดให้หัวหน้าช่าง (แบบจำกัด) · Project: MAIN ("MAIN" · ewhdfqwfwofivojtsizn)
-- 2026-12-21 · คำสั่ง user "เปิดสิทธิ์ ai:assist ให้หัวหน้าช่างด้วย" → เลือกแบบ "เฉพาะหัวหน้า 10 คน"
--   ไม่มี role "หัวหน้าช่าง" ⇒ คีย์ใหม่ ai:assist_mtn มีผลเมื่อครบ 2 เงื่อนไข:
--     ① ถือคีย์ (seed: role supervisor + bucket dept_admin) ② หน่วยต้นสังกัด (profiles.section) เป็นหน่วยช่าง · บัญชีกลางไม่ได้
--   ทะเบียนจริง 21/12 = 10 บัญชี (mtn ที่เป็นแอดมินหน่วยงาน 7 · supervisor ของ Maintenance 3)
--   ai:assist (เต็ม) ยังเป็น admin เท่านั้น ⇒ i18n_overrides เขียนได้เฉพาะ admin เหมือนเดิม
-- กฎฝั่งจอ (ต้องตรงกัน): src/utils/permissions.js canAiAssist() · idempotent · ไม่แตะ RLS / has_perm
insert into permission_catalog (resource, action, label, group_name, sort)
values ('ai', 'assist_mtn', 'ผู้ช่วย AI แบบหัวหน้าช่าง — มีผลเฉพาะบัญชีที่สังกัดหน่วยช่าง · รวมป้ายปัญหา/จัดหมวดใบซ่อมของทีมตัวเอง (ไม่รวมคำแปล EN และประเภท Downtime)', 'ภาพรวม', 144)
on conflict (resource, action) do nothing;

insert into role_permissions (role, permission_key, allowed)
values ('supervisor'::user_role, 'ai:assist_mtn', true), ('dept_admin'::user_role, 'ai:assist_mtn', true)
on conflict (role, permission_key) do nothing;

create or replace function public.can_ai_assist()
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select has_perm('ai:assist') or (
    has_perm('ai:assist_mtn')
    and exists (select 1 from profiles p where p.id = auth.uid()
      and p.section ~* '(mtn|maint|ซ่อม)' and p.account_kind is distinct from 'shared'));
$$;
revoke all on function public.can_ai_assist() from public, anon;
grant execute on function public.can_ai_assist() to authenticated, service_role;

-- ── ตรวจหลังรัน (MAIN) — ต้องได้ 10 ──
-- select count(*) from profiles p where p.section ~* '(mtn|maint|ซ่อม)' and p.account_kind is distinct from 'shared' and p.role <> 'admin'
--   and exists (select 1 from role_permissions r where r.permission_key='ai:assist_mtn' and r.allowed
--               and (r.role = p.role or (p.is_dept_admin and r.role='dept_admin')));

-- ── Rollback (MAIN) — ปิดทันที: delete from role_permissions where permission_key = 'ai:assist_mtn';
-- (คง function ไว้ เพราะ edge ai-assist เรียกอยู่ · ai:assist ยังทำงานเหมือนเดิม)
