-- ══ ระบบกรุ๊ป ขั้น B++ — "ห้ามซ้ำภายในโรงงาน": unique index ตามรายการ เติม plant_node_id นำหน้า · รันทั้ง 2 ฐาน INET · 2026-12-10 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261208c (ตารางต้องมี plant_node_id) · รันซ้ำได้ · ย้อน = 20261210_grp_plant_unique.rollback_both.sql
-- 📄 docs/modules/group-platform.md §ขั้น B++ (ห้ามซ้ำในโรงงาน)
--
-- รายการ (VALUES ข้างล่าง) 🔴 ต้องตรงกับ PLANT_UNIQUE ใน src/utils/grpPlantUnique.js ทุกตัว (ด่าน grpPlantUnique.test.mjs)
--   ⇒ เว็บ INET เติม plant_node_id ให้ on_conflict ของ upsert ที่ชี้ index เหล่านี้ (ไม่งั้น 42P10 = ไม่เขียนทั้งก้อน)
-- คัดจากฐานจริง 10/12: unique ที่ไม่ใช่ pk บนตารางที่แยกโรงงาน · ไม่มีคอลัมน์ uuid/FK (มี = แม่อยู่โรงงานเดียวอยู่แล้ว)
--   ไม่แปลง (ตั้งใจ): ตัวตนระดับโลก (push endpoint · Telegram update_id · token/message_id อีเมล) ·
--   index ที่ FK ตารางอื่นชี้ (doc_forms.doc_key · dr_products/lot_post_configs.mat_no — ต้องรื้อ FK ก่อน = งานแยก)
-- การแปลง "ผ่อน" อย่างเดียว (เพิ่มคอลัมน์ใน unique) ⇒ ข้อมูลเดิมไม่มีทางชน · ของเดิมเก็บ definition ไว้ใน grp.unique_backup
-- ฟังก์ชันใน DB ที่ `on conflict (<คอลัมน์เดิม>)` ชี้ index ในรายการ = แก้ให้ด้วย (เก็บของเดิมใน grp.fn_backup kind 'conflict')
--   ตัวที่ตรวจไม่ผ่าน = ขึ้นคอลัมน์ "ต้องไล่มือ" ท้ายไฟล์
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐานรวม INET (thai_summit_esm) เท่านั้น — ฐาน DR รวมเข้ามาแล้ว 22/12 · ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.fn_backup') is null then raise exception 'ต้องรัน 20261210a ก่อน'; end if;
end $$;

create table if not exists grp.plant_unique (
  db_name    text not null,
  table_name text not null,
  index_name text not null,
  primary key (db_name, index_name)
);
revoke all on grp.plant_unique from public, anon, authenticated;
insert into grp.plant_unique (db_name, table_name, index_name) values
  ('thai_summit_esm', 'act02_area', 'act02_area_area_code_key'),
  ('thai_summit_esm', 'act02_audit', 'act02_audit_audit_no_key'),
  ('thai_summit_esm', 'act02_checklist', 'act02_checklist_year_item_no_key'),
  ('thai_summit_esm', 'act02_issue', 'act02_issue_issue_no_key'),
  ('thai_summit_esm', 'act02_std_issue', 'act02_std_issue_issue_no_key'),
  ('thai_summit_esm', 'act02_team', 'act02_team_team_key_key'),
  ('thai_summit_esm', 'act03_project', 'act03_project_year_code_key'),
  ('thai_summit_esm', 'act03_team', 'act03_team_team_key_key'),
  ('thai_summit_esm', 'act04_group', 'act04_group_uq'),
  ('thai_summit_esm', 'act05_kaizen', 'act05_kaizen_reg_uq'),
  ('thai_summit_esm', 'act08_activity', 'act08_activity_code_key'),
  ('thai_summit_esm', 'act08_ef', 'act08_ef_code_key'),
  ('thai_summit_esm', 'act08_ef_ref', 'act08_ef_ref_code'),
  ('thai_summit_esm', 'act08_meter', 'act08_meter_ca_uq'),
  ('thai_summit_esm', 'act08_team', 'act08_team_team_key_key'),
  ('thai_summit_esm', 'act08_usage_ef', 'act08_usage_ef_material_key'),
  ('thai_summit_esm', 'act_activity', 'act_activity_menu_key_key'),
  ('thai_summit_esm', 'act_activity', 'act_activity_sort_order_key'),
  ('thai_summit_esm', 'act_team', 'act_team_team_key_key'),
  ('thai_summit_esm', 'am_monthly_signoffs', 'am_monthly_signoffs_active_uq'),
  ('thai_summit_esm', 'bbs_agreements', 'bbs_agree_seq_uniq'),
  ('thai_summit_esm', 'bbs_sheets', 'bbs_sheet_month_line_uniq'),
  ('thai_summit_esm', 'cost_center_rates', 'cost_center_rates_cost_center_effective_from_key'),
  ('thai_summit_esm', 'document_controls', 'document_controls_doc_key_key'),
  ('thai_summit_esm', 'employees', 'employees_employee_id_code_key'),
  ('thai_summit_esm', 'factory_line_regions', 'factory_line_regions_line_name_key'),
  ('thai_summit_esm', 'kpi_base_inputs', 'kpi_base_inputs_uniq'),
  ('thai_summit_esm', 'kpi_board_layouts', 'kpi_board_layouts_year_scope_kind_scope_value_key'),
  ('thai_summit_esm', 'kpi_csat_scores', 'kpi_csat_scores_year_month_customer_kind_key'),
  ('thai_summit_esm', 'kpi_definitions', 'kpi_definitions_year_scope_source_uniq'),
  ('thai_summit_esm', 'line_layouts', 'line_layouts_line_name_key'),
  ('thai_summit_esm', 'lpa_audits', 'lpa_audits_line_name_shift_audit_date_layer_key'),
  ('thai_summit_esm', 'lpa_plans', 'lpa_plans_line_name_shift_month_key_key'),
  ('thai_summit_esm', 'mkt_awards', 'mkt_awards_production_order_no_key'),
  ('thai_summit_esm', 'mkt_rfqs', 'mkt_rfqs_rfq_no_key'),
  ('thai_summit_esm', 'npi_projects', 'npi_projects_project_code_key'),
  ('thai_summit_esm', 'npi_templates', 'npi_templates_code_key'),
  ('thai_summit_esm', 'npi_tooling_step_templates', 'npi_tooling_step_templates_tool_kind_seq_key'),
  ('thai_summit_esm', 'oee_targets', 'oee_targets_group_name_key'),
  ('thai_summit_esm', 'pe_master_processes', 'pe_master_processes_key_key'),
  ('thai_summit_esm', 'pm_monthly_signoffs', 'pm_monthly_signoffs_active_uq'),
  ('thai_summit_esm', 'ppe_items', 'ppe_items_code_key'),
  ('thai_summit_esm', 'ppe_items', 'ppe_items_legacy_col_uniq'),
  ('thai_summit_esm', 'production_lines', 'production_lines_name_key'),
  ('thai_summit_esm', 'qa_capa', 'qa_capa_capa_no_key'),
  ('thai_summit_esm', 'qa_customer_claims', 'qa_customer_claims_claim_no_key'),
  ('thai_summit_esm', 'qa_fme_obligations', 'qa_fme_oblig_uniq'),
  ('thai_summit_esm', 'qa_instruments', 'qa_instruments_code_key'),
  ('thai_summit_esm', 'qa_ncr', 'qa_ncr_ncr_no_key'),
  ('thai_summit_esm', 'qa_parts', 'qa_parts_part_no_key'),
  ('thai_summit_esm', 'shift_schedules', 'shift_schedules_dept_uniq'),
  ('thai_summit_esm', 'skill_definitions', 'skill_definitions_name_key'),
  ('thai_summit_esm', 'special_task_types', 'special_task_types_name_key'),
  ('thai_summit_esm', 'su_bookings', 'su_bookings_cost_center_month_key'),
  ('thai_summit_esm', 'su_items', 'su_items_mat_no_key'),
  ('thai_summit_esm', 'wf_defs', 'wf_defs_key_key'),
  ('thai_summit_esm', 'wf_grid_sheets', 'wf_grid_sheets_def_key_line_name_period_from_key'),
  ('thai_summit_esm', 'wf_instances', 'wf_instances_doc_no_key'),
  ('thai_summit_esm', 'wip_replenish_requests', 'wip_replenish_open_per_part_uniq'),
  ('thai_summit_esm', 'am_stations', 'am_stations_line_name_uniq'),
  ('thai_summit_esm', 'bom_dup_reviews', 'bom_dup_reviews_pair_uniq'),
  ('thai_summit_esm', 'container_types', 'container_types_code_key'),
  ('thai_summit_esm', 'ct_proposals', 'ct_proposals_one_open_per_mat'),
  ('thai_summit_esm', 'customer_pull_rounds', 'customer_pull_rounds_uniq'),
  ('thai_summit_esm', 'customer_pull_signals', 'customer_pull_signals_dedup_idx'),
  ('thai_summit_esm', 'customer_shipping_orders', 'customer_shipping_orders_esmart_slot_uniq'),
  ('thai_summit_esm', 'die_press_lines', 'die_press_lines_name_key'),
  ('thai_summit_esm', 'die_sets', 'die_sets_set_code_key'),
  ('thai_summit_esm', 'edi_part_map', 'edi_part_map_ship_to_part_key_key'),
  ('thai_summit_esm', 'energy_meter_topics', 'energy_meter_topics_topic_field_key'),
  ('thai_summit_esm', 'energy_monthly', 'energy_monthly_scope_kind_scope_name_month_key_utility_key'),
  ('thai_summit_esm', 'energy_points', 'energy_points_scope_kind_scope_name_key'),
  ('thai_summit_esm', 'equipment_die', 'equipment_die_die_no_uq'),
  ('thai_summit_esm', 'integration_sources', 'integration_sources_code_key'),
  ('thai_summit_esm', 'jigs', 'jigs_jig_no_uniq'),
  ('thai_summit_esm', 'kanban_cards', 'kanban_cards_key_uidx'),
  ('thai_summit_esm', 'kanban_cards', 'kanban_cards_no_uidx'),
  ('thai_summit_esm', 'kanban_deliveries', 'kanban_deliveries_work_date_line_name_shift_round_no_key'),
  ('thai_summit_esm', 'kanban_delivery_rounds', 'kanban_delivery_rounds_line_name_shift_round_no_key'),
  ('thai_summit_esm', 'kanban_standards', 'kanban_standards_mat_no_key'),
  ('thai_summit_esm', 'line_delivery_points', 'line_delivery_points_code_uniq'),
  ('thai_summit_esm', 'line_flow_links', 'line_flow_links_from_line_to_line_key'),
  ('thai_summit_esm', 'line_part_levels', 'line_part_levels_uniq'),
  ('thai_summit_esm', 'machine_automation_levels', 'machine_automation_levels_key_key'),
  ('thai_summit_esm', 'machine_operation_modes', 'machine_operation_modes_key_key'),
  ('thai_summit_esm', 'machine_types', 'machine_types_label_key'),
  ('thai_summit_esm', 'machines', 'machines_machine_no_active_uniq'),
  ('thai_summit_esm', 'monitor_boards', 'monitor_boards_key_uniq'),
  ('thai_summit_esm', 'monitoring_shipments', 'monitoring_shipments_key_uniq'),
  ('thai_summit_esm', 'mtn_gl_codes', 'uq_mtn_gl_codes_code'),
  ('thai_summit_esm', 'mtn_teams', 'mtn_teams_key_key'),
  ('thai_summit_esm', 'part_routings', 'part_routings_mat_seq_uniq'),
  ('thai_summit_esm', 'parts_master', 'parts_master_mat_no_key'),
  ('thai_summit_esm', 'pm_checking_methods', 'pm_checking_methods_code_key'),
  ('thai_summit_esm', 'pm_checkpoint_categories', 'pm_checkpoint_categories_code_key'),
  ('thai_summit_esm', 'pm_daily_alerts', 'pm_daily_alerts_line_name_work_date_shift_color_key'),
  ('thai_summit_esm', 'press_setup_rules', 'press_setup_rules_scope_uniq'),
  ('thai_summit_esm', 'prod_problem_reports', 'ppr_doc_no_uniq'),
  ('thai_summit_esm', 'production_sessions', 'production_sessions_one_open_per_line_shift'),
  ('thai_summit_esm', 'stock_inflow_rules', 'stock_inflow_rules_match_type_match_value_key'),
  ('thai_summit_esm', 'stock_outflow_rules', 'stock_outflow_rules_match_type_match_value_key'),
  ('thai_summit_esm', 'storage_zones', 'storage_zones_name_key'),
  ('thai_summit_esm', 'tpm_crit_factors', 'tpm_crit_factors_key_key'),
  ('thai_summit_esm', 'tpm_ftag_types', 'tpm_ftag_types_key_key'),
  ('thai_summit_esm', 'tpm_ftags', 'tpm_ftags_tag_no_key'),
  ('thai_summit_esm', 'tpm_settings', 'tpm_settings_key_key')
on conflict do nothing;

create table if not exists grp.unique_backup (
  index_name text primary key,
  table_name text not null,
  index_def  text not null,              -- pg_get_indexdef ก่อนแปลง
  con_def    text,                       -- pg_get_constraintdef ถ้าเป็น constraint (null = index เปล่า)
  noted_at   timestamptz not null default now()
);
revoke all on grp.unique_backup from public, anon, authenticated;

do $$
declare
  r record; v_def text; v_con text; v_new text; n int := 0; v_skip text := '';
begin
  for r in
    select u.table_name, u.index_name, i.oid as idx_oid, c.oid as tbl_oid,
           (select co.conname from pg_constraint co where co.conindid = i.oid and co.contype = 'u') as con_name
    from grp.plant_unique u
    left join pg_class i on i.relname = u.index_name and i.relnamespace = 'public'::regnamespace and i.relkind = 'i'
    left join pg_class c on c.relname = u.table_name and c.relnamespace = 'public'::regnamespace
    where u.db_name = current_database()
  loop
    if r.idx_oid is null or r.tbl_oid is null then
      v_skip := v_skip || r.index_name || ' (ไม่พบ) · '; continue;
    end if;
    if not exists (select 1 from pg_attribute where attrelid = r.tbl_oid and attname = 'plant_node_id' and not attisdropped) then
      v_skip := v_skip || r.index_name || ' (ตารางไม่มี plant_node_id) · '; continue;
    end if;
    v_def := pg_get_indexdef(r.idx_oid);
    if v_def ~ '\(plant_node_id, ' then continue; end if;         -- แปลงแล้ว (รันซ้ำ)
    if exists (select 1 from pg_constraint f where f.contype = 'f' and f.conindid = r.idx_oid) then
      v_skip := v_skip || r.index_name || ' (มี FK ชี้) · '; continue;
    end if;
    v_con := case when r.con_name is not null then pg_get_constraintdef((select oid from pg_constraint where conindid = r.idx_oid and contype = 'u')) end;
    insert into grp.unique_backup (index_name, table_name, index_def, con_def)
    values (r.index_name, r.table_name, v_def, v_con) on conflict (index_name) do nothing;
    if r.con_name is not null then
      v_new := regexp_replace(v_con, '^UNIQUE( NULLS NOT DISTINCT)? \(', 'UNIQUE\1 (plant_node_id, ');
      execute format('alter table public.%I drop constraint %I', r.table_name, r.con_name);
      execute format('alter table public.%I add constraint %I %s', r.table_name, r.con_name, v_new);
    else
      v_new := regexp_replace(v_def, ' USING (\w+) \(', ' USING \1 (plant_node_id, ');
      execute format('drop index public.%I', r.index_name);
      execute v_new;
    end if;
    n := n + 1;
  end loop;
  raise notice 'แปลง unique เป็นรายโรงงาน % ตัว', n;
  if v_skip <> '' then raise warning 'ข้าม: %', v_skip; end if;
end $$;

-- ── ฟังก์ชันที่ on conflict ชี้ index ที่แปลง ──
-- จับคู่: เนื้อฟังก์ชันพูดถึงชื่อตาราง + on conflict (<ชุดคอลัมน์เดียวกับ index · ลำดับไหนก็ได้>)
create or replace function grp.conflict_targets() returns table(fn regprocedure, table_name text, cols text, hit text)
language sql stable set search_path = '' as $f$
  with ix as (
    select u.table_name,
           (select string_agg(a.attname, ',' order by a.attname)
              from unnest(x.indkey) k(attnum) join pg_attribute a on a.attrelid = x.indrelid and a.attnum = k.attnum
             where k.attnum > 0 and a.attname <> 'plant_node_id') as cols
    from grp.plant_unique u
    join pg_class i on i.relname = u.index_name and i.relnamespace = 'public'::regnamespace
    join pg_index x on x.indexrelid = i.oid
    where u.db_name = current_database() and x.indexprs is null and x.indpred is null
  ), occ as (
    select p.oid::regprocedure as fn, p.prosrc, m[1] as hit,
           (select string_agg(btrim(c), ',' order by btrim(c)) from unnest(string_to_array(m[1], ',')) c) as cols
    from pg_proc p
    cross join lateral regexp_matches(p.prosrc, 'on\s+conflict\s*\(([^)]*)\)', 'gi') m
    where p.pronamespace = 'public'::regnamespace
  )
  select o.fn, ix.table_name, ix.cols, o.hit
  from occ o join ix on ix.cols = o.cols
  where o.prosrc ~* ('\m' || ix.table_name || '\M')
$f$;
revoke all on function grp.conflict_targets() from public, anon, authenticated;

do $$
declare r record; v_def text; v_new text; v_re text; n int := 0;
begin
  for r in select distinct fn, hit from grp.conflict_targets() loop
    v_def := pg_get_functiondef(r.fn);
    -- เฉพาะข้อความ on conflict ตัวนั้นเป๊ะ (ช่องว่างยืดหยุ่น)
    v_re := 'on\s+conflict\s*\(\s*' || array_to_string(
              array(select btrim(c) from unnest(string_to_array(r.hit, ',')) c), '\s*,\s*') || '\s*\)';
    v_new := regexp_replace(v_def, v_re, 'on conflict (plant_node_id, ' || r.hit || ')', 'gi');
    if v_new = v_def then continue; end if;
    insert into grp.fn_backup (fn, def, kind, note) values (r.fn::text, v_def, 'conflict', 'on conflict ชี้ unique ที่แปลงเป็นรายโรงงาน')
      on conflict (fn, kind) do nothing;
    execute v_new;
    n := n + 1;
  end loop;
  raise notice 'แก้ on conflict ในฟังก์ชัน % ตัว', n;
end $$;

-- ── ผล ──
select
  (select count(*) from grp.plant_unique where db_name = current_database()) as "ในรายการ",
  (select count(*) from grp.plant_unique u join pg_class i on i.relname = u.index_name and i.relnamespace = 'public'::regnamespace
    where u.db_name = current_database() and pg_get_indexdef(i.oid) ~ '\(plant_node_id, ') as "แปลงแล้ว",
  (select string_agg(u.index_name, ' · ') from grp.plant_unique u
    left join pg_class i on i.relname = u.index_name and i.relnamespace = 'public'::regnamespace
    where u.db_name = current_database() and (i.oid is null or pg_get_indexdef(i.oid) !~ '\(plant_node_id, ')) as "ยังไม่แปลง (ดู warning)",
  (select count(*) from grp.fn_backup where kind = 'conflict') as "ฟังก์ชันที่แก้ on conflict",
  (select string_agg(distinct fn::text, ' · ') from grp.conflict_targets()) as "ต้องไล่มือ (on conflict ยังชี้คอลัมน์เดิม)";
