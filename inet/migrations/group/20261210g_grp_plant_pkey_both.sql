-- ══ ระบบกรุ๊ป ขั้น B++ — "ห้ามซ้ำภายในโรงงาน" ภาค 2: primary key ที่เป็นคีย์ธุรกิจ เติม plant_node_id นำหน้า · รันทั้ง 2 ฐาน INET · 2026-12-10 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261210c (ใช้ grp.plant_unique / grp.unique_backup / grp.conflict_targets ของมัน) · รันซ้ำได้
-- ย้อน = 20261210_grp_plant_pkey.rollback_both.sql (🔴 ต้องรัน "ก่อน" ย้อน 20261210c) · 📄 docs/modules/group-platform.md §ขั้น B++
--
-- ปัญหา: 10c แปลงแค่ unique index · ตารางที่ pk เป็น "ชื่อ/รหัส/วันที่" (ไม่ใช่ id) ยังห้ามซ้ำทั้งเครือ ⇒
--   โรงงาน 2 ตั้งไลน์/ลูกค้า/MAT ชื่อเดียวกับโรงงานเดิม = upsert ชนแถวโรงงานเดิม → ด่าน RLS ตีกลับ (คนกด) หรือทับข้ามโรงงาน (service key)
--   · ตัวนับเลขใบ (mtn_mo_counter/mtn_mo_seq/mtn_pr_seq) แถวเดียวทั้งเครือ = คนโรงงาน 2 ออกเลข MO/PR ไม่ได้
-- คัดจากฐานจริง 10/12: pk ไม่ใช่ id อัตโนมัติ · ไม่มีคอลัมน์ uuid/FK ใน pk · ไม่มี FK ตารางอื่นชี้ · ไม่ใช่ตารางกลาง (grp.shared_tables)
--   ไม่แปลง (ตั้งใจ): ตารางตั้งค่าแถวเดียว (id=1 · โค้ดอ่าน .eq('id',1).maybeSingle() — แยกโรงงาน = 2 แถว = พัง · โรงงาน 2 ใช้ค่าของโรงงานเดิม แก้ไม่ได้) ·
--   ตัวตนระดับโลก (telegram_* · image_squeeze_marks bucket+path · energy_events source_id) · su_budgets (CC ไม่ซ้ำทั้งเครือ) · skill_update_runs (log งานระบบ)
-- ทะเบียนเว็บ: src/utils/grpPlantUnique.js (ด่าน grpPlantUnique.test.mjs เทียบ VALUES ของ 10c + ไฟล์นี้)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐานรวม INET (thai_summit_esm) เท่านั้น — ฐาน DR รวมเข้ามาแล้ว 22/12 · ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.plant_unique') is null or to_regprocedure('grp.conflict_targets()') is null then
    raise exception 'ต้องรัน 20261210c ก่อน';
  end if;
end $$;

create table if not exists grp.plant_pkey (
  db_name    text not null,
  index_name text primary key
);
revoke all on grp.plant_pkey from public, anon, authenticated;

with v (db_name, table_name, index_name) as (values
  ('thai_summit_esm', 'act01_month', 'act01_month_pkey'),
  ('thai_summit_esm', 'act01_setting', 'act01_setting_pkey'),
  ('thai_summit_esm', 'act02_setting', 'act02_setting_pkey'),
  ('thai_summit_esm', 'act08_setting', 'act08_setting_pkey'),
  ('thai_summit_esm', 'company_calendar', 'company_calendar_pkey'),
  ('thai_summit_esm', 'home_position_alerts', 'home_position_alerts_pkey'),
  ('thai_summit_esm', 'qa_fme_part_rules', 'qa_fme_part_rules_pkey'),
  ('thai_summit_esm', 'section_signers', 'section_signers_pkey'),
  ('thai_summit_esm', 'shift_schedule_alerts', 'shift_schedule_alerts_pkey'),
  ('thai_summit_esm', 'station_output_rollup', 'station_output_rollup_pkey'),
  ('thai_summit_esm', 'wf_engine_rollout', 'wf_engine_rollout_pkey'),
  ('thai_summit_esm', 'bom_phantom_mats', 'bom_phantom_mats_pkey'),
  ('thai_summit_esm', 'capacity_shift_patterns', 'capacity_shift_patterns_pkey'),
  ('thai_summit_esm', 'child_demand_accumulator', 'child_demand_accumulator_pkey'),
  ('thai_summit_esm', 'container_categories', 'container_categories_pkey'),
  ('thai_summit_esm', 'customers', 'customers_pkey'),
  ('thai_summit_esm', 'die_press_lines', 'die_press_lines_pkey'),
  ('thai_summit_esm', 'die_set_kinds', 'die_set_kinds_pkey'),
  ('thai_summit_esm', 'energy_daily', 'energy_daily_pkey'),
  ('thai_summit_esm', 'energy_demand_15m', 'energy_demand_15m_pkey'),
  ('thai_summit_esm', 'energy_live', 'energy_live_pkey'),
  ('thai_summit_esm', 'energy_panel_settings', 'energy_panel_settings_pkey'),
  ('thai_summit_esm', 'energy_readings', 'energy_readings_pkey'),
  ('thai_summit_esm', 'energy_topic_unmapped', 'energy_topic_unmapped_pkey'),
  ('thai_summit_esm', 'internal_delivery_sla', 'internal_delivery_sla_pkey'),
  ('thai_summit_esm', 'kanban_calc_params', 'kanban_calc_params_pkey'),
  ('thai_summit_esm', 'mtn_mo_counter', 'mtn_mo_counter_pkey'),
  ('thai_summit_esm', 'mtn_mo_seq', 'mtn_mo_seq_pkey'),
  ('thai_summit_esm', 'mtn_pr_seq', 'mtn_pr_seq_pkey'),
  ('thai_summit_esm', 'mtn_spare_categories', 'mtn_spare_categories_pkey'),
  ('thai_summit_esm', 'repair_wi_registry', 'repair_wi_registry_pkey'),
  ('thai_summit_esm', 'scrap_defect_types', 'scrap_defect_types_pkey'),
  ('thai_summit_esm', 'ship_to_plants', 'ship_to_plants_pkey'),
  ('thai_summit_esm', 'storage_locations', 'storage_locations_pkey'),
  ('thai_summit_esm', 'suppliers', 'suppliers_pkey'),
  ('thai_summit_esm', 'transport_vehicles', 'transport_vehicles_pkey'),
  ('thai_summit_esm', 'trial_reasons', 'trial_reasons_pkey')
), a as (
  insert into grp.plant_pkey (db_name, index_name) select db_name, index_name from v on conflict do nothing
)
-- ลงทะเบียนเดียวกับ 10c ⇒ grp.conflict_targets() เห็น on conflict ในฟังก์ชันที่ชี้ pk เหล่านี้ด้วย
insert into grp.plant_unique (db_name, table_name, index_name) select db_name, table_name, index_name from v on conflict do nothing;

do $$
declare
  r record; v_con text; n int := 0; v_skip text := '';
begin
  for r in
    select u.table_name, u.index_name, i.oid as idx_oid, c.oid as tbl_oid,
           (select co.conname from pg_constraint co where co.conindid = i.oid and co.contype = 'p') as con_name
    from grp.plant_unique u
    join grp.plant_pkey k on k.index_name = u.index_name
    left join pg_class i on i.relname = u.index_name and i.relnamespace = 'public'::regnamespace and i.relkind = 'i'
    left join pg_class c on c.relname = u.table_name and c.relnamespace = 'public'::regnamespace
    where u.db_name = current_database()
  loop
    if r.idx_oid is null or r.tbl_oid is null or r.con_name is null then
      v_skip := v_skip || r.index_name || ' (ไม่พบ pk) · '; continue;
    end if;
    if not exists (select 1 from pg_attribute where attrelid = r.tbl_oid and attname = 'plant_node_id' and not attisdropped) then
      v_skip := v_skip || r.index_name || ' (ตารางไม่มี plant_node_id) · '; continue;
    end if;
    v_con := pg_get_constraintdef((select oid from pg_constraint where conindid = r.idx_oid and contype = 'p'));
    if v_con ~ '^PRIMARY KEY \(plant_node_id, ' then continue; end if;          -- แปลงแล้ว (รันซ้ำ)
    if exists (select 1 from pg_constraint f where f.contype = 'f' and f.confrelid = r.tbl_oid) then
      v_skip := v_skip || r.index_name || ' (มี FK ชี้) · '; continue;
    end if;
    insert into grp.unique_backup (index_name, table_name, index_def, con_def)
    values (r.index_name, r.table_name, pg_get_indexdef(r.idx_oid), v_con) on conflict (index_name) do nothing;
    -- pk ต้องไม่ว่าง — แถวที่ใครใส่ null มาเอง = โรงงานเดิม (กฎเดียวกับ default ตอน 08c)
    execute format('update public.%I set plant_node_id = grp.legacy_plant() where plant_node_id is null', r.table_name);
    execute format('alter table public.%I drop constraint %I', r.table_name, r.con_name);
    execute format('alter table public.%I add constraint %I %s', r.table_name, r.con_name,
                   regexp_replace(v_con, '^PRIMARY KEY \(', 'PRIMARY KEY (plant_node_id, '));
    n := n + 1;
  end loop;
  raise notice 'แปลง pk เป็นรายโรงงาน % ตัว', n;
  if v_skip <> '' then raise warning 'ข้าม: %', v_skip; end if;
end $$;

-- ── ฟังก์ชันที่ on conflict ชี้ pk ที่แปลง (กลไกเดียวกับ 10c · เก็บของเดิมใน grp.fn_backup kind 'conflict_pk' ⇒ ย้อนแยกจาก 10c ได้) ──
do $$
declare r record; v_def text; v_new text; v_re text; n int := 0;
begin
  for r in select distinct t.fn, t.hit from grp.conflict_targets() t
           join grp.plant_unique u on u.table_name = t.table_name and u.db_name = current_database()
           join grp.plant_pkey k on k.index_name = u.index_name loop
    v_def := pg_get_functiondef(r.fn);
    v_re := 'on\s+conflict\s*\(\s*' || array_to_string(
              array(select btrim(c) from unnest(string_to_array(r.hit, ',')) c), '\s*,\s*') || '\s*\)';
    v_new := regexp_replace(v_def, v_re, 'on conflict (plant_node_id, ' || r.hit || ')', 'gi');
    if v_new = v_def then continue; end if;
    insert into grp.fn_backup (fn, def, kind, note) values (r.fn::text, v_def, 'conflict_pk', 'on conflict ชี้ pk ที่แปลงเป็นรายโรงงาน')
      on conflict (fn, kind) do nothing;
    execute v_new;
    n := n + 1;
  end loop;
  raise notice 'แก้ on conflict (pk) ในฟังก์ชัน % ตัว', n;
end $$;

select
  (select count(*) from grp.plant_pkey where db_name = current_database()) as "pk ในรายการ",
  (select count(*) from grp.plant_pkey k join pg_constraint co on co.conname = k.index_name and co.contype = 'p'
    where k.db_name = current_database() and pg_get_constraintdef(co.oid) ~ '^PRIMARY KEY \(plant_node_id, ') as "แปลงแล้ว",
  (select count(*) from grp.fn_backup where kind = 'conflict_pk') as "ฟังก์ชันที่แก้ on conflict (pk)",
  (select string_agg(distinct t.fn::text, ' · ') from grp.conflict_targets() t
     join grp.plant_unique u on u.table_name = t.table_name join grp.plant_pkey k on k.index_name = u.index_name) as "ต้องไล่มือ";
