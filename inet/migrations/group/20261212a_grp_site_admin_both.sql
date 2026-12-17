-- ══ ระบบกรุ๊ป ขั้น E1 — ผู้ดูแล: ตัวอ่านบัตร (super user · admin ไซต์) · รันทั้ง 2 ฐาน INET · 2026-12-12 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261208a · รันซ้ำได้ไม่พัง
-- 📄 docs/GROUP-ADMIN-DESIGN.md §1 · docs/modules/group-platform.md §ขั้น E
--
-- บัตร `grp` (ฝั่ง Main คิดให้ใน 20261212b) เพิ่ม 3 ช่อง:
--   su      bool    = อยู่ในทะเบียน super user
--   adm     [uuid]  = ไซต์ (โหนด company/plant) ที่เป็น admin อยู่ · ตรงตัว ไม่ไล่ลงลูก (บริษัทกับโรงงานศักดิ์เท่ากัน · user 11/12)
--   central bool    = แก้ทะเบียนกลางได้ = super user · ⏳ ทะเบียน super user ยังว่าง = กติกานำร่องเดิม (แก้ P4 ได้)
-- บัตรเก่าที่ไม่มีช่อง `central` (ออกก่อนไฟล์นี้) = กติกาเดิมเป๊ะ ⇒ ลงไฟล์นี้แล้วไม่มีใครเสียสิทธิ์กลางคัน
-- ย้อน = 20261212_grp_site_admin.rollback_both.sql
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.claims()') is null then
    raise exception 'ยังไม่ได้รัน 20261208a_grp_core_both.sql';
  end if;
end $$;

create or replace function grp.is_super() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((grp.claims() ->> 'su')::boolean, false)
$$;

create or replace function grp.admin_sites() returns uuid[]
language sql stable set search_path = '' as $$
  select coalesce(array(select jsonb_array_elements_text(grp.claims() -> 'adm')::uuid), '{}'::uuid[])
$$;

-- ไซต์นี้ตั้งค่าได้ไหม (ใช้ในขั้น E2–E5) · super user = ทุกไซต์
create or replace function grp.can_admin(p_site uuid) returns boolean
language sql stable set search_path = '' as $$
  select grp.is_super() or coalesce(p_site = any (grp.admin_sites()), false)
$$;

-- ทะเบียนกลาง (ด่าน grp_central_* ใน 20261208c เรียกตัวนี้ · ชื่อเดิม ⇒ policy ไม่ต้องสร้างใหม่)
create or replace function grp.is_central() returns boolean
language sql stable set search_path = '' as $$
  select case
    when grp.claims() ? 'central' then coalesce((grp.claims() ->> 'central')::boolean, false)
    else grp.legacy_plant() = any (grp.write())          -- บัตรก่อน E1 = กติกา 20261208a เดิม
  end
$$;

grant execute on function grp.is_super(), grp.admin_sites(), grp.can_admin(uuid), grp.is_central()
  to anon, authenticated, service_role;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'grp_definer') then
    execute 'grant execute on function grp.is_super(), grp.admin_sites(), grp.can_admin(uuid) to grp_definer';
  end if;
end $$;

select 'grp ผู้ดูแล (ตัวอ่านบัตร) พร้อม' as "ผล",
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'grp' and p.proname in ('is_super', 'admin_sites', 'can_admin')) as "ฟังก์ชันใหม่ (ต้อง 3)";
