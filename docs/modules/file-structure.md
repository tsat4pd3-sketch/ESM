# โครงไฟล์ของโปรเจค (ผังโฟลเดอร์ + ของกลางที่ทุก session ควรรู้จัก)

> ย้ายมาจาก `CLAUDE.md` §File Structure (2026-09-30 — CLAUDE.md ชนเพดาน 120 KB)
> **ไม่มีบรรทัดไหนถูกตัดออก** ย้ายมาทั้งดุ้น · CLAUDE.md เหลือสรุปสั้น + ชี้มาที่ไฟล์นี้
>
> ⚠️ ผังนี้เป็น snapshot ที่คนเขียนมือ — **ของจริงดูใน `src/` เสมอ** (เคยล้าสมัยมาแล้วทุกครั้ง)
> แก้ผังเมื่อเพิ่ม/ย้ายของกลาง (components/utils/lib) ไม่ต้องอัพเดททุกครั้งที่เพิ่มหน้า

> รายชื่อไฟล์เต็มดูของจริงใน `src/` — ด้านล่างคือ "ไฟล์โครงสร้าง/ของกลาง" ที่ทุก session ควรรู้จัก
> (เลิกลิสต์ pages ทั้งหมดในเอกสาร — เคยลิสต์แล้วล้าสมัยตลอด · pages ปัจจุบัน ~33 ไฟล์ ดูตาราง Pages & Routes ข้างบน)

```
src/
├── App.jsx            # Router + Sidebar + UserContext + NAV_ITEMS (source of truth เมนู/หมวด)
│                      #   exports: UserContext, NAV_ITEMS, NAV_GROUP_ORDER, NAV_GROUP_META,
│                      #            navItemsForGroups, accessSummaryForRole, Sidebar
├── main.jsx           # bootstrap + RootErrorBoundary + vite:preloadError auto-reload (ห้ามถอด)
├── index.css          # theme variables + CSS กลาง (.now-line/.now-chip, .dt-alarm-*, .person-alarm-*, .table-sticky)
├── supabaseClient.js  # 2 clients: supabase (Main) / supabaseDR (DR — anon เสมอ)
├── components/        # ของกลาง: Toast, ImageCropModal, MachineFloorMap, SpinAnnotator,
│                      #   InternalTimeBoard, SignatureModal, TaxonomyManagerModal, ChangePasswordModal,
│                      #   DowntimeSiren (เสียงเตือน downtime — 2026-07-14)
│                      #   ⭐ picker กลาง (2026-09-07 — UI-CONVENTIONS §5.1.2 บังคับ): LineSelect · SearchSelect ·
│                      #   PersonSelect · MachineSelect · ProductSelect · PartSelect · CustomerSelect · SupplierSelect ·
│                      #   CostCenterSelect · StorageLocSelect · InstrumentSelect · SelectOrFree (select + ระบุเอง ช่องเดียว) ·
│                      #   🏷️ MatLabel (เลข MAT + ชื่องาน + Part No. — ที่ที่คนตัดสินใจจากเลข MAT ห้ามวาด mat_no เปล่า · UI §6.21) ·
│                      #   SimpleMasterPanel (แผง CRUD ทะเบียนเล็ก — ต้นแบบ 2026-09-08)
├── utils/             # กฎ/สูตรกลาง — permissions.js (can/canAccessPage), usePerms.js, sectionScope.js,
│                      #   loader ทะเบียนกลางของ picker: useProductionLines · usePeople · useMachines · useProducts ·
│                      #   useCustomers · useSuppliers · useCostCenters · useDiePressLines (ตาราง master 2026-09-08) · useStorageLocations ·
│                      #   useOrgSections (+useOrgTeams) · usePartOptions · useInstruments · useColumnHistory (📜 ค่าที่เคยบันทึก —
│                      #   ทะเบียนไม่มีก็ยังเลือกได้ ห้ามล้าง/บล็อก) · pickerOptions.js + partOptions.js
│                      #   (pure — มีเทส) · fetchAllRows.js (กับดัก 1000 แถว)
│                      #   mergeRows.js (mergeById/uniqueById — ต่อผล "หลายคิวรีของตารางเดียวกัน"
│                      #     ห้าม `[...a, ...b]` ดิบ: แถวที่ถูกแก้ระหว่าง 2 คิวรี = คีย์ซ้ำ · UI §6.27)
│                      #   🇹🇭 ชั้นภาษา: thaiText.js (ตัดคำไทย ICU · คีย์เสียงข้ามสคริปต์ · ทนพิมพ์ผิด) +
│                      #     termStats.js (log-odds) + autoCategory.js (เดาหมวด) + downtimeCategory.js
│                      #   roleMeta.js (ชื่อ/สี role จุดเดียว), useIsMobile.js, markerScale.js, timeFrame.js,
│                      #   downtimeAlarm.js, personAlarm.js, lineHierarchy.js, companyCalendar.js,
│                      #   otPeriods.js, dateFormat.js, useImgBox.js
├── lib/               # logic เฉพาะโดเมน (pmNotify, pmDailyAlarm, pmExportPDF/Excel, changePointChecklist)
└── pages/             # ~35 หน้า — ชื่อไฟล์ตรงกับ route (⚠️ operator.jsx ตัวพิมพ์เล็ก)

supabase/
├── migrations/        # ทุกการเปลี่ยน schema ต้องมีไฟล์ที่นี่ (ดู docs/sql/00_schema_snapshot_*.sql = โครงตารางทั้งหมด)
└── functions/         # 11 ตัว (ซอร์สอยู่ใน repo ครบ) — รายชื่อ/กติการายตัว ดู docs/modules/edge-functions.md
                       #   ที่ต้องรู้ข้าม session: create-user/delete-user/reset-user-password = admin-only
                       #   (กันลบตัวเอง/ลบ admin · validate role กับ enum ผ่าน RPC get_user_roles ห้าม hardcode)
                       #   · หน้า Login **ไม่แยก** "ไม่พบบัญชี" vs "รหัสผิด" (RPC login_email_exists ถอด 12/10 ·
                       #     ด่าน login-no-email-oracle) · 11/12 เพิ่มตรวจ "รูปแบบ" x@y ไม่มีเว้นวรรค ฝั่งจอ
                       #     (ไม่ถาม DB) ⇒ ผิดรูป = "ไม่มีชื่อผู้ใช้นี้" · รูปถูกแต่ล้ม = ข้อความรวมเหมือนเดิม

docs/                  # บังคับอ่าน: ENGINEERING-PRINCIPLES.md (ทุกงาน) · UI-CONVENTIONS.md (งาน UI) ·
                       #   PERMISSIONS-DESIGN.md (สิทธิ์/role) · OBEYA-KPI-SOURCES.md (ก่อนแตะ KPI)
                       #   ที่เหลือดูชื่อไฟล์เอาใน docs/ — เปิดเฉพาะที่เกี่ยวกับงานที่ทำ
                       #   📌 **ออกแบบไว้แล้ว ยังไม่ลงมือ — ห้ามหยิบไปทำเองจนกว่า user สั่ง:**
                       #     IATF16949-GAP-REVIEW · IDENTITY-NOTIFY-DESIGN (แกนสิทธิ์อยู่
                       #       PERMISSIONS-DESIGN.md ห้ามแก้ข้ามไฟล์) · FINANCIAL-GAP-ANALYSIS
                       #       (⚠️ ห้ามใส่ราคาขายเป็นคอลัมน์ใน parts_master ฝั่ง DR — anon อ่านได้ทั้งตาราง) ·
                       #     LOCAL-SERVER-MIGRATION-SPEC (มี 8 จุด hardcode URL Supabase ที่ต้องแก้ก่อนย้าย)
                       #     KPI-RAW-INPUT-DESIGN (26/11 · กรอกตัวเลขดิบให้ระบบคิด KPI — รอ user เคาะคำถาม §5 ก่อน)
                       #     E-WORKFLOW-DESIGN — **เฟส 1 ลงแล้ว 13/11** (docs/modules/e-workflow.md) · เฟส 2+ (bound/SLA/ขนาน/
                       #       มอบอำนาจ/เอา flow เดิมเข้า) ยังห้ามหยิบเองจนกว่า user สั่ง · ตาราง wf_* ต้องอยู่ Main
                       #     MARKETING-QNEX-DESIGN (ต้นน้ำ Marketing → NM → โรงงาน · ตาราง mkt_* ต้องอยู่ Main ·
                       #       ชุดตัวอย่าง FORD มีราคา/PO — อยู่นอก git · flowchart ของ Marketing อยู่ docs/marketing/)
                       #     GROUP-ADMIN-DESIGN (11/12 · ชั้นผู้ดูแล + ค่าตั้งต่อบริษัท บน INET เท่านั้น — รอ user เคาะ D1–D6 ก่อน)
                       #   ⚠️ ไฟล์ *-DESIGN.md ที่ "ทำแล้ว" = เหตุผลเบื้องหลัง · ของจริงอยู่ docs/modules/
```

> **📡 SCADA / ข้อมูลเครื่องจักร realtime — ดู `docs/SCADA_REALTIME_DESIGN.md` ก่อนลงมือเสมอ (2026-08-06)**
> ทิศทางที่ตกลงไว้: ให้ SCADA เป็น **"เซ็นเซอร์"** ส่ง raw data (stroke/สถานะเครื่อง/เวลาหยุด) เข้ามา
> แล้ว **ESM เป็นเจ้าของสูตร** — `src/utils/oee.js` ยังเป็น single source of truth เหมือนเดิม
> **ห้ามให้ระบบภายนอกคำนวณ OEE เองแล้วเอาเลขมาโชว์** (มี OEE 2 ชุด = เถียงกันว่าจะเชื่อจอไหน)
> หลักการ: **SCADA = ข้อเท็จจริง · คน = เหตุผล** (เครื่องบอกได้ว่าหยุดตอนไหน บอกไม่ได้ว่าทำไม · และ**ไม่มีทางรู้ NG** → Q ยังต้องมาจากคนเสมอ)
> ⚠️ ข้อที่มองข้ามบ่อย: ปริมาณแถวจะโต **×113 ถึง ×450** จากที่คนกรอกวันนี้ (DR ตอนนี้ 36MB/500MB) · micro-stop ต้องแยกเป็น P ไม่ใช่ A · **1 stroke งานคู่ = 2 ชิ้น** (ต้องมี `pieces_per_stroke` ไม่งั้นยอดหายครึ่ง)

---


---

## ของกลางที่ใช้บ่อย — ตัวอย่างการเรียก (ย้ายมาจาก CLAUDE.md §Patterns 2026-10-06)

> ย้ายมาเพราะเป็น **ตัวอย่างโค้ด** ไม่ใช่กฎ (กฎรับเข้า CLAUDE.md ข้อ 2) — CLAUDE.md เหลือแค่ชื่อของกลาง

### Toast (singleton · `src/components/Toast.jsx`)
```js
import { toast } from '../components/Toast'
toast.success('บันทึกสำเร็จ')
toast.error('เกิดข้อผิดพลาด')
toast.info('กำลังโหลด...')
```

### UserContext (`src/App.jsx`)
```js
const { role, lineId, team, section, sections, fullName } = useContext(UserContext)
// sections = ขอบเขตส่วนงานผลลัพธ์สุดท้าย (array · [] = ไม่จำกัด)
```

### ไฟล์แนบ (รูป + เอกสาร) — `src/utils/fileAttach.js` (ของกลาง 2026-11-01)
```js
import { uploadAttachmentInfo, removeAttachment, attachFileName, isImageAttachment, ATTACH_MAX_MB } from '../utils/fileAttach'
import FilePick from '../components/FilePick'

const info = await uploadAttachmentInfo('ojt-files', `ojt/${id}`, file)  // null = ปฏิเสธ/ล้ม (toast แล้ว)
// → { url, name, size, type } · HEIC→JPEG · GIF มีเพดาน · รูปบีบ 2560px · uploadOpts() ในตัว
removeAttachment('ojt-files', url)        // best-effort
<FilePick onFile={addFile} label="📎 แนบรูป / เอกสาร" />
```
🔴 **ห้ามก๊อปสูตรอัปไฟล์ไปไว้ในหน้า** — ย้ายออกมาจาก `NpiUi.uploadNpiFile` 01/11
(`uploadNpiFile`/`removeNpiFile`/`FilePick`/`fileName` ของ NpiUi = wrapper บางๆ ของตัวนี้ · จอ NPI ไม่เปลี่ยน)
· bucket ใหม่ต้องสร้างใน migration พร้อม policy 4 cmd (ต้นแบบ `20261101_ojt_attachments_main.sql`)

### Skill Fit Scoring (`src/utils/` — ใช้ในหน้าจัดคนเข้าสถานี)
```js
skillFit(reqs, skillMap)  // src/utils/skillFit.js (ของกลาง 2026-10-12) — null = จุดไม่ตั้งทักษะ · details มี assessed
skillMapOf(employeeSkillRows)
// ⚠️ ยังมีสำเนาเดิม computeFit ใน Management/Dashboard/OrderTrace (คืน 100 vs null ต่างกันเมื่อจุดไม่ตั้ง) — ของใหม่ห้ามก๊อปเพิ่ม
fitColor(score)                // Management.jsx — 100 ม่วง | 75+ เขียว | 50+ เขียวอ่อน | 25+ ส้ม | <25 แดง
```

### ของกลางเพิ่ม 2026-10-13
- **`src/utils/useMasterRows.js`** — สถานะโหลด "ทะเบียนที่ช่องเลือกใช้" → `{ rows, failed, stale, message, loading, reload }`
  · `registryFailText(ชื่อทะเบียน, stale)` = ข้อความมาตรฐานข้างช่อง **ห้ามแต่งเองในหน้า**
  · hook ทะเบียนทุกตัวคง default export เดิม (คืนแถวล้วน) + เพิ่ม `use<X>State()` ให้ช่องเลือก
  · อ่านผลล้มต่อคีย์จาก `masterLoadState(key)` ใน `masterCache.js` — **`cachedMaster` ไม่ throw ⇒ รอ `catch` ไม่มีวันรู้**
  · ส่งเข้า prop `loadFail` ของ `<SearchSelect>` (UI-CONVENTIONS §6.26)
- **`src/utils/mapPool.js`** (05/12) — `await mapPool(list, async (x, i) => …, limit = 6)` แทน `for … await db(x)` เมื่อแต่ละรอบ**ไม่ขึ้นต่อกัน** (update ตำแหน่งบนผังทีละ id ฯลฯ) · ผลเรียงตามลำดับเดิม · error แรก = หยุดหยิบตัวใหม่แล้วโยนออก · 🔴 ห้ามใช้กับงานที่ลำดับมีผล (เลขรันนิ่ง · CAS ต่อเนื่อง · รอบถัดไปอ่านค่ารอบก่อน) และลูปที่ต้องจับ error รายแถว (เช่น 23505 ซ้ำ) · ใช้แล้วที่ย้อน (undo) ของ TransportMapEditor · FactoryMap · MtnMachineLayout · DieLayout · RackMap

### ของกลางเพิ่ม 2026-12-21 (รวมโค้ดที่ก๊อปซ้ำ · ด่าน `sharedHelpers.test.mjs`)
| ต้องการ | ใช้ | เดิม |
|---|---|---|
| กันอักขระ HTML / ฝังรูปในใบพิมพ์ | `esc` · `urlToDataUrl` (`src/lib/printHelpers.js`) — โหลดรูปไม่ได้/404 = `''` | ก๊อป ~20 ไฟล์ · 16 ไฟล์ไม่เช็ค `res.ok` |
| นาที → "1 ชม. 30 น." | `fmtHourMin` (`src/utils/duration.js`) · อยากปัดเป็นวัน = `fmtDur` | 10 ตัว เขียนไม่เหมือนกัน |
| บวก/ลบวัน | `addDaysStr` (`src/utils/workDate.js`) | 8 ตัว |
| ค่ากลาง | `median` (`src/utils/median.js`) | 5 ตัว |
| PLANNER ของบอร์ด Heijunka | `plannerChipsOf` (`src/utils/plannerChips.js`) | Dashboard + Management |
| โครงหน้ากิจกรรม (ปี · เมนูย่อย · กลยุทธ์/แผนงาน/ทีม) | `useActivityPage` (`src/utils/useActivityPage.jsx`) | 4 หน้า |
| หาช่องค้นหาของหน้า | `findSearchInput` · `pushValue` (`src/utils/pageSearch.js`) | PageHeader + TopHeader |

## 📂 หน้าที่แยกแท็บเป็นไฟล์ในโฟลเดอร์ย่อย (refactor รอบ D · 2026-12-04)

ย้ายข้อความโค้ดมาตรงตัว **ไม่ได้แก้ตรรกะ** (เทียบ DOM ทุกแท็บก่อน/หลังใน harness = เหมือนเดิมทุกตัวอักษร)
· เอกสารเก่าที่เขียน "`Report.jsx` บรรทัด …" ให้หาในไฟล์แท็บตามตารางนี้

**`/report` + `/skills-report` — `src/pages/Report.jsx`** (เหลือหัวหน้า + สลับแท็บ · ลำดับ `TABS` = เลข `?tab=` เดิม)

| `?tab=` | แท็บ | ไฟล์ |
|---|---|---|
| 0 | รายวัน | `src/pages/report/DailyTab.jsx` |
| 1 | รายพนักงาน | `src/pages/report/PerEmployeeTab.jsx` |
| 2 | Log จุดงาน | `src/pages/report/StationLogTab.jsx` |
| 3 | สรุปช่วงเวลา | `src/pages/report/RangeTab.jsx` |
| 4 | 4M Changes (+ แผงทะเบียนเอกสาร · อนุมัติ SV/QA) | `src/pages/report/FourMTab.jsx` |
| 5 | Skill Matrix | `src/pages/report/SkillMatrixTab.jsx` |
| 6 | ค่าฝีมือ | `src/pages/report/SkillAllowanceTab.jsx` |
| 7 | ใบบันทึกการมาทำงาน | `src/pages/report/AttendanceFormTab.jsx` |
| 8 | Multi-Skill Form | `src/pages/report/MultiSkillFormTab.jsx` |
| 9 | จองรถ OT (+ master รถ/จุดรับส่ง) | `src/pages/report/OtTransportBookingTab.jsx` |
| — | ตัวช่วยที่ใช้ ≥ 2 แท็บ (CSV · scope · Loader · โลโก้ใบพิมพ์ ฯลฯ) | `src/pages/report/shared.jsx` |

**`/daily-report` — `src/pages/DailyReport.jsx`** (หัวหน้า + สลับแท็บ + **แท็บ Live ยังอยู่ไฟล์นี้** — เป็นฟังก์ชันเดียว ~7,400 บรรทัด แยกต่อต้องแก้โครง ไม่ใช่แค่ย้าย)

| `?tab=` | ไฟล์ |
|---|---|
| `live` | `src/pages/DailyReport.jsx` (`LiveTab`) |
| `stale` | `src/pages/dailyReport/StaleTab.jsx` |
| `history` | `src/pages/dailyReport/HistoryTab.jsx` |
| `export` | `src/pages/dailyReport/ExportTab.jsx` |
| `setup` | `src/pages/dailyReport/SetupTab.jsx` (+ `DefectTypeSetup` `BreakLineRules` `BreakPolicySetup` `DowntimeTypeSetup` · `ProductSetup` เดิมลบแล้ว 04/12 — ตั้งค่าพาร์ทใช้ `/products`) |
| — | `src/pages/dailyReport/shared.jsx` (ตัวช่วยที่ Live + แท็บอื่นใช้ร่วม: `workDate` `today` `TimeInput24` `Field` สไตล์ปุ่ม ฯลฯ) |

### `/products` → `src/pages/ProductMaster.jsx` + `src/pages/productMaster/` (แตกไฟล์ใหญ่ 04/12)

แท็บสินค้า + สลับแท็บ + modal แก้สินค้า ยังอยู่ `ProductMaster.jsx` · แผงอื่นย้ายข้อความมาตรงตัว:

| แผง | ไฟล์ |
|---|---|
| BOM (`BOMPanel` + `OpStepsPanel`) | `src/pages/productMaster/BomPanel.jsx` |
| Material Master (`PartsMasterPanel`) | `src/pages/productMaster/PartsMasterPanel.jsx` |
| Packaging | `src/pages/productMaster/PackagingPanel.jsx` |
| Kanban Std | `src/pages/productMaster/KanbanStdPanel.jsx` |
| Export | `src/pages/productMaster/ExportPanel.jsx` |
| — | `src/pages/productMaster/shared.jsx` (สไตล์ `inputSt`/`btnPrimary`/`btnSecondary` · `TH`/`TD` · `PartsPickModal`) |

- ด่านอ่านหน้านี้รวมทั้งชุดผ่าน `readSrc('src/pages/ProductMaster.jsx')` (ตาราง `SPLIT_PAGES` ใน `regressionGuards.test.mjs` — **แตกหน้าใหม่ = เติมแถวในตารางนี้**)

### `/heijunka` → `src/pages/HeijunkaKanban.jsx` + `src/pages/heijunkaKanban/` (แตกไฟล์ใหญ่ 04/12)

หน้าหลัก (สลับมุมมอง `?view=` · โหลดข้อมูล · handler ทุกตัว · `PlannerStrip` `OnDemandStrip` `KanbanCardGrid` `ReceiveModal`) ยังอยู่ `HeijunkaKanban.jsx` · บอร์ดย้ายข้อความมาตรงตัว:

| บอร์ด | ไฟล์ |
|---|---|
| คลังรวม (`UnifiedStoreBoard`) | `src/pages/heijunkaKanban/UnifiedStoreBoard.jsx` |
| บอร์ดสโตร์รายไลน์ (`StoreBoardView`) | `src/pages/heijunkaKanban/StoreBoardView.jsx` |
| ไทม์ไลน์ส่งของ + รอบส่ง (`DeliveryTimelineBoard` `DeliveryRoundsPanel`) | `src/pages/heijunkaKanban/DeliveryBoards.jsx` |
| ดึงงาน (`PullBoard`) | `src/pages/heijunkaKanban/PullBoard.jsx` |
| — | `src/pages/heijunkaKanban/shared.jsx` (ของที่ใช้ >1 ไฟล์: `card` `chip` `LineBoardLink` สถานะ/โซน `LOT_STATUS` `WIP_*` `PURCHASE_*` `QueueCard` ฯลฯ) |

- ด่านอ่านรวมทั้งชุดผ่าน `readSrc('src/pages/HeijunkaKanban.jsx')` (แถวใน `SPLIT_PAGES`)

### `/pm-check` (+ แท็บ AM ของ `/daily-checker`) → `src/pages/PMCheckData.jsx` + `src/pages/pmCheckData/` (แตกไฟล์ใหญ่ 07/12)

หน้าหลัก `PMCheckData` (โหลดเครื่อง/จุดตรวจ · `handleSave` · ส่งออก · ทุกแท็บ) ยังอยู่ไฟล์เดิม · คอมโพเนนต์ย่อยย้ายข้อความมาตรงตัว:

| ชิ้น | ไฟล์ |
|---|---|
| ใบรวมสถานี AM (`AmStationSheet`) | `src/pages/pmCheckData/AmStationSheet.jsx` |
| ประวัติ + อนุมัติ/ตีกลับ + ตรวจซ้ำ NG (`HistoryModal` `NgRecheckPanel`) | `src/pages/pmCheckData/HistoryModal.jsx` |
| รูปเครื่อง + หมุดจุดตรวจ (`JigSpinCheck` `CpZoom` `cpCheckStatus` `PIN_*`) | `src/pages/pmCheckData/JigSpinCheck.jsx` |
| แถวกรอกผล (`VariableRow` `AttrRow` `MeasureRow` `CpImage`) | `src/pages/pmCheckData/CheckRows.jsx` |
| แถวกรอกค่าชิม (`ShimRecordSection`) | `src/pages/pmCheckData/ShimRecordSection.jsx` |
| — | `src/pages/pmCheckData/shared.jsx` (ของที่ใช้ >1 ไฟล์: `S` `computeAvg` `measureStatus` `overallOf` `buildResultRows` `ngTopicsOf` `inspNotifLink` `stampPlansAfterCheck` `AmNotDueBar` ฯลฯ) |

- ด่านอ่านรวมทั้งชุดผ่าน `readSrc('src/pages/PMCheckData.jsx')` (แถวใน `SPLIT_PAGES`) · `am-station-no-shim` อ่าน `AmStationSheet.jsx` ทั้งไฟล์

### `/manpower-board` → `src/pages/ManpowerBoard.jsx` + `src/pages/manpowerBoard/` (แตกไฟล์ใหญ่ 07/12)

หน้าหลัก `ManpowerBoard` (โหลดข้อมูล · `buildManpowerBoard` · สลับแท็บ · แผงตั้งค่า) ยังอยู่ไฟล์เดิม · แท็บ/มุมมองย้ายข้อความมาตรงตัว:

| ชิ้น | ไฟล์ |
|---|---|
| ผังกำลังคน (`OrgTab` `TeamColumn` `SkillCard` `PersonChip` `ActingTag` `FlexTag`) | `src/pages/manpowerBoard/OrgTab.jsx` |
| ผังกำลังคนโหมด TV (`OrgTv` `TvCard` `MiniPerson`) | `src/pages/manpowerBoard/OrgTv.jsx` |
| ผัง LAYOUT สลับมุมมอง (`LayoutTab`) | `src/pages/manpowerBoard/LayoutTab.jsx` |
| ภาพรวมโรงงาน (`FactoryStaffView`) | `src/pages/manpowerBoard/FactoryStaffView.jsx` |
| ผังรายไลน์ (`LineLayoutView` `LayoutMap` `LineSidePanel` `StationModal` `SkillGapTable`) | `src/pages/manpowerBoard/LineLayoutView.jsx` |
| ป้ายสถานะ 4M (`FourMTab` `FourMTv` `FourMCard`) | `src/pages/manpowerBoard/FourMTab.jsx` |
| แท็บจัดคน (`StaffingTab`) | `src/pages/manpowerBoard/StaffingTab.jsx` |
| แท็บประวัติ (`HistoryTab`) | `src/pages/manpowerBoard/HistoryTab.jsx` |
| — | `src/pages/manpowerBoard/shared.jsx` (ของที่ใช้ >1 ไฟล์: `Photo` `RoleTag` `Counter` `AttendDot` `HelperTag` `topSkills` `slotText` `EmptySlot` `STAFF_TONE` `useShiftOfEmp` `useWidth` `useAutoPage` ฯลฯ) |

- ด่านอ่านรวมทั้งชุดผ่าน `readSrc('src/pages/ManpowerBoard.jsx')` · 3 ด่าน `manpower-layout-*` สแกนโฟลเดอร์ย่อยด้วย · `staffKindGuard` ตรวจทุกไฟล์ในโฟลเดอร์ย่อย

### `/pm-setup` (+ แท็บตั้งค่าของ `/pm`) → `src/pages/PMSetup.jsx` + `src/pages/pmSetup/` (แตกไฟล์ใหญ่ 07/12)

หน้าหลัก `PMSetup` (โหลดรายการเครื่อง · กรอง · ถอดออกจากแผนก) ยังอยู่ไฟล์เดิม · ย้ายข้อความมาตรงตัว:

| ชิ้น | ไฟล์ |
|---|---|
| โมดัลตั้งค่าเครื่อง + จุดตรวจ (`EquipmentModal` · `handleSave` · `handleTransfer` · อัปโหลดรูป · `newCheckpoint` `groupCheckpoints` `equipTypeOfMachine` `DEPT_COLORS` `CATEGORY_TYPE_META`) | `src/pages/pmSetup/EquipmentModal.jsx` |
| การ์ดจุดตรวจ (`CheckpointCard`) | `src/pages/pmSetup/CheckpointCard.jsx` |
| ตารางรายการเครื่อง (`EquipmentTable`) | `src/pages/pmSetup/EquipmentTable.jsx` |
| — | `src/pages/pmSetup/shared.jsx` (`S` `tintOf` `getPublicUrl`) |

- ด่านอ่านรวมทั้งชุดผ่าน `readSrc('src/pages/PMSetup.jsx')` · allow `jig-images-via-dept` มีทั้งหน้าหลัก (ถอดออกจากแผนก) และ `EquipmentModal.jsx` · ทะเบียน `UPLOAD_SITES` ชี้ `EquipmentModal.jsx`
- 🔴 หน้าหลักมี `const handleSaved` — ด่านที่หา `handleSave` ของโมดัลต้องหา `handleSave =` ตรงตัว (ชุดไฟล์อ่านหน้าหลักก่อน ⇒ `indexOf('const handleSave')` เจอ `handleSaved` ตัดผิดที่ หลวมเงียบ · เจอ 07/12)

### `/qa` → `src/pages/QualityControl.jsx` + `src/pages/qualityControl/` (แตกไฟล์ใหญ่ 07/12)

หน้าหลัก `QualityControl` (แท็บ `TABS` · กลุ่มแท็บ `QC_TAB_GROUPS` · ขอบเขต `qaViewScope` · แท็บที่เป็น component กลาง เช่น `QaMoPending`/`QualityBins mode="queue"`) ยังอยู่ไฟล์เดิม · ย้ายข้อความมาตรงตัว:

| ชิ้น | ไฟล์ |
|---|---|
| Dashboard คุณภาพ (`QualityDashboard` · `prodQty`) | `src/pages/qualityControl/QualityDashboard.jsx` |
| SPC / Cp-Cpk (`SPCTab` · `cpkColor` `cpkVerdict` `fmtNum` `SPC_SRC_SEG` · CSV ค่าวัด) | `src/pages/qualityControl/SPCTab.jsx` |
| NCR (`NCRTab` · `createNCR` `updateNCR` `cancelNCR` · `NCR_STATUS` `DISPO` `NCR_STATUS_SEG`) | `src/pages/qualityControl/NCRTab.jsx` |
| CAPA / 8D (`CAPATab` · `D_FIELDS` `CAPA_STATUS`) | `src/pages/qualityControl/CAPATab.jsx` |
| เครื่องมือวัด (`InstrumentTab` · `nextDue` `calState`) | `src/pages/qualityControl/InstrumentTab.jsx` |
| — | `src/pages/qualityControl/shared.jsx` (`STATUS_SEG` `fmtD` `Chip` `KpiCard` `Modal` `Field` สไตล์ `inputSt` `btnSt` `cardSt` `thSt` `tdSt`) |

- ด่านอ่านรวมทั้งชุดผ่าน `readSrc('src/pages/QualityControl.jsx')` (`qa-view-scope-shared` · `qa_ncr` neq · `morepair` · `QualityBins mode="queue"` · handler เช็คสิทธิ์ NCR) · `page-scope-single-entry` สแกนโฟลเดอร์ย่อยด้วย

### `/event-log` (CQI-15) → `src/pages/EventLog.jsx` + `src/pages/eventLog/` (แตกไฟล์ใหญ่ 07/12)

หน้าหลัก `EventLog` (โหลดข้อมูล · ขอบเขตไลน์ `lineScope` · บันทึกใบ · `loadDocForms()` ตอนโหลดโมดูล) ยังอยู่ไฟล์เดิม · ย้ายข้อความมาตรงตัว:

| ชิ้น | ไฟล์ |
|---|---|
| ฟอร์มบันทึกเหตุการณ์ (`CreateEventForm` · `TimeInput24`) | `src/pages/eventLog/CreateEventForm.jsx` |
| รายการเหตุการณ์ (`EventList`) | `src/pages/eventLog/EventList.jsx` |
| โมดัลรายละเอียด + อนุมัติรายฝ่าย + ผลตรวจ (`EventDetailModal` · `canActForCqiRole`) | `src/pages/eventLog/EventDetailModal.jsx` |
| ส่งออก Excel / PDF (`exportExcel` `exportPDF` · `ROLE_TO_DEPT` `DEPT_ORDER` · xlsx lazy) | `src/pages/eventLog/exportEventLog.jsx` |
| — | `src/pages/eventLog/shared.jsx` (`CAT_META` `STATUS_META` `ROLE_META` `calcDuration` `getApprovedAt` `fmtTime`) |

- ด่านอ่านรวมทั้งชุดผ่าน `readSrc('src/pages/EventLog.jsx')` (`scope-copies-swept`)

### `/adoption-outlook` → `src/pages/AdoptionOutlook.jsx` + `src/pages/adoptionOutlook/` (แตกไฟล์ใหญ่ 10/12)

หน้าหลัก `AdoptionOutlook` (สลับแท็บ · โหมดสาธิต `?demo=` · เรียกตัวโหลด · คอมเมนต์ออกแบบของหน้า) ยังอยู่ไฟล์เดิม · ย้ายข้อความมาตรงตัว:

| ชิ้น | ไฟล์ |
|---|---|
| ค่าคงที่ + ตัวนับ + ตัวโหลดภาพรวม (`loadAll` · `WINDOW_DAYS` `DEFAULT_RATE` `DEFAULT_CUT_PCT` · `cnt` `inChunks` `dtMinOf` `fmtNum` `pct`) | `src/pages/adoptionOutlook/data.js` |
| ตัวโหลดแท็บเจาะ 1 กะ (`loadDeepDive` · `pickDeepSession` · `fourMOf` `FOUR_M_WORDS` `EQUIP_SYN` `DEEP_DAYS`) | `src/pages/adoptionOutlook/deepDiveData.js` |
| นิยาม (`DEPTS` · `LEVELS` `lv` · `DIMENSIONS` · `makeDemo`) | `src/pages/adoptionOutlook/definitions.js` |
| แท็บมิติ (`DimensionTab` · `LevelPill`) | `src/pages/adoptionOutlook/DimensionTab.jsx` |
| แท็บเจาะ 1 กะ (`DeepDiveTab` · `StepHead` `ApqBar`) | `src/pages/adoptionOutlook/DeepDiveTab.jsx` |
| แท็บ 4 ระดับ (`LadderTab`) · รายแผนก (`DeptTab` · `SignalRow`) · ROI (`RoiTab`) | `src/pages/adoptionOutlook/LadderTab.jsx` `DeptTab.jsx` `RoiTab.jsx` |
| — | `src/pages/adoptionOutlook/shared.jsx` (`cardSt` `Badge`) |

- ยังไม่มีด่านใน `regressionGuards` ที่อ่านหน้านี้ แต่ลง `SPLIT_PAGES` แล้ว ⇒ ด่านใหม่ใช้ `readSrc` อ่านทั้งชุด · colorBaseline แตกเป็นรายไฟล์

### `/add-user` → `src/pages/AddUser.jsx` + `src/pages/addUser/` (แตกไฟล์ใหญ่ 10/12)

หน้าเป็นคอมโพเนนต์เดียว state ร่วมกันเยอะ ⇒ **ไม่แตกเป็นคอมโพเนนต์ลูก** · state · ตัวโหลด · ฟังก์ชันบันทึก/ลบ/ผูกตัวตน · แถบกรอง ยังอยู่ไฟล์เดิม
ส่วนหน้าจอย้ายเป็น **ฟังก์ชัน `renderX({ …ค่าที่ใช้ })` เรียกตรงตำแหน่งเดิม** (ไม่ใช่ `<X/>`) ⇒ โครง React/state เหมือนเดิมทุกชั้น
🔴 **ฟังก์ชัน `render*` ห้ามเรียก hook** (เป็นฟังก์ชันธรรมดา ไม่ใช่คอมโพเนนต์ · ด่าน lint `rules-of-hooks` จับ) · ใช้ค่าใหม่ใน JSX = เติมชื่อใน `{ … }` ทั้งที่เรียกและที่รับ

| ชิ้น | ไฟล์ |
|---|---|
| ฟอร์มเพิ่ม/แก้ผู้ใช้ (Modal) | `src/pages/addUser/UserModal.jsx` (`renderUserModal`) |
| ตารางผู้ใช้ + แถบ "ตารางถูกกรองด้วยเรื่อง…" | `src/pages/addUser/UserTable.jsx` (`renderUserTable` `renderTableIssueBanner`) |
| 🪪 worklist ตัวตนบัญชี × ฐานพนักงาน | `src/pages/addUser/IdentityQueue.jsx` (`renderIdentityQueue`) |
| 🩺 แถบสรุปงานค้าง | `src/pages/addUser/IssueSummary.jsx` (`renderIssueSummary`) |
| 📋 คิวทบทวนสิทธิ์ | `src/pages/addUser/ScopeReviewQueue.jsx` (`renderScopeReview`) |
| 📚 ตารางอ้างอิงชุดสิทธิ์ | `src/pages/addUser/RoleReference.jsx` (`renderRoleReference`) |
| — | `src/pages/addUser/shared.jsx` (`ROLES` `ROLE_GROUPS` `RoleOptGroups` `REF_LABEL` `emptyForm` `TEAM_DESC` `labelSt` `isMtnTeamRole` `DEPT_ADMIN_ELIGIBLE` `posOpts` `nzThai`) |

- ด่านที่อ่านหน้านี้ (6 จุดใน `regressionGuards`) อ่านรวมทั้งชุดผ่าน `readSrc('src/pages/AddUser.jsx')` · ลง `SPLIT_PAGES` แล้ว

- 🔴 ด่านที่เคยอ่าน `Report.jsx`/`DailyReport.jsx` "ทั้งหน้า" อ่านรวมทั้งชุดผ่าน `readReport()` / `readDaily()` / `readSrc()` ใน `regressionGuards.test.mjs` — **เพิ่มด่านใหม่ของหน้านี้ให้ใช้ตัวนี้** (อ่านไฟล์เดียว = ด่านแบบ "ต้องไม่มี X" ผ่านเปล่า)
- ข้อยกเว้น/ทะเบียนรายไฟล์ (allow · upload · lightbox · staffKind · colorBaseline) ชี้ไฟล์แท็บที่ของนั้นอยู่จริงแล้ว
- 🔴 **ด่านที่ตัดเนื้อฟังก์ชันด้วย "ตัวแรกที่เจอ" (`indexOf`/`match`) เปราะกับการแตกไฟล์** — ชุดไฟล์ต่อกันใหม่ (หน้าหลักก่อน แล้วไฟล์ย่อยเรียงชื่อ) ⇒ ลำดับเปลี่ยน และฟังก์ชันที่ย้ายได้ `export ` นำหน้า · ขอบท้ายแบบ `'\nfunction '` ต้องรับ `export` (`/\n(export )?function /`) ไม่งั้นด่านตัดยาวเกินจนหลวมเงียบ (เจอ 07/12 ที่ `NgRecheckPanel`) · แตกแล้วให้เทียบข้อความที่ด่านตัดได้ ก่อน/หลัง ว่าตรงกัน
- 🔴 ย้ายไฟล์ลงโฟลเดอร์ย่อย: `import('../x')` แบบ dynamic (โหลดตอนกดปุ่ม) ต้องปรับ path ด้วย — สแกน import บนหัวไฟล์อย่างเดียวไม่พอ (เจอ 2 จุดใน ExportTab)
- harness `audit/vite.audit.mjs`: alias `supabaseClient` จับทั้ง path แล้ว — เดิมไฟล์ในโฟลเดอร์ย่อย (`../../supabaseClient`) ได้ path พัง

## 📦 xlsx (SheetJS) มาจาก CDN ทางการ ไม่ใช่ npm (2026-12-04)
- `package.json` ชี้ `"xlsx": "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz"` — SheetJS เลิกออกเวอร์ชันบน npm ตั้งแต่ 0.18.5 (มีช่องโหว่ high 2 ตัว: prototype pollution + ReDoS)
- 🔴 **ห้าม `npm install xlsx` / `npm i xlsx@latest`** — จะได้ 0.18.5 ตัวมีช่องโหว่กลับมา · อัปเกรดให้เปลี่ยน URL เป็นเวอร์ชันใหม่จาก https://cdn.sheetjs.com
- ทุกจุดยังโหลดแบบ `await import('xlsx')` (ไม่เข้าบันเดิลหลัก) · API ที่ใช้ (`read`/`writeFile`/`utils.*`) ไม่เปลี่ยนจาก 0.18.5
