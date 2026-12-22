-- ══ ย้อน "ปิด anon ของฝั่ง DR ในฐานรวม" — คืนสิทธิ์จากตารางสำรอง · ฐานรวม INET (thai_summit_esm) เท่านั้น · 2026-12-23 ══
-- ใช้เมื่อ: ต้องกลับไปให้เว็บที่ส่ง anon key (build ที่ไม่ใช่ group) ใช้ตารางฝั่ง DR ได้ · ของ Main ไม่ได้ถูกแตะตั้งแต่ต้น
-- 🔴 ห้ามรันกับ Supabase · รันซ้ำได้ (ตารางสำรองคงไว้)
do $$
declare r record;
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐานรวม INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('archive.grp_merged_dr_anon_backup') is null then
    raise exception 'ไม่มีตารางสำรอง archive.grp_merged_dr_anon_backup — ยังไม่เคยรันไฟล์ปิด anon (20261223a)';
  end if;
  for r in select * from archive.grp_merged_dr_anon_backup loop
    begin
      if r.obj_kind = 'table' then
        execute format('grant %s on table %s to anon', r.privilege, r.obj_name);
      elsif r.obj_kind = 'sequence' then
        execute format('grant usage on sequence %s to anon', r.obj_name);
      elsif r.obj_kind = 'function' then
        execute format('grant execute on function %s to %s', r.obj_name, case r.privilege when 'EXECUTE_PUBLIC' then 'public' else 'anon' end);
      end if;
    exception when undefined_table or undefined_function or undefined_object or invalid_schema_name then
      raise notice 'ข้าม (ไม่มีแล้ว): % %', r.obj_kind, r.obj_name;
    end;
  end loop;
end $$;
select count(*) as "รายการที่คืนสิทธิ์ (ตามตารางสำรอง)" from archive.grp_merged_dr_anon_backup;
