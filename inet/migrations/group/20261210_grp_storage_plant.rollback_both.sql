-- ══ ย้อน 20261210e — ถอดด่านโรงงานของไฟล์ storage · ฐาน INET ทั้ง 2 ฐาน · รันซ้ำได้ ══
-- 🔴 ห้ามรันกับ Supabase · ไฟล์จริงไม่ถูกแตะ (ทิ้งแค่ทะเบียนโรงงานของไฟล์)
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

do $do$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists grp_plant_read on storage.objects';
    execute 'drop policy if exists grp_plant_update on storage.objects';
    execute 'drop policy if exists grp_plant_delete on storage.objects';
    execute 'drop trigger if exists grp_stamp_object_plant on storage.objects';
    execute 'drop trigger if exists grp_unstamp_object_plant on storage.objects';
  end if;
end $do$;
drop function if exists grp.stamp_object_plant();
drop function if exists grp.object_plant(uuid);
drop table if exists grp.storage_object_plant;

select (select count(*) from pg_policies where schemaname = 'storage' and policyname like 'grp_plant_%') as "ด่านไฟล์ที่เหลือ (ต้อง 0)";
