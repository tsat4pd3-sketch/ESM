/* ══ 🔎 wfDashFilter — ตัวกรองของ "หน้าแดชบอร์ด" (เฟส A แบบ Power BI · 2026-12-15 · user "เริ่มเฟส A") ══════════════
   3 ชั้นที่ผู้ดูกดเองได้ (ไม่ต้องเข้าตัวจัดหน้า · ไม่เก็บลงผังแดชบอร์ด):
   ① ตัวกรองทั้งหน้า — ส่วนงาน/ไลน์ (ช่องขอบเขตกลาง `usePageScope` · URL) + กะ (`?shift=`) ⇒ แชร์ลิงก์แล้วเห็นชุดเดียวกัน
      กรองที่ "ข้อมูลผลิต" ก้อนเดียว (`applyPageFilter`) ⇒ การ์ด OEE/Downtime/สร้างเอง(แหล่งผลิต) ทุกใบตามโดยอัตโนมัติ
      และตัดกับขอบเขตไลน์ที่ตั้งในการ์ดเอง (การ์ดตั้ง L-01 + หน้าเลือกส่วนงานที่ไม่มี L-01 = ว่าง · ไม่ใช่โชว์ L-01)
      🔴 การ์ดใบงาน/เซนเซอร์/KPI ไม่มีไลน์/กะ ⇒ **ไม่ขึ้นกับตัวกรองนี้ — จอต้องติดป้ายบอก** (`cardFollowsPage`)
   ② กรองข้ามการ์ด — กดแท่ง/แถวของการ์ดสร้างเอง ⇒ การ์ดอื่นเหลือเฉพาะกลุ่มนั้น (กลุ่มคิดด้วย `dimKeyOf` ตัวเดียวกับที่จัดแท่ง)
      การ์ดที่ไม่มีมิตินั้น = ไม่กรอง + ติดป้าย (`crossApplies`) · การ์ดต้นทางไม่กรองตัวเอง แค่ไฮไลต์แท่งที่เลือก
   ③ เจาะลงเป็นชั้น — ส่วนงาน → ไลน์ → เครื่อง/กะ/MAT · ปี → เดือน → วัน · ใบงาน → สถานะ · หน่วยงาน → KPI
      (`drillNext` · `drillView`) ชั้นเวลา = แคบช่วง + แท่งละเอียดขึ้น (แกนเติมถังว่างตามช่วงใหม่)
   ⚠️ pure — ห้าม import supabase · เทส `__tests__/wfDashFilter.test.mjs`
   ═══════════════════════════════════════════════════════════════════════════════════════════════════════ */
import { CUSTOM_DIMS, sourceOf, normalizeCustom, dimKeyOf, sectionIndex, dimSig } from './wfDashCustom.js';
import { isProdCard } from './wfDash.js';
import { addDays } from './timeRange.js';

/** ตัวเลือกกะของหน้า ('' = ทุกกะ) — ชุดเดียวกับตัวกรองกะของการ์ดสร้างเอง */
export const PAGE_SHIFTS = [{ key: '', label: 'ทุกกะ' }, { key: 'day', label: 'กะเช้า' }, { key: 'night', label: 'กะดึก' }];
export const isPageShift = (v) => PAGE_SHIFTS.some(s => s.key === v);

/**
 * ① กรองข้อมูลผลิตของทั้งหน้า
 * @param data  { sessions, downtimes, defects }
 * @param f     { lines: string[] | null (null = ทุกไลน์ · [] = ขอบเขตที่เลือกไม่มีไลน์ผลิต), shift: '' | 'day' | 'night' }
 * @returns { sessions, downtimes, defects, active }  ใบ downtime/ของเสีย ตามกะที่เหลือ (ใบของกะที่ถูกกรองออกหายด้วย)
 */
export function applyPageFilter(data = {}, f = {}) {
  const lines = Array.isArray(f.lines) ? new Set(f.lines) : null;
  const shift = isPageShift(f.shift) ? f.shift : '';
  const active = !!lines || !!shift;
  const { sessions = [], downtimes = [], defects = [] } = data;
  if (!active) return { sessions, downtimes, defects, active };
  const ss = sessions.filter(s => s && (!lines || lines.has(s.line_name)) && (!shift || s.shift === shift));
  const ids = new Set(ss.map(s => s.id));
  return { sessions: ss, downtimes: downtimes.filter(d => ids.has(d.session_id)), defects: defects.filter(d => ids.has(d.session_id)), active };
}

/** การ์ดนี้ตามตัวกรองทั้งหน้าไหม (ข้อมูลผลิตเท่านั้น) */
export const cardFollowsPage = (card) => isProdCard(card);

/* ── ② กรองข้ามการ์ด ───────────────────────────────────────────────────────────────────────────── */
/** มิติที่การ์ดสำเร็จรูป (OEE รายไลน์ · Downtime พาเรโต) ตามได้ — ระดับกะผลิตเท่านั้น */
const PROD_SESSION_DIMS = ['line', 'section', 'shift', 'time'];

/**
 * @param sel  { cardId, dim, key, label, scale } | null
 * @returns 'self' (การ์ดต้นทาง — ไฮไลต์ ไม่กรอง) | true (กรอง) | false (ไม่ขึ้นกับตัวเลือกนี้ — ต้องติดป้าย)
 */
export function crossApplies(card, sel) {
  if (!sel || !card) return false;
  if (card.id === sel.cardId) return 'self';
  if (card.type === 'custom') return !!sourceOf(card.src)?.dims.includes(sel.dim) && (sel.sig ?? '') === dimSig(card, sel.dim);
  if (isProdCard(card)) return PROD_SESSION_DIMS.includes(sel.dim);
  return false;
}

/** ตัวกรองที่ส่งเข้าสูตรการ์ดสร้างเอง (`data.keep`)
 *  `sel.extra` = ชั้นที่การ์ดต้นทางเจาะลงมาก่อนกด (ส่วนงาน A › ไลน์ L1 › กดเครื่อง M1 ⇒ การ์ดอื่นเหลือ A+L1+M1 ไม่ใช่ M1 ทุกไลน์) */
export const keepOfSel = (sel) => (sel ? [...(sel.extra || []), { dim: sel.dim, key: sel.key, scale: sel.scale, sig: sel.sig }] : []);

/** การ์ดสำเร็จรูปแหล่งผลิต: เหลือเฉพาะกะในกลุ่มที่เลือก (+ ใบ downtime/ของเสียของกะนั้น) */
export function applySelToProd(data = {}, sel, lines = []) {
  const { sessions = [], downtimes = [], defects = [] } = data;
  if (!sel || !PROD_SESSION_DIMS.includes(sel.dim)) return { sessions, downtimes, defects };
  const secOf = sectionIndex(lines);
  /* ชั้นที่เจาะมาก่อน + ตัวที่กด — เฉพาะมิติระดับกะ (เครื่อง/MAT ไม่มีในกะ ⇒ ข้าม) */
  const keeps = keepOfSel(sel).filter(k => PROD_SESSION_DIMS.includes(k.dim));
  const ss = sessions.filter(s => keeps.every(k => dimKeyOf(k.dim, { s, r: s, d: s.work_date }, { scale: k.scale, secOf })?.key === k.key));
  const ids = new Set(ss.map(s => s.id));
  return { sessions: ss, downtimes: downtimes.filter(d => ids.has(d.session_id)), defects: defects.filter(d => ids.has(d.session_id)) };
}

/* ── ③ เจาะลงเป็นชั้น ───────────────────────────────────────────────────────────────────────────── */
const FINER = { year: 'month', month: 'day', week: 'day' };
/** ชั้นถัดไปของแหล่งข้อมูล (ไลน์ → อะไร) — ต้องเป็นมิติที่แหล่งนั้นมี */
const AFTER_LINE = { session: 'shift', downtime: 'machine', defect: 'mat' };
const NEXT = { section: 'line', wf_def: 'wf_status', kpi_unit: 'kpi_item' };

/**
 * มิติถัดไปเมื่อเจาะกลุ่มของ `dim` (null = ชั้นล่างสุดแล้ว)
 * @returns {{ dim, scale? } | null}  เวลา = { dim:'time', scale: แท่งที่ละเอียดขึ้น }
 */
export function drillNext(card = {}, dim, scale) {
  const src = sourceOf(card.src);
  if (!src || !dim || dim === 'none') return null;
  if (dim === 'time') return FINER[scale] ? { dim: 'time', scale: FINER[scale] } : null;
  const next = dim === 'line' ? AFTER_LINE[card.src] : NEXT[dim];
  return next && src.dims.includes(next) ? { dim: next } : null;
}

const lastDay = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
/** ช่วงวันของถังเวลา 1 ถัง (key ตาม `bucketKey`) · ไม่รู้จัก = null */
export function bucketRange(key, scale) {
  const k = String(key || '');
  if (scale === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(k)) return { from: k, to: k };
  if (scale === 'week' && /^\d{4}-\d{2}-\d{2}$/.test(k)) return { from: k, to: addDays(k, 6) };
  if (scale === 'month' && /^\d{4}-\d{2}$/.test(k)) return { from: `${k}-01`, to: `${k}-${String(lastDay(k)).padStart(2, '0')}` };
  if (scale === 'year' && /^\d{4}$/.test(k)) return { from: `${k}-01-01`, to: `${k}-12-31` };
  return null;
}

/**
 * การ์ดที่ผู้ดูเห็นหลังเจาะลงตามเส้นทาง `path` (ชั้นบน → ชั้นล่าง)
 * @param path  [{ dim, key, label, scale? }]  ชั้นเวลาเก็บ scale ของตอนที่กด
 * @param base  { from, to, scale } ของหน้า
 * @returns {{ card, from, to, scale, keep, path }}  path ที่ใช้ได้จริง (ชั้นที่เจาะต่อไม่ได้ถูกตัดทิ้ง)
 */
export function drillView(card = {}, path = [], base = {}) {
  let { from, to, scale } = base;
  let dim = card.dim;
  const keep = [];
  const ok = [];
  for (const lv of path || []) {
    if (!lv || lv.dim !== dim) break;
    const nx = drillNext({ ...card, dim }, dim, scale);
    if (!nx) break;
    if (lv.dim === 'time') {
      const r = bucketRange(lv.key, scale);
      if (!r) break;
      from = r.from > from ? r.from : from;
      to = r.to < to ? r.to : to;
      scale = nx.scale;
    } else keep.push({ dim: lv.dim, key: lv.key, scale });
    dim = nx.dim;
    ok.push(lv);
  }
  if (!ok.length) return { card, from: base.from, to: base.to, scale: base.scale, keep, path: ok };
  /* ชั้นล่างเปลี่ยนมิติ ⇒ รูปกราฟเดิมอาจใช้ไม่ได้ (พาเรโต → แกนเวลา) · มิติที่สองที่ชนแกนใหม่ถูกถอด (normalizeCustom) */
  const eff = normalizeCustom({ ...card, dim });
  return { card: eff, from, to, scale, keep, path: ok };
}

/** ป้ายของชั้นที่เจาะ (breadcrumb) */
export const drillCrumb = (lv) => `${CUSTOM_DIMS[lv.dim]?.label || lv.dim}: ${lv.label}`;

/** ตัวกรองข้ามการ์ดตามเวลา: แท่งที่กดคือถังของสเกลไหน (เก็บไว้กับตัวเลือก — สลับสเกลหน้าแล้วตัวเลือกยังหมายถึงช่วงเดิม) */
export const selOf = (card, row, scale, extra = []) => (row && row.key != null
  ? { cardId: card.id, dim: card.dim, key: row.key, label: row.label, scale: card.dim === 'time' ? scale : undefined, extra, sig: dimSig(card, card.dim) || undefined }
  : null);

/** ชั้นที่เจาะลงมา → ตัวกรองแนบไปกับตัวเลือก (`sel.extra`) — ชั้นเวลาแนบ scale ของตอนที่กด */
export const extraOfPath = (path = []) => (path || []).map(lv => ({ dim: lv.dim, key: lv.key, scale: lv.scale }));

/** กลุ่มที่เลือกยังอยู่ในการ์ดต้นทางไหม (ใช้ล้างตัวเลือกเมื่อข้อมูล/ช่วงเปลี่ยนจนแท่งหาย) */
export const selStillThere = (sel, rows = []) => !!sel && rows.some(r => r.key === sel.key);

