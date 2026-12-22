/* ══ 🧩 wfDashCustom — การ์ด "สร้างเอง" ในแดชบอร์ดลากวาง (เฟส 1 · 2026-12-10 · เฟส 2 · 2026-12-10) ══════════════════════
   user 10/12: "เครื่องมือควรมีคล้ายๆ power bi หรือ excel เลือกตาราง เลือกรูปแบบกราฟ เลือกข้อมูลที่จะแสดง
               หรือนำข้อมูลที่มีในระบบมาคำนวณ" → เคาะ "ทำเฟส 1 เลย ขอดูรูปก่อน merge" → "ทำเฟส 2 ต่อเลย"
   การ์ดเดียว ผู้ใช้เลือก: แหล่งข้อมูล → ตัวกรองของแหล่ง → แบ่งตาม → ตัวชี้วัด (หรือสูตร) → รูปแบบกราฟ · กดแท่ง/แถว = ดูรายการข้างใน
   แหล่ง: กะผลิต · Downtime · ของเสีย (DR) · ใบงาน e-Workflow · เซนเซอร์รายวัน (DR) · KPI ค่าที่กรอกไว้ (Main)
   🔴 "ตัวชี้วัดสำเร็จรูป" — ผู้ใช้เลือกได้ แต่สูตรเป็นของกลางทั้งหมด ห้ามคิดใหม่ในไฟล์นี้:
      · OEE/A/P/Q = ค่าที่ stamp ตอนปิดกะ ถ่วงด้วย `axisOee()` (เหมือนการ์ด OEE รายไลน์ · หน้า OEE)
      · ยอดผลิต = `sessionTotalCount()` (rollup ที่ stamp ตอนปิดกะ · ไม่มีแถวของเสียในมือ — กฎ oee.js §7.2)
      · นาที downtime = `dtRawMin()` เต็ม (เครื่องหยุดกี่นาที · ไม่หักพัก) · หมวด = `dtCategoryOf()` · ประเภท = `dtResolve()` (ชื่อเดียวกับ `dtBucketName`)
      · ชิ้นของเสีย = `defectQtyAll()` (ชุดพาเรโต/รายการ — ไม่ใช่ฐาน %Q) · เครื่อง = ยุบเฉพาะรูปแบบด้วย `machineKey()`
      · ใบงาน: ใบที่เปิดในช่วง = กติกาเดียวกับ `statusCounts()` · เวลาเดินใบ = ปิด−เปิด ของใบที่อนุมัติครบในช่วง (เหมือน `leadTime()`)
      · เซนเซอร์: เฉลี่ย = Σv_sum ÷ Σn ของ `sensor_daily` (เหมือนการ์ด Machine Parameter รายวัน)
      · KPI: เฉพาะค่าที่กรอกไว้ (`kpi_manual_entries`) — 🔴 KPI ที่คิดจากสูตร/ระบบ/รวมจากหน่วยลูกไม่อยู่ในการ์ด (user 10/12 เคาะ
        "เฉพาะค่าที่บันทึกไว้") ⇒ จอต้องเขียนว่ากี่ตัวไม่มีค่า · ตัดสินสีด้วย `scoreDef()` ที่เดียว (ห้ามเทียบเป้าเอง)
   🔢 สูตร (`measure:'calc'`) = ตัวชี้วัด A (+ − × ÷) ตัวชี้วัด B หรือค่าคงที่ — คิด "หลังรวมกลุ่ม" (แบบ measure ของ Power BI)
      ⇒ ค่ารวมทั้งการ์ด = สูตรของยอดรวม (ไม่ใช่ผลรวมของแต่ละแท่ง) · หารศูนย์/ข้อมูลไม่พอ = null
   🔴 ข้อมูลไม่พอ = `null` ห้าม 0 · ป้าย "อื่นๆ/ไม่ระบุ" ไม่ขึ้นอันดับ 1 (ไปท้ายลิสต์ · ไม่เข้าพาเรโต) + จอเขียนว่ากี่รายการ
   🔴 ตัดรายการด้วย topN = จอต้องเขียนว่าซ่อนกี่รายการ (`hidden`)
   ⚠️ pure — ห้าม import supabase · เทส `__tests__/wfDashCustom.test.mjs`
   ═══════════════════════════════════════════════════════════════════════════════════════════════════════ */
import { axisOee } from './obeyaKpi.js';
import { dtRawMin, dtCategoryOf, defectQtyAll, sessionTotalCount, ppmFromDefects, lossMeta } from './oee.js';
import { classifyAbc } from './pareto.js';
import { buildDtIndex, dtResolve, dtTrashStats, NO_MACHINE } from './downtimeCategory.js';
import { sortLineNames } from './lineHierarchy.js';
import { isVague } from './unclassified.js';
import { machineKey } from './machineNo.js';
import { bucketAxis, bucketKey, bucketLabel, addDays } from './timeRange.js';
import { bkkDateStr, WORK_DAY_START_HOUR } from './workDate.js';
import { techRepairMin } from './mtnVendor.js';
import { isMoOpen } from './mtnStepPerm.js';
import { isOpenQaDoc, isCancelledQaDoc } from './qaDocStatus.js';
import { inCardLines } from './wfDashProd.js';
import { scoreDef } from './kpiSetup.js';
import { SESSION_STATUSES_DONE } from './sessionStatus.js';
import { SOURCE_STALE_MIN } from './integrationKinds.js';

/** สถานะใบที่ "ยังค้างอยู่" (รอคนลงมือ) — ต้นฉบับที่นี่ · `wfDash.OPEN_STATUSES` อ้างตัวนี้ (กัน import วน) */
export const WF_OPEN_STATUSES = ['in_progress', 'returned'];

/* ── ทะเบียน (เพิ่มของใหม่ = เพิ่ม 1 entry) ───────────────────────────────────────────────────── */
/** แบ่งตาม — `time` = แกนเวลา (ตามแท่งของแถบเวลา · `month` = รายเดือนตายตัว) */
export const CUSTOM_DIMS = {
  none: { label: 'ไม่แบ่ง (รวมทั้งหมด)' },
  line: { label: 'ไลน์' },
  time: { label: 'ช่วงเวลา (ตามแท่งที่เลือก)', time: true },
  shift: { label: 'กะ' },
  machine: { label: 'เครื่อง' },
  dt_type: { label: 'ประเภท downtime' },
  dt_cat: { label: 'ในแผน / นอกแผน' },
  loss6: { label: 'ประเภทการสูญเสีย (6 Big Loss)' },   // 📊 22/12 ตั้งที่ประเภท downtime (dr_downtime_types.six_big_loss)
  defect_type: { label: 'ประเภทของเสีย' },
  mat: { label: 'MAT (พาร์ท)' },
  wf_def: { label: 'ใบงาน' },
  wf_status: { label: 'สถานะใบ' },
  point: { label: 'จุด / อุปกรณ์' },
  kpi_month: { label: 'เดือน', time: true, month: true },
  kpi_item: { label: 'KPI' },
  kpi_unit: { label: 'หน่วยงาน' },
  kpi_status: { label: 'ผลเทียบเป้า' },
  /* 🔽 15/12 เฟส A (user "เริ่มเฟส A") — ส่วนงานของไลน์ (ทะเบียนไลน์) · ชั้นบนสุดของการเจาะลง ส่วนงาน → ไลน์ → เครื่อง/กะ/MAT */
  section: { label: 'ส่วนงาน' },
  /* 🗂️ 22/12 เฟส C ข้อ 18 — มิติของแหล่งใหม่ (แจ้งซ่อม MTN · Store · QA · 5S · 100P) */
  mo_group: { label: 'กลุ่มปัญหา' },
  open_state: { label: 'เปิดอยู่ / ปิดแล้ว' },
  st_type: { label: 'ประเภทการเคลื่อนไหว' },
  qa_source: { label: 'แหล่งที่พบ' },
  qa_severity: { label: 'ความรุนแรง' },
  customer: { label: 'ลูกค้า' },
  s5_area: { label: 'พื้นที่' },
  s5_type: { label: 'ประเภทการตรวจ' },
  s5_place: { label: 'โรงงาน / สำนักงาน' },
  p_kind: { label: 'ประเภท (100P / CR)' },
  p_dept: { label: 'หน่วยงาน' },
  p_group: { label: 'กลุ่ม' },
  /* 🧩 22/12 user "เติม BI ก่อนแล้วค่อยตัด" — มิติที่การ์ดเก่ามีแต่การ์ด BI ยังไม่มี */
  wf_step: { label: 'ขั้นที่รออยู่' },            // งานค้าง: ส่งกลับ = รอผู้เปิดใบแก้ (เหมือนการ์ดเก่า "ค้างอยู่ที่ขั้นไหน")
  wf_person: { label: 'คนที่ต้องลงมือ' },          // งานค้าง: 1 ใบรอได้หลายคน (ใครกดก่อนก็ได้) — เหมือน "ค้างอยู่ที่ใคร"
  wf_doc: { label: 'รายใบ' },                     // งานค้าง: เรียงรอนานสุด = "ใบค้างนานสุด"
  wf_field: { label: 'ค่าในช่องของฟอร์ม' },        // ใบงาน: ต้องเลือกใบงาน + ช่อง (เหมือน "นับใบตามค่าในช่อง")
  s_time: { label: 'เวลา (ตามหน้าต่างที่เลือก)', time: true, live: true },   // เซนเซอร์สด: จุดละ N นาที (SENSOR_LIVE_WINS)
};

/** ตัวชี้วัด — `kind`: sum = รวมได้ · ratio = OEE ถ่วง · avg = เฉลี่ยรายการ · wavg = เฉลี่ยถ่วงจำนวนนาที · max/min · last = ค่าเดือนล่าสุด
 *  ค่าที่ไม่ใช่ sum ห้ามพาเรโต */
export const CUSTOM_MEASURES = {
  oee: { label: 'OEE', unit: '%', kind: 'ratio' },
  oee_a: { label: '%A (Availability)', unit: '%', kind: 'ratio' },
  oee_p: { label: '%P (Performance)', unit: '%', kind: 'ratio' },
  oee_q: { label: '%Q (Quality)', unit: '%', kind: 'ratio' },
  produced: { label: 'ยอดผลิต (ชิ้น)', unit: 'ชิ้น', kind: 'sum' },
  shifts: { label: 'จำนวนกะ', unit: 'กะ', kind: 'sum' },
  dt_min: { label: 'นาทีที่เครื่องหยุด', unit: 'นาที', kind: 'sum' },
  dt_count: { label: 'จำนวนครั้งที่หยุด', unit: 'ครั้ง', kind: 'sum' },
  ng_qty: { label: 'ของเสีย + สงสัย (ชิ้น)', unit: 'ชิ้น', kind: 'sum' },
  ng_count: { label: 'จำนวนครั้งที่ลงของเสีย', unit: 'ครั้ง', kind: 'sum' },
  wf_count: { label: 'ใบที่เปิดในช่วง', unit: 'ใบ', kind: 'sum' },
  wf_approved: { label: 'ใบที่อนุมัติครบในช่วง', unit: 'ใบ', kind: 'sum' },
  wf_lead: { label: 'เวลาเดินใบเฉลี่ย (เปิด → อนุมัติครบ)', unit: 'ชม.', kind: 'avg' },
  wf_lead_med: { label: 'เวลาเดินใบ มัธยฐาน', unit: 'ชม.', kind: 'median' },
  wf_lead_max: { label: 'เวลาเดินใบ นานสุด', unit: 'ชม.', kind: 'max' },
  wf_open_n: { label: 'จำนวนใบค้าง', unit: 'ใบ', kind: 'sum' },      // นับ "ใบ" ไม่ซ้ำ (แบ่งตามคน: 1 ใบอยู่ได้หลายคน)
  wf_wait_max: { label: 'รอที่ขั้นปัจจุบัน นานสุด', unit: 'วัน', kind: 'max' },
  wf_wait_avg: { label: 'รอที่ขั้นปัจจุบัน เฉลี่ย', unit: 'วัน', kind: 'avg' },
  s_last: { label: 'ค่าล่าสุด', unit: '', kind: 'latest', sensorUnit: true },
  s_avg: { label: 'ค่าเฉลี่ย', unit: '', kind: 'wavg', sensorUnit: true },
  s_max: { label: 'ค่าสูงสุด', unit: '', kind: 'max', sensorUnit: true },
  s_min: { label: 'ค่าต่ำสุด', unit: '', kind: 'min', sensorUnit: true },
  s_minutes: { label: 'จำนวนนาทีที่มีค่า', unit: 'นาที', kind: 'sum' },
  kpi_n: { label: 'จำนวนผลรายเดือน', unit: 'ค่า', kind: 'sum' },
  kpi_value: { label: 'ค่าจริง (KPI ที่เลือก)', unit: '', kind: 'last', kpiUnit: true },
  /* 🧪 22/12 เฟส C ข้อ 19 — PPM = `ppmFromDefects()` ของกลาง (ของเสีย line-mode ไม่รวมงานทดลอง ÷ ยอดดี+ของเสีย × 1e6)
     ยอดดี = actual_qty ที่ stamp ตอนปิดกะ (ตัวหารเดียวกับ PPM ใน /qa) ⇒ กะที่ยังไม่ปิดไม่นับ · ยังไม่มียอด = null */
  ppm: { label: 'PPM ของเสีย (ไม่รวมงานทดลอง)', unit: 'PPM', kind: 'ppm' },
  /* 🗂️ 22/12 เฟส C ข้อ 18 — ตัวชี้วัดของแหล่งใหม่ · สูตรเป็นของกลางทั้งหมด:
     เวลาซ่อมของช่าง = `techRepairMin()` (mtnVendor · ตัวเดียวกับ MTTR ในหน้าวิเคราะห์ MTN) · ใบยังไม่ปิด = `isMoOpen()` / `isOpenQaDoc()`
     คะแนน 5S = ค่าเฉลี่ย percent_score ของใบที่ตรวจเสร็จ (กติกาเดียวกับ `monthly()` ของหน้า 5S) · ยอดลด 100P = Σ amount ของ act01_saving */
  mo_count: { label: 'ใบแจ้งซ่อม', unit: 'ใบ', kind: 'sum' },
  mo_open: { label: 'ใบแจ้งซ่อมที่ยังไม่ปิด', unit: 'ใบ', kind: 'sum' },
  mo_ttr: { label: 'เวลาซ่อมเฉลี่ยของช่าง (MTTR)', unit: 'นาที', kind: 'avg' },
  st_count: { label: 'รายการเคลื่อนไหว', unit: 'รายการ', kind: 'sum' },
  st_qty: { label: 'จำนวนชิ้นตามที่บันทึก (ประเภทที่เลือก)', unit: 'ชิ้น', kind: 'sum' },
  ncr_count: { label: 'ใบ NCR', unit: 'ใบ', kind: 'sum' },
  ncr_open: { label: 'ใบ NCR ที่ยังไม่ปิด', unit: 'ใบ', kind: 'sum' },
  ncr_qty: { label: 'ชิ้น NG ในใบ NCR', unit: 'ชิ้น', kind: 'sum' },
  claim_count: { label: 'เคลมลูกค้า', unit: 'ใบ', kind: 'sum' },
  claim_open: { label: 'เคลมที่ยังไม่ปิด', unit: 'ใบ', kind: 'sum' },
  claim_qty: { label: 'ชิ้นที่ลูกค้าเคลม', unit: 'ชิ้น', kind: 'sum' },
  s5_count: { label: 'ใบตรวจ 5S ที่ตรวจเสร็จ', unit: 'ใบ', kind: 'sum' },
  s5_score: { label: 'คะแนน 5S เฉลี่ย', unit: '%', kind: 'avg', dp: 2 },
  p_saving: { label: 'ยอดลดต้นทุน', unit: 'บาท', kind: 'sum' },
  calc: { label: 'สูตร (คำนวณจากตัวชี้วัด)', unit: '', kind: 'calc' },
};

/** ประเภทการเคลื่อนไหวของสต็อกไลน์ (ป้ายเดียวกับหน้า Stock Management) */
export const STOCK_TYPES = [
  { key: 'issue', label: 'จ่ายเข้าไลน์' }, { key: 'consume', label: 'ใช้ผลิต' },
  { key: 'return', label: 'คืน Store' }, { key: 'adjust', label: 'ปรับยอด' },
];

/** แหล่งข้อมูล — ตารางที่เปิดให้เลือก (คัดไว้ · ห้ามเปิดทุกตาราง) · `prod` = ข้อมูลผลิต (ขอบเขตไลน์ + กะ) */
export const CUSTOM_SOURCES = [
  { key: 'session', label: 'กะผลิต', hint: 'รายงานผลิตรายกะ (OEE · ยอดผลิต)', prod: true,
    dims: ['none', 'line', 'time', 'shift', 'section'], measures: ['oee', 'oee_a', 'oee_p', 'oee_q', 'produced', 'shifts', 'ppm', 'calc'] },
  { key: 'downtime', label: 'Downtime', hint: 'ใบเครื่องหยุดของกะในช่วง', prod: true,
    dims: ['none', 'line', 'time', 'shift', 'machine', 'dt_type', 'dt_cat', 'loss6', 'section'], measures: ['dt_min', 'dt_count', 'calc'] },
  { key: 'defect', label: 'ของเสีย', hint: 'ใบลงของเสียของกะในช่วง', prod: true,
    dims: ['none', 'line', 'time', 'shift', 'defect_type', 'mat', 'section'], measures: ['ng_qty', 'ng_count', 'calc'] },
  { key: 'wf', label: 'ใบงาน', hint: 'ใบงาน e-Workflow ที่คุณมีสิทธิ์เห็น',
    dims: ['none', 'time', 'wf_def', 'wf_status', 'wf_field'], measures: ['wf_count', 'wf_approved', 'wf_lead', 'wf_lead_med', 'wf_lead_max', 'calc'] },
  /* ⏳ 22/12 งานค้าง "ณ ตอนนี้" (ไม่ขึ้นกับช่วงเวลา) — แทนการ์ดเก่า ค้างที่ขั้นไหน / ค้างที่ใคร / ใบค้างนานสุด */
  { key: 'wf_open', label: 'งานค้าง (ณ ตอนนี้)', hint: 'ใบที่รออนุมัติ/รอแก้ตอนนี้ — ไม่ขึ้นกับช่วงเวลาที่เลือก', now: true,
    dims: ['none', 'wf_def', 'wf_step', 'wf_person', 'wf_doc'], measures: ['wf_open_n', 'wf_wait_max', 'wf_wait_avg', 'calc'] },
  { key: 'sensor', label: 'เซนเซอร์', hint: 'ค่าเซนเซอร์เครื่องจักร สรุปรายวัน', needs: 'kind',
    dims: ['none', 'time', 'point'], measures: ['s_avg', 's_max', 's_min', 's_minutes', 'calc'] },
  /* 🌡️ 22/12 เซนเซอร์สด (รายนาที 1/8/24 ชม.) — แทนการ์ดเก่า Machine Parameter · ดึงเฉพาะแถวใหม่ทุกนาที (useSensorData) */
  { key: 'sensor_live', label: 'เซนเซอร์ (สด รายนาที)', hint: 'ค่าล่าสุด + แนวโน้มย้อนหลัง 1/8/24 ชม. — ไม่ขึ้นกับช่วงเวลาที่เลือก', needs: 'kind', now: true,
    dims: ['none', 's_time', 'point'], measures: ['s_avg', 's_last', 's_max', 's_min', 's_minutes', 'calc'] },   // ค่าตั้งต้น = เส้นแนวโน้มเฉลี่ย (แบบการ์ดเก่า)
  { key: 'kpi', label: 'KPI', hint: 'ค่า KPI รายเดือนที่กรอกไว้ (ใบ KPI · Obeya)',
    dims: ['none', 'kpi_month', 'kpi_item', 'kpi_unit', 'kpi_status'], measures: ['kpi_n', 'kpi_value', 'calc'] },
  /* 🗂️ 22/12 เฟส C ข้อ 18 — `page` = หน้าเจ้าของข้อมูล: คนที่เข้าหน้านั้นไม่ได้ = การ์ดไม่โหลดและไม่โชว์ตัวเลข
     `scope` = ขอบเขตไลน์ชุดเดียวกับหน้าเจ้าของ (line = `lineScope()` แบบหน้าวิเคราะห์ MTN · stock = แบบหน้า Stock · qa = `qaViewScope()` · none = ไม่ตัด) */
  { key: 'mtn', label: 'แจ้งซ่อม MTN', hint: 'ใบแจ้งซ่อมตามวันที่แจ้ง (วันทำงานตัด 08:00)', page: '/mtn-analysis', scope: 'line',
    dims: ['none', 'line', 'time', 'machine', 'mo_group', 'open_state', 'section'], measures: ['mo_count', 'mo_open', 'mo_ttr', 'calc'] },
  { key: 'store', label: 'สต็อก Store', hint: 'การเคลื่อนไหวสต็อกไลน์ที่อนุมัติแล้ว (ตามวันที่งาน)', page: '/line-stock', scope: 'stock',
    dims: ['none', 'line', 'time', 'st_type', 'mat', 'section'], measures: ['st_count', 'st_qty', 'calc'] },
  { key: 'qa', label: 'QA · NCR', hint: 'ใบ NCR ตามวันที่รายงาน (ไม่นับใบที่ยกเลิก)', page: '/qa', scope: 'qa',
    dims: ['none', 'line', 'time', 'open_state', 'qa_source', 'qa_severity', 'section'], measures: ['ncr_count', 'ncr_open', 'ncr_qty', 'calc'] },
  { key: 'claim', label: 'QA · เคลมลูกค้า', hint: 'เคลมลูกค้าตามวันที่เคลม (ไม่นับใบที่ยกเลิก)', page: '/qa', scope: 'qa',
    dims: ['none', 'line', 'time', 'open_state', 'customer', 'qa_severity', 'section'], measures: ['claim_count', 'claim_open', 'claim_qty', 'calc'] },
  { key: 'act5s', label: 'กิจกรรม 5S', hint: 'ใบตรวจ 5S ที่ตรวจเสร็จ (ตามวันที่ตรวจ)', page: '/activity-5s', scope: 'none',
    dims: ['none', 'time', 's5_area', 's5_type', 's5_place'], measures: ['s5_count', 's5_score', 'calc'] },
  { key: 'act100p', label: 'กิจกรรม 100P', hint: 'ยอดลดต้นทุนรายเดือนของโครงการ 100P / CR', page: '/activity-100p', scope: 'none',
    dims: ['none', 'kpi_month', 'p_kind', 'p_dept', 'p_group'], measures: ['p_saving', 'calc'] },
];
export const sourceOf = (k) => CUSTOM_SOURCES.find(s => s.key === k) || null;
export const isProdSrc = (k) => !!sourceOf(k)?.prod;
/** แหล่ง "ณ ตอนนี้" — ไม่ขึ้นกับช่วงเวลาของหน้า (จอต้องเขียนบอก) */
export const isNowSrc = (k) => !!sourceOf(k)?.now;
export const isSensorSrc = (k) => k === 'sensor' || k === 'sensor_live';

/** หน้าต่างของเซนเซอร์สด · step = จุดละกี่นาที (เฉลี่ยในจุด) — ละเอียดกว่านี้เส้นขาดเป็นจุดๆ (เซนเซอร์ไม่ได้ส่งทุกนาที) */
export const SENSOR_LIVE_WINS = [
  { key: '1h', label: '1 ชม.', min: 60, step: 5 },
  { key: '8h', label: '8 ชม.', min: 480, step: 15 },
  { key: '24h', label: '24 ชม.', min: 1440, step: 30 },
];
export const liveWinOf = (card) => SENSOR_LIVE_WINS.find(w => w.key === card?.win) || SENSOR_LIVE_WINS[1];

/** รูปแบบกราฟ */
export const CUSTOM_CHARTS = [
  { key: 'kpi', label: 'การ์ดตัวเลข' },
  { key: 'bar', label: 'แท่ง/คอลัมน์' },
  { key: 'line', label: 'เส้น' },
  { key: 'pareto', label: 'พาเรโต' },
  { key: 'table', label: 'ตาราง' },
  /* 📊 15/12 เฟส A — วงกลม (ค่ารวมได้ ไม่ใช่แกนเวลา) · พื้นที่ (แกนเวลา) · กระจาย (ต้องมีตัวชี้วัดที่สอง) · เกจ (ไม่แบ่ง) */
  { key: 'pie', label: 'วงกลม' },
  { key: 'area', label: 'พื้นที่' },
  { key: 'scatter', label: 'กระจาย (XY)' },
  { key: 'gauge', label: 'มาตรวัด' },
  /* 📊 22/12 user "1-9 ลุยเลย" — ชนิดตาม Excel/Power BI (ตรรกะทั้งหมดอยู่ไฟล์นี้ ตัววาดแค่วาด) */
  { key: 'matrix', label: 'เมทริกซ์สี (Matrix)' },
  { key: 'waterfall', label: 'น้ำตก (Waterfall)' },
  { key: 'hist', label: 'ฮิสโทแกรม (Histogram)' },
  { key: 'treemap', label: 'Treemap' },
  { key: 'box', label: 'Box plot' },
];
/** เรียงแถว (แกนที่ไม่ใช่เวลา) · auto = ลำดับตามชนิด (ไลน์ = ทะเบียน · กะ = ตายตัว · อื่นๆ = มาก→น้อย) */
export const CUSTOM_SORTS = [
  { key: 'auto', label: 'ตามชนิด' }, { key: 'desc', label: 'มาก → น้อย' }, { key: 'asc', label: 'น้อย → มาก' }, { key: 'label', label: 'ตามชื่อ' },
];
/** ทิศของเป้า — สูงดี (OEE/ยอดผลิต) · ต่ำดี (downtime/ของเสีย) */
export const CUSTOM_BETTER = [{ key: 'high', label: 'สูงกว่าเป้า = ดี' }, { key: 'low', label: 'ต่ำกว่าเป้า = ดี' }];
/** แบ่งชุดย่อยได้ไม่เกินนี้ ที่เหลือยุบเป็น "อื่นๆ" (สีแยกกันออก + ตำนานอ่านได้) */
export const SERIES_MAX = 6;
export const CUSTOM_TOPN = [10, 20, 0];   // 0 = ทั้งหมด
export const CUSTOM_SHIFTS = ['', 'day', 'night'];
export const CALC_OPS = [
  { key: '+', label: '+' }, { key: '-', label: '−' }, { key: '*', label: '×' }, { key: '/', label: '÷' },
];
/* 🔢 22/12 เฟส C ข้อ 19 (user "ทำเลยสิ") — สูตรเกิน 2 ตัว: A op B op C op D (สูงสุด 4 ตัว) · × ÷ คิดก่อน + − (เหมือน Excel / Power BI)
   เก็บแบบเดิม { a, op, b, k } + `more: [{ op, m, k }]` (m = ตัวชี้วัด · ว่าง = ใช้ค่าคงที่ k) ⇒ การ์ดเก่าไม่ต้องแปลง */
export const CALC_MAX_TERMS = 4;
/* ⏱️ เฟส C ข้อ 19 — คิดตามเวลา (แกนเวลาเท่านั้น) · ทุกตัวคิดใหม่จากรายการจริงของช่วงนั้นด้วยสูตรกลางเดิม (OEE ถ่วงใหม่ ไม่ใช่เฉลี่ยของเฉลี่ย) */
export const CUSTOM_TCALCS = [
  { key: '', label: 'ไม่คิดเพิ่ม' },
  { key: 'prev', label: 'เปลี่ยนจากช่วงก่อน (เช่น เทียบเดือนก่อน)' },
  { key: 'prev_pct', label: 'เปลี่ยนจากช่วงก่อน (%)' },
  { key: 'ytd', label: 'สะสมตั้งแต่ต้นปี' },
  { key: 'ma', label: 'ค่าเฉลี่ยเคลื่อนที่' },
];
export const CUSTOM_MA_N = [3, 6, 12];
const SHIFT_LABEL = { day: 'กะเช้า', night: 'กะดึก' };
const KPI_STATUS = { good: { label: 'ถึงเป้า (เขียว)', ord: 0 }, warn: { label: 'ถึง Commitment (เหลือง)', ord: 1 }, bad: { label: 'ไม่ถึง (แดง)', ord: 2 }, unknown: { label: 'ยังไม่ตั้งเป้า', ord: 3 } };

/** ค่าตั้งต้นของการ์ดใหม่ · `calc` = { a, op, b, k, label, unit } (ใช้เมื่อ measure='calc') */
export const CUSTOM_DEFAULT = { src: 'session', dim: 'line', measure: 'oee', chart: 'bar', shift: '', topN: 10 };
const CALC_DEFAULT = { a: '', op: '/', b: '', k: '', label: '', unit: '' };

/** ตัวชี้วัดที่ใส่ในสูตรได้ (ของแหล่งนั้น ยกเว้นสูตรเอง) */
export const calcMeasuresOf = (srcKey) => (sourceOf(srcKey)?.measures || []).filter(k => k !== 'calc');

/** ส่วนของสูตรเรียงซ้าย → ขวา · terms[i] = { m (ตัวชี้วัด) | k (ค่าคงที่) } · ops[i] อยู่ระหว่าง terms[i] กับ terms[i+1] */
export function calcTerms(card = {}) {
  const c = card.calc || {};
  const terms = [{ m: c.a || '', k: '' }, { m: c.b || '', k: c.b ? '' : (c.k ?? '') }];
  const ops = [c.op];
  for (const t of (Array.isArray(c.more) ? c.more : []).slice(0, CALC_MAX_TERMS - 2)) {
    terms.push({ m: t?.m || '', k: t?.m ? '' : (t?.k ?? '') });
    ops.push(t?.op);
  }
  return { terms, ops };
}

/** คิดสูตรจากค่าของแต่ละส่วน — × ÷ ก่อน + − · ส่วนไหนไม่มีค่า/หารศูนย์ = null (ห้าม 0) */
export function evalCalc(vals = [], ops = []) {
  if (!vals.length || vals.some(v => v == null || !Number.isFinite(v))) return null;
  const acc = [vals[0]], accOps = [];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i] === '*' || ops[i] === '/') {
      const r = applyOp(acc[acc.length - 1], ops[i], vals[i + 1]);
      if (r == null) return null;
      acc[acc.length - 1] = r;
    } else if (ops[i] === '+' || ops[i] === '-') { acc.push(vals[i + 1]); accOps.push(ops[i]); }
    else return null;
  }
  let r = acc[0];
  for (let i = 0; i < accOps.length; i++) r = applyOp(r, accOps[i], acc[i + 1]);
  return r;
}

/** รูปแบบกราฟที่ใช้ได้กับชุด แบ่งตาม × ตัวชี้วัด นี้
 *  · ไม่แบ่ง = ตัวเลขอย่างเดียว · เส้น = แกนเวลาเท่านั้น · พาเรโต = ค่าที่รวมได้ + ไม่ใช่แกนเวลา */
export function chartsFor(card = {}) {
  const dim = CUSTOM_DIMS[card.dim];
  const m = CUSTOM_MEASURES[card.measure];
  if (!dim || !m) return ['kpi'];
  if (card.dim === 'none') return ['kpi', 'gauge'];
  /* 🧩 15/12 มิติที่สอง = แท่งซ้อน/แท่งคู่ · เส้น/พื้นที่หลายเส้น (แกนเวลา) · ตารางไขว้ */
  if (card.dim2) return dim.time ? ['bar', 'line', 'area', 'table', 'matrix'] : ['bar', 'table', 'matrix'];
  const out = ['kpi', 'bar'];
  if (dim.time) out.push('line', 'area');
  if (!dim.time && m.kind === 'sum') out.push('pareto', 'pie', 'treemap');
  if (card.measure2) out.push('scatter');
  else {
    if (m.kind === 'sum') out.push('waterfall');
    out.push('hist');
    if (boxAllowed(card)) out.push('box');
  }
  if (card.src === 'sensor_live' && card.dim === 'point' && !card.measure2) out.push('gauge');   // เกจรายจุด (เหมือนการ์ดเก่า)
  out.push('table');
  return out;
}

/* 📊 22/12 user "เติมแท่งนอนกับ 100% stacked ก่อน"
   แท่งนอน = แกนกลุ่มที่ไม่ใช่เวลา (ชื่อยาว เช่น พาร์ท/เครื่อง อ่านง่ายกว่า) · ไม่ใช้กับตัวชี้วัดที่สอง (2 กราฟต้องแกน X เดียวกัน)
   ไม่ใช้กับพาเรโต (มาตรฐานสากล = แท่งตั้งเท่านั้น · CLAUDE.md §Pareto) */
export const BAR_ORIENTS = [{ key: 'v', label: 'คอลัมน์ (แนวตั้ง)' }, { key: 'h', label: 'แท่ง (แนวนอน)' }];
export function canHorizontal(card = {}) {
  return card.chart === 'bar' && !!CUSTOM_DIMS[card.dim] && card.dim !== 'none' && !CUSTOM_DIMS[card.dim].time && !card.measure2;
}
export const isHorizontal = (card = {}) => card.orient === 'h' && canHorizontal(card);
/** แท่งย่อยของมิติที่สอง: ซ้อน / ซ้อน 100% / วางคู่ — ซ้อนได้เฉพาะตัวชี้วัดที่บวกกันได้ (sum) ไม่งั้นวางคู่เสมอ */
export const STACK_MODES = [{ key: 'stack', label: 'เรียงซ้อน' }, { key: 'pct', label: 'เรียงซ้อน 100%' }, { key: 'group', label: 'แบบกลุ่ม' }];
/** 📊 22/12 ข้อ 2 พื้นที่: เรียงซ้อน / เรียงซ้อน 100% / ไม่เรียงซ้อน (Excel: Stacked area · 100% stacked area · Area) */
export const AREA_STACK_MODES = [{ key: 'stack', label: 'เรียงซ้อน' }, { key: 'pct', label: 'เรียงซ้อน 100%' }, { key: 'group', label: 'ไม่เรียงซ้อน' }];
export function stackModeOf(card = {}) {
  if (!card.dim2 || !['bar', 'area'].includes(card.chart) || CUSTOM_MEASURES[card.measure]?.kind !== 'sum') return 'group';
  return card.stack === 'group' || card.stack === 'pct' ? card.stack : 'stack';
}
/** ซ้อน 100%: ค่าชุดย่อยของแต่ละแถว → % ของผลรวมแถวนั้น (คืนแถวใหม่ · `p[i]`)
 *  แถวรวม 0/ไม่มีค่า = null ทั้งแถว (ห้ามโชว์ 0% ทั้งที่ไม่มีข้อมูล) · ค่าติดลบ = null (สัดส่วนไม่มีความหมาย) */
export function pctStackRows(rows = [], n = 0) {
  return rows.map(row => {
    const vals = Array.from({ length: n }, (_, i) => row.s?.[i]);
    const bad = vals.some(v => v != null && v < 0);
    const tot = vals.reduce((a, v) => a + (v > 0 ? v : 0), 0);
    return { ...row, p: vals.map(v => (bad || !(tot > 0) || v == null ? null : (v / tot) * 100)) };
  });
}

/** มิติที่สองที่ใช้ได้กับการ์ดนี้ (ไม่ใช่แกนเวลา · ไม่ซ้ำแกนแรก · สูตรใช้ไม่ได้) */
export function dim2Options(card = {}) {
  const src = sourceOf(card.src);
  if (!src || card.dim === 'none' || card.measure === 'calc' || card.measure2) return [];
  return src.dims.filter(d => d !== 'none' && d !== card.dim && !CUSTOM_DIMS[d]?.time);
}
/** ตัวชี้วัดที่สองที่ใช้ได้ (ไม่ใช่สูตร · ไม่ซ้ำตัวแรก · ไม่ใช้คู่กับมิติที่สอง) */
export function measure2Options(card = {}) {
  const src = sourceOf(card.src);
  if (!src || card.dim === 'none' || card.measure === 'calc' || card.dim2) return [];
  return src.measures.filter(k => k !== 'calc' && k !== card.measure);
}

/** 📋 22/12 คอลัมน์เพิ่มของตาราง (เช่น OEE · A · P · Q ในตารางเดียว — แทนการ์ดเก่า "OEE รายไลน์")
 *  ตารางเท่านั้น · ไม่ใช้คู่กับมิติที่สอง/สูตร · ไม่ซ้ำตัวชี้วัดหลัก/ที่สอง */
export function extraColOptions(card = {}) {
  const src = sourceOf(card.src);
  if (!src || card.chart !== 'table' || card.dim === 'none' || card.measure === 'calc' || card.dim2 || card.tcalc) return [];   // คิดตามเวลา = แทนค่าแท่งทั้งชุด ใช้คู่คอลัมน์เพิ่มไม่ได้
  return src.measures.filter(k => k !== 'calc' && k !== card.measure && k !== card.measure2);
}

/** ทำให้การ์ดถูกต้องหลังเปลี่ยนแหล่งข้อมูล/แบ่งตาม/ตัวชี้วัด (ค่าที่ใช้ไม่ได้ ถอยไปตัวแรกที่ใช้ได้) */
export function normalizeCustom(card = {}) {
  const src = sourceOf(card.src) || CUSTOM_SOURCES[0];
  const dim = src.dims.includes(card.dim) ? card.dim : src.dims[1];
  const measure = src.measures.includes(card.measure) ? card.measure : src.measures[0];
  const next = { ...card, src: src.key, dim, measure };
  if (measure === 'calc') {
    const ms = calcMeasuresOf(src.key);
    const c = { ...CALC_DEFAULT, ...(card.calc || {}) };
    next.calc = { ...c, a: ms.includes(c.a) ? c.a : ms[0], b: c.b && ms.includes(c.b) ? c.b : (c.b ? '' : c.b), op: CALC_OPS.some(o => o.key === c.op) ? c.op : '/' };
    if (Array.isArray(c.more)) {
      next.calc.more = c.more.slice(0, CALC_MAX_TERMS - 2).map(t => ({
        op: CALC_OPS.some(o => o.key === t?.op) ? t.op : '+', m: t?.m && ms.includes(t.m) ? t.m : '', k: t?.k ?? '',
      }));
    }
  }
  if (next.tcalc && !tcalcAllowed(next)) next.tcalc = '';
  if (next.dim2 && !dim2Options(next).includes(next.dim2)) next.dim2 = '';
  if (next.measure2 && !measure2Options(next).includes(next.measure2)) next.measure2 = '';
  const charts = chartsFor(next);
  const out = { ...next, chart: charts.includes(card.chart) ? card.chart : charts[Math.min(1, charts.length - 1)] };
  if (Array.isArray(card.cols) && card.cols.length) { const ok = extraColOptions(out); out.cols = card.cols.filter(k => ok.includes(k)); }
  return out;
}

const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** ข้อผิดของการ์ด (null = ใช้ได้) — การ์ดที่เก็บค่าที่ไม่รู้จัก (เช่น ถอดตัวชี้วัดออกในอนาคต) ห้ามเดา */
/** @param opts.fieldsOf(defKey) → ช่องที่ใช้ได้ของเวอร์ชันปัจจุบัน (ไม่ส่ง = ไม่ตรวจว่าช่องยังอยู่) */
export function customError(card = {}, opts = {}) {
  const src = sourceOf(card.src);
  if (!src) return 'ยังไม่ได้เลือกแหล่งข้อมูล';
  if (src.needs === 'kind' && !card.kind) return 'ยังไม่ได้เลือกชนิดข้อมูลเซนเซอร์ (เช่น อุณหภูมิ / สั่น)';
  if (!src.dims.includes(card.dim)) return 'ตัวเลือก "แบ่งตาม" ใช้กับแหล่งข้อมูลนี้ไม่ได้';
  if (!src.measures.includes(card.measure)) return 'ตัวชี้วัดใช้กับแหล่งข้อมูลนี้ไม่ได้';
  if (usesField(card)) {
    if (!card.def) return 'แบ่งตามช่องในฟอร์ม: ต้องเลือกใบงานก่อน (ช่องในฟอร์มแต่ละใบไม่เหมือนกัน)';
    if (!card.field) return 'แบ่งตามช่องในฟอร์ม: ยังไม่ได้เลือกช่อง';
    if (opts.fieldsOf && !(opts.fieldsOf(card.def) || []).some(f => f.key === card.field)) return 'ช่องที่เลือกไม่มีในฟอร์มเวอร์ชันปัจจุบันแล้ว';
  }
  if (card.src === 'sensor_live' && card.win && !SENSOR_LIVE_WINS.some(w => w.key === card.win)) return 'เซนเซอร์สด: หน้าต่างเวลาต้องเป็น 1 / 8 / 24 ชม.';
  for (const [k, lbl] of [['warnHi', 'เกณฑ์เตือน'], ['limHi', 'เกณฑ์สูงสุด'], ['limLo', 'เกณฑ์ต่ำสุด']]) {
    if (card[k] != null && card[k] !== '' && num(card[k]) == null) return `${lbl}ต้องเป็นตัวเลข`;
  }
  if (card.measure === 'kpi_value') {
    if (!card.kpi) return 'ค่าจริงต้องเลือก KPI ตัวเดียว (KPI คนละหน่วยรวมกันไม่ได้)';
    if (!['none', 'kpi_month'].includes(card.dim)) return 'ค่าจริงของ KPI แบ่งได้เฉพาะ "เดือน" หรือไม่แบ่ง';
  }
  if (card.measure === 'calc') {
    const ms = calcMeasuresOf(card.src);
    const c = card.calc || {};
    if (!ms.includes(c.a)) return 'สูตร: ยังไม่ได้เลือกตัวชี้วัดตัวแรก';
    if (!CALC_OPS.some(o => o.key === c.op)) return 'สูตร: เครื่องหมายไม่ถูกต้อง';
    if (c.b) { if (!ms.includes(c.b)) return 'สูตร: ตัวชี้วัดตัวที่สองใช้กับแหล่งข้อมูลนี้ไม่ได้'; }
    else if (num(c.k) == null) return 'สูตร: ใส่ตัวชี้วัดตัวที่สอง หรือค่าคงที่เป็นตัวเลข';
    const more = Array.isArray(c.more) ? c.more : [];
    if (more.length > CALC_MAX_TERMS - 2) return `สูตร: ใส่ได้ไม่เกิน ${CALC_MAX_TERMS} ตัว`;
    for (const [i, t] of more.entries()) {
      if (!CALC_OPS.some(o => o.key === t?.op)) return `สูตร: เครื่องหมายก่อนตัวที่ ${i + 3} ไม่ถูกต้อง`;
      if (t?.m) { if (!ms.includes(t.m)) return `สูตร: ตัวที่ ${i + 3} ใช้กับแหล่งข้อมูลนี้ไม่ได้`; }
      else if (num(t?.k) == null) return `สูตร: ตัวที่ ${i + 3} ต้องเป็นตัวชี้วัด หรือค่าคงที่เป็นตัวเลข`;
    }
    const usesKpi = calcTerms(card).terms.some(t => t.m === 'kpi_value');
    if (usesKpi && !card.kpi) return 'สูตรที่ใช้ค่าจริงของ KPI ต้องเลือก KPI ตัวเดียว';
    if (usesKpi && !['none', 'kpi_month'].includes(card.dim)) return 'ค่าจริงของ KPI แบ่งได้เฉพาะ "เดือน" หรือไม่แบ่ง';
  }
  /* 📦 ชิ้นสต็อก: จ่ายเข้า / ใช้ผลิต / คืน / ปรับยอด คนละความหมาย ⇒ บวกรวมกันไม่ได้ ต้องเลือกประเภทเดียว */
  if (card.src === 'store' && cardUsesMeasure(card, 'st_qty') && !STOCK_TYPES.some(t => t.key === card.stType)) return 'จำนวนชิ้นสต็อกต้องเลือกประเภทการเคลื่อนไหวก่อน (จ่ายเข้า / ใช้ผลิต / คืน / ปรับยอด บวกรวมกันไม่ได้)';
  if (card.stType && !STOCK_TYPES.some(t => t.key === card.stType)) return 'ประเภทการเคลื่อนไหวไม่ถูกต้อง';
  if (card.tcalc) {
    if (!CUSTOM_TCALCS.some(t => t.key === card.tcalc)) return 'คิดตามเวลา: ตัวเลือกไม่ถูกต้อง';
    if (!tcalcAllowed(card)) return 'คิดตามเวลาใช้ได้เฉพาะการ์ดที่แบ่งตามช่วงเวลา และไม่มีมิติที่สอง / ตัวชี้วัดที่สอง';
    if (card.tcalc === 'ma' && !CUSTOM_MA_N.includes(Number(card.maN || 3))) return 'ค่าเฉลี่ยเคลื่อนที่: จำนวนช่วงไม่ถูกต้อง';
  }
  if (card.dim2 && !dim2Options(card).includes(card.dim2)) return 'มิติที่สองใช้กับชุดนี้ไม่ได้ (ต้องไม่ใช่แกนเวลา · ไม่ซ้ำแกนแรก · ไม่ใช้กับสูตร/ตัวชี้วัดที่สอง)';
  if (card.measure2 && !measure2Options(card).includes(card.measure2)) return 'ตัวชี้วัดที่สองใช้กับชุดนี้ไม่ได้';
  if (card.measure2 === 'kpi_value' && !card.kpi) return 'ค่าจริงต้องเลือก KPI ตัวเดียว (KPI คนละหน่วยรวมกันไม่ได้)';
  if (!chartsFor(card).includes(card.chart)) return 'รูปแบบกราฟใช้กับชุดนี้ไม่ได้';
  if (card.chart === 'scatter' && !card.measure2) return 'กราฟกระจายต้องเลือกตัวชี้วัดที่สอง';
  if (card.chart === 'gauge' && card.src !== 'sensor_live' && gaugeMaxOf(card) == null) return 'เกจต้องตั้ง "ค่าสูงสุดของแกน" (ตัวชี้วัดที่ไม่ใช่ % ไม่รู้ว่าเต็มเท่าไร)';
  for (const [k, lbl] of [['target', 'เป้า'], ['yMin', 'ค่าต่ำสุดของแกน'], ['yMax', 'ค่าสูงสุดของแกน']]) {
    if (card[k] != null && card[k] !== '' && num(card[k]) == null) return `${lbl}ต้องเป็นตัวเลข`;
  }
  if (num(card.yMin) != null && num(card.yMax) != null && num(card.yMin) >= num(card.yMax)) return 'ค่าต่ำสุดของแกนต้องน้อยกว่าค่าสูงสุด';
  return null;
}

/** หน่วยของตัวชี้วัด (สูตร = หน่วยที่ตั้งเอง) — ใช้ตัดสินเพดานเกจ/แกน % */
const unitOfMeasure = (card) => (card.measure === 'calc' ? (card.calc?.unit || '') : CUSTOM_MEASURES[card.measure]?.unit || '');
/** เพดานเกจ: ตั้งเอง (yMax) ชนะ · % = 100 · อื่นๆ = ไม่รู้ (null → ต้องตั้ง) */
export function gaugeMaxOf(card = {}) {
  const y = num(card.yMax);
  if (y != null && y > 0) return y;
  return unitOfMeasure(card) === '%' ? 100 : null;
}

/** ตัดสินค่าเทียบเป้าของการ์ด — 'good' | 'bad' | null (ไม่ตั้งเป้า/ไม่มีค่า = ไม่ตัดสิน · ห้ามเดาสี)
 *  เท่าเป้า = ถึงเป้า (good) ทั้งสองทิศ */
export function targetLevel(card = {}, v) {
  const t = num(card.target);
  if (t == null || v == null || !Number.isFinite(Number(v))) return null;
  return (card.better === 'low' ? Number(v) <= t : Number(v) >= t) ? 'good' : 'bad';
}

/** 🔔 เฟส C ข้อ 20 — การ์ดนี้ "ควรแจ้งเตือน" ตอนนี้ไหม (true/false · ตัดสินอย่างเดียว ไม่ส่งเอง)
 *  แจ้งเมื่อครบทุกข้อ (ไม่ครบข้อใด = ไม่แจ้ง · ห้ามเดา):
 *   - การ์ดสร้างเอง ที่ติ๊ก "แจ้งเตือนเมื่อไม่ถึงเป้า" (card.alert) และตั้งเป้าไว้
 *   - ข้อมูลโหลดเสร็จครบ ไม่มี error/ข้อมูลไม่ครบ (opts.ready · จอคิดให้) — ไม่งั้นค่าว่างระหว่างโหลดจะดูเหมือน "ไม่ถึงเป้า"
 *   - ช่วงที่เลือกรวมวันนี้ (to ≥ today) — ดูย้อนหลังเฉยๆ ไม่ใช่เหตุให้แจ้ง
 *   - ค่าตัวเลขใหญ่ของการ์ด (ตัวเดียวกับที่ระบายแดง) = ไม่ถึงเป้า ตาม targetLevel */
export function dashAlertDue(card = {}, total, { ready = false, to = '', today = '' } = {}) {
  if (!card || card.type !== 'custom' || !card.alert) return false;
  if (!ready || !to || !today || String(to) < String(today)) return false;
  return targetLevel(card, total) === 'bad';
}

/** ข้อความสูตร (แสดงบนการ์ด) */
export function calcText(card = {}, labelOf = (k) => CUSTOM_MEASURES[k]?.label || k) {
  const { terms, ops } = calcTerms(card);
  const t = (x) => (x.m ? labelOf(x.m) : (num(x.k) ?? '?'));
  return terms.map((x, i) => (i === 0 ? t(x) : `${CALC_OPS.find(o => o.key === ops[i - 1])?.label || '?'} ${t(x)}`)).join(' ');
}

/** คิดตามเวลาใช้ได้ไหม — แกนเวลา · ไม่มีมิติที่สอง/ตัวชี้วัดที่สอง (ค่าใหม่แทนค่าแท่งเดิม 1 ชุด) */
export function tcalcAllowed(card = {}) {
  return !!CUSTOM_DIMS[card.dim]?.time && !card.dim2 && !card.measure2;
}
/** ชื่อสั้นของการคิดตามเวลา (หัวการ์ด/โน้ต) */
export function tcalcText(card = {}) {
  if (card.tcalc === 'ma') return `ค่าเฉลี่ยเคลื่อนที่ ${Number(card.maN || 3)} ช่วง`;
  return CUSTOM_TCALCS.find(t => t.key === card.tcalc && t.key)?.label || '';
}

/** ข้อมูลที่การ์ดชุดนี้ต้องโหลด */
const customs = (cards) => cards.filter(c => c?.type === 'custom');
export const needsCustomDowntime = (cards = []) => customs(cards).some(c => c.src === 'downtime');

/* ── 📦 22/12 เฟส C ข้อ 17 (user "ทำตามที่เสนอ") — ช่วงยาว: รวมใบ downtime ฝั่งฐาน (RPC DR `wf_dash_dt_rollup`) ──────────
   ฐานแค่ "บีบ" ใบที่หน้าตาเหมือนกันของกะเดียวกันเป็นแถวเดียว (นาทีรวม · `n_rows` = จำนวนใบ) — ไม่คิดสูตรใดๆ
   ⇒ จอยังคิดนาที/หมวด/เครื่องด้วย `dtRawMin` `dtCategoryOf` `dtTrashStats` ตัวเดิม ตัวเลขเท่าโหลดใบดิบเป๊ะ
   🔴 ใช้ไม่ได้เมื่อหน้ามี "ประเภท downtime" (เดาประเภทจากคำอธิบายทุกใบ — buildDtIndex) หรือการ์ด Downtime พาเรโตแบบเก่า ⇒ โหลดใบดิบเหมือนเดิม */
export const DT_ROLLUP_MIN_DAYS = 62;
/** จำนวนใบจริงของแถว (แถวที่ฐานรวมมา = `n_rows` · ใบดิบ = 1) */
export const rowCount = (r) => Number(r?.n_rows) || 1;
const spanDays = (from, to) => { const a = Date.parse(`${from}T00:00:00Z`), b = Date.parse(`${to}T00:00:00Z`); return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) + 1 : 0; };
/**
 * แผนรวมฝั่งฐานของหน้านี้ · null = โหลดใบดิบ (ช่วงสั้น · ไม่มีการ์ด downtime · มีมิติที่ต้องใช้ใบดิบ)
 * @returns {{ machine: boolean, cat: boolean } | null}  machine = ต้องแยกเครื่อง (+ ชื่อประเภท ไว้นับ "ไม่ระบุเครื่อง") · cat = ต้องแยกในแผน/นอกแผน
 */
export function dtRollupPlan(cards = [], from, to) {
  if (!needsCustomDowntime(cards) || spanDays(from, to) < DT_ROLLUP_MIN_DAYS) return null;
  if ((cards || []).some(c => c?.type === 'dt_pareto')) return null;
  const cs = customs(cards);
  const dimsOf = (c) => [c.dim, c.dim2];
  if (cs.some(c => dimsOf(c).some(d => d === 'dt_type' || d === 'loss6'))) return null;   // ยอดสรุปไม่มีชื่อประเภท/6 Big Loss
  /* เครื่อง: การ์ดแบ่งตามเครื่อง · การ์ด downtime ที่เจาะลงถึงเครื่องได้ (ส่วนงาน → ไลน์ → เครื่อง) · กรองข้ามการ์ดจากการ์ดใดก็ได้ที่แบ่งตามเครื่อง */
  const machine = cs.some(c => dimsOf(c).includes('machine') || (c.src === 'downtime' && dimsOf(c).some(d => d === 'line' || d === 'section')));
  const cat = cs.some(c => dimsOf(c).includes('dt_cat'));
  return { machine, cat };
}
/** การ์ดนี้ใช้ตัวชี้วัดตัวนี้ไหม (ตัวแรก · ตัวที่สอง · ส่วนไหนก็ได้ของสูตร) */
export const cardUsesMeasure = (c, m) => c?.measure === m || c?.measure2 === m || (c?.measure === 'calc' && calcTerms(c).terms.some(t => t.m === m));
/** แหล่งของเสีย หรือ PPM ของแหล่งกะผลิต (ตัวเศษมาจากแถวของเสีย) */
export const needsCustomDefects = (cards = []) => customs(cards).some(c => c.src === 'defect' || (c.src === 'session' && cardUsesMeasure(c, 'ppm')));
export const needsCustomKpi = (cards = []) => customs(cards).some(c => c.src === 'kpi');
/** 🗂️ แหล่งใหม่ (ข้อ 18) ที่การ์ดในหน้าใช้ — โหลดเฉพาะแหล่งที่มีการ์ด */
export const customExtraSrcs = (cards = []) => [...new Set(customs(cards).map(c => c.src).filter(k => sourceOf(k)?.page))].sort();
/** คนนี้เปิดหน้าเจ้าของข้อมูลของแหล่งนี้ได้ไหม (`canPage(path)` = canAccessPage ที่ผู้เรียกผูก role ไว้) · แหล่งเดิมไม่มี page = ได้เสมอ */
export const canSeeSource = (srcKey, canPage) => { const p = sourceOf(srcKey)?.page; return !p || !!canPage?.(p); };
/** แบ่งตามช่องในฟอร์ม = ต้องโหลดค่าในฟอร์ม (`wf_instances.data`) */
const usesField = (c) => c?.src === 'wf' && (c.dim === 'wf_field' || c.dim2 === 'wf_field');
export const needsCustomFormData = (cards = []) => customs(cards).some(usesField);
/** งานค้างต้องรู้ว่ารอใคร (`wf_tasks` ที่เปิดอยู่) */
export const needsCustomTasks = (cards = []) => customs(cards).some(c => c.src === 'wf_open');
/** ชนิดเซนเซอร์ที่การ์ดสร้างเองต้องโหลดรายวัน */
export const customSensorKinds = (cards = []) => [...new Set(customs(cards).filter(c => c.src === 'sensor' && c.kind).map(c => c.kind))].sort();
/** การ์ดสร้างเองแหล่งใบงาน: ใบงานที่ต้องโหลด (null = ทุกใบที่เห็น) · ไม่มีการ์ด = [] */
export function customWfDefKeys(cards = []) {
  const wf = customs(cards).filter(c => c.src === 'wf' || c.src === 'wf_open');
  if (!wf.length) return [];
  if (wf.some(c => !c.def)) return null;
  return [...new Set(wf.map(c => c.def))];
}

/* ── ตัวช่วย ───────────────────────────────────────────────────────────────────────────────── */
const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
const BLANK = { section: 'ไม่ระบุส่วนงาน', machine: 'ไม่ระบุเครื่อง', defect_type: 'ไม่ระบุประเภท', mat: 'ไม่ระบุ MAT', line: 'ไม่ระบุไลน์', shift: 'ไม่ระบุกะ', point: 'ไม่ระบุจุด', kpi_unit: 'ไม่ระบุหน่วยงาน' };
const dayOfTs = (ts) => { const ms = Date.parse(ts); return Number.isFinite(ms) ? bkkDateStr(ms) : null; };
const inDay = (d, from, to) => !!d && d >= from && d <= to;
const natural = (a, b) => String(a).localeCompare(String(b), 'th', { numeric: true, sensitivity: 'base' });
const monthKeyOf = (year, month) => (Number.isInteger(Number(year)) && Number(month) >= 1 && Number(month) <= 12 ? `${year}-${String(month).padStart(2, '0')}` : null);
/** วันทำงานไทยของเวลา (ก่อน 08:00 = วันก่อนหน้า) — คิดเวลาไทยตรงๆ ไม่ขึ้นกับเขตเวลาเครื่อง (กติกาเดียวกับแผง KPI ช่าง `T08:00:00+07:00`) */
const bkkWorkDate = (ts) => { const t = Date.parse(ts); return Number.isFinite(t) ? bkkDateStr(t - WORK_DAY_START_HOUR * 3600000) : null; };
const leadHrs = (r) => { const h = (Date.parse(r.closed_at) - Date.parse(r.created_at)) / 36e5; return Number.isFinite(h) && h >= 0 ? h : null; };
const wfStatusLabel = (s, statusLabel) => statusLabel?.(s) || s || 'ไม่ทราบสถานะ';
/** งานค้างที่ถูกส่งกลับ = รอผู้เปิดใบแก้ (ไม่มีงานใน wf_tasks) */
const OPENER = '__opener';
/** วันที่รอที่ขั้นปัจจุบัน (นับจาก updated_at = ครั้งล่าสุดที่ใบขยับขั้น — เหมือนการ์ดเก่า "ใบค้างนานสุด") */
const waitDays = (r, nowMs) => { const ms = Date.parse(r.updated_at || r.created_at); return Number.isFinite(ms) && Number.isFinite(nowMs) ? Math.max(0, (nowMs - ms) / 864e5) : null; };
/** จุดเวลาของเซนเซอร์สด — ปัดลงเป็นช่วง step นาที · ป้าย HH:MM เวลาไทย */
const liveBucket = (t, stepMin) => Math.floor(t / (stepMin * 60_000)) * stepMin * 60_000;
const hhmm = (t) => new Date(t + 7 * 36e5).toISOString().slice(11, 16);
/** ค่าในช่องของฟอร์ม → กลุ่ม (ใช่/ไม่ใช่ · ตัวเลือก · ค่าที่ไม่อยู่ในตัวเลือกปัจจุบัน · ไม่ได้กรอก) */
function fieldGroup(field, raw) {
  const v = raw == null ? '' : String(raw).trim();
  if (!v) return { key: '', label: 'ไม่ได้กรอก', vague: true };
  if (field?.type === 'yesno') return v === 'yes' ? { key: 'yes', label: 'ใช่' } : v === 'no' ? { key: 'no', label: 'ไม่ใช่' } : { key: v, label: `${v} (ไม่อยู่ในตัวเลือก)` };
  const opts = (field?.options || []).map(o => String(o ?? '').trim()).filter(Boolean);
  return opts.includes(v) ? { key: v, label: v } : { key: v, label: `${v} (ไม่อยู่ในตัวเลือกปัจจุบัน)` };
}
/** ตัวเลือกของช่องตามลำดับในฟอร์ม (ใช้เติมแท่ง 0 + เรียง) */
function fieldOptions(field) {
  if (field?.type === 'yesno') return [{ key: 'yes', label: 'ใช่' }, { key: 'no', label: 'ไม่ใช่' }];
  if (field?.type === 'select') return (field.options || []).map(o => String(o ?? '').trim()).filter(Boolean).map(o => ({ key: o, label: o }));
  return [];
}

/** แผน KPI สะสมของเดือน (score_by_plan) · ไม่มีแผน = null (scoreDef ถอยไปเป้าปี) */
const planOf = (plans, defId, month) => plans?.[defId]?.[month] ?? null;
/** ผลเทียบเป้าของค่ารายเดือน — scoreDef ของกลางที่เดียว */
export function kpiEntryStatus(def, entry, plans = {}) {
  return scoreDef(entry.value, def, { plan: planOf(plans, def.id, entry.month) }).status;
}

/* ── รายการของแต่ละแหล่ง (แถว + บริบท) ───────────────────────────────────────────────────────── */
/**
 * @returns {{ items: Array<{r, s?, d?, t?}>, notes }}
 *   r = แถวดิบ · s = กะของแถว (แหล่งผลิต) · d = วันที่ใช้กับแกนเวลา · t = ตัวช่วยอื่น (def ของ KPI)
 */
function itemsOf(card, data, measure) {
  const { sessions = [], downtimes = [], defects = [], wfRows = [], sensorDaily = [], kpiDefs = [], kpiEntries = [], kpiPlans = {},
    defIdOf = () => null, from, to, wfTasks = [], sensorMinute = [], sensorNowMs = null, keep = [] } = data;
  const notes = {};
  /* 16/12 เฟส A — ช่วงที่การ์ดเห็นอาจแคบกว่าช่วงที่โหลด (เจาะลงตามเวลา ปี→เดือน→วัน) ⇒ กรองวันผลิตด้วย ไม่งั้นยอดรวมนับนอกช่วง */
  const inRange = (d) => !from || !to || inDay(d, from, to);
  const sessOk = (s) => s && inCardLines(card, s.line_name) && (!card.shift || s.shift === card.shift) && inRange(s.work_date);
  const sessById = new Map(sessions.map(s => [s.id, s]));
  switch (card.src) {
    case 'session': return { items: sessions.filter(sessOk).map(s => ({ s, r: s, d: s.work_date })), notes };
    case 'downtime': return { items: downtimes.map(d => ({ s: sessById.get(d.session_id), r: d })).filter(x => sessOk(x.s)).map(x => ({ ...x, d: x.s.work_date })), notes };
    case 'defect': return { items: defects.map(d => ({ s: sessById.get(d.session_id), r: d })).filter(x => sessOk(x.s)).map(x => ({ ...x, d: x.s.work_date })), notes };
    case 'wf': {
      const id = card.def ? defIdOf(card.def) : null;
      const mine = card.def ? (id ? wfRows.filter(r => r.def_id === id) : []) : wfRows;
      /* ใบที่อนุมัติครบในช่วง (เวลาอนุมัติ) vs ใบที่เปิดในช่วง (เวลาเปิด) — กติกาเดียวกับ statusCounts/leadTime */
      const closed = ['wf_approved', 'wf_lead', 'wf_lead_med', 'wf_lead_max'].includes(measure);
      const items = closed
        ? mine.filter(r => r.status === 'approved' && r.closed_at && inDay(dayOfTs(r.closed_at), from, to)).map(r => ({ r, d: dayOfTs(r.closed_at) }))
        : mine.filter(r => inDay(dayOfTs(r.created_at), from, to)).map(r => ({ r, d: dayOfTs(r.created_at) }));
      return { items, notes };
    }
    case 'wf_open': {
      /* ณ ตอนนี้ — ไม่กรองช่วงเวลา · แบ่งตามคน = 1 รายการต่อ "งานที่รอคนนั้น" (ใบเดียวรอได้หลายคน) */
      const id = card.def ? defIdOf(card.def) : null;
      const open = (card.def ? (id ? wfRows.filter(r => r.def_id === id) : []) : wfRows).filter(r => WF_OPEN_STATUSES.includes(r.status));
      const byPerson = card.dim === 'wf_person' || card.dim2 === 'wf_person' || keep.some(k => k?.dim === 'wf_person');
      if (!byPerson) return { items: open.map(r => ({ r })), notes };
      const tasksOf = new Map();
      for (const t of wfTasks) if (t.status === 'open') { const a = tasksOf.get(t.instance_id) || []; a.push(t.assignee_id || null); tasksOf.set(t.instance_id, a); }
      const items = [];
      for (const r of open) {
        const ps = r.status === 'returned' ? [OPENER] : (tasksOf.get(r.id) || []);
        if (!ps.length) items.push({ r, p: null });
        else for (const p of [...new Set(ps)]) items.push({ r, p });
      }
      notes.multiAssignee = items.length > open.length;
      return { items, notes };
    }
    case 'sensor_live': {
      /* รายนาที (sensor_readings) ย้อนหลังตามหน้าต่าง นับจากเวลาที่โหลดล่าสุด — ไม่ขึ้นกับช่วงเวลาของหน้า */
      const pts = Array.isArray(card.points) ? card.points : [];
      const now = Number(sensorNowMs);
      if (!Number.isFinite(now)) return { items: [], notes };
      const since = now - liveWinOf(card).min * 60_000;
      const items = [];
      for (const r of sensorMinute) {
        if (r.kind_key !== card.kind || (pts.length && !pts.includes(r.point))) continue;
        const t = Date.parse(r.bucket_at), v = num(r.value);
        if (!Number.isFinite(t) || t < since || t > now + 60_000 || v == null) continue;
        items.push({ r: { point: r.point, t, v } });
      }
      return { items, notes };
    }
    case 'sensor': {
      const pts = Array.isArray(card.points) ? card.points : [];
      const items = sensorDaily.filter(r => r.kind_key === card.kind && (!pts.length || pts.includes(r.point)) && inDay(r.day, from, to) && Number(r.n) > 0)
        .map(r => ({ r, d: r.day }));
      return { items, notes };
    }
    case 'kpi': {
      const months = new Set(bucketAxis(from, to, 'month'));
      const defs = card.kpi ? kpiDefs.filter(d => d.id === card.kpi) : kpiDefs;
      const defById = new Map(defs.map(d => [d.id, d]));
      const items = [];
      const withVal = new Set();
      for (const e of kpiEntries) {
        const def = defById.get(e.kpi_id);
        if (!def || num(e.value) == null) continue;
        const mk = monthKeyOf(def.year, e.month);
        if (!mk || !months.has(mk)) continue;
        withVal.add(def.id);
        items.push({ r: e, t: def, d: `${mk}-01`, mk, status: kpiEntryStatus(def, e, kpiPlans) });
      }
      notes.kpiNoValue = defs.filter(d => !withVal.has(d.id) && [...months].some(m => m.startsWith(`${d.year}-`))).length;
      return { items, notes };
    }
    /* 🗂️ 22/12 เฟส C ข้อ 18 — แถวที่ผู้เรียกตัดขอบเขตไลน์มาแล้ว (ชุดเดียวกับหน้าเจ้าของ) · `s` = { line_name } ให้มิติไลน์/ส่วนงานใช้ตัวเดียวกับแหล่งผลิต */
    case 'mtn': {
      const items = (data.mtnRows || []).map(r => ({ r, mo: true, s: { line_name: r.line_name }, d: bkkWorkDate(r.report_at) })).filter(x => x.d && inRange(x.d));
      if (measure === 'mo_ttr' || card.measure === 'calc') notes.ttrNone = items.filter(x => techRepairMin(x.r, data.nowMs ?? undefined) == null).length;
      return { items, notes };
    }
    case 'store': {
      const all = (data.storeRows || []).filter(r => inRange(r.work_date) && (!card.stType || r.type === card.stType));
      notes.stNotApproved = all.filter(r => r.status !== 'approved').length;   // รออนุมัติ/ปฏิเสธ = ยังไม่เข้าสต็อก (กติกาหน้า Stock)
      return { items: all.filter(r => r.status === 'approved').map(r => ({ r, s: { line_name: r.line_name }, d: r.work_date })), notes };
    }
    case 'qa': case 'claim': {
      const dk = card.src === 'qa' ? 'report_date' : 'claim_date';
      const all = (card.src === 'qa' ? data.ncrRows : data.claimRows || []) || [];
      const inR = all.filter(r => r[dk] && inRange(r[dk]));
      notes.qaCancelled = inR.filter(r => isCancelledQaDoc(r)).length;   // ยกเลิก = เปิดผิด ไม่ใช่ใบจริง
      return { items: inR.filter(r => !isCancelledQaDoc(r)).map(r => ({ r, s: { line_name: r.line_name }, d: r[dk] })), notes };
    }
    case 'act5s': {
      const all = (data.s5Rows || []).map(r => ({ r, d: bkkDateStr(r.audited_at) })).filter(x => x.d && inRange(x.d));
      notes.s5NotDone = all.filter(x => x.r.status !== 'COMPLETED').length;
      return { items: all.filter(x => x.r.status === 'COMPLETED'), notes };
    }
    case 'act100p': {
      const months = new Set(bucketAxis(from, to, 'month'));
      const items = [];
      for (const r of data.p100Rows || []) {
        const mk = monthKeyOf(r.year, r.month);
        if (!mk || !months.has(mk) || num(r.amount) == null) continue;
        items.push({ r, d: `${mk}-01`, mk });
      }
      return { items, notes };
    }
    default: return { items: [], notes };
  }
}

/** มิติข้อความล้วน (ค่าว่าง = ป้ายคลุมเครือ ไปท้ายลิสต์) */
const txtDim = (v, blank) => { const n = String(v ?? '').trim(); return n ? { key: n, label: n } : { key: '', label: blank, vague: true }; };
/** ลายเซ็นของมิติ — กลุ่ม "ใช่" ของคนละช่อง / จุดเวลา 5 นาทีกับ 15 นาที ไม่ใช่กลุ่มเดียวกัน ⇒ กรองข้ามการ์ดได้เมื่อลายเซ็นตรงกัน
 *  มิติอื่น = '' (เหมือนเดิม) */
export function dimSig(card = {}, dim) {
  if (dim === 'wf_field') return `${card.def || ''}|${card.field || ''}`;
  if (dim === 's_time') return String(liveWinOf(card).step);
  return '';
}

/* ── กลุ่มของรายการตามมิติ (ตัวเดียวทั้งจัดแท่ง · กรองข้ามการ์ด · เจาะลง) ─────────────────────── */
/** ไลน์ → ส่วนงาน (ทะเบียนไลน์) */
export const sectionIndex = (lines = []) => new Map((lines || []).filter(l => l?.name).map(l => [l.name, String(l.section || '').trim()]));
/**
 * @param dim  คีย์ใน CUSTOM_DIMS · @param x รายการจาก itemsOf ({ r, s?, d?, t?, mk?, status? })
 * @param G    { scale, dtIndex, machLabel, defName, statusLabel, secOf }
 * @returns {{ key, label, vague? } | null}  null = ไม่เข้ากลุ่มไหน (เช่น วันที่หาย)
 */
export function dimKeyOf(dim, x, G = {}) {
  const { scale, dtIndex = null, machLabel = new Map(), defName = null, statusLabel = null, secOf = new Map(),
    stepLabel = null, personName = null, withDef = false, field = null, liveStep = 15 } = G;
    switch (dim) {
      case 'none': return { key: 'all', label: 'รวม' };
      case 'section': {
        const sec = x.s?.line_name ? secOf.get(x.s.line_name) : '';
        return sec ? { key: sec, label: sec } : { key: '', label: BLANK.section, vague: true };
      }
      case 'line': return x.s.line_name ? { key: x.s.line_name, label: x.s.line_name } : { key: '', label: BLANK.line, vague: true };
      case 'time': { const k = bucketKey(x.d, scale); return k ? { key: k, label: bucketLabel(k, scale) } : null; }
      case 'kpi_month': return x.mk ? { key: x.mk, label: bucketLabel(x.mk, 'month') } : null;
      case 'shift': return SHIFT_LABEL[x.s.shift] ? { key: x.s.shift, label: SHIFT_LABEL[x.s.shift] } : { key: '', label: BLANK.shift, vague: true };
      case 'machine': {
        const raw = String(x.r.machine_no ?? '').trim();
        if (!raw) return { key: '', label: BLANK.machine, vague: true };
        const k = machineKey(raw) || raw;
        if (!machLabel.has(k)) machLabel.set(k, raw);
        return { key: k, label: machLabel.get(k) };
      }
      case 'dt_type': {
        /* เหมือนการ์ด Downtime พาเรโต: ถังขยะแตกตามเครื่อง (dtResolve ชั้น 4) = ชี้เป้าได้ · คลุมเครือ = ไม่รู้ทั้งประเภทและเครื่อง */
        const d = dtResolve(x.r, dtIndex);
        return { key: d.name, label: d.name, vague: d.vague && d.name.startsWith(NO_MACHINE) };
      }
      case 'loss6': {
        const m = lossMeta(x.r.dr_downtime_types?.six_big_loss);
        return m ? { key: m.key, label: m.label } : { key: '', label: 'ยังไม่ได้จัด 6 Big Loss', vague: true };
      }
      case 'dt_cat': {
        const c = dtCategoryOf(x.r);
        if (c == null) return { key: '', label: 'ไม่ทราบหมวด', vague: true };
        return c === 'planned' ? { key: 'planned', label: 'ในแผน' } : { key: 'unplanned', label: 'นอกแผน' };
      }
      case 'defect_type': {
        const n = String(x.r.dr_defect_types?.name_th ?? '').trim();
        return n ? { key: n, label: n, vague: isVague(n) } : { key: '', label: BLANK.defect_type, vague: true };
      }
      case 'mat': {
        const n = String(x.r.prod_orders?.mat_no ?? x.r.mat_no ?? '').trim();
        return n ? { key: n, label: n } : { key: '', label: BLANK.mat, vague: true };
      }
      case 'wf_def': { const n = defName?.(x.r.def_id); return { key: x.r.def_id || '', label: n || 'ใบงานที่ไม่รู้จัก', vague: !n }; }
      case 'wf_status': return { key: x.r.status || '', label: wfStatusLabel(x.r.status, statusLabel) };
      case 'point': { const p = String(x.r.point ?? '').trim(); return p ? { key: p, label: p } : { key: '', label: BLANK.point, vague: true }; }
      case 'kpi_item': return { key: x.t.id, label: `${x.t.name}${x.t.scope_value ? ` · ${x.t.scope_value}` : ''}` };
      case 'kpi_unit': { const u = String(x.t.scope_value || x.t.section || '').trim(); return u ? { key: u, label: u } : { key: '', label: BLANK.kpi_unit, vague: true }; }
      case 'kpi_status': return { key: x.status, label: KPI_STATUS[x.status]?.label || x.status };
      case 'mo_group': return txtDim(x.r.problem_group, 'ไม่ระบุกลุ่มปัญหา');
      case 'open_state': {
        const open = x.mo ? isMoOpen(x.r) : isOpenQaDoc(x.r);
        return open ? { key: 'open', label: 'ยังไม่ปิด' } : { key: 'closed', label: 'ปิดแล้ว' };
      }
      case 'st_type': { const t = STOCK_TYPES.find(y => y.key === x.r.type); return t ? { key: t.key, label: t.label } : { key: '', label: 'ไม่ทราบประเภท', vague: true }; }
      case 'qa_source': return txtDim(x.r.source, 'ไม่ระบุแหล่งที่พบ');
      case 'qa_severity': return txtDim(x.r.severity, 'ไม่ระบุความรุนแรง');
      case 'customer': return txtDim(x.r.customer, 'ไม่ระบุลูกค้า');
      case 's5_area': return txtDim(x.r.area_name, 'ไม่พบพื้นที่ในทะเบียน');
      case 's5_type': return txtDim(x.r.audit_type === 'SELF' ? 'ตรวจตนเอง' : x.r.audit_type === 'COMMITTEE' ? 'กรรมการตรวจ' : x.r.audit_type, 'ไม่ระบุประเภท');
      case 's5_place': return txtDim(x.r.area_type === 'factory' ? 'โรงงาน' : x.r.area_type === 'office' ? 'สำนักงาน' : x.r.area_type, 'ไม่ระบุ');
      case 'p_kind': return txtDim(x.r.kind, 'ไม่ระบุประเภท');
      case 'p_dept': return txtDim(x.r.department, 'ไม่ระบุหน่วยงาน');
      case 'p_group': return txtDim(x.r.grp_name, 'ไม่ระบุกลุ่ม');
      case 'wf_step': {
        /* ชื่อขั้นตามเวอร์ชันที่ใบเดินอยู่ · ไม่เลือกใบงาน = นำหน้าด้วยชื่อใบงาน (ขั้นที่ 1 ของคนละใบ ≠ ขั้นเดียวกัน) */
        const r = x.r;
        const base = r.status === 'returned' ? 'ส่งกลับให้ผู้เปิดใบแก้'
          : (stepLabel?.(r) || (Number.isInteger(r.current_step) ? `ขั้นที่ ${r.current_step + 1}` : ''));
        if (!base) return { key: `${r.def_id || ''}|`, label: 'ไม่ทราบขั้น', vague: true };
        const dn = withDef ? (defName?.(r.def_id) || 'ใบงานที่ไม่รู้จัก') : '';
        return { key: `${withDef ? r.def_id || '' : ''}|${base}`, label: dn ? `${dn} · ${base}` : base };
      }
      case 'wf_person': {
        if (x.p === OPENER) return { key: OPENER, label: 'ผู้เปิดใบ (ส่งกลับให้แก้)' };
        if (!x.p) return { key: '', label: 'ไม่พบผู้รับงาน', vague: true };
        return { key: x.p, label: personName?.(x.p) || 'ไม่ทราบชื่อ' };
      }
      case 'wf_doc': {
        const r = x.r;
        const t = String(r.title || '').trim();
        return { key: r.id, label: `${r.doc_no || '—'}${t ? ` · ${t}` : ''}${withDef ? ` (${defName?.(r.def_id) || '?'})` : ''}` };
      }
      case 'wf_field': return field ? fieldGroup(field, x.r.data?.[field.key]) : null;
      case 's_time': { const k = liveBucket(x.r.t, liveStep); return { key: String(k), label: hhmm(k) }; }
      default: return null;
    }
}

/* ── จัดกลุ่ม 1 ตัวชี้วัด (ไม่ใช่สูตร) ───────────────────────────────────────────────────────── */
function aggregateOne(card, data, measure) {
  const { lines = [], from, to, scale, nowMs = null, sensorUnit = '', statusLabel = null, defName = null,
    wfNowMs = null, sensorNowMs = null, stepLabel = null, personName = null, fieldOf = null } = data;
  const m = CUSTOM_MEASURES[measure] || { unit: '', kind: 'sum' };
  const kpiDef = card.src === 'kpi' && card.kpi ? (data.kpiDefs || []).find(d => d.id === card.kpi) : null;
  const unit = m.sensorUnit ? sensorUnit : m.kpiUnit ? (kpiDef?.unit || '') : m.unit;
  const notes = { notClosed: 0, openDt: 0, unknownCat: 0, noMachine: 0, vague: 0, vagueValue: 0, timeUnsupported: false, kpiNoValue: 0 };
  const out = { rows: [], total: null, unit, kind: m.kind, hidden: 0, notes, measure };
  const dim = card.dim || 'none';
  const dimMeta = CUSTOM_DIMS[dim];
  /* แกนเวลา: รายเดือน (KPI) ใช้ถังเดือนตายตัว · อื่นๆ ตามแท่งของแถบเวลา (รายชั่วโมงไม่รองรับ — แถวมีแค่วันที่) */
  const tScale = dimMeta?.month ? 'month' : scale;
  if (dimMeta?.time && !dimMeta.live && (tScale === 'hour' || !bucketAxis(from, to, tScale)?.length)) { notes.timeUnsupported = true; return out; }
  const live = card.src === 'sensor_live';
  const liveStep = liveWinOf(card).step;
  if (live) out.liveStep = liveStep;

  let { items, notes: srcNotes } = itemsOf(card, data, measure);
  Object.assign(notes, srcNotes);

  /* 🔎 15/12 เฟส A — ตัวกรองจากการ์ดอื่น (กรองข้ามการ์ด) / ชั้นที่เจาะลงมา: เก็บเฉพาะรายการที่อยู่กลุ่มที่เลือก
     กลุ่มคิดด้วย `dimKeyOf()` ตัวเดียวกับที่จัดแท่ง ⇒ กดแท่งไหน การ์ดอื่นเห็นชุดเดียวกับแท่งนั้นเป๊ะ
     มิติที่แหล่งนี้ไม่มี = ไม่กรอง (จอติดป้าย "ไม่ขึ้นกับตัวเลือกนี้" — ดู `crossApplies()` ใน wfDashFilter) */
  const srcDims = sourceOf(card.src)?.dims || [];
  /* มิติที่ความหมายของกลุ่มขึ้นกับการ์ด (ช่องในฟอร์ม · จุดเวลาเซนเซอร์สด) กรองข้ามได้เฉพาะการ์ดที่ `dimSig` ตรงกัน */
  const keep = (data.keep || []).filter(k => k && srcDims.includes(k.dim) && (k.sig ?? '') === dimSig(card, k.dim));
  const needIdx = card.src === 'downtime' && (dim === 'dt_type' || card.dim2 === 'dt_type' || keep.some(k => k.dim === 'dt_type'));
  const field = card.src === 'wf' && card.def && card.field && fieldOf ? fieldOf(card.def, card.field) : null;
  const G = { scale, dtIndex: needIdx ? buildDtIndex(items.map(x => x.r)) : null, machLabel: new Map(), defName, statusLabel, secOf: sectionIndex(lines),
    stepLabel, personName, withDef: !card.def, field, liveStep };
  for (const k of keep) items = items.filter(x => dimKeyOf(k.dim, x, { ...G, scale: k.scale || scale })?.key === k.key);
  const groupOf = (x) => dimKeyOf(dim, x, G);

  /* ค่าต่อรายการ (ตัวชี้วัดที่ไม่ใช่ OEE ถ่วง) · wavg = [ผลรวม, น้ำหนัก] */
  const valOf = (x) => {
    switch (measure) {
      case 'produced': return sessionTotalCount(x.r);
      case 'dt_count': return rowCount(x.r);   // แถวที่ฐานรวมมา = หลายใบ (ข้อ 17)
      case 'shifts': case 'ng_count': case 'wf_count': case 'wf_approved': case 'kpi_n': return 1;
      case 'dt_min': return dtRawMin(x.r, nowMs);
      case 'ng_qty': return defectQtyAll(x.r);
      case 'wf_lead': case 'wf_lead_med': case 'wf_lead_max': return leadHrs(x.r);
      case 'wf_open_n': return 1;
      case 'wf_wait_max': case 'wf_wait_avg': return waitDays(x.r, Number(wfNowMs));
      case 's_last': return x.r.v;
      case 's_avg': return live ? [x.r.v, 1] : [Number(x.r.v_sum), Number(x.r.n)];
      case 's_max': return live ? x.r.v : num(x.r.v_max);
      case 's_min': return live ? x.r.v : num(x.r.v_min);
      case 's_minutes': return live ? 1 : Number(x.r.n) || 0;
      case 'kpi_value': return num(x.r.value);
      case 'mo_count': case 'st_count': case 'ncr_count': case 'claim_count': case 's5_count': return 1;
      case 'mo_open': return isMoOpen(x.r) ? 1 : 0;
      case 'ncr_open': case 'claim_open': return isOpenQaDoc(x.r) ? 1 : 0;
      case 'mo_ttr': return techRepairMin(x.r, nowMs ?? undefined);
      case 'st_qty': return num(x.r.qty) ?? 0;
      case 'ncr_qty': return num(x.r.qty_ng) ?? 0;
      case 'claim_qty': return num(x.r.qty_claim) ?? 0;
      case 's5_score': return num(x.r.percent_score);
      case 'p_saving': return num(x.r.amount) ?? 0;
      default: return 0;
    }
  };
  const kind = m.kind;
  const ratioOf = (ss) => {
    const a = axisOee({ sessions: ss });
    const v = measure === 'oee' ? a.value : measure === 'oee_a' ? a.a : measure === 'oee_p' ? a.p : a.q;
    return r1(v);
  };
  /* รวมค่าของกลุ่มตามชนิด — ไม่มีค่าที่ใช้ได้ = null (ห้าม 0) */
  /* PPM: แถวของเสียของกะในกลุ่ม (ทุกแถวของกะ ไม่ขึ้นกับตัวกรองประเภท) ÷ ยอดดีของกะในกลุ่ม */
  const dftBySess = kind === 'ppm' ? (() => { const m = new Map(); for (const d of data.defects || []) { const a = m.get(d.session_id) || []; a.push(d); m.set(d.session_id, a); } return m; })() : null;
  const ppmRes = (xs) => ppmFromDefects(xs.flatMap(x => dftBySess.get(x.s.id) || []), xs.reduce((a, x) => a + (Number(x.s.actual_qty) || 0), 0));
  const reduce = (xs) => {
    if (kind === 'ratio') return xs.length ? ratioOf(xs.map(x => x.s)) : null;
    if (kind === 'ppm') return xs.length ? ppmRes(xs).ppm : null;
    if (measure === 'wf_open_n') return new Set(xs.map(x => x.r.id)).size;   // นับใบไม่ซ้ำ (แบ่งตามคน: ใบเดียวอยู่หลายคนได้)
    if (kind === 'sum') { const v = xs.reduce((s, x) => s + (valOf(x) || 0), 0); return measure === 'dt_min' ? r1(v) : v; }
    if (kind === 'wavg') { let s = 0, n = 0; for (const x of xs) { const [a, b] = valOf(x); if (Number.isFinite(a) && b > 0) { s += a; n += b; } } return n ? r2(s / n) : null; }
    const vals = xs.map(valOf).filter(v => v != null && Number.isFinite(v));
    if (!vals.length) return null;
    if (kind === 'avg') { const v = vals.reduce((s, x) => s + x, 0) / vals.length; return m.dp === 2 ? r2(v) : r1(v); }
    if (kind === 'median') { const a = [...vals].sort((p, q) => p - q), m = Math.floor(a.length / 2); return r1(a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2); }
    if (kind === 'latest') {   // ค่าล่าสุด — หลายจุดรวมกันไม่ได้ (คนละเครื่อง) ⇒ null ให้จอบอกแบ่งตามจุด
      if (new Set(xs.map(x => x.r.point)).size > 1) return null;
      const last = xs.reduce((b, x) => (!b || x.r.t > b.r.t ? x : b), null);
      return last ? r2(last.r.v) : null;
    }
    if (kind === 'max') return r2(Math.max(...vals));
    if (kind === 'min') return r2(Math.min(...vals));
    if (kind === 'last') {   // ค่าเดือนล่าสุดในกลุ่ม (KPI ตัวเดียว)
      const last = xs.filter(x => num(x.r.value) != null).sort((a, b) => (a.mk < b.mk ? -1 : 1)).pop();
      return last ? num(last.r.value) : null;
    }
    return null;
  };

  /* ยอดผลิต/OEE อ่าน rollup ที่ stamp ตอนปิดกะ ⇒ กะที่ยังไม่ปิดไม่นับ (นับแยกให้จอเขียน) */
  if (card.src === 'session' && (kind === 'ratio' || measure === 'produced')) {
    notes.notClosed = items.filter(x => x.s.oee == null).length;
    items = items.filter(x => x.s.oee != null);
  }
  /* PPM ตัดสินจากสถานะกะ (ปิด/ขอปิด = ยอดถูก stamp แล้ว) ไม่ใช่จาก OEE — กะที่ไม่มี Cycle Time
     ได้ OEE เป็น null แต่ยอดดี/ของเสียครบ (รีวิว PR #58: 990 ดี + 10 เสีย ต้องได้ 10,000 PPM ไม่ใช่ว่าง) */
  if (card.src === 'session' && kind === 'ppm') {
    notes.notClosed = items.filter(x => !SESSION_STATUSES_DONE.includes(x.s.status)).length;
    items = items.filter(x => SESSION_STATUSES_DONE.includes(x.s.status));
  }
  /* PPM: ของเสียงานทดลองที่กันออก / ของสงสัยที่ QA ยังไม่ตัดสิน / แยกไม่ออก — จอต้องเขียนจำนวน ห้ามหายเงียบ */
  if (kind === 'ppm' && items.length) {
    const p = ppmRes(items);
    notes.ppmTrial = p.trialQty; notes.ppmPending = p.pendingQty; notes.ppmUnsure = p.unsureQty;
  }
  if (card.src === 'downtime') {
    notes.openDt = items.filter(x => !x.r.ended_at && x.r.duration_min == null).length;
    /* แถวที่ฐานรวมมานับเท่าจำนวนใบจริง (ข้อ 17) — ขยายเป็นใบเพื่อให้ dtTrashStats ตัวกลางนับเหมือนใบดิบ */
    if (dim === 'dt_type' || dim === 'machine') notes.noMachine = dtTrashStats(items.flatMap(x => Array(rowCount(x.r)).fill(x.r)), { index: G.dtIndex }).noMachine;
  }

  /* จัดกลุ่ม */
  const by = new Map();
  for (const x of items) {
    const g = groupOf(x);
    if (!g) continue;
    const cur = by.get(g.key) || { key: g.key, label: g.label, vague: !!g.vague, xs: [] };
    cur.xs.push(x);
    by.set(g.key, cur);
  }
  let rows = [...by.values()].map(g => ({ key: g.key, label: g.label, vague: g.vague, n: g.xs.reduce((s, x) => s + rowCount(x.r), 0), value: reduce(g.xs), items: g.xs }));
  out.total = items.length ? reduce(items) : null;
  /* ⏱️ ค่าเฉลี่ยเคลื่อนที่ของตัวชี้วัดแบบรวมได้ = ยอดรวมของช่วง ÷ จำนวนแท่ง (ต่อแท่ง) · ชนิดอื่นคิดใหม่จากรายการทั้งช่วงอยู่แล้ว */
  if (kind === 'sum' && out.total != null && Number(data.sumDiv) > 1) out.total = r2(out.total / Number(data.sumDiv));
  if (kind === 'latest' && out.total == null && items.length && dim !== 'point' && card.dim2 !== 'point') notes.latestMulti = true;   // แบ่งตามจุดอยู่แล้ว = ไม่ต้องเตือน
  if (notes.multiAssignee) notes.openForms = new Set(items.map(x => x.r.id)).size;
  /* เซนเซอร์สด รายจุด: จุดที่ไม่มีค่าใหม่นาน = ติดป้าย ห้ามโชว์ค่าเก่าเหมือนค่าสด (กติกาเดียวกับการ์ดเก่า SOURCE_STALE_MIN) */
  if (live && dim === 'point' && Number.isFinite(Number(sensorNowMs))) {
    rows = rows.map(g => {
      const t = Math.max(...g.items.map(x => x.r.t));
      const staleMin = Number.isFinite(t) ? Math.max(0, Math.floor((Number(sensorNowMs) - t) / 60_000)) : null;
      return { ...g, staleMin, stale: staleMin == null || staleMin > SOURCE_STALE_MIN };
    });
    notes.stale = rows.filter(g => g.stale).map(g => g.label);
  }
  /* ช่องในฟอร์ม: ตัวเลือกที่ไม่มีใบเลยก็ขึ้นแท่ง 0 (เหมือนการ์ดเก่า) */
  if (dim === 'wf_field' && field) {
    const have = new Set(rows.map(g => g.key));
    for (const o of fieldOptions(field)) if (!have.has(o.key)) rows.push({ key: o.key, label: o.label, n: 0, value: kind === 'sum' ? 0 : null, items: [] });
  }
  const vague = rows.filter(x => x.vague);
  notes.vague = vague.reduce((s, x) => s + x.n, 0);
  notes.vagueValue = kind === 'sum' ? vague.reduce((s, x) => s + (x.value || 0), 0) : 0;

  /* เรียง: แกนเวลา = ตามเวลา (เติมแท่งว่าง: รวมได้ = 0 · อื่นๆ = null) · ไลน์ = ทะเบียน · กะ/สถานะ/ผล = ลำดับตายตัว · อื่นๆ = มาก→น้อย · ป้ายคลุมเครือไปท้ายเสมอ */
  /* 🧩 15/12 เฟส A — มิติที่สอง (ชุดย่อย) · ค่าของแต่ละชุดย่อยคิดด้วย reduce ตัวเดียวกับแท่ง (OEE ถ่วงใหม่ ไม่ใช่เฉลี่ยของเฉลี่ย)
     ชุดย่อยเกิน SERIES_MAX = ยุบท้ายเป็น "อื่นๆ (n กลุ่ม)" — ห้ามตัดทิ้งเงียบ (ยอดซ้อนต้องเท่ายอดแท่ง) */
  const withSeries = (rs) => {
    if (!card.dim2) return { ...out, rows: rs };
    const sBy = new Map();
    for (const x of items) {
      const g = dimKeyOf(card.dim2, x, G);
      if (!g) continue;
      const c = sBy.get(g.key) || { key: g.key, label: g.label, vague: !!g.vague, xs: [] };
      c.xs.push(x); sBy.set(g.key, c);
    }
    const all = [...sBy.values()].map(g => ({ key: g.key, label: g.label, vague: g.vague, value: reduce(g.xs) }));
    let ser = [...orderKnown(card.dim2, all.filter(g => !g.vague), lines, field), ...all.filter(g => g.vague)];
    let other = null;
    if (ser.length > SERIES_MAX) { other = ser.slice(SERIES_MAX - 1); ser = ser.slice(0, SERIES_MAX - 1); }
    const idx = new Map(ser.map((g, i) => [g.key, i]));
    const series = ser.map(g => ({ key: g.key, label: g.label, vague: !!g.vague }));
    if (other) series.push({ key: '__other', label: `อื่นๆ (${other.length} กลุ่ม)`, vague: true, other: true });
    const rows2 = rs.map(r => {
      const parts = series.map(() => []);
      for (const x of r.items || []) {
        const g = dimKeyOf(card.dim2, x, G);
        if (!g) continue;
        const i = idx.has(g.key) ? idx.get(g.key) : (other ? series.length - 1 : -1);
        if (i >= 0) parts[i].push(x);
      }
      return { ...r, s: parts.map(xs => (xs.length ? reduce(xs) : (kind === 'sum' ? 0 : null))) };
    });
    return { ...out, rows: rows2, series };
  };

  if (dimMeta?.live) {
    /* แกนเวลาเต็มของหน้าต่าง (จุดที่ไม่มีค่า = null → เส้นขาด ไม่ลากทับช่วงที่เครื่องเงียบ) */
    const have = new Map(rows.map(x => [x.key, x]));
    const now = Number(sensorNowMs);
    const axis = [];
    if (Number.isFinite(now)) for (let t = liveBucket(now - liveWinOf(card).min * 60_000, liveStep); t <= now; t += liveStep * 60_000) axis.push(t);
    rows = axis.map(t => have.get(String(t)) || { key: String(t), label: hhmm(t), value: kind === 'sum' ? 0 : null, n: 0, items: [] });
    return withSeries(rows);
  }
  if (dimMeta?.time) {
    const have = new Map(rows.map(x => [x.key, x]));
    rows = bucketAxis(from, to, tScale).map(k => have.get(k) || { key: k, label: bucketLabel(k, tScale), value: kind === 'sum' ? 0 : null, n: 0, items: [] });
    return withSeries(rows);
  }
  rows = [...orderKnown(dim, rows.filter(x => !x.vague), lines, field), ...vague];
  /* 📊 22/12 Box plot — ค่าของกลุ่มรายแท่งเวลา คิดด้วย reduce ตัวเดียวกับแท่ง (OEE ถ่วงน้ำหนักเหมือนเดิม) · แท่งที่ไม่มีรายการไม่นับ */
  if (card.chart === 'box' && boxAllowed(card)) {
    if (scale === 'hour' || !bucketAxis(from, to, scale)?.length) notes.boxNoScale = true;
    else {
      notes.boxScale = scale;
      rows = rows.map(g => {
        const byT = new Map();
        for (const x of g.items || []) { const k = bucketKey(x.d, scale); if (k) { if (!byT.has(k)) byT.set(k, []); byT.get(k).push(x); } }
        return { ...g, box: boxStats([...byT.values()].map(xs => reduce(xs))) };
      });
    }
  }
  return withSeries(rows);
}

/** ลำดับ "ตามชนิด" ของกลุ่มที่ชี้เป้าได้ (ป้ายคลุมเครือแยกไปต่อท้ายโดยผู้เรียก)
 *  ไลน์ = ทะเบียน · กะ/ผลเทียบเป้า = ลำดับตายตัว · จุด/ส่วนงาน = ตามชื่อ · อื่นๆ = มาก→น้อย */
function orderKnown(dim, known, lines, field = null) {
  const arr = [...known];
  if (dim === 'wf_field' && field) {   // ตามลำดับตัวเลือกในฟอร์ม · ค่านอกตัวเลือกต่อท้าย (มาก→น้อย)
    const ord = fieldOptions(field).map(o => o.key);
    const at = (k) => (ord.includes(k) ? ord.indexOf(k) : ord.length);
    return arr.sort((a, b) => at(a.key) - at(b.key) || (b.value ?? -Infinity) - (a.value ?? -Infinity) || natural(a.label, b.label));
  }
  if (dim === 'line') {
    const order = sortLineNames(arr.map(x => x.key), lines);
    arr.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  } else if (dim === 'shift') arr.sort((a, b) => CUSTOM_SHIFTS.indexOf(a.key) - CUSTOM_SHIFTS.indexOf(b.key));
  else if (dim === 'kpi_status') arr.sort((a, b) => (KPI_STATUS[a.key]?.ord ?? 9) - (KPI_STATUS[b.key]?.ord ?? 9));
  else if (dim === 'point' || dim === 'section') arr.sort((a, b) => natural(a.label, b.label));
  else arr.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || natural(a.label, b.label));
  return arr;
}

/* ── สูตร: A op B (หรือค่าคงที่) — คิดหลังรวมกลุ่ม ───────────────────────────────────────────── */
export function applyOp(a, op, b) {
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (op === '+') return a + b;
  if (op === '-') return a - b;
  if (op === '*') return a * b;
  if (op === '/') return b === 0 ? null : a / b;
  return null;
}
const rCalc = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);

function aggregateCalc(card, data) {
  const { terms, ops } = calcTerms(card);
  /* ทุกส่วนคิดด้วย aggregateOne ตัวเดียวกับการ์ดตัวชี้วัดเดี่ยว (สูตรกลาง) แล้วค่อยเอามาคิดสูตร "หลังรวมกลุ่ม" */
  const parts = terms.map(t => (t.m ? aggregateOne(card, data, t.m) : null));
  const ks = terms.map(t => (t.m ? null : num(t.k)));
  const maps = parts.map(P => (P ? new Map(P.rows.map(x => [x.key, x])) : null));
  const missing = (P) => (P.kind === 'sum' ? 0 : null);
  const valAt = (i, key) => (parts[i] ? (maps[i].has(key) ? maps[i].get(key).value : missing(parts[i])) : ks[i]);
  const A = parts[0];
  const mk = (x, t) => ({ ...x, a: t[0], b: t[1], t, value: rCalc(evalCalc(t, ops)) });
  let rows = A.rows.map(x => mk(x, terms.map((_, i) => (i === 0 ? x.value : valAt(i, x.key)))));
  /* กลุ่มที่มีแค่ในส่วนอื่น (เช่น ไลน์ที่มีกะแต่ไม่มี downtime) — ใส่ให้ครบ ห้ามหายเงียบ */
  if (!CUSTOM_DIMS[card.dim]?.time) {
    const have = new Set(rows.map(x => x.key));
    for (let j = 1; j < parts.length; j++) {
      if (!parts[j]) continue;
      for (const y of parts[j].rows) {
        if (have.has(y.key)) continue;
        have.add(y.key);
        const t = terms.map((_, i) => (i === 0 ? missing(A) : valAt(i, y.key)));
        rows.push(mk({ key: y.key, label: y.label, vague: y.vague, n: 0, items: [] }, t));
      }
    }
  }
  const total = rCalc(evalCalc(terms.map((_, i) => (parts[i] ? parts[i].total : ks[i])), ops));
  const notes = { ...A.notes };
  for (const P of parts.slice(1)) {
    if (!P) continue;
    for (const [key, v] of Object.entries(P.notes)) if (typeof v === 'number') notes[key] = Math.max(notes[key] || 0, v); else if (v) notes[key] = v;
  }
  notes.vague = rows.filter(x => x.vague).reduce((s, x) => s + x.n, 0);
  notes.vagueValue = 0;
  if (!CUSTOM_DIMS[card.dim]?.time) {
    const known = rows.filter(x => !x.vague);
    const vague = rows.filter(x => x.vague);
    if (!['line', 'shift', 'kpi_status', 'point'].includes(card.dim)) known.sort((p, q) => (q.value ?? -Infinity) - (p.value ?? -Infinity) || natural(p.label, q.label));
    rows = [...known, ...vague];
  }
  return { rows, total, unit: card.calc?.unit || '', kind: 'calc', hidden: 0, notes, measure: 'calc', partA: A, partB: parts[1] || null, parts };
}

/* ── ⏱️ คิดตามเวลา (เฟส C ข้อ 19) ─────────────────────────────────────────────────────────── */
/** วันแรก–วันสุดท้ายของถัง (ตามสเกล) · ไม่รู้จัก = null */
export function bucketSpan(key, scale) {
  if (!key) return null;
  if (scale === 'day') return [key, key];
  if (scale === 'week') return [key, addDays(key, 6)];
  if (scale === 'month') {
    const y = +key.slice(0, 4), m = +key.slice(5, 7);
    const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    return [`${key}-01`, addDays(next, -1)];
  }
  if (scale === 'year') return [`${key}-01-01`, `${key}-12-31`];
  return null;
}
const clipDay = (d, from, to) => (from && d < from ? from : to && d > to ? to : d);

/**
 * แทนค่าแต่ละแท่งด้วยค่าที่คิดตามเวลา — คิดใหม่จาก "รายการจริงของช่วง" ด้วย customAggregate เดิม (dim = ไม่แบ่ง)
 *  · prev / prev_pct = แท่งนี้ − แท่งก่อน · แท่งแรกไม่มีแท่งก่อนในช่วง = null
 *  · ytd = ค่าตั้งแต่ 1 ม.ค. ของปีนั้น (ไม่ก่อนต้นช่วงที่โหลด) ถึงสิ้นแท่ง · ช่วงไม่เริ่ม ม.ค. = notes.ytdFrom บอกจอ
 *  · ma  = ค่าของ N แท่งล่าสุดรวมกัน (ตัวชี้วัดแบบรวมได้ ÷ N = ต่อแท่ง) · แท่งไม่ครบ N = null (ข้อมูลไม่พอ ห้ามเดา)
 *  ค่ารวมของการ์ด = ค่าของแท่งสุดท้าย
 */
function applyTimeCalc(card, data, res) {
  const scale = CUSTOM_DIMS[card.dim]?.month ? 'month' : data.scale;
  const base = { ...card, dim: 'none', tcalc: '', dim2: '', measure2: '', topN: 0, chart: 'kpi' };
  const valOver = (from, to, sumDiv = 1) => customAggregate(base, { ...data, from, to, sumDiv }).total;
  const N = Number(card.maN || 3);
  const notes = { ...res.notes, tcalc: card.tcalc };
  const rows = res.rows.map((x, i) => {
    const prev = i > 0 ? res.rows[i - 1].value : null;
    let value = null;
    if (card.tcalc === 'prev') value = x.value != null && prev != null ? rCalc(x.value - prev) : null;
    else if (card.tcalc === 'prev_pct') value = x.value != null && prev != null && prev !== 0 ? rCalc(((x.value - prev) / Math.abs(prev)) * 100) : null;
    else {
      const sp = bucketSpan(x.key, scale);
      if (sp) {
        const end = clipDay(sp[1], data.from, data.to);
        if (card.tcalc === 'ytd') {
          const jan1 = `${end.slice(0, 4)}-01-01`;
          const from = clipDay(jan1, data.from, data.to);
          if (from > jan1 && !notes.ytdFrom) notes.ytdFrom = from;
          value = valOver(from, end);
        } else if (card.tcalc === 'ma') {
          if (i >= N - 1) {
            const sp0 = bucketSpan(res.rows[i - N + 1].key, scale);
            value = sp0 ? valOver(clipDay(sp0[0], data.from, data.to), end, N) : null;
          }
        }
      }
    }
    return { ...x, base: x.value, value };
  });
  const unit = card.tcalc === 'prev_pct' ? '%' : res.unit;
  return { ...res, rows, total: rows.length ? rows[rows.length - 1].value : null, baseTotal: res.total, unit, notes };
}

/**
 * @param card  การ์ด custom (ผ่าน normalizeCustom/customError แล้ว)
 * @param data  { sessions, downtimes, defects, wfRows, sensorDaily, kpiDefs, kpiEntries, kpiPlans, lines, from, to, scale, nowMs,
 *               defIdOf(key), defName(id), statusLabel(status), sensorUnit }
 * @returns {{ rows:[{key,label,value,n,vague?,items}], total:number|null, unit, kind, hidden:number, notes }}
 *   rows ที่ value=null = ตอบไม่ได้ (เช่น ไลน์ที่ยังไม่มีกะปิด) ไม่ใช่ 0 · items = รายการข้างในกลุ่ม (ใช้ drill-down)
 */
export function customAggregate(card = {}, data = {}) {
  let res = card.measure === 'calc' ? aggregateCalc(card, data) : aggregateOne(card, data, card.measure);
  /* 🧩 15/12 เฟส A — ตัวชี้วัดที่สอง (กราฟคู่ซ้อนแกน X เดียวกัน / กราฟกระจาย) · กลุ่มชุดเดียวกับตัวแรก (key ตรงกัน) */
  if (card.measure2 && card.measure !== 'calc' && !res.notes.timeUnsupported) {
    const B = aggregateOne({ ...card, dim2: '' }, data, card.measure2);
    const bOf = new Map(B.rows.map(x => [x.key, x.value]));
    const rows = res.rows.map(x => ({ ...x, value2: bOf.has(x.key) ? bOf.get(x.key) : (B.kind === 'sum' ? 0 : null) }));
    /* 16/12 — กลุ่มที่มีแค่ในตัวที่สอง (เช่น ไลน์ที่ยังไม่มีกะปิด = OEE ไม่มีค่า แต่นับกะได้) ต้องไม่หาย · ตัวแรกไม่มี = null (sum = 0) · ป้ายคลุมเครืออยู่ท้ายเหมือนเดิม */
    const have = new Set(rows.map(x => x.key));
    const onlyB = B.rows.filter(x => !have.has(x.key)).map(x => ({ ...x, value: res.kind === 'sum' ? 0 : null, value2: x.value }));
    const merged = onlyB.length ? [...rows.filter(x => !x.vague), ...onlyB.filter(x => !x.vague), ...rows.filter(x => x.vague), ...onlyB.filter(x => x.vague)] : rows;
    res = { ...res, rows: merged, total2: B.total, unit2: B.unit, kind2: B.kind };
  }
  if (card.tcalc && tcalcAllowed(card) && !res.notes.timeUnsupported) return applyTimeCalc(card, data, res);
  /* 📊 22/12 การ์ดตัวเลข + เส้นแนวโน้ม — ชุดเดียวกับการ์ดเส้นแกนเวลา (customAggregate ตัวเดียวกัน) */
  if (card.spark && sparkAllowed(card) && !res.notes.timeUnsupported) {
    const sp = customAggregate({ ...card, dim: 'time', chart: 'line', spark: false, tcalc: '', dim2: '', measure2: '', topN: 0, cols: [] }, data);
    res = { ...res, spark: sp.notes.timeUnsupported ? null : sp.rows.map(x => ({ key: x.key, label: x.label, value: x.value, n: x.n })) };
    if (sp.notes.timeUnsupported) res.notes = { ...res.notes, sparkHour: true };
  }
  /* 📋 22/12 คอลัมน์เพิ่มของตาราง — แต่ละคอลัมน์คิดด้วย aggregateOne ตัวเดียวกับคอลัมน์หลัก (OEE ถ่วงใหม่ทุกคอลัมน์)
     กลุ่มที่มีแค่ในคอลัมน์เพิ่ม (เช่น ไลน์ที่ยังไม่มีกะปิด แต่นับกะได้) ต้องไม่หาย */
  const cols = !res.notes.timeUnsupported && Array.isArray(card.cols) ? card.cols.filter(k => extraColOptions(card).includes(k)) : [];
  if (cols.length) {
    const parts = cols.map(k => aggregateOne({ ...card, dim2: '' }, data, k));
    const maps = parts.map(P => new Map(P.rows.map(x => [x.key, x.value])));
    const have = new Set(res.rows.map(x => x.key));
    const add = [];
    for (const P of parts) for (const x of P.rows) if (!have.has(x.key)) { have.add(x.key); add.push({ ...x, value: res.kind === 'sum' ? 0 : null }); }
    const all = [...res.rows, ...add];
    const rows = [...all.filter(x => !x.vague), ...all.filter(x => x.vague)]
      .map(x => ({ ...x, extra: parts.map((P, i) => (maps[i].has(x.key) ? maps[i].get(x.key) : (P.kind === 'sum' ? 0 : null))) }));
    res = { ...res, rows, extra: parts.map((P, i) => ({ key: cols[i], unit: P.unit, kind: P.kind, total: P.total })) };
  }
  if (res.notes.timeUnsupported || CUSTOM_DIMS[card.dim]?.time) return res;
  /* ↕️ 15/12 เฟส A — เรียงตามที่ผู้ใช้เลือก (ป้ายคลุมเครือยังอยู่ท้ายเสมอ · กฎ "อื่นๆ ห้ามขึ้นอันดับ 1") */
  const sort = card.sort || 'auto';
  if (sort !== 'auto') {
    const known = res.rows.filter(x => !x.vague), vague = res.rows.filter(x => x.vague);
    const v = (x) => (x.value == null ? null : x.value);
    if (sort === 'label') known.sort((a, b) => natural(a.label, b.label));
    else known.sort((a, b) => {
      if (v(a) == null) return v(b) == null ? natural(a.label, b.label) : 1;   // ไม่มีค่า = ท้ายเสมอ (ห้ามนับเป็น 0)
      if (v(b) == null) return -1;
      return (sort === 'asc' ? v(a) - v(b) : v(b) - v(a)) || natural(a.label, b.label);
    });
    res = { ...res, rows: [...known, ...vague] };
  }
  /* topN (แท่ง/ตาราง เท่านั้น — พาเรโตยุบหางเอง · ตัวเลขไม่ใช้แถว) */
  const top = Number(card.topN) || 0;
  if (top > 0 && ['bar', 'table', 'pie', 'scatter'].includes(card.chart) && res.rows.length > top) {
    return { ...res, hidden: res.rows.length - top, rows: res.rows.slice(0, top) };
  }
  return res;
}

/** แถวสำหรับ <ParetoChart> — ไม่รวมป้ายคลุมเครือ (กฎ "อื่นๆ ห้ามขึ้นอันดับ 1") · จอเขียนจำนวนจาก notes.vague */
export function customParetoRows(agg) {
  return classifyAbc((agg?.rows || []).filter(x => !x.vague && x.value > 0).map(x => ({ name: x.label, value: x.value, n: x.n, key: x.key })), (x) => x.value);
}

/** ค่า → ข้อความ (null = ขีด ห้าม 0) */
export function fmtCustom(v, unit) {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  if (unit === '%') return `${Number(v).toFixed(1)}%`;
  return `${Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`;
}

/* ── 🔎 drill-down: รายการข้างในกลุ่ม ─────────────────────────────────────────────────────── */
const DRILL_COLS = {
  session: ['วันที่', 'ไลน์', 'กะ', 'OEE', 'A', 'P', 'Q', 'ยอดผลิต'],
  downtime: ['วันที่', 'ไลน์', 'เครื่อง', 'ประเภท', 'นาที', 'รายละเอียด'],
  defect: ['วันที่', 'ไลน์', 'MAT', 'ประเภท', 'ชิ้น (เสีย+สงสัย)', 'รายละเอียด'],
  wf: ['เลขที่', 'เรื่อง', 'ใบงาน', 'สถานะ', 'เปิดเมื่อ', 'อนุมัติครบ', 'เวลาเดินใบ (ชม.)'],
  sensor: ['วัน', 'จุด', 'เฉลี่ย', 'ต่ำสุด', 'สูงสุด', 'นาทีที่มีค่า'],
  kpi: ['KPI', 'หน่วยงาน', 'เดือน', 'ค่าจริง', 'ผลเทียบเป้า'],
  mtn: ['เลขที่', 'วันทำงาน', 'ไลน์', 'เครื่อง', 'กลุ่มปัญหา', 'สถานะ', 'เวลาซ่อมของช่าง (นาที)'],
  store: ['วันที่งาน', 'ไลน์ / คลัง', 'MAT', 'ประเภท', 'จำนวน'],
  qa: ['เลขที่', 'วันที่', 'ไลน์', 'พาร์ท', 'แหล่งที่พบ', 'ชิ้น NG', 'สถานะ'],
  claim: ['เลขที่', 'วันที่', 'ลูกค้า', 'ไลน์', 'พาร์ท', 'ชิ้นที่เคลม', 'สถานะ'],
  act5s: ['เลขที่', 'วันที่ตรวจ', 'พื้นที่', 'ประเภท', 'คะแนน (%)'],
  act100p: ['เดือน', 'ประเภท', 'หน่วยงาน', 'โครงการ', 'ยอดลด (บาท)'],
  wf_open: ['เลขที่', 'เรื่อง', 'ใบงาน', 'สถานะ', 'รอที่ขั้นปัจจุบัน (วัน)'],
  sensor_live: ['เวลา', 'จุด', 'ค่า'],
};
export const DRILL_MAX = 300;
const pctTxt = (v) => (v == null ? '—' : `${r1(Number(v))}%`);
const numTxt = (v, d = 2) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString(undefined, { maximumFractionDigits: d }));
const tsTxt = (ts) => { const d = dayOfTs(ts); return d || '—'; };

/**
 * ตารางรายการของกลุ่ม · ค่าทุกช่องมาจากสูตรกลางตัวเดียวกับแท่ง
 * @returns {{ cols:string[], rows:string[][], total:number, shown:number }}
 */
export function drillTable(card = {}, items = [], ctx = {}) {
  const { nowMs = null, defName = () => null, statusLabel = null } = ctx;
  const cols = DRILL_COLS[card.src] || [];
  const sorted = card.src === 'sensor_live' ? [...items].sort((a, b) => b.r.t - a.r.t)   // ล่าสุดก่อน
    : card.src === 'wf_open' ? [...new Map(items.map(x => [x.r.id, x])).values()].sort((a, b) => String(a.r.updated_at || a.r.created_at || '').localeCompare(String(b.r.updated_at || b.r.created_at || '')))   // ใบละแถว · รอนานสุดก่อน
    : [...items].sort((a, b) => (String(b.d || '') < String(a.d || '') ? -1 : String(b.d || '') > String(a.d || '') ? 1 : 0));
  const rowOf = (x) => {
    const r = x.r;
    switch (card.src) {
      case 'session': return [r.work_date || '—', r.line_name || '—', SHIFT_LABEL[r.shift] || r.shift || '—', pctTxt(r.oee), pctTxt(r.oee_a), pctTxt(r.oee_p), pctTxt(r.oee_q),
        r.oee == null ? 'กะยังไม่ปิด' : numTxt(sessionTotalCount(r), 0)];
      case 'downtime': return [x.s?.work_date || '—', x.s?.line_name || '—', r.machine_no || '—', r.dr_downtime_types?.name_th || '—', numTxt(dtRawMin(r, nowMs), 1), r.description || ''];
      case 'defect': return [x.s?.work_date || '—', x.s?.line_name || '—', r.prod_orders?.mat_no || '—', r.dr_defect_types?.name_th || '—', numTxt(defectQtyAll(r), 0), r.description || ''];
      case 'wf': return [r.doc_no || '—', r.title || '', defName(r.def_id) || '—', wfStatusLabel(r.status, statusLabel), tsTxt(r.created_at), r.closed_at ? tsTxt(r.closed_at) : '—',
        r.status === 'approved' && r.closed_at ? numTxt(leadHrs(r), 1) : '—'];
      case 'sensor': return [r.day || '—', r.point || '—', numTxt(Number(r.n) > 0 ? Number(r.v_sum) / Number(r.n) : null), numTxt(r.v_min), numTxt(r.v_max), numTxt(r.n, 0)];
      case 'wf_open': return [r.doc_no || '—', r.title || '', defName(r.def_id) || '—', wfStatusLabel(r.status, statusLabel), numTxt(waitDays(r, Number(ctx.wfNowMs)), 1)];
      case 'sensor_live': return [hhmm(r.t), r.point || '—', numTxt(r.v)];
      case 'kpi': return [x.t?.name || '—', x.t?.scope_value || x.t?.section || '—', x.mk ? bucketLabel(x.mk, 'month') : '—',
        `${numTxt(r.value)}${x.t?.unit ? ` ${x.t.unit}` : ''}`, KPI_STATUS[x.status]?.label || '—'];
      case 'mtn': return [r.mo_no || '—', x.d || '—', r.line_name || '—', r.machine_no || '—', r.problem_group || '—', isMoOpen(r) ? 'ยังไม่ปิด' : 'ปิดแล้ว', numTxt(techRepairMin(r, nowMs ?? undefined), 0)];
      case 'store': return [r.work_date || '—', r.line_name || '—', r.mat_no || '—', STOCK_TYPES.find(t => t.key === r.type)?.label || r.type || '—', numTxt(r.qty)];
      case 'qa': return [r.ncr_no || '—', r.report_date || '—', r.line_name || '—', r.part_no || '—', r.source || '—', numTxt(r.qty_ng, 0), isOpenQaDoc(r) ? 'ยังไม่ปิด' : 'ปิดแล้ว'];
      case 'claim': return [r.claim_no || '—', r.claim_date || '—', r.customer || '—', r.line_name || '—', r.part_no || '—', numTxt(r.qty_claim, 0), isOpenQaDoc(r) ? 'ยังไม่ปิด' : 'ปิดแล้ว'];
      case 'act5s': return [r.audit_no || '—', x.d || '—', r.area_name || '—', r.audit_type || '—', numTxt(r.percent_score)];
      case 'act100p': return [x.mk ? bucketLabel(x.mk, 'month') : '—', r.kind || '—', r.department || '—', r.name || '—', numTxt(r.amount)];
      default: return [];
    }
  };
  const shown = sorted.slice(0, DRILL_MAX);
  return { cols, rows: shown.map(rowOf), total: sorted.length, shown: shown.length };
}

/* 🏷️ 22/12 ชื่อช่องในแผงสร้างการ์ด = ชื่อ field well ของ Power BI (user "เอาคำเป็นมาตรฐานสากล Power BI, Excel ทั้งไทยและอังกฤษ")
   ชื่อช่องเปลี่ยนตามชนิดแผนภูมิแบบ Power BI: คอลัมน์/เส้น/พื้นที่ = แกน X · แกน Y · แท่งนอน = สลับ · วงกลม = คำอธิบายแผนภูมิ + ค่า ·
   ตาราง = แถว + ค่า · กระจาย = ค่า (จุด) + แกน X + แกน Y · การ์ดตัวเลข/มาตรวัด = ค่า
   ภาษาไทยใช้คำของ Power BI/Excel ฉบับภาษาไทย + วงเล็บชื่ออังกฤษ (คนที่เคยใช้ Power BI จับคู่ได้) · ภาษาอังกฤษ = ชื่อ Power BI ตรงๆ (พจนานุกรม en.js)
   🔴 "ตัวชี้วัดที่สอง" ของระบบนี้ **ไม่ใช่ Secondary y-axis** (กฎ no-dual-y-axis วาดเป็นกราฟใบที่สอง) ⇒ ห้ามตั้งชื่อว่าแกน Y รอง — ยกเว้นกระจาย ที่มันคือแกน Y จริง */
export const WELL = {
  x: 'แกน X (X-axis)', y: 'แกน Y (Y-axis)', legend: 'คำอธิบายแผนภูมิ (Legend)', values: 'ค่า (Values)',
  rows: 'แถว (Rows)', multiples: 'ตัวคูณขนาดเล็ก (Small multiples)', second: 'ค่าที่ 2 — กราฟใบที่สอง (Second value)',
  colY: 'แกน Y คอลัมน์ (Column y-axis)', lineY: 'แกน Y เส้น (Line y-axis)',
  columns: 'คอลัมน์ (Columns)', category: 'ประเภท (Category)', binBy: 'กลุ่มที่นับ (Group by)',
};
/** ชื่อช่องของการ์ด: { dim, measure, dim2, measure2 } (เป็นคีย์ของ WELL) */
export function fieldWells(card = {}) {
  const ch = card.chart;
  if (ch === 'pie') return { dim: 'legend', measure: 'values', dim2: 'legend', measure2: 'second' };
  if (ch === 'table') return { dim: 'rows', measure: 'values', dim2: 'legend', measure2: 'second' };
  if (ch === 'matrix') return { dim: 'rows', measure: 'values', dim2: 'columns', measure2: 'second' };
  if (ch === 'treemap' || ch === 'waterfall') return { dim: 'category', measure: ch === 'treemap' ? 'values' : 'y', dim2: 'legend', measure2: 'second' };
  if (ch === 'hist') return { dim: 'binBy', measure: 'values', dim2: 'legend', measure2: 'second' };
  if (ch === 'scatter') return { dim: 'values', measure: 'x', dim2: 'legend', measure2: 'y' };
  if (ch === 'kpi') return { dim: 'x', measure: 'values', dim2: 'legend', measure2: 'second' };
  if (ch === 'gauge') return { dim: 'multiples', measure: 'values', dim2: 'legend', measure2: 'second' };
  if (isHorizontal(card)) return { dim: 'y', measure: 'x', dim2: 'legend', measure2: 'second' };
  if (isCombo(card)) return { dim: 'x', measure: card.chart === 'bar' ? 'colY' : 'y', dim2: 'legend', measure2: 'lineY' };
  return { dim: 'x', measure: 'y', dim2: 'legend', measure2: 'second' };
}

/* 📊 22/12 ข้อ 1 — Combo คอลัมน์ + เส้น "บนแกน Y เดียวกัน" (user "1-9 ลุยเลย")
   ทำได้เฉพาะ 2 ค่า **หน่วยเดียวกัน** (ชิ้น–ชิ้น · %–%) ⇒ สเกลเดียว ไม่ขัดกฎ `no-dual-y-axis`
   หน่วยต่างกัน = ยังเป็นกราฟใบที่สอง (combo 2 แกนต้องให้ user ตัดสินยกเว้นกฎก่อน) */
export const M2_MODES = [{ key: 'split', label: 'กราฟใบที่สอง' }, { key: 'combo', label: 'เส้นบนแกนเดียวกัน (Combo)' }];
const unitOf = (k) => (CUSTOM_MEASURES[k] ? CUSTOM_MEASURES[k].unit || '' : null);
export function canCombo(card = {}) {
  if (!card.measure2 || card.dim2 || !['bar', 'line', 'area'].includes(card.chart)) return false;
  if (!CUSTOM_DIMS[card.dim] || card.dim === 'none') return false;
  const a = unitOf(card.measure), b = unitOf(card.measure2);
  return a != null && a === b;
}
export const isCombo = (card = {}) => card.m2mode === 'combo' && canCombo(card);

/* ── 📊 22/12 ข้อ 3-9 (user "1-9 ลุยเลย") — สูตรของกราฟชนิดใหม่ (ตัววาด WfDashCustomViz แค่วาด) ── */

/** ขั้นสเกลสวย 1·2·2.5·5·10 × 10^n */
export function niceStep(x) {
  if (!(x > 0) || !Number.isFinite(x)) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  const f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
const tidy = (v) => Number(v.toPrecision(12));

/** ข้อ 4 น้ำตก — แท่งลอยสะสมทีละกลุ่ม แล้วจบด้วยแท่ง "รวม" จาก 0 (ตัวชี้วัดแบบรวมได้เท่านั้น)
 *  ค่าว่าง = 0 (รวมได้) · ค่าติดลบ = แท่งลง · `range` = [ล่าง, บน] ให้ recharts วาดแท่งลอย */
export function waterfallRows(rows = []) {
  let cum = 0;
  const out = rows.map(x => {
    const v = Number(x.value) || 0;
    const a = cum; cum = tidy(cum + v);
    return { ...x, delta: v, end: cum, range: [Math.min(a, cum), Math.max(a, cum)], down: v < 0 };
  });
  out.push({ key: '__total', label: 'รวม', total: true, delta: cum, end: cum, range: [Math.min(0, cum), Math.max(0, cum)], n: rows.reduce((t, x) => t + (x.n || 0), 0) });
  return out;
}

/** ข้อ 7 ฮิสโทแกรม — ค่าของแต่ละกลุ่ม (เช่น OEE รายวัน · นาทีหยุดรายเครื่อง) กระจายอยู่ช่วงไหน
 *  จำนวนช่อง = Sturges (5–12) ปัดเป็นขั้นสวย · ช่อง [ล่าง, บน) ยกเว้นช่องสุดท้ายรวมขอบบน (แบบ Excel)
 *  @returns [{ lo, hi, n, keys }] */
export function histBins(values = []) {
  const v = values.filter(x => x != null && Number.isFinite(Number(x))).map(Number);
  if (!v.length) return [];
  const lo = Math.min(...v), hi = Math.max(...v);
  if (lo === hi) return [{ lo, hi, n: v.length }];
  const k = Math.min(12, Math.max(5, Math.ceil(Math.log2(v.length)) + 1));
  const step = niceStep((hi - lo) / k);
  const start = tidy(Math.floor(lo / step) * step);
  const span = tidy((hi - start) / step);
  const nb = Math.max(1, Number.isInteger(span) ? span : Math.floor(span) + 1);   // ค่าสูงสุดตกขอบพอดี = อยู่ช่องสุดท้าย (ไม่เปิดช่องว่างเพิ่ม)
  const bins = Array.from({ length: nb }, (_, i) => ({ lo: tidy(start + i * step), hi: tidy(start + (i + 1) * step), n: 0 }));
  for (const x of v) bins[Math.min(nb - 1, Math.floor(tidy((x - start) / step)))].n++;
  return bins;
}
/** แถวของฮิสโทแกรม: เฉพาะกลุ่มที่มีรายการ (n > 0) และชี้เป้าได้ — แท่งเวลาที่ไม่มีข้อมูล (วันหยุด) ห้ามนับเป็น 0
 *  @returns { bins, used, skipped } skipped = กลุ่มที่ตัดออก (จอต้องเขียน) */
export function histOf(rows = []) {
  const ok = rows.filter(x => !x.vague && x.n > 0 && x.value != null && Number.isFinite(Number(x.value)));
  return { bins: histBins(ok.map(x => x.value)), used: ok.length, skipped: rows.length - ok.length };
}

/** ข้อ 9 Box plot — ค่าราย "แท่งเวลา" ของแต่ละกลุ่ม (เช่น OEE รายวันของแต่ละไลน์)
 *  ต้องมีแกนเวลาในแหล่งข้อมูล · ไม่ใช้คู่กับแบ่งย่อย/ค่าที่ 2 */
export function boxAllowed(card = {}) {
  const src = sourceOf(card.src);
  const dim = CUSTOM_DIMS[card.dim];
  return !!src && !!dim && card.dim !== 'none' && !dim.time && src.dims.includes('time') && !card.dim2 && !card.measure2 && card.measure !== 'calc';
}
/** ควอร์ไทล์แบบรวมปลาย (Excel QUARTILE.INC) · หนวด = ค่าที่ไกลสุดไม่เกิน 1.5×IQR · ที่เหลือ = ค่าผิดปกติ */
export function boxStats(values = []) {
  const v = values.filter(x => x != null && Number.isFinite(Number(x))).map(Number).sort((a, b) => a - b);
  if (!v.length) return null;
  const q = (p) => { const i = (v.length - 1) * p; const a = Math.floor(i); return tidy(v[a] + (v[Math.min(a + 1, v.length - 1)] - v[a]) * (i - a)); };
  const q1 = q(0.25), med = q(0.5), q3 = q(0.75), iqr = tidy(q3 - q1);
  const loF = q1 - 1.5 * iqr, hiF = q3 + 1.5 * iqr;
  const inside = v.filter(x => x >= loF && x <= hiF);
  return {
    n: v.length, min: v[0], max: v[v.length - 1], q1, med, q3,
    lo: inside.length ? inside[0] : q1, hi: inside.length ? inside[inside.length - 1] : q3,
    mean: tidy(v.reduce((a, b) => a + b, 0) / v.length), out: v.filter(x => x < loF || x > hiF),
  };
}

/** ข้อ 3 เมทริกซ์ — ความเข้มสีของช่อง 0–1 เทียบค่ามากสุดของทั้งตาราง (|ค่า|) · ไม่มีค่า = null (ช่องเปล่า ห้ามระบายเป็น 0) */
export function heatLevel(v, max) {
  if (v == null || !Number.isFinite(Number(v)) || !(max > 0)) return null;
  return Math.max(0, Math.min(1, Math.abs(Number(v)) / max));
}

/** ข้อ 5 การ์ดตัวเลข + เส้นแนวโน้ม — เทียบ "แท่งล่าสุดที่มีข้อมูล" กับแท่งก่อนหน้าที่มีข้อมูล (ในช่วงที่เลือกเท่านั้น
 *  ไม่โหลดช่วงก่อนเพิ่ม) · ไม่ครบ 2 แท่ง = null */
export function sparkAllowed(card = {}) {
  const src = sourceOf(card.src);
  return card.chart === 'kpi' && !!src && src.dims.includes('time');
}
export function sparkDelta(spark = []) {
  const has = spark.filter(x => x.n > 0 && x.value != null);
  if (has.length < 2) return null;
  const a = has[has.length - 2], b = has[has.length - 1];
  return { last: b, prev: a, diff: tidy(b.value - a.value), pct: a.value ? tidy(((b.value - a.value) / Math.abs(a.value)) * 100) : null };
}

/** ข้อ 6 สีรายชุด + ตำแหน่งคำอธิบาย — สีอยู่ในพาเลตของธีมเท่านั้น (ดัชนี 0-5 ของ `--dash-s1..6`) */
export const SERIES_SLOTS = 6;
export const LEGEND_POS = [{ key: 'bottom', label: 'ล่าง' }, { key: 'top', label: 'บน' }, { key: 'right', label: 'ขวา' }, { key: 'none', label: 'ซ่อน' }];
export const legendPosOf = (card = {}) => (LEGEND_POS.some(p => p.key === card.legend) ? card.legend : 'bottom');
/** ช่องสีของชุดที่ i (ตามลำดับในคำอธิบาย) · ไม่ตั้ง/ค่าเพี้ยน = null (ใช้ลำดับเดิม) */
export function seriesSlotOf(card = {}, i) {
  const v = Array.isArray(card.colors) ? card.colors[i] : null;
  return Number.isInteger(v) && v >= 0 && v < SERIES_SLOTS ? v : null;
}
