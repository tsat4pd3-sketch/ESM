-- ══ ระบบกรุ๊ป ขั้น B-1 — แกนกลาง: ตัวอ่าน "บัตรผ่านโรงงาน" ใน JWT · รันทั้ง 2 ฐาน INET · 2026-12-08 ══
-- 🔴 ห้ามรันกับ Supabase — ไฟล์นี้อยู่ inet/migrations/group/ ด้วยเหตุนี้ · รันซ้ำได้ไม่พัง
-- 📄 docs/modules/group-platform.md §ขั้น B
--
-- บัตรผ่าน = claim `grp` ใน JWT ที่ GoTrue ใส่ตอน login (hook อยู่ไฟล์ 20261208b ฝั่ง Main):
--   { "v":1, "home":"<uuid โรงงานบ้าน | null>", "see":[<uuid โรงงานที่เห็น>], "write":[<uuid โรงงานที่แก้ได้>] }
--   · เห็น/แก้ คิดจาก "โหนดในผังที่คนนั้นถูกผูก" เท่านั้น ไม่ใช่ role (user 07/12)
--   · ผูกเหนือระดับโรงงาน (บริษัท/SPG) = เห็นทุกโรงงานใต้กิ่ง แต่ดูอย่างเดียว (user 08/12)
-- ไม่มี claim `grp` (anon · service_role · cron · token เก่าก่อนเปิด hook) ⇒ see/write ว่าง
--   แต่ค่าเริ่มต้นของแถวใหม่ = โรงงานเดิม (งานเบื้องหลังของ P4 ต้องเดินต่อ)
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

create schema if not exists grp;
comment on schema grp is 'ระบบกรุ๊ป (multi-plant) — เฉพาะฐาน INET · docs/modules/group-platform.md';
-- policy เรียกฟังก์ชันใน schema นี้ด้วย role ของผู้เรียก ⇒ ต้องให้ usage · ไม่อยู่ public = PostgREST ไม่เปิดเป็น RPC
grant usage on schema grp to anon, authenticated, service_role;

create table if not exists grp.settings (
  key   text primary key,
  value text not null,
  note  text
);
revoke all on grp.settings from public, anon, authenticated;
grant select on grp.settings to service_role;

-- โรงงานเดิม = TSAT-P4 (org_nodes kind=plant code 2140) · ข้อมูลทั้งหมดที่ copy มาจาก Supabase เป็นของโรงงานนี้
-- id เดียวกันทั้ง 2 ฐาน (DR ไม่มี org_nodes ให้ถาม) · ไฟล์ 20261208b ตรวจกับผังฝั่ง Main อีกชั้น
insert into grp.settings (key, value, note)
values ('legacy_plant', 'a0000000-0000-4000-8000-000000002140', 'TSAT-P4 — เจ้าของข้อมูลเดิมทั้งหมด')
on conflict (key) do nothing;

create or replace function grp.legacy_plant() returns uuid
language sql stable security definer set search_path = '' as $$
  select value::uuid from grp.settings where key = 'legacy_plant'
$$;

create or replace function grp.claims() returns jsonb
language sql stable set search_path = '' as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'grp'
$$;

create or replace function grp.see() returns uuid[]
language sql stable set search_path = '' as $$
  select coalesce(array(select jsonb_array_elements_text(grp.claims() -> 'see')::uuid), '{}'::uuid[])
$$;

create or replace function grp.write() returns uuid[]
language sql stable set search_path = '' as $$
  select coalesce(array(select jsonb_array_elements_text(grp.claims() -> 'write')::uuid), '{}'::uuid[])
$$;

create or replace function grp.home() returns uuid
language sql stable set search_path = '' as $$
  select nullif(grp.claims() ->> 'home', '')::uuid
$$;

-- ค่าเริ่มต้นของ plant_node_id แถวใหม่: คนที่ login = โรงงานบ้าน · ไม่มีบัตร (service_role/cron) = โรงงานเดิม
-- คนดูอย่างเดียว (home ว่าง) = null ⇒ ด่าน INSERT ตีกลับ (ไม่หลุดเป็นแถวกำพร้าเงียบๆ)
create or replace function grp.default_plant() returns uuid
language sql stable set search_path = '' as $$
  select case when grp.claims() is not null then grp.home() else grp.legacy_plant() end
$$;

-- ทะเบียนกลางของทั้งกลุ่ม (สิทธิ์ · แคตตาล็อก) — ระหว่างนำร่องแก้ได้เฉพาะคนที่แก้โรงงานเดิมได้
create or replace function grp.is_central() returns boolean
language sql stable set search_path = '' as $$
  select grp.legacy_plant() = any (grp.write())
$$;

-- "งานของระบบ" = ฟังก์ชัน DEFINER ที่ grp_definer เป็นเจ้าของ (20261209a) ถูกเรียกโดยไม่มีผู้ใช้
-- (cron · trigger จาก service_role/GoTrue · edge function ด้วย service_role) ⇒ เห็น/แก้ทุกโรงงานเหมือนเดิม
-- 🔴 ผูกกับ current_user = grp_definer เท่านั้น — คน login (authenticated/anon) ได้ false เสมอ ต่อให้บัตรหาย
create or replace function grp.is_system() returns boolean
language sql stable set search_path = '' as $$
  select current_user = 'grp_definer'
     and coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', 'service_role') = 'service_role'
$$;

grant execute on function grp.legacy_plant(), grp.claims(), grp.see(), grp.write(), grp.home(),
  grp.default_plant(), grp.is_central(), grp.is_system() to anon, authenticated, service_role;

select 'grp core พร้อม' as "ผล", grp.legacy_plant() as "โรงงานเดิม";
