-- ย้อน 20261225a_grp_org_upper_manage_main.sql — คืนฟังก์ชัน + policy ของ 20261211a / 20261208b เป๊ะ · ไม่แตะข้อมูล (โหนดที่เพิ่ม/แก้ไปแล้วอยู่ต่อ)
-- 🔴 ห้ามรันกับ Supabase · ต้องย้อนไฟล์นี้ก่อน 20261212 / 20261211
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

begin;
create or replace function grp.visible_nodes() returns uuid[]
language sql stable security definer set search_path = '' as $$
  with recursive down as (
    select n.id, 0 as d from public.org_nodes n where n.id = any (grp.see())
    union all
    select c.id, down.d + 1 from public.org_nodes c join down on c.parent_id = down.id
    where down.d < 30
  ), up as (
    select n.id, n.parent_id, 0 as d from public.org_nodes n where n.id = any (grp.see())
    union all
    select p.id, p.parent_id, up.d + 1 from public.org_nodes p join up on p.id = up.parent_id
    where up.d < 30
  )
  select coalesce(array(select id from down union select id from up), '{}'::uuid[])
$$;

drop policy if exists grp_node_sel on public.org_nodes;
create policy grp_node_sel on public.org_nodes as restrictive for select to public
  using (grp.is_system() or id in (select unnest(grp.visible_nodes())));

drop policy if exists grp_node_ins on public.org_nodes;
drop policy if exists grp_node_upd on public.org_nodes;
drop policy if exists grp_node_del on public.org_nodes;
create policy grp_node_ins on public.org_nodes as restrictive for insert to public
  with check (grp.node_writable(parent_id));
create policy grp_node_upd on public.org_nodes as restrictive for update to public
  using (grp.node_writable(id)) with check (grp.node_writable(coalesce(parent_id, id)));
create policy grp_node_del on public.org_nodes as restrictive for delete to public
  using (grp.node_writable(id));


drop function if exists grp.visible_down();
drop function if exists grp.tree_plants();
drop function if exists grp.upper_shape_ok(text, uuid);
drop function if exists grp.me_is_super();
commit;

select 'ย้อน grp จัดการผังชั้นบน แล้ว' as "ผล",
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'grp' and p.proname in ('me_is_super', 'upper_shape_ok', 'tree_plants', 'visible_down')) as "ฟังก์ชันเหลือ (ต้อง 0)";
