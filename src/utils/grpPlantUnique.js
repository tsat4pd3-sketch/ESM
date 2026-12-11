/* ══ 🏭 ระบบกรุ๊ป — "ห้ามซ้ำภายในโรงงาน" (unique index ที่เติม plant_node_id) · 2026-12-10 ══
   ทำงานเฉพาะ build ของ INET (`IS_GROUP`) — ระบบเดิม (Render + Supabase) ไม่เรียกไฟล์นี้เลย

   ปัญหา: ชื่อไลน์ · รหัสพนักงาน · MAT · เลขใบ ฯลฯ เคย unique ทั้งฐาน ⇒ โรงงาน 2 ตั้งไลน์ชื่อ "QA" ไม่ได้
   ทาง: migration `inet/migrations/group/20261210c_grp_plant_unique_both.sql` แปลง index ในรายการนี้เป็น
        (plant_node_id, <คอลัมน์เดิม>) · แต่ upsert ที่จอส่ง `onConflict: 'mat_no'` จะหา index ไม่เจอ (42P10 = ไม่เขียนทั้งก้อน)
        ⇒ `plantConflictUrl()` เติม `plant_node_id,` ให้ on_conflict ของคำขอที่ตรงรายการ (ที่ fetch ของ client กลาง)
        ค่า plant_node_id ของแถวไม่ต้องส่ง — DB ตั้ง default จากบัตรของคนเขียน

   🔴 รายการนี้ต้องตรงกับ VALUES ในไฟล์ SQL ทุกตัว (ด่าน `grpPlantUnique.test.mjs` เทียบให้)
   🔴 ไม่อยู่ในรายการ = ยัง unique ทั้งเครือ (ตั้งใจ): ตัวตนระดับโลก (push endpoint · Telegram update_id · token อีเมล ·
      message_id) · index ที่ FK ของตารางอื่นชี้ (doc_forms.doc_key · dr_products/lot_post_configs.mat_no) · ตารางทะเบียนกลาง
   📄 docs/modules/group-platform.md §ขั้น B++ (ห้ามซ้ำในโรงงาน)

   รูปแบบ: 'db|ตาราง|ชื่อ index|คอลัมน์ตามลำดับใน index' · คอลัมน์ว่าง = index มี expression (upsert ชี้ไม่ได้อยู่แล้ว) */
// /* @__PURE__ */ + สร้างดัชนีตอนใช้ครั้งแรก ⇒ build ของระบบเดิม (IS_GROUP เท็จ) ตัดทั้งไฟล์ทิ้งจากบันเดิล
export const PLANT_UNIQUE = /* @__PURE__ */ Object.freeze([
  'main|act02_area|act02_area_area_code_key|area_code',
  'main|act02_audit|act02_audit_audit_no_key|audit_no',
  'main|act02_checklist|act02_checklist_year_item_no_key|year,item_no',
  'main|act02_issue|act02_issue_issue_no_key|issue_no',
  'main|act02_std_issue|act02_std_issue_issue_no_key|issue_no',
  'main|act02_team|act02_team_team_key_key|team_key',
  'main|act03_project|act03_project_year_code_key|year,code',
  'main|act03_team|act03_team_team_key_key|team_key',
  'main|act04_group|act04_group_uq|',
  'main|act05_kaizen|act05_kaizen_reg_uq|reg_no',
  'main|act08_activity|act08_activity_code_key|code',
  'main|act08_ef|act08_ef_code_key|code',
  'main|act08_ef_ref|act08_ef_ref_code|code',
  'main|act08_meter|act08_meter_ca_uq|ca_no',
  'main|act08_team|act08_team_team_key_key|team_key',
  'main|act08_usage_ef|act08_usage_ef_material_key|material',
  'main|act_activity|act_activity_menu_key_key|menu_key',
  'main|act_activity|act_activity_sort_order_key|sort_order',
  'main|act_team|act_team_team_key_key|team_key',
  'main|am_monthly_signoffs|am_monthly_signoffs_active_uq|',
  'main|bbs_agreements|bbs_agree_seq_uniq|seq',
  'main|bbs_sheets|bbs_sheet_month_line_uniq|month_key,line_name',
  'main|cost_center_rates|cost_center_rates_cost_center_effective_from_key|cost_center,effective_from',
  'main|document_controls|document_controls_doc_key_key|doc_key',
  'main|employees|employees_employee_id_code_key|employee_id_code',
  'main|factory_line_regions|factory_line_regions_line_name_key|line_name',
  'main|kpi_base_inputs|kpi_base_inputs_uniq|',
  'main|kpi_board_layouts|kpi_board_layouts_year_scope_kind_scope_value_key|year,scope_kind,scope_value',
  'main|kpi_csat_scores|kpi_csat_scores_year_month_customer_kind_key|year,month,customer,kind',
  'main|kpi_definitions|kpi_definitions_year_scope_source_uniq|',
  'main|line_layouts|line_layouts_line_name_key|line_name',
  'main|lpa_audits|lpa_audits_line_name_shift_audit_date_layer_key|line_name,shift,audit_date,layer',
  'main|lpa_plans|lpa_plans_line_name_shift_month_key_key|line_name,shift,month_key',
  'main|mkt_awards|mkt_awards_production_order_no_key|production_order_no',
  'main|mkt_rfqs|mkt_rfqs_rfq_no_key|rfq_no',
  'main|npi_projects|npi_projects_project_code_key|project_code',
  'main|npi_templates|npi_templates_code_key|code',
  'main|npi_tooling_step_templates|npi_tooling_step_templates_tool_kind_seq_key|tool_kind,seq',
  'main|oee_targets|oee_targets_group_name_key|group_name',
  'main|pe_master_processes|pe_master_processes_key_key|key',
  'main|pm_monthly_signoffs|pm_monthly_signoffs_active_uq|month,kind,scope_key',
  'main|ppe_items|ppe_items_code_key|code',
  'main|ppe_items|ppe_items_legacy_col_uniq|legacy_col',
  'main|production_lines|production_lines_name_key|name',
  'main|qa_capa|qa_capa_capa_no_key|capa_no',
  'main|qa_customer_claims|qa_customer_claims_claim_no_key|claim_no',
  'main|qa_fme_obligations|qa_fme_oblig_uniq|line_name,work_date,shift,mat_no,stage,seq',
  'main|qa_instruments|qa_instruments_code_key|code',
  'main|qa_ncr|qa_ncr_ncr_no_key|ncr_no',
  'main|qa_parts|qa_parts_part_no_key|part_no',
  'main|shift_schedules|shift_schedules_dept_uniq|work_date,dept_name',
  'main|skill_definitions|skill_definitions_name_key|name',
  'main|special_task_types|special_task_types_name_key|name',
  'main|su_bookings|su_bookings_cost_center_month_key|cost_center,month',
  'main|su_items|su_items_mat_no_key|mat_no',
  'main|wf_defs|wf_defs_key_key|key',
  'main|wf_grid_sheets|wf_grid_sheets_def_key_line_name_period_from_key|def_key,line_name,period_from',
  'main|wf_instances|wf_instances_doc_no_key|doc_no',
  'main|wip_replenish_requests|wip_replenish_open_per_part_uniq|line_name,mat_no',
  'dr|am_stations|am_stations_line_name_uniq|line_name,name',
  'dr|bom_dup_reviews|bom_dup_reviews_pair_uniq|sheet_mat,component_mat',
  'dr|container_types|container_types_code_key|code',
  'dr|ct_proposals|ct_proposals_one_open_per_mat|mat_no',
  'dr|customer_pull_rounds|customer_pull_rounds_uniq|',
  'dr|customer_pull_signals|customer_pull_signals_dedup_idx|source,ship_to,customer_part_no,pulled_at,dock_code',
  'dr|customer_shipping_orders|customer_shipping_orders_esmart_slot_uniq|',
  'dr|die_press_lines|die_press_lines_name_key|name',
  'dr|die_sets|die_sets_set_code_key|set_code',
  'dr|edi_part_map|edi_part_map_ship_to_part_key_key|ship_to,part_key',
  'dr|energy_meter_topics|energy_meter_topics_topic_field_key|topic,field',
  'dr|energy_monthly|energy_monthly_scope_kind_scope_name_month_key_utility_key|scope_kind,scope_name,month_key,utility',
  'dr|energy_points|energy_points_scope_kind_scope_name_key|scope_kind,scope_name',
  'dr|equipment_die|equipment_die_die_no_uq|die_no',
  'dr|integration_sources|integration_sources_code_key|code',
  'dr|jigs|jigs_jig_no_uniq|jig_no',
  'dr|kanban_cards|kanban_cards_key_uidx|mat_no,line_name,seq',
  'dr|kanban_cards|kanban_cards_no_uidx|card_no',
  'dr|kanban_deliveries|kanban_deliveries_work_date_line_name_shift_round_no_key|work_date,line_name,shift,round_no',
  'dr|kanban_delivery_rounds|kanban_delivery_rounds_line_name_shift_round_no_key|line_name,shift,round_no',
  'dr|kanban_standards|kanban_standards_mat_no_key|mat_no',
  'dr|line_delivery_points|line_delivery_points_code_uniq|',
  'dr|line_flow_links|line_flow_links_from_line_to_line_key|from_line,to_line',
  'dr|line_part_levels|line_part_levels_uniq|line_name,mat_no',
  'dr|machine_automation_levels|machine_automation_levels_key_key|key',
  'dr|machine_operation_modes|machine_operation_modes_key_key|key',
  'dr|machine_types|machine_types_label_key|label',
  'dr|machines|machines_machine_no_active_uniq|machine_no',
  'dr|monitor_boards|monitor_boards_key_uniq|board_key',
  'dr|monitoring_shipments|monitoring_shipments_key_uniq|mat_no,ship_date,kind,sheet',
  'dr|mtn_gl_codes|uq_mtn_gl_codes_code|gl_code',
  'dr|mtn_teams|mtn_teams_key_key|key',
  'dr|part_routings|part_routings_mat_seq_uniq|mat_no,seq',
  'dr|parts_master|parts_master_mat_no_key|mat_no',
  'dr|pm_checking_methods|pm_checking_methods_code_key|code',
  'dr|pm_checkpoint_categories|pm_checkpoint_categories_code_key|code',
  'dr|pm_daily_alerts|pm_daily_alerts_line_name_work_date_shift_color_key|line_name,work_date,shift,color',
  'dr|press_setup_rules|press_setup_rules_scope_uniq|',
  'dr|prod_problem_reports|ppr_doc_no_uniq|doc_no',
  'dr|production_sessions|production_sessions_one_open_per_line_shift|line_name,work_date,shift',
  'dr|stock_inflow_rules|stock_inflow_rules_match_type_match_value_key|match_type,match_value',
  'dr|stock_outflow_rules|stock_outflow_rules_match_type_match_value_key|match_type,match_value',
  'dr|storage_zones|storage_zones_name_key|name',
  'dr|tpm_crit_factors|tpm_crit_factors_key_key|key',
  'dr|tpm_ftag_types|tpm_ftag_types_key_key|key',
  'dr|tpm_ftags|tpm_ftags_tag_no_key|tag_no',
  'dr|tpm_settings|tpm_settings_key_key|key',
  // ── pk ที่เป็นคีย์ธุรกิจ (20261210g · ภาค 2) ──
  'main|act01_month|act01_month_pkey|year,month',
  'main|act01_setting|act01_setting_pkey|key',
  'main|act02_setting|act02_setting_pkey|setting_key',
  'main|act08_setting|act08_setting_pkey|key',
  'main|company_calendar|company_calendar_pkey|work_date',
  'main|home_position_alerts|home_position_alerts_pkey|scope_key,week_key',
  'main|qa_fme_part_rules|qa_fme_part_rules_pkey|mat_no',
  'main|section_signers|section_signers_pkey|section',
  'main|shift_schedule_alerts|shift_schedule_alerts_pkey|scope_key,week_key',
  'main|station_output_rollup|station_output_rollup_pkey|work_date,line_name,shift',
  'main|wf_engine_rollout|wf_engine_rollout_pkey|subject,section',
  'dr|bom_phantom_mats|bom_phantom_mats_pkey|mat_no',
  'dr|capacity_shift_patterns|capacity_shift_patterns_pkey|key',
  'dr|child_demand_accumulator|child_demand_accumulator_pkey|child_mat_no',
  'dr|container_categories|container_categories_pkey|code',
  'dr|customers|customers_pkey|code',
  'dr|die_press_lines|die_press_lines_pkey|code',
  'dr|die_set_kinds|die_set_kinds_pkey|key',
  'dr|energy_daily|energy_daily_pkey|scope_kind,scope_name,day',
  'dr|energy_demand_15m|energy_demand_15m_pkey|scope_kind,scope_name,window_start',
  'dr|energy_live|energy_live_pkey|scope_kind,scope_name,field',
  'dr|energy_panel_settings|energy_panel_settings_pkey|panel',
  'dr|energy_readings|energy_readings_pkey|scope_kind,scope_name,bucket_at',
  'dr|energy_topic_unmapped|energy_topic_unmapped_pkey|topic',
  'dr|internal_delivery_sla|internal_delivery_sla_pkey|kind',
  'dr|kanban_calc_params|kanban_calc_params_pkey|mat_no',
  'dr|mtn_mo_counter|mtn_mo_counter_pkey|ymd',
  'dr|mtn_mo_seq|mtn_mo_seq_pkey|team_code',
  'dr|mtn_pr_seq|mtn_pr_seq_pkey|key',
  'dr|mtn_spare_categories|mtn_spare_categories_pkey|key',
  'dr|repair_wi_registry|repair_wi_registry_pkey|code',
  'dr|scrap_defect_types|scrap_defect_types_pkey|code',
  'dr|ship_to_plants|ship_to_plants_pkey|code',
  'dr|storage_locations|storage_locations_pkey|code',
  'dr|suppliers|suppliers_pkey|code',
  'dr|transport_vehicles|transport_vehicles_pkey|code',
  'dr|trial_reasons|trial_reasons_pkey|code',
]);

const setKey = (cols) => cols.split(',').map((c) => c.trim()).filter(Boolean).sort().join(',');

/** ตาราง → ชุดคอลัมน์ (เรียงแล้ว) ที่ถูกแปลง · ชื่อตารางไม่ซ้ำข้าม 2 ฐาน (ด่านในเทส) ⇒ ไม่ต้องรู้ว่าคำขอไปฐานไหน */
let INDEX = null;
function index() {
  if (INDEX) return INDEX;
  INDEX = new Map();
  for (const row of PLANT_UNIQUE) {
    const [, table, , cols] = row.split('|');
    if (!cols) continue;
    if (!INDEX.has(table)) INDEX.set(table, new Set());
    INDEX.get(table).add(setKey(cols));
  }
  return INDEX;
}

/** on_conflict นี้ชี้ index ที่ถูกแปลงไหม (เทียบแบบชุด — ลำดับที่จอเขียนไม่ต้องตรงกับ index) */
export function isPlantConflict(table, onConflict) {
  const k = setKey(String(onConflict || ''));
  if (!k || k.split(',').includes('plant_node_id')) return false;
  return !!index().get(table)?.has(k);
}

/** URL ของ PostgREST ที่ upsert ด้วย on_conflict ตรงรายการ ⇒ เติม plant_node_id ข้างหน้า · อื่นๆ คืน URL เดิมเป๊ะ */
export function plantConflictUrl(url) {
  const s = String(url);
  if (!s.includes('on_conflict=')) return s;
  let u;
  try { u = new URL(s); } catch { return s; }
  const m = u.pathname.match(/\/rest\/v1\/([A-Za-z0-9_]+)$/);
  const oc = u.searchParams.get('on_conflict');
  if (!m || !oc || !isPlantConflict(m[1], oc)) return s;
  u.searchParams.set('on_conflict', `plant_node_id,${oc}`);
  return u.toString();
}

/** ครอบ fetch ของ client ทั้ง 2 ฝั่ง (ใช้ใน supabaseClient.js เฉพาะ IS_GROUP) */
export function withPlantConflict(baseFetch) {
  return (input, init) => {
    if (typeof input === 'string' || input instanceof URL) return baseFetch(plantConflictUrl(input), init);
    return baseFetch(input, init);
  };
}
