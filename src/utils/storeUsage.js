/* ══ 📦 Store Usage — วัสดุสิ้นเปลือง + PPE (สโตร์กลาง → ตัดตาม Cost Center) · สูตรกลางที่เดียว (2026-12-04) ══
   pure ทั้งไฟล์ (ไม่แตะ DB) · หน้าจอ/ใบพิมพ์/RPC ฝั่งจอเรียกจากที่นี่ **ห้ามคิดซ้ำในหน้า**
   📄 docs/modules/store-usage.md

   ใบจองล่วงหน้า 1 เดือน (คำสั่ง user 04/12): หน่วยงานจองยอดที่จะใช้เดือนหน้า ⇒ สโตร์รวมยอดทุก CC
   ไปสั่งของเข้ามาเติมให้พอดีกับความต้องการ
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/** วันปิดรับจองตั้งต้น (ของเดือนปัจจุบัน) — ค่าจริงจะอ่านจากตั้งค่าของโมดูลเมื่อมีตาราง · ส่งค่าเองได้เสมอ */
// 04/12: ตามไฟล์จริงของสโตร์ "จองผ่านระบบ 01 - 07 <M> ( Usage รับเข้าเดือน <M+1> )" ⇒ จองวันที่ 1–7 ของเดือน M = ของเข้าเดือน M+1
export const DEFAULT_CUTOFF_DAY = 7;

const pad2 = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM' + n เดือน · แกะไม่ออก = null */
export function addMonthsKey(monthKey, n) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!m) return null;
  const idx = Number(m[1]) * 12 + (Number(m[2]) - 1) + Number(n || 0);
  return `${Math.floor(idx / 12)}-${pad2((idx % 12) + 1)}`;
}

/**
 * รอบจองที่ "เปิดรับอยู่" ณ วันทำงาน `workDate` ('YYYY-MM-DD' · ส่ง getWorkDate() เข้ามา — ไม่อ่านนาฬิกาเอง)
 * กติกา: จองของ "เดือนหน้า" ได้ถึงวันที่ `cutoffDay` ของเดือนนี้ · เลยวันปิดรับ = รอบที่เปิดคือเดือนถัดไปอีก 1
 *   (เดือนหน้าที่ปิดไปแล้ว ยังจองเพิ่มได้แบบ "จองช้า" ต้องใส่เหตุผล — ตัดสินที่ `isLateBooking`)
 * คืน { month, deadline, daysLeft } · แกะวันไม่ออก = null
 */
export function bookingWindow(workDate, cutoffDay = DEFAULT_CUTOFF_DAY) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(workDate || ''));
  if (!m) return null;
  const cut = Math.min(28, Math.max(1, Number(cutoffDay) || DEFAULT_CUTOFF_DAY));
  const thisMonth = `${m[1]}-${m[2]}`;
  const afterCut = Number(m[3]) > cut;
  const deadlineMonth = afterCut ? addMonthsKey(thisMonth, 1) : thisMonth;
  const deadline = `${deadlineMonth}-${pad2(cut)}`;
  const daysLeft = Math.round((Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${workDate}T00:00:00Z`)) / 86400000);
  return { month: addMonthsKey(deadlineMonth, 1), deadline, daysLeft };
}

/** จองของเดือน `month` ณ วัน `workDate` เป็น "จองช้า" ไหม (เลยวันปิดรับของเดือนนั้นแล้ว) */
export function isLateBooking(month, workDate, cutoffDay = DEFAULT_CUTOFF_DAY) {
  const prev = addMonthsKey(month, -1);
  if (!prev || !/^\d{4}-\d{2}-\d{2}$/.test(String(workDate || ''))) return false;
  return String(workDate) > `${prev}-${pad2(Math.min(28, Math.max(1, Number(cutoffDay) || DEFAULT_CUTOFF_DAY)))}`;
}

/** เกณฑ์เตือน "จองต่างจากที่ใช้จริงมาก" — เตือนให้ใส่เหตุผล ไม่บล็อก */
export const BOOK_VS_USE = { high: 1.5, low: 0.5 };

/**
 * เทียบยอดจองกับยอดใช้จริงเฉลี่ย
 * คืน 'no_history' (ไม่มีประวัติ — ห้ามตีเป็น 0) · 'high' · 'low' · 'ok' · null (ยังไม่กรอก)
 */
export function bookingFlag(booked, avgUse) {
  if (booked === '' || booked == null || !Number.isFinite(Number(booked))) return null;
  if (avgUse == null || !Number.isFinite(Number(avgUse))) return 'no_history';
  const b = Number(booked); const a = Number(avgUse);
  if (a <= 0) return b > 0 ? 'high' : 'ok';
  if (b > a * BOOK_VS_USE.high) return 'high';
  if (b < a * BOOK_VS_USE.low) return 'low';
  return 'ok';
}

/**
 * จำนวนที่ควรสั่ง = ยอดจองรวม + Safety (Min) − คงคลัง − PR ค้างรับ · ปัดขึ้นตามขนาดแพ็ค
 * ไม่รู้คงคลัง (null) = null (ห้ามเดา 0 — สั่งเกินทั้งก้อน)
 */
export function suggestOrderQty({ booked, minQty, stock, onOrder, packQty } = {}) {
  if (stock == null || !Number.isFinite(Number(stock))) return null;
  const need = (Number(booked) || 0) + (Number(minQty) || 0) - Number(stock) - (Number(onOrder) || 0);
  if (need <= 0) return 0;
  const pack = Number(packQty) > 1 ? Number(packQty) : 1;
  return Math.ceil(need / pack) * pack;
}

/**
 * ใบ "รายการสั่งซื้อ Asset Usage" รายแผนก (ถอดจากใบจริง JIG Maintenance ธ.ค. 2569 · 04/12)
 * แผนกถือของเองตาม MAX/MIN ⇒ จำนวนที่เสนอ = เติมให้ถึง MAX (MAX − คงเหลือ) · ไม่ติดลบ
 * ไม่รู้คงเหลือ/MAX = null (ให้คนกรอกเอง ห้ามเดา)
 */
export function topUpQty({ max, onHand } = {}) {
  if (max == null || onHand == null || !Number.isFinite(Number(max)) || !Number.isFinite(Number(onHand))) return null;
  return Math.max(0, Number(max) - Number(onHand));
}

/**
 * สถานะรายบรรทัดของใบสั่ง Asset Usage — คงเหลือหลังรับ = คงเหลือ + จำนวนสั่ง (ตามคอลัมน์ใบจริง)
 * คืน { after, flag } · flag: 'over_max' (ต้องใส่เหตุผล) · 'under_min' (สั่งแล้วยังต่ำกว่า MIN) · 'ok' · null
 */
export function usageLineState({ max, min, onHand, qty } = {}) {
  if (qty === '' || qty == null || !Number.isFinite(Number(qty))) return { after: null, flag: null };
  if (onHand == null || !Number.isFinite(Number(onHand))) return { after: null, flag: null };
  const after = Number(onHand) + Number(qty);
  if (max != null && Number(max) > 0 && after > Number(max)) return { after, flag: 'over_max' };
  if (min != null && after < Number(min)) return { after, flag: 'under_min' };
  return { after, flag: 'ok' };
}

/** เทียบยอดรวมกับงบเดือน · ไม่มีงบ = 'no_budget' (ห้ามตีเป็นงบ 0) · คืน { pct, state: ok|near|over|no_budget } */
export function budgetState(total, budget) {
  if (budget == null || !Number.isFinite(Number(budget)) || Number(budget) <= 0) return { pct: null, state: 'no_budget' };
  const pct = (Number(total) || 0) / Number(budget);
  return { pct, state: pct > 1 ? 'over' : pct >= 0.9 ? 'near' : 'ok' };
}

/**
 * สถานะสต็อกแผนก — ถอดจากสูตรคอลัมน์ Status ของไฟล์ "Stock Usage" ที่สโตร์ใช้จริง (04/12) **ลำดับเช็คตรงสูตรเป๊ะ**:
 *   IF(ยอด="", "", IF(ยอด>MAX,"Over", IF(ยอด=0,"Short", IF(ยอด<MIN,"Risk", IF(ยอด=MIN,"Wait PR","Normal")))))
 * ยอด = คงเหลือต้นเดือนถัดไป (= สั่งซื้อเดือนนี้ + คงเหลือหลังเบิก) · ไม่รู้ยอด = null (ห้ามตีเป็น Short)
 */
/** 🏷️ ป้าย + โทนของสถานะสต็อก — **ที่เดียวของโมดูล** (08/12 · เดิมประกาศซ้ำ 4 ไฟล์ในหน้า)
 *  `label` = ป้ายไทย (แปลด้วย tr() ตอนวาด) · `file` = คำในไฟล์ Stock Usage ของสโตร์ · `tone` = statusTone */
export const STOCK_STATUS_META = Object.freeze({
  over: { label: 'เกิน MAX', file: 'Over', tone: 'warn' },
  short: { label: 'หมด', file: 'Short', tone: 'bad' },
  risk: { label: 'ต่ำกว่า MIN', file: 'Risk', tone: 'bad' },
  wait_pr: { label: 'ถึง MIN รอ PR', file: 'Wait PR', tone: 'warn' },
  normal: { label: 'ปกติ', file: 'Normal', tone: 'good' },
});
/** 🏷️ ป้าย + โทนของสถานะใบ (ใบจอง `su_bookings` · ใบขอเบิก `su_requests`) — ที่เดียวของโมดูล
 *  🔴 `approved` = ยังไม่ได้ของ ⇒ เหลือง "อนุมัติแล้ว รอจ่าย" (เดิมหน้า Edit เขียว · Dashboard เหลือง — ยุบเป็นชุดเดียว 08/12) */
export const DOC_STATUS_META = Object.freeze({
  draft: { label: 'ร่าง', tone: 'none' },
  in_review: { label: 'ส่งแล้ว', tone: 'warn' },
  approved: { label: 'ส่งแล้ว รอจ่ายของ', tone: 'warn' },
  issued: { label: 'สโตร์เตรียมแล้ว', tone: 'good' },
  rejected: { label: 'ตีกลับ', tone: 'bad' },
});
export function stockStatus({ onHand, max, min } = {}) {
  if (onHand === '' || onHand == null || !Number.isFinite(Number(onHand))) return null;
  const q = Number(onHand);
  if (max != null && max !== '' && q > Number(max)) return 'over';
  if (q === 0) return 'short';
  const mn = (min == null || min === '') ? null : Number(min);
  if (mn != null && q < mn) return 'risk';
  if (mn != null && q === mn) return 'wait_pr';
  return 'normal';
}

/** มูลค่า = จำนวน × ราคา · ไม่มีราคา = null (จอต้องเขียน "ยังไม่มีราคา" ห้ามโชว์ 0 บาท) */
export function lineValue(qty, unitPrice) {
  if (unitPrice == null || !Number.isFinite(Number(unitPrice))) return null;
  return (Number(qty) || 0) * Number(unitPrice);
}

/* ══ 📋 ตารางกรอกใบจองแบบหน้า Create Reservation ของ SAP (29/12 · user: "เขาจะก๊อปข้อมูลวางบนตาราง SAP … ออกแบบการจองให้ใกล้เคียง") ══
   แถวในตาราง = { mat, qty } (ข้อความตามที่คนกรอก/วาง) · `parseGridPaste` = ข้อความจาก Excel → แถว · `resolveGrid` = แถว → รายการของหน่วยงาน
   🔴 ห้ามทิ้งเงียบ: แถวที่ใช้ไม่ได้ยังอยู่ในตารางพร้อมเหตุผล · แถวที่ข้าม (หัวตาราง / ไม่มีจำนวน) นับให้จอเขียน */
export const normMat = (v) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '').replace(/^0+(?=.)/, '');
const numOf = (v) => {
  const t = String(v ?? '').trim().replace(/,/g, '');
  return t !== '' && /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const qtyText = (v) => { const n = numOf(v); return n == null ? String(v ?? '').trim() : String(n); };

/** ข้อความจาก Excel → ตาราง (ช่องที่มีขึ้นบรรทัดใหม่ในเซลล์ถูกครอบด้วย "…") */
function tsvRows(text) {
  const rows = [[]]; let cell = '', quoted = false;
  const s = String(text ?? '').replace(/\r\n?/g, '\n');
  const push = () => { rows[rows.length - 1].push(cell.trim()); cell = ''; };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) { if (ch !== '"') cell += ch === '\n' ? ' ' : ch; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (ch === '"' && cell === '' && s.indexOf('"', i + 1) > 0) quoted = true;
    else if (ch === '\t') push();
    else if (ch === '\n') { push(); rows.push([]); }
    else cell += ch;
  }
  push();
  while (rows.length && !rows[rows.length - 1].some(Boolean)) rows.pop();
  return rows;
}
const QTY_HEAD = /จำนวน|สั่ง|จอง|qty|quantity|order/i;
const MAT_HEAD = /material(?!.*desc)|^mat|รหัส/i;

/** @param {string} text ที่วาง · @param {'mat'|'qty'} col ช่องที่วาง · @param {string[]} known เลข MAT ที่รู้จัก · @param {number|null} qtyCol บังคับคอลัมน์จำนวน
 *  @returns {{ rows:{mat?:string,qty?:string}[], header:number, noQty:number, qtyCol:number|null, qtyCols:{i:number,label:string}[] }}
 *  วางคอลัมน์เดียว = ลงช่องนั้นไล่ลงมาตรงแถว (มีแต่ key ของช่องนั้น) · หลายคอลัมน์ = หาคอลัมน์ MAT และจำนวนให้
 *  qtyCols = คอลัมน์ตัวเลขหลัง MAT ทั้งหมด — มากกว่า 1 ให้จอเปิดให้เลือก (ไฟล์ที่มีราคา/MIN/MAX เดาผิดได้) */
export function parseGridPaste(text, col = 'mat', known = [], qtyCol = null) {
  const src = tsvRows(text);
  const width = Math.max(0, ...src.map(r => r.length));
  if (width <= 1) {
    const isHead = (v) => (col === 'mat' ? MAT_HEAD : QTY_HEAD).test(v) && !/\d/.test(v);
    const body = src.length > 1 && isHead(src[0][0] || '') ? src.slice(1) : src;
    return { rows: body.map(r => ({ [col]: col === 'qty' ? qtyText(r[0]) : r[0] || '' })), header: src.length - body.length, noQty: 0, qtyCol: null, qtyCols: [] };
  }
  const keys = new Set(known.map(normMat).filter(Boolean));
  const cols = [...Array(width).keys()], cells = (i) => src.map(r => r[i] || '');
  const best = (score) => cols.reduce((b, i) => { const n = score(i); return n > b.n ? { i, n } : b; }, { i: -1, n: 0 }).i;
  const head = src[0].some(v => numOf(v) != null || keys.has(normMat(v))) ? null : src[0];
  let mi = best(i => cells(i).filter(v => v && keys.has(normMat(v))).length);
  if (mi < 0 && head) mi = head.findIndex(v => MAT_HEAD.test(v));
  if (mi < 0) mi = best(i => cells(i).filter(v => /^\S*\d\S{3,}$/.test(v)).length);   // ไม่มีเลขไหนอยู่ในทะเบียน = คอลัมน์ที่หน้าตาเป็นรหัส
  if (mi < 0) mi = 0;
  const body = head ? src.slice(1) : src;
  const nums = cols.filter(i => i !== mi && i > mi && body.some(r => numOf(r[i]) != null));
  const byHead = head ? cols.find(i => i !== mi && QTY_HEAD.test(head[i] || '')) : undefined;
  if (byHead != null && !nums.includes(byHead)) nums.unshift(byHead);
  const qi = qtyCol != null && nums.includes(qtyCol) ? qtyCol : byHead ?? nums[0] ?? null;
  const rows = []; let noQty = 0;
  for (const r of body) {
    const mat = r[mi] || '', q = qi == null ? '' : r[qi] || '';
    if (!r.some(Boolean)) continue;
    if (!q || numOf(q) === 0 || !mat) { noQty += 1; continue; }   // ช่องจำนวนว่าง/0 · แถวรวมยอดที่ไม่มีเลข MAT = ไม่จอง
    rows.push({ mat, qty: qtyText(q) });
  }
  return { rows, header: head ? 1 : 0, noQty, qtyCol: qi, qtyCols: nums.map(i => ({ i, label: head?.[i] || '' })) };
}

/** แถวในตาราง → รายการ · @param {{mat:string,qty:string}[]} rows · @param {{id:string,mat_no:string}[]} items รายการของหน่วยงาน · @param {{id:string,mat_no:string}[]|null} register ทะเบียนทั้งหมด (null = ยังไม่โหลด)
 *  state: empty · ok · zero (0 = ไม่จอง) · no_qty · bad_qty · no_mat · not_dept (มีในทะเบียน แต่หน่วยงานยังไม่มี) · unknown · wait (รอทะเบียน)
 *  qty = Map id → ข้อความจำนวน (MAT ซ้ำ = รวม) · bad = จำนวนแถวที่ต้องแก้ก่อนส่ง */
export function resolveGrid(rows = [], items = [], register = null) {
  const own = new Map(items.map(i => [normMat(i.mat_no), i])), reg = new Map((register || []).map(i => [normMat(i.mat_no), i]));
  const qty = new Map(), first = new Map();
  let bad = 0;
  const out = rows.map((r, i) => {
    const k = normMat(r.mat), q = String(r.qty ?? '').trim(), n = numOf(q);
    if (!k && !q) return { state: 'empty' };
    if (!k) { bad += 1; return { state: 'no_mat' }; }
    const it = own.get(k);
    if (!it) { bad += 1; return reg.has(k) ? { state: 'not_dept', it: reg.get(k) } : { state: register ? 'unknown' : 'wait' }; }
    if (n == null || n < 0) { bad += 1; return { state: q ? 'bad_qty' : 'no_qty', id: it.id }; }
    if (!first.has(it.id)) { first.set(it.id, i); qty.set(it.id, q); return { state: n > 0 ? 'ok' : 'zero', id: it.id }; }
    qty.set(it.id, String(numOf(qty.get(it.id)) + n));
    return { state: 'ok', id: it.id, dupOf: first.get(it.id) + 1 };
  });
  return { rows: out, qty, bad };
}

const MIN_ROWS = 15, SPARE = 3;   // แถวว่างของตารางกรอก
/** เติมแถวว่างท้ายตารางให้พิมพ์/วางต่อได้เสมอ */
export const padGrid = (rows) => {
  let last = rows.length;
  while (last && !rows[last - 1].mat && !rows[last - 1].qty) last -= 1;
  const n = Math.max(MIN_ROWS, last + SPARE);
  return [...rows.slice(0, last), ...Array.from({ length: n - last }, () => ({ mat: '', qty: '' }))];
};

/** ใส่จำนวนของรายการหนึ่งลงตาราง (จากมุมมองรายการ / ปุ่มเติม) — MAT ซ้ำยุบเหลือแถวแรก · ว่าง = เอาแถวออก */
export function putGridQty(rows, mat, qty) {
  const k = normMat(mat); let done = false;
  const next = rows.flatMap(r => {
    if (normMat(r.mat) !== k) return [r];
    if (done || qty === '') return [];
    done = true; return [{ ...r, qty }];
  });
  if (done || qty === '') return next;
  const at = next.findIndex(r => !r.mat && !r.qty);
  if (at < 0) return [...next, { mat, qty }];
  next[at] = { ...next[at], mat, qty };
  return next;
}
