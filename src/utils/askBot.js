/* ══ 💬 askBot — ตัวอ่านคำถาม + สูตรรวมผลของแชท "ถามข้อมูลในระบบ" (2026-11-19 · คำสั่ง user) ══
   ขั้นแรก **ยังไม่มี AI**: จับคำ (keyword) → เลือก "เครื่องมือ" → เครื่องมือเรียกสูตรกลางชุดเดิม
   ตอนได้งบ = เปลี่ยนเฉพาะ `parseQuestion()` เป็น AI · ชั้นเครื่องมือ (`lib/askBotQuery.js`) ใช้ต่อได้ทั้งหมด

   🔴 กติกาที่ห้ามแหก
   · **ไม่เข้าใจ = ไม่เดา** — คืน `intent: null` ให้จอเสนอรูปแบบที่ถามได้ · ชื่อตรงหลายตัว = ให้คนเลือก
   · **ห้ามมีสูตรชุดที่ 2** — OEE ถ่วงด้วย `wavg`+`wLoad/wRun/wProd` (เหมือนกราฟ 10 วันของ /oee-analytics) ·
     downtime จัดแท่งด้วย `dtBucketName()` · ยอดผลิตต่อใบ = `orderProducedQty()` · ยุบชั้น OP ด้วย `collapseOps()`
   · **ยอดผลิต = "ชิ้น"** ห้ามยุบคู่ RH/LH (กฎ "ชิ้น ≠ shot") — ยุบเฉพาะชั้น OP (ขั้นตอนของชิ้นเดียวกัน)
   · ไฟล์นี้ **pure** (ห้าม import supabase) — เทสด้วย `node --test` ตรงๆ · วันที่รับ `today` จากผู้เรียกเสมอ
   📄 docs/modules/askbot.md */
import { wavg, wLoad, wRun, wProd, orderProducedQty, dtMinBySession, dtPlannedSplit, dtRawMin, defectQtyAll, sumSuspectPending, dtCategoryOf } from './oee.js';
import { dtTypeName } from './downtimeCategory.js';
import { isVague } from './unclassified.js';
import { OPEN_MO_STATUSES, MO_STATUS_LABEL } from './mtnStepPerm.js';
import { buildScheduleMaps, resolveAssignedShift } from './shiftAssign.js';
import { bahtPerUnit, RATE_SANE_MIN, RATE_SANE_MAX } from './energy.js';
import { addDaysStr } from './workDate.js';
import { dtBucketName, buildDtIndex, dtTrashStats } from './downtimeCategory.js';
import { collapseOps } from './pairTotals.js';
import { partCoreOf } from './partGroup.js';
import { weekMonday, bucketAxis, bucketKey, bucketLabel, ALL_FROM } from './timeRange.js';
import { tr } from './i18n.js';

/* ── 1) ช่วงเวลา ─────────────────────────────────────────────────────────── */
/* 🔴 ไม่รับตัวย่อแบบไม่มีจุด ("มค" "กค") — เป็นข้อความย่อยของคำทั่วไปได้ ("ซ่อมค้าง" มี "มค")
   เจอจริงตอนลองถาม 19/11: "ใบแจ้งซ่อมค้างกี่ใบ" ถูกอ่านเป็นเดือน ม.ค. */
const TH_MONTHS = [
  ['มกราคม', 'ม.ค.'], ['กุมภาพันธ์', 'ก.พ.'], ['มีนาคม', 'มี.ค.'],
  ['เมษายน', 'เม.ย.'], ['พฤษภาคม', 'พ.ค.'], ['มิถุนายน', 'มิ.ย.'],
  ['กรกฎาคม', 'ก.ค.'], ['สิงหาคม', 'ส.ค.'], ['กันยายน', 'ก.ย.'],
  ['ตุลาคม', 'ต.ค.'], ['พฤศจิกายน', 'พ.ย.'], ['ธันวาคม', 'ธ.ค.'],
];
export const MONTH_LABEL = TH_MONTHS.map(m => m[1]);

const pad2 = (n) => String(n).padStart(2, '0');
const lastDayOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();   // m = 1..12
const addDay = (s, n) => addDaysStr(s, n);

function monthRange(y, m, today) {
  const from = `${y}-${pad2(m)}-01`;
  const end = `${y}-${pad2(m)}-${pad2(lastDayOf(y, m))}`;
  if (from > today) return { from, to: end, future: true };
  return { from, to: end < today ? end : today };
}

/* ── วันที่ระบุ (14/12 · คำสั่ง user "ลูกค้าบอกว่างาน 060 วันที่ 7/12/26 มีปัญหา") ──────────
   รับ 3 รูป: `7/12/26` · `7/12/2026` · `7/12/2569` · `7/12` (ไม่บอกปี = ปีนี้) · `2026-12-07` ·
   `วันที่ 7 ธ.ค. [69]` (ชื่อเดือนต้องมี "วันที่" นำ — ไม่งั้น "HDF1 ต.ค." จะกลายเป็นวันที่ 1)
   🔴 ตัวคั่นรับแค่ "/" — "-" เป็นชื่อไลน์ได้ ("Line 60-61") · วัน/เดือน = แบบไทย (วันก่อน)
   🔴 ปี 2 หลักกำกวม (26 = ค.ศ. 2026 · 69 = พ.ศ. 2569) ⇒ เอาตัวที่อยู่ในช่วง 10 ปีย้อนหลังถึงปีหน้า
      ได้ตัวเดียวถึงรับ · ได้ 0 หรือ 2 ตัว = error ให้พิมพ์ปี 4 หลัก (ห้ามเดา)
   🔴 วันที่ไม่มีจริง (31/11) / ยังมาไม่ถึง = error · ไม่บอกปีแล้วยังมาไม่ถึง = บอกให้ระบุปี */
function yearOfText(yTxt, y0) {
  if (!yTxt) return { y: y0, guessed: true };
  let y = +yTxt;
  if (yTxt.length === 4) return { y: y > 2400 ? y - 543 : y };
  const cands = [2000 + y, 1957 + y].filter(c => c >= y0 - 10 && c <= y0 + 1);
  if (cands.length !== 1) return { error: `ปี "${yTxt}" ตีความได้ไม่ชัด — พิมพ์ปี 4 หลัก เช่น 7/12/${y0}` };
  return { y: cands[0] };
}
export function dayFromText(text, today) {
  const t = String(text || '').toLowerCase();
  const y0 = +today.slice(0, 4);
  let d = null, m = null, yTxt = null;
  const iso = t.match(/(?:^|\D)(\d{4})-(\d{2})-(\d{2})(?!\d)/);
  const num = t.match(/(?:^|[^\d/])(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{4}|\d{2}))?(?![\d/])/);
  /* 2 วันขึ้นไป ("1/12 - 7/12") = ช่วง ⇒ ตอบไม่ได้ ห้ามเลือกวันแรกเงียบๆ */
  const nDates = (t.match(/(?:^|[^\d/])\d{1,2}\s*\/\s*\d{1,2}(?:\s*\/\s*(?:\d{4}|\d{2}))?(?![\d/])/g) || []).length
    + (t.match(/(?:^|\D)\d{4}-\d{2}-\d{2}(?!\d)/g) || []).length;
  if (nDates > 1) return { error: 'ระบุวันที่ได้ทีละวัน — ถามเป็นช่วงให้ใช้ "สัปดาห์นี้" / "เดือน 12" แทน' };
  if (iso) { yTxt = iso[1]; m = +iso[2]; d = +iso[3]; }
  else if (num) { d = +num[1]; m = +num[2]; yTxt = num[3] || null; }
  else {
    for (let i = 0; i < 12 && m == null; i++) for (const w of TH_MONTHS[i]) {
      const r = t.match(new RegExp(`วันที่\\s*(\\d{1,2})\\s*${w.replace(/\./g, '\\.')}\\s*(\\d{4}|\\d{2})?(?!\\d)`));
      if (r) { d = +r[1]; m = i + 1; yTxt = r[2] || null; break; }
    }
  }
  if (d == null) return null;
  const yr = yearOfText(yTxt, y0);
  if (yr.error) return { error: yr.error };
  if (m < 1 || m > 12 || d < 1 || d > lastDayOf(yr.y, m)) return { error: `ไม่มีวันที่ ${d}/${m}/${yr.y}` };
  const ds = `${yr.y}-${pad2(m)}-${pad2(d)}`;
  if (ds > today) return { error: yr.guessed ? `${d}/${m}/${yr.y} ยังมาไม่ถึง — ถ้าหมายถึงปีอื่น พิมพ์ปีต่อท้าย เช่น ${d}/${m}/${yr.y - 1}` : `${ds} ยังมาไม่ถึง` };
  return { from: ds, to: ds, label: `วันที่ ${ds}${yr.guessed ? ' (ไม่ได้ระบุปี = ปีนี้)' : ''}`, explicit: true, day: true, guessed: !!yr.guessed };
}

/**
 * อ่านช่วงเวลาจากข้อความ — คืน `{ from, to, label, explicit }` หรือ `{ error }`
 * ไม่พบคำบอกช่วง = `null` (ผู้เรียกใช้ค่าตั้งต้นของคำถามนั้น แล้ว**ต้องเขียนบอก**ว่าใช้ค่าไหน)
 * 🔴 "เดือน 10" ไม่ระบุปี = ปีของ `today` · ยังมาไม่ถึง = `error` (ห้ามเดาว่าหมายถึงปีที่แล้ว)
 */
export function periodFromText(text, today) {
  const t = String(text || '').toLowerCase();
  const y0 = +today.slice(0, 4), m0 = +today.slice(5, 7);
  if (/วันนี้|today/.test(t)) return { from: today, to: today, label: `วันนี้ (${today})`, explicit: true };
  if (/เมื่อวาน|yesterday/.test(t)) { const d = addDay(today, -1); return { from: d, to: d, label: `เมื่อวาน (${d})`, explicit: true }; }
  if (/(สัปดา(?:ห์)?|อาทิตย์)นี้|this ?week/.test(t)) return { from: weekMonday(today), to: today, label: `สัปดาห์นี้ (${weekMonday(today)} – ${today})`, explicit: true };
  /* "สัปดา" = สัปดาห์พิมพ์ตก ห์ (คำถามจริง b79c1eeb · 21/12) */
  if (/(สัปดา(?:ห์)?|อาทิตย์)(ที่แล้ว|ก่อน)|last ?week/.test(t)) {
    const mon = addDay(weekMonday(today), -7);
    return { from: mon, to: addDay(mon, 6), label: `สัปดาห์ที่แล้ว (${mon} – ${addDay(mon, 6)})`, explicit: true };
  }
  if (/เดือนนี้|this ?month/.test(t)) return { ...monthRange(y0, m0, today), label: `เดือนนี้ (${MONTH_LABEL[m0 - 1]} ${y0})`, explicit: true };
  if (/เดือน(ที่แล้ว|ก่อน)|last ?month/.test(t)) {
    const y = m0 === 1 ? y0 - 1 : y0, m = m0 === 1 ? 12 : m0 - 1;
    return { ...monthRange(y, m, today), label: `เดือนที่แล้ว (${MONTH_LABEL[m - 1]} ${y})`, explicit: true };
  }

  /* 🔎 วันเดียวระบุ (14/12 · สอบกลับ "060 วันที่ 7/12/26") — ดู `dayFromText` */
  const day = dayFromText(t, today);
  if (day) return day;

  /* เดือนระบุ — "เดือน 10" · "เดือน 10/2026" · "ต.ค." · "ตุลาคม 2569" */
  let m = null, yTxt = null;
  const num = t.match(/เดือน\s*(\d{1,2})(?:\s*[/-]\s*(\d{4}))?/);
  if (num) { m = +num[1]; yTxt = num[2] || null; }
  if (m == null) {
    for (let i = 0; i < 12 && m == null; i++) {
      for (const w of TH_MONTHS[i]) {
        const idx = t.indexOf(w);
        if (idx >= 0) { m = i + 1; const after = t.slice(idx + w.length).match(/^\s*(\d{4})/); yTxt = after ? after[1] : null; break; }
      }
    }
  }
  if (m == null) return null;
  if (m < 1 || m > 12) return { error: `ไม่มีเดือนที่ ${m}` };
  let y = yTxt ? +yTxt : y0;
  if (y > 2400) y -= 543;                       // พ.ศ. → ค.ศ.
  const r = monthRange(y, m, today);
  if (r.future) return { error: `${MONTH_LABEL[m - 1]} ${y} ยังมาไม่ถึง — ถ้าหมายถึงปีอื่น พิมพ์ปีต่อท้าย เช่น "เดือน ${m}/${y - 1}"` };
  return { from: r.from, to: r.to, label: `${MONTH_LABEL[m - 1]} ${y}${yTxt ? '' : ' (ไม่ได้ระบุปี = ปีนี้)'}`, explicit: true };
}

/* ── 2) จับเจตนา ─────────────────────────────────────────────────────────── */
/* ลำดับสำคัญ: OEE → downtime → ยอดผลิต ("oee ผลิต" = ถาม OEE ไม่ใช่ยอด) */
/* 🔎 เลขใบผลิต (`prod_orders.prod_no`) — ต้องมีคำนำ (order/ออเดอร์/ใบผลิต/prod) · เลขต้องมีตัวเลข ยาว ≥ 6
   🔴 prod_no ไม่ unique — ใบคัมบังวนใช้หลายวัน ⇒ ตัวตอบต้องให้เลือกวัน ห้ามเดา (askBotQuery `toolTraceOrder`) */
const PROD_NO_RE = /(?:order|ออ(?:ร์)?เดอร์|ใบผลิต|prod(?:_?no)?)(?:\s*(?:no\.?|number|เลขที่|เลข|นี้|#|:))*\s*((?=[a-z-]*\d)[a-z0-9][a-z0-9-]{5,39})/i;
/** เลขใบผลิตในข้อความ (ตัวพิมพ์ใหญ่ — แบบที่เก็บใน DB) · ไม่เจอ = `null` */
export function prodNoFromText(text) {
  const m = PROD_NO_RE.exec(String(text || ''));
  return m ? m[1].toUpperCase() : null;
}

export const INTENTS = [
  /* "ต่ำสุด" มาก่อน "oee" เฉยๆ · "ตอนนี้" มาก่อน "downtime สูงสุด" — ลำดับคือความหมาย ห้ามสลับ */
  /* 📦 ของต่ำกว่าขั้นต่ำ (10/12 · คำถามจริงใน askbot_unanswered) — 3 ทะเบียนคนละเรื่อง ⇒ ไม่ระบุชนิด = ถามกลับ (user เคาะ "ให้ระบุว่าถามถึงอะไร")
     มาก่อนทุกตัว: "stock งาน รายการไหนน่าเป็นห่วงที่สุด" ห้ามไปตกที่อื่น */
  /* 🔎 สอบกลับพาร์ท+วัน (14/12 · คำสั่ง user) — มาก่อนทุกตัว: "…รายละเอียดงานที่ผลิต…" ห้ามไปตกที่ยอดผลิต
     "มีปัญหา" เฉยๆ กว้างเกิน ⇒ นับเป็นสอบกลับเฉพาะตอนมีวันที่แบบ d/m อยู่ในคำถามด้วย */
  /* 🔎 สอบกลับจากเลขใบผลิต (14/12) — ต้องมีคำว่า order/ใบผลิต/prod ตามด้วยเลขที่มีตัวเลข (เลข MAT 8 หลักเปล่าๆ ไม่เข้า) */
  { key: 'trace_order', re: PROD_NO_RE, defaultPeriod: null, needSubject: null },
  { key: 'trace', re: /สอบกลับ|ย้อนรอย|trace|เคลม|claim|complain|ร้องเรียน|ลูกค้า\s*(แจ้ง|บอก)|งานหลุด|หลุด\s*(ไป)?\s*(ที่|ถึง)?\s*ลูกค้า|(?=.*\d{1,2}\s*\/\s*\d{1,2}).*มีปัญหา/, defaultPeriod: null, needSubject: 'part' },
  { key: 'stock_min', re: /ขั้นต่ำ|ต่ำกว่า\s*min|ถึง\s*min|ใกล้หมด|ของจะหมด|น่าเป็นห่วง|safety\s*stock|below\s*min/, defaultPeriod: null, needSubject: null },
  { key: 'oee_lowest', re: /(oee|โออีอี|ประสิทธิภาพ|เปอร์เซ็นต์เครื่อง).*(ต่ำ|แย่|น้อย)(สุด|ที่สุด)|(ต่ำ|แย่|น้อย)(สุด|ที่สุด).*(oee|โออีอี|ประสิทธิภาพ|เปอร์เซ็นต์เครื่อง)|lowest|worst/, defaultPeriod: 'today', needSubject: null },
  { key: 'oee', re: /oee|โออีอี|ประสิทธิภาพ|เปอร์เซ็นต์เครื่อง/, defaultPeriod: 'today', needSubject: 'line' },
  { key: 'down_now', re: /((down\s*time|ดาว(น์)?\s*ไทม์|หยุด|เครื่องเสีย|เครื่องพัง|ดาวน์).*(ตอนนี้|ขณะนี้|อยู่ไหม|อยู่มั้ย|อยู่บ้าง|now))|((ตอนนี้|ขณะนี้|now).*(down\s*time|ดาว(น์)?\s*ไทม์|หยุด|เครื่องเสีย|เครื่องพัง|ดาวน์))|(ไลน์|เครื่อง)ไหน(หยุด|ดาวน์|เสีย|พัง)/, defaultPeriod: null, needSubject: null },
  /* d[o0]w?e?n time = พิมพ์ผิดที่เจอจริง ("doentime" · 30/11) */
  { key: 'downtime_top', re: /down\s*time|d[o0]w?e?n\s*t[iy]me?|ดาว(น์)?\s*ไทม์|เครื่องหยุด|หยุดเครื่อง|เครื่องเสีย|เครื่องพัง|หยุดนาน|สาเหตุ(ที่)?หยุด/, defaultPeriod: 'week', needSubject: null },
  { key: 'mo_open', re: /(^|[^a-z])mo([^a-z]|$)|แจ้งซ่อม|ใบซ่อม|งานซ่อม|รอช่าง|ช่างยังไม่มา/, defaultPeriod: null, needSubject: null },
  { key: 'fourm_pending', re: /4\s*m|โฟร์เอ็ม|changing\s*point/, defaultPeriod: null, needSubject: null },
  /* 🧾 "ใบสแครป" = ใบรายงานของเสีย FM-PD2-002 (`/scrap-report`) — ต้องมาก่อน defect_top ("ใบรายงานของเสีย" มีคำว่า ของเสีย) */
  { key: 'scrap_report', re: /ใบ\s*(สแครป|scrap)|scrap\s*report|ใบ\s*รายงาน\s*ของเสีย/, defaultPeriod: 'month', needSubject: null },
  /* "งานเสีย" = คำที่หน้างานพิมพ์จริง (user ทัก 19/11: "วันนี้มีงานเสียอะไรบ้าง" ตอบไม่ได้) */
  { key: 'defect_top', re: /ของเสีย|งานเสีย|ชิ้นงานเสีย|เสียอะไร|ของไม่ผ่าน|งานไม่ผ่าน|สแครป|defect|reject|scrap|(^|[^a-z])ng([^a-z]|$)/, defaultPeriod: 'week', needSubject: null },
  /* 🗓️ ขาดงานบ่อย (11/12 · คำถามจริง "ขอชื่อพนักงานที่ขาดงานบ่อย") — มาก่อน attendance ("ขาดงาน")
     user เคาะ: นับทุกแบบที่ไม่มาทำงาน · เกณฑ์ = เกินค่าเฉลี่ยของคนที่ไม่มา · 10 อันดับ · ไม่บอกช่วง = ถามกลับ */
  { key: 'absent_top', re: /(ขาด(งาน)?|ลา(งาน)?|ไม่มา(ทำงาน)?)\s*บ่อย|(ขาด(งาน)?|ลา(งาน)?)\s*(มาก|เยอะ)\s*(ที่)?สุด|absent/, defaultPeriod: 'month', needSubject: null },
  { key: 'attendance', re: /มาทำงาน|เช็คชื่อ|ขาดงาน|คนขาด|มากี่คน|คนมา|ใครลา|กำลังคน|คนครบ|attendance/, defaultPeriod: 'today', needSubject: null },
  /* "ยอด" เดี่ยวๆ = ยอดผลิต แต่ "ยอดขาย" ไม่ใช่ (ยังไม่มีเครื่องมือ ⇒ ต้องตอบว่าไม่เข้าใจ) */
  /* ⚡ ค่าไฟ (09/12 · คำสั่ง user) — ข้อมูลรายเดือนจาก /energy (DR energy_monthly) · ต้องมาก่อน production ("ยอดใช้ไฟ") */
  { key: 'electricity', re: /ค่าไฟ|ใช้ไฟ|หน่วยไฟ|ไฟฟ้า|พลังงาน|kwh|electric|energy/, defaultPeriod: 'month', needSubject: null },
  /* 🔎 ค้นปัญหาจากรายละเอียด downtime (10/12 · "ปัญหา nut feeder") — คำที่เหลือ = คำค้น ไม่ใช่ชื่อไลน์ */
  { key: 'dt_search', re: /^\s*(ปัญหา|อาการ|ประวัติปัญหา|ค้นปัญหา)/, defaultPeriod: 'month', needSubject: null },
  /* 🧭 สถานการณ์รวม (10/12 · user เคาะ 4 อย่าง: ยอดผลิต · เครื่องหยุดตอนนี้ · OEE · MO/4M ค้าง) — มาก่อน production ("ไลน์ผลิต") */
  { key: 'overview', re: /สถานการณ์|เป็นยังไงบ้าง|เป็นไงบ้าง|overview|สรุปวันนี้/, defaultPeriod: 'today', needSubject: null },
  /* ไม่ระบุไลน์/พาร์ท = รวมทุกไลน์ในขอบเขตผู้ถาม (09/12 · คำสั่ง user "ควรจะถามภาพรวมได้ด้วย") */
  { key: 'production', re: /ยอดผลิต|ผลิต|กี่ชิ้น|ทำได้(กี่|เท่า)|ยอด(?!ขาย)|output|production/, defaultPeriod: 'month', needSubject: null },
];

/* คำที่ไม่ใช่ชื่อไลน์/พาร์ท — ตัดทิ้งก่อนเอาส่วนที่เหลือไปค้นชื่อ
   🔴 ภาษาไทยไม่มีเว้นวรรค ("ขอยอดผลิตงาน apron…") ⇒ ฝั่งไทยต้องตัดแบบ "ข้อความย่อย"
      แต่ฝั่งอังกฤษ/ตัวเลขตัดแบบ **ทั้งคำเท่านั้น** — ชื่อไลน์/พาร์ทส่วนใหญ่เป็นอักษรละติน
      ตัดแบบข้อความย่อยฝั่งนั้น = "TOPPER" เหลือ "PER" แล้วค้นผิดตัว */
const THAI_FILLER = /งานหลุด|หลุดไปที่|หลุดไปถึง|หลุดไป|หลุด|สอบกลับ|ย้อนรอย|ร้องเรียน|เคลม|ลูกค้าแจ้งว่า|ลูกค้าบอกว่า|ลูกค้าแจ้ง|ลูกค้าบอก|ลูกค้า|แจ้งว่า|บอกว่า|มีปัญหา|เมื่อวันที่|วันที่|ขอชื่อพนักงาน|ชื่อพนักงาน|พนักงาน|ขอชื่อ|รายชื่อ|ไม่มาทำงาน|ลางาน|สถานการณ์|เป็นยังไงบ้าง|เป็นไงบ้าง|ยังไง|สรุป|รายละเอียด|ต่ำกว่าขั้นต่ำ|ใกล้ขั้นต่ำ|ถึงขั้นต่ำ|ขั้นต่ำ|ใกล้หมด|ของจะหมด|น่าเป็นห่วงที่สุด|น่าเป็นห่วง|รายการที่|รายการ|ต่ำกว่า|หน้าไลน์|ข้างไลน์|อะไหล่|คัมบัง|สต็อก|สต๊อก|ประวัติปัญหา|ค้นปัญหา|ปัญหา|อาการ|ค่าไฟ|ใช้ไฟ|หน่วยไฟ|ไฟฟ้า|พลังงาน|ทั้งโรงงาน|ทั้งหมด|โรงงาน|รวม|ใบรายงานของเสีย|ใบสแครป|สแครป|ประสิทธิภาพ|เปอร์เซ็นต์เครื่อง|เครื่องเสีย|เครื่องพัง|หยุดนาน|สาเหตุที่|สาเหตุ|ดาวน์|งานซ่อม|ช่างยังไม่มา|รอช่าง|ของไม่ผ่าน|งานไม่ผ่าน|เปลี่ยน|คนมา|ใครลา|กำลังคน|คนครบ|ทำได้|นาน|พัง|บ่อยที่สุด|บ่อยสุด|บ่อย|ชิ้นงานเสีย|งานเสีย|เสีย|มีเครื่อง|เครื่อง|หยุด|มี|ใคร|ต่ำที่สุด|ต่ำสุด|แย่ที่สุด|แย่สุด|น้อยที่สุด|น้อยสุด|ตอนนี้|ขณะนี้|อยู่ไหม|อยู่มั้ย|อยู่บ้าง|ไหนบ้าง|แจ้งซ่อม|ใบซ่อม|โฟร์เอ็ม|ของเสีย|มาทำงาน|เช็คชื่อ|ขาดงาน|คนขาด|มากี่คน|กี่คน|กี่ใบ|ค้าง|รออนุมัติ|อนุมัติ|ไหม|มั้ย|ไหน|อยู่|ดาว(น์)?\s*ไทม์|เครื่องหยุด|หยุดเครื่อง|ยอดผลิต|ผลิต|กี่ชิ้น|สูงสุด|มากที่สุด|มากสุด|อันดับ|อะไร|บ้าง|เท่าไหร่|เท่าไร|ไปแล้ว|แล้ว|ได้|ไป|ของ|ขอ|ยอด|ดู|หน่อย|ครับ|ค่ะ|คะ|นะ|ไลน์|ไลฯื?|งาน|ชิ้น|กี่|ที|สุด/g;
const LATIN_FILLER = /\b(trace|claim|complain|absent|overview|stock|kanban|spares?|safety|below|min|line\s*side|d[o0]w?e?n\s*t[iy]me?|kwh|electric|energy|scrap\s*report|scrap|changing\s*point|reject|lowest|worst|now|mo|4\s*m|ng|defects?|attendance|oee|down\s*time|downtime|top|line|output|production|today|yesterday|this|last|week|month)\b|[?？!]/g;
const THAI_RUN = /([฀-๿]+)/;
/* 🔴 ห้ามตัดคำกลางพยางค์ — "ที" ใน "ชุดที่" ตามด้วยไม้เอก ⇒ ไม่ใช่คำว่า "ที" (เคสจริงตอนลองถาม 19/11)
   ⇒ ตัดได้เฉพาะเมื่อตัวถัดไป **ไม่ใช่** สระบน/ล่าง/วรรณยุกต์ (อักขระประกอบของพยางค์เดียวกัน) */
const THAI_MARK_AHEAD = /^[ัิ-ฺ็-๎]/;
const stripThaiFiller = (run) => run.replace(THAI_FILLER, (m, ...a) => {
  const off = a[a.length - 2], str = a[a.length - 1];
  return THAI_MARK_AHEAD.test(str.slice(off + m.length)) ? m : ' ';
});

/* "วันที่ 7 ธ.ค. 69" ทั้งก้อน (ปี 2 หลักต้องหายไปด้วย ไม่งั้นค้างเป็นชื่อพาร์ท "69") */
const DAY_MONTH_WORD = new RegExp(`วันที่\\s*\\d{1,2}\\s*(${TH_MONTHS.flat().map(w => w.replace(/\./g, '\\.')).join('|')})\\s*(\\d{4}|\\d{2})?(?!\\d)`, 'g');
function stripPeriodWords(t) {
  let s = t.replace(/(^|[^\d/])\d{1,2}\s*\/\s*\d{1,2}(\s*\/\s*(\d{4}|\d{2}))?(?![\d/])/g, '$1 ')
    .replace(/(^|\D)\d{4}-\d{2}-\d{2}(?!\d)/g, '$1 ')
    .replace(DAY_MONTH_WORD, ' ')
    .replace(/เดือน\s*\d{1,2}(\s*[/-]\s*\d{4})?/g, ' ')
    .replace(/วันนี้|เมื่อวาน|(สัปดา(?:ห์)?|อาทิตย์)(นี้|ที่แล้ว|ก่อน)|เดือน(นี้|ที่แล้ว|ก่อน)/g, ' ')
    .replace(SHIFT_WORDS, ' ');
  for (const names of TH_MONTHS) for (const w of names) s = s.split(w).join(' ');
  return s.replace(/(^|\s)(25|20)\d{2}(?=\s|$)/g, ' ');
}

/* คำไทยสั้นที่ตัดแบบข้อความย่อยไม่ได้ ("ใบ"/"คน" อยู่ในคำอื่นเยอะ) ⇒ ตัดเฉพาะตอนยืนเดี่ยวเป็นคำ */
const SOLO_THAI = new Set(['ที่', 'ใบ', 'คน', 'ลา', 'ช่าง', 'ซ่อม', 'ครบ', 'ไม่ผ่าน']);

function subjectOf(t) {
  return stripPeriodWords(t).split(THAI_RUN)
    .map(part => (THAI_RUN.test(part) ? stripThaiFiller(part) : part.replace(LATIN_FILLER, ' ')))
    .join(' ').split(/\s+/).filter(w => w && !SOLO_THAI.has(w)).join(' ').trim();
}

/**
 * @returns {{ intent:string|null, period:object|null, periodDefault:string|null, subject:string, error?:string }}
 */
/* ── กะ (20/11 · คำสั่ง user "ใส่คำว่ากะเช้า กะดึก กะนี้") ─────────────────────
   กะเช้า = 'day' · กะดึก = 'night' (ค่าเดียวกับ `production_sessions.shift`)
   🔴 "กะนี้" = กะปัจจุบัน **ของวันทำงานนี้** — ผู้เรียกส่ง `shiftNow` (`getCurrentShift()`) เข้ามา
      ไฟล์นี้ไม่อ่านนาฬิกาเอง (pure + เทสตรึงได้) · ไม่ส่ง = ตัดสินไม่ได้ ⇒ error ห้ามเดา
   🔴 "กะนี้" ไม่บอกช่วง = วันนี้ (กะนี้ของเมื่อวานไม่มีความหมาย) */
/* 🕐 "เมื่อกี้" (20/11 · คำสั่ง user) = **กะก่อนหน้ากะปัจจุบัน** (กะล่าสุดที่จบไปแล้ว)
   ตีความแบบนี้เพราะคำตอบนับเฉพาะกะที่ปิดแล้ว — "กะนี้" ส่วนใหญ่ยังไม่ปิด
   🔴 คำตอบต้องเขียนบอกเสมอว่าตีความเป็นกะไหน วันไหน (ป้ายช่วง) — ไม่ใช่ความหมายที่ชัดในตัว */
const SHIFT_WORDS = /กะ\s*(เช้า|ดึก|นี้|ปัจจุบัน|ที่แล้ว|ก่อน)|เมื่อกี้|เมื่อกี๊|day\s*shift|night\s*shift/g;
export const SHIFT_LABEL = { day: 'กะเช้า', night: 'กะดึก' };

export function shiftFromText(t, shiftNow = null, today = null) {
  const s = String(t || '').toLowerCase();
  if (/กะ\s*เช้า|day\s*shift/.test(s)) return { shift: 'day', label: SHIFT_LABEL.day };
  if (/กะ\s*ดึก|night\s*shift/.test(s)) return { shift: 'night', label: SHIFT_LABEL.night };
  if (/กะ\s*(นี้|ปัจจุบัน)/.test(s)) {
    if (shiftNow !== 'day' && shiftNow !== 'night') return { error: 'ยังบอกไม่ได้ว่าตอนนี้เป็นกะไหน — พิมพ์ "กะเช้า" หรือ "กะดึก" แทน' };
    return { shift: shiftNow, label: `กะนี้ (${SHIFT_LABEL[shiftNow]})`, isNow: true };
  }
  if (/เมื่อกี้|เมื่อกี๊|กะ\s*(ที่แล้ว|ก่อน)/.test(s)) {
    if ((shiftNow !== 'day' && shiftNow !== 'night') || !today) return { error: 'ยังบอกไม่ได้ว่ากะก่อนหน้าคือกะไหน — พิมพ์ "กะเช้า" หรือ "กะดึก" พร้อมวัน เช่น "กะดึก เมื่อวาน"' };
    /* กะเช้าตอนนี้ ⇒ ก่อนหน้า = กะดึกของวันทำงานเมื่อวาน · กะดึกตอนนี้ ⇒ กะเช้าของวันทำงานเดียวกัน */
    const prev = shiftNow === 'day' ? { shift: 'night', date: addDay(today, -1) } : { shift: 'day', date: today };
    return { shift: prev.shift, prevDate: prev.date, label: `เมื่อกี้ = กะก่อนหน้า (${SHIFT_LABEL[prev.shift]} ${prev.date})` };
  }
  return null;
}

export function parseQuestion(text, today, { shiftNow = null } = {}) {
  const raw = String(text || '').trim();
  const t = raw.toLowerCase();
  const it = INTENTS.find(i => i.re.test(t)) || null;
  const sh = shiftFromText(t, shiftNow, today);
  /* "กราฟรายเดือน 060" — คำสั่งทำกราฟห้ามถูกอ่านเป็นช่วงเวลา ("เดือน 06" = มิ.ย.) ⇒ ตัดทิ้งก่อนอ่านช่วง (22/12) */
  let p = periodFromText(chartFromText(t) ? t.replace(/ราย\s*เดือน/g, ' ') : t, today);
  if (!p && sh?.isNow) p = periodFromText(tr("วันนี้"), today);     // กะนี้ = วันนี้
  if (!p && sh?.prevDate) p = { from: sh.prevDate, to: sh.prevDate, label: sh.prevDate, explicit: true };   // เมื่อกี้ = วันของกะก่อนหน้า
  const subject = subjectOf(t);
  if (!it) return { intent: null, period: null, periodDefault: null, subject, shift: null };
  /* 📊 กราฟรายเดือน (21/12 · ต้นแบบ = ค้นปัญหาเท่านั้น) — ไม่บอกช่วง = ทั้งปีนี้ · พิมพ์ "ปีนี้/ทั้งปี" = นับว่าระบุแล้ว */
  const chart = CHART_INTENTS.includes(it.key) ? chartFromText(t) : null;
  if (chart && !p && !sh) p = /ปีนี้|ทั้ง\s*ปี/.test(t) ? chartYearPeriod(today, { explicit: true }) : null;
  if (p?.error || sh?.error) return { intent: it.key, period: null, periodDefault: null, subject, shift: null, error: p?.error || sh.error };
  /* ขอกราฟ = คำสั่งทำกราฟไม่ใช่ชื่อไลน์ ("oee HDF1 กราฟรายเดือน" → HDF1) · ค้นปัญหาใช้ keyword แยกอยู่แล้ว */
  const subj = chart && it.key !== 'dt_search' ? subjectOf(t.replace(CHART_WORDS, ' ').replace(CHART_TAIL, ' ')) : subject;
  return { intent: it.key, period: p, periodDefault: p ? null : (chart ? 'year' : it.defaultPeriod), subject: subj, chart,
    shift: sh ? { key: sh.shift, label: sh.label } : null,
    stockKind: it.key === 'stock_min' ? stockKindOf(t) : null,
    keyword: it.key === 'dt_search' ? keywordOf(t) : null,
    prodNo: it.key === 'trace_order' ? prodNoFromText(raw) : null,
    /* ถามว่า "สแครป" แต่ได้ของเสียจากรายงานผลิต — จอต้องบอกว่าไม่ใช่ตัวเลขตามใบ scrap report (user เลือก 20/11) */
    viaScrap: it.key === 'defect_top' && /สแครป|scrap/.test(t) };
}

/* ── 📦 ขั้นต่ำ: ชนิดทะเบียน (10/12) ─────────────────────────────────────────
   3 ทะเบียนคนละเรื่อง — หน้าไลน์ `line_part_levels` · อะไหล่ช่าง `mtn_spare_parts` · คัมบัง `kanban_standards`
   🔴 ไม่ระบุ/กำกวม ("stock งาน" · "สโตร์") = `null` ⇒ ถามกลับ ห้ามเดา (user เคาะ 10/12) */
export const STOCK_KINDS = {
  line:   { label: 'หน้าไลน์ (จุดเรียกเติม)', say: 'หน้าไลน์' },
  spare:  { label: 'อะไหล่ช่าง', say: 'อะไหล่' },
  kanban: { label: 'คัมบัง (พาร์ทที่ต้องปล่อยเข้าไลน์)', say: 'คัมบัง' },
};
export function stockKindOf(text) {
  const t = String(text || '').toLowerCase();
  const hit = [];
  if (/อะไหล่|spare/.test(t)) hit.push('spare');
  if (/คัมบัง|kanban/.test(t)) hit.push('kanban');
  if (/หน้าไลน์|ข้างไลน์|line\s*side|จุดเรียกเติม/.test(t)) hit.push('line');
  return hit.length === 1 ? hit[0] : null;
}
/* "ใกล้ขั้นต่ำ" (user กำหนด 10/12) = ยังเหนือ min แต่ไม่เกิน min × 1.2 · min ≤ 0/ไม่รู้ยอด = ไม่ตัดสิน */
export const NEAR_MIN_RATIO = 1.2;
export const isNearMin = (qty, min) => {
  const q = Number(qty), m = Number(min);
  return qty != null && min != null && Number.isFinite(q) && Number.isFinite(m) && m > 0 && q > m && q <= m * NEAR_MIN_RATIO;
};
export const wantsNearMin = (text) => /ใกล้/.test(String(text || ''));
export const STOCK_KIND_HINTS = Object.values(STOCK_KINDS).map(k => `ต่ำกว่าขั้นต่ำ ${k.say}`);

/* ── 🔎 คำค้นปัญหา (10/12) — เอาจากข้อความดิบ (ห้ามผ่าน THAI_FILLER: "ติด"/"เครื่อง" เป็นคำค้นได้) ── */
function keywordOf(t) {
  let s = stripPeriodWords(t).replace(/^\s*(ประวัติปัญหา|ค้นปัญหา|ปัญหา|อาการ)\s*(เรื่อง|ของ)?/, ' ')
    .replace(/[?？!\u0022\u0027]/g, ' ');
  /* 📊 ขอกราฟ (21/12) — คำสั่งทำกราฟไม่ใช่คำค้น ("ช่วยทำเป็น กราฟ รายเดือน ให้ได้มั้ย") · ไม่ขอกราฟ = ตัดแบบเดิมเป๊ะ */
  if (chartFromText(s)) s = s.replace(CHART_WORDS, ' ').replace(CHART_TAIL, ' ');
  return s.replace(/\s*(มี)?(อะไร)?(บ้าง|ไหม|มั้ย|ครับ|ค่ะ|คะ)\s*$/, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 40);
}

/* ── 📊 กราฟแท่งรายเดือน (21/12 · คำสั่ง user "แท่งละเดือนทั้งปี นับทั้งครั้งและนาที ทำ downtime ก่อน") ──
   ต้นแบบเฉพาะ "ค้นปัญหา" · ตัวเลขทุกแท่งมาจากแถวที่ค้นเจอ (AI ไม่สร้างตัวเลข) · ถัง/ป้ายแกนจาก `timeRange.js` */
/* คำอังกฤษต้องเป็น "ทั้งคำ" — ชื่อไลน์ MONTHLY-A ห้ามถูกอ่านเป็นคำสั่งกราฟ (22/12) */
const CHART_WORDS = /(ช่วย)?\s*(ทำ|สร้าง|วาด|ขอ|ดู|แสดง|โชว์)?\s*(ออกมา)?\s*(เป็น)?\s*(กราฟ(แท่ง)?|(?<![a-z0-9-])chart(?![a-z0-9-])|แผนภูมิ)|ราย\s*เดือน|ทั้ง\s*ปี|ปีนี้|(?<![a-z0-9-])monthly(?![a-z0-9-])/gi;
const CHART_TAIL = /\s*(ให้|ไห้)?\s*(หน่อย|ด้วย)?\s*(ได้)?\s*(ไหม|มั้ย|มั๊ย|มั๊ยครับ|ครับ|ค่ะ|คะ)?\s*$/;
/** เจตนาที่รับคำขอกราฟรายเดือน (22/12) — ค้นปัญหา = วาดในแชท (ไม่มีหน้าไหนมีกราฟนี้) ·
 *  OEE = **ลิงก์ไปแท็บแนวโน้มที่มีกราฟอยู่แล้ว** (คำสั่ง user "มีกราฟอยู่แล้ว แค่ขึ้นลิงก์ให้กดไปหน้านั้น") */
export const CHART_INTENTS = ['dt_search', 'oee', 'production', 'defect_top', 'downtime_top'];
/** แท่งรายเดือนของ "ชิ้น" (22/12 · ยอดผลิต/ของเสีย — ไม่มีหน้าไหนมีกราฟนี้ ⇒ วาดในแชท)
 *  `valueOf(monthKey)` คืนจำนวนชิ้น หรือ `null` = เดือนนั้นไม่มีข้อมูล (ไม่มีแท่ง · ห้ามเป็น 0) */
export function qtyMonthly(from, to, valueOf) {
  return bucketAxis(from, to, 'month').map(key => {
    const v = valueOf(key);
    return { key, label: bucketLabel(key, 'month'), qty: v == null ? null : Number(v) || 0 };
  });
}
/** แยกรายการตามกลุ่มเดือน — `dateOf(item)` = วันทำงาน 'YYYY-MM-DD' · คืน Map 'YYYY-MM' → [items] */
export function groupByMonth(items = [], dateOf) {
  const out = new Map();
  for (const it of items) { const k = bucketKey(dateOf(it), 'month'); if (!k) continue; (out.get(k) || out.set(k, []).get(k)).push(it); }
  return out;
}
/** ลิงก์ `/oee-analytics` แท็บแนวโน้ม แท่งละเดือน + ช่วง + ไลน์ ตามคำถาม
 *  ไลน์ที่มีไลน์ลูก = `?dept=` (หน้านั้นรวมลูกให้ — ตรงกับคำตอบแชทที่ "รวมไลน์ลูก") · ไลน์เดี่ยว = `?line=` */
export function oeeTrendLink({ lineName = null, hasKids = false, period } = {}) {
  const q = new URLSearchParams({ tab: 'trend', scale: 'month' });
  if (period?.from) q.set('from', period.from);
  if (period?.to) q.set('to', period.to);
  if (lineName) q.set(hasKids ? 'dept' : 'line', lineName);
  return `/oee-analytics?${q.toString()}`;
}
/** ขอกราฟไหม — วันนี้มีแบบเดียว = `'month'` (แท่งละ 1 เดือน) · ไม่ขอ = `null` */
export const chartFromText = (t) => (/กราฟ|(?<![a-z0-9-])chart(?![a-z0-9-])|แผนภูมิ|ราย\s*เดือน|(?<![a-z0-9-])monthly(?![a-z0-9-])/i.test(String(t || '')) ? 'month' : null);
/** ช่วง "ปีนี้" ของกราฟรายเดือน — ไม่ก่อนวันที่ระบบเริ่มเก็บข้อมูล (`ALL_FROM`) */
export function chartYearPeriod(today, { explicit = false } = {}) {
  const y = today.slice(0, 4);
  const from = `${y}-01-01` < ALL_FROM ? ALL_FROM : `${y}-01-01`;
  return { from, to: today, label: `ปีนี้ (${bucketLabel(from.slice(0, 7), 'month')} – ${bucketLabel(today.slice(0, 7), 'month')})`, explicit };
}
/** แถว downtime → แท่งรายเดือน `{ key, label, count, min, open }` ครบทุกเดือนในช่วง (เดือนว่าง = 0)
 *  เดือนของแถว = `work_date` ของกะ (วันทำงาน ไม่ใช่วันตามนาฬิกา) · ยังไม่ปิด (`duration_min` ว่าง) = นับครั้ง ไม่นับนาที + บอก `open` */
export function dtMonthly(rows = [], from, to, dateOf = (d) => d?.s?.work_date) {
  const out = bucketAxis(from, to, 'month').map(key => ({ key, label: bucketLabel(key, 'month'), count: 0, min: 0, open: 0 }));
  const at = new Map(out.map(b => [b.key, b]));
  for (const d of rows) {
    const b = at.get(bucketKey(dateOf(d), 'month'));
    if (!b) continue;
    b.count += 1;
    if (d.duration_min == null) b.open += 1; else b.min += Number(d.duration_min) || 0;
  }
  return out;
}
/** คำค้น → ชุดคำ (ทุกคำต้องเจอ) · แต่ละคำยอมรากศัพท์อังกฤษ ("feeder" เจอ "Feed") */
export function searchTerms(keyword) {
  /* 21/12: แยกตรงรอยต่อไทย↔อังกฤษ — "รางconveyor" ต้องเจอทั้ง "ราง conveyor" (ของจริง 96 แถว) และแบบติดกัน (15 แถว) */
  return String(keyword || '').toLowerCase().split(/\s+/)
    .flatMap(w => w.split(/(?<=[\u0E00-\u0E7F])(?=[a-z0-9])|(?<=[a-z0-9])(?=[\u0E00-\u0E7F])/))
    .filter(Boolean).slice(0, 4).map(w => {
    const v = new Set([w]);
    const stem = w.replace(/(ers|er|ing|es|s)$/, '');
    if (/^[a-z0-9-]+$/.test(w) && stem.length >= 3) v.add(stem);
    return [...v];
  });
}
/** แถว downtime ตรงคำค้นไหม (ดูรายละเอียด + เลขเครื่อง) */
export const dtMatchesTerms = (d, terms) => {
  const hay = `${d?.description || ''} ${d?.machine_no || ''}`.toLowerCase();
  return terms.length > 0 && terms.every(vs => vs.some(v => hay.includes(v)));
};

/* ── 💬 เมนู / ต่อคำถามเดิม (10/12) ───────────────────────────────────────── */
export const isHelpQuestion = (text) => /^\s*(เมนู|menu|help|ช่วยเหลือ|วิธีใช้|ถามอะไรได้(บ้าง)?|ทำอะไรได้(บ้าง)?)\s*[?？]?\s*$/i.test(String(text || ''));
/**
 * "ของเมื่อวาน" / "แล้วกะดึกล่ะ" — ไม่มีเจตนา ไม่มีชื่อ มีแค่ช่วง/กะ ⇒ ถามคำถามก่อนหน้าซ้ำด้วยช่วงใหม่
 * คืนประโยคใหม่ หรือ `null` (ไม่ใช่คำถามต่อ / ไม่มีคำถามก่อนหน้า) — ไม่มีการเดาเจตนา
 */
export function followUpText(prev, text, today, { shiftNow = null } = {}) {
  if (!prev) return null;
  const t = String(text || '').toLowerCase().trim();
  const q = parseQuestion(t, today, { shiftNow });
  if (q.intent || q.subject.replace(/แล้ว|ล่ะ|ละ/g, '').trim()) return null;
  if (!periodFromText(t, today) && !shiftFromText(t, shiftNow, today)) return null;
  const base = stripPeriodWords(String(prev).toLowerCase()).replace(/\s+/g, ' ').trim();
  return base ? `${base} ${t.replace(/^(ของ|แล้ว)|ล่ะ$|ละ$/g, '').trim()}` : null;
}

/* 🔁 ถามแค่ช่วงเวลาเดี่ยวๆ ("ของเมื่อวาน") ไม่มีคำถามก่อนหน้าให้ต่อ ⇒ ถามกลับว่าเรื่องไหน (user เคาะ 11/12 · ห้ามเดาเรื่อง)
   คืนรายการปุ่มให้แตะ หรือ null = ไม่ใช่คำถามแบบนี้ */
export const PERIOD_ONLY_TOPICS = ['ยอดผลิต', 'oee', 'downtime สูงสุด', 'ของเสียสูงสุด', 'มาทำงานกี่คน'];
/* 14/12 (user ทัก "ไลน์ 060 เมื่อวันที่ 7/12/26" ตอบทั้งเดือน): ชื่อ + ช่วง แต่ไม่บอกเรื่อง = ถามกลับเหมือนกัน
   `allowSubject` = ผู้เรียกตรวจแล้วว่าคำที่เหลือเป็นชื่อไลน์จริง (ไฟล์นี้ไม่มีทะเบียน) */
export function periodOnlyHints(text, today, { shiftNow = null, allowSubject = false } = {}) {
  const t = String(text || '').toLowerCase().trim();
  const q = parseQuestion(t, today, { shiftNow });
  if (q.intent || (!allowSubject && q.subject.replace(/แล้ว|ล่ะ|ละ/g, '').trim())) return null;
  if (!periodFromText(t, today) && !shiftFromText(t, shiftNow, today)) return null;
  const when = t.replace(/^(ของ|แล้ว)|ล่ะ$|ละ$/g, '').trim();
  return when ? PERIOD_ONLY_TOPICS.map(k => `${k} ${when}`) : null;
}

/** ค่าตั้งต้นของช่วง (เมื่อคำถามไม่ได้บอก) — จอต้องเขียนว่า "ไม่ได้ระบุช่วง ใช้…" */
export function defaultPeriod(key, today) {
  if (key === 'year') return chartYearPeriod(today);
  const p = periodFromText(key === 'today' ? tr("วันนี้") : key === 'week' ? 'สัปดาห์นี้' : 'เดือนนี้', today);
  return { ...p, explicit: false };
}

/* ── 3) ค้นชื่อไลน์/พาร์ท ─────────────────────────────────────────────────── */
export const normKey = (s) => String(s ?? '').toLowerCase().replace(/[\s\-_/.()[\],]+/g, '');

/**
 * หาไลน์/พาร์ทจากข้อความ — **ตรงตัวเดียวเท่านั้นถึงตอบ** หลายตัว = คืนให้คนเลือก (ห้ามเดา)
 * พาร์ทยุบด้วยแกน `p_no` (`partCoreOf`) = สินค้าเดียวกันคนละลูกค้า นับเป็นตัวเลือกเดียว
 * @param {{ lines?:any[], products?:any[], kinds?:('line'|'part')[] }} reg
 * @returns {{ pick:object|null, choices:object[], more:number }}
 *   pick   = `{ kind:'line', name }` | `{ kind:'part', core, mats:[], label }`
 */
export function matchSubject(subject, { lines = [], products = [], kinds = ['line', 'part'] } = {}) {
  const tokens = String(subject || '').toLowerCase().split(/\s+/).map(normKey).filter(Boolean);
  if (!tokens.length) return { pick: null, choices: [], more: 0 };
  const whole = tokens.join('');
  /* ตัวเลขล้วนต้องตรง "ทั้งตัว" — ถาม "ชุดที่ 1" ห้ามได้ 10–15 มาด้วย · ถาม "060" ห้ามได้ "0601" */
  /* 0 นำหน้าไม่นับ — พิมพ์ "060" ต้องเจอ "Line 60" (user ทัก 20/11 · เดิมหาไลน์ไม่เจอแล้วไปตกที่พาร์ท 16E060 เงียบๆ) */
  const hitAll = (hay) => tokens.every(tk => (/^\d+$/.test(tk)
    ? new RegExp(`(^|\\D)0*${String(Number(tk))}(?!\\d)`).test(hay) : hay.includes(tk)));

  const lineHits = [], lineExact = [];
  if (kinds.includes('line')) for (const l of lines) {
    if (!l?.name) continue;
    const k = normKey(l.name);
    if (k === whole) lineExact.push(l);
    else if (hitAll(k)) lineHits.push(l);
  }
  const partByKey = new Map(), partExact = new Set();
  if (kinds.includes('part')) for (const p of products) {
    if (!p?.mat_no || p.is_operation) continue;          // ชั้น OP ไม่ใช่พาร์ทจริง
    const keys = [normKey(p.name), normKey(p.p_no), normKey(p.mat_no)];
    const exact = keys.includes(whole);
    if (!exact && !keys.some(hitAll)) continue;
    const core = partCoreOf(p.p_no) || `mat:${p.mat_no}`;
    const g = partByKey.get(core) || { kind: 'part', core, mats: [], label: p.name || p.mat_no, p_no: p.p_no || null };
    g.mats.push(p.mat_no);
    partByKey.set(core, g);
    if (exact) partExact.add(core);
  }
  const lineChoice = (l) => ({ kind: 'line', name: l.name, label: l.name });

  /* ตรงเป๊ะชนะ "มีคำนี้อยู่ข้างใน" · ตรงเป๊ะหลายตัว (ไลน์ชื่อเดียวกับพาร์ท) = ยังต้องให้เลือก */
  const exact = [...lineExact.map(lineChoice), ...[...partExact].map(c => partByKey.get(c))];
  const pool = exact.length ? exact : [...lineHits.map(lineChoice), ...partByKey.values()];
  if (pool.length === 1) return { pick: pool[0], choices: [], more: 0 };
  const MAX = 8;
  return { pick: null, choices: pool.slice(0, MAX), more: Math.max(0, pool.length - MAX) };
}

/* ── 4) สูตรรวมผล (เรียกสูตรกลางเท่านั้น) ─────────────────────────────────── */

/**
 * OEE ของกะที่ปิดแล้ว — ค่า stamp ถ่วงน้ำหนักแบบเดียวกับ /oee-analytics และ /vsm
 * (oee/A ด้วย wLoad · P ด้วย wRun · Q ด้วย wProd)
 * 🔴 น้ำหนัก wLoad ต้องหัก "หยุดตามแผน" ที่ตัดช่วงพัก + หารเลนแล้ว ⇒ ผ่าน `dtMinBySession` เท่านั้น
 *    (รวม duration_min เอง = หักนาทีที่ทับพักซ้ำ · กฎเหล็ก §OEE 2026-09-15)
 * @param sessions  กะ (ต้องมี id, work_date, shift, start_time, shift_min, line_name + oee*)
 * @param downtimes ใบ downtime ของกะชุดนี้ (started_at/ended_at/duration_min/machine_no + category/planned_cap_min)
 */
export function oeeSummary(sessions = [], downtimes = [], breakPolicies = [], { lines = null, affectsBy = null } = {}) {
  const eff = dtMinBySession(sessions, downtimes, breakPolicies, { lines, affectsBy });
  const items = sessions.filter(s => s && s.oee != null).map(s => ({ ...s, plannedMin: eff[s.id]?.planned || 0 }));
  return {
    n: items.length,
    oee: wavg(items, i => +i.oee, wLoad),
    a: wavg(items, i => (i.oee_a != null ? +i.oee_a : null), wLoad),
    p: wavg(items, i => (i.oee_p != null ? +i.oee_p : null), wRun),
    q: wavg(items, i => (i.oee_q != null ? +i.oee_q : null), wProd),
    noStamp: sessions.filter(s => s && s.oee == null).length,
  };
}

/**
 * พาเรโต downtime นอกแผน — นาทีเต็ม `duration_min` (คำถาม "เครื่องหยุดกี่นาที" · ไม่ใช่ฐานเวลา OEE)
 * · แยกในแผน/นอกแผนผ่าน `dtPlannedSplit()` — หยุดตามแผนที่เกินเพดานของประเภท = นอกแผน (ทะเบียน · 16/11)
 * · ถังขยะ "อื่นๆ" ถูกแตกตามเครื่องโดย `dtBucketName()` ⇒ ไม่ขึ้นอันดับ 1 เป็นก้อนเดียว
 */
export function downtimeTop(rows = [], n = 5) {
  const parts = rows.map(d => ({ d, sp: dtPlannedSplit(d, Number(d?.duration_min) || 0) }));
  const unplanned = parts.filter(x => x.sp.unplanned > 0);
  const idx = buildDtIndex(unplanned.map(x => x.d));
  const by = new Map();
  let total = 0, overMin = 0;
  for (const { d, sp } of unplanned) {
    total += sp.unplanned; overMin += sp.overMin;
    const k = dtBucketName(d, idx);
    const e = by.get(k) || { name: k, min: 0, count: 0 };
    e.min += sp.unplanned; e.count += 1; by.set(k, e);
  }
  const list = [...by.values()].sort((a, b) => b.min - a.min);
  const trash = dtTrashStats(unplanned.map(x => x.d), { index: idx });
  return { total, top: list.slice(0, n), groups: list.length, trash, overMin,
    plannedExcluded: parts.filter(x => x.sp.planned > 0 && x.sp.unplanned === 0).length };
}

/**
 * ยอดผลิต (ชิ้น) จากใบผลิต — ต่อใบ `orderProducedQty()` · ยุบชั้น OP ด้วย `collapseOps()`
 * 🔴 ไม่ยุบคู่ RH/LH (ยอดผลิตนับชิ้น) · ใบไม่มี MAT = รวมยอดแยก (`noMat`) ห้ามทิ้ง
 */
export function productionTotals(orders = [], opMap = null) {
  const perMat = {}; let noMat = 0;
  for (const o of orders) {
    const q = orderProducedQty(o);
    if (o.mat_no == null || o.mat_no === '') { noMat += q; continue; }
    (perMat[o.mat_no] ||= { mat_no: o.mat_no, target: 0, produced: 0 }).produced += q;
  }
  const rows = collapseOps(Object.values(perMat), opMap || {});
  const total = rows.reduce((a, r) => a + (Number(r.produced) || 0), 0) + noMat;
  return { total, noMat, rows: rows.filter(r => r.produced > 0).sort((a, b) => b.produced - a.produced) };
}

/* ── รอบ 2 (19/11) ─────────────────────────────────────────────────────── */

/** จัดอันดับไลน์จาก OEE ต่ำ→สูง — ไลน์ละ `oeeSummary` ชุดเดียวกับคำถาม OEE ไลน์ (ไม่มีสูตรที่ 2) */
export function rankLinesByOee(sessions = [], downtimes = [], breakPolicies = [], opts = {}) {
  const byLine = new Map();
  sessions.forEach(s => { if (s?.line_name) (byLine.get(s.line_name) || byLine.set(s.line_name, []).get(s.line_name)).push(s); });
  const ids = new Map(); sessions.forEach(s => ids.set(s.id, s.line_name));
  const dtBy = new Map();
  downtimes.forEach(d => { const ln = ids.get(d.session_id); if (ln) (dtBy.get(ln) || dtBy.set(ln, []).get(ln)).push(d); });
  const rows = [...byLine.entries()].map(([line, ss]) => ({ line, ...oeeSummary(ss, dtBy.get(line) || [], breakPolicies, opts) }));
  const ranked = rows.filter(r => r.oee != null).sort((a, b) => a.oee - b.oee);
  return { ranked, noValue: rows.filter(r => r.oee == null).map(r => r.line) };
}

/**
 * เครื่องหยุดตอนนี้ — แถวเปิดค้าง (ไม่มี ended_at/duration) แยกตามสถานะกะ (`dtOpenKind` ของกลาง)
 * · กะยังเปิด = ยังหยุดจริง · กะปิดแล้ว = **ลืมปิดรายการ** (ห้ามนับเป็นเครื่องหยุด แต่ห้ามซ่อน)
 * @param rows  ต้อง embed `production_sessions(line_name, status)` + `dr_downtime_types(name_th, category)`
 * @param kindOf  `(d) => 'open'|'forgotten'|'unknown'|'done'` (ส่ง `dtOpenKind` เข้ามา — ไฟล์นี้ไม่ import ตัวที่ผูก DB)
 */
export function openDowntimeList(rows = [], nowMs, kindOf) {
  const open = [], forgotten = [];
  for (const d of rows) {
    const k = kindOf(d);
    if (k === 'done') continue;
    const e = { machine: d.machine_no || 'ไม่ระบุเครื่อง', line: d.production_sessions?.line_name || 'ไม่ระบุไลน์',
      type: dtTypeName(d) || tr("ไม่ระบุประเภท"), planned: dtCategoryOf(d) === 'planned',
      /* ไม่มีเวลาเริ่ม = ไม่รู้ว่าหยุดมานานเท่าไหร่ ⇒ null (จอเขียน "ไม่ทราบเวลาเริ่ม") ห้ามโชว์ 0 นาที */
      min: d.started_at ? dtRawMin(d, nowMs) : null };
    (k === 'forgotten' ? forgotten : open).push(e);
  }
  open.sort((a, b) => (b.min ?? -1) - (a.min ?? -1));
  return { open, forgotten };
}

/** ใบ MO ค้าง — นับตามสถานะ (ลำดับ = ลำดับขั้นใน `OPEN_MO_STATUSES`) + ใบเก่าสุดของแต่ละสถานะ (วัน) */
export function moOpenSummary(rows = [], nowMs) {
  const by = new Map(OPEN_MO_STATUSES.map(st => [st, { status: st, label: MO_STATUS_LABEL[st] || st, n: 0, oldestDays: null }]));
  let unknown = 0;
  for (const o of rows) {
    const e = by.get(o.status);
    if (!e) { unknown++; continue; }
    e.n++;
    const t = o.created_at ? Date.parse(o.created_at) : NaN;
    if (Number.isFinite(t)) { const d = Math.floor((nowMs - t) / 86400000); if (e.oldestDays == null || d > e.oldestDays) e.oldestDays = d; }
  }
  const list = [...by.values()].filter(e => e.n);
  return { total: list.reduce((a, e) => a + e.n, 0), list, unknown };
}

/** 4M ค้างอนุมัติ — แยกรอหัวหน้า/รอ QA · แยกใบระบบ (`[Auto]`/ไม่มีผู้สร้าง) ออกจากใบคน (กฎ four-m-workflow) */
export function fourMPendingSummary(rows = [], today) {
  const isAuto = (r) => r.created_by == null || /^\s*\[auto\]/i.test(String(r.description || ''));
  const out = { pending: 0, pending_qa: 0, auto: 0, oldest: null, byLine: new Map() };
  for (const r of rows) {
    if (r.status !== 'pending' && r.status !== 'pending_qa') continue;
    out[r.status]++;
    if (isAuto(r)) out.auto++;
    if (r.work_date && (!out.oldest || r.work_date < out.oldest)) out.oldest = r.work_date;
    const ln = r.line_name || 'ไม่ระบุไลน์';
    out.byLine.set(ln, (out.byLine.get(ln) || 0) + 1);
  }
  out.total = out.pending + out.pending_qa;
  out.oldestDays = out.oldest ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${out.oldest}T00:00:00Z`)) / 86400000) : null;
  out.topLines = [...out.byLine.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return out;
}

/**
 * ของเสียสูงสุด — จำนวน `defectQtyAll` (ตัวเลขชุดของพาเรโต · กฎ %Q vs พาเรโต ห้ามสลับ)
 * 🔴 หมวด "อื่นๆ/ไม่ระบุ" **ไม่ติดอันดับ** — แยกเป็นบรรทัด "ชี้เป้าไม่ได้" (กฎ อื่นๆ ห้ามขึ้นอันดับ 1)
 * · ของสงสัยรอ QA ตัดสิน = นับในพาเรโต (ชิ้นที่เกิดเรื่องจริง) แต่ต้องบอกจำนวนที่ยังรอ (`sumSuspectPending`)
 */
export function defectTop(rows = [], n = 5) {
  const by = new Map();
  let total = 0, vagueQty = 0;
  for (const d of rows) {
    const q = defectQtyAll(d);
    if (!q) continue;
    total += q;
    const name = String(d?.dr_defect_types?.name_th || '').trim();
    if (!name || isVague(name)) { vagueQty += q; continue; }
    by.set(name, (by.get(name) || 0) + q);
  }
  const list = [...by.entries()].map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty);
  return { total, top: list.slice(0, n), groups: list.length, vagueQty, pending: sumSuspectPending(rows) };
}

/**
 * มาทำงานกี่คน — นับจากพนักงาน active ของไลน์ × บันทึกเช็คชื่อของวันนั้น (สูตรเดียวกับ /dept-dashboard)
 * 🔴 แยก 3 กอง: มา · **แจ้งว่าไม่มา** (is_present=false) · **ยังไม่ได้เช็ค** — ห้ามรวม 2 กองหลังเป็น "ขาด"
 *    (คนกะดึกที่ยังไม่เข้ากะ = ยังไม่เช็ค ไม่ใช่ขาดงาน)
 */
export function attendanceSummary(emps = [], logs = [], lineNameOf = () => null, { shift = null, shiftOf = null } = {}) {
  const st = new Map();
  logs.forEach(l => { if (l?.employee_id != null) st.set(l.employee_id, l.is_present ? 'in' : (st.get(l.employee_id) === 'in' ? 'in' : 'out')); });
  const byLine = new Map();
  const tot = { head: 0, in: 0, out: 0, none: 0 };
  let otherShift = 0, unknownShift = 0, unknownIn = 0;
  for (const e of emps) {
    const ln = lineNameOf(e.line_id);
    if (!ln) continue;
    const k = st.get(e.id) || 'none';
    if (shift && shiftOf) {
      const sh = shiftOf(e);
      /* 🔴 ไม่รู้กะ (ไลน์ยังไม่ตั้งตารางกะ · ทีมที่ไม่รู้กติกา) = แยกนับ ห้ามโยนเข้ากะไหนเอง (ห้ามเดา) */
      if (sh == null) { unknownShift++; if (k === 'in') unknownIn++; continue; }
      if (sh !== shift) { otherShift++; continue; }
    }
    const r = byLine.get(ln) || { line: ln, head: 0, in: 0, out: 0, none: 0 };
    r.head++; r[k]++; tot.head++; tot[k]++;
    byLine.set(ln, r);
  }
  return { ...tot, otherShift, unknownShift, unknownIn,
    lines: [...byLine.values()].sort((a, b) => (b.out + b.none) - (a.out + a.none)) };
}

/**
 * "คนนี้เข้ากะไหนในวันนั้น" สำหรับนับคนรายกะ — ลำดับเดียวกับจอเช็คชื่อ (`Checkin.jsx`):
 *   override รายคน → merge event (ไลน์ชนะส่วนงาน) → ตารางกะไลน์/หน่วยงาน (Team C = กะเช้าตลอด)
 * ตัวตัดสินจริงคือ `resolveAssignedShift()` (`shiftAssign.js` · ของกลางตามกฎ CLAUDE.md §Shift Logic)
 * 🔴 `lines` ต้องส่งเสมอ — ไลน์ลูกตกทอดกะจากไลน์แม่ (`buildScheduleMaps(rows, lines)`)
 * ⚠️ คนที่ถูกยืมไปช่วยไลน์อื่น (`line_helpers`) ยังนับที่ไลน์ต้นสังกัด — จอเช็คชื่อย้ายไปนับที่ไลน์ปลายทาง
 * @returns {(emp) => 'day'|'night'|null}
 */
export function makeShiftOf({ schedules = [], overrides = [], merges = [], lines = [] } = {}) {
  const maps = buildScheduleMaps(schedules, lines);
  const ovr = {}; overrides.forEach(o => { if (o?.employee_id != null) ovr[o.employee_id] = o.shift; });
  const secOf = {}; lines.forEach(l => { secOf[l.id] = l.section; });
  return (emp) => {
    /* คนที่ถูกยืมไปช่วย = อยู่กะที่ถูกยืมแน่นอน (การยืมผูกกะ) — เหมือน /checkin ห้ามให้ตารางกะไลน์เดิมตัดสิน */
    if (emp._helperShift) return emp._helperShift;
    const sec = secOf[emp.line_id];
    const m = merges.find(e => e.line_id === emp.line_id) || merges.find(e => e.section && e.section === sec);
    return resolveAssignedShift(emp, { overrideShift: ovr[emp.id], mergeShift: m?.target_shift, maps });
  };
}

/**
 * ย้ายคนที่ถูกยืมไปช่วย (`line_helpers`) ไปนับที่ **ไลน์ปลายทาง** — เหมือนจอเช็คชื่อ (20/11 · คำสั่ง user)
 * · ระบุกะ: ใช้แถวของกะนั้น (คิวรีกรอง shift มาแล้ว) ⇒ ย้ายไลน์ + ตรึงกะ = กะที่ยืม (`_helperShift`)
 * · ไม่ระบุกะ (ทั้งวัน): ย้ายเฉพาะคนที่ทั้งวันไปไลน์ปลายทาง **ไลน์เดียว** · ไปคนละไลน์ในแต่ละกะ = นับที่ต้นสังกัด
 *   แล้วคืนจำนวนใน `split` ให้จอเขียนบอก (ห้ามเลือกไลน์ใดไลน์หนึ่งเอง = เดา)
 * 🔴 ไม่แตะแถวเดิม (คืน object ใหม่) · `_homeLineId` เก็บไลน์ต้นสังกัดไว้
 * ⚠️ ระบุกะ: คนที่ถูกยืม **เฉพาะอีกกะ** ยังอยู่กะเดิมตามตารางกะ — เหมือน /checkin (โหลดการยืมเฉพาะกะที่ดู)
 *    ⇒ กะเช้า+กะดึกอาจรวมเกินยอดทั้งวัน · คืน `otherShift` (รายชื่อ id) ให้จอเขียนบอก ห้ามเงียบ
 * @param helpers แถวของ **ทั้งวัน** (ทุกกะ) — กรองกะในนี้เอง เพื่อรู้ว่าใครถูกยืมอีกกะ
 * @returns {{ emps:any[], moved:number, split:number, otherShift:Set }}
 */
export function applyHelpers(emps = [], helpers = [], { shift = null } = {}) {
  const by = new Map();
  const otherShift = new Set();
  for (const h of helpers) {
    if (h?.employee_id == null || h.to_line_id == null) continue;
    if (shift && h.shift && h.shift !== shift) { otherShift.add(h.employee_id); continue; }
    const e = by.get(h.employee_id) || { lines: new Set(), shift: h.shift || shift };
    e.lines.add(h.to_line_id); by.set(h.employee_id, e);
  }
  let moved = 0, split = 0;
  const out = emps.map(emp => {
    const h = by.get(emp.id);
    if (!h) return emp;
    if (h.lines.size !== 1) { split++; return emp; }
    const to = [...h.lines][0];
    moved++;
    return { ...emp, line_id: to, _homeLineId: emp.line_id, ...(shift ? { _helperShift: shift } : {}) };
  });
  for (const id of by.keys()) otherShift.delete(id);   // ถูกยืมกะนี้ด้วย = ย้ายไปแล้ว ไม่ใช่ "อีกกะ"
  return { emps: out, moved, split, otherShift };
}

/**
 * 🧾 สรุปใบรายงานของเสีย (`scrap_reports` + `scrap_report_items` · DR) — ตัวเลข **ตามใบ** ไม่ใช่รายงานผลิต
 * · ยอด = `qty` (ช่อง Q'TY ของฟอร์ม) · `confirm_qty` ต่างจากยอดเมื่อไหร่ = คืนให้จอเขียนบอก
 * · พาร์ทจับกลุ่มด้วย mat_no → part_no → part_name (ใบมีพาร์ทย่อยที่คีย์เองซึ่งอาจไม่มี mat_no)
 */
export const SCRAP_STATUS_LABEL = { draft: 'ร่าง', submitted: 'ส่งอนุมัติ', approved: 'อนุมัติแล้ว' };
export function scrapReportSummary(reports = [], items = [], n = 5) {
  const byStatus = {};
  let unknownStatus = 0;
  for (const r of reports) {
    if (SCRAP_STATUS_LABEL[r.status]) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    else unknownStatus++;
  }
  const byPart = new Map();
  let total = 0, confirm = 0, confirmKnown = 0;
  for (const it of items) {
    const q = Number(it.qty) || 0;
    total += q;
    if (it.confirm_qty != null && it.confirm_qty !== '') { confirm += Number(it.confirm_qty) || 0; confirmKnown++; }
    const key = it.mat_no || it.part_no || it.part_name || 'ไม่ระบุพาร์ท';
    const e = byPart.get(key) || { key, name: it.part_name || '', qty: 0 };
    e.qty += q; byPart.set(key, e);
  }
  const parts = [...byPart.values()].filter(e => e.qty > 0).sort((a, b) => b.qty - a.qty);
  return { reports: reports.length, byStatus, unknownStatus, total, confirm, confirmKnown,
    confirmDiffers: confirmKnown > 0 && confirm !== total, top: parts.slice(0, n), parts: parts.length };
}

export const fmtInt = (n) => (n == null ? '—' : Math.round(n).toLocaleString('en-US'));
export const fmtPct = (n) => (n == null ? '—' : `${(+n).toFixed(1)}%`);

/** ข้อความแนะนำรูปแบบที่ถามได้ — ใช้ทั้งปุ่มลัดและตอนไม่เข้าใจคำถาม */
/** ปุ่มลัดใต้กล่องแชท — 3 ปุ่มพอ (user ทัก 20/11 "รกเกินไป") · รายการเต็มอยู่ใน ASK_HINTS ตอนตอบว่าไม่เข้าใจ */
export const HINT_CHIPS = ['oee HDF1 วันนี้', 'downtime สูงสุด สัปดาห์นี้', 'ยอดผลิต HDF1 วันนี้'];

/* ── ⚡ ค่าไฟ (09/12) ─────────────────────────────────────────────────────────
   เดือนที่ช่วงคำถามแตะ (energy_monthly เก็บรายเดือน 'YYYY-MM') */
export function monthKeysBetween(from, to) {
  const out = [];
  let [y, m] = String(from || '').slice(0, 7).split('-').map(Number);
  const [y2, m2] = String(to || '').slice(0, 7).split('-').map(Number);
  if (!y || !m || !y2 || !m2) return out;
  while ((y < y2 || (y === y2 && m <= m2)) && out.length < 24) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

/**
 * รวมแถว energy_monthly ของคำตอบ — kWh รวม + ค่าไฟ (บาท) **เฉพาะเมื่อเชื่อได้**
 * 🔴 ค่าไฟที่คิดเป็นบาท/หน่วยนอกช่วง RATE_SANE (ตัวเดียวกับจอ /energy) = ไม่แสดงเป็นยอดจริง
 *    (เจอจริง 09/12: ช่องค่าไฟรวมทั้งโรงงานกรอก 3.68 — น่าจะเป็นบาท/หน่วย) · ไม่คูณ/เดาแทน
 * @returns {{ qty:number|null, cost:number|null, rate:number|null, costState:'ok'|'none'|'partial'|'suspect', months:string[] }}
 */
export function electricitySummary(rows = []) {
  let qty = 0, nq = 0, cost = 0, nc = 0;
  const months = new Set();
  for (const r of rows) {
    if (r?.qty != null && Number.isFinite(Number(r.qty))) { qty += Number(r.qty); nq++; months.add(r.month_key); }
    if (r?.cost != null && Number.isFinite(Number(r.cost))) { cost += Number(r.cost); nc++; }
  }
  const q = nq ? qty : null;
  const c = nc ? cost : null;
  const rate = bahtPerUnit(c, q);
  const costState = c == null ? 'none'
    : nc < nq ? 'partial'
    : (rate == null || rate < RATE_SANE_MIN || rate > RATE_SANE_MAX) ? 'suspect' : 'ok';
  return { qty: q, cost: c, rate, costState, months: [...months].sort() };
}

export const ASK_HINTS = [
  'oee HDF1 วันนี้', 'oee ต่ำสุด วันนี้', 'downtime สูงสุด สัปดาห์นี้', 'เครื่องหยุดตอนนี้',
  'MO ค้าง', 'ของเสียสูงสุด สัปดาห์นี้', 'ใบสแครป เดือนนี้', '4M ค้าง', 'มาทำงานกี่คน HDF1', 'มาทำงานกี่คน PD2', 'ขาดงานบ่อย เดือนนี้', 'ยอดผลิต HDF1 เดือนนี้', 'ค่าไฟ เดือนที่แล้ว',
  'สถานการณ์วันนี้', 'ต่ำกว่าขั้นต่ำ หน้าไลน์', 'ปัญหา nut feed',
];


/* ══ รอบ 4 (11/12 · คำถามจริง) — คนมา/ขาด: ส่วนงาน · ชื่อคน · ขาดงานบ่อย ══════════════════ */

/** คำที่ถามตรงกับ "ส่วนงาน" (เช่น PD2) — ตรงเป๊ะ (ไม่สนตัวพิมพ์/ช่องว่าง) เท่านั้น ห้ามเดาจากคำบางส่วน
 *  คืน `{ section, names }` (ชื่อไลน์ทั้งหมดในส่วนงาน) หรือ `null` */
export function sectionOfSubject(all = [], subject = '') {
  const k = normKey(subject);
  if (!k) return null;
  const hit = all.filter(l => l?.section && normKey(l.section) === k);
  if (!hit.length) return null;
  return { section: hit[0].section, names: hit.map(l => l.name).filter(Boolean) };
}

/** ค้นพนักงานจากชื่อ/รหัส — ทุกคำต้องอยู่ในชื่อ หรือรหัสตรงเป๊ะ (ไม่เดาชื่อใกล้เคียง) */
export function matchEmployees(emps = [], subject = '') {
  const tokens = String(subject || '').toLowerCase().split(/\s+/).map(normKey).filter(Boolean);
  if (!tokens.length) return [];
  const whole = tokens.join('');
  return emps.filter(e => normKey(e?.employee_id_code) === whole
    || tokens.every(t => normKey(e?.name).includes(t)));
}

/** ประเภทการไม่มาของแถวเช็คชื่อ (`is_present=false`) — ไม่มีประเภทลา = "ขาด/ไม่ระบุ" */
export const absentKindOf = (log) => String(log?.leave_type || '').trim() || 'ขาด/ไม่ระบุ';
/** ไม่มาแค่บางช่วง (ครึ่งวัน/รายชั่วโมง) — นับเป็น 1 วันที่ไม่มา แต่ต้องบอก */
export const isPartialAbsent = (log) => ['half', 'hours'].includes(String(log?.leave_duration || ''));

/**
 * 🗓️ ขาดงานบ่อย — user เคาะ 11/12: **นับทุกแบบที่ไม่มาทำงาน** (ลาทุกประเภท + ขาด) ·
 *   เกณฑ์ = **เกินค่าเฉลี่ยของคนที่ไม่มาในช่วงนั้น** · แสดง 10 อันดับ
 * @param rows แถวเช็คชื่อที่ `is_present=false` (employee_id, work_date, leave_type, leave_duration)
 * 🔴 "ยังไม่ได้เช็คชื่อ" ไม่อยู่ในนี้ — แยกไม่ออกว่าหยุดตามกะ/วันหยุด หรือขาด (ห้ามเดา)
 */
export function absentRanking(rows = [], { top = 10 } = {}) {
  const by = new Map();
  for (const r of rows) {
    if (r?.employee_id == null || !r.work_date) continue;
    const e = by.get(r.employee_id) || { employee_id: r.employee_id, dates: new Set(), partial: 0, kinds: new Map() };
    if (e.dates.has(r.work_date)) continue;
    e.dates.add(r.work_date);
    if (isPartialAbsent(r)) e.partial++;
    const k = absentKindOf(r);
    e.kinds.set(k, (e.kinds.get(k) || 0) + 1);
    by.set(r.employee_id, e);
  }
  const people = [...by.values()].map(e => ({ employee_id: e.employee_id, days: e.dates.size, partial: e.partial,
    kinds: [...e.kinds.entries()].sort((a, b) => b[1] - a[1]) }));
  const total = people.reduce((n, p) => n + p.days, 0);
  const mean = people.length ? total / people.length : null;
  const above = people.filter(p => p.days > mean).sort((a, b) => b.days - a.days);
  return { people: people.length, total, mean, above: above.length, top: above.slice(0, top) };
}


/* ══ 🔎 สอบกลับพาร์ท + วัน (14/12 · คำสั่ง user) ═════════════════════════════════════════════
   "ลูกค้าบอกว่างาน 060 วันที่ 7/12/26 มีปัญหา" → วันนั้นผลิตไปเท่าไหร่ · สถานการณ์ · ของผิดปกติ ·
   ใครผลิต — ครอบ 4M (Man/Machine/Material/Method) · แยกกะ
   ไฟล์นี้เก็บแค่ตัวรวมผล (pure) · ยิงฐานอยู่ `toolTrace()` ใน lib/askBotQuery.js
   🔴 ไม่มีสูตรชุดที่ 2: ยอด = `productionTotals` · ของเสีย = `defectTop` · เครื่องหยุดนอกแผน = `dtPlannedSplit` */

/** หมวด 4M ตามค่าใน `four_m_logs.category` (ทะเบียนจริงมีแค่ 4 ค่านี้ · วัด 14/12) */
export const FOUR_M_CATS = [
  { key: 'Man', label: '👷 Man (คน)' },
  { key: 'Machine', label: '⚙️ Machine (เครื่องจักร)' },
  { key: 'Material', label: '📦 Material (วัสดุ)' },
  { key: 'Method', label: '📐 Method (วิธีการ)' },
];
export const FOUR_M_STATUS_SHORT = { pending_doc: 'รอแนบเอกสาร', pending: 'รอหัวหน้า', pending_qa: 'รอ QA', approved: 'อนุมัติแล้ว', rejected: 'ตีกลับ' };

/** ใบ 4M ของวันนั้น แยกหมวด — หมวดที่ไม่รู้จักไม่ทิ้ง (ไปกอง `other`) */
export function fourMByCategory(rows = []) {
  const out = Object.fromEntries(FOUR_M_CATS.map(c => [c.key, []]));
  out.other = [];
  for (const r of rows) {
    const k = FOUR_M_CATS.find(c => c.key.toLowerCase() === String(r?.category || '').trim().toLowerCase())?.key;
    (k ? out[k] : out.other).push({ ...r, statusLabel: FOUR_M_STATUS_SHORT[r?.status] || r?.status || 'ไม่รู้สถานะ' });
  }
  return out;
}

/** ใบ 4M หมวด Man ที่ข้อความพาดพิงชื่อคน (ชื่อ-นามสกุลเต็ม · ช่องว่างกี่ช่องก็ได้) — ชื่อสั้น < 4 ตัวไม่จับ (กันชนมั่ว) */
export function fourMManMentions(logs = [], names = []) {
  const norm = (x) => String(x || '').replace(/\s+/g, ' ').trim();
  const ns = [...new Set(names.map(norm).filter(n => n.length >= 4))];
  return fourMByCategory(logs).Man.filter(l => { const t = norm(l.description); return ns.some(n => t.includes(n)); });
}

/** เครื่องหยุด "นอกแผน" แยกรายเครื่อง (นาทีนอกแผนตาม `dtPlannedSplit` · ชื่ออาการจาก `dtTypeName`)
 *  ไม่ระบุเครื่อง = กอง "ไม่ระบุเครื่อง" ห้ามทิ้ง · `planned` = จำนวนใบที่เป็นหยุดตามแผนล้วน (บอกเป็นจำนวน) */
export function machineStops(rows = [], n = 5) {
  const by = new Map();
  let total = 0, planned = 0, plannedMin = 0;
  for (const d of rows) {
    const sp = dtPlannedSplit(d, Number(d?.duration_min) || 0);
    if (!(sp.unplanned > 0)) { planned += 1; plannedMin += sp.planned || 0; continue; }
    const k = String(d?.machine_no || '').trim() || 'ไม่ระบุเครื่อง';
    const e = by.get(k) || { machine: k, min: 0, count: 0, why: new Set() };
    e.min += sp.unplanned; e.count += 1; total += sp.unplanned;
    const why = dtTypeName(d) || String(d?.description || '').trim();
    if (why) e.why.add(why);
    by.set(k, e);
  }
  const list = [...by.values()].map(e => ({ ...e, why: [...e.why].slice(0, 2) })).sort((a, b) => b.min - a.min);
  return { total, count: list.reduce((a, e) => a + e.count, 0), top: list.slice(0, n), machines: list.length, planned, plannedMin };
}

/** ล็อตลูกที่ใบผลิตชุดนี้สั่ง (`child_lot_requests.source_prod_no`) — รวมราย MAT ลูก · ใบที่ยกเลิกไม่นับ (บอกจำนวน) */
export function childLotSummary(rows = []) {
  const by = new Map(); let cancelled = 0;
  for (const r of rows) {
    if (r?.status === 'cancelled') { cancelled += 1; continue; }
    const k = r?.child_mat_no || 'ไม่ระบุ MAT';
    const e = by.get(k) || { mat: k, lots: 0, qty: 0 };
    e.lots += 1; e.qty += Number(r?.lot_qty) || 0; by.set(k, e);
  }
  return { mats: [...by.values()].sort((a, b) => b.qty - a.qty), cancelled };
}

/* ── 📮 เคลมลูกค้าของพาร์ท (สอบกลับ · 14/12 · คำสั่ง user "ดึงประวัติเคลมลูกค้ามาโชว์ในสอบกลับด้วย") ──
   `qa_customer_claims.part_no` เป็นข้อความจาก PartSelect (เลขพาร์ท p_no หรือ MAT) ไม่ผูก FK
   ⇒ จับคู่ด้วย **แกนพาร์ท** `partCoreOf()` (ตัวเดียวกับที่ยุบสินค้าเดียวกันคนละลูกค้า) หรือ MAT ตรงตัว
   🔴 ห้ามจับด้วยชื่อพาร์ท (ชื่อซ้ำ/สะกดต่าง) · part_no ว่าง = ไม่จับ */
export function claimsForPart(rows, { cores = [], mats = [] } = {}) {
  const C = new Set(cores.filter(c => c && !String(c).startsWith('mat:')));
  const M = new Set(mats.filter(Boolean).map(m => String(m).trim().toUpperCase()));
  return (rows || []).filter(c => {
    const pn = String(c?.part_no || '').trim().toUpperCase();
    if (!pn) return false;
    return M.has(pn) || C.has(partCoreOf(pn));
  });
}

/* 🎯 เคลมนี้ตรงกับวัน/ใบที่กำลังสอบกลับไหม (15/12 · ใบเคลมมีช่อง `prod_date` + `prod_no` แล้ว)
   🔴 prod_no ไม่ unique (ใบคัมบังวนใช้) ⇒ **เลขใบตรงแต่ไม่ระบุวัน ≠ ตรงใบนี้** — ต้องบอกว่ายืนยันไม่ได้
   คืน `{ rank, tag }` · rank น้อย = ตรงกว่า (ใช้เรียง) · tag = ป้ายบนจอ (`null` = ไม่ได้อ้างอะไร) */
/** อ่านวัน/เลขใบผลิตจาก `lot_ref` (ข้อความอิสระ · 15/12 คำสั่ง user "ไห้ lot_ref ใช้จับคู่ในสอบกลับด้วย")
 *  · เลขใบ = มีคำนำ (order/ใบผลิต/prod) ผ่าน `prodNoFromText` **หรือ** มีคำ (token) ที่ตรงกับใบที่สอบกลับเป๊ะ
 *    🔴 เลขเปล่าๆ ที่ไม่ตรงใบที่สอบกลับ ห้ามเดาว่าเป็นเลขใบ (อาจเป็น invoice/ล็อตลูกค้า)
 *  · วัน = `dayFromText` เทียบกับวันเคลม (วันผลิตต้องไม่หลังวันเคลม · ไม่ระบุปี = ปีของวันเคลม)
 *    เจอหลายวัน/อ่านไม่ออก = ไม่ใช้ (ห้ามเลือกวันแรกเงียบๆ) */
/** 'YYYY-MM-DD' ย้อนหลัง n เดือน (วันเกินเดือนปลายทาง = วันสุดท้ายของเดือนนั้น) */
function monthsBeforeStr(ds, n) {
  const [y, m, d] = ds.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 - n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(Math.min(d, last))}`;
}
export function lotRefParse(lotRef, { claimDate, prodNos = [] } = {}) {
  const t = String(lotRef || '').trim();
  if (!t) return { date: null, prodNo: null, yearGuessed: false, yearShifted: false, afterClaim: false, needYear: false };
  const toks = new Set(t.toUpperCase().split(/[^A-Z0-9-]+/).filter(Boolean));
  const tokHit = prodNos.filter(Boolean).map(x => String(x).toUpperCase()).find(x => toks.has(x)) || null;
  const ref = /^\d{4}-\d{2}-\d{2}/.test(String(claimDate || '')) ? String(claimDate).slice(0, 10) : null;
  let dd = ref ? dayFromText(t, ref) : null;
  /* วันที่ตกหลังวันเคลม — เดาเป็นปีก่อน (17/12 คำสั่ง user · ทั้ง "ไม่เขียนปี" และ "เขียนปีมาแล้วตกหลัง" = ลบ 1 ปีจากปีที่เขียน)
     🔴 21/12 คำสั่ง user "เดาปีก่อนเฉพาะข้ามปีใหม่ 2 เดือน" ⇒ ผลที่เดาต้อง (1) อยู่ปีก่อนวันเคลม และ (2) ไม่เกิน 2 เดือนก่อนวันเคลม
     (เคลม 5/1/27 อ้าง 28/12 = 28/12/26 ✅ · เคลม 20/12/26 อ้าง 21/12/26 = ไม่ใช้ — น่าจะพิมพ์ผิด ⇒ `afterClaim` ให้จอบอกตรวจใบเคลม)
     · ไม่มีวันนั้นในปีก่อน (29/2) = ไม่ใช้ */
  let yearGuessed = false, yearShifted = false, afterClaim = false, needYear = false;
  if (dd?.error && ref) {
    const cy = +ref.slice(0, 4);
    const okGuess = ds => ds <= ref && +ds.slice(0, 4) === cy - 1 && ds >= monthsBeforeStr(ref, 2);
    const prev = dayFromText(t, `${cy - 1}-12-31`);
    const w = dayFromText(t, `${cy + 1}-12-31`);
    const far = dayFromText(t, '2999-12-31');                         // ปี 4 หลักไกลกว่า cy+1 — แค่รู้ว่า "หลังวันเคลม"
    if (prev && !prev.error && prev.guessed) {
      if (okGuess(prev.from)) { dd = prev; yearGuessed = true; } else needYear = true;   // ไม่เขียนปี = ไม่รู้ว่าหลังวันเคลมจริงไหม ⇒ ขอปี
    } else if (w && !w.error && !w.guessed) {
      const [y, m, d2] = w.from.split('-').map(Number);
      const ds = d2 <= new Date(Date.UTC(y - 1, m, 0)).getUTCDate() ? `${y - 1}-${pad2(m)}-${pad2(d2)}` : null;
      if (ds && okGuess(ds)) { dd = { from: ds }; yearShifted = true; } else afterClaim = w.from > ref;
    } else if (far && !far.error && !far.guessed && far.from > ref) afterClaim = true;
  }
  return { date: dd && !dd.error ? dd.from : null, prodNo: prodNoFromText(t) || tokHit, yearGuessed, yearShifted, afterClaim, needYear };
}

export function claimLotMatch(c, { d, prodNos = [] } = {}) {
  let pd = c?.prod_date ? String(c.prod_date).slice(0, 10) : null;
  let pn = String(c?.prod_no || '').trim().toUpperCase() || null;
  /* ช่องเฉพาะว่าง ⇒ เติมจาก lot_ref · ช่องเฉพาะมีค่า = ชนะเสมอ */
  const lr = (!pd || !pn) ? lotRefParse(c?.lot_ref, { claimDate: c?.claim_date, prodNos }) : { date: null, prodNo: null };
  const fromLot = (!pd && !!lr.date) || (!pn && !!lr.prodNo);
  pd = pd || lr.date; pn = pn || lr.prodNo;
  const yNote = c?.prod_date ? '' : lr.yearGuessed ? ' · ไม่ได้ระบุปี = เดาเป็นปีก่อนวันเคลม'
    : lr.yearShifted ? ' · ปีที่เขียนตกหลังวันเคลม = เดาเป็นปีก่อน' : '';
  const src = fromLot ? ` (แกะจาก lot_ref${yNote})` : '';
  const hitNo = !!pn && new Set(prodNos.filter(Boolean).map(x => String(x).toUpperCase())).has(pn);
  const lateNote = pd ? '' : lr.afterClaim ? ' · ⚠️ วันผลิตที่อ้างอยู่หลังวันเคลม — ตรวจใบเคลม'
    : lr.needYear ? ' · ⚠️ วันผลิตที่อ้างไม่ระบุปี (เดาปีไม่ได้) — ใส่ปีในใบเคลม' : '';
  if (pd && pd === d) {
    if (hitNo) return { rank: 0, tag: `🎯 ตรงวันผลิต + ใบผลิตนี้${src}` };
    if (pn) return { rank: 1, tag: `🎯 ตรงวันผลิต (อ้างใบ ${pn} — ไม่ใช่ใบที่สอบกลับ)${src}` };
    return { rank: 1, tag: `🎯 ตรงวันผลิต${src}` };
  }
  if (!pd && hitNo) return { rank: 2, tag: `⚠️ เลขใบตรงแต่ไม่ระบุวัน (ใบวนใช้หลายวัน — ยืนยันไม่ได้)${src}${lateNote}` };
  if (pd) return { rank: 3, tag: `อ้างวันผลิต ${pd}${pn ? ` ใบ ${pn}` : ''} (คนละวัน)${src}` };
  if (pn) return { rank: 3, tag: `อ้างใบ ${pn} (ไม่ระบุวัน · ไม่ใช่ใบที่สอบกลับ)${src}${lateNote}` };
  if (lateNote) return { rank: 3, tag: lateNote.slice(3) };
  return { rank: 4, tag: null };
}
