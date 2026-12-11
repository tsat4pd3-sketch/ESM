-- ══ ระบบกรุ๊ป ขั้น E2 — สิทธิ์ของ role ต่อไซต์ (แม่แบบกรุ๊ป → ไซต์ทับรายคีย์) · ฐาน Main INET (thai_summit_esm) · 2026-12-13 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261212a/b · รันซ้ำได้ไม่พัง
-- 📄 docs/GROUP-ADMIN-DESIGN.md §2 · docs/modules/group-platform.md §ขั้น E
--
-- กติกา (user เคาะ 12/12):
--   · role_permissions.scope_node_id = null → แม่แบบกรุ๊ป (แถวเดิมทั้งหมด · ไม่ย้ายข้อมูล) · = ไซต์ (company/plant) → ทับแม่แบบเฉพาะคีย์นั้นของไซต์นั้น
--   · ตัดสิน (role, คีย์) = แถวของไซต์ฉันก่อน ไม่มี = แม่แบบ · role admin ยังผ่านทุกคีย์ · บัญชีกลางห้าม :delete เหมือนเดิม
--   · ไซต์ = grp.site_of_profile() (company/plant ตัวแรกเมื่อไล่ขึ้น · ศักดิ์เท่ากัน ไม่ไล่ค่าจากบริษัทลงโรงงาน)
--   · แก้แถวแม่แบบ = grp.is_central() (super user) · แก้แถวไซต์ = grp.can_admin(ไซต์) (ไม่ต้องถือ permissions:manage)
--   · คีย์ระดับระบบ (grp.perm_su_only) = ไซต์ทับไม่ได้ ใช้แม่แบบเสมอ
-- ⚠️ ไม่แตะ: wf_review_publish (เผยแพร่ใบงาน = ตั้งคีย์ wf:start:* ทุกแถวทุกไซต์ตาม start_roles — ตั้งใจให้ใบงานเปิดได้ทั้งกรุ๊ปเหมือนกัน)
-- ⚠️ รัน 08c ซ้ำ = ใส่ด่านทะเบียนกลางเดิม (grp_central_*) กลับที่ role_permissions ⇒ admin ไซต์แก้แถวไซต์ไม่ได้ (fail-closed) — รันผ่าน Job 8 ทั้งชุดเสมอ
-- ย้อน = 20261213_grp_site_perms.rollback_main.sql (แถวของไซต์ย้ายไป archive · คืน has_perm เดิม) — ต้องย้อนไฟล์นี้ก่อนย้อน 12
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.site_of_profile(uuid)') is null or to_regprocedure('grp.can_admin(uuid)') is null then
    raise exception 'ยังไม่ได้รัน 20261212a/b (ผู้ดูแลไซต์)';
  end if;
  if to_regclass('grp.fn_backup') is null then
    raise exception 'ยังไม่ได้รัน 20261210a (grp.fn_backup)';
  end if;
  if to_regprocedure('public.has_perm(text)') is null or to_regclass('public.role_permissions') is null then
    raise exception 'ไม่พบ has_perm(text) / role_permissions — ฐานนี้ไม่ใช่สำเนา Main';
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

-- ── 1. คีย์ระดับระบบ — ไซต์ทับไม่ได้ (ใช้แม่แบบกรุ๊ปเสมอ) · เพิ่มได้ด้วย SQL ของคนรันฐาน ──
create table if not exists grp.perm_su_only (
  permission_key text primary key,
  why            text not null,
  created_at     timestamptz not null default now()
);
revoke all on grp.perm_su_only from public, anon, authenticated;
insert into grp.perm_su_only (permission_key, why) values
  ('notification:set_token', 'กุญแจบอทใช้ร่วมทั้งกรุ๊ป'),
  ('org:manage_divisions',   'ทะเบียนฝ่ายเป็นของกลาง'),
  ('grades:manage',          'ทะเบียนเกรด HR เป็นของกลาง')
on conflict (permission_key) do nothing;

create or replace function grp.is_su_only_perm(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from grp.perm_su_only where permission_key = p_key)
$$;

-- ── 2. คอลัมน์ไซต์ + คีย์ unique ใหม่ (คอลัมน์ล้วน ⇒ upsert ใช้ได้: onConflict 'scope_key,role,permission_key') ──
alter table public.role_permissions add column if not exists scope_node_id uuid references public.org_nodes(id) on delete cascade;
alter table public.role_permissions add column if not exists scope_key uuid
  generated always as (coalesce(scope_node_id, '00000000-0000-0000-0000-000000000000'::uuid)) stored;
comment on column public.role_permissions.scope_node_id is
  'ระบบกรุ๊ป (INET): null = แม่แบบกรุ๊ป · โหนด company/plant = ไซต์นั้นทับแม่แบบ (คีย์นี้ role นี้)';
create unique index if not exists role_permissions_scope_role_key on public.role_permissions (scope_key, role, permission_key);
alter table public.role_permissions drop constraint if exists role_permissions_role_permission_key_key;
drop index if exists public.role_permissions_role_permission_key_key;

-- ไซต์ต้องเป็น company/plant · คีย์ระดับระบบห้ามมีแถวไซต์ (ทางไหนก็ตาม รวม SQL ตรง)
create or replace function grp.rp_scope_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.scope_node_id is not null then
    if not exists (select 1 from public.org_nodes n where n.id = new.scope_node_id and n.kind in ('plant', 'company')) then
      raise exception 'สิทธิ์ต่อไซต์ต้องผูกที่โหนดบริษัทหรือโรงงานเท่านั้น (%)', new.scope_node_id;
    end if;
    if grp.is_su_only_perm(new.permission_key) then
      raise exception 'คีย์ % เป็นสิทธิ์ระดับกรุ๊ป — ไซต์ทับไม่ได้ (ตั้งที่แม่แบบกรุ๊ป)', new.permission_key;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists grp_rp_scope_check on public.role_permissions;
create trigger grp_rp_scope_check before insert or update of scope_node_id, permission_key on public.role_permissions
  for each row execute function grp.rp_scope_check();

-- ── 3. ตัวตัดสิน (แหล่งเดียว · has_perm + wf_profile_has_perm เรียกตัวนี้) ──
create or replace function grp.perm_for(p_uid uuid, p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  with me as (
    select p.role, p.account_kind, coalesce(p.is_dept_admin, false) as dept,
           case when grp.is_su_only_perm(p_key) then '00000000-0000-0000-0000-000000000000'::uuid
                else coalesce(grp.site_of_profile(p.id), '00000000-0000-0000-0000-000000000000'::uuid) end as site
    from public.profiles p where p.id = p_uid
  )
  select coalesce((
    select case
      when me.account_kind = 'shared' and p_key like '%:delete' then false
      else me.role::text = 'admin'
        or coalesce((select rp.allowed from public.role_permissions rp
                     where rp.role = me.role and rp.permission_key = p_key
                       and rp.scope_key in ('00000000-0000-0000-0000-000000000000'::uuid, me.site)
                     order by (rp.scope_node_id is null) limit 1), false)
        or (me.dept and p_key not like 'page:%'
            and coalesce((select rp.allowed from public.role_permissions rp
                          where rp.role = 'dept_admin' and rp.permission_key = p_key
                            and rp.scope_key in ('00000000-0000-0000-0000-000000000000'::uuid, me.site)
                          order by (rp.scope_node_id is null) limit 1), false))
      end
    from me), false)
$$;
revoke all on function grp.perm_for(uuid, text) from public, anon, authenticated;

-- เก็บเนื้อเดิมไว้ครั้งแรกครั้งเดียว (รันซ้ำไม่ทับด้วยตัวที่แก้แล้ว) — kind แยกจาก 10a ('body') ⇒ ย้อนแยกกันได้
insert into grp.fn_backup (fn, def, kind, note)
select f::regprocedure::text, pg_get_functiondef(f::regprocedure), 'site_perm', 'E2: ไล่สิทธิ์ 2 ชั้น (ไซต์ → แม่แบบ)'
from unnest(array['public.has_perm(text)', 'public.wf_profile_has_perm(uuid,text)']) f
where to_regprocedure(f) is not null
on conflict (fn, kind) do nothing;

create or replace function public.has_perm(perm_key text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select grp.perm_for(auth.uid(), perm_key)
$$;

do $$
begin
  if to_regprocedure('public.wf_profile_has_perm(uuid,text)') is not null then
    execute $f$
      create or replace function public.wf_profile_has_perm(p_uid uuid, p_key text) returns boolean
      language sql stable security definer set search_path to 'public' as $b$
        select grp.perm_for(p_uid, p_key)
      $b$ $f$;
  end if;
end $$;

-- ── 4. ชุดสิทธิ์ที่ตัดสินแล้วของบัตรนี้ (จอ loadPermissions ใน IS_GROUP) · ทุก role · ไซต์ของคนเรียก ──
create or replace function grp.rpc_my_permissions() returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (select grp.site_of_profile(auth.uid()) as site)
  select jsonb_build_object(
    'site', (select site from s),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('role', x.role, 'permission_key', x.permission_key, 'allowed', x.allowed)
                       order by x.role, x.permission_key)
      from (
        select distinct on (rp.role, rp.permission_key) rp.role, rp.permission_key, rp.allowed
        from public.role_permissions rp, s
        where rp.scope_node_id is null
           or (rp.scope_node_id = s.site and not grp.is_su_only_perm(rp.permission_key))
        order by rp.role, rp.permission_key, (rp.scope_node_id is null)
      ) x), '[]'::jsonb))
$$;
revoke all on function grp.rpc_my_permissions() from public, anon;
grant execute on function grp.rpc_my_permissions() to authenticated;
grant execute on function grp.is_su_only_perm(text) to authenticated, service_role;

create or replace function public.grp_my_permissions() returns jsonb
language sql stable as $$ select grp.rpc_my_permissions() $$;
revoke all on function public.grp_my_permissions() from public, anon;
grant execute on function public.grp_my_permissions() to authenticated;

-- ── 5. ใครแก้แถวไหน — แทนด่านทะเบียนกลางเดิม (grp_central_*) ของตารางนี้ ──
drop policy if exists grp_central_ins on public.role_permissions;
drop policy if exists grp_central_upd on public.role_permissions;
drop policy if exists grp_central_del on public.role_permissions;
drop policy if exists grp_rp_ins on public.role_permissions;
drop policy if exists grp_rp_upd on public.role_permissions;
drop policy if exists grp_rp_del on public.role_permissions;
drop policy if exists grp_rp_site_admin on public.role_permissions;
create policy grp_rp_ins on public.role_permissions as restrictive for insert to public with check (
  (select grp.is_system())
  or (scope_node_id is null and (select grp.is_central()))
  or (scope_node_id is not null and grp.can_admin(scope_node_id)));
create policy grp_rp_upd on public.role_permissions as restrictive for update to public
  using ((select grp.is_system())
         or (scope_node_id is null and (select grp.is_central()))
         or (scope_node_id is not null and grp.can_admin(scope_node_id)))
  with check ((select grp.is_system())
         or (scope_node_id is null and (select grp.is_central()))
         or (scope_node_id is not null and grp.can_admin(scope_node_id)));
create policy grp_rp_del on public.role_permissions as restrictive for delete to public using (
  (select grp.is_system())
  or (scope_node_id is null and (select grp.is_central()))
  or (scope_node_id is not null and grp.can_admin(scope_node_id)));
-- admin ไซต์แก้แถวของไซต์ตัวเองได้โดยไม่ต้องถือ permissions:manage (ด่านเดิม role_permissions_write_perm ยังคุมแถวแม่แบบ)
create policy grp_rp_site_admin on public.role_permissions as permissive for all to authenticated
  using (scope_node_id is not null and grp.can_admin(scope_node_id))
  with check (scope_node_id is not null and grp.can_admin(scope_node_id));

-- ── ผล ──
select
  (select count(*) from public.role_permissions where scope_node_id is null)     as "แถวแม่แบบ",
  (select count(*) from public.role_permissions where scope_node_id is not null) as "แถวที่ไซต์ทับ",
  (select count(*) from grp.perm_su_only)                                        as "คีย์ระดับกรุ๊ป",
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'role_permissions' and policyname like 'grp_rp_%') as "ด่านสิทธิ์ต่อไซต์ (ต้อง 4)",
  (select count(*) from grp.fn_backup where kind = 'site_perm')                  as "ฟังก์ชันที่เก็บของเดิม";
