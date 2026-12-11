-- ══ ย้อน 20261210d — คืน grp.default_plant() ตัวเดิม · ฐาน INET ทั้ง 2 ฐาน · รันซ้ำได้ ══
-- 🔴 ห้ามรันกับ Supabase · ถอด env GRP_MODE ออกจาก esm-functions/esm-dr-functions ก่อน
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

do $$
declare v text;
begin
  if to_regclass('grp.fn_backup') is not null then
    select def into v from grp.fn_backup where fn = 'grp.default_plant()' and kind = 'service_plant';
  end if;
  if v is not null then
    execute v;
    delete from grp.fn_backup where fn = 'grp.default_plant()' and kind = 'service_plant';
  elsif to_regprocedure('grp.default_plant()') is not null then
    -- ไม่มีของเก็บ (เช่น 10a ถูกย้อนไปก่อน) = เขียนตัวของ 08a กลับตรงๆ
    create or replace function grp.default_plant() returns uuid
    language sql stable set search_path = '' as $f$
      select case when grp.claims() is not null then grp.home() else grp.legacy_plant() end
    $f$;
  end if;
end $$;

drop function if exists grp.service_header_plant();

select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'grp' and p.proname = 'service_header_plant') as "ตัวอ่าน header ที่เหลือ (ต้อง 0)";
