/* ══ 🏭 wfDashProd — การ์ดข้อมูลผลิตในแดชบอร์ด e-Workflow (OEE รายไลน์ · Downtime) · 2026-12-07 ══════════════
   user 07/12: "เพิ่มการ์ด OEE รายไลน์ กับ downtime" (ต่อจากชิ้น ③ — คลังการ์ดเดิมมีแต่ใบงาน e-Workflow)
   🔴 ไฟล์นี้ "จัดกลุ่ม" เท่านั้น — สูตรเป็นของกลางทั้งหมด ห้ามคิดใหม่:
      · OEE/A/P/Q = ค่าที่ stamp ตอนปิดกะ ถ่วงด้วย `axisOee()` (obeyaKpi.js → wavg/wLoad/wRun/wProd ของ oee.js)
      · นาที downtime = "เครื่องหยุดกี่นาที" ⇒ `dtRawMin()` เต็ม (ไม่ใช่ชุดหักเวลาพัก — คนละคำถาม · CLAUDE.md §OEE ฐานเวลา)
      · หมวดในแผน/นอกแผน = `dtCategoryOf()` (ค่าที่ตรึงชนะทะเบียนสด) · ชื่อแท่ง = `dtBucketName()` (ถังขยะแตกตามเครื่อง)
      · พาเรโต = `classifyAbc()` → `<ParetoChart>`
   🔴 ข้อมูลไม่พอ = `null` + เหตุผล ห้ามคืน 0 · กะที่ยังไม่ปิด/หมวดไม่ทราบ = นับแยกให้จอเขียน
   ⚠️ pure — ห้าม import supabase
   ═══════════════════════════════════════════════════════════════════════════════════════════════════════════ */
import { axisOee } from './obeyaKpi.js';
import { dtRawMin, dtCategoryOf } from './oee.js';
import { classifyAbc } from './pareto.js';
import { buildDtIndex, dtBucketName, dtTrashStats } from './downtimeCategory.js';
import { sortLineNames } from './lineHierarchy.js';

/** หมวด downtime ที่การ์ดเลือกได้ */
export const DT_CATS = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'unplanned', label: 'นอกแผน' },
  { key: 'planned', label: 'ในแผน' },
];

/** ไลน์ของการ์ด — `lines` ว่าง = ทุกไลน์ผลิต */
export const inCardLines = (card, lineName) => !card?.lines?.length || card.lines.includes(lineName);

/** 🏭 OEE รายไลน์ จากกะในช่วง (ค่าที่ stamp ตอนปิดกะเท่านั้น)
 *  @returns {{ rows:[{line,value,a,p,q,shifts}], total:{value,a,p,q,shifts}|null, notClosed:number }} */
export function oeeByLine(sessions = [], card = {}, registry = []) {
  const mine = sessions.filter(s => inCardLines(card, s.line_name));
  const notClosed = mine.filter(s => s.oee == null).length;   // กะที่ยังเปิด/ยังไม่ stamp — ไม่นับ แต่จอต้องบอก
  const by = new Map();
  for (const s of mine) {
    if (s.oee == null) continue;
    const k = s.line_name || '—';
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(s);
  }
  const rows = sortLineNames([...by.keys()], registry).map(line => {
    const x = axisOee({ sessions: by.get(line) });
    return { line, value: x.value, a: x.a, p: x.p, q: x.q, shifts: x.shifts };
  });
  const closed = mine.filter(s => s.oee != null);
  const t = closed.length ? axisOee({ sessions: closed }) : null;
  return { rows, total: t ? { value: t.value, a: t.a, p: t.p, q: t.q, shifts: t.shifts } : null, notClosed };
}

/** ⏸️ Downtime พาเรโต (นาทีที่เครื่องหยุด) ของไลน์/หมวดที่การ์ดเลือก
 *  @param sessionLine Map(session_id → line_name) · nowMs = นับใบที่ยังเปิดถึงตอนนี้
 *  @returns {{ items, totalMin, count, unknownCat, open, stats }} — items ผ่าน classifyAbc แล้ว (ส่งเข้า <ParetoChart>) */
export function dtPareto(downtimes = [], sessionLine = new Map(), card = {}, nowMs = null) {
  const cat = card?.dtCat || 'all';
  let unknownCat = 0;
  const mine = [];
  for (const d of downtimes) {
    if (!inCardLines(card, sessionLine.get(d.session_id))) continue;
    if (cat !== 'all') {
      const c = dtCategoryOf(d);
      if (c == null) { unknownCat += 1; continue; }         // ตอบไม่ได้ว่าในแผนไหม — ไม่เดา นับแยก
      if ((c === 'planned') !== (cat === 'planned')) continue;
    }
    mine.push(d);
  }
  const index = buildDtIndex(mine);
  const minOf = (d) => dtRawMin(d, nowMs);
  const by = new Map();
  for (const d of mine) {
    const k = dtBucketName(d, index);
    const cur = by.get(k) || { name: k, min: 0, n: 0 };
    cur.min += minOf(d); cur.n += 1;
    by.set(k, cur);
  }
  const items = classifyAbc([...by.values()].filter(x => x.min > 0), (x) => x.min);
  return {
    items,
    totalMin: items.reduce((s, x) => s + x.min, 0),
    count: mine.length,
    unknownCat,
    open: mine.filter(d => !d.ended_at && d.duration_min == null).length,
    stats: dtTrashStats(mine, { minOf, index }),
  };
}

/** นาที → ข้อความสั้น */
export function fmtMin(m) {
  if (m == null || !Number.isFinite(m)) return '—';
  if (m < 60) return `${Math.round(m)} นาที`;
  return `${(m / 60).toFixed(m < 600 ? 1 : 0)} ชม.`;
}
