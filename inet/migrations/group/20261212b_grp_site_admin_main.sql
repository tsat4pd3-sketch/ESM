-- ══ ระบบกรุ๊ป ขั้น E1 — ผู้ดูแล: ทะเบียน super user + admin ไซต์ · บัตร · RPC · ฐาน Main INET (thai_summit_esm) · 2026-12-12 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261208b + 20261212a · รันซ้ำได้ไม่พัง
-- 📄 docs/GROUP-ADMIN-DESIGN.md §1 · docs/modules/group-platform.md §ขั้น E
--
-- กติกา (user 11/12):
--   · "ไซต์" = โหนด company หรือ plant · ศักดิ์เท่ากัน ไม่มีใครคุมใคร · ไซต์ของคน = company/plant ตัวแรกเมื่อไล่ขึ้นจากโหนดบ้าน
--   · super user (ทั้งกรุ๊ป · 2–3 คน) = แม่แบบกรุ๊ป + ทะเบียนกลาง + มอบ admin ไซต์ไหนก็ได้
--   · admin ไซต์ = ตั้งค่าไซต์ของตัวเองไซต์เดียว · มอบ admin ต่อให้ "คนในไซต์ตัวเอง" ได้ (D3)
--   · ไม่ผูกกับ role · ไม่ให้เห็น/แก้ "ข้อมูลงาน" เพิ่ม (นั่นยังเป็น see/write ของขั้น B เหมือนเดิม)
--   · admin แผนก (`profiles.is_dept_admin`) ไม่เกี่ยวกับไฟล์นี้ — ยังอยู่ในหน่วยตัวเอง + ด่านโรงงานของขั้น B
-- ทำไมไม่ใช้ org_assignments (ที่ร่างไว้): ตารางนั้นมี CHECK kind ∈ (head, acting) · เขียนต้องมี has_perm('org:manage') ·
--   และจอเดิม (assignmentOverlay) ตีความทุกแถวเป็น "ขยายขอบเขตข้อมูล" ⇒ แยกเป็นทะเบียนใน schema grp · แก้ผ่าน RPC เท่านั้น
-- ⏳ ทะเบียน super user ว่าง = แก้ทะเบียนกลางได้ตามกติกานำร่องเดิม (คนแก้ P4 ได้) จนกว่าจะลงชื่อคนแรกด้วย grp.super_seed()
-- ย้อน = 20261212_grp_site_admin.rollback_both.sql (คืน hook ของ 08b · ถอด RPC · คงทะเบียนไว้)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.compute(uuid)') is null then
    raise exception 'ยังไม่ได้รัน 20261208b_grp_claims_main.sql';
  end if;
  if to_regprocedure('grp.can_admin(uuid)') is null then
    raise exception 'ยังไม่ได้รัน 20261212a_grp_site_admin_both.sql';
  end if;
  -- ฟังก์ชันข้างล่าง (DEFINER) อ่าน org_nodes/profiles ทั้งผัง ⇒ เจ้าของต้องข้าม RLS (ไม่งั้น super user เห็นแค่กิ่งตัวเอง)
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

-- ── 1. ไซต์ของโหนด: company/plant ตัวแรกเมื่อไล่ขึ้น (ตัวเองเป็นไซต์ = ตัวเอง) · เหนือไซต์ (SPG/กลุ่ม) = null ──
create or replace function grp.site_of(p_node uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  with recursive up as (
    select n.id, n.kind, n.parent_id, 0 as d from public.org_nodes n where n.id = p_node
    union all
    select p.id, p.kind, p.parent_id, up.d + 1 from public.org_nodes p join up on p.id = up.parent_id
    where up.kind not in ('plant', 'company') and up.d < 30
  )
  select id from up where kind in ('plant', 'company') order by d limit 1
$$;

-- ไซต์ของบัญชี: โหนดบ้าน → ไซต์ · ไม่ผูกโหนด = โรงงานที่ backfill ไว้ (บัญชีเดิม = P4)
create or replace function grp.site_of_profile(p_profile uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select grp.site_of(p.org_node_id) from public.profiles p where p.id = p_profile and p.org_node_id is not null),
    (select h.plant_node_id from grp.profile_home h where h.profile_id = p_profile))
$$;

-- ── 2. ทะเบียน (client แตะตรงไม่ได้ · ผ่าน RPC ข้างล่างเท่านั้น) ──
create table if not exists grp.super_users (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  note       text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create table if not exists grp.site_admins (
  id           uuid primary key default gen_random_uuid(),
  site_node_id uuid not null references public.org_nodes(id) on delete cascade,
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  starts_on    date,
  ends_on      date,
  note         text,
  created_at   timestamptz not null default now(),
  created_by   uuid,
  constraint site_admins_once unique (site_node_id, profile_id),
  constraint site_admins_range check (starts_on is null or ends_on is null or starts_on <= ends_on)
);
create table if not exists grp.admin_log (
  id           bigserial primary key,
  at           timestamptz not null default now(),
  actor        uuid,
  action       text not null,
  site_node_id uuid,
  profile_id   uuid,
  detail       jsonb
);
revoke all on grp.super_users, grp.site_admins, grp.admin_log from public, anon, authenticated;

-- ไซต์ต้องเป็นโหนด company/plant (กันมอบที่แผนก/SPG ทางไหนก็ตาม รวม SQL ตรง)
create or replace function grp.site_admin_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.org_nodes n where n.id = new.site_node_id and n.kind in ('plant', 'company')) then
    raise exception 'admin ไซต์ต้องผูกที่โหนดบริษัทหรือโรงงานเท่านั้น (%)', new.site_node_id;
  end if;
  return new;
end $$;
drop trigger if exists site_admin_check on grp.site_admins;
create trigger site_admin_check before insert or update on grp.site_admins
  for each row execute function grp.site_admin_check();

-- ── 3. ผู้ดูแลตามทะเบียนสด (RPC ใช้ตัวนี้ ไม่เชื่อบัตร — บัตรอายุ ~1 ชม. ถอดแล้วยังค้างได้) ──
create or replace function grp.live_is_super(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_profile is not null and exists (select 1 from grp.super_users where profile_id = p_profile)
$$;

create or replace function grp.live_admin_sites(p_profile uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array(
    select a.site_node_id from grp.site_admins a join public.org_nodes n on n.id = a.site_node_id
    where a.profile_id = p_profile and n.is_active
      and (a.starts_on is null or a.starts_on <= (now() at time zone 'Asia/Bangkok')::date)
      and (a.ends_on   is null or a.ends_on   >= (now() at time zone 'Asia/Bangkok')::date)
    order by 1), '{}'::uuid[])
$$;

create or replace function grp.live_can_admin(p_profile uuid, p_site uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select grp.live_is_super(p_profile) or coalesce(p_site = any (grp.live_admin_sites(p_profile)), false)
$$;

-- ── 4. ช่องผู้ดูแลในบัตร ──
-- central = super user · ทะเบียน super user ยังว่าง = กติกานำร่องเดิม (แก้โรงงานเดิมได้) — กันล็อกตัวเองออกตอนเปิดใช้
create or replace function grp.compute_admin(p_profile uuid, p_write uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'su',  grp.live_is_super(p_profile),
    'adm', to_jsonb(grp.live_admin_sites(p_profile)),
    'central', grp.live_is_super(p_profile)
               or (not exists (select 1 from grp.super_users) and grp.legacy_plant() = any (coalesce(p_write, '{}'))))
$$;
revoke all on function grp.compute_admin(uuid, uuid[]) from public, anon, authenticated;
grant execute on function grp.compute_admin(uuid, uuid[]) to service_role;

-- hook ของ GoTrue: ของ 08b + ช่องผู้ดูแล · ส่วนไหนพัง ไม่ทำ login ล่ม (ผู้ดูแลพัง = ไม่มีสิทธิ์ผู้ดูแล · fail-closed)
create or replace function grp.access_token_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
  a jsonb;
  uid uuid;
begin
  begin
    uid := (event ->> 'user_id')::uuid;
    v := grp.compute(uid);
  exception when others then
    v := jsonb_build_object('v', 1, 'home', null, 'see', '[]'::jsonb, 'write', '[]'::jsonb, 'err', sqlerrm);
  end;
  begin
    a := grp.compute_admin(uid, array(select jsonb_array_elements_text(v -> 'write')::uuid));
  exception when others then
    a := jsonb_build_object('su', false, 'adm', '[]'::jsonb, 'central', false, 'adm_err', sqlerrm);
  end;
  return jsonb_set(event, '{claims,grp}', v || a || jsonb_build_object('v', 2), true);
end $$;
revoke all on function grp.access_token_hook(jsonb) from public, anon, authenticated, service_role;
grant execute on function grp.access_token_hook(jsonb) to supabase_auth_admin;

-- ── 5. ย้ายของเดิม (ครั้งเดียว): role admin ของโรงงานเดิม → admin ไซต์ P4 ──
do $$
declare k int;
begin
  if not exists (select 1 from grp.settings where key = 'site_admin_backfilled') then
    insert into grp.site_admins (site_node_id, profile_id, note)
    select grp.legacy_plant(), p.id, 'ย้ายจาก role admin ตอนเปิดขั้น E1'
    from public.profiles p
    where p.role::text = 'admin'
      and (grp.compute(p.id) ->> 'home')::uuid = grp.legacy_plant()
    on conflict (site_node_id, profile_id) do nothing;
    get diagnostics k = row_count;
    insert into grp.admin_log (action, site_node_id, detail)
    values ('backfill', grp.legacy_plant(), jsonb_build_object('n', k));
    insert into grp.settings (key, value, note)
    values ('site_admin_backfilled', now()::text, 'ห้ามลบ — ลบแล้วรันซ้ำ = admin ที่ถูกถอดไปแล้วกลับมา');
  end if;
end $$;

-- ── 6. ลงชื่อ super user (คนรันฐานเท่านั้น · ไม่ให้สิทธิ์ใคร) ──
--   select grp.super_seed('someone@company.com', 'super user คนแรก · user สั่ง dd/mm');
create or replace function grp.super_seed(p_email text, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select u.id into v from auth.users u where lower(u.email) = lower(trim(p_email));
  if v is null or not exists (select 1 from public.profiles where id = v) then
    raise exception 'ไม่พบบัญชี % (ต้องมีทั้งใน auth.users และ profiles)', p_email;
  end if;
  insert into grp.super_users (profile_id, note) values (v, p_note) on conflict (profile_id) do nothing;
  insert into grp.admin_log (action, profile_id, detail) values ('super_seed', v, jsonb_build_object('note', p_note));
  return v;
end $$;
revoke all on function grp.super_seed(text, text) from public, anon, authenticated, service_role;

-- ── 7. RPC ของหน้า /group-admin (ตัวจริงอยู่ grp · ตัวห่อ public ให้ PostgREST เห็น) ──
create or replace function grp.rpc_admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  su boolean := grp.live_is_super(me);
  mine uuid[] := grp.live_admin_sites(me);
begin
  if me is null then raise exception 'ต้องเข้าสู่ระบบ'; end if;
  return jsonb_build_object(
    'me', jsonb_build_object('su', su, 'sites', to_jsonb(mine), 'my_site', grp.site_of_profile(me)),
    'supers_empty', not exists (select 1 from grp.super_users),
    'supers', case when su then coalesce((
        select jsonb_agg(jsonb_build_object('profile_id', s.profile_id, 'full_name', p.full_name, 'note', s.note,
                                            'created_at', s.created_at) order by p.full_name)
        from grp.super_users s join public.profiles p on p.id = s.profile_id), '[]'::jsonb)
      else null end,
    'sites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'name', n.name, 'code', n.code, 'kind', n.kind,
        'parent', (select x.name from public.org_nodes x where x.id = n.parent_id),
        'admins', coalesce((
          select jsonb_agg(jsonb_build_object('id', a.id, 'profile_id', a.profile_id, 'full_name', p.full_name,
                                              'starts_on', a.starts_on, 'ends_on', a.ends_on, 'note', a.note)
                           order by p.full_name)
          from grp.site_admins a join public.profiles p on p.id = a.profile_id
          where a.site_node_id = n.id), '[]'::jsonb))
        order by n.kind, n.sort_order nulls last, n.name)
      from public.org_nodes n
      where n.kind in ('plant', 'company') and n.is_active and (su or n.id = any (mine))), '[]'::jsonb));
end $$;

-- ผู้ที่มอบได้: super = ทุกบัญชี · admin ไซต์ = คนที่ไซต์ของเขาคือไซต์นี้ (D3)
create or replace function grp.rpc_site_people(p_site uuid, p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); su boolean := grp.live_is_super(me);
begin
  if not grp.live_can_admin(me, p_site) then raise exception 'ไม่ได้เป็นผู้ดูแลไซต์นี้'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', y.id, 'full_name', y.full_name, 'site', y.site) order by y.full_name)
    from (
      select x.* from (
        select p.id, p.full_name, grp.site_of_profile(p.id) as site
        from public.profiles p
        where coalesce(p_q, '') = '' or p.full_name ilike '%' || p_q || '%'
      ) x
      where su or x.site = p_site
      order by x.full_name
      limit 3000                      -- จอกรองเองในช่องค้นหา · super user = ทั้งกลุ่ม (ทะเบียน profiles ทั้งเครือหลักพัน)
    ) y), '[]'::jsonb);
end $$;

create or replace function grp.rpc_site_admin_add(p_site uuid, p_profile uuid, p_starts date default null,
                                                  p_ends date default null, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); v uuid;
begin
  if not grp.live_can_admin(me, p_site) then raise exception 'ไม่ได้เป็นผู้ดูแลไซต์นี้'; end if;
  if not exists (select 1 from public.org_nodes where id = p_site and kind in ('plant', 'company') and is_active) then
    raise exception 'ไซต์ต้องเป็นบริษัทหรือโรงงานที่ยังใช้งาน';
  end if;
  if not grp.live_is_super(me) and grp.site_of_profile(p_profile) is distinct from p_site then
    raise exception 'admin ไซต์มอบได้เฉพาะคนในไซต์ตัวเอง — คนนอกไซต์ให้ super user มอบ';
  end if;
  insert into grp.site_admins (site_node_id, profile_id, starts_on, ends_on, note, created_by)
  values (p_site, p_profile, p_starts, p_ends, p_note, me)
  on conflict (site_node_id, profile_id) do update
    set starts_on = excluded.starts_on, ends_on = excluded.ends_on, note = excluded.note
  returning id into v;
  insert into grp.admin_log (actor, action, site_node_id, profile_id, detail)
  values (me, 'site_admin_set', p_site, p_profile, jsonb_build_object('starts_on', p_starts, 'ends_on', p_ends, 'note', p_note));
  return v;
end $$;

create or replace function grp.rpc_site_admin_remove(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r grp.site_admins;
begin
  select * into r from grp.site_admins where id = p_id;
  if r.id is null then raise exception 'ไม่พบรายการนี้ (อาจถูกถอดไปแล้ว)'; end if;
  if not grp.live_can_admin(me, r.site_node_id) then raise exception 'ไม่ได้เป็นผู้ดูแลไซต์นี้'; end if;
  delete from grp.site_admins where id = p_id;
  insert into grp.admin_log (actor, action, site_node_id, profile_id, detail)
  values (me, 'site_admin_remove', r.site_node_id, r.profile_id, to_jsonb(r));
  return true;
end $$;

create or replace function grp.rpc_super_add(p_profile uuid, p_note text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not grp.live_is_super(me) then raise exception 'เฉพาะ super user'; end if;
  if not exists (select 1 from public.profiles where id = p_profile) then raise exception 'ไม่พบบัญชีนี้'; end if;
  insert into grp.super_users (profile_id, note, created_by) values (p_profile, p_note, me) on conflict (profile_id) do nothing;
  insert into grp.admin_log (actor, action, profile_id, detail) values (me, 'super_add', p_profile, jsonb_build_object('note', p_note));
  return true;
end $$;

create or replace function grp.rpc_super_remove(p_profile uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not grp.live_is_super(me) then raise exception 'เฉพาะ super user'; end if;
  if (select count(*) from grp.super_users where profile_id <> p_profile) = 0 then
    raise exception 'ถอด super user คนสุดท้ายไม่ได้ — เพิ่มคนใหม่ก่อน';
  end if;
  delete from grp.super_users where profile_id = p_profile;
  insert into grp.admin_log (actor, action, profile_id) values (me, 'super_remove', p_profile);
  return true;
end $$;

revoke all on function grp.rpc_admin_overview(), grp.rpc_site_people(uuid, text),
  grp.rpc_site_admin_add(uuid, uuid, date, date, text), grp.rpc_site_admin_remove(uuid),
  grp.rpc_super_add(uuid, text), grp.rpc_super_remove(uuid) from public, anon;
grant execute on function grp.rpc_admin_overview(), grp.rpc_site_people(uuid, text),
  grp.rpc_site_admin_add(uuid, uuid, date, date, text), grp.rpc_site_admin_remove(uuid),
  grp.rpc_super_add(uuid, text), grp.rpc_super_remove(uuid) to authenticated;
grant execute on function grp.site_of(uuid), grp.site_of_profile(uuid) to authenticated, service_role;

-- ตัวห่อใน public = SECURITY INVOKER (ไม่ใช่ DEFINER ⇒ 20261209a รันซ้ำไม่ย้ายเจ้าของ · ตัวตัดสินอยู่ตัวจริงใน grp)
create or replace function public.grp_admin_overview() returns jsonb
language sql stable security invoker set search_path = '' as $$ select grp.rpc_admin_overview() $$;
create or replace function public.grp_site_people(p_site uuid, p_q text default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select grp.rpc_site_people(p_site, p_q) $$;
create or replace function public.grp_site_admin_add(p_site uuid, p_profile uuid, p_starts date default null,
                                                     p_ends date default null, p_note text default null) returns uuid
language sql security invoker set search_path = '' as $$ select grp.rpc_site_admin_add(p_site, p_profile, p_starts, p_ends, p_note) $$;
create or replace function public.grp_site_admin_remove(p_id uuid) returns boolean
language sql security invoker set search_path = '' as $$ select grp.rpc_site_admin_remove(p_id) $$;
create or replace function public.grp_super_add(p_profile uuid, p_note text default null) returns boolean
language sql security invoker set search_path = '' as $$ select grp.rpc_super_add(p_profile, p_note) $$;
create or replace function public.grp_super_remove(p_profile uuid) returns boolean
language sql security invoker set search_path = '' as $$ select grp.rpc_super_remove(p_profile) $$;
revoke all on function public.grp_admin_overview(), public.grp_site_people(uuid, text),
  public.grp_site_admin_add(uuid, uuid, date, date, text), public.grp_site_admin_remove(uuid),
  public.grp_super_add(uuid, text), public.grp_super_remove(uuid) from public, anon;
grant execute on function public.grp_admin_overview(), public.grp_site_people(uuid, text),
  public.grp_site_admin_add(uuid, uuid, date, date, text), public.grp_site_admin_remove(uuid),
  public.grp_super_add(uuid, text), public.grp_super_remove(uuid) to authenticated;

select 'grp ผู้ดูแล พร้อม' as "ผล",
  (select count(*) from grp.super_users) as "super user (0 = ยังใช้กติกานำร่อง)",
  (select count(*) from grp.site_admins) as "admin ไซต์",
  (select count(*) from public.profiles where role::text = 'admin') as "role admin ทั้งฐาน";
