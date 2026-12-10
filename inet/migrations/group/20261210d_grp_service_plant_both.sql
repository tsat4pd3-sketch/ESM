-- ══ ระบบกรุ๊ป ขั้น B++ — แถวที่ edge function (service key) เขียน ลงโรงงานของงานรอบนั้น · ฐาน INET ทั้ง 2 ฐาน · 2026-12-10 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261210a · รันซ้ำได้ · ย้อน = 20261210_grp_service_plant.rollback_both.sql
-- 📄 docs/modules/group-platform.md §ขั้น B++
--
-- เดิม: ค่า default ของ plant_node_id = `grp.default_plant()` → ไม่มีบัตร (service_role) = โรงงานเดิมเสมอ
--   ⇒ งานสแกนรอบของโรงงาน 2 (grpScan ใน edge) เขียนแถวกันซ้ำ/แจ้งเตือนลงโรงงานเดิม = นับผิดโรงงาน
-- ใหม่: บัตร service_role + header `x-esm-plant` (uuid ที่มีในผัง/ทะเบียนโรงงาน) = ใช้โรงงานนั้น
--   · ไม่มี header / header เพี้ยน = โรงงานเดิมเหมือนเดิมเป๊ะ · คน login ส่ง header เองไม่มีผล (บัตรไม่ใช่ service_role)
--   · บัตรผู้ใช้ = home ของบัตรเหมือนเดิม
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.fn_backup') is null then raise exception 'ต้องรัน 20261210a ก่อน'; end if;
end $$;

-- โรงงานจาก header ของคำขอ service_role (null = ไม่ใช่ service_role / ไม่มี header / ไม่ใช่ uuid)
create or replace function grp.service_header_plant() returns uuid
language sql stable set search_path = '' as $$
  select case
    when coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role' then
      (select h::uuid from (select nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-esm-plant' as h) x
        where h ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  end
$$;
-- อ่านแค่ค่าของคำขอตัวเอง (ไม่แตะตาราง) ⇒ ทุก role เรียกได้ · ต้องรวม grp_definer (ฟังก์ชัน DEFINER ที่ INSERT แล้วใช้ค่า default)
grant execute on function grp.service_header_plant() to public;

-- เก็บตัวเดิม (ของ 08a) ก่อนแก้ · kind 'service_plant' = ของไฟล์นี้ (rollback 10a ไม่แตะ) · รันซ้ำ = ไม่ทับของเดิมที่เก็บไว้
insert into grp.fn_backup (fn, def, kind, note)
select 'grp.default_plant()', pg_get_functiondef('grp.default_plant()'::regprocedure), 'service_plant', '10d: อ่าน header x-esm-plant ของ service_role'
on conflict (fn, kind) do nothing;

create or replace function grp.default_plant() returns uuid
language sql stable set search_path = '' as $$
  select case when grp.claims() is not null then grp.home()
              else coalesce(grp.service_header_plant(), grp.legacy_plant()) end
$$;

select 'grp.default_plant' as fn,
       (select count(*) from grp.fn_backup where fn = 'grp.default_plant()' and kind = 'service_plant') as "เก็บของเดิมแล้ว (ต้อง 1)";
