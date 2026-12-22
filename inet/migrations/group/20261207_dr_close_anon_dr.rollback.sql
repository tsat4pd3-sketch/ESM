-- ⛔ 22/12/2026 เลิกใช้ — ฐาน DR รวมเข้า thai_summit_esm แล้ว · ใช้ 20261223a_dr_close_anon_merged.sql (+ .rollback) แทน · ห้ามรัน
-- ══ ย้อน "ปิด DR anon" — คืนสิทธิ์ anon จากตารางสำรอง · ฐาน DR ของ INET (thai_summit_2) เท่านั้น ══
-- ใช้เมื่อ: ต้องกลับไปให้เว็บที่ยังส่ง anon key ใช้ฐานนี้ได้ (เช่น build ที่ไม่ใช่ group)
do $$
declare r record;
begin
  if current_database() <> 'thai_summit_2' then
    raise exception 'ไฟล์นี้สำหรับฐาน DR ของ INET (thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('archive.grp_dr_anon_grants_backup') is null then
    raise exception 'ไม่มีตารางสำรอง archive.grp_dr_anon_grants_backup — ยังไม่เคยรันไฟล์ปิด anon';
  end if;
  for r in select * from archive.grp_dr_anon_grants_backup loop
    begin
      if r.obj_kind = 'table' then
        execute format('grant %s on %s to anon', r.privilege, r.obj_name);
      elsif r.obj_kind = 'sequence' then
        execute format('grant usage on sequence %s to anon', r.obj_name);
      elsif r.obj_kind = 'function' then
        execute format('grant execute on function %s to anon', r.obj_name);
      end if;
    exception when undefined_table or undefined_function then
      raise notice 'ข้าม (ไม่มีแล้ว): % %', r.obj_kind, r.obj_name;
    end;
  end loop;
end $$;
grant execute on all functions in schema public to public;
alter default privileges in schema public grant all on tables to anon;
alter default privileges in schema public grant all on sequences to anon;
alter default privileges in schema public grant execute on functions to anon;
alter default privileges in schema public grant execute on functions to public;
select count(*) as "anon ได้สิทธิ์ตารางคืน" from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public';
