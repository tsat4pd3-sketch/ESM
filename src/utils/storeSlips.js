/* 🏬 ใบงานของสโตร์ทุกชนิด → แถวรูปเดียวกัน (2026-12-27 · user "Store หน้าต่างมันซับซ้อน" → เคาะเมนู Store เดียว)
   ตาราง "ทุกใบ" ของแท็บ รับเข้า / จ่ายออก และ "งานค้างวันนี้" อ่านจากไฟล์นี้ที่เดียว
   · ฟังก์ชันล้วน ไม่ยิง DB ไม่อ่านนาฬิกาเอง (`now` ส่งเข้ามา)
   · กฎเดิมทั้งหมด: สโตร์ตามเลขพาร์ท `storeOfMat` · ขั้นใบวัตถุดิบ `rawStage` · รวมใบรอรับ `groupReceipts`
     เกณฑ์รอนาน `callTone` (15/30 นาที) · ห้ามตั้งเกณฑ์ใหม่ที่นี่
   · ไม่รู้เวลา = `min: null` และไม่ถือว่ารอนาน (ไม่รู้ ≠ เลยกำหนด) */
import { storeOfMat } from './storeOps.js';
import { rawStage } from './rawWithdrawStage.js';
import { callTone } from './storeTvBoard.js';
import { DEFAULT_STALE_MIN, groupReceipts } from './stockReceipts.js';
import { getRoundStatus } from './deliveryRounds.js';

/** ตู้ตามเลขพาร์ท → สโตร์ในช่องเลือก · FG/เลขอื่นไม่มีสโตร์ของตัวเอง ⇒ เห็นเฉพาะ "ทุกสโตร์" */
const UNIT_OF_CABINET = { raw: 'raw', child: 'semi', ext: 'pur' };
export const unitOfMat = (mat) => UNIT_OF_CABINET[storeOfMat(mat)] || null;

export const SLIP_KIND = {
  wip: 'เติมไลน์', raw: 'วัตถุดิบของใบล็อต', round: 'รอบส่ง', plating: 'ส่งชุบ',
  receipt: 'รับจากผลิต', lot: 'ใบล็อต', buy: 'จัดซื้อ', plating_in: 'รับกลับจากชุบ',
};
/** ขั้นตอนที่โชว์ในป๊อปอัป · ขั้นที่ทำอยู่ = `step` ของแถว (นับจาก 0 · เท่าความยาว = จบแล้ว) */
export const SLIP_STEPS = {
  wip: ['เตรียมของ', 'ส่งถึงไลน์', 'ไลน์รับ'], raw: ['เตรียมของ', 'ส่งถึงไลน์', 'ไลน์รับ'],
  round: ['ส่งถึงไลน์', 'ไลน์รับ'], plating: ['ส่งไปร้านชุบ', 'รับกลับ'], plating_in: ['ส่งไปร้านชุบ', 'รับกลับ'],
  receipt: ['ไลน์ปิดใบผลิต', 'สโตร์นับและรับ'], lot: ['ไลน์ผลิต', 'สโตร์รับเข้า'], buy: ['สั่งซื้อ', 'รับเข้าสโตร์'],
};

const minsSince = (iso, now) => {
  const t = Date.parse(iso ?? '');
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 60000)) : null;
};
const slip = (kind, r, o, now) => {
  const min = minsSince(o.at, now);
  return { key: `${kind}:${o.id ?? r.id}`, kind, src: r, unit: unitOfMat(o.mat), late: false, ...o, at: o.at || null, min };
};
const CALL_STEP = { pending: 0, preparing: 1, delivered: 2, done: 3 };
const CALL_LABEL = { pending: 'รอเตรียม', preparing: 'รอส่ง', delivered: 'รอไลน์รับ', done: 'ไลน์รับแล้ว' };
const CALL_TONE = { pending: 'amber', preparing: 'blue', delivered: 'green', done: 'green' };
/* เริ่มนับเวลารอเฉพาะช่วงที่สโตร์ยังต้องลงมือ — ส่งแล้วรอไลน์รับ = งานฝั่งไลน์ */
const callLate = (s) => ({ ...s, late: s.step < 2 && callTone(s.min) === 'bad' });

/* ใบที่เดิมอยู่ตู้ FG/รอบส่ง ของ Store Semi ⇒ เลือก SEMI แล้วต้องยังเห็น */
const outUnit = (mat) => (storeOfMat(mat) === 'fg' ? 'semi' : unitOfMat(mat));
const LATE_ROUND = '🔴 ค้างส่ง';
/** รอบส่งตามเวลา → แถวสำหรับ `outSlips({ rounds })` · สถานะจาก `getRoundStatus` ที่เดียวกับบอร์ดคัมบัง */
export function roundRows(rounds, deliveries, workDate, now, qtyOf = () => null, word = 'รอบ') {
  const keyOf = (r) => `${r.line_name}|${r.shift}|${r.round_no}`;
  const done = Object.fromEntries((deliveries || []).map(d => [keyOf(d), d]));
  const sent = new Set(Object.keys(done));
  return (rounds || []).map(r => {
    const st = getRoundStatus(r, sent, done, workDate, now), late = st.label === LATE_ROUND, ok = sent.has(keyOf(r));
    return { id: r.id, src: r, name: `${word} ${r.round_no}`, line: r.line_name, qty: qtyOf(r), sent: ok, received: !!done[keyOf(r)]?.received_status,
      status: st.label.replace(/^[^\u0E00-\u0E7F]+/, ''), late, tone: ok ? 'green' : late ? 'red' : 'amber' };
  });
}

export function outSlips({ wips = [], raws = [], lots = [], rounds = [], plating = [] } = {}, now = 0) {
  const lotById = new Map((lots || []).map(l => [l.id, l]));
  return [
    ...(wips || []).filter(w => CALL_STEP[w.status] !== undefined).map(w => callLate(slip('wip', w, {
      mat: w.mat_no, name: w.part_name || w.point_name || '', qty: w.request_qty, uom: w.uom, place: w.line_name, at: w.requested_at, unit: outUnit(w.mat_no),
      step: CALL_STEP[w.status], status: CALL_LABEL[w.status], tone: CALL_TONE[w.status] }, now))),
    ...(raws || []).filter(r => CALL_STEP[rawStage(r)] !== undefined).map(r => { const st = rawStage(r); return callLate(slip('raw', r, {
      mat: r.raw_mat_no, name: r.part_name || '', qty: r.qty, place: lotById.get(r.lot_request_id)?.source_line || '', at: r.created_at,
      step: CALL_STEP[st], status: CALL_LABEL[st], tone: CALL_TONE[st] }, now)); }),
    /* รอบส่ง: แถวจาก `roundRows()` */
    ...(rounds || []).map(r => slip('round', r.src, { id: r.id, mat: '', name: r.name, qty: r.qty, uom: 'การ์ด', place: r.line, at: null,
      step: r.received ? 2 : r.sent ? 1 : 0, status: r.status, tone: r.tone, late: !!r.late, unit: 'semi' }, now)),
    ...(plating || []).map(p => slip('plating', p, { mat: p.before_mat, name: p.part_name || '', qty: p.qty_sent, place: p.vendor, at: p.sent_at,
      step: 1, status: 'อยู่ที่ร้านชุบ', tone: 'blue', unit: 'edp' }, now)),
  ];
}

export function inSlips({ receipts = [], lots = [], buys = [], plating = [] } = {}, now = 0, { staleOf = () => DEFAULT_STALE_MIN } = {}) {
  return [
    ...groupReceipts(receipts).map(g => { const s = slip('receipt', g, { id: g.key, mat: g.mat_no, name: g.part_name, qty: g.expected,
      place: g.source_line, at: g.oldestAt, slips: g.count, step: 1, status: 'รอรับ', tone: 'amber' }, now);
      return { ...s, late: s.min != null && s.min > (staleOf(g.dest_line_name) || DEFAULT_STALE_MIN) }; }),
    /* ใบ "รอปล่อยเข้าไลน์" ไม่ใช่งานรับเข้าของสโตร์ (08/12 คำสั่ง user) */
    ...(lots || []).filter(l => l.status === 'producing' || l.status === 'done').map(l => slip('lot', l, { mat: l.child_mat_no, name: l.part_name || '',
      qty: l.lot_qty, place: l.source_line || '', at: l.created_at, step: l.status === 'done' ? 2 : 1,
      status: l.status === 'done' ? 'รับเข้าแล้ว' : 'อยู่ที่ไลน์ผลิต', tone: l.status === 'done' ? 'green' : 'blue' }, now)),
    /* จัดซื้อ = 1 แถวต่อพาร์ท×สถานะ (วิว v_purchase_open_summary) */
    ...(buys || []).filter(g => g.status !== 'cancelled').map(g => slip('buy', g, { id: `${g.mat_no}|${g.status}`, mat: g.mat_no, name: g.part_name || '',
      qty: g.total_qty, place: g.supplier || '', at: g.first_at || null, slips: g.slips, step: g.status === 'received' ? 2 : g.status === 'ordered' ? 1 : 0,
      status: g.status === 'received' ? 'รับเข้าแล้ว' : g.status === 'ordered' ? 'รอของเข้า' : 'รอสั่งซื้อ',
      tone: g.status === 'received' ? 'green' : g.status === 'ordered' ? 'blue' : 'amber' }, now)),
    ...(plating || []).map(p => slip('plating_in', p, { mat: p.after_mat, name: p.part_name || '', place: p.vendor, at: p.sent_at,
      qty: Math.max(0, (Number(p.qty_sent) || 0) - (Number(p.qty_received) || 0) - (Number(p.qty_written_off) || 0)),
      step: 1, status: 'รอรับกลับ', tone: 'blue', unit: 'edp' }, now)),
  ];
}

/* 🧭 30/12 ตาราง Step ของแท็บ รับเข้า/จ่ายออก — ใบทุกชนิดเดินบน 3 ขั้นเดียวกัน (UI §6.79)
   ขั้น 0–1 ของจ่ายออก และขั้น 2 ของรับเข้า = งานที่คนสโตร์กดได้เอง · ที่เหลือรอฝ่ายอื่น */
export const STEP_COLS = {
  in: [{ key: 'order', label: 'สั่งซื้อ', who: 'จัดซื้อ' }, { key: 'wait', label: 'รอของมา', who: 'ผู้ขาย / ไลน์ / ร้านชุบ' }, { key: 'count', label: 'นับและรับ', who: 'สโตร์' }],
  out: [{ key: 'prep', label: 'เตรียมของ', who: 'สโตร์' }, { key: 'send', label: 'ส่งถึงไลน์', who: 'สโตร์' }, { key: 'take', label: 'ไลน์รับ', who: 'ไลน์' }],
};
const STEP_AT = { wip: [0, 1, 2, 3], raw: [0, 1, 2, 3], round: [1, 2, 3], plating: [2, 2, 3], receipt: [2, 2, 3], lot: [1, 1, 3], buy: [0, 1, 3], plating_in: [1, 1, 3] };
/** ใบนี้อยู่คอลัมน์ไหนของตาราง Step · 3 = จบแล้ว */
export const stepAt = (s) => STEP_AT[s.kind][s.step] ?? 3;
export const slipOpen = (s) => stepAt(s) < 3;
/** ขั้นที่ใบชนิดนี้ไม่มี (ไม่ได้ข้าม) — เช่น ของที่ผลิตเองไม่มีขั้นสั่งซื้อ */
export const stepSkip = (s) => (s.kind === 'round' || s.kind === 'receipt' || s.kind === 'lot' || s.kind === 'plating_in' ? [0] : []);
/** ค้างเกิน 30 วัน = แดงทุกชนิดใบ (นอกจากเกณฑ์รอนานเดิมของแต่ละชนิด) · ไม่รู้เวลา = ไม่แดง */
export const LONG_WAIT_MIN = 30 * 1440;
export const slipBad = (s) => !!s.late || (s.min != null && s.min >= LONG_WAIT_MIN);
export const inUnit = (s, unit) => !unit || s.unit === unit;
/** เลยกำหนดก่อน แล้วรอนานสุดก่อน · ไม่รู้เวลาต่อท้าย */
export const bySlipOrder = (a, b) => (b.late - a.late) || (a.min == null ? (b.min == null ? 0 : 1) : b.min == null ? -1 : b.min - a.min);
