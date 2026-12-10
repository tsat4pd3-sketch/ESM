# 🏭 กิจกรรม Smart Factory (`/activity-smart` · act03)

> โหลดเฉพาะเมื่อแตะโมดูลนี้ · ยกจากเว็บ TSAT4 Activity "SMF" 2026-11-28 (loop smf01) · ข้อมูล MAIN ตาราง `act03_*` · เขียน = `act_smf:manage`

## โครงหน้า
- Sub Bar `?tab=` Dashboard / Edit Data / Setting · Detail Bar `?sec=` (ป้ายใน `src/pages/activitySmf/labels.js`)
- ตาราง/ฟอร์ม = ของกลาง 5S (`Table5s` · `FormModal` ใน `src/pages/activity5s/setting.jsx`) — ห้ามก๊อปแยก
- รอบ 1 (28/11): Setting กลยุทธ์ · โครงการ · ทีม · แผนงาน · รอบ 2: Edit Data ผลงานรายเดือน + Work Flow Automation

## 🗺️ Layout โรงงาน — หมุดจุดโปรเจคบนผัง (2026-12-05 · คำสั่ง user · user เลือก "ต่อยอดผังโรงงานเดิม")
- **Dashboard → Layout โรงงาน** (ส่วนแรก · `layout.jsx`): รูปผังรวมโรงงาน + กรอบไลน์ **ชุดเดียวกับ `/factory-map`** (`factory_map` / `factory_line_regions` · อ่านอย่างเดียว · ระบบพิกัด % เดียวกัน) + หมุดจุดโปรเจค
  · `/factory-map` มีปุ่ม "🏭 โปรเจค Smart Factory" พามาหน้านี้ (ไม่ได้วาดหมุดบนผังรวม — แท็บของผังรวมเป็นการระบายสีกรอบไลน์ หมุดไม่เข้าโครงนั้น)
- **ตาราง (MAIN · migration `20261205d_act03_site_action_main.sql`):**
  · `act03_site` จุดติดตั้ง รายปี · `project_code` = `act03_project.code` ของปีนั้น (จับคู่ด้วยข้อความ) · `x`/`y` = % ของรูปผัง (ว่างทั้งคู่ = ยังไม่วาง · CHECK คู่กัน) · สถานะ Plan/Install/Running/Hold · KPI ชื่อ/หน่วย/เป้า/ทิศทาง
  · `act03_site_kpi` ค่า KPI รายเดือน (PK จุด+เดือน · `upsert onConflict act_site,month`)
  · `act03_action` Action ของจุด · Done ต้องมี `done_on` (CHECK) · FK `on delete restrict` ⇒ ลบจุดที่มี Action ไม่ได้ (ลบ Action ก่อน)
- **หมุด** = วงกลม + ป้ายใต้ · **ไอคอน = โครงการ** (📈 oee · ⚡ energy · 📷 vision · 🔧 tpm/🔁 workflow ไม่มีหมุด) · **สี = สถานะ** ตัดสินที่ `pinState()` (`sites.js`) ที่เดียว:
  หยุด/KPI ล่าสุดไม่ถึงเป้า = แดง · Action เกินกำหนด = เหลือง · ใช้งานจริง = เขียว · ที่เหลือ = ฟ้า · ผิดปกติต้องมีเหตุผลเป็นข้อความเสมอ
- **วางหมุด** (`act_smf:manage`) — ⚠️ 06/12 ย้ายไป **Setting → Layout** แล้ว (Dashboard = ดู + คลิกเข้าอย่างเดียว · ดูหัวข้อ Std OEE ข้างล่าง) · จุดที่ยังไม่วาง = กล่อง "ยังไม่วางบนผัง" (ห้ามหายเงียบ) · ทะเบียนจุดเพิ่ม/แก้ที่ **Setting → จุดโปรเจค** (ไลน์ใช้ `LineSelect` ผ่านช่องชนิด `line` ของ `FormModal`)
- **กดหมุด = Dashboard ย่อย** (`?site=<id>` · `siteBoard.jsx`) สลับ `?view=monitor|action`:
  · Monitor = ข้อมูลจุด · KPI 12 เดือนเทียบเป้า (`kpiJudge` · ไม่มีเป้า/ค่า = เทา ห้ามเดาเขียว) · สรุป Action (`actionSummary` · ไม่มีงาน = "–" ไม่ใช่ 0%) · ทางลัด OEE สดของไลน์ (`/line-oee?line=`)
  · Action = เพิ่ม/แก้ไข/ลบ (checkWrite/checkWriteRows · ลบถามยืนยัน) · "เกินกำหนด" คิดสดจาก `getWorkDate()`
- เทส `src/pages/activitySmf/__tests__/sites.test.mjs`

## 📈 จุดโปรเจค OEE รายไลน์ — 5 ตัวชี้วัดของบริษัท (2026-12-06 · คำสั่ง user · loop smf01)
"oee ที่สร้างหน้า คือ เอา PD1 ก่อน · 1 ไลน์ Stamping 800Ton เครื่องจักร 5 โรบอท 7 รองรับงาน 99 รายการ · ในบริษัทวัดค่าคือ Man Power, SPH, Downtime, Quality, SMED"
- หมุด OEE ที่ผูกไลน์ (`project_code='oee'` + `line_name`) → มุมมอง Monitor ขึ้นแผง `oeeLinePanel.jsx` ก่อนแผงเดิม · **อ่านอย่างเดียว ไม่มีช่องกรอกชุดที่ 2**
- สูตร `oeeLine.js` (+เทส 6 ข้อ) · ตัวโหลด `useOeeLine.js` (DR กะ/downtime/ใบผลิต ผ่าน fetchByIds · Main เช็คชื่อ)
- นิยามที่ user เคาะ (06/12):
  - **OEE** = ถ่วง shift_min (A·P·Q ถ่วงแบบ obeya_year_rollup — ห้ามเฉลี่ย % ตรงๆ)
  - **SPH = Stroke/ชม.** = Σ qty_actual ต่อ MAT ยุบคู่ RH/LH (`collapsePairShots` + `loadPairMap`) ÷ เวลาเดิน (เวลากะ × %A)
  - **Man Power** = คนที่เช็คชื่อ "มา" ที่จุดงานของไลน์ (`assigned_line` ∈ `workstations.line_id`) ต่อกะที่เปิดผลิต เทียบ `stdOwnOf` + ชิ้น/คน-ชม. · กะไม่มีเช็คชื่อ = ไม่นับ (จอเขียนบอก x/y กะ)
  - **Downtime** = นาทีเต็ม `duration_min` + ตารางตามประเภท
  - **Quality** = PPM (`ppmOf`) + %Q · **SMED** = นาที/ครั้ง ของ downtime ที่ทะเบียนจัดกลุ่ม `six_big_loss='setup'` (ห้ามจับชื่อประเภท)
- สีตัดสิน: OEE · PPM เทียบ `kpi_definitions` ของส่วนงานไลน์ผ่าน `scoreDef` · ตัวอื่น "ยังไม่ตั้งเป้า" (เทา) จนกว่าจะใส่ที่ Obeya
- ข้อสังเกตข้อมูล (`dataNotes`) ขึ้นบนจอ: %P ชน 100 ≥20% ของกะ · ปีนี้ไม่มีของเสียเลย · เช็คชื่อไม่ครบ · ไม่มีกลุ่ม setup
- หมุดแรก: `OEE LINE A (800 Ton) · PD1` (act03_site 9a5ea5a4… · ตั้งโดย smf01 06/12 · พิกัด = กลางกรอบไลน์บนผัง)
- ⚠️ กลุ่ม setup ของทะเบียนรวม "ปรับแม่พิมพ์ / ปรับ Clearance" ด้วย (Setup **& Adjustment** ตาม 6 Big Losses) ⇒ SMED เฉลี่ยรวมการปรับ · อยากได้เฉพาะเปลี่ยนแม่พิมพ์ = ย้ายประเภทนั้นออกจากกลุ่ม setup ที่ทะเบียน (กระทบกราฟ 6 Big Losses ด้วย)

## 📈 จอ Std OEE + Setting › Layout + โครงการ Energy (2026-12-06 · คำสั่ง user · loop smf01)
user: "Dashboard จะเป็น Layout โรงงาน คลิกเข้าไปจะเป็น OEE · Smart : OEE, Energy, Vision · Setting : Layout เพิ่มจุดสัญลักษณ์ · เชื่อม PLC ผ่าน Node-RED, HTTP · สร้างหน้า Std OEE ก่อน (ใกล้เคียง OEE 800Ton เดิม)"
user เคาะ 4 ข้อ: ① ข้อมูลจากรายงานผลิตก่อน (PLC เติมทีหลัง จอไม่เปลี่ยน) ② อัปรูปไลน์ + ปักจุดเครื่อง (ไฟ = downtime เปิดค้างตอนนี้) ③ เพิ่มโครงการ Energy 2026 ④ วางหมุดย้ายไป Setting › Layout
- **หมุดมีเฉพาะ OEE · Energy · Vision** — `PIN_PROJECTS` / `isPinProject()` (`stdOee.js`) ที่เดียว · ทะเบียนจุด (Setting → จุดโปรเจค) เลือกได้เฉพาะ 3 โครงการนี้
- **กดหมุด OEE → `?view=oee` (ค่าเริ่ม) = จอ Std OEE** (`stdOeePanel.jsx`) · Monitor (ตัวชี้วัดรายปี) / Action ยังอยู่
  · ซ้ายบน OEE วง + A/P/Q เทียบเป้า (`oee_targets` ไลน์→สายบน · ไม่มี = 90×90×99 + เขียนบอก) · SPH เป้า/จริง · Break Down นาที
  · ขวาบน Live machine status = รูปไลน์ + ไฟจุดเครื่อง (`machineStates`) · ใบหยุดที่ชี้เครื่องไม่ตรงจุดไหน (เช่นลงที่แม่พิมพ์) = เขียน "หยุดอยู่ที่ …"
  · ล่าง PART DATA + 4 กราฟ `StdBarChart` (Production Planning % ของแผน · Production Time นาทีต่อชนิด · Die Change นาที/ครั้ง + เป้า `smed_target_min` · Production Speed SPH ต่อพาร์ท) + ไทม์ไลน์กะเช้า 08–20 / ดึก 20–08
- **สูตร** `stdOee.js` (เทส `__tests__/stdOee.test.mjs`) · ตัวโหลด `useStdOee.js` (useLiveBoard · topic `smf-std-oee`)
  · 🔴 OEE/A/P/Q = `computeLiveOee` (กะเปิด · อาร์กิวเมนต์ชุดเดียวกับ /line-oee) / ค่า stamp (กะปิด) — **ไฟล์นี้ไม่คิด OEE**
  · ยอดผลิต `producedTotalCount` · แผน `orderPlanQty` · ชิ้น→จังหวะ `collapsePairShots` · หมวด DT `dtCategoryOf` · ช่วงพัก `breakIntervalsIn` (กะที่ไม่รู้เวลาเลิก = ไม่วางพักแบบ `shift_end`)
  · ชนิดบนไทม์ไลน์ (`dtKind`): six_big_loss `setup` = DIES CHANGE · หมวด planned = BREAK ON PLAN · `breakdown` = BREAKDOWN (แดง · กระพริบที่จุดเครื่อง) · ที่เหลือ = OTHER STOP
  · SPH จริง = จังหวะ ÷ ชม.เดิน (runMin ของสูตร OEE) · เป้า = จังหวะ ÷ Σ(จังหวะ×CT) · พาร์ทไม่มี CT ตัดออกจากเป้า + เขียนชื่อ
  · ยังไม่มี: MAINTENANCE / PRODUCTION PREPARE / NETWORK DISCONNECT (มาพร้อม PLC) · ปุ่ม Maintenance/Edit Part/NG ของจอเดิม → ใช้ลิงก์ไป /daily-report
- **Setting → Layout** (`layoutSetting.jsx`): ① หมุดบนผังโรงงาน (ย้ายมาจาก Dashboard) ② รูปไลน์ของจุด → `act03_site.line_image` (บีบ `compressLayoutImage` · `act-public/smf/line/<act_site>/…` · ลบไฟล์เก่าหลังเขียนแถวสำเร็จ) ③ จุดเครื่อง = เลือกจากทะเบียน DR `machines` ของไลน์ (equipment_kind machine · active) → คลิกบนรูป → `act03_site_point` (upsert `act_site,machine_no`)
- **ตาราง/คอลัมน์ (MAIN · migration `20261206g_act03_std_oee_main.sql`):** `act03_site.line_image` · `act03_site.smed_target_min` · `act03_site_point` (RLS แบบ act03 · `act_smf:manage`) · โครงการ `energy` "Smart Energy" ปี 2026 · storage policy `act_public_smf_*` (เขียนใต้ `smf/` ด้วย `act_smf:manage`)
- 🔌 **PLC (Node-RED → HTTP) รอบถัดไป** ตาม `docs/SCADA_REALTIME_DESIGN.md` — เติมสถานะ/จังหวะที่ `useStdOee.js` · จอไม่เปลี่ยน · ห้ามให้ PLC คิด OEE

## 📑 เมนูหน้าตาม PowerPoint "Production - 800Ton - Menu" (2026-12-06 · คำสั่ง user · loop smf01)
user 06/12: *"พอกดแล้ว OEE 800Ton ก็จะมีหน้าตาม Power point มีหน้าตามหัวข้อ power point"* (Smart Factory 07.07.22.pptx)
- PowerPoint มี 84 สไลด์ = **5 หน้า** (ตรวจภาพครบ 06/12): LineMonitorOEE · Production-Summary · DiesChange-Time-Standard · Edit-Downtime (BREAKDOWN) · Summary-Overall
- จุด OEE กดหมุดแล้วมุมมอง = **Line Monitor OEE** (จอ Std OEE เดิม) · **Production-Summary** · **Dies Change Time Standard** · **Breakdown** · **Summary Overall** · Monitor · Action (`?view=oee|summary|dies|breakdown|overall|monitor|action`)
- 🏭 800Ton = ไลน์ต้นแบบ (user 06/12) → ขยายไป 600Ton/ไลน์อื่น = เพิ่มจุด OEE ผูกไลน์ใน Setting · **ห้ามฝังชื่อไลน์ในโค้ด** (ทุกหน้าอ่าน `site.line_name`)
- ช่วงวันที่ผูก URL `?from=&to=` ใช้ร่วม 2 หน้า · **สูงสุด 31 วัน** (ต้องคิดทีละกะ · ตัดแล้วเขียนบอก) · กะที่ยังเปิดไม่อยู่ในรายงาน (เขียนบอกจำนวน)
- **Production-Summary** ("รายงานการบันทึกข้อมูลรายวัน") = 1 แถวต่อ กะ × พาร์ท จาก **`computeSessionOee().byProduct`** (ตัวเดียวกับ /oee-analytics · ไม่มีสูตรใหม่)
  · เวลาทั้งหมด = ช่วงที่พาร์ทวิ่ง · เวลารับภาระงาน = `netAvailMin` · สูญเสียในแผน = ช่วง − รับภาระ (พักนโยบาย + หยุดในแผน) · นอกแผน = รับภาระ − เดินจริง
  · แถวรวม = ตัวตั้งรวม ÷ ตัวหารรวม (`summaryTotals`) · พาร์ทเดินพร้อมกัน (`overlap`) = ⧉ + เขียนว่าแถวรวมบวกเป็นภาพรวมไลน์ไม่ได้ · ไม่รู้ CT = ไม่อยู่ในตาราง + เขียนจำนวนชิ้น
  · ค้น SAP No/Part No/ชื่อ · **Export CSV** = `downloadCsvDoc('csv_smf_prod_summary', …)` (ลงทะเบียน doc_forms ด้วย `20261206h_smf_prod_summary_csv_main.sql`)
  · ⚠️ `dr_products` **ไม่มีช่อง Model** ⇒ ไม่มีคอลัมน์ Model (เขียนบอกบนจอ · ห้ามเติมขีดหลอก) — จะมีต้องเพิ่มช่องในทะเบียนพาร์ทก่อน
- **Dies Change Time Standard** = 1 แถวต่อการเปลี่ยนแม่พิมพ์ (downtime `six_big_loss = setup`) · Actual = นาทีของใบ ·
  **standard = `setupMinutes()` (`utils/pressSetup.js`)** จากกฎ `press_setup_rules` (`resolveSetupRule` ไลน์) + ความสูงแม่พิมพ์ `die_sets`→`equipment_die` (เฉพาะชุดที่ผูก MAT แล้ว)
  · เปลี่ยน "จาก" = ใบผลิตก่อนหน้าที่เป็นพาร์ทอื่น · ไม่มีกฎ / ไม่รู้ต้นทาง = standard ว่าง + หมายเหตุ (**ห้าม 0**) · ไม่รู้ความสูง = เวลาฐาน + หมายเหตุ "ต่ำกว่าจริง"
- **Breakdown** (Edit-Downtime เดิม) = รายการ downtime ของไลน์ (รวมกะที่ยังเปิด) · แท็บ = **6 Big Loss** จาก `dr_downtime_types.six_big_loss` (+ ยังไม่จัดหมวด) · ปุ่มย่อย = ชื่อประเภท downtime (อื่นๆ ไว้ท้าย `isVague`)
  · กลุ่มเก่า 8 กลุ่ม (Machine breakdown/Robot tool/Vaccum/Dies repair/Quality/Support/Dies change/Other) **ไม่มีในทะเบียน ESM ⇒ ไม่เดาจับคู่**
  · 🔴 **ดูอย่างเดียว** — บันทึก/แก้ downtime ที่ Daily Report ที่เดียว (ปุ่มลิงก์ไป) · Export = `csv_smf_breakdown` (`20261206i_smf_breakdown_csv_main.sql`)
- **Summary Overall** "รายงานสรุปเวลาที่มีทั้งหมด" = แถบ Operation/Plan Loss/Loss + ตารางสูญเสียนอกแผน/ในแผน ราย**ประเภท downtime** (นาทีเต็ม · ครั้ง · MTTR = นาที÷ครั้ง · `lossTables`) + ตารางเวลาในการทำงาน (`timeSummary` = ผลรวม `computeSessionOee` รายกะที่ปิดแล้ว)
  · 🔴 2 ชุดตัวเลขคนละคำถาม (นาทีเต็ม vs ฐานเวลา OEE ที่หักพักไม่ซ้ำ) — **ห้ามเอามาลบกัน** · ค้น SAP No กรองเฉพาะตารางสาเหตุ
- ไฟล์: `prod800.js` (กฎล้วน + เทส `__tests__/prod800.test.mjs`) · `useProd800.js` (ตัวโหลด) · `prod800Panel.jsx` (2 หน้า) · mock `downtime_logs` แถว 3, 7 = Set up (ห้ามถอด)
- ยังไม่ทำ (ปุ่มบนหน้า Line Monitor ใน PowerPoint — ไม่มีภาพหน้าปลายทางในสไลด์): Maintenance Start/Stop · Edit Part · Production Planning · NG record — ของเดิมอยู่ที่ /daily-report · /products · /production-plan

## 📊 Summary Daily / Monthly / Summary Type ตาม Scope of work "Smart OEE Stamping" (2026-12-07 · คำสั่ง user · loop smf01)
user 07/12: *"Scope of work Smart OEE Stamping … อ่านรายละเอียดเพิ่มเติม เพิ่มสร้างหน้า"* (Drive · PDF `Scope of work Smart OEE Stamping.pdf`)
- จุด OEE มุมมองใหม่ **Summary Daily/Monthly** (`?view=trend`) · หัวข้อ `?m=dt|ng|sph|die|oee` × มุมมอง `?per=day|month|type` · ช่วง `?from=&to=` (Daily/Type สูงสุด 62 วัน ตัดแล้วเขียนบอก) · `?y=` (Monthly)
- ตัวเลขรายถัง = **`lineBuckets()`** (`oeeLine.js` · แกนเดียวกับ `lineMonthly` ที่แผง 5 ตัวชี้วัดใช้ — `lineMonthly` เรียกตัวนี้) จากค่า OEE ที่ตรึงตอนปิดกะ ถ่วงน้ำหนักแบบ obeya · **ส่ง `keys` = กะนอกถังไม่นับในยอดรวม**
- Downtime = นาทีเต็มแยก **6 Big Loss** (แท่งซ้อน) · Type = พาเรโตตามประเภท + ตาราง · หมวด 7 กลุ่มใน Scope (Machine/Robot&Tool/Vacuum/Die Repair/Quality/Support/Others) **ไม่มีในทะเบียน ESM ⇒ ไม่เดาจับคู่**
- NG = ชิ้น (stamp `qty_ng`) + PPM **คนละกราฟ** (ห้ามแกน Y 2 ข้าง) · Type = พาเรโตตามอาการ + ตารางตามพาร์ท (`defectQtyAll` — ชุดพาเรโต)
- SPH **Gross = จังหวะ ÷ ชม.เวลากะ · Net = จังหวะ ÷ ชม.เดินจริง** (ยุบคู่ RH/LH) · Type = แยกกะเช้า/ดึก
- Die change = downtime `six_big_loss = setup` ครั้ง/นาที/เฉลี่ย/นานสุด · Std vs Actual รายครั้งอยู่หน้า Dies Change Time Standard เดิม
- OEE = A/P/Q/OEE รายวัน/รายเดือน · **Type = OEE รายพาร์ท** (`oeeByPart` ยุบแถว Production-Summary · ตัวตั้งรวม ÷ ตัวหารรวม · สูงสุด 31 วัน)
- อื่นๆ/ไม่ระบุ ไม่เข้าพาเรโต (เขียน % ที่ชี้เป้าไม่ได้) และอยู่ท้ายตาราง · ถังไม่มีกะ = – (ห้าม 0) · กะที่ยังเปิดไม่อยู่ในสรุป (เขียนจำนวน)
- เมนูอื่นใน Scope ที่มีของเดิมแล้ว = ลิงก์ท้ายหน้า: Production Planning (`/production-plan`) · Edit Downtime/NG (`/daily-report`) · Edit Part/CT (`/products`) · Vacation Schedule (`/company-calendar`)
- ยังไม่ทำ: Setting 1.20 เป้า SPM/SPH รายพาร์ท (ต้องเพิ่มช่องในทะเบียน = migration) · Production Planning Maintenance (Start/Stop)
- ไฟล์: `prodTrend.js` (+เทส `__tests__/prodTrend.test.mjs`) · `useProdTrend.js` · `prodTrendPanel.jsx`

## 🧭 Line Monitor OEE จัดหน้าใหม่ (2026-12-07 · คำสั่ง user ส่งรูปวงกรอบสี · loop smf01)
- **มุมมองของจุด = dropdown** (`siteBoard.jsx` — เดิมปุ่มเรียง 8 ปุ่ม) · **วัน + กะ ขึ้นไปอยู่หัวการ์ดข้าง dropdown** (`StdOeeControls` ใน `stdOeePanel.jsx`) ผูก URL `?d=` (ว่าง = วันงานวันนี้) `?sh=` (`all` ดีฟอลต์ / `day` / `night`)
- ผัง 2 คอลัมน์ล็อกแนว: ซ้าย = **OEE ทั้งวัน** / **OEE รายพาร์ท** · ขวา = **รูปไลน์ (Live machine status)** / **4 กราฟเท่ากัน** (Plan · Time · Die change · Speed) · ล่าง = Production time line กะเช้า 08–20 / กะดึก 20–08 · มือถือ = คอลัมน์เดียว
- **OEE ทั้งวัน** (user: "ปั๊ม 1 วันผลิตหลายรายการ ต่างจาก Assy") = `dayKpi()` (`stdOee.js`) — **ไม่คิด OEE ใหม่** ถ่วงค่าของแต่ละกะแบบเดียวกับ `oeeLine.js`: OEE·A ตามเวลากะ (`shift_min` / กะเปิด = `elapsedMin`) · P ตามเวลาเดิน · Q ตามยอดผลิต · กะไม่รู้เวลา = ไม่เข้า + จอเขียนบอก · พาร์ทข้ามกะรวมด้วย `mergeParts()`
- **OEE รายพาร์ท** = `useProd800` วันเดียว → `oeeByPart` (`computeSessionOee().byProduct` ตัวเดียวกับ Production-Summary) · **เฉพาะกะที่ปิดแล้ว** — กะเปิดอยู่เขียนบอกว่า OEE รายพาร์ทขึ้นหลังปิดกะ · พาร์ทที่กำลังผลิตโชว์แถบบนการ์ด (ยอด/แผน · SPH · CT)
- **รูปไลน์ = สัดส่วนคงที่ `LINE_IMG_RATIO` 4:1** (`LINE_IMG_W` 2400×600) — Setting › Layout อัปแล้วเข้า `ImageCropModal` ครอปตามสัดส่วนก่อน `compressLayoutImage` · รูปเก่าที่ไม่ใช่ 4:1 ยังโชว์ตามเดิม (จุดเครื่องไม่เพี้ยน) + เตือนให้อัปใหม่แล้วปักจุดใหม่ · 4:1 เลือกจากความสูงการ์ด OEE ที่จอ ~1440–1536px
- **รอบ 2 (07/12 · user ส่งรูปวงกรอบอีกรอบ)**: Production time line ตัดคอลัมน์ชื่อกะ → แถบเต็มกว้าง (ขีดเวลาบอกกะเอง 08→20 / 20→08) · legend ขึ้นไปอยู่บรรทัดหัวข้อ · ตัดบรรทัดหมายเหตุ PLC/Node-RED
  · **OEE รายพาร์ท = โดนัท** (user "ทำมักง่าย แสดงโดนัท รายละเอียดรายการปัจจุบัน"): บนสุด = พาร์ทที่กำลังผลิต (โดนัทยอด/แผน + SPH จริง/เป้า + P No · ชื่อ · ชิ้น · CT) · ล่าง = ทุกพาร์ทเป็นโดนัท %A·%P·%Q·%OEE (ตัวเลขชุดเดิม `oeeByPart` ไม่คิดสูตรใหม่)
  · **การ์ด OEE สเกลตามความกว้างจริง** (ResizeObserver `useBoxWidth` · ฐาน 600px · 0.72–1.15) — จอ laptop 1366–1536 วง/กล่อง A·P·Q ไม่เบียดกัน · แคบ <380px (มือถือ) = วงขึ้นบน กล่องลงล่าง
  · ป้ายแกน X ของ 4 กราฟที่ยาว (P No) = ตัด "…" + hover เห็นชื่อเต็ม — แก้ที่ของกลาง `StdBarChart` (UI §6.9.0)
- **รอบ 3 (07/12 · user "ขอบเขตนั่นคือวัดผลงานรายการปัจจุบันที่ผลิตอยู่ ไม่ใช่งานอดีต และอนาคต")**: แผง "OEE รายพาร์ท" → **"รายการที่กำลังผลิต"** = เฉพาะพาร์ทที่ใบเปิดอยู่ (`partRows().live` · หลายตัวได้ถ้าเครื่องขนาน) — โดนัทยอด/แผน + SPH จริง/เป้า + ผลิตแล้ว · แผน · คงเหลือ · CT · เวลาเริ่ม · เวลาเดิน · **ตัดรายการพาร์ทของกะที่ปิดแล้ว** (เดิม `useProd800`/`oeeByPart` — ยังใช้ที่จอแนวโน้ม) · %A/%P รายพาร์ทคิดได้หลังปิดกะเท่านั้น (`computeSessionOee().byProduct`) จึงไม่โชว์ในแผงนี้ ห้ามคิดสูตรสดเอง
  · ตัดบรรทัดอธิบายใต้การ์ด OEE/รายพาร์ท — เหลือเฉพาะคำเตือนสีส้มเมื่อข้อมูลไม่พอจริง (ไม่ตั้งเป้า · กะไม่รู้เวลา · พาร์ทไม่มี CT)
- **08/12 รายงานในบอร์ดจุด ใช้ปุ่มมาตรฐานหัวเพจ** (user "ค้นหา และ Export มันมี Std อยู่แล้วทำไมต้องสร้างเพิ่ม") — มุมมอง Production-Summary / Dies / Breakdown / Summary Overall: ตัดช่องค้นหา + ปุ่ม Export ในแผง · 🔍 = ช่องซ่อน `data-tool-search` ของ `ActivitySmf` → แผงอ่าน `useSmfQuery()` · 📤 = แผงลงทะเบียน `useSmfExport()` (`smfTools.js` · context `SmfToolsCtx` ครอบ `SmfLayout`) · 🔴 **ห้ามวาดช่องค้นหา/ปุ่ม Export ซ้ำในแผง** · ช่วงวันที่ย้ายขึ้นหัวบอร์ดข้าง dropdown (`RangeControls` · ผูก URL `?from=&to=`) · ตัดคำเตือน "กะที่ยังเปิด … ยังไม่อยู่ในรายงาน/สรุป" (รายงานนับเฉพาะกะที่ปิดแล้วอยู่แล้ว)
- **08/12 Line Monitor OEE รอบ 8** (user วาดทับจอจริง "ฉันต้องการรูปแบบนี้") — การ์ด OEE: บน = `OeeBlock` ("%OEE" + วง ทางซ้าย · **A / P / Q แนวตั้งทางขวาของวง** = กล่องค่าเล็ก + แถบป้ายยาว) · ล่าง = วง **SPH Target / SPH Actual / Break Down เรียงแนวนอน** ป้ายอยู่บนวง (`TopRing`) · การ์ดงานที่กำลังผลิต: บน = **Part Name / Part No / ID (MAT)** · ล่าง = `OeeBlock` เดียวกัน + แถวข้อมูลงานบรรทัดเดียว (ผลิตแล้ว/แผน · คงเหลือ · SPH · CT · เริ่ม · เดิน) · แทนรอบ 7 (วง SPH แนวตั้ง)
- **08/12 Line Monitor OEE รอบ 7** (user ส่งรูปต้นแบบ OEE 800Ton เดิม "A P Q เหลี่ยมเรียงต่อกัน ก๊อปไปด้านล่าง") — การ์ด OEE: ซ้าย = วง OEE + **A / P / Q เรียงแนวตั้ง** (กล่องค่าสีตามเป้า + ป้ายชื่อ + เป้า · `ApqRow`) · ขวา = วง SPH Target / SPH Actual / Break Down เรียงแนวตั้ง (`RingRow`) · การ์ดงานที่กำลังผลิตใช้ก้อนเดียวกัน (`OeeStack`) + ขวา ยอด/แผน · SPH · รายละเอียดงาน · จอแคบ (<380px) เรียงก้อนบน-ล่าง · แทนรอบ 5/6 (ตาราง 2-3 คอลัมน์ที่ตีความรูปผิด)
- **08/12 Line Monitor OEE รอบ 6** (รูปวงกรอบ user) — หัวจุดบรรทัดเดียว `<โครงการ> : <ชื่อจุด>` (siteBoard · ทุกโครงการ) · การ์ด OEE ขวา 3 คอลัมน์: แถว **A · P · Q** / แถว SPH Target · SPH Actual · Break Down · **"รายการที่กำลังผลิต" = OEE เฉพาะงาน** หน้าตาเหมือนการ์ด OEE (วง OEE + A·P·Q) + ยอด/แผน · SPH · ข้อมูลงาน — ค่ามาจาก `computeSessionOee().byProduct` ของกะที่เปิดอยู่ คิดแบบ "ถ้าปิดตอนนี้" (ใบเปิดถือว่าหยุด ณ ตอนนี้ — กลไกเดียวกับฟอร์มปิดกะ · `useStdOee` → `kpi.byProduct` · คิดไม่ได้ = หมายเหตุบนจอ) · ไม่มีสูตรใหม่ · 4 กราฟใช้ `StdBarChart stackLegend` (หัว 3 บรรทัดตายตัว ⇒ ฐานแกน X ตรงกัน) · ไฟล์ `stdOeePanel.jsx` `useStdOee.js` `siteBoard.jsx` `src/components/StdBarChart.jsx`
- **07/12 Line Monitor OEE รอบ 5** (รูปวงกรอบ user: น้ำเงิน "จัดใหม่ทรงตามรูป" · เขียว "อ้างอิงเส้นขอบเพื่อน" · ฟ้า "ขยายตามน้ำเงิน · legend ไปจัดเรียงแถว" · ม่วง "ได้พื้นที่เพิ่ม แบ่งเท่าๆ กัน") — คอลัมน์ซ้าย `minmax(340px,1fr)` : ขวา `2.6fr` · การ์ด OEE ทรงสูง: วง OEE ซ้ายกลางความสูง + ขวา 2 คอลัมน์ 3 แถว [A · P] [SPH Target · SPH Actual] [Q · Break Down] · legend ไฟเครื่องขึ้นแถวหัว Live status (คำอังกฤษสั้น · ไทยใน hover) · "รายการที่กำลังผลิต" `contain:size` = สูงเท่าแถวกราฟ เกินเลื่อนในกล่อง (มือถือไม่ใช้) · 4 กราฟ `repeat(4,1fr)` · `src/pages/activitySmf/stdOeePanel.jsx` · ไม่แตะสูตร
  · **รอบ 4 (07/12)**: คู่ RH/LH (die เดียว 1 จังหวะได้ 2 ชิ้น · `partRows().pair`) = **การ์ดเดียว** (ยอด/แผนรวมทั้งคู่ · SPH = จังหวะของ die · บอกยอดรายข้าง) · ตัวเลขอ่านจาก**กะที่เปิดอยู่เท่านั้น** — เดิมโหมดทั้งวันใช้ `mergeParts` ⇒ MAT เดียวกันที่เดินกะเช้าด้วยถูกบวกนาที (เวลาเดิน 396 นาทีทั้งที่เพิ่งเริ่ม 20:00) · การ์ดย่อให้แถวสูงเท่ากราฟ 4 ตัว

## ⚙️ Setting: ประเภทงานเสีย · ประเภท Breakdown · ปฏิทินไลน์ (2026-12-07 · คำสั่ง user · loop smf01)
- **ประเภทงานเสีย / ประเภท Breakdown** = แผงตัวเดียวกับ Daily Report › ตั้งค่า (`DefectTypeSetup` / `DowntimeTypeSetup` export จาก `dailyReport/SetupTab.jsx` · ห่อใน `smfMasters.jsx`) — 🔴 **ทะเบียนชุดเดียว (`dr_defect_types` / `dr_downtime_types` ฝั่ง Product DB) ห้ามสร้างชุดที่ 2** · สิทธิ์แก้ = `daily_report:setup` ของเจ้าของทะเบียน (ไม่ใช่ act_smf:manage)
- Breakdown 3 กลุ่ม (จอเดิม): **Break on plan** = หมวด `planned` · **Break unplan** = `unplanned` · **Break line Alarm** = รอสัญญาณ PLC (user เคาะ 07/12 "รอ PLC" — ยังไม่มีแกนในทะเบียน · ห้ามเดาจากชื่อประเภท)
- **ปฏิทินไลน์** (`lineCalendarSetting.jsx` · ตาราง Main `line_calendar` · migration `20261207_line_calendar_main.sql`) — 1 แถว = "ไลน์นี้ วันนี้ ต่างจากบริษัท" (`off`/`working`) · 🔴 ตัดสินที่ **`lineDayState()` (`src/utils/lineCalendar.js`) ที่เดียว**: ไลน์ตัวเอง → ไลน์แม่ → ปฏิทินบริษัท (`isWorkingDayFrom`) · ไม่รู้ = `null` ห้ามเดา
  · user เคาะ: **ใช้กับผลิต/OEE ก่อน** — ตอนนี้ติดป้าย "หยุด" ที่ Summary Daily + ชิปวันหยุดใน Line Monitor (`useLineDays.js`) · **ไม่เปลี่ยนสูตร OEE/หักพัก/ค่าแรง OT/เช็คชื่อ** (ยังใช้ `company_calendar`) · ต่อไปแผนผลิตค่อยอ่าน `lineDayState()` ตัวเดียวกัน
  · เขียน = `act_smf:manage` (RLS คีย์เดียวกัน) · ยังไม่ตัดสินชั้น ③ รายไลน์ (ทีม Smart Factory ตั้งข้ามไลน์ได้ตามหน้าที่)
