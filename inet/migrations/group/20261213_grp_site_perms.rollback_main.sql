-- ══ ย้อนขั้น E2 (สิทธิ์ต่อไซต์) · ฐาน Main INET (thai_summit_esm) · 2026-12-13 ══
-- คืน: has_perm / wf_profile_has_perm เนื้อเดิม (จาก grp.fn_backup kind 'site_perm') · unique (role, permission_key) · ด่านทะเบียนกลางเดิม
-- แถวที่ไซต์ทับไว้ = ย้ายไป archive.grp_role_permissions_site (ไม่ลบทิ้ง · ลงกลับได้ด้วย insert … select หลังรัน 13a ใหม่)
-- 🔴 ต้องย้อนไฟล์นี้ก่อนย้อน 20261212 (ด่านที่นี่เรียก grp.can_admin ของ 12a)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.module_blocked(uuid,text)') is not null then
    raise exception 'ขั้น E3 ยังติดตั้งอยู่ — รัน 20261216_grp_site_modules.rollback_main.sql ก่อน';
  end if;
end $$;

-- ① ตัวตัดสินกลับเป็นของเดิมก่อน (ระหว่างนี้ถ้าล้ม = ยังใช้ตัวใหม่ได้ ไม่มีช่วงไร้ has_perm)
do $$
declare r record;
begin
  if to_regclass('grp.fn_backup') is null then return; end if;
  for r in select fn, def from grp.fn_backup where kind = 'site_perm' and def is not null and to_regprocedure(fn) is not null loop
    execute r.def;
  end loop;
end $$;

-- ② แถวของไซต์ → archive แล้วเอาออกจากตาราง (คืน unique เดิมต้องไม่มี (role, คีย์) ซ้ำ)
create schema if not exists archive;
revoke all on schema archive from public, anon, authenticated;
create table if not exists archive.grp_role_permissions_site (
  id text, role text, permission_key text, allowed boolean, updated_at timestamptz, updated_by uuid,
  scope_node_id uuid, archived_at timestamptz not null default now());
revoke all on archive.grp_role_permissions_site from public, anon, authenticated;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'role_permissions' and column_name = 'scope_node_id') then
    execute 'insert into archive.grp_role_permissions_site (id, role, permission_key, allowed, updated_at, updated_by, scope_node_id)
               select id::text, role::text, permission_key, allowed, updated_at, updated_by, scope_node_id
               from public.role_permissions where scope_node_id is not null';
    execute 'delete from public.role_permissions where scope_node_id is not null';
  end if;
end $$;

-- ③ ด่าน + คีย์ + คอลัมน์
drop policy if exists grp_rp_ins on public.role_permissions;
drop policy if exists grp_rp_upd on public.role_permissions;
drop policy if exists grp_rp_del on public.role_permissions;
drop policy if exists grp_rp_site_admin on public.role_permissions;
do $$
begin
  if to_regprocedure('grp.share_table(regclass)') is not null then
    perform grp.share_table('public.role_permissions');     -- ด่านทะเบียนกลางเดิม (grp_central_*)
  end if;
end $$;
drop trigger if exists grp_rp_scope_check on public.role_permissions;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'role_permissions_role_permission_key_key'
                   and conrelid = 'public.role_permissions'::regclass) then
    alter table public.role_permissions add constraint role_permissions_role_permission_key_key unique (role, permission_key);
  end if;
end $$;
drop index if exists public.role_permissions_scope_role_key;
alter table public.role_permissions drop column if exists scope_key;
alter table public.role_permissions drop column if exists scope_node_id;

-- ④ ฟังก์ชันของ E2 (คงทะเบียน grp.perm_su_only ไว้ · ไม่มีใครอ่านหลังย้อน)
drop function if exists public.grp_my_permissions();
drop function if exists grp.rpc_my_permissions();
drop function if exists grp.perm_for(uuid, text);
drop function if exists grp.rp_scope_check();
drop function if exists grp.is_su_only_perm(text);
do $$
begin
  if to_regclass('grp.fn_backup') is not null then delete from grp.fn_backup where kind = 'site_perm'; end if;
end $$;

select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname = 'grp' and p.proname in ('perm_for', 'rpc_my_permissions', 'rp_scope_check', 'is_su_only_perm'))
        or (n.nspname = 'public' and (p.proname = 'grp_my_permissions' or (p.proname in ('has_perm', 'wf_profile_has_perm') and p.prosrc like '%grp.perm_for%')))
  ) as "ฟังก์ชัน E2 ที่เหลือ (ต้อง 0)",
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'role_permissions' and column_name in ('scope_node_id', 'scope_key')) as "คอลัมน์ไซต์ที่เหลือ (ต้อง 0)",
  (select count(*) from archive.grp_role_permissions_site) as "แถวไซต์ที่เก็บใน archive";
