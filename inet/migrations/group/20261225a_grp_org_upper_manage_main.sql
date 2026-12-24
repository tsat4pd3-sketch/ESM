-- ══ ระบบกรุ๊ป — super user เห็นและจัดการผังชั้นบนได้จากหน้าจอ (กลุ่ม → SPG → บริษัท → โรงงาน) + เพิ่มหน่วยใต้โรงงานแล้วอ่านแถวกลับได้
--    ฐาน Main INET (thai_summit_esm) · 2026-12-25 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261211a (ผังตามกิ่ง) + 20261212b (ทะเบียน super user) · รันซ้ำได้ · ไม่แตะข้อมูลสักแถว
-- 📄 docs/modules/group-platform.md §ขั้น E9
--
-- ที่มา (user 22/12): "ควรเห็นภาพกว้าง … สามารถบริหารจัดการได้ตั้งแต่ไทยซัมมิทกรุ๊ปแตกออกมา" + "ผังองค์กรใหญ่เอาบน inet ให้จบก่อน"
-- เจออะไร (วัดกับชุดไฟล์กรุ๊ปเดิม บน Postgres จำลอง 22/12):
--   1) grp.visible_nodes() = เฉพาะโรงงานใน see() + สายหัวเหนือโรงงาน ⇒ บริษัทที่ยังไม่มีโรงงาน 15 แห่ง + SPG ที่ไม่มีโรงงาน (1000/6000/7000/8000)
--      ไม่มีใครเห็น แม้แต่ super user (จอจะขึ้น "ยังไม่ลงผัง" ทั้งที่ลงแล้ว → กดเพิ่มซ้ำ)
--   2) grp_node_ins/upd/del ใช้ plant_of(โหนด) ⇒ ชั้นเหนือโรงงานแก้จากจอไม่ได้ทุกคน รวม super user
--   3) ฟังก์ชันใน policy เป็น STABLE = ไม่เห็นแถวที่คำสั่งเดียวกันเพิ่งเพิ่ม ⇒ insert(...).select('id') ของหน้า /org-setup ถูกตีกลับทุกครั้ง
-- กติกา:
--   · ชั้นบน (company_group/spg/company/plant) เพิ่ม/แก้/ลบ = super user เท่านั้น (เช็คทะเบียนสด ไม่ใช่จากบัตร) · แม่ต้องถูกชั้นตาม orgUpper.js
--   · admin โรงงาน / ผู้บริหารดูภาพรวม / คนทั่วไป = เห็นและแก้ได้เท่าเดิมทุกโหนด
--   · super user เห็นผังทุกโหนดใต้ทุกโรงงาน (รวมที่ปิดใช้งาน — ต้องเปิดกลับได้) + ชั้นบนทุกโหนด
--   · ข้อมูลงานของโรงงานใหม่ยังตามบัตรเดิม ⇒ เห็นหลังบัตรรอบใหม่ (login ใหม่/ต่ออายุ token)
-- ย้อน = 20261225_grp_org_upper_manage.rollback_main.sql (คืนฟังก์ชัน + policy ของ 20261211a / 20261208b เป๊ะ)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.visible_nodes()') is null or to_regprocedure('grp.live_is_super(uuid)') is null then
    raise exception 'ยังไม่ได้รัน 20261211a / 20261212b (ผังตามกิ่ง + ทะเบียน super user)';
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

begin;

-- ── 1. ตัวช่วย ──
create or replace function grp.me_is_super() returns boolean
language sql stable security definer set search_path = '' as $$
  select grp.live_is_super(auth.uid())
$$;

-- ชั้นบนที่แม่ถูกชั้น (ตรงกับ UPPER_PARENT_KINDS ใน src/utils/orgUpper.js · มีเทสเทียบ)
create or replace function grp.upper_shape_ok(p_kind text, p_parent uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'company_group' then p_parent is null
    when 'spg'     then exists (select 1 from public.org_nodes n where n.id = p_parent and n.kind = 'company_group')
    when 'company' then exists (select 1 from public.org_nodes n where n.id = p_parent and n.kind = 'spg')
    when 'plant'   then exists (select 1 from public.org_nodes n where n.id = p_parent and n.kind in ('company', 'spg'))
    else false end
$$;

-- โรงงานฐานของผังที่คนนี้เห็น: บัตร see() · super user = ทุกโรงงานในผัง (รวมที่ปิด/เพิ่งเพิ่ม)
create or replace function grp.tree_plants() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when grp.live_is_super(auth.uid())
    then coalesce(array(select id from public.org_nodes where kind = 'plant'), '{}'::uuid[]) || grp.see()
    else grp.see() end
$$;

-- โรงงานฐาน + ทุกอย่างข้างใต้ (ไม่รวมสายหัว — ใช้ตัดสินแถวที่เพิ่งเพิ่มจากแม่ของมัน)
create or replace function grp.visible_down() returns uuid[]
language sql stable security definer set search_path = '' as $$
  with recursive down as (
    select n.id, 0 as d from public.org_nodes n where n.id = any (grp.tree_plants())
    union all
    select c.id, down.d + 1 from public.org_nodes c join down on c.parent_id = down.id
    where down.d < 30
  )
  select coalesce(array(select distinct id from down), '{}'::uuid[])
$$;

-- ── 2. โหนดที่เห็น: ของ 20261211a เดิม + super user = ชั้นบนทุกโหนด ──
create or replace function grp.visible_nodes() returns uuid[]
language sql stable security definer set search_path = '' as $$
  with recursive up as (
    select n.id, n.parent_id, 0 as d from public.org_nodes n where n.id = any (grp.tree_plants())
    union all
    select p.id, p.parent_id, up.d + 1 from public.org_nodes p join up on p.id = up.parent_id
    where up.d < 30
  )
  select coalesce(array(
    select unnest(grp.visible_down())
    union select id from up
    union select n.id from public.org_nodes n
           where n.kind in ('company_group', 'spg', 'company', 'plant') and grp.live_is_super(auth.uid())
  ), '{}'::uuid[])
$$;

revoke all on function grp.me_is_super(), grp.upper_shape_ok(text, uuid), grp.tree_plants(), grp.visible_down(), grp.visible_nodes() from public;
grant execute on function grp.me_is_super(), grp.upper_shape_ok(text, uuid), grp.tree_plants(), grp.visible_down(), grp.visible_nodes()
  to anon, authenticated, service_role;

-- ── 3. ด่านผัง (ชื่อ policy เดิม · RESTRICTIVE ซ้อน org:manage เดิมเหมือนเดิม) ──
drop policy if exists grp_node_sel on public.org_nodes;
create policy grp_node_sel on public.org_nodes as restrictive for select to public
  using (grp.is_system()
    or id in (select unnest(grp.visible_nodes()))
    or parent_id in (select unnest(grp.visible_down()))                                          -- แถวที่เพิ่งเพิ่มในคำสั่งนี้
    or (kind in ('company_group', 'spg', 'company', 'plant') and (select grp.me_is_super())));

drop policy if exists grp_node_ins on public.org_nodes;
create policy grp_node_ins on public.org_nodes as restrictive for insert to public
  with check (case when kind in ('company_group', 'spg', 'company', 'plant')
    then (select grp.me_is_super()) and grp.upper_shape_ok(kind, parent_id)
    else grp.node_writable(parent_id)
      or ((select grp.me_is_super()) and parent_id in (select unnest(grp.visible_down()))) end);

drop policy if exists grp_node_upd on public.org_nodes;
create policy grp_node_upd on public.org_nodes as restrictive for update to public
  using (case when kind in ('company_group', 'spg', 'company', 'plant') then (select grp.me_is_super())
    else grp.node_writable(id) or ((select grp.me_is_super()) and id in (select unnest(grp.visible_down()))) end)
  with check (case when kind in ('company_group', 'spg', 'company', 'plant')
    then (select grp.me_is_super()) and grp.upper_shape_ok(kind, parent_id)
    else grp.node_writable(coalesce(parent_id, id))
      or ((select grp.me_is_super()) and parent_id in (select unnest(grp.visible_down()))) end);

drop policy if exists grp_node_del on public.org_nodes;
create policy grp_node_del on public.org_nodes as restrictive for delete to public
  using (case when kind in ('company_group', 'spg', 'company', 'plant') then (select grp.me_is_super())
    else grp.node_writable(id) or ((select grp.me_is_super()) and id in (select unnest(grp.visible_down()))) end);

commit;

select 'grp จัดการผังชั้นบน พร้อม' as "ผล",
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'org_nodes' and policyname like 'grp\_node\_%') as "ด่านผัง (ต้อง 4)",
  (select count(*) from public.org_nodes where kind in ('company_group', 'spg', 'company', 'plant') and is_active) as "ชั้นบนที่เปิดใช้",
  (select count(*) from grp.super_users) as "super user";
