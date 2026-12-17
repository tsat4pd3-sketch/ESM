-- ══ ระบบกรุ๊ป — super user แก้ได้ทุกโรงงาน + ผู้บริหารดูภาพรวมจากชั้นบน (ดูอย่างเดียว) + สร้างบัญชีให้ไซต์อื่น · ฐาน Main INET (thai_summit_esm) · 2026-12-20 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261212b (ทะเบียนผู้ดูแล) · รันซ้ำได้
-- 📄 docs/modules/group-platform.md §ขั้น E6 · docs/GROUP-ADMIN-DESIGN.md
--
-- ที่มา (user 16/12 17:39–17:41): "เราจะเป็นซูเปอร์แอดมินที่จะสามารถบริหารจัดการได้ทั้งทุกบริษัทในเครือไทยสมิธในผังองค์กร" +
--   iNet = ระบบกลางใช้ร่วมกันทุกบริษัท · user 17/12 14:53: "super adminทำได้หมดดิ ไม่ใช่ ที่เหนือ gm หมายถึง director evp,svp"
--   ⇒ กติกา 08/12 "ระดับสูงกว่า GM ขึ้นไป คงดูอย่างเดียวไม่แก้อะไร" = ผู้บริหาร (director/EVP/SVP) ไม่ใช่ super user
-- กติกา:
--   0) super user (grp.super_users) = บัตร see + write ทุกโรงงานที่ใช้งานในผัง · home เดิม (แถวใหม่ลงโรงงานบ้านตามเดิม)
--      · ถอด super = กลับเป็นโรงงานบ้านที่บัตรใบถัดไป · ไฟล์ E1 (12a/12b) ไม่แตะ — ไฟล์นี้ทับ grp.compute
--   1) grp.overview_nodes = ทะเบียน "ผูกดูภาพรวม" ของผู้บริหาร (บัญชีใดก็ได้ · super เป็นคนผูก) ที่โหนดชั้นบน (company_group/spg/company/plant)
--      · บัตรได้ "see" = ทุกโรงงานใต้โหนดนั้น · **ไม่เพิ่ม write เด็ดขาด** (ดูอย่างเดียว ตามกติกา 08/12)
--      · ไม่ผูก = เหมือนเดิมทุกอย่าง
--      · ไม่ใช้ org_assignments (ตัวนั้นแปลว่า "หัวหน้า" ในงานอนุมัติ/workflow/PM signoff — ผูกที่ชั้นบนแล้วกระทบ)
--   2) grp.user_target = ด่านของ edge function create-user (service_role เท่านั้น) ตอนสร้างบัญชีให้ไซต์ที่ระบุ
--      · ผ่าน = super user หรือ admin ของไซต์ของโหนดนั้น · โหนดต้องอยู่ในโรงงาน (มี plant) และยังใช้งาน
-- ย้อน = 20261220_grp_overview.rollback_main.sql (คืน compute ของ 08b เป๊ะ · ทะเบียนคงไว้ใน grp)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.live_is_super(uuid)') is null or to_regprocedure('grp.compute(uuid)') is null then
    raise exception 'ยังไม่ได้รัน 20261208b / 20261212b (บัตร + ทะเบียนผู้ดูแล)';
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

-- ── 1. ทะเบียนผูกดูภาพรวม (client แตะตรงไม่ได้ · ผ่าน RPC ข้อ 4) ──
create table if not exists grp.overview_nodes (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  node_id    uuid not null references public.org_nodes(id) on delete cascade,
  note       text,
  created_at timestamptz not null default now(),
  created_by uuid,
  primary key (profile_id, node_id)
);
revoke all on grp.overview_nodes from public, anon, authenticated;

create or replace function grp.overview_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.org_nodes n where n.id = new.node_id
                  and n.kind in ('company_group', 'spg', 'company', 'plant')) then
    raise exception 'ผูกดูภาพรวมได้ที่โหนดชั้นบนเท่านั้น (กลุ่ม/SPG/บริษัท/โรงงาน) — %', new.node_id;
  end if;
  return new;
end $$;
drop trigger if exists overview_check on grp.overview_nodes;
create trigger overview_check before insert or update on grp.overview_nodes
  for each row execute function grp.overview_check();

-- ── 2. บัตรผ่าน: ของ 08b เป๊ะ + super = ทุกโรงงาน (see+write) + ผูกดูภาพรวม (เพิ่ม see อย่างเดียว) ──
create or replace function grp.compute(p_profile uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_home_node uuid;
  v_nodes uuid[];
  v_see uuid[] := '{}';
  v_write uuid[] := '{}';
  v_home uuid;
  n uuid;
  today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  select org_node_id into v_home_node from public.profiles where id = p_profile;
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

  -- super user: ทุกโรงงานที่ใช้งานในผัง ทั้ง see และ write (user 17/12 "super adminทำได้หมด")
  if grp.live_is_super(p_profile) then
    v_see := v_see || array(select o.id from public.org_nodes o where o.kind = 'plant' and o.is_active);
    v_write := v_write || array(select o.id from public.org_nodes o where o.kind = 'plant' and o.is_active);
  end if;

  -- ผูกดูภาพรวม (ผู้บริหาร): see เท่านั้น · write ไม่แตะ (ดูอย่างเดียว)
  foreach n in array coalesce(array(select o.node_id from grp.overview_nodes o where o.profile_id = p_profile), '{}'::uuid[]) loop
    v_see := v_see || grp.plants_under(n);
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

-- ── 3. ด่านสร้างบัญชีให้ไซต์ (edge function create-user · service_role เท่านั้น) ──
-- คืน {site, plant} ถ้าผู้สร้างมีสิทธิ์ · ไม่มีสิทธิ์/โหนดไม่ถูก = error (function ตีกลับ 403)
create or replace function grp.user_target(p_caller uuid, p_node uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_site uuid; v_plant uuid;
begin
  if p_caller is null or p_node is null then raise exception 'ต้องระบุผู้สร้างและโหนด'; end if;
  if not exists (select 1 from public.org_nodes where id = p_node and is_active) then
    raise exception 'ไม่พบโหนดนี้ในผัง หรือปิดใช้งานแล้ว';
  end if;
  v_plant := grp.plant_of(p_node);
  if v_plant is null then
    raise exception 'โหนดต้องอยู่ในโรงงาน (บัญชีที่บ้านเหนือโรงงานยังสร้างทางนี้ไม่ได้)';
  end if;
  v_site := grp.site_of(p_node);
  if not grp.live_can_admin(p_caller, v_site) then
    raise exception 'ไม่ได้เป็นผู้ดูแลไซต์นี้ — สร้างบัญชีให้ไซต์นี้ไม่ได้';
  end if;
  return jsonb_build_object('site', v_site, 'plant', v_plant);
end $$;
revoke all on function grp.user_target(uuid, uuid) from public, anon, authenticated;
grant execute on function grp.user_target(uuid, uuid) to service_role;

-- ── 4. RPC ของหน้า /group-admin (super user เท่านั้น · เขียน admin_log) ──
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
      select jsonb_agg(jsonb_build_object('profile_id', o.profile_id, 'full_name', p.full_name, 'node_id', o.node_id, 'note', o.note,
                                          'created_at', o.created_at) order by o.created_at)
      from grp.overview_nodes o left join public.profiles p on p.id = o.profile_id), '[]'::jsonb));
end $$;

create or replace function grp.rpc_overview_set(p_profile uuid, p_node uuid, p_on boolean, p_note text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not grp.live_is_super(me) then raise exception 'เฉพาะ super user'; end if;
  if p_on then
    insert into grp.overview_nodes (profile_id, node_id, note, created_by)
    values (p_profile, p_node, p_note, me)
    on conflict (profile_id, node_id) do update set note = excluded.note;
  else
    delete from grp.overview_nodes where profile_id = p_profile and node_id = p_node;
  end if;
  insert into grp.admin_log (actor, action, site_node_id, profile_id, detail)
  values (me, case when p_on then 'overview_on' else 'overview_off' end, p_node, p_profile,
          jsonb_build_object('note', p_note));
  return true;
end $$;

revoke all on function grp.rpc_overview_list(), grp.rpc_overview_set(uuid, uuid, boolean, text) from public, anon;
grant execute on function grp.rpc_overview_list(), grp.rpc_overview_set(uuid, uuid, boolean, text) to authenticated;

-- ตัวห่อใน public = SECURITY INVOKER (แบบเดียวกับ 12b · ตัวตัดสินอยู่ตัวจริงใน grp)
create or replace function public.grp_overview_list() returns jsonb
language sql stable security invoker set search_path = '' as $$ select grp.rpc_overview_list() $$;
create or replace function public.grp_overview_set(p_profile uuid, p_node uuid, p_on boolean, p_note text default null) returns boolean
language sql security invoker set search_path = '' as $$ select grp.rpc_overview_set(p_profile, p_node, p_on, p_note) $$;
create or replace function public.grp_user_target(p_caller uuid, p_node uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select grp.user_target(p_caller, p_node) $$;
revoke all on function public.grp_overview_list(), public.grp_overview_set(uuid, uuid, boolean, text) from public, anon;
grant execute on function public.grp_overview_list(), public.grp_overview_set(uuid, uuid, boolean, text) to authenticated;
revoke all on function public.grp_user_target(uuid, uuid) from public, anon, authenticated;
grant execute on function public.grp_user_target(uuid, uuid) to service_role;

-- ── 5. edge function delete-user / reset-user-password: super user จัดการบัญชีได้ทุกโรงงาน (service_role เท่านั้น) ──
create or replace function grp.svc_is_super(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select coalesce(grp.live_is_super(p_profile), false) $$;
revoke all on function grp.svc_is_super(uuid) from public, anon, authenticated;
grant execute on function grp.svc_is_super(uuid) to service_role;
create or replace function public.grp_live_is_super(p_profile uuid) returns boolean
language sql stable security invoker set search_path = '' as $$ select grp.svc_is_super(p_profile) $$;
revoke all on function public.grp_live_is_super(uuid) from public, anon, authenticated;
grant execute on function public.grp_live_is_super(uuid) to service_role;

select 'grp super ทุกโรงงาน + ภาพรวมผู้บริหาร + ด่านสร้างบัญชี พร้อม' as "ผล",
  (select count(*) from grp.overview_nodes) as "ผูกดูภาพรวม",
  (select count(*) from grp.super_users) as "super user";
