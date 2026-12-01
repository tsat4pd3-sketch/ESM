# 🌍 กิจกรรม CFO — Carbon Footprint for Organization (`/activity-cfo` · act08)

อัพเดท 2026-11-29 (loop smf01) · ยกจากเว็บ TSAT4 Activity "CFO" (activity01 `mt_cfo_*` / `tx_cfo_*`) ตามคำสั่ง user

## ตาราง (MAIN · `supabase/migrations/20261129_act08_cfo_main.sql`)
- `act08_scope` 23 หมวด TGO · `act08_gwp` (AR5) · `act08_ef_ref` ตารางอ้างอิง EF (TGO AR5 V2 + CFP อบก.) · `act08_ef` สำเนา EF ที่กิจกรรมใช้
- `act08_usage_ef` EF SAP (kgCO₂e ต่อ 1 หน่วย SAP) · `act08_activity` กิจกรรม (EF · สูตร calc · ef3_id = บรรทัด 3-3)
- `act08_entry` ข้อมูลรายเดือน 1 แถว = กิจกรรม × เดือน (ef_id / gwp_code / ef3_id = ค่าตอนบันทึก) · `act08_setting` ค่าตั้งต้น + company_*
- `act08_team` ทีมรายปี (ผู้จัดทำ admin · ตัวแทนหน่วยงาน member + department) · `act08_s3_assess` Fr-03.2 · `act08_revision` บันทึกการปรับปรุง
- view `act08_v_entry` (tCO₂e ต่อแถว — สูตรเดียวกับเว็บเดิม) · `act08_v_month`
- id (bigint) ย้ายจากเว็บเดิมตรงๆ — FK ไม่ต้องแปลง · ตัดกลุ่มวัสดุเดิม (mat_group / material / tx_material = ว่างในเว็บเดิม)
- เขียน = `has_perm('act_cfo:manage')` (role manager) · แผนงานใช้ `act_task` (activity = act08) · กลยุทธ์ = `act_strategy`

## กติกา (ยกจากเว็บเดิม — ห้ามเปลี่ยนโดยไม่ถาม user)
- 🔴 **tCO₂e คิดใน view `act08_v_entry` ที่เดียว** (qty × kgco2e / 1000 · บ่อเกรอะ = qty kg CH₄ × GWP CH₄ · 3-3 = part `upstream`) — ห้ามคิดซ้ำในหน้า
- 🔴 **EF ที่ถูกใช้แล้วห้ามแก้ค่า** — ค่าเปลี่ยน = แถวใหม่ + ปิดแถวเดิม (Inactive) ⇒ ผลย้อนหลังไม่เปลี่ยน
- "รายงานแยก" (EF `separate` + CO₂ ชีวมวล `tco2e_bio`) ไม่รวมยอด Scope
- ปีเทียบ = `base_year` (ถ้าตั้ง) ไม่งั้นปีก่อน · เป้ารายเดือน = ปีเทียบ × (1 − `target_percent`/100) · สูตร Dashboard `src/pages/activityCfo/dash.js` (เทส)
- กิจกรรมที่มีข้อมูลรายเดือนแล้วลบไม่ได้ → ปิด (Inactive)

## หน้าตา Dashboard (29/11 · user "ปรับให้ดูมืออาชีพ" — แบบเว็บเดิม)
- ภาพรวม: ตัวกรอง ปี · หน่วยงาน · Scope → การ์ด KPI (`CfoCharts.jsx` KpiCard: วงสัดส่วน + ▲▼ % เทียบปีเทียบ · เพิ่ม = แดง ลด = เขียว) → **กราฟเดียว** แท่งรายเดือน ปีเทียบ (เทา) คู่ปีนี้ (สี Scope) ซ้อนตาม Scope = แกนซ้าย + เส้นสะสม ปีนี้/ปีเทียบ/เป้า = แกนขวา (29/11 user "แยกกันทำไมเปลืองพื้นที่" ⇒ ยกเว้นด่าน `no-dual-y-axis` เฉพาะ `CfoCharts.jsx` · หน่วยเดียวกัน tCO₂e · แกนเริ่ม 0) → ตารางรายเดือน + แถวรวม
- ความครบรายกิจกรรม: กลุ่ม = หมวด + แหล่งปล่อย (`groupLabel`) · ช่อง 12 เดือน (เขียว = บันทึก · แดง = ถึงกำหนดยังไม่บันทึก) · แถบ % · บรรทัดสรุป ครบ/ขาด/รวม
- สี Scope 1/2/3 = `SCOPE_COLOR` (labels.js · token เขียว/น้ำเงิน/เหลือง)

## สถานะ
- ✅ รอบ 1: Dashboard (กลยุทธ์ · ภาพรวม · ความครบรายกิจกรรม · แผนงาน Gantt · ทีม) · Setting (กลยุทธ์ · ทีม · แผนงาน · กิจกรรม · ค่าตั้งต้น)
- ✅ ข้อมูลเดิมย้ายแล้ว 29/11 (MCP): กิจกรรม 117 · รายเดือน 938 · ยอด tCO₂e 2025 = 288.588 / 4,100.795 / 3,561.675 · 2026 = 212.717 / 3,113.539 / 5,169.594 (Scope 1/2/3 ตรงเว็บเดิม) · `act08_ef_ref` เฉพาะ 32 แถวที่ถูกอ้าง — ที่เหลือ (~1,000 แถว) มากับหน้า Emission Factor
- ✅ รอบ 2 (29/11): Edit Data → บันทึกรายเดือน (`useEditCfo.jsx` · `editParts.jsx`): ตัวกรอง ปี/เดือน/Scope/หน่วยงาน · ฟอร์มตามสูตร `calcQty` (บ่อเกรอะ คน×วัน · ตัน×กม. · กม.÷กม./ลิตร · ปริมาณ) + tCO₂e ล่วงหน้า `tco2eOf` · เก็บ EF/GWP/EF 3-3 ณ ตอนบันทึก · ยืนยัน/เปิดให้แก้ทั้งเดือน (+ act08_revision) · เดือนยืนยันแล้ว แก้/ลบไม่ได้
- ⏳ รอบถัดไป: Import SAP (usage_ef) · Emission Factor (ตารางอ้างอิง + สร้างสำเนา EF) · ฟอร์ม TGO Fr-01 / Fr-03.1 / Fr-03.2 / Fr-04.1 / Fr-04.2
