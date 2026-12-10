/* ══ 🧩 wfDashCustom — การ์ด "สร้างเอง" ในแดชบอร์ดลากวาง (เฟส 1 · 2026-12-10) ════════════════════════════
   user 10/12: "เครื่องมือควรมีคล้ายๆ power bi หรือ excel เลือกตาราง เลือกรูปแบบกราฟ เลือกข้อมูลที่จะแสดง
               หรือนำข้อมูลที่มีในระบบมาคำนวณ" → เคาะ "ทำเฟส 1 เลย ขอดูรูปก่อน merge"
   การ์ดเดียว ผู้ใช้เลือก 4 อย่าง: แหล่งข้อมูล (กะผลิต · downtime · ของเสีย) → แบ่งตาม → ตัวชี้วัด → รูปแบบกราฟ
   + ตัวกรอง ไลน์ (การ์ด) · กะ · ช่วงเวลา (แถบบนสุดของหน้า)
   🔴 "ตัวชี้วัดสำเร็จรูป" เท่านั้น — ผู้ใช้เลือกได้ แต่สูตรเป็นของกลางทั้งหมด ห้ามคิดใหม่ในไฟล์นี้:
      · OEE/A/P/Q = ค่าที่ stamp ตอนปิดกะ ถ่วงด้วย `axisOee()` (เหมือนการ์ด OEE รายไลน์ · หน้า OEE)
      · ยอดผลิต = `sessionTotalCount()` (rollup ที่ stamp ตอนปิดกะ · ไม่มีแถวของเสียในมือ — กฎ oee.js §7.2)
      · นาที downtime = `dtRawMin()` เต็ม (เครื่องหยุดกี่นาที · ไม่หักพัก) · หมวด = `dtCategoryOf()` · ประเภท = `dtResolve()` (ชื่อเดียวกับ `dtBucketName`)
      · ชิ้นของเสีย = `defectQtyAll()` (ชุดพาเรโต/รายการ — ไม่ใช่ฐาน %Q) · เครื่อง = ยุบเฉพาะรูปแบบด้วย `machineKey()`
   🔴 ไม่มี PPM/%Q จากแถวของเสียในเฟสนี้ (ตัวหาร PPM = ยอดสแกนดีราย MAT จาก prod_orders — ยังไม่โหลด) ⇒ %Q ใช้ของกะ
   🔴 ข้อมูลไม่พอ = `null` ห้าม 0 · ป้าย "อื่นๆ/ไม่ระบุ" ไม่ขึ้นอันดับ 1 (ไปท้ายลิสต์ · ไม่เข้าพาเรโต) + จอเขียนว่ากี่รายการ
   🔴 ตัดรายการด้วย topN = จอต้องเขียนว่าซ่อนกี่รายการ (`hidden`)
   ⚠️ pure — ห้าม import supabase · เทส `__tests__/wfDashCustom.test.mjs`
   ═══════════════════════════════════════════════════════════════════════════════════════════════════════ */
import { axisOee } from './obeyaKpi.js';
import { dtRawMin, dtCategoryOf, defectQtyAll, sessionTotalCount } from './oee.js';
import { classifyAbc } from './pareto.js';
import { buildDtIndex, dtResolve, dtTrashStats, NO_MACHINE } from './downtimeCategory.js';
import { sortLineNames } from './lineHierarchy.js';
import { isVague } from './unclassified.js';
import { machineKey } from './machineNo.js';
import { bucketAxis, bucketKey, bucketLabel } from './timeRange.js';
import { inCardLines } from './wfDashProd.js';

/* ── ทะเบียน (เพิ่มของใหม่ = เพิ่ม 1 entry) ───────────────────────────────────────────────────── */
/** แบ่งตาม — `time` = แกนเวลา (ตามแท่งของแถบเวลา) */
export const CUSTOM_DIMS = {
  none: { label: 'ไม่แบ่ง (รวมทั้งหมด)' },
  line: { label: 'ไลน์' },
  time: { label: 'ช่วงเวลา (ตามแท่งที่เลือก)', time: true },
  shift: { label: 'กะ' },
  machine: { label: 'เครื่อง' },
  dt_type: { label: 'ประเภท downtime' },
  dt_cat: { label: 'ในแผน / นอกแผน' },
  defect_type: { label: 'ประเภทของเสีย' },
  mat: { label: 'MAT (พาร์ท)' },
};

/** ตัวชี้วัด — `kind` ratio = ค่าเฉลี่ยถ่วง (ห้ามรวม/พาเรโต) · sum = รวมได้ */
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
};

/** แหล่งข้อมูล — ตารางที่เปิดให้เลือก (คัดไว้ · ห้ามเปิดทุกตาราง) */
export const CUSTOM_SOURCES = [
  { key: 'session', label: 'กะผลิต', hint: 'รายงานผลิตรายกะ (OEE · ยอดผลิต)',
    dims: ['none', 'line', 'time', 'shift'], measures: ['oee', 'oee_a', 'oee_p', 'oee_q', 'produced', 'shifts'] },
  { key: 'downtime', label: 'Downtime', hint: 'ใบเครื่องหยุดของกะในช่วง',
    dims: ['none', 'line', 'time', 'shift', 'machine', 'dt_type', 'dt_cat'], measures: ['dt_min', 'dt_count'] },
  { key: 'defect', label: 'ของเสีย', hint: 'ใบลงของเสียของกะในช่วง',
    dims: ['none', 'line', 'time', 'shift', 'defect_type', 'mat'], measures: ['ng_qty', 'ng_count'] },
];
export const sourceOf = (k) => CUSTOM_SOURCES.find(s => s.key === k) || null;

/** รูปแบบกราฟ */
export const CUSTOM_CHARTS = [
  { key: 'kpi', label: 'ตัวเลข' },
  { key: 'bar', label: 'แท่ง' },
  { key: 'line', label: 'เส้น' },
  { key: 'pareto', label: 'พาเรโต' },
  { key: 'table', label: 'ตาราง' },
];
export const CUSTOM_TOPN = [10, 20, 0];   // 0 = ทั้งหมด
export const CUSTOM_SHIFTS = ['', 'day', 'night'];
const SHIFT_LABEL = { day: 'กะเช้า', night: 'กะดึก' };

/** ค่าตั้งต้นของการ์ดใหม่ */
export const CUSTOM_DEFAULT = { src: 'session', dim: 'line', measure: 'oee', chart: 'bar', shift: '', topN: 10 };

/** รูปแบบกราฟที่ใช้ได้กับชุด แบ่งตาม × ตัวชี้วัด นี้
 *  · ไม่แบ่ง = ตัวเลขอย่างเดียว · เส้น = แกนเวลาเท่านั้น · พาเรโต = ค่าที่รวมได้ + ไม่ใช่แกนเวลา */
export function chartsFor(card = {}) {
  const dim = CUSTOM_DIMS[card.dim];
  const m = CUSTOM_MEASURES[card.measure];
  if (!dim || !m || card.dim === 'none') return ['kpi'];
  const out = ['kpi', 'bar'];
  if (dim.time) out.push('line');
  if (!dim.time && m.kind === 'sum') out.push('pareto');
  out.push('table');
  return out;
}

/** ทำให้การ์ดถูกต้องหลังเปลี่ยนแหล่งข้อมูล/แบ่งตาม/ตัวชี้วัด (ค่าที่ใช้ไม่ได้ ถอยไปตัวแรกที่ใช้ได้) */
export function normalizeCustom(card = {}) {
  const src = sourceOf(card.src) || CUSTOM_SOURCES[0];
  const dim = src.dims.includes(card.dim) ? card.dim : src.dims[1];
  const measure = src.measures.includes(card.measure) ? card.measure : src.measures[0];
  const next = { ...card, src: src.key, dim, measure };
  const charts = chartsFor(next);
  return { ...next, chart: charts.includes(card.chart) ? card.chart : charts[Math.min(1, charts.length - 1)] };
}

/** ข้อผิดของการ์ด (null = ใช้ได้) — การ์ดที่เก็บค่าที่ไม่รู้จัก (เช่น ถอดตัวชี้วัดออกในอนาคต) ห้ามเดา */
export function customError(card = {}) {
  const src = sourceOf(card.src);
  if (!src) return 'ยังไม่ได้เลือกแหล่งข้อมูล';
  if (!src.dims.includes(card.dim)) return 'ตัวเลือก "แบ่งตาม" ใช้กับแหล่งข้อมูลนี้ไม่ได้';
  if (!src.measures.includes(card.measure)) return 'ตัวชี้วัดใช้กับแหล่งข้อมูลนี้ไม่ได้';
  if (!chartsFor(card).includes(card.chart)) return 'รูปแบบกราฟใช้กับชุดนี้ไม่ได้';
  return null;
}

/** ข้อมูลที่การ์ดชุดนี้ต้องโหลด */
export const needsCustomDowntime = (cards = []) => cards.some(c => c?.type === 'custom' && c.src === 'downtime');
export const needsCustomDefects = (cards = []) => cards.some(c => c?.type === 'custom' && c.src === 'defect');

/* ── คำนวณ ─────────────────────────────────────────────────────────────────────────────────── */
const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const BLANK = { machine: 'ไม่ระบุเครื่อง', defect_type: 'ไม่ระบุประเภท', mat: 'ไม่ระบุ MAT', line: 'ไม่ระบุไลน์', shift: 'ไม่ระบุกะ' };

/**
 * @param card  การ์ด custom (ผ่าน normalizeCustom/customError แล้ว)
 * @param data  { sessions, downtimes, defects, lines (ทะเบียนไลน์), from, to, scale, nowMs }
 * @returns {{ rows:[{key,label,value,n,vague?}], total:number|null, unit, kind, hidden:number,
 *            notes:{ notClosed, openDt, unknownCat, noMachine, vague, vagueValue, timeUnsupported } }}
 *   rows ที่ value=null = ตอบไม่ได้ (เช่น ไลน์ที่ยังไม่มีกะปิด) ไม่ใช่ 0
 */
export function customAggregate(card = {}, data = {}) {
  const { sessions = [], downtimes = [], defects = [], lines = [], from, to, scale, nowMs = null } = data;
  const m = CUSTOM_MEASURES[card.measure] || { unit: '', kind: 'sum' };
  const notes = { notClosed: 0, openDt: 0, unknownCat: 0, noMachine: 0, vague: 0, vagueValue: 0, timeUnsupported: false };
  const out = { rows: [], total: null, unit: m.unit, kind: m.kind, hidden: 0, notes };

  /* กะที่อยู่ในการ์ด (ไลน์ + กะ) — แถว downtime/ของเสียผูกกับกะ ⇒ กรองตามกะของมัน */
  const sessOk = (s) => s && inCardLines(card, s.line_name) && (!card.shift || s.shift === card.shift);
  const sessById = new Map(sessions.map(s => [s.id, s]));
  const dim = card.dim || 'none';
  if (CUSTOM_DIMS[dim]?.time && (scale === 'hour' || !bucketAxis(from, to, scale)?.length)) { notes.timeUnsupported = true; return out; }

  /* รายการ (แถว + กะของมัน) ตามแหล่งข้อมูล */
  let items = [];
  if (card.src === 'session') items = sessions.filter(sessOk).map(s => ({ s, r: s }));
  else if (card.src === 'downtime') items = downtimes.map(d => ({ s: sessById.get(d.session_id), r: d })).filter(x => sessOk(x.s));
  else if (card.src === 'defect') items = defects.map(d => ({ s: sessById.get(d.session_id), r: d })).filter(x => sessOk(x.s));

  /* ป้ายกลุ่มของแต่ละรายการ */
  const dtIndex = card.src === 'downtime' && dim === 'dt_type' ? buildDtIndex(items.map(x => x.r)) : null;
  const machLabel = new Map();   // machineKey → ป้ายที่เจอครั้งแรก (ยุบเฉพาะรูปแบบ — ห้ามเดาทับศัพท์)
  const groupOf = (x) => {
    switch (dim) {
      case 'none': return { key: 'all', label: 'รวม' };
      case 'line': return x.s.line_name ? { key: x.s.line_name, label: x.s.line_name } : { key: '', label: BLANK.line, vague: true };
      case 'time': { const k = bucketKey(x.s.work_date, scale); return k ? { key: k, label: bucketLabel(k, scale) } : null; }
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
        const n = String(x.r.prod_orders?.mat_no ?? '').trim();
        return n ? { key: n, label: n } : { key: '', label: BLANK.mat, vague: true };
      }
      default: return null;
    }
  };

  /* ค่าต่อรายการ (ตัวชี้วัดที่รวมได้) */
  const valOf = (x) => {
    switch (card.measure) {
      case 'produced': return sessionTotalCount(x.r);
      case 'shifts': return 1;
      case 'dt_min': return dtRawMin(x.r, nowMs);
      case 'dt_count': return 1;
      case 'ng_qty': return defectQtyAll(x.r);
      case 'ng_count': return 1;
      default: return 0;
    }
  };
  const ratio = m.kind === 'ratio';
  const ratioOf = (ss) => {
    const a = axisOee({ sessions: ss });
    const v = card.measure === 'oee' ? a.value : card.measure === 'oee_a' ? a.a : card.measure === 'oee_p' ? a.p : a.q;
    return r1(v);
  };
  /* ยอดผลิตอ่าน rollup ที่ stamp ตอนปิดกะ ⇒ กะที่ยังไม่ปิดไม่นับ (นับแยกให้จอเขียน) · OEE ก็เช่นกัน */
  const needClosed = ratio || card.measure === 'produced';
  if (card.src === 'session' && needClosed) {
    notes.notClosed = items.filter(x => x.s.oee == null).length;
    items = items.filter(x => x.s.oee != null);
  }
  if (card.src === 'downtime') {
    notes.openDt = items.filter(x => !x.r.ended_at && x.r.duration_min == null).length;
    if (dim === 'dt_type' || dim === 'machine') notes.noMachine = dtTrashStats(items.map(x => x.r), { index: dtIndex }).noMachine;
  }

  /* จัดกลุ่ม */
  const by = new Map();
  for (const x of items) {
    const g = groupOf(x);
    if (!g) continue;
    const cur = by.get(g.key) || { key: g.key, label: g.label, vague: !!g.vague, sum: 0, n: 0, ss: [] };
    cur.n += 1;
    if (ratio) cur.ss.push(x.s); else cur.sum += valOf(x);
    by.set(g.key, cur);
  }
  let rows = [...by.values()].map(g => ({ key: g.key, label: g.label, vague: g.vague, n: g.n,
    value: ratio ? ratioOf(g.ss) : (card.measure === 'dt_min' ? r1(g.sum) : g.sum) }));
  out.total = ratio ? (items.length ? ratioOf(items.map(x => x.s)) : null)
    : (items.length ? (card.measure === 'dt_min' ? r1(rows.reduce((s, x) => s + (x.value || 0), 0)) : rows.reduce((s, x) => s + (x.value || 0), 0)) : null);
  const vague = rows.filter(x => x.vague);
  notes.vague = vague.reduce((s, x) => s + x.n, 0);
  notes.vagueValue = ratio ? 0 : vague.reduce((s, x) => s + (x.value || 0), 0);

  /* เรียง: แกนเวลา = ตามเวลา (เติมแท่งว่างเป็น null) · ไลน์ = ทะเบียน · กะ = เช้า→ดึก · อื่นๆ = มาก→น้อย · ป้ายคลุมเครือไปท้ายเสมอ */
  if (dim === 'time') {
    const have = new Map(rows.map(x => [x.key, x]));
    rows = bucketAxis(from, to, scale).map(k => have.get(k) || { key: k, label: bucketLabel(k, scale), value: ratio ? null : 0, n: 0 });
    return { ...out, rows };
  }
  const known = rows.filter(x => !x.vague);
  if (dim === 'line') {
    const order = sortLineNames(known.map(x => x.key), lines);
    known.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  } else if (dim === 'shift') known.sort((a, b) => CUSTOM_SHIFTS.indexOf(a.key) - CUSTOM_SHIFTS.indexOf(b.key));
  else known.sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  rows = [...known, ...vague];

  /* topN (แท่ง/ตาราง เท่านั้น — พาเรโตยุบหางเอง · ตัวเลขไม่ใช้แถว) */
  const top = Number(card.topN) || 0;
  if (top > 0 && (card.chart === 'bar' || card.chart === 'table') && rows.length > top) {
    out.hidden = rows.length - top;
    rows = rows.slice(0, top);
  }
  return { ...out, rows };
}

/** แถวสำหรับ <ParetoChart> — ไม่รวมป้ายคลุมเครือ (กฎ "อื่นๆ ห้ามขึ้นอันดับ 1") · จอเขียนจำนวนจาก notes.vague */
export function customParetoRows(agg) {
  return classifyAbc((agg?.rows || []).filter(x => !x.vague && x.value > 0).map(x => ({ name: x.label, value: x.value, n: x.n })), (x) => x.value);
}

/** ค่า → ข้อความ (null = ขีด ห้าม 0) */
export function fmtCustom(v, unit) {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  if (unit === '%') return `${Number(v).toFixed(1)}%`;
  return `${Number(v).toLocaleString(undefined, { maximumFractionDigits: 1 })}${unit ? ` ${unit}` : ''}`;
}
