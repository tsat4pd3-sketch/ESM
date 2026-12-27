-- ══ ระบบกรุ๊ป — แยก 4 แกนของผู้ใช้ให้ชัด: Role · Position · Authorization · Responsible · ฐาน Main INET (thai_summit_esm) · 2026-12-24 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261220a (E6) · รันซ้ำได้ · ย้อน = 20261224_grp_user_access.rollback_main.sql
-- 📄 docs/modules/group-platform.md §4 แกนของผู้ใช้
--
-- ที่มา (user 23/12): "ต้องแยกไห้ชัด role กับ authorize" → "role , position , authorization, responsible" → "ต้องแยกไห้ชัดเจน ตอนนี้ปนมั่ว"
-- 4 แกน (ห้ามแกนหนึ่งให้ผลแทนอีกแกน):
--   · Role          = กดอะไรได้ (หน้า/ปุ่ม)            → profiles.role + role_permissions (ไม่แตะในไฟล์นี้)
--   · Position      = เป็นใครในองค์กร (HR)             → employees / positions / grades · ไม่ให้สิทธิ์อะไรเลย (ไม่แตะ)
--   · Authorization = ทำที่ไหน ระดับไหน                → **grp.user_access** (ไฟล์นี้) · ที่เดียวของ "สิทธิ์เข้าถึงไซต์"
--   · Responsible   = ต้องรับผิดชอบ/อนุมัติอะไร          → org_assignments (ไม่แตะ) · ได้ "แก้" หน่วยนั้นอัตโนมัติ (กติกาเดิมของ compute)
-- ก่อนไฟล์นี้ Authorization กระจาย 2 ตาราง: grp.site_admins (ผู้ดูแลไซต์) + grp.overview_nodes (ผู้บริหารดูภาพรวม)
--   ⇒ รวมเป็น grp.user_access ตารางเดียว ระดับ view ⊂ edit ⊂ admin + ช่วงวันที่
--   · view  = เห็นข้อมูลทุกโรงงานใต้โหนด (ผูกได้ทุกชั้นบน: กลุ่ม/SPG/บริษัท/โรงงาน)
--   · edit  = เห็น + แก้ข้อมูลงาน (ผูกได้ที่บริษัท/โรงงาน)
--   · admin = edit + ผู้ดูแลไซต์ (จัดการผู้ใช้/สิทธิ์ทับ/ค่าตั้งของไซต์) (ผูกได้ที่บริษัท/โรงงาน)
--   · โรงงานบ้าน (profiles.org_node_id) = edit อัตโนมัติเหมือนเดิม · super user = ทุกโรงงานเหมือนเดิม
-- 🔴 role 'admin' ไม่ได้ทำให้เป็นผู้ดูแลไซต์ — ผู้ดูแลไซต์มาจาก level 'admin' ที่นี่เท่านั้น (เหมือน E1 · role admin = ชุดปุ่มครบ
--    แต่ข้อมูล/ทะเบียนกลาง/สิทธิ์ทับ ถูกตัดตาม Authorization อยู่แล้วที่ RLS)
-- 🏢 บริษัทที่ยังไม่มีโรงงาน (15 แห่ง · 20261221a) — คงกติกา 17/12 "บริษัท = ชั้นเดียวกับโรงงาน ไม่มีชั้นคั่น":
--    ผูกผู้ดูแล/สิทธิ์ทับ/ค่าตั้งได้ · สร้างบัญชี/ข้อมูลงานยังไม่ได้จนกว่าจะเพิ่มโหนดโรงงาน (grp.user_target เดิม)
-- ตารางเดิม site_admins / overview_nodes = เลิกใช้ (ไม่ลบ · ไม่มีใครอ่านแล้ว) · rollback คัดข้อมูลกลับให้ครบ

do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.overview_nodes') is null or to_regprocedure('grp.rpc_overview_set(uuid,uuid,boolean,text)') is null then
    raise exception 'ยังไม่ได้รัน 20261220a (E6 ภาพรวมผู้บริหาร)';
  end if;
  if to_regclass('grp.site_admins') is null or to_regprocedure('grp.live_admin_sites(uuid)') is null then
    raise exception 'ยังไม่ได้รัน 20261212b (ผู้ดูแลไซต์)';
  end if;
  if to_regclass('grp.fn_backup') is null then
    raise exception 'ยังไม่ได้รัน 20261210a (grp.fn_backup)';
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

-- ── 0. เก็บเนื้อฟังก์ชันเดิมก่อนแก้ (ย้อนได้เป๊ะ · รันซ้ำไม่ทับของเดิม) ──
insert into grp.fn_backup (fn, def, kind, note)
select f, pg_get_functiondef(f::regprocedure), 'user_access', '4 แกน: ก่อนย้าย Authorization ไป grp.user_access'
from unnest(array[
  'grp.compute(uuid)', 'grp.live_admin_sites(uuid)', 'grp.rpc_admin_overview()',
  'grp.rpc_site_admin_add(uuid,uuid,date,date,text)', 'grp.rpc_site_admin_remove(uuid)',
  'grp.rpc_overview_list()', 'grp.rpc_overview_set(uuid,uuid,boolean,text)']) f
on conflict (fn, kind) do nothing;

-- ── 1. ทะเบียน Authorization (client แตะตรงไม่ได้ · ผ่าน RPC ข้อ 4–5) ──
create table if not exists grp.user_access (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  node_id     uuid not null references public.org_nodes(id) on delete cascade,
  level       text not null constraint user_access_level check (level in ('view', 'edit', 'admin')),
  starts_on   date,
  ends_on     date,
  note        text,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  constraint user_access_once unique (profile_id, node_id),
  constraint user_access_range check (starts_on is null or ends_on is null or starts_on <= ends_on)
);
revoke all on grp.user_access from public, anon, authenticated;
comment on table grp.user_access is
  'Authorization (ทำที่ไหน ระดับไหน) — view ⊂ edit ⊂ admin · แหล่งเดียวของผู้ดูแลไซต์ + ผู้บริหารดูภาพรวม (24/12) · docs/modules/group-platform.md §4 แกน';

create or replace function grp.user_access_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  select n.kind into k from public.org_nodes n where n.id = new.node_id;
  if k is null or k not in ('company_group', 'spg', 'company', 'plant') then
    raise exception 'สิทธิ์เข้าถึงผูกได้ที่โหนดชั้นบนเท่านั้น (กลุ่ม/SPG/บริษัท/โรงงาน) — %', new.node_id;
  end if;
  if new.level in ('edit', 'admin') and k not in ('company', 'plant') then
    raise exception 'ระดับ % ผูกได้ที่บริษัทหรือโรงงานเท่านั้น — เหนือขึ้นไปให้ "ดู" อย่างเดียว', new.level;
  end if;
  return new;
end $$;
drop trigger if exists user_access_check on grp.user_access;
create trigger user_access_check before insert or update on grp.user_access
  for each row execute function grp.user_access_check();

-- ── 2. ย้ายของเดิมเข้าตารางเดียว (ครั้งเดียว · ห้ามลบธง) ──
do $$
declare a int; v int;
begin
  if not exists (select 1 from grp.settings where key = 'user_access_backfilled') then
    insert into grp.user_access (profile_id, node_id, level, starts_on, ends_on, note, created_at, created_by)
    select s.profile_id, s.site_node_id, 'admin', s.starts_on, s.ends_on, s.note, s.created_at, s.created_by
    from grp.site_admins s
    on conflict (profile_id, node_id) do nothing;
    get diagnostics a = row_count;
    insert into grp.user_access (profile_id, node_id, level, note, created_at, created_by)
    select o.profile_id, o.node_id, 'view', o.note, o.created_at, o.created_by
    from grp.overview_nodes o
    on conflict (profile_id, node_id) do nothing;        -- ที่เดียวกันเป็นผู้ดูแลอยู่แล้ว = ครอบ view แล้ว
    get diagnostics v = row_count;
    insert into grp.admin_log (action, detail)
    values ('user_access_backfill', jsonb_build_object('admin', a, 'view', v));
    insert into grp.settings (key, value, note)
    values ('user_access_backfilled', now()::text, 'ห้ามลบ — ลบแล้วรันซ้ำ = สิทธิ์ที่ถูกถอดไปแล้วกลับมา');
  end if;
end $$;
comment on table grp.site_admins is 'เลิกใช้ 24/12 — ข้อมูลย้ายไป grp.user_access (level admin) · เก็บไว้ให้ rollback';
comment on table grp.overview_nodes is 'เลิกใช้ 24/12 — ข้อมูลย้ายไป grp.user_access (level view) · เก็บไว้ให้ rollback';

-- แถวที่มีผลวันนี้ (โหนดยังใช้งาน + อยู่ในช่วงวันที่ · เวลาไทย)
create or replace function grp.access_live(p_profile uuid)
returns table (node_id uuid, level text)
language sql stable security definer set search_path = '' as $$
  select a.node_id, a.level
  from grp.user_access a join public.org_nodes n on n.id = a.node_id
  where a.profile_id = p_profile and n.is_active
    and (a.starts_on is null or a.starts_on <= (now() at time zone 'Asia/Bangkok')::date)
    and (a.ends_on   is null or a.ends_on   >= (now() at time zone 'Asia/Bangkok')::date)
$$;
revoke all on function grp.access_live(uuid) from public, anon, authenticated;

-- ── 3. ตัวอ่าน: ผู้ดูแลไซต์ + บัตร (เปลี่ยนแหล่งเท่านั้น · กติกาเดิม) ──
create or replace function grp.live_admin_sites(p_profile uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array(select x.node_id from grp.access_live(p_profile) x where x.level = 'admin' order by 1), '{}'::uuid[])
$$;

create or replace function grp.compute(p_profile uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_home_node uuid;
  v_nodes uuid[];
  v_see uuid[] := '{}';
  v_write uuid[] := '{}';
  v_home uuid;
  n uuid;
  r record;
  today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  select org_node_id into v_home_node from public.profiles where id = p_profile;
  -- Responsible (รักษาการ/รับผิดชอบเพิ่ม) = แก้หน่วยนั้นได้ — กติกาเดิมของ 08b
  select coalesce(array_agg(a.org_node_id), '{}') into v_nodes
  from public.org_assignments a
  where a.profile_id = p_profile and a.org_node_id is not null
    and (a.starts_on is null or a.starts_on <= today)
    and (a.ends_on is null or a.ends_on >= today);       -- ตรงกับ isGranting() (utils/orgAssignments.js)
  if v_home_node is not null then
    v_nodes := v_home_node || v_nodes;
    v_home := grp.plant_of(v_home_node);                  -- บ้านเหนือโรงงาน = null (ดูอย่างเดียว)
  else
    select plant_node_id into v_home from grp.profile_home where profile_id = p_profile;
    if v_home is not null then v_see := array[v_home]; v_write := array[v_home]; end if;
  end if;
  foreach n in array v_nodes loop
    v_see := v_see || grp.plants_under(n);
    if grp.plant_of(n) is not null then v_write := v_write || grp.plant_of(n); end if;
  end loop;
  -- super user: ทุกโรงงานที่ใช้งานในผัง ทั้ง see และ write (E6)
  if grp.live_is_super(p_profile) then
    v_see := v_see || array(select o.id from public.org_nodes o where o.kind = 'plant' and o.is_active);
    v_write := v_write || array(select o.id from public.org_nodes o where o.kind = 'plant' and o.is_active);
  end if;
  -- Authorization (grp.user_access): view = เห็น · edit/admin = เห็น + แก้ (ทุกโรงงานใต้โหนด)
  for r in select x.node_id, x.level from grp.access_live(p_profile) x loop
    v_see := v_see || grp.plants_under(r.node_id);
    if r.level in ('edit', 'admin') then v_write := v_write || grp.plants_under(r.node_id); end if;
  end loop;
  return jsonb_build_object(
    'v', 1,
    'home', v_home,
    'see',   to_jsonb(array(select distinct x from unnest(v_see) x where x is not null order by 1)),
    'write', to_jsonb(array(select distinct x from unnest(v_write) x where x is not null order by 1))
  );
end $$;
revoke all on function grp.compute(uuid) from public, anon, authenticated;
grant execute on function grp.compute(uuid) to service_role;

-- ── 4. RPC เดิมของหน้า /group-admin — ชื่อ/รูปคำตอบเดิม · อ่านเขียนตารางใหม่ ──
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
          from grp.user_access a join public.profiles p on p.id = a.profile_id
          where a.node_id = n.id and a.level = 'admin'), '[]'::jsonb))
        order by n.kind, n.sort_order nulls last, n.name)
      from public.org_nodes n
      where n.kind in ('plant', 'company') and n.is_active and (su or n.id = any (mine))), '[]'::jsonb));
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
  insert into grp.user_access (profile_id, node_id, level, starts_on, ends_on, note, created_by)
  values (p_profile, p_site, 'admin', p_starts, p_ends, p_note, me)
  on conflict (profile_id, node_id) do update
    set level = 'admin', starts_on = excluded.starts_on, ends_on = excluded.ends_on, note = excluded.note
  returning id into v;
  insert into grp.admin_log (actor, action, site_node_id, profile_id, detail)
  values (me, 'site_admin_set', p_site, p_profile, jsonb_build_object('starts_on', p_starts, 'ends_on', p_ends, 'note', p_note));
  return v;
end $$;

create or replace function grp.rpc_site_admin_remove(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r grp.user_access;
begin
  select * into r from grp.user_access where id = p_id and level = 'admin';
  if r.id is null then raise exception 'ไม่พบรายการนี้ (อาจถูกถอดไปแล้ว)'; end if;
  if not grp.live_can_admin(me, r.node_id) then raise exception 'ไม่ได้เป็นผู้ดูแลไซต์นี้'; end if;
  delete from grp.user_access where id = p_id;
  insert into grp.admin_log (actor, action, site_node_id, profile_id, detail)
  values (me, 'site_admin_remove', r.node_id, r.profile_id, to_jsonb(r));
  return true;
end $$;

create or replace function grp.rpc_overview_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not grp.live_is_super(me) then raise exception 'เฉพาะ super user'; end if;
  return jsonb_build_object(
    'nodes', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'name', n.name, 'code', n.code, 'kind', n.kind)
                       order by array_position(array['company_group', 'spg', 'company', 'plant'], n.kind), n.sort_order nulls last, n.name)
      from public.org_nodes n
      where n.kind in ('company_group', 'spg', 'company', 'plant') and n.is_active), '[]'::jsonb),
    'bindings', coalesce((
      select jsonb_agg(jsonb_build_object('profile_id', a.profile_id, 'full_name', p.full_name, 'node_id', a.node_id, 'note', a.note,
                                          'created_at', a.created_at) order by a.created_at)
      from grp.user_access a left join public.profiles p on p.id = a.profile_id
      where a.level = 'view'), '[]'::jsonb));
end $$;

create or replace function grp.rpc_overview_set(p_profile uuid, p_node uuid, p_on boolean, p_note text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not grp.live_is_super(me) then raise exception 'เฉพาะ super user'; end if;
  if p_on then
    insert into grp.user_access (profile_id, node_id, level, note, created_by)
    values (p_profile, p_node, 'view', p_note, me)
    on conflict (profile_id, node_id) do update
      set note = excluded.note where grp.user_access.level = 'view';   -- มีระดับสูงกว่าอยู่แล้ว = ครอบ view แล้ว ไม่ลดระดับ
  else
    delete from grp.user_access where profile_id = p_profile and node_id = p_node and level = 'view';
  end if;
  insert into grp.admin_log (actor, action, site_node_id, profile_id, detail)
  values (me, case when p_on then 'overview_on' else 'overview_off' end, p_node, p_profile,
          jsonb_build_object('note', p_note));
  return true;
end $$;

-- ── 5. RPC ใหม่ของจอ /add-user (แผง ③ Authorization + ④ Responsible ของบัญชีที่กำลังแก้) ──
-- ใครอ่านได้: ตัวเอง · super · ผู้ดูแลไซต์ของบัญชีนั้น
-- ใครแก้ได้: super = ทุกโหนดชั้นบน · ผู้ดูแลไซต์ = เฉพาะไซต์ที่ตัวเองดูแล (ระดับ admin ให้ได้เฉพาะคนในไซต์ · D3 เดิม)
-- 🔴 แก้ของตัวเองไม่ได้ (ยกเว้น super) — กันยกสิทธิ์ตัวเอง
create or replace function grp.rpc_user_access(p_profile uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  su boolean := grp.live_is_super(me);
  mine uuid[] := grp.live_admin_sites(me);
  v_site uuid := grp.site_of_profile(p_profile);
  v_home_node uuid;
  v_home uuid;
  can_edit boolean;
begin
  if me is null then raise exception 'ต้องเข้าสู่ระบบ'; end if;
  if not (su or me = p_profile or coalesce(v_site = any (mine), false)) then
    raise exception 'ไม่ได้เป็นผู้ดูแลไซต์ของบัญชีนี้';
  end if;
  can_edit := (su or (me <> p_profile and cardinality(mine) > 0));
  select org_node_id into v_home_node from public.profiles where id = p_profile;
  v_home := coalesce(grp.plant_of(v_home_node), (select h.plant_node_id from grp.profile_home h where h.profile_id = p_profile));
  return jsonb_build_object(
    'super', grp.live_is_super(p_profile),
    'can_edit', can_edit,
    'home', (select jsonb_build_object('id', n.id, 'name', n.name, 'kind', n.kind) from public.org_nodes n where n.id = v_home),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'node_id', a.node_id, 'name', n.name, 'code', n.code, 'kind', n.kind, 'level', a.level,
        'starts_on', a.starts_on, 'ends_on', a.ends_on, 'note', a.note, 'active', n.is_active
          and (a.starts_on is null or a.starts_on <= (now() at time zone 'Asia/Bangkok')::date)
          and (a.ends_on   is null or a.ends_on   >= (now() at time zone 'Asia/Bangkok')::date),
        'editable', su or (me <> p_profile and a.node_id = any (mine)))
        order by array_position(array['company_group', 'spg', 'company', 'plant'], n.kind), n.name)
      from grp.user_access a join public.org_nodes n on n.id = a.node_id
      where a.profile_id = p_profile), '[]'::jsonb),
    'responsible', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'node_id', a.org_node_id, 'name', n.name, 'node_kind', n.kind, 'kind', a.kind,
        'starts_on', a.starts_on, 'ends_on', a.ends_on) order by n.name)
      from public.org_assignments a left join public.org_nodes n on n.id = a.org_node_id
      where a.profile_id = p_profile), '[]'::jsonb),
    'options', case when can_edit then coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'name', n.name, 'code', n.code, 'kind', n.kind)
                       order by array_position(array['company_group', 'spg', 'company', 'plant'], n.kind), n.sort_order nulls last, n.name)
      from public.org_nodes n
      where n.is_active and n.kind in ('company_group', 'spg', 'company', 'plant')
        and (su or n.id = any (mine))), '[]'::jsonb) else '[]'::jsonb end);
end $$;

create or replace function grp.rpc_user_access_set(p_profile uuid, p_node uuid, p_level text, p_starts date default null,
                                                   p_ends date default null, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); su boolean := grp.live_is_super(me); v uuid;
begin
  if me is null then raise exception 'ต้องเข้าสู่ระบบ'; end if;
  if p_level not in ('view', 'edit', 'admin') then raise exception 'ระดับต้องเป็น view / edit / admin'; end if;
  if not su then
    if me = p_profile then raise exception 'ตั้งสิทธิ์เข้าถึงให้ตัวเองไม่ได้ — ให้ผู้ดูแลคนอื่นหรือ super user ตั้ง'; end if;
    if not (p_node = any (grp.live_admin_sites(me))) then
      raise exception 'ไม่ได้เป็นผู้ดูแลไซต์นี้ — ตั้งได้เฉพาะไซต์ที่ตัวเองดูแล';
    end if;
    if p_level = 'admin' and grp.site_of_profile(p_profile) is distinct from p_node then
      raise exception 'ผู้ดูแลไซต์มอบระดับ "ผู้ดูแล" ได้เฉพาะคนในไซต์ตัวเอง — คนนอกไซต์ให้ super user มอบ';
    end if;
  end if;
  if not exists (select 1 from public.profiles where id = p_profile) then raise exception 'ไม่พบบัญชีนี้'; end if;
  insert into grp.user_access (profile_id, node_id, level, starts_on, ends_on, note, created_by)
  values (p_profile, p_node, p_level, p_starts, p_ends, p_note, me)
  on conflict (profile_id, node_id) do update
    set level = excluded.level, starts_on = excluded.starts_on, ends_on = excluded.ends_on, note = excluded.note
  returning id into v;
  insert into grp.admin_log (actor, action, site_node_id, profile_id, detail)
  values (me, 'access_set', p_node, p_profile, jsonb_build_object('level', p_level, 'starts_on', p_starts, 'ends_on', p_ends, 'note', p_note));
  return v;
end $$;

create or replace function grp.rpc_user_access_remove(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r grp.user_access;
begin
  select * into r from grp.user_access where id = p_id;
  if r.id is null then raise exception 'ไม่พบรายการนี้ (อาจถูกถอดไปแล้ว)'; end if;
  if not grp.live_is_super(me) then
    if me = r.profile_id then raise exception 'ถอดสิทธิ์เข้าถึงของตัวเองไม่ได้ — ให้ผู้ดูแลคนอื่นหรือ super user ถอด'; end if;
    if not (r.node_id = any (grp.live_admin_sites(me))) then raise exception 'ไม่ได้เป็นผู้ดูแลไซต์นี้'; end if;
  end if;
  delete from grp.user_access where id = p_id;
  insert into grp.admin_log (actor, action, site_node_id, profile_id, detail)
  values (me, 'access_remove', r.node_id, r.profile_id, to_jsonb(r));
  return true;
end $$;

revoke all on function grp.rpc_user_access(uuid), grp.rpc_user_access_set(uuid, uuid, text, date, date, text),
  grp.rpc_user_access_remove(uuid) from public, anon;
grant execute on function grp.rpc_user_access(uuid), grp.rpc_user_access_set(uuid, uuid, text, date, date, text),
  grp.rpc_user_access_remove(uuid) to authenticated;

-- ตัวห่อใน public = SECURITY INVOKER (แบบเดียวกับ 12b/20a · ตัวตัดสินอยู่ตัวจริงใน grp)
create or replace function public.grp_user_access(p_profile uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select grp.rpc_user_access(p_profile) $$;
create or replace function public.grp_user_access_set(p_profile uuid, p_node uuid, p_level text, p_starts date default null,
                                                      p_ends date default null, p_note text default null) returns uuid
language sql security invoker set search_path = '' as $$ select grp.rpc_user_access_set(p_profile, p_node, p_level, p_starts, p_ends, p_note) $$;
create or replace function public.grp_user_access_remove(p_id uuid) returns boolean
language sql security invoker set search_path = '' as $$ select grp.rpc_user_access_remove(p_id) $$;
revoke all on function public.grp_user_access(uuid), public.grp_user_access_set(uuid, uuid, text, date, date, text),
  public.grp_user_access_remove(uuid) from public, anon;
grant execute on function public.grp_user_access(uuid), public.grp_user_access_set(uuid, uuid, text, date, date, text),
  public.grp_user_access_remove(uuid) to authenticated;

select 'grp Authorization (4 แกน) พร้อม' as "ผล",
  (select count(*) from grp.user_access where level = 'admin') as "ผู้ดูแลไซต์",
  (select count(*) from grp.user_access where level = 'edit') as "แก้ได้เพิ่ม",
  (select count(*) from grp.user_access where level = 'view') as "ดูภาพรวม",
  (select count(*) from grp.site_admins) + (select count(*) from grp.overview_nodes) as "แถวในตารางเดิม (เลิกใช้)";
