-- ══ ย้อน 20261222a — ลบ Cost Center ที่ไฟล์นั้นลงเอง (ตามรายการใน grp.cost_center_seed) · ฐาน Main INET (thai_summit_esm) ══
-- 🔴 ห้ามรันกับ Supabase · รหัสที่มีอยู่ก่อนรัน 20261222a ไม่แตะ
-- ปฏิเสธทั้งก้อนถ้ามีแถวไหนใช้รหัสชุดนี้อยู่ (ตารางอื่นเก็บรหัสเป็นข้อความ ไม่มี FK) — ตรวจ:
--   · ทุกคอลัมน์ใน public ที่ชื่อมีคำว่า cost_center (text / varchar / text[]) ยกเว้นตัว cost_centers เอง
--   · ทุกตารางใน public ที่มี scope_value (ขอบเขต KPI / Obeya ที่ผูกรหัส CC)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

begin;

do $$
declare r record; v_n bigint; v_refs text := ''; v_del int;
begin
  if to_regclass('grp.cost_center_seed') is null then
    raise notice 'ไม่มี grp.cost_center_seed — ยังไม่เคยรัน 20261222a หรือย้อนไปแล้ว · ไม่ทำอะไร';
    return;
  end if;

  for r in
    select c.table_name, c.column_name, c.data_type
      from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
     where c.table_schema = 'public'
       and (   (c.column_name like '%cost_center%' and c.table_name <> 'cost_centers')
            or c.column_name = 'scope_value')
       and (c.data_type in ('text', 'character varying') or (c.data_type = 'ARRAY' and c.udt_name in ('_text', '_varchar')))
     order by 1, 2
  loop
    if r.data_type = 'ARRAY' then
      execute format('select count(*) from public.%I where %I && (select array_agg(code::text) from grp.cost_center_seed)', r.table_name, r.column_name) into v_n;
    else
      execute format('select count(*) from public.%I where btrim(%I) in (select code from grp.cost_center_seed)', r.table_name, r.column_name) into v_n;
    end if;
    if v_n > 0 then
      v_refs := v_refs || format(' public.%s.%s=%s', r.table_name, r.column_name, v_n);
    end if;
  end loop;

  if v_refs <> '' then
    raise exception 'ย้อนไม่ได้ — ยังมีแถวใช้รหัส Cost Center ชุดนี้:%', v_refs;
  end if;

  delete from public.cost_centers c using grp.cost_center_seed s where c.code = s.code;
  get diagnostics v_del = row_count;
  drop table grp.cost_center_seed;
  raise notice 'ย้อน Cost Center: ลบ % รหัส ✅', v_del;
end $$;

commit;
