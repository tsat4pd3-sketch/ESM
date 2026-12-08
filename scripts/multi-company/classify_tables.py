# -*- coding: utf-8 -*-
"""บัญชีตารางทั้งหมด (Main + DR) สำหรับงานหลายบริษัท (company_id) — จัดกลุ่มว่าแต่ละตารางต้องทำอะไร
Run:  python3 scripts/multi-company/classify_tables.py
  in :  schema_main_2026-12-03.json · schema_dr_2026-12-03.json (ดึงจาก pg_catalog ของฐานจริง 3 ธ.ค. 2569 —
        ชื่อตาราง · จำนวนแถวโดยประมาณ · คอลัมน์ · FK · comment ของตาราง — ไม่มีข้อมูลในแถว)
  out:  docs/modules/multi-company-table-inventory.xlsx (+ สรุปพิมพ์ออกจอ)

หมวด
  G  ของกลางทั้งกลุ่ม — ไม่ต้องใส่บริษัท
  M  ทะเบียน/ตั้งค่าของบริษัท — ใส่ company_id ตรง
  F  สืบบริษัทผ่าน FK ได้ — ไม่ต้องเพิ่มคอลัมน์ (ผ่าน id ที่ผูกจริงในฐานเดียวกัน)
  T  ข้อมูลงานที่ผูกด้วย "ข้อความ" หรือไม่ผูกอะไร — ต้องใส่ company_id เอง
  S  ระบบ / บันทึก — ต้องตัดสินใจว่าแยกบริษัทแบบไหน
  X  เลิกใช้ / อ่านประวัติ — backfill เป็น TSAT แล้วจบ

ตัดสินด้วยมือ (DECIDE) ชนะกฎอัตโนมัติเสมอ · ที่เหลือใช้กฎ: มี FK ไปตารางที่มีเจ้าของ (ไม่ใช่ G/ทะเบียนประเภท) = F ไม่งั้น T
"""
import json, os, re
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "docs", "modules", "multi-company-table-inventory.xlsx")

CAT = {
    "G": "ของกลางทั้งกลุ่ม — ไม่ต้องใส่บริษัท",
    "M": "ทะเบียน/ตั้งค่าของบริษัท — ใส่ company_id",
    "F": "สืบบริษัทผ่าน FK — ไม่ต้องเพิ่มคอลัมน์",
    "T": "ข้อมูลงานผูกด้วยข้อความ/ไม่ผูก — ใส่ company_id",
    "S": "ระบบ/บันทึก — ต้องตัดสินใจ",
    "X": "เลิกใช้/อ่านประวัติ — backfill แล้วจบ",
}

# ── ตัดสินด้วยมือ: (หมวด, ความมั่นใจ สูง/ต้องตัดสิน, เหตุผล) ──
D = {}
def put(proj, names, cat, conf, why):
    for n in names.split():
        D[(proj, n)] = (cat, conf, why)

# ===== Main =====
put("main", "permission_catalog nav_groups role_permissions", "G", "สูง", "ทะเบียนสิทธิ์/เมนูของแอป ใช้ร่วมทุกบริษัท")
put("main", "companies", "G", "สูง", "ทะเบียนบริษัทในกลุ่มเอง (ตัวที่ company_id จะชี้มา)")
put("main", "ppe_items positions", "G", "สูง", "ทะเบียนกลาง (ตกลงไว้ในชุด rollout ว่าเป็นของกลาง)")
put("main", "cqi15_check_items cqi15_event_definitions cqi15_event_check_matrix", "G", "สูง", "มาตรฐาน AIAG CQI-15 เหมือนกันทุกบริษัท")
put("main", "npi_templates npi_template_phases npi_template_deliverables npi_tooling_step_templates", "G", "สูง", "แม่แบบ APQP/PPAP ต่อ 'ลูกค้า' ไม่ใช่ต่อบริษัท")
put("main", "kpi_catalog", "G", "สูง", "แคตตาล็อก KPI กลาง (ตรงกับ KPI Online ของกลุ่ม)")
put("main", "act08_ef act08_ef_ref act08_gwp act08_scope act08_usage_ef", "G", "สูง", "ค่าการปล่อยก๊าซอ้างอิง (EF/GWP) เป็นค่ามาตรฐาน")
put("main", "act_activity", "G", "สูง", "ทะเบียนกิจกรรม/เมนูของโมดูล ACT")
put("main", "notification_settings", "G", "ต้องตัดสิน", "bot token + VAPID ของ platform — เก็บเป็นความลับระดับระบบ")
put("main", "grades", "S", "ต้องตัดสิน", "comment บอกว่าเป็นเกรดตามผังทางการ TSAT4 — บริษัทอื่นอาจใช้คนละชุด")
put("main", "kpi_standard_items", "S", "ต้องตัดสิน", "ชุด KPI มาตรฐานต่อหน่วยงาน — กลางทั้งกลุ่ม หรือแยกบริษัท")
put("main", "pe_master_processes pe_master_items", "S", "ต้องตัดสิน", "คลัง PFMEA กลาง — ใช้ร่วมทั้งกลุ่มได้ (ได้ความรู้ข้ามบริษัท) แต่ต้องตกลงเรื่องการแชร์")
put("main", "skill_exp_config", "S", "ต้องตัดสิน", "ค่าเกณฑ์ EXP ทักษะ — ค่าเดียวทั้งกลุ่ม หรือให้บริษัทปรับ")
put("main", "leave_types ot_task_types special_task_types org_divisions", "S", "ต้องตัดสิน", "รายการประเภทเล็กๆ — กลางหรือแยกบริษัท")
put("main", "skill_definitions", "M", "ต้องตัดสิน", "หัวข้อทักษะ — แนะนำใช้ชุดกลาง + ให้บริษัทเพิ่มของตัวเอง (ชื่อ unique ทั้งฐานอยู่ตอนนี้)")
put("main", "production_lines", "M", "สูง", "รากของข้อมูลแทบทุกตาราง · ชื่อไลน์ unique ทั้งฐานอยู่ → ต้องเปลี่ยนเป็น (company_id, name)")
put("main", "employees", "M", "สูง", "รหัสพนักงาน unique ทั้งฐานอยู่ — ต้องรู้ก่อนว่ารหัสซ้ำข้ามบริษัทได้ไหม")
put("main", "profiles", "M", "สูง", "บริษัทของผู้ใช้ = ฐานของการแยกสิทธิ์ · ผู้ใช้ระดับกลุ่มต้องมีธงแยก")
put("main", "org_nodes", "F", "สูง", "มีชั้น company ในผังแล้ว — สืบขึ้นตาม parent_id ถึงชั้น company (ห้ามเขียนชุดไล่สายใหม่ ใช้ orgLayers.js)")
put("main", "cost_centers", "M", "สูง", "มีคอลัมน์ company/plant_code แล้ว (22 ต.ค.) — เปลี่ยนเป็น company_id อ้างทะเบียน")
put("main", "company_calendar", "M", "สูง", "วันหยุดแต่ละบริษัทไม่เท่ากัน · คีย์ตอนนี้คือ work_date อย่างเดียว")
put("main", "oee_targets obeya_cost_settings section_signers bus_routes factory_map telegram_channels qa_fme_config act02_setting act08_setting", "M", "สูง", "การตั้งค่าที่แต่ละบริษัทมีของตัวเอง")
put("main", "doc_forms", "M", "สูง", "เลขฟอร์ม/Rev/โลโก้ต่างกันต่อบริษัท")
put("main", "notification_rules", "M", "ต้องตัดสิน", "กฎแจ้งเตือน — แม่แบบกลาง + ผู้รับต่อบริษัท")
put("main", "lpa_questions", "M", "สูง", "คำถาม LPA ของโรงงาน")
put("main", "wf_defs", "M", "ต้องตัดสิน", "นิยาม workflow — บางตัวใช้ร่วม บางตัวของบริษัท")
put("main", "kpi_definitions kpi_base_inputs kpi_board_layouts kpi_month_notes kpi_csat_scores", "T", "ต้องตัดสิน", "ผูกขอบเขตด้วย scope_kind/scope_value (CC/ผัง) — สืบได้ถ้า CC มี company แต่ค่า 'plant' ต้องเปลี่ยนเป็นบริษัท")
put("main", "audit_log", "S", "สูง", "บันทึกการแก้ทุกตาราง — ต้องเห็นเฉพาะของบริษัทตัวเอง: เพิ่ม company_id ตอนเขียน (trigger)")
put("main", "notifications push_subscriptions notification_user_prefs user_feedback askbot_unanswered display_rotations", "F", "สูง", "ผูกกับผู้ใช้ (user_id) — บริษัทตามผู้ใช้")
put("main", "telegram_messages telegram_pending_actions telegram_sent_messages", "S", "ต้องตัดสิน", "ช่องทาง Telegram (ลดบทบาทแล้ว) — แยกตามห้อง/บริษัท")
put("main", "image_squeeze_marks skill_update_runs", "S", "สูง", "บันทึกงานเบื้องหลังของระบบ — ไม่ใช่ข้อมูลบริษัท")
put("main", "wip_buffer_points", "X", "สูง", "เลิกจุด WIP แล้ว (01/10) — อ่านประวัติอย่างเดียว")
put("main", "document_controls document_control_revisions", "X", "สูง", "ยุบเข้า doc_forms แล้ว (30/07)")
put("main", "employee_photo_purge_log", "X", "สูง", "บันทึก rollback ของ migration — ไม่มีโค้ดอ่าน")

# ===== DR =====
put("dr", "audit_log_retention uom_units process_types die_op_types die_set_kinds container_categories integration_kinds machine_automation_levels machine_operation_modes fixture_point_kinds energy_utilities energy_emission_factors", "G", "ต้องตัดสิน", "ทะเบียนประเภท/หน่วย/ค่ามาตรฐาน — เสนอเป็นกลาง (ให้ทุกบริษัทพูดภาษาเดียวกัน)")
put("dr", "machine_types tpm_crit_factors tpm_ftag_types trial_reasons scrap_defect_types repair_wi_registry", "S", "ต้องตัดสิน", "ทะเบียนประเภท — กลางหรือแยกบริษัท")
put("dr", "customers suppliers ship_to_plants", "S", "ต้องตัดสิน", "ลูกค้า/ผู้ขายซ้ำข้ามบริษัทได้ — ทะเบียนกลาง + บริษัทเลือกใช้ หรือแยกต่อบริษัท")
put("dr", "dr_products parts_master kanban_standards", "M", "สูง", "MAT unique ทั้งฐานอยู่ — ถ้า SAP ทั้งกลุ่มชุดเดียว MAT เดียวอาจผลิตได้หลายบริษัท ต้องตัดสิน key")
put("dr", "machines", "M", "สูง", "เลขเครื่อง unique ทั้งฐาน (active) — ต้องเป็น (company_id, machine_no)")
put("dr", "jigs die_sets", "M", "สูง", "เลขจิ๊ก / รหัสชุดแม่พิมพ์ unique ทั้งฐาน — ต้องแยกต่อบริษัท")
put("dr", "dr_downtime_types dr_defect_types mtn_problem_types mtn_repair_types mtn_item_types mtn_spare_categories mtn_teams mtn_technicians mtn_labor_rates mtn_gl_codes pm_checking_methods pm_checkpoint_categories", "M", "สูง", "รายการประเภทที่ทีมของแต่ละบริษัทดูแล (มีกฎ 'อื่นๆ ห้ามขึ้นอันดับ 1')")
put("dr", "break_policies capacity_shift_patterns press_setup_rules dt_alert_config kanban_calc_settings internal_delivery_sla stock_inflow_rules stock_outflow_rules tpm_settings transport_settings energy_panel_settings", "M", "สูง", "การตั้งค่า/กฎของโรงงาน")
put("dr", "mtn_mo_counter mtn_mo_seq mtn_pr_seq", "M", "สูง", "ตัวรันเลขใบ — เลขใบต้องรันแยกต่อบริษัท")
put("dr", "storage_locations storage_zones container_types transport_vehicles transport_carriers die_press_lines die_storage_areas pm_facility_areas customer_pull_formats customer_pull_rounds shipping_workflow_steps integration_sources energy_meter_topics energy_live_meters energy_points edi_part_map material_request_templates", "M", "สูง", "ทะเบียน/ผัง/การตั้งค่าของโรงงาน")
put("dr", "audit_log", "S", "สูง", "บันทึกการแก้ทุกตาราง — เพิ่ม company_id ตอนเขียน (trigger) ไม่งั้นแสดงแยกบริษัทไม่ได้")
put("dr", "notifications profiles guests", "S", "ต้องตัดสิน", "ตารางฝั่ง DR ที่ซ้ำชื่อกับ Main — ตรวจว่ายังมีคนใช้ไหมก่อน")
put("dr", "user_signatures", "F", "ต้องตัดสิน", "ลายเซ็นผูกกับผู้ใช้ (user_id ว่างได้ในโครงสร้าง) — บริษัทตามผู้ใช้")
put("dr", "event_comments tasks", "S", "ต้องตัดสิน", "ผูกกับเรื่องอื่นแบบ ref_kind/ref_id (ไม่ใช่ FK) — สืบได้ทางโค้ด หรือใส่ company_id ตอนเขียน")
put("dr", "demand_mail_inbox demand_mail_tokens", "S", "ต้องตัดสิน", "กล่องรับอีเมล EDI — แยกกล่องต่อบริษัท")
put("dr", "energy_readings energy_events energy_demand_15m energy_daily energy_monthly energy_live energy_topic_unmapped machine_counters machine_state_events machine_live_state integration_hourly sensor_daily sensor_readings", "F", "ต้องตัดสิน", "ข้อมูลจากเครื่อง/มิเตอร์ — สืบบริษัทผ่านต้นทาง (integration_sources / meter topic) ที่เป็นของบริษัท")


def load(proj):
    return json.load(open(os.path.join(HERE, f"schema_{proj}_2026-12-03.json")))


TYPEISH = re.compile(r"(_types|_kinds|_categories|_methods|_units|_formats|_factors)$")
TEXT_KEYS = ["line_name", "mat_no", "machine_no", "customer", "section", "team", "dept", "department", "source_line", "assigned_line", "usage_source_line"]
PREF = ["session_id", "order_id", "prod_order_id", "instance_id", "sheet_id", "audit_id", "plan_id", "checklist_id", "inspection_id",
        "machine_id", "jig_id", "die_set_id", "product_id", "employee_id", "line_id", "station_id", "part_id", "project_id",
        "set_id", "process_id", "request_id", "round_id", "batch_id", "board_id", "board_part_id", "report_id", "rfq_id",
        "kpi_id", "training_id", "device_id", "event_log_id", "act_area", "act_audit", "act_idea", "act_project", "activity_id",
        "activity", "tooling_id", "rack_id", "card_id", "target_id", "upload_id", "improvement_id", "defect_log_id", "policy_id",
        "lot_request_id", "def_id", "characteristic_id", "ncr_id", "capa_id", "source_id", "user_id", "id", "parent_id"]


NULLABLE = json.load(open(os.path.join(HERE, "nullable_fk_2026-12-03.json")))
# ผลนับแถวว่างของ FK ที่ว่างได้ (null_counts_2026-12-03.json · นับจากฐานจริง) — มีไฟล์เมื่อไหร่ใช้ตัดสิน
NULLS_PATH = os.path.join(HERE, "null_counts_2026-12-03.json")
NULLS = json.load(open(NULLS_PATH)) if os.path.exists(NULLS_PATH) else {}


def classify():
    rows = []
    for proj in ("main", "dr"):
        data = load(proj)
        nullable = set(NULLABLE[proj])
        by = {r["t"]: r for r in data}
        # รอบ 1: ตัดสินด้วยมือ
        cat = {t: D[(proj, t)][0] for t in by if (proj, t) in D}
        # รอบ 2..n: กฎอัตโนมัติ (วนจนนิ่ง เพราะ F อ้าง F ได้)
        def owner_fk(r):
            fks = [x.split(">") for x in (r["fks"] or "").split(",") if ">" in x]
            cands = []
            for col, tgt in fks:
                tgt = tgt.replace("public.", "")
                if f"{r['t']}.{col}" in nullable:
                    nc0 = NULLS.get(f"{proj}:{r['t']}.{col}")
                    if not (nc0 and nc0.get("null", 1) == 0 and nc0.get("total", 0) > 0):
                        continue  # FK ว่างได้ และยังไม่ได้พิสูจน์ว่าไม่มีแถวว่าง → สืบไม่ได้ทุกแถว
                if tgt in ("auth.users",):
                    if col in ("user_id", "id"):
                        cands.append((col, tgt))
                    continue
                if tgt == r["t"] or tgt not in by:
                    continue
                if TYPEISH.search(tgt) or cat.get(tgt) in ("G", "S", "X"):
                    continue
                if tgt in ("profiles",) and col not in ("user_id", "id", "profile_id"):
                    continue  # created_by / approved_by ไม่ได้บอกเจ้าของ
                if col.endswith("_by") or col in ("approved_by", "reviewed_by", "actor_id"):
                    continue
                key = f"{r['t']}.{col}"
                opt = key in nullable
                if opt:
                    nc = NULLS.get(f"{proj}:{key}")
                    if not (nc and nc.get("null", 1) == 0 and nc.get("total", 0) > 0):
                        continue  # FK ว่างได้ และยังไม่ได้พิสูจน์ว่าไม่มีแถวว่าง → สืบไม่ได้ทุกแถว
                cands.append((col, tgt))
            if not cands:
                return None
            cands.sort(key=lambda c: PREF.index(c[0]) if c[0] in PREF else 99)
            return cands[0]
        changed = True
        while changed:
            changed = False
            for t, r in by.items():
                if t in cat:
                    continue
                o = owner_fk(r)
                if o and (cat.get(o[1]) not in ("G", "S", "X") or o[1] == "auth.users"):
                    cat[t] = "F"; changed = True
        for t, r in by.items():
            if t not in cat:
                cat[t] = "M" if re.search(r"(_settings|_config|_rules|_master|_templates|_registry)$", t) else "T"
        for t, r in sorted(by.items()):
            cols = (r["cols"] or "").split(",")
            textk = [c for c in TEXT_KEYS if c in cols]
            o = owner_fk(r) if cat[t] == "F" else None
            if (proj, t) in D:
                c, conf, why = D[(proj, t)]
                src = "ตัดสินด้วยมือ"
            else:
                c, conf = cat[t], "อัตโนมัติ"
                src = "กฎ"
                if c == "F":
                    why = f"สืบผ่าน {o[0]} → {o[1]}" if o else "สืบผ่าน FK"
                    if o and f"{t}.{o[0]}" in nullable:
                        nc = NULLS.get(f"{proj}:{t}.{o[0]}")
                        conf = "ต้องเพิ่ม NOT NULL"
                        why += f" · FK ว่างได้ในโครงสร้าง แต่ข้อมูลจริงไม่ว่าง ({nc['total']:,} แถว) — ต้องตั้ง NOT NULL ก่อนพึ่ง"
                elif c == "T":
                    why = ("ผูกด้วยข้อความ: " + ", ".join(textk)) if textk else "ไม่ผูกกับไลน์/ตารางแม่ — ต้องใส่ company_id"
                    opts = [x for x in nullable if x.startswith(t + ".") and not x.split(".")[1].endswith("_by")]
                    if opts:
                        notes = []
                        for x in opts:
                            nc = NULLS.get(f"{proj}:{x}")
                            notes.append(f"{x.split('.')[1]} (ว่าง {nc['null']:,} จาก {nc['total']:,})" if nc else x.split('.')[1])
                        why += " · มี FK แต่ว่างได้: " + ", ".join(notes)
                else:
                    why = "ชื่อตารางเป็นการตั้งค่า/ทะเบียน"
            rows.append(dict(proj=proj, t=t, n=r["n"], cat=c, conf=conf, src=src, why=why,
                             textk=", ".join(textk), fks=(r["fks"] or ""), cmt=r["cmt"][:200]))
    return rows


def write_xlsx(rows):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment
    from openpyxl.worksheet.table import Table, TableStyleInfo
    F = "Tahoma"
    wb = Workbook(); ws = wb.active; ws.title = "สรุป"
    ws["A1"] = "บัญชีตารางสำหรับงานหลายบริษัท (company_id) — ESM"; ws["A1"].font = Font(name=F, size=14, bold=True, color="068734")
    ws["A2"] = "ดึงจาก pg_catalog ของฐานจริงทั้ง 2 project · 3 ธ.ค. 2569 · หมวดเป็นข้อเสนอ ช่อง 'ต้องตัดสิน' รอคำตอบจากที่ประชุม"
    ws["A2"].font = Font(name=F, size=10, color="555555")
    hdr = ["หมวด", "ความหมาย", "Main", "DR", "รวม", "ในนั้น 'ต้องตัดสิน'"]
    for j, h in enumerate(hdr):
        c = ws.cell(4, j + 1, h); c.font = Font(name=F, bold=True, color="FFFFFF"); c.fill = PatternFill("solid", fgColor="0D3D14")
    cnt = Counter((r["cat"], r["proj"]) for r in rows); dec = Counter(r["cat"] for r in rows if r["conf"] == "ต้องตัดสิน")
    for i, (k, v) in enumerate(CAT.items()):
        vals = [k, v, cnt[(k, "main")], cnt[(k, "dr")], cnt[(k, "main")] + cnt[(k, "dr")], dec[k]]
        for j, x in enumerate(vals):
            ws.cell(5 + i, j + 1, x).font = Font(name=F, bold=(j == 0))
    r0 = 5 + len(CAT)
    ws.cell(r0, 1, "รวม").font = Font(name=F, bold=True)
    for j, p in ((3, "main"), (4, "dr")):
        ws.cell(r0, j, sum(1 for r in rows if r["proj"] == p)).font = Font(name=F, bold=True)
    ws.cell(r0, 5, len(rows)).font = Font(name=F, bold=True)
    for col, w in zip("ABCDEF", (8, 52, 8, 8, 8, 18)):
        ws.column_dimensions[col].width = w

    wt = wb.create_sheet("ตารางทั้งหมด")
    heads = ["ฐาน", "ตาราง", "แถว (ประมาณ)", "หมวด", "ความหมายหมวด", "ความมั่นใจ", "ที่มาการจัด", "เหตุผล",
             "คีย์ข้อความที่ใช้จับคู่", "FK", "คำอธิบายตาราง (comment)", "คำตัดสิน/หมายเหตุ"]
    wt.append(heads)
    for r in rows:
        wt.append(["Main" if r["proj"] == "main" else "DR", r["t"], r["n"], r["cat"], CAT[r["cat"]], r["conf"], r["src"],
                   r["why"], r["textk"], r["fks"], r["cmt"], ""])
    for c in wt[1]:
        c.font = Font(name=F, bold=True, color="FFFFFF"); c.fill = PatternFill("solid", fgColor="0D3D14")
    for row in wt.iter_rows(min_row=2):
        for c in row:
            c.font = Font(name=F, size=10); c.alignment = Alignment(vertical="top", wrap_text=c.column in (8, 10, 11))
        if row[5].value == "ต้องตัดสิน":
            row[5].font = Font(name=F, size=10, bold=True, color="D95323")
    for col, w in zip("ABCDEFGHIJKL", (6, 30, 10, 6, 34, 11, 12, 48, 24, 40, 50, 30)):
        wt.column_dimensions[col].width = w
    tab = Table(displayName="inventory", ref=f"A1:L{len(rows) + 1}")
    tab.tableStyleInfo = TableStyleInfo(name="TableStyleLight1", showRowStripes=True)
    wt.add_table(tab)
    wt.freeze_panes = "C2"
    wb.save(OUT)


if __name__ == "__main__":
    rows = classify()
    write_xlsx(rows)
    c = Counter((r["proj"], r["cat"]) for r in rows)
    print("saved", OUT, len(rows), "tables")
    for k in CAT:
        print(k, "main", c[("main", k)], "dr", c[("dr", k)])
