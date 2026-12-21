-- ══ ย้อนขั้น E6 (super ทุกโรงงาน + ภาพรวมผู้บริหาร + ด่านสร้างบัญชี) · ฐาน Main INET (thai_summit_esm) · 2026-12-20 ══
-- คืน: grp.compute ของ 20261208b เป๊ะ · ถอด RPC/ตัวห่อ/ด่านสร้างบัญชี
-- คงไว้: ทะเบียน grp.overview_nodes (ไม่มีใครอ่านหลังย้อน · รัน 20261220a ซ้ำแล้วใช้ต่อได้)
-- บัตรที่ออกไปแล้วยังมี see ของภาพรวมจนหมดอายุ (~1 ชม.) · edge function create-user ที่ส่ง org_node_id จะได้ error จนกว่าจะย้อนโค้ดด้วย
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

-- compute ของ 08b เป๊ะ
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

drop function if exists public.grp_overview_list();
drop function if exists public.grp_overview_set(uuid, uuid, boolean, text);
drop function if exists public.grp_user_target(uuid, uuid);
drop function if exists public.grp_live_is_super(uuid);
drop function if exists grp.svc_is_super(uuid);
drop function if exists grp.rpc_overview_list();
drop function if exists grp.rpc_overview_set(uuid, uuid, boolean, text);
drop function if exists grp.user_target(uuid, uuid);

select 'ย้อนขั้น E6 แล้ว (compute = 08b)' as "ผล";
