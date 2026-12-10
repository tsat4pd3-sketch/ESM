# Lean Tools — กิจกรรม › Lean › VSM (2026-12-10)

> โหลดเฉพาะเมื่อแตะโมดูลนี้ · ที่มา = ไฟล์ `LEANTOOLS.xlsm` (21 ชีท + VBA) ที่ user ส่งมา 2026-12-10

## ที่อยู่บนจอ
- `/activity-lean` (กิจกรรม › Lean) มีเมนูย่อย **Dashboard · Edit Data · Setting · VSM** (`LEAN_TABS` ใน `src/utils/activityPages.js`)
- เมนูย่อย VSM มี Detail Bar (`?sec=` · `LEAN_VSM_SECTIONS`):
  `doc` เอกสาร VSM · `live` สายธารสด (= หน้า `/vsm` เดิมทั้งดุ้น ผ่าน `<VSM embedTab>`) ·
  `takt` Demand & Takt · `study` จับเวลา · `proc` ข้อมูล Process · `balance` Line Balance · `yamazumi` · `detail` เจาะ Process · `stdwork` Standard Work · `summary` สรุป
- 🔴 **หน้า `/vsm` ถูกถอดจากเมนู "วิเคราะห์ & รายงาน" แล้ว** — route `/vsm` = `LegacyTabRedirect` → `/activity-lean?tab=vsm` (ลิงก์เก่า/bookmark ยังใช้ได้ · `?tab=live` เดิมพาไป `sec=live`)
- สิทธิ์เข้า: `canAccessPage('/activity-lean')` = `page:/activity-lean` **หรือ** `page:/vsm` (piggyback — คนที่เคยเข้า VSM ได้ต้องเข้าได้ต่อ) · แท็บ VSM เห็นเมื่อมี `page:/vsm` · เขียนงานศึกษา = `vsm:manage` (คีย์เดิม ไม่สร้างใหม่)

## ไฟล์
- `src/lib/leanTools.js` — **สูตรทั้งหมด (pure)** · เทส `src/lib/__tests__/leanTools.test.mjs` เทียบตัวเลขกับ Excel จริง (fixture `leanToolsSample.json` 74 แถว)
- `src/pages/activityLean/ActivityLean.jsx` (หน้า) · `useLeanStudy.jsx` (โหลด/บันทึก/ลบ + เตือนก่อนออกเมื่อยังไม่บันทึก) · `LeanSections.jsx` (9 ส่วน)
- ตาราง **MAIN** `public.lean_studies` (1 งานศึกษา = 1 แถว · `data` jsonb) — migration `supabase/migrations/20261210b_lean_studies_main.sql`
  · RLS: อ่าน = authenticated ทุกคน · เขียน/ลบ = `has_perm('vsm:manage')` · audit `fn_audit` · **ไม่ผูกหน่วยงาน (เหมือน `vsm_maps`) = known gap ชั้น ③**

## แผนที่ชีท Excel → เครื่องมือ
| ชีท Excel | บนเว็บ | หมายเหตุ |
|---|---|---|
| Setting (Demand/Takt, No OT / With OT) | Demand & Takt | ดึงจากเอกสาร VSM ที่บันทึกไว้ได้ (Order/วัน · วันทำงาน · หัวใบ) — กรอกทับได้ |
| Time Study (รอบ 1-10, TYPE อัตโนมัติจากคีย์เวิร์ด) | จับเวลา | วางจาก Excel ได้ (คอลัมน์ A:R) · ตรวจจับ TYPE = คีย์เวิร์ดที่พบก่อน (เสมอกัน = ยาวกว่าชนะ) |
| Process Data / OEE / C/O / WIP | ข้อมูล Process | A·P·Q หรือ %OEE ตรง · ผูกกล่องจากเอกสาร VSM ได้ (ดึง %OEE, C/O, คน) |
| Line Balance + กราฟ CT vs TT | Line Balance | |
| Yamazumi + Pareto NVA | Yamazumi | ใช้ `<ParetoChart>` กลาง |
| Detail+ (คะแนน fix-first + คำแนะนำ 12 แบบ) | เจาะ Process | น้ำหนัก NVA 1 / NNVA 0.7 / VA 0.4 / อื่น 0.7 · factor NVA 1 อื่น 0.5 |
| Standardwork (เดิน/เคลื่อนย้าย/คน/เครื่อง) | Standard Work | 🖨️ พิมพ์ได้ (10/12) — ดู §ใบพิมพ์ |
| Summary (เกณฑ์ LB 85/70 · VA 30/15 · OEE 85/60 · ใกล้ TT 0.9) | สรุป | |
| VSM Map, Routing2, KANBAN, Store ฯลฯ | **ไม่ทำซ้ำ** | ESM มีแล้ว (`/vsm` เอกสาร+สด · Routing ใน Product Master · Kanban) |

## 🔴 สูตรที่ตั้งใจให้ต่างจาก Excel (user เคาะ "แก้ให้ถูกหลัก" 10/12)
1. **CT ของ process = กติกาขั้นขนาน ทุกจุด** — ขั้น (process+step) เดียวกันหลายแถว = นับแถวที่นานสุด (Excel บางชีทใช้ ΣCT ดิบ เช่น Leser 488.25 → เว็บ 456.67 s)
2. **PLT = WIP (ชิ้น) ÷ Demand/วัน → วัน** (สูตรเดียวกับ VSM ของ ESM) · ไม่มี WIP ครบ = จอบอกว่าขาดกี่จุด ห้ามเดา 0
3. **%OEE เฉลี่ยนับเฉพาะ process ที่กรอกจริง** — ว่าง = `null` ไม่ใช่ 0 (Excel เอาช่องว่างเข้าค่าเฉลี่ย)
- ทุกข้อเขียนบนจอว่าทำไมไม่ตรง Excel

## ข้อห้าม
- ห้ามคิดสูตร Lean ในหน้า — เพิ่มที่ `leanTools.js` + เทส
- ห้ามคำนวณ OEE เองจากข้อมูลผลิต — ตัวเลขจากระบบมาจาก "เอกสาร VSM" (ซึ่งมาจาก `oee.js`) เท่านั้น
- เพิ่มปุ่มพิมพ์/ส่งออกใหม่ = ต้อง register `/doc-forms` ก่อน (CLAUDE.md)

## 🖨️ ใบพิมพ์ Standard Work (2026-12-10)
- ปุ่ม "🖨️ พิมพ์ใบงานมาตรฐาน" ในส่วน Standard Work · พิมพ์ **process ที่เลือกอยู่** (ค่าบนจอ — ยังไม่บันทึกก็พิมพ์ได้ แต่ขึ้น toast บอก)
- ตัวพิมพ์ `src/lib/leanStdWorkPrint.js` · แบ่งหน้า `swPages()` (`leanTools.js` · มีเทส) — **A4 แนวนอน · 1 หน้า ≤10 ขั้น · กลุ่มขนาน (3a/3b) ไม่ถูกตัดข้ามหน้า** · หัวกระดาษซ้ำทุกหน้า · สเกลแกนเวลาตามกติกา Excel (`swScale`)
- ทะเบียน **`lean_standard_work`** (MAIN · migration `20261210c_doc_forms_lean_standard_work_main.sql` · apply แล้ว) — `form_code` ว่าง (ยังไม่มีเลขทางการ) · ช่องเซ็น Prepared/Checked/Approved · layout ล็อก
  · ชื่อบนช่องเซ็น = `data.sign` ของงานศึกษา (ยังไม่มีช่องกรอกบนจอ) → ถอยไปชื่อประจำจากทะเบียน → ว่างให้เซ็นสด
- 🔴 ใบไม่มี Takt = เขียน "ไม่มี Takt" ไม่วาดเส้น · ทะเบียนยังไม่ตั้งเลขฟอร์ม = เขียนบอกท้ายใบ
- **โหมดพิมพ์ทุก process** (ปุ่ม "พิมพ์ทุก process" · โชว์เมื่อมี ≥2 process · `procName: ALL_PROCS`) = เหมือนโหมด ALL ของ Excel: ต่อกันตามลำดับไลน์ · process ละหน้าใหม่ · **เลขหน้านับต่อเนื่องทั้งชุด** · สเกลแกนเวลา/Cycle/สรุปท้ายเป็นของแต่ละ process (หน้าของ process หนึ่งเหมือนพิมพ์ทีละตัวทุกประการ) · ทวนกับชุดจริงจาก Excel ได้ 11 หน้า = `PAGE 1 / 11` ในไฟล์
