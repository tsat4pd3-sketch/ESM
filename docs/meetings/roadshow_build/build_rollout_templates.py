# -*- coding: utf-8 -*-
"""เทมเพลตข้อมูลตั้งต้นสำหรับขึ้นระบบ ESM ต่อโรงงาน (rollout) — 1 ไฟล์ต่อ 1 โรงงาน · 2026-12-03
Run:  python3 build_rollout_templates.py  →  ../TSAT_ESM_Rollout_Data_Template_2026-12-03.xlsx

ที่มาของชื่อช่อง: information_schema ของฐานจริงทั้ง 2 project (ตรวจ 3 ธ.ค. 2569)
  Main = ewhdfqwfwofivojtsizn ("MAIN") · DR = eyhclzkifitbhbljgoav ("Product DB")
ค่าที่เลือกได้ (dropdown) มาจาก CHECK constraint จริง หรือ source of truth ในโค้ด (เช่น src/utils/lineTypes.js)
3 ชีทที่ระบบมีหน้านำเข้าอยู่แล้ว ใช้หัวคอลัมน์เดียวกับหน้านำเข้าเป๊ะ:
  สินค้า = PRODUCT_CSV_HEADER (src/pages/ProductMaster.jsx) · พาร์ท = PARTS_CSV_HEADER (ไฟล์เดียวกัน)
  อะไหล่ = TEMPLATE_HEADERS (src/utils/spareImport.js)
ช่องที่ระบบคิดเอง/ตั้งในหน้าจอ (ตำแหน่งบนผัง · next_due_date · updated_by ฯลฯ) ไม่อยู่ในเทมเพลต
"""
import os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter as L
from openpyxl.worksheet.hyperlink import Hyperlink

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "TSAT_ESM_Rollout_Data_Template_2026-12-03.xlsx")
F = "Tahoma"
GREEN_D, GREEN, ORANGE, TINT, INPUT, EXF = "0D3D14", "068734", "D95323", "F2F2F2", "FFFDF0", "EDEDED"
thin = Side(style="thin", color="D9D9D9")
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
INPUT_ROWS = 300

# ค่าที่เลือกได้ — จาก CHECK constraint / source of truth
PROC = ["welding_assembly", "metal_forming", "common"]
V = {
    "org_kind": ["company", "plant", "section", "department", "line", "team"],
    "unit_kind": ["production", "support"],
    "line_type": ["stamping", "hydroform", "laser", "welding_assembly", "other", "outsource"],
    "flow_mode": ["one_piece_flow", "parallel_machine"],
    "day_type": ["working", "ot15", "ot2", "shutdown75"],
    "team": ["A", "B", "C"],
    "staff_kind": ["shopfloor", "technician", "support", "direct", "indirect"],
    "role": ["supervisor", "manager", "admin", "leader", "qa", "document_control", "display", "sale", "mtn",
             "engineer", "planner_store", "dept_admin", "engineer_nm", "warehouse_delivery", "dept_scope",
             "marketing", "viewer", "line_checker", "qsm"],
    "ppe_scope": ["plant", "section", "line", "station"],
    "ppe_item": ["safety_helmet", "safety_shoes", "safety_gloves", "safety_glasses", "ear_protection", "arm_sleeve",
                 "apron", "safety_vest", "face_shield", "welding_mask", "respirator"],
    "yn": ["Y", "N"],
    "shift": ["day", "night", "both"],
    "anchor": ["clock", "shift_end"],
    "ot_scope": ["always", "ot", "no_ot"],
    "proc": PROC,
    "dt_cat": ["unplanned", "planned"],
    "equip_kind": ["machine", "die", "jig", "facility"],
    "mtn_kind": ["am", "pm"],
    "chk_dept": ["production", "maintenance", "jig_maintenance", "die_maintenance", "qa"],
    "freq": ["daily", "weekly", "monthly", "quarterly", "periodic"],
    "cycle": ["calendar", "run_day", "usage"],
    "feed": ["sheet", "coil"],
    "lot_mode": ["accumulate", "direct"],
}

# (รหัสชีท, ชื่อ, กลุ่ม, ฐาน.ตาราง, เจ้าภาพกรอก, ต้องมีก่อน, ใช้ในโมดูล, ต้องมีก่อน go-live, วิธีเข้าระบบ, หมายเหตุ,
#  ช่อง = [(ป้ายไทย, ชื่อช่อง, R/o, ค่าที่เลือกได้หรือรูปแบบ, ตัวอย่าง)])
S = [
 ("A01", "ผังองค์กรของโรงงาน", "A ฐาน", "Main.org_nodes", "HR + Special User", "—", "ทุกโมดูล (ขอบเขตสิทธิ์)", "ต้องมี", "ทีม Platform นำเข้า",
  "ชั้นบน (กลุ่ม · SPG) ทีมกลางตั้งให้ · โรงงานกรอกตั้งแต่ company ลงมา · ลำดับชั้นมาจาก 'หน่วยแม่' เท่านั้น เลขรหัสไม่ได้บอกชั้น",
  [("ประเภทหน่วย", "kind", "R", "org_kind", "section"), ("ชื่อหน่วย", "name", "R", "", "ฝ่ายผลิต 1"),
   ("รหัสหน่วย", "code", "o", "", "PD1"), ("ชื่อหน่วยแม่", "parent (ชื่อ)", "R", "ต้องตรงกับชื่อในชีทนี้", "โรงงาน A"),
   ("Cost center", "cost_center", "o", "ต้องมีในชีท A02", "4110"), ("ลำดับแสดง", "sort_order", "o", "ตัวเลข", "1")]),
 ("A02", "Cost center", "A ฐาน", "Main.cost_centers", "บัญชี", "—", "KPI · ขอบเขตสิทธิ์ · ต้นทุนซ่อม", "ต้องมี", "ทีม Platform นำเข้า", "",
  [("รหัส CC", "code", "R", "", "4110"), ("ชื่อ", "name", "o", "", "PD1 - Welding"), ("ส่วนงาน", "section", "o", "", "ฝ่ายผลิต 1"),
   ("บริษัท", "company", "o", "", ""), ("รหัสโรงงาน", "plant_code", "o", "", "")]),
 ("A03", "ปฏิทินบริษัท (ทั้งปี)", "A ฐาน", "Main.company_calendar", "HR", "—", "แผนผลิต · คัมบัง · LPA · OT", "ต้องมี", "ทีม Platform นำเข้า",
  "กรอกทุกวันของปี · working = วันทำงาน · ot15 / ot2 = วันหยุดที่มาทำ OT · shutdown75 = หยุดตามมาตรา 75",
  [("วันที่", "work_date", "R", "YYYY-MM-DD", "2027-01-04"), ("ประเภทวัน", "day_type", "R", "day_type", "working"), ("หมายเหตุ", "note", "o", "", "")]),
 ("A04", "ไลน์ผลิต + หน่วยสนับสนุน", "A ฐาน", "Main.production_lines", "Special User + หัวหน้าส่วน", "A01 · A02", "ทุกโมดูล", "ต้องมี", "หน้า ตั้งค่าผังไลน์",
  "ไลน์ลูกใส่ชื่อไลน์แม่ · QA/STORE/MTN ลงเป็น support · ชื่อไลน์คือคีย์ที่ทุกโมดูลใช้จับคู่ — ตั้งแล้วอย่าเปลี่ยน",
  [("ชื่อไลน์", "name", "R", "ห้ามซ้ำ", "LINE A"), ("ไลน์แม่", "parent_line_name", "o", "ชื่อในชีทนี้", ""),
   ("ส่วนงาน", "section", "R", "ชื่อในชีท A01", "ฝ่ายผลิต 1"), ("ชนิดหน่วย", "unit_kind", "R", "unit_kind", "production"),
   ("ประเภทไลน์", "line_type", "o", "line_type", "welding_assembly"), ("การไหลงาน", "flow_mode", "o", "flow_mode", "one_piece_flow"),
   ("จำนวนเครื่องหลักขนาน", "parallel_stations", "o", "ตัวเลข ≥1", ""), ("คนมาตรฐาน กะเช้า", "std_day_shift", "R", "ตัวเลข", "12"),
   ("คนมาตรฐาน กะดึก", "std_night_shift", "o", "ตัวเลข", "10"), ("Cost center", "cost_center", "o", "ชีท A02", "4110"),
   ("หัวหน้าไลน์", "head_name", "o", "", "")]),
 ("A05", "เวลาพักตามนโยบาย", "A ฐาน", "DR.break_policies + break_line_rules", "หัวหน้าส่วน + HR", "A04", "OEE (ฐานเวลา) · แผนผลิต", "ต้องมี", "ทีม Platform นำเข้า",
  "anchor=clock ต้องใส่เวลาเริ่ม · anchor=shift_end ต้องใส่ offset นาทีก่อนเลิกกะ · ไลน์ที่พักไม่เท่านโยบาย ใส่ในคอลัมน์ 'ไลน์ที่ยกเว้น'",
  [("ชื่อช่วงพัก", "name_th", "R", "", "พักกลางวัน"), ("กะ", "shift", "R", "shift", "day"), ("ยึดเวลาแบบ", "anchor", "R", "anchor", "clock"),
   ("เวลาเริ่ม", "start_time", "o", "HH:MM", "12:00"), ("นาทีก่อนเลิกกะ", "offset_min", "o", "ตัวเลข", ""),
   ("นาที", "duration_min", "R", "ตัวเลข >0", "60"), ("ใช้กับงาน", "process_type", "R", "proc", "common"),
   ("ใช้เมื่อ", "ot_scope", "R", "ot_scope", "always"), ("ไลน์ที่ยกเว้น : นาที", "break_line_rules", "o", "LINE X:45; LINE Y:30", "")]),
 ("A06", "ตารางกะตั้งต้นต่อไลน์", "A ฐาน", "Main.shift_schedules", "หัวหน้าส่วน", "A04 · A03", "เช็คชื่อ · จัดคน · OT", "ต้องมี", "หน้า จัดกะ",
  "ไลน์ลูกได้กะตามไลน์แม่อัตโนมัติ ไม่ต้องกรอกซ้ำ · Team C = กะเช้าตลอด",
  [("ไลน์", "line (ชื่อ)", "R", "ชีท A04", "LINE A"), ("วันที่เริ่ม", "work_date", "R", "YYYY-MM-DD", "2027-01-04"),
   ("ทีมกะเช้า", "day_team", "R", "team", "A"), ("หมายเหตุ", "note", "o", "", "")]),

 ("B01", "ตำแหน่งงานที่ใช้ในโรงงาน", "B คน", "Main.positions (ทะเบียนกลาง)", "HR", "—", "ผังองค์กร · สิทธิ์เซ็น", "ต้องมี", "เทียบกับทะเบียนกลาง",
  "ทะเบียนตำแหน่งเป็นของกลางทั้งกลุ่ม — กรอกชื่อตำแหน่งที่โรงงานใช้ ทีมกลางจับคู่ให้ ตำแหน่งใหม่ต้องขออนุมัติ",
  [("ชื่อตำแหน่ง (ที่ใช้จริง)", "label_th", "R", "", "หัวหน้ากลุ่ม"), ("ระดับ", "level", "o", "", ""), ("เกรด", "grade_codes", "o", "", "")]),
 ("B02", "พนักงาน", "B คน", "Main.employees", "HR", "A01 · A04 · B01", "เช็คชื่อ · จัดคน · ทักษะ · OT", "ต้องมี", "ทีม Platform นำเข้า",
  "รูปถ่ายส่งแยก ตั้งชื่อไฟล์ = รหัสพนักงาน (JPG/PNG/HEIC · ไม่รับ GIF) · ช่างประจำไลน์ไม่ต้องใส่ไลน์ที่นี่ ไปกรอกชีท C02",
  [("รหัสพนักงาน", "employee_id_code", "R", "ห้ามซ้ำ", "100001"), ("ชื่อ-สกุล", "name", "R", "", "สมชาย ใจดี"),
   ("ตำแหน่ง", "position", "o", "ชีท B01", "พนักงานฝ่ายผลิต"), ("ส่วนงาน", "section", "R", "ชีท A01", "ฝ่ายผลิต 1"),
   ("ไลน์", "line (ชื่อ)", "o", "ชีท A04", "LINE A"), ("ทีม", "team", "o", "team", "A"),
   ("ประเภทพนักงาน", "staff_kind", "o", "staff_kind", "shopfloor"), ("วันเริ่มงาน", "start_date", "o", "YYYY-MM-DD", ""),
   ("เกรด", "grade", "o", "", "")]),
 ("B03", "บัญชีผู้ใช้ระบบ", "B คน", "auth.users + Main.profiles", "Special User + IT (SSO)", "B02 · A01 · A02", "ทุกโมดูล", "ต้องมี", "ทีม Platform สร้างบัญชี",
  "role = ชุดสิทธิ์ใช้ระบบ ไม่ใช่ตำแหน่งงาน · 'ส่วนงานบ้าน' = ขอบเขตที่แก้ข้อมูลได้ · ถ้าใช้ SSO อีเมลต้องตรงกับบัญชีบริษัท",
  [("อีเมล (login)", "email", "R", "ห้ามซ้ำ", "somchai@company.co.th"), ("รหัสพนักงาน", "employee_id_code", "R", "ชีท B02", "100001"),
   ("ชื่อที่แสดง", "full_name", "R", "", "สมชาย ใจดี"), ("ชุดสิทธิ์ (role)", "role", "R", "role", "leader"),
   ("ส่วนงานบ้าน", "section", "R", "ชีท A01", "ฝ่ายผลิต 1"), ("ไลน์", "line (ชื่อ)", "o", "ชีท A04", "LINE A"),
   ("CC ที่รับผิดชอบ", "resp_cost_centers", "o", "คั่นด้วย ;", "")]),
 ("B04", "ทักษะ (หัวข้อที่ประเมิน)", "B คน", "Main.skill_definitions", "หัวหน้าส่วน + HR", "A01", "Skills Matrix · จัดคนลงจุด", "ต้องมี", "ทีม Platform นำเข้า",
  "ใช้หัวข้อกลางก่อน เพิ่มใหม่เฉพาะที่โรงงานมีจริง",
  [("รหัสทักษะ", "name", "R", "ภาษาอังกฤษ ไม่มีช่องว่าง", "spot_welding"), ("ชื่อทักษะ", "label", "R", "", "เชื่อมจุด"),
   ("หมวด", "category", "o", "", ""), ("ใช้กับส่วนงาน", "scope_section", "o", "ชีท A01", "")]),
 ("B05", "จุดงาน + ทักษะที่ต้องใช้", "B คน", "Main.workstations + station_requirements", "Special User", "A04 · B04", "จัดคนลงจุด · 4M Man", "ต้องมี", "หน้า ตั้งค่าผังไลน์",
  "ตำแหน่งจุดบนผังไลน์ วางในหน้าจอเอง (ต้องมีรูปผังไลน์ — ดูชีท 'ไฟล์แนบ')",
  [("ไลน์", "line_name", "R", "ชีท A04", "LINE A"), ("ชื่อจุดงาน", "station_name", "R", "", "ST-01 เชื่อมจุด"),
   ("ทักษะที่ต้องใช้", "skill_name", "o", "ชีท B04", "spot_welding"), ("คะแนนขั้นต่ำ", "min_score", "o", "0–100", "50")]),
 ("B06", "คะแนนทักษะตั้งต้น", "B คน", "Main.employee_skills", "หัวหน้าส่วน", "B02 · B04", "Skills Matrix", "ต้องมี", "ทีม Platform นำเข้า",
  "นำเข้าครั้งเดียวตอนเริ่ม หลังจากนั้นระบบสะสม EXP จากงานจริง และขึ้นขั้นต้องมีคนอนุมัติ",
  [("รหัสพนักงาน", "employee_id_code", "R", "ชีท B02", "100001"), ("รหัสทักษะ", "skill_name", "R", "ชีท B04", "spot_welding"),
   ("คะแนน", "score", "R", "0–100 (ขั้น 25 / 50 / 75 / 100)", "50")]),
 ("B07", "PPE ที่บังคับ", "B คน", "Main.ppe_requirements", "Safety + หัวหน้าส่วน", "A01 · A04 · B05", "เช็คชื่อ (PPE ไม่ครบ = ลงจุดไม่ได้)", "ต้องมี", "ทีม Platform นำเข้า",
  "รายการ PPE เป็นทะเบียนกลาง 11 ชนิด · กำหนดได้ 4 ระดับ โรงงาน → ส่วนงาน → ไลน์ → จุดงาน",
  [("ระดับ", "scope_kind", "R", "ppe_scope", "line"), ("ชื่อ (ไลน์/ส่วนงาน/จุดงาน)", "scope_key", "R", "", "LINE A"),
   ("PPE", "item code", "R", "ppe_item", "safety_shoes"), ("บังคับ", "required", "R", "yn", "Y")]),

 ("C01", "เครื่องจักร / อุปกรณ์", "C เครื่องจักร", "DR.machines", "ซ่อมบำรุง", "A04", "เครื่องหยุด · MO · PM · OEE", "ต้องมี", "ทีม Platform นำเข้า",
  "เลขเครื่องเป็นคีย์จับคู่ทั้งระบบ — เขียนแบบเดียวทั้งโรงงาน (SW10 กับ SW-10 จะถูกยุบรวม แต่ชื่อย่อ/ทับศัพท์ระบบไม่เดา) · ของกลางที่หยุดแล้วไลน์หยุดทั้งไลน์ (คอนเวเยอร์/ลม) ใส่จำนวนเลนที่ครอบ",
  [("ไลน์", "line_name", "R", "ชีท A04", "LINE A"), ("เลขเครื่อง", "machine_no", "R", "ห้ามซ้ำในไลน์", "SW-01"),
   ("ชื่อเครื่อง", "machine_name", "o", "", "Spot Welder 01"), ("ชนิดสินทรัพย์", "equipment_kind", "R", "equip_kind", "machine"),
   ("ประเภทเครื่อง", "machine type (ชื่อ)", "o", "ทะเบียนกลาง", "Spot welding"), ("ใช้กับงาน", "process_type", "R", "proc", "welding_assembly"),
   ("ยี่ห้อ", "brand", "o", "", ""), ("ครอบกี่เลน", "affects_lanes", "o", "ตัวเลข ≥1", ""),
   ("หยุดแล้วไลน์หยุดทั้งไลน์", "stops_whole_line", "o", "yn", "N"), ("ชิ้นต่อรอบ", "pieces_per_cycle", "o", "ตัวเลข", ""),
   ("Shut height ต่ำสุด มม. (เพรส)", "shut_height_min_mm", "o", "ตัวเลข", ""), ("Shut height สูงสุด มม. (เพรส)", "shut_height_max_mm", "o", "ตัวเลข", "")]),
 ("C02", "ทีมช่าง + ช่างประจำไลน์", "C เครื่องจักร", "DR.mtn_teams · mtn_technicians · Main.line_technicians", "ซ่อมบำรุง", "A01 · B02 · A04", "MO · PM · KPI ช่าง", "ต้องมี", "ทีม Platform นำเข้า",
  "ทีม AM = ผลิตตรวจเอง (kind=am) · ช่างประจำไลน์กรอกที่นี่ ห้ามไปแก้ไลน์ในชีทพนักงาน",
  [("รหัสทีม", "key", "R", "", "mtn"), ("ชื่อทีม", "label", "R", "", "MTN"), ("ชนิดทีม", "kind", "o", "mtn_kind", "pm"),
   ("รหัสเลขใบ MO", "mo_code", "o", "", "MT"), ("รหัสพนักงานช่าง", "employee_id_code", "o", "ชีท B02", ""),
   ("ไลน์ที่ประจำ", "line (ชื่อ)", "o", "ชีท A04", "")]),
 ("C03", "ประเภทเครื่องหยุด (Downtime)", "C เครื่องจักร", "DR.dr_downtime_types", "ผลิต + ซ่อมบำรุง", "—", "บันทึกเครื่องหยุด · OEE · พาเรโต", "ต้องมี", "ทีม Platform นำเข้า",
  "เริ่มจากรายการกลาง แล้วเพิ่มเฉพาะที่โรงงานมีจริง · ห้ามมีแต่ 'อื่นๆ' — จอวิเคราะห์ชี้เป้าไม่ได้",
  [("ชื่อ", "name_th", "R", "", "เปลี่ยนรุ่น"), ("หมวด", "category", "R", "dt_cat", "planned"), ("ใช้กับงาน", "process_type", "o", "proc", "common"),
   ("เป็นเครื่องเสีย", "is_machine_breakdown", "o", "yn", "N"), ("Six big loss", "six_big_loss", "o", "", ""),
   ("เพดานนาทีตามแผน", "planned_cap_min", "o", "0–1440", "")]),
 ("C04", "อาการเสีย + ประเภทงานซ่อม", "C เครื่องจักร", "DR.mtn_problem_types · mtn_repair_types", "ซ่อมบำรุง", "C02", "ใบแจ้งซ่อม MO · พาเรโต", "ต้องมี", "ทีม Platform นำเข้า",
  "ทุกทีมต้องมีอาการในทะเบียน ไม่งั้นเลือกได้แค่ 'อื่นๆ'",
  [("ทีม", "team", "R", "ชีท C02", "mtn"), ("กลุ่มอาการ", "group_name", "o", "", "ไฟฟ้า"), ("อาการ", "characteristic", "R", "", "มอเตอร์ไม่หมุน"),
   ("รายละเอียด", "detail", "o", "", ""), ("ประเภทงานซ่อม (ถ้าเป็นแถวงานซ่อม)", "repair type name", "o", "", ""), ("Prefix", "prefix", "o", "", "")]),
 ("C05", "อะไหล่ (ใช้ไฟล์นำเข้าเดิม)", "C เครื่องจักร", "DR.mtn_spare_parts", "ซ่อมบำรุง", "C02", "เบิกอะไหล่ใน MO · ต้นทุนซ่อม", "ก่อนใช้ MO", "หน้า อะไหล่ → นำเข้า Excel",
  "หัวคอลัมน์ตรงกับหน้านำเข้าอะไหล่ (src/utils/spareImport.js) — นำเข้าได้ทันที · 'คงเหลือ' = ยอดตั้งต้นวันขึ้นระบบ",
  [("รหัส", "รหัส", "o", "", "SP-001"), ("ชื่ออะไหล่", "ชื่ออะไหล่", "R", "", "โซลินอยด์วาล์ว"), ("หน่วย", "หน่วย", "o", "", "ชิ้น"),
   ("ทีม", "ทีม", "o", "ชีท C02", "MTN"), ("MAT SAP", "MAT SAP", "o", "", ""), ("Part no.", "Part no.", "o", "", ""),
   ("ผู้ขาย", "ผู้ขาย", "o", "", ""), ("หมวด", "หมวด", "o", "", ""), ("ชั้นวาง", "ชั้นวาง", "o", "", "A-01-1"),
   ("คงเหลือ", "คงเหลือ", "o", "ตัวเลข", "5"), ("ขั้นต่ำ", "ขั้นต่ำ", "o", "ตัวเลข", "2"), ("สูงสุด", "สูงสุด", "o", "ตัวเลข", "10"),
   ("ราคา", "ราคา", "o", "บาท", ""), ("Leadtime", "Leadtime", "o", "วัน", ""), ("ใช้กับ", "ใช้กับ", "o", "", ""), ("หมายเหตุ", "หมายเหตุ", "o", "", "")]),
 ("C06", "แม่พิมพ์ (ชุด + ราย OP)", "C เครื่องจักร", "DR.die_sets + equipment_die", "Die MTN", "A04 · D02", "PM แม่พิมพ์ · เวลาเปลี่ยนรุ่น · แผนผลิต", "ก่อนใช้ PM แม่พิมพ์", "ทีม Platform นำเข้า",
  "1 แถว = 1 OP · ชุดเดียวกันใส่รหัสชุดเดียวกัน · เลขแม่พิมพ์รูปแบบ D-0000 · ไม่รู้ความสูงให้เว้นว่าง (ห้ามใส่ 0)",
  [("รหัสชุด", "set_code", "R", "", ""), ("MAT สินค้า", "mat_no", "o", "ชีท D02", ""), ("Part no.", "part_no", "o", "", ""),
   ("ชื่อพาร์ท", "part_name", "o", "", ""), ("ไลน์", "line_name", "o", "ชีท A04", ""), ("ชิ้นต่อจังหวะ", "pieces_per_stroke", "o", "ตัวเลข", "1"),
   ("เลขแม่พิมพ์", "die_no", "o", "D-0000", "D-0001"), ("OP ที่", "op_seq", "o", "ตัวเลข", "10"), ("ชื่อ OP", "op_name", "o", "", ""),
   ("ตัน", "tonnage_ton", "o", "ตัวเลข", ""), ("ความสูงแม่พิมพ์ มม.", "die_height_mm", "o", "ตัวเลข", ""),
   ("shot สะสม", "shot_total", "o", "ตัวเลข", ""), ("เพดานลับคม", "regrind_limit", "o", "ตัวเลข", ""), ("ป้อนแบบ", "feed_type", "o", "feed", "")]),
 ("C07", "จิ๊ก", "C เครื่องจักร", "DR.jigs", "JIG MTN", "A04 · C01", "PM จิ๊ก · Poka-Yoke", "ก่อนใช้ PM จิ๊ก", "ทีม Platform นำเข้า", "",
  [("เลขจิ๊ก", "jig_no", "R", "", ""), ("ชื่อ", "name", "R", "", ""), ("กระบวนการ", "process", "o", "", ""), ("Part no.", "part_no", "o", "", ""),
   ("ชื่อพาร์ท", "part_name", "o", "", ""), ("ไลน์", "line_name", "o", "ชีท A04", ""), ("เลขเครื่อง", "machine_no", "o", "ชีท C01", "")]),
 ("C08", "แผน PM / AM + จุดตรวจ", "C เครื่องจักร", "DR.checklists · pm_plans · jig_checkpoints", "ซ่อมบำรุง + ผลิต (AM)", "C01 · C02", "PM · AM ต้นกะ · แผนผลิตเผื่อหยุด", "ก่อนใช้ PM", "ทีม Platform นำเข้า",
  "1 แถว = 1 จุดตรวจ · ใบเดียวกันใส่ชื่อใบเดียวกัน · AM ที่ต้องตรวจทุกวันผลิต ใช้รอบ run_day (ไม่มีวันปฏิทิน) · วันครบกำหนดระบบคิดเอง",
  [("เลขเครื่อง", "machine_no", "R", "ชีท C01", "SW-01"), ("ทีมเจ้าของ", "department", "R", "chk_dept", "maintenance"),
   ("ชื่อใบตรวจ", "name", "R", "", "PM รายเดือน SW-01"), ("ความถี่", "frequency", "o", "freq", "monthly"),
   ("นับรอบแบบ", "cycle_basis", "R", "cycle", "calendar"), ("ทุกกี่วัน", "interval_days", "o", "ตัวเลข", "30"),
   ("ตัวนับการใช้", "usage_metric", "o", "", ""), ("เกณฑ์การใช้", "usage_threshold", "o", "ตัวเลข", ""),
   ("ชั่วโมงที่ใช้ทำ PM", "pm_duration_hours", "o", "ตัวเลข", "2"), ("จุดตรวจ", "checkpoint name", "R", "", "แรงดันลม"),
   ("วิธีตรวจ", "checking_method", "o", "", ""), ("ค่าต่ำสุด", "lsl", "o", "ตัวเลข", ""), ("ค่าสูงสุด", "usl", "o", "ตัวเลข", ""), ("หน่วย", "unit", "o", "", "bar")]),

 ("D01", "ลูกค้า + Ship-to + ผู้ขาย", "D สินค้า/โลจิสติกส์", "DR.customers · ship_to_plants · suppliers", "Sales/Planner + จัดซื้อ", "—", "Planner · ส่งของ · BOM", "ต้องมี", "ทีม Platform นำเข้า",
  "ลูกค้ากับผู้ขายเป็นทะเบียนที่จับคู่ด้วย 'ข้อความ' — สะกดให้ตรงกันทุกชีท",
  [("ชนิด", "kind", "R", "ลูกค้า / ship-to / ผู้ขาย", "ลูกค้า"), ("รหัส", "code", "R", "", "CUST01"), ("ชื่อ", "name", "R", "", ""),
   ("ลูกค้าของ ship-to", "customer_name", "o", "", ""), ("ชื่อเรียกอื่น", "aliases", "o", "คั่นด้วย ;", ""), ("Lead time วัน (ผู้ขาย)", "lead_time_days", "o", "ตัวเลข", "")]),
 ("D02", "สินค้าที่ผลิต (ใช้ไฟล์นำเข้าเดิม)", "D สินค้า/โลจิสติกส์", "DR.dr_products", "PE + Planner", "A04 · D01", "ใบผลิต · OEE · แผนผลิต · คัมบัง", "ต้องมี", "หน้า ทะเบียนสินค้า → นำเข้า CSV",
  "หัวคอลัมน์ตรงกับหน้านำเข้าสินค้า · CT = วินาทีต่อ 1 จังหวะ (งานคู่ RH/LH ปั๊มทีเดียวได้ 2 ชิ้น) · คู่ RH/LH และขั้น OP ตั้งต่อในหน้าจอ",
  [("ชื่อสินค้า", "name", "R", "", "REINF FRT RH"), ("รหัส", "code", "o", "", ""), ("MAT", "mat_no", "R", "ห้ามซ้ำ", ""),
   ("Part no. ลูกค้า", "p_no", "o", "", ""), ("ลูกค้า", "customer", "o", "ชีท D01", ""), ("ไลน์", "line_name", "R", "ชีท A04", "LINE A"),
   ("CT วินาที", "cycle_time_sec", "R", "ตัวเลข >0", "45"), ("เป้าต่อกะ", "target_per_shift", "o", "ตัวเลข", "800"),
   ("ใช้กับงาน", "process_type", "R", "proc", "welding_assembly"), ("ชิ้นต่อคัมบัง", "qty_per_kanban", "o", "ตัวเลข", "20")]),
 ("D03", "พาร์ท / วัตถุดิบ (ใช้ไฟล์นำเข้าเดิม)", "D สินค้า/โลจิสติกส์", "DR.parts_master", "Planner + สโตร์", "D01", "BOM · สโตร์ · เบิกเข้าไลน์", "ต้องมี", "หน้า ทะเบียนสินค้า → นำเข้า CSV พาร์ท",
  "หัวคอลัมน์ตรงกับหน้านำเข้าพาร์ท",
  [("MAT", "mat_no", "R", "ห้ามซ้ำ", ""), ("ชื่อพาร์ท", "part_name", "R", "", ""), ("Part no.", "part_no", "o", "", ""), ("หน่วย", "uom", "o", "", "EA"),
   ("ชิ้นต่อบรรจุ", "qty_per_pkg", "o", "ตัวเลข", ""), ("ผู้ขาย", "supplier", "o", "ชีท D01", ""), ("หมายเหตุ", "note", "o", "", ""),
   ("ต้นทุนวัตถุดิบ", "material_cost", "o", "บาท", ""), ("ต้นทุนมาตรฐาน", "standard_cost", "o", "บาท", "")]),
 ("D04", "BOM", "D สินค้า/โลจิสติกส์", "DR.bom_items", "PE", "D02 · D03", "ตัดลูกตอนปิดใบผลิต · แผนผลิต", "ก่อนใช้สโตร์/backflush", "ทีม Platform นำเข้า",
  "1 แถว = ลูก 1 ตัวของแม่ 1 ตัว · ลูก/หลานใส่ MAT แม่ของมันเอง ไม่ต้องทำใบแยก · ขั้น OP ตาม PFC",
  [("MAT แม่", "parent_mat", "R", "ชีท D02/D03", ""), ("MAT ลูก", "mat_no", "R", "ชีท D02/D03", ""), ("ชื่อลูก", "part_name", "R", "", ""),
   ("จำนวนต่อแม่ 1 ชิ้น", "qty_per_unit", "R", "ตัวเลข", "2"), ("หน่วย", "uom", "o", "", "EA"), ("ใส่ที่ OP", "op_no", "o", "", ""),
   ("ที่เก็บ", "storage_location", "o", "ชีท D06", "")]),
 ("D05", "คัมบัง + Min/Max หน้าไลน์", "D สินค้า/โลจิสติกส์", "DR.kanban_standards · line_part_levels", "Planner + สโตร์", "D02 · A04", "คัมบัง · เบิกเข้าไลน์ · Heijunka", "ก่อนใช้คัมบัง", "ทีม Platform นำเข้า",
  "ไม่ใช้ล็อตให้เว้นว่าง (lot ต้อง ≥2)",
  [("MAT", "mat_no", "R", "ชีท D02/D03", ""), ("ชิ้นต่อคัมบัง", "qty_per_kanban", "o", "ตัวเลข", ""), ("ขนาดล็อต", "lot_size", "o", "≥2", ""),
   ("โหมดล็อต", "lot_mode", "o", "lot_mode", ""), ("ไลน์ (ของหน้าไลน์)", "line_name", "o", "ชีท A04", ""),
   ("Min หน้าไลน์", "min_qty", "o", "ตัวเลข", ""), ("Max หน้าไลน์", "max_qty", "o", "ตัวเลข", ""), ("จุดสั่งเติม", "reorder_qty", "o", "ตัวเลข", "")]),
 ("D06", "ที่เก็บ (SLoc) + บรรจุภัณฑ์ + จับคู่เลขลูกค้า", "D สินค้า/โลจิสติกส์", "DR.storage_locations · product_packaging · edi_part_map", "สโตร์ + Sales", "A04 · D02 · D01", "สโตร์ · EDI ลูกค้า", "ก่อนใช้สโตร์/EDI", "ทีม Platform นำเข้า",
  "รหัสที่เก็บรูปแบบ ตัวอักษร 1–3 ตัว + เลข 3 หลัก (เช่น P411) ตรงกับ SAP",
  [("ชนิดแถว", "kind", "R", "ที่เก็บ / บรรจุภัณฑ์ / จับคู่ EDI", "ที่เก็บ"), ("รหัส", "code", "R", "", "P411"), ("ชื่อ", "name", "o", "", ""),
   ("ไลน์ที่ใช้ที่เก็บนี้", "line_names", "o", "คั่นด้วย ;", ""), ("MAT", "mat_no", "o", "ชีท D02", ""),
   ("ชิ้นต่อบรรจุภัณฑ์", "pcs_per_pkg", "o", "ตัวเลข", ""), ("Ship-to", "ship_to", "o", "ชีท D01", ""), ("เลขพาร์ทลูกค้า", "customer_part_no", "o", "", "")]),

 ("E01", "ประเภทของเสีย", "E คุณภาพ", "DR.dr_defect_types", "QA + ผลิต", "—", "บันทึกของเสีย · %Q · ถังเหลือง/แดง", "ต้องมี", "ทีม Platform นำเข้า", "",
  [("ชื่อ", "name_th", "R", "", "รอยเชื่อมไม่ติด"), ("ใช้กับงาน", "process_type", "o", "proc", "welding_assembly"),
   ("Six big loss", "six_big_loss", "o", "", ""), ("ไม่นับใน %Q", "excl_from_q", "o", "yn", "N")]),
 ("E02", "เป้า OEE (A × P × Q)", "E คุณภาพ", "Main.oee_targets", "ผู้จัดการโรงงาน", "A04", "OEE · OBEYA", "ต้องมี", "ทีม Platform นำเข้า",
  "เป้า OEE ห้ามตั้งตรง — ระบบคิดจาก A × P × Q",
  [("กลุ่ม/ไลน์", "group_name", "R", "", ""), ("เป้า A %", "target_a", "R", "ตัวเลข", ""), ("เป้า P %", "target_p", "R", "ตัวเลข", ""),
   ("เป้า Q %", "target_q", "R", "ตัวเลข", "")]),
 ("E03", "คำถาม LPA", "E คุณภาพ", "Main.lpa_questions", "QA", "A04", "LPA", "ก่อนใช้ LPA", "ทีม Platform นำเข้า", "",
  [("หมวด", "category", "R", "", ""), ("ลำดับ", "seq", "o", "ตัวเลข", "1"), ("คำถาม", "question", "R", "", ""),
   ("เฉพาะไลน์ (ว่าง = ทุกไลน์)", "line_name", "o", "ชีท A04", "")]),
]

LIST_REF = {}
GROUPS = {"A": "A ฐาน (องค์กร · ไลน์ · เวลา)", "B": "B คน", "C": "C เครื่องจักร · ซ่อมบำรุง", "D": "D สินค้า · โลจิสติกส์", "E": "E คุณภาพ"}


def cell(ws, r, c, v, bold=False, color="000000", fill=None, sz=10, wrap=True, italic=False, align=None):
    x = ws.cell(r, c, v)
    x.font = Font(name=F, bold=bold, color=color, size=sz, italic=italic)
    x.alignment = Alignment(wrap_text=wrap, vertical="center", horizontal=align)
    if fill:
        x.fill = PatternFill("solid", fgColor=fill)
    x.border = BOX
    return x


def build():
    wb = Workbook()
    wl = wb.create_sheet("_lists")
    LIST_REF.clear()
    for k, (key, vals) in enumerate(V.items()):
        col = L(k + 1)
        wl.cell(1, k + 1, key)
        for i, v in enumerate(vals):
            wl.cell(i + 2, k + 1, v)
        LIST_REF[key] = f"_lists!${col}$2:${col}${len(vals) + 1}"
    wl.sheet_state = "hidden"
    ws = wb.active; ws.title = "README"
    ws.column_dimensions["A"].width = 120
    lines = [
        ("เทมเพลตข้อมูลตั้งต้น สำหรับขึ้นระบบ ESM ต่อโรงงาน", 14, True, GREEN),
        ("ร่าง 3 ธ.ค. 2569 · 1 ไฟล์ต่อ 1 โรงงาน · Special User ของโรงงานเป็นเจ้าภาพรวบรวม", 10, False, "555555"),
        ("", 10, False, "000000"),
        ("วิธีใช้", 12, True, GREEN_D),
        ("1. กรอกชื่อบริษัท/โรงงานในชีท 'ลำดับการเตรียม' ช่องบนสุด", 10, False, "000000"),
        ("2. กรอกตามลำดับรหัสชีท A → B → C → D → E เพราะชีทหลังอ้างชื่อจากชีทก่อน (เช่น ชื่อไลน์ในชีท A04)", 10, False, "000000"),
        ("3. แต่ละชีท: แถว 'ช่อง' = ชื่อช่องในระบบ · 'ต้องกรอก' R = บังคับ · แถวสีเทา = ตัวอย่าง ลบหรือข้ามได้ · กรอกตั้งแต่แถวสีครีม", 10, False, "000000"),
        ("4. ช่องที่มีรายการให้เลือก (dropdown) ต้องใช้ค่าในรายการเท่านั้น — ค่าเหล่านี้มาจากกติกาของฐานข้อมูลจริง", 10, False, "000000"),
        ("5. ชื่อที่อ้างข้ามชีท (ไลน์ · ส่วนงาน · MAT · เลขเครื่อง · ลูกค้า) ต้องสะกดเหมือนกันทุกชีท — ระบบจับคู่ด้วยข้อความ", 10, False, "000000"),
        ("6. ไฟล์แนบที่ไม่ได้อยู่ใน Excel (รูปพนักงาน · รูปผังไลน์ · ลายเซ็น) ดูชีท 'ไฟล์แนบ'", 10, False, "000000"),
        ("", 10, False, "000000"),
        ("ที่มาของเทมเพลต", 12, True, GREEN_D),
        ("ชื่อช่องและค่าที่เลือกได้ตรวจจากฐานข้อมูลจริงของ ESM ทั้ง 2 ฐาน (3 ธ.ค. 2569) · ชีท C05 / D02 / D03 ใช้หัวคอลัมน์เดียวกับหน้านำเข้าที่มีอยู่ในระบบ จึงนำเข้าได้ทันที", 10, False, "000000"),
        ("ช่องที่ระบบคิดเองหรือตั้งในหน้าจอ (ตำแหน่งบนผัง · วันครบกำหนด PM · ประวัติผู้แก้) ไม่อยู่ในเทมเพลต", 10, False, "000000"),
        ("", 10, False, "000000"),
        ("ข้อจำกัดที่ต้องรู้", 12, True, ORANGE),
        ("• ระบบยังไม่มีช่อง 'บริษัท' (company_id) ในตาราง — ต้องทำงานฐานรากเรื่องแยกข้อมูลต่อบริษัทให้เสร็จก่อนนำเข้าโรงงานที่ 2", 10, False, "000000"),
        ("• ค่าตัวอย่างในแถวสีเทาเป็นตัวอย่างรูปแบบเท่านั้น ไม่ใช่ข้อมูลจริงของโรงงานใด", 10, False, "000000"),
    ]
    for i, (t, sz, b, c) in enumerate(lines):
        x = ws.cell(i + 1, 1, t); x.font = Font(name=F, size=sz, bold=b, color=c); x.alignment = Alignment(wrap_text=True)

    # ลำดับการเตรียม
    wo = wb.create_sheet("ลำดับการเตรียม")
    cell(wo, 1, 1, "บริษัท / โรงงาน:", bold=True, color=GREEN_D)
    cell(wo, 1, 2, "", fill=INPUT)
    wo.merge_cells("B1:D1")
    cell(wo, 2, 1, "Special User:", bold=True, color=GREEN_D); cell(wo, 2, 2, "", fill=INPUT); wo.merge_cells("B2:D2")
    heads = ["รหัส", "ชีท", "กลุ่ม", "เจ้าภาพกรอก", "ต้องมีก่อน", "ใช้ในโมดูล", "ก่อน go-live", "เข้าระบบโดย", "สถานะ", "กำหนดส่ง", "จำนวนแถว", "หมายเหตุ"]
    for j, h in enumerate(heads):
        cell(wo, 4, j + 1, h, bold=True, color="FFFFFF", fill=GREEN_D, align="center")
    dv_status = DataValidation(type="list", formula1='"ยังไม่เริ่ม,กำลังกรอก,ส่งแล้ว,ตรวจผ่าน,นำเข้าแล้ว"', allow_blank=True)
    wo.add_data_validation(dv_status)
    for i, sp in enumerate(S):
        code, name, grp, tbl, owner, dep, used, gl, how, note, fields = sp
        r = 5 + i
        vals = [code, name, GROUPS[code[0]], owner, dep, used, gl, how, "ยังไม่เริ่ม", "", f"=MAX(0,COUNTA('{code}'!A9:A{8 + INPUT_ROWS}))", ""]
        for j, v in enumerate(vals):
            c = cell(wo, r, j + 1, v, bold=(j == 0), color=(ORANGE if (j == 6 and v == "ต้องมี") else "000000"),
                     fill=(INPUT if j in (8, 9, 11) else (TINT if i % 2 else None)))
            if j == 1:
                # ลิงก์ภายในไฟล์ (location) — ไม่ใช่ลิงก์ภายนอก
                c.hyperlink = Hyperlink(ref=c.coordinate, location=f"'{code}'!A1", display=name)
                c.font = Font(name=F, size=10, color=GREEN, underline="single")
        dv_status.add(f"I{r}")
    for col, w in zip("ABCDEFGHIJKL", (7, 30, 22, 20, 14, 28, 16, 26, 13, 12, 10, 24)):
        wo.column_dimensions[col].width = w
    wo.freeze_panes = "C5"

    # ไฟล์แนบ
    wa = wb.create_sheet("ไฟล์แนบ")
    for j, h in enumerate(["ไฟล์", "ใช้ทำอะไร", "รูปแบบ", "ตั้งชื่อไฟล์", "เจ้าภาพ"]):
        cell(wa, 1, j + 1, h, bold=True, color="FFFFFF", fill=GREEN_D)
    att = [("รูปถ่ายพนักงาน", "เช็คชื่อ · ผังจัดคน", "JPG / PNG / HEIC · ไม่รับ GIF · ระบบครอปและบีบให้เอง", "รหัสพนักงาน.jpg", "HR"),
           ("รูปผังไลน์ (layout) รายไลน์", "วางจุดงาน · ผังจัดคน", "JPG/WebP (ไม่ใช้ PNG — ไฟล์ใหญ่)", "ชื่อไลน์.jpg", "Special User"),
           ("รูปผังโรงงานรวม", "ผังรวมโรงงาน · Andon", "JPG/WebP", "plant_layout.jpg", "Special User"),
           ("ลายเซ็นผู้อนุมัติ", "เซ็นใบงาน (4M · MO · ใบปัญหา)", "PNG พื้นใส", "รหัสพนักงาน_sign.png", "ผู้อนุมัติแต่ละคน"),
           ("เลขฟอร์ม + Rev ของบริษัท", "ฟอร์มที่พิมพ์จากระบบ (ทะเบียน /doc-forms 91 ฟอร์ม)", "ตามชีท 'เลขฟอร์มบริษัท'", "—", "Document control"),
           ("โลโก้บริษัท", "หัวฟอร์มที่พิมพ์", "PNG", "logo.png", "Document control")]
    for i, row in enumerate(att):
        for j, v in enumerate(row):
            cell(wa, i + 2, j + 1, v, fill=(TINT if i % 2 else None))
    for col, w in zip("ABCDE", (26, 36, 40, 24, 20)):
        wa.column_dimensions[col].width = w

    # ชีทราย master
    def build_sheet(sp):
        code, name, grp, tbl, owner, dep, used, gl, how, note, fields = sp
        w = wb.create_sheet(code)
        n = len(fields)
        cell(w, 1, 1, f"{code} · {name}", bold=True, color=GREEN, sz=13)
        w.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max(n, 4))
        meta = f"ตารางในระบบ: {tbl}  ·  เจ้าภาพ: {owner}  ·  ต้องมีก่อน: {dep}  ·  เข้าระบบโดย: {how}"
        cell(w, 2, 1, meta, color="555555", sz=9)
        w.merge_cells(start_row=2, start_column=1, end_row=2, end_column=max(n, 4))
        cell(w, 3, 1, note or "", color=ORANGE, sz=9)
        w.merge_cells(start_row=3, start_column=1, end_row=3, end_column=max(n, 4))
        w.row_dimensions[3].height = 30 if note else 14
        labels = ["หัวข้อ", "ช่อง (ในระบบ)", "ต้องกรอก", "ค่าที่เลือกได้ / รูปแบบ", "ตัวอย่าง"]
        for j, (lab, fld, req, allow, ex) in enumerate(fields):
            c = j + 1
            cell(w, 4, c, lab, bold=True, color="FFFFFF", fill=GREEN_D, align="center")
            cell(w, 5, c, fld, color="555555", sz=9, fill=TINT, align="center")
            cell(w, 6, c, "R" if req == "R" else "", bold=True, color=ORANGE, fill=TINT, align="center")
            allow_txt = ", ".join(V[allow]) if allow in V else allow
            cell(w, 7, c, allow_txt, color="555555", sz=8, fill=TINT)
            cell(w, 8, c, ex, italic=True, color="777777", fill=EXF)
            for r in range(9, 9 + INPUT_ROWS):
                x = w.cell(r, c); x.fill = PatternFill("solid", fgColor=INPUT); x.border = BOX; x.font = Font(name=F, size=10)
            if allow in V:
                # อ้างช่วงในชีทซ่อน _lists — ห้ามใส่รายการตรงในสูตร (Excel รับไม่เกิน 255 ตัวอักษร เกิน = ต้อง Repair)
                dv = DataValidation(type="list", formula1=LIST_REF[allow], allow_blank=True,
                                    showErrorMessage=True, error="เลือกจากรายการเท่านั้น")
                w.add_data_validation(dv)
                dv.add(f"{L(c)}9:{L(c)}{8 + INPUT_ROWS}")
            w.column_dimensions[L(c)].width = max(14, min(30, len(lab) + 6))
        for r, h in ((4, "หัวข้อ"), ):
            pass
        w.row_dimensions[4].height = 32; w.row_dimensions[7].height = 42
        # ป้ายแถวด้านซ้ายไม่ใส่ (คอลัมน์ A เป็นข้อมูล) — แต่ใส่ comment ที่ A5–A8 ผ่าน title ในแถว 2 แทน
        w.freeze_panes = "A9"
        return w


    for sp in S:
        build_sheet(sp)

    # เลขฟอร์มบริษัท — ทะเบียน doc_forms ที่ active (ชื่อจากฐานจริง 3 ธ.ค.)
    DOCS = [("daily_production_report", "DAILY PRODUCTION REPORT (ใบรายงานการผลิตประจำกะ)"), ("changing_point", "ใบบันทึกการเปลี่ยนแปลง (Changing Point Control Record)"),
            ("mo_report", "ใบแจ้งซ่อม / Work Order (MO)"), ("mo_report_mtn", "ใบสั่งงานซ่อมบำรุง / Maintenance Order (MTN/PRODUCTION)"),
            ("prod_problem_report", "ใบรายงานปัญหาการผลิต"), ("qbin_yellow", "เอกสารบันทึกรายการชิ้นงานต้องสงสัย (ถังสีเหลือง)"),
            ("qbin_red", "เอกสารบันทึกรายการชิ้นงานเสีย (ถังสีแดง)"), ("scrap_report", "ใบรายงานของเสีย (SCRAP REPORT)"),
            ("lpa_plan", "Layer Process Audit Plan"), ("lpa_report", "Layer Process Audit Report"), ("pe_pfc", "ผังกระบวนการผลิต (Process Flow Chart)"),
            ("pe_fmea", "Process FMEA"), ("pe_cp", "Control Plan"), ("ojt", "ใบแจ้งการอบรมสอนงานโดยหัวหน้างาน (OJT)"),
            ("individual_skill", "ใบประเมินทักษะความสามารถของพนักงาน (รายบุคคล)"), ("multi_skill", "MULTI SKILL OF OPERATORS"),
            ("ot_booking", "ใบจองรถ OT"), ("attendance_record", "ใบบันทึกการมาทำงาน"), ("morning_meeting", "ใบสรุปประชุมแถวเช้า"),
            ("pm_jig", "ใบตรวจ PM JIG"), ("mtn_machine_history", "ใบบันทึกประวัติการซ่อมและการทำ PM MACHINE"), ("material_request", "แบบฟอร์มการขอเบิก/คืนสินค้าคงคลัง"),
            ("cqi15_event_log", "CQI-15 Event Log Sheet"), ("qa_inspection_sheet", "Inspection Data")]
    wd = wb.create_sheet("เลขฟอร์มบริษัท")
    cell(wd, 1, 1, "เลขฟอร์มของบริษัท — ฟอร์มหลักที่พิมพ์จากระบบ (ทะเบียนเต็ม 91 รายการ ปรับต่อได้ที่ /doc-forms)", bold=True, color=GREEN, sz=12)
    wd.merge_cells("A1:F1")
    for j, h in enumerate(["doc_key (ในระบบ)", "ชื่อฟอร์ม", "เลขฟอร์มของบริษัท", "Rev", "วันที่มีผล", "ใช้ฟอร์มนี้ไหม"]):
        cell(wd, 3, j + 1, h, bold=True, color="FFFFFF", fill=GREEN_D)
    dv_yn = DataValidation(type="list", formula1='"ใช้,ไม่ใช้,ใช้ฟอร์มบริษัทเอง"', allow_blank=True); wd.add_data_validation(dv_yn)
    for i, (k, t) in enumerate(DOCS):
        r = 4 + i
        cell(wd, r, 1, k, color="555555", sz=9); cell(wd, r, 2, t)
        for c in (3, 4, 5, 6):
            cell(wd, r, c, "", fill=INPUT)
        dv_yn.add(f"F{r}")
    for col, w in zip("ABCDEF", (24, 56, 22, 8, 14, 18)):
        wd.column_dimensions[col].width = w

    wb.save(OUT)
    print("saved", OUT, len(wb.sheetnames), "sheets")


if __name__ == "__main__":
    build()
