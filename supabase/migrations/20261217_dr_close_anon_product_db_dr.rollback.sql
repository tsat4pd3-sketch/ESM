-- ══ ย้อน "ปิด anon บน DR" — คืนสิทธิ์ anon จากตารางสำรอง · DR (Product DB · eyhclzkifitbhbljgoav) ══
-- ใช้เมื่อ: หลังปิด anon แล้วมีจอหรือระบบที่ยังส่ง anon key ใช้งานไม่ได้ · ไม่ต้องยืนยันด้วย setting (ย้อนกลับต้องทำได้เร็ว)
do $$
declare r record;
begin
  if to_regclass('public.dr_products') is null or to_regclass('public.profiles') is not null then
    raise exception 'ฐานนี้ไม่ใช่ DR (Product DB)';
  end if;
  if to_regclass('archive.dr_anon_grants_backup') is null then
    raise exception 'ไม่มีตารางสำรอง archive.dr_anon_grants_backup — ยังไม่เคยรันไฟล์ปิด anon';
  end if;
  for r in select * from archive.dr_anon_grants_backup loop
    begin
      if r.obj_kind = 'table' then
        execute format('grant %s on %s to anon', r.privilege, r.obj_name);
      elsif r.obj_kind = 'sequence' then
        execute format('grant usage on sequence %s to anon', r.obj_name);
      elsif r.obj_kind = 'function' then
        execute format('grant execute on function %s to anon', r.obj_name);
      elsif r.obj_kind = 'function_public' then
        -- คืน PUBLIC เฉพาะตัวที่เคยมีจริงตอนสำรอง (รีวิว Codex 2026-12-19) — ตัวที่ตั้งใจปิดไว้ไม่อยู่ในนี้
        execute format('grant execute on function %s to public', r.obj_name);
      elsif r.obj_kind = 'default_fn_schema' then
        -- ถอนค่าระดับ schema ที่ไฟล์ปิด anon เพิ่มเอง (เรื่องที่ 4) · ต้องรันด้วย role เดียวกับตอนปิด (ปกติ postgres)
        execute format('alter default privileges in schema %I revoke execute on functions from public', r.obj_name);
      elsif r.obj_kind = 'default_fn_global' then
        -- คืน PUBLIC ระดับทั้งฐานให้ฟังก์ชันที่สร้างใหม่ (เรื่องที่ 4)
        execute 'alter default privileges grant execute on functions to public';
      end if;
    exception when undefined_table or undefined_function or invalid_schema_name then
      raise notice 'ข้าม (ไม่มีแล้ว): % %', r.obj_kind, r.obj_name;
    end;
  end loop;
end $$;
alter default privileges in schema public grant all on tables to anon;
alter default privileges in schema public grant all on sequences to anon;
alter default privileges in schema public grant execute on functions to anon;
alter default privileges in schema public grant execute on functions to public;
-- ชื่อคอลัมน์ต้องไม่เกิน 63 ไบต์ (ไทย 1 ตัว = 3 ไบต์) · สองช่องแรกต้องเท่ากัน
select
  (select count(*) from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public') as "anon ตาราง คืนแล้ว",
  (select count(*) from archive.dr_anon_grants_backup where obj_kind = 'table') as "ตาราง ในสำรอง";
