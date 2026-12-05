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
- **หมุด** = วงกลม + ป้ายใต้ · **ไอคอน = โครงการ** (📈 oee · 🔧 tpm · 📷 vision) · **สี = สถานะ** ตัดสินที่ `pinState()` (`sites.js`) ที่เดียว:
  หยุด/KPI ล่าสุดไม่ถึงเป้า = แดง · Action เกินกำหนด = เหลือง · ใช้งานจริง = เขียว · ที่เหลือ = ฟ้า · ผิดปกติต้องมีเหตุผลเป็นข้อความเสมอ
- **วางหมุด** (`act_smf:manage`): เลือกจุดในช่อง "📍 วางหมุด" → คลิกบนผัง · เอาออกได้ · จุดที่ยังไม่วาง = กล่อง "ยังไม่วางบนผัง" (ห้ามหายเงียบ) · ทะเบียนจุดเพิ่ม/แก้ที่ **Setting → จุดโปรเจค** (ไลน์ใช้ `LineSelect` ผ่านช่องชนิด `line` ของ `FormModal`)
- **กดหมุด = Dashboard ย่อย** (`?site=<id>` · `siteBoard.jsx`) สลับ `?view=monitor|action`:
  · Monitor = ข้อมูลจุด · KPI 12 เดือนเทียบเป้า (`kpiJudge` · ไม่มีเป้า/ค่า = เทา ห้ามเดาเขียว) · สรุป Action (`actionSummary` · ไม่มีงาน = "–" ไม่ใช่ 0%) · ทางลัด OEE สดของไลน์ (`/line-oee?line=`)
  · Action = เพิ่ม/แก้ไข/ลบ (checkWrite/checkWriteRows · ลบถามยืนยัน) · "เกินกำหนด" คิดสดจาก `getWorkDate()`
- เทส `src/pages/activitySmf/__tests__/sites.test.mjs`
