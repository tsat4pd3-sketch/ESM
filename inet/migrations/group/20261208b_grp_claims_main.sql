-- ══ ระบบกรุ๊ป ขั้น B-2 — คิด "บัตรผ่านโรงงาน" จากผัง + hook ของ GoTrue · ฐาน Main ของ INET (thai_summit_esm) · 2026-12-08 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261208a · รันซ้ำได้ไม่พัง
-- 🔴 เปิด hook ใน esm-auth (env GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_*) ได้ "หลัง" ไฟล์นี้ลงแล้วเท่านั้น
--    — hook ชี้ฟังก์ชันที่ไม่มี = login ไม่ได้ทั้งระบบ
-- 📄 docs/modules/group-platform.md §ขั้น B
--
-- กติกา (user 07/12 + 08/12):
--   · เห็นโรงงานไหน = จากโหนดที่ผูก: บ้าน (`profiles.org_node_id`) + รับผิดชอบเพิ่มที่ยังมีผล (`org_assignments`)
--     โหนดอยู่ในโรงงาน ⇒ โรงงานนั้น · โหนดเหนือโรงงาน (บริษัท/SPG/กลุ่ม) ⇒ ทุกโรงงานใต้กิ่ง
--   · แก้ได้ = เฉพาะโรงงานที่โหนดอยู่ "ในโรงงาน" · ผูกเหนือโรงงาน = ดูอย่างเดียว (ระดับเหนือ GM ไม่แก้)
--   · role ไม่ขยายกิ่ง · ไม่ผูกโหนดเลย = ไม่เห็นอะไร (ยกเว้นบัญชีเดิมที่ backfill ไว้เป็นคน P4 ข้างล่าง)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.legacy_plant()') is null then
    raise exception 'ยังไม่ได้รัน 20261208a_grp_core_both.sql';
  end if;
  if not exists (select 1 from public.org_nodes where id = grp.legacy_plant() and kind = 'plant') then
    raise exception 'โรงงานเดิม % ไม่ใช่โหนด kind=plant ในผัง — ตรวจ grp.settings ก่อน', grp.legacy_plant();
  end if;
end $$;

-- ── 1. ไต่ผัง ──
-- โรงงานที่โหนดนี้อยู่ข้างใน (ตัวเองเป็น plant = ตัวเอง) · เหนือโรงงาน/ไม่รู้ = null
create or replace function grp.plant_of(p_node uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  with recursive up as (
    select n.id, n.kind, n.parent_id, 0 as d from public.org_nodes n where n.id = p_node
    union all
    select p.id, p.kind, p.parent_id, up.d + 1 from public.org_nodes p join up on p.id = up.parent_id
    where up.kind <> 'plant' and up.d < 30
  )
  select id from up where kind = 'plant' limit 1
$$;

-- โรงงานที่โหนดนี้ครอบ: อยู่ในโรงงาน = [โรงงานนั้น] · เหนือโรงงาน = ทุก plant ใต้กิ่งที่ยังใช้งาน
create or replace function grp.plants_under(p_node uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case
    when grp.plant_of(p_node) is not null then array[grp.plant_of(p_node)]
    else coalesce((
      with recursive down as (
        select n.id, n.kind, 0 as d from public.org_nodes n where n.id = p_node
        union all
        select c.id, c.kind, down.d + 1 from public.org_nodes c join down on c.parent_id = down.id
        where down.kind <> 'plant' and down.d < 30 and c.is_active
      )
      select array_agg(id) from down where kind = 'plant'
    ), '{}'::uuid[])
  end
$$;

-- ── 2. บัญชีเดิมที่ยังไม่ผูกโหนด = คน P4 (ครั้งแรกครั้งเดียว · บัญชีที่สร้างทีหลังไม่ได้ฟรี) ──
create table if not exists grp.profile_home (
  profile_id    uuid primary key,
  plant_node_id uuid not null,
  note          text,
  created_at    timestamptz not null default now()
);
revoke all on grp.profile_home from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from grp.settings where key = 'profile_home_backfilled') then
    insert into grp.profile_home (profile_id, plant_node_id, note)
    select p.id, grp.legacy_plant(), 'บัญชีเดิมก่อนเปิดระบบกรุ๊ป — ยังไม่ผูกโหนดในผัง'
    from public.profiles p where p.org_node_id is null
    on conflict do nothing;
    insert into grp.settings (key, value, note)
    values ('profile_home_backfilled', now()::text, 'ห้ามลบ — ลบแล้วรันซ้ำ = บัญชีใหม่ที่ไม่ผูกโหนดจะกลายเป็นคน P4');
  end if;
end $$;

-- ── 3. คิดบัตรผ่านของคนหนึ่ง ──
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

  return jsonb_build_object(
    'v', 1,
    'home', v_home,
    'see',   to_jsonb(array(select distinct x from unnest(v_see) x where x is not null order by 1)),
    'write', to_jsonb(array(select distinct x from unnest(v_write) x where x is not null order by 1))
  );
end $$;
revoke all on function grp.compute(uuid) from public, anon, authenticated;
grant execute on function grp.compute(uuid) to service_role;

-- ── 4. hook ของ GoTrue (custom access token) ──
-- esm-auth: GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_ENABLED=true
--           GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_URI=pg-functions://postgres/grp/access_token_hook
-- 🔴 พังแล้วห้ามทำให้ login ล่มทั้งระบบ ⇒ ใส่ {err} ในบัตรแทน (see/write ว่าง = ไม่เห็นอะไร · จอเขียนบอกได้)
create or replace function grp.access_token_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
begin
  begin
    v := grp.compute((event ->> 'user_id')::uuid);
  exception when others then
    v := jsonb_build_object('v', 1, 'home', null, 'see', '[]'::jsonb, 'write', '[]'::jsonb, 'err', sqlerrm);
  end;
  return jsonb_set(event, '{claims,grp}', v, true);
end $$;
revoke all on function grp.access_token_hook(jsonb) from public, anon, authenticated, service_role;
grant usage on schema grp to supabase_auth_admin;
grant execute on function grp.access_token_hook(jsonb) to supabase_auth_admin;

-- ── 5. ผัง + การมอบหมาย: อ่านร่วมกันทั้งกลุ่ม · แก้ได้เฉพาะกิ่งในโรงงานที่ตัวเองแก้ได้ ──
-- กันยกระดับตัวเอง: แอดมินโรงงานสร้างโหนด/มอบหมายที่ระดับบริษัท/SPG ไม่ได้ (plant_of = null ⇒ ไม่ผ่าน)
create or replace function grp.node_writable(p_node uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(grp.plant_of(p_node) = any (grp.write()), false)
$$;
grant execute on function grp.node_writable(uuid), grp.plant_of(uuid), grp.plants_under(uuid)
  to authenticated, service_role;

drop policy if exists grp_node_ins on public.org_nodes;
drop policy if exists grp_node_upd on public.org_nodes;
drop policy if exists grp_node_del on public.org_nodes;
create policy grp_node_ins on public.org_nodes as restrictive for insert to public
  with check (grp.node_writable(parent_id));
create policy grp_node_upd on public.org_nodes as restrictive for update to public
  using (grp.node_writable(id)) with check (grp.node_writable(coalesce(parent_id, id)));
create policy grp_node_del on public.org_nodes as restrictive for delete to public
  using (grp.node_writable(id));

drop policy if exists grp_asg_ins on public.org_assignments;
drop policy if exists grp_asg_upd on public.org_assignments;
drop policy if exists grp_asg_del on public.org_assignments;
create policy grp_asg_ins on public.org_assignments as restrictive for insert to public
  with check (grp.node_writable(org_node_id));
create policy grp_asg_upd on public.org_assignments as restrictive for update to public
  using (grp.node_writable(org_node_id)) with check (grp.node_writable(org_node_id));
create policy grp_asg_del on public.org_assignments as restrictive for delete to public
  using (grp.node_writable(org_node_id));

-- ── 6. profiles / employees: โรงงานของแถว = โรงงานของโหนดที่ผูก (trigger เติม) ──
-- คอลัมน์ + ด่านมาตรฐานลงในไฟล์ 20261208c · ที่นี่เพิ่มแค่ trigger ให้ย้ายโหนด = ย้ายโรงงานตาม
-- (ย้ายคนไปโรงงานที่ตัวเองแก้ไม่ได้ ⇒ WITH CHECK ของ 20261208c ตีกลับ = เช็คทั้งต้นทางและปลายทาง)
create or replace function grp.stamp_plant_from_node() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.org_node_id is not null then
    new.plant_node_id := coalesce(grp.plant_of(new.org_node_id), new.plant_node_id);
  end if;
  return new;
end $$;

select 'grp claims พร้อม' as "ผล",
  (select count(*) from grp.profile_home) as "บัญชีเดิมเป็นคน P4",
  (select count(*) from public.profiles where org_node_id is not null) as "ผูกโหนดแล้ว";
