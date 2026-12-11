-- ══ ระบบกรุ๊ป ขั้น C — ผังองค์กร "เห็นเฉพาะกิ่งโรงงานของตัวเอง" · ฐาน Main INET (thai_summit_esm) · 2026-12-11 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261208b (ต้องมี grp.plant_of/plants_under) · รันซ้ำได้ไม่พัง
-- 📄 docs/modules/group-platform.md §ขั้น C
--
-- ปัญหา: คีย์ขอบเขตทั้งระบบเป็น "ชื่อ/รหัสหน่วย" (`profiles.section`='QA' · `sections[]` · `employees.section` ·
--   `production_lines.section`) และจอหาโหนดในผังจากชื่อนั้น (sectionScope/writeScope/ccScope/orgScope ~100+ จุด)
--   ตารางธุรกรรมแยกโรงงานด้วย RLS แล้ว (ขั้น B) แต่ `org_nodes` เป็นทะเบียนที่อ่านร่วมทั้งกลุ่ม
--   ⇒ เปิดโรงงานที่ 2 = ทุกคนโหลดผังทั้งเครือ · 'QA' ของ P4 กับ P5 ชนกันในทุกจอที่หาหน่วยจากชื่อ (เงียบ)
-- ทาง (แทนการไล่แก้คีย์ในโค้ด 100+ จุด): ฐานส่งผังคืน "เฉพาะกิ่งของโรงงานที่บัตรเห็น + สายหัวเหนือโรงงานนั้น"
--   ⇒ ภายในโรงงานเดียว ชื่อหน่วยไม่ชนกัน (เหมือนระบบเดิม) · โค้ดจอไม่ต้องแก้ · ตัวตัดสินอยู่ฝั่ง DB
--   · คนที่เห็นหลายโรงงาน (ผูกเหนือโรงงาน = ดูอย่างเดียว) ได้กิ่งของทุกโรงงานใต้ตัวเอง ⇒ `sections:['QA']`
--     = QA ทุกโรงงานใต้กิ่ง (ตรงกับ ORG-SCALE-GLOBAL-DESIGN §7.2 "ผจก.คุณภาพบริษัทเห็น QA ทุก plant")
--   · ไม่มีบัตร (token ก่อนเปิด hook) = ไม่เห็นผัง (เหมือนตารางธุรกรรมของขั้น B) · service_role/งานระบบ = เห็นทั้งผัง
-- วัดกับผังจริง (Supabase MAIN อ่านอย่างเดียว 11/12): 116 โหนด = อยู่ใต้ TSAT-P4 หรือเป็นสายหัวของ P4 ทั้งหมด
--   (หลุดกิ่ง 0) ⇒ คน P4 เห็นผังเท่าเดิมทุกโหนด
-- ย้อน = 20261211_grp_org_tree_scope.rollback_main.sql
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.plants_under(uuid)') is null then
    raise exception 'ยังไม่ได้รัน 20261208b_grp_claims_main.sql';
  end if;
  -- ฟังก์ชันข้างล่างเป็น DEFINER ที่อ่าน org_nodes เอง ⇒ เจ้าของต้องข้าม RLS ได้ ไม่งั้น policy เรียกตัวเองวนไม่จบ
  if not exists (
    select 1 from pg_roles r
    where r.rolname = current_user
      and (r.rolsuper or r.rolbypassrls
           or r.oid = (select c.relowner from pg_class c where c.oid = 'public.org_nodes'::regclass))
  ) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls / เจ้าของ org_nodes — ใช้ Secret esm-db-admin', current_user;
  end if;
  if exists (select 1 from pg_class where oid = 'public.org_nodes'::regclass and relforcerowsecurity) then
    raise exception 'org_nodes เปิด FORCE ROW LEVEL SECURITY อยู่ — ตัวช่วย DEFINER จะติด policy ตัวเอง · ตรวจก่อนรัน';
  end if;
end $$;

-- ── 1. โหนดที่บัตรนี้เห็น: ทุกโหนดใต้โรงงานใน see() + สายหัวของโรงงานเหล่านั้น ──
-- เรียกครั้งเดียวต่อคำสั่ง (ใน policy ใช้ `in (select unnest(…))` ⇒ hashed subplan ไม่เรียกซ้ำทุกแถว) · ผังทั้งเครือ ~2k แถว ไต่ได้สบาย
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
revoke all on function grp.visible_nodes() from public;
grant execute on function grp.visible_nodes() to anon, authenticated, service_role;

-- ── 2. ด่านอ่านผัง (AS RESTRICTIVE ซ้อนบน policy เดิม · ไม่แก้ policy เดิมสักตัว) ──
drop policy if exists grp_node_sel on public.org_nodes;
create policy grp_node_sel on public.org_nodes as restrictive for select to public
  using (grp.is_system() or id in (select unnest(grp.visible_nodes())));

-- มอบหมาย: เห็นของโหนดในกิ่งที่เห็น + ของตัวเองเสมอ (assignmentOverlay อ่านแถวของตัวเองตอน login)
drop policy if exists grp_asg_sel on public.org_assignments;
create policy grp_asg_sel on public.org_assignments as restrictive for select to public
  using (grp.is_system() or profile_id = auth.uid() or org_node_id in (select unnest(grp.visible_nodes())));

select 'grp ผังตามกิ่ง พร้อม' as "ผล",
  (select count(*) from pg_policies where schemaname = 'public' and policyname in ('grp_node_sel', 'grp_asg_sel')) as "ด่านอ่าน (ต้อง 2)",
  (select count(*) from public.org_nodes) as "โหนดทั้งผัง",
  (with recursive anc as (
     select n.parent_id as id, 0 as d from public.org_nodes n where n.kind = 'plant' and n.parent_id is not null
     union
     select g.parent_id, anc.d + 1 from public.org_nodes g join anc on g.id = anc.id
     where g.parent_id is not null and anc.d < 30)
   select count(*) from public.org_nodes n
   where grp.plant_of(n.id) is null and n.id not in (select id from anc)) as "โหนดหลุดกิ่ง (ไม่มีใครเห็น · ควร 0)";
