/* ══ 🛒 suFlow — กฎของสายงานจอง/เบิก Store Usage (2026-12-25 · คำสั่ง user) ══
   ส่งจอง → หัวหน้าอนุมัติ → ผู้ดูแลตรวจ MAX → รวมยอดสั่งซื้อ → รับเข้าสโตร์ → จ่ายของ → หน่วยงานรับของ
   · เคาะแล้ว: เกิน MAX = ของที่หน่วยงานมีอยู่ + ที่จอง · ตีกลับเฉพาะรายการ รายการอื่นเดินต่อ
   🔴 ตรรกะต้องตรงกับ RPC `su_decide_lines` / `su_issue_lines` / `su_settle_booking` (migration 20261225) — จอแค่บอกล่วงหน้า DB เป็นคนตัดสิน
   ฟังก์ชันล้วน (เทส: __tests__/suFlow.test.mjs) · 📄 docs/modules/store-usage.md */
import { suggestOrderQty } from './storeUsage.js';

const n0 = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** ผลตัดสินรายบรรทัด (`su_booking_lines.decision` · null = ยังไม่ตัดสิน) */
export const DECISION_META = Object.freeze({
  pass: { label: 'ผ่าน', tone: 'good' },
  reduced: { label: 'ลดจำนวน', tone: 'warn' },
  over_ok: { label: 'ให้เกิน MAX', tone: 'warn' },
  returned: { label: 'ตีกลับ', tone: 'bad' },
  dropped: { label: 'ยกเลิกแล้ว', tone: 'none' },
});
const PASSED = ['pass', 'reduced', 'over_ok'];
export const isPassed = (l) => PASSED.includes(l?.decision);

/** จำนวนที่ต้องจ่ายของบรรทัด · ใบจอง = ที่ผู้ดูแลให้ผ่าน · ใบเบิก = ที่ขอ */
export const dueQty = (kind, l) => (kind === 'booking' ? (isPassed(l) ? n0(l.qty_confirmed) : 0) : n0(l?.qty));
/** ค้างจ่ายของบรรทัด */
export const leftQty = (kind, l) => Math.max(0, dueQty(kind, l) - n0(l?.issued_qty));

/** เทียบ MAX: ที่มีอยู่ + ที่จอง (ส่วนที่จ่ายจากบรรทัดนี้ไปแล้วอยู่ใน onHand แล้ว ไม่บวกซ้ำ)
 *  @returns {{ after:number|null, over:number, room:number|null }} over = เกินอยู่เท่าไร (0 = ไม่เกิน) · room = ให้ได้ไม่เกินเท่าไรโดยไม่เกิน MAX (null = ไม่มีเพดาน/ไม่รู้คงเหลือ) */
export function maxCheck({ onHand, max, qty, issued = 0 } = {}) {
  if (onHand == null || !Number.isFinite(Number(onHand))) return { after: null, over: 0, room: null };
  const after = Number(onHand) + n0(qty) - n0(issued);
  if (!(Number(max) > 0)) return { after, over: 0, room: null };
  return { after, over: Math.max(0, after - Number(max)), room: Math.max(0, Math.min(n0(qty), Number(max) - Number(onHand) + n0(issued))) };
}

/* ── แถบขั้น ─────────────────────────────────────────────────────────── */
const STEPS = Object.freeze({
  booking: ['ส่งจอง', 'หัวหน้าอนุมัติ', 'ผู้ดูแลตรวจ MAX', 'รวมยอดสั่งซื้อ', 'รับเข้าสโตร์', 'จ่ายของ', 'หน่วยงานรับของ'],
  request: ['ส่งเบิก', 'หัวหน้าอนุมัติ', 'ผู้ดูแลตรวจ MAX', 'รวมยอดสั่งซื้อ', 'รับเข้าสโตร์', 'จ่ายของ', 'หน่วยงานรับของ'],
});
const SKIP_REQUEST = [2, 3, 4];   // เบิกด่วน = หยิบจากของที่สโตร์มี ไม่รวมยอดสั่งซื้อ
/** ป้ายสถานะ + คนที่ต้องทำต่อ ตามขั้น */
const AT = Object.freeze({
  draft: { i: 0, label: 'ร่าง', tone: 'none', wait: 'หน่วยงาน — กดยืนยันส่ง' },
  sign: { i: 1, label: 'รออนุมัติ', tone: 'warn', wait: 'หัวหน้า — อนุมัติใบ' },
  rejected: { i: 1, label: 'ตีกลับทั้งใบ', tone: 'bad', wait: 'หน่วยงาน — แก้แล้วส่งใหม่' },
  check: { i: 2, label: 'รอตรวจ MAX', tone: 'warn', wait: 'ผู้ดูแล — ตัดสินรายการ' },
  returned: { i: 2, label: 'ตีกลับบางรายการ', tone: 'bad', wait: 'หน่วยงาน — แก้หรือยกเลิกรายการที่ตีกลับ' },
  buy: { i: 3, label: 'รอสั่งซื้อ', tone: 'warn', wait: 'ผู้ดูแล — เปิดสั่งซื้อ' },
  incoming: { i: 4, label: 'รอของเข้า', tone: 'info', wait: 'ผู้ดูแล — รับของเข้าสโตร์' },
  issue: { i: 5, label: 'รอจ่าย', tone: 'warn', wait: 'ผู้ดูแล — จ่ายของ' },
  partial: { i: 5, label: 'จ่ายบางส่วน', tone: 'warn', wait: 'ผู้ดูแล — จ่ายส่วนที่ค้าง' },
  receive: { i: 6, label: 'รอกดรับของ', tone: 'info', wait: 'หน่วยงาน — ยืนยันรับของ' },
  done: { i: 7, label: 'รับของแล้ว', tone: 'good', wait: null },
});

/** ใบนี้อยู่ขั้นไหน — คืนคีย์ใน AT หรือ null = สถานะไม่รู้จัก (ห้ามเดา)
 *  @param {(itemId:string)=>{ store:number|null, onOrder:number }} supply  ของในสโตร์/ค้างรับของรายการ */
export function docStage(kind, doc, lines = [], supply = () => ({ store: null, onOrder: 0 })) {
  const st = doc?.status;
  if (st === 'draft') return 'draft';
  if (st === 'in_review') return 'sign';
  if (st === 'rejected') return 'rejected';
  if (st === 'issued') return doc.received_at ? 'done' : 'receive';
  if (st !== 'approved') return null;
  const ls = lines.filter(l => n0(l.qty) > 0);
  if (kind === 'booking') {
    if (ls.some(l => l.decision === 'returned')) return 'returned';
    if (!ls.length || ls.some(l => !l.decision)) return 'check';
  }
  const left = ls.filter(l => leftQty(kind, l) > 0);
  const some = ls.some(l => n0(l.issued_qty) > 0);
  if (kind === 'request') return some ? 'partial' : 'issue';
  let worst = 'issue';
  for (const l of left) {
    const s = supply(l.item_id) || {};
    const lack = leftQty(kind, l) - n0(s.store);
    if (lack <= 0) continue;
    if (n0(s.onOrder) < lack) return 'buy';
    worst = 'incoming';
  }
  return worst === 'issue' && some ? 'partial' : worst;
}

/** → props ของ <StepFlow> + ป้ายสถานะ */
export function docFlow(kind, doc, lines, supply) {
  const key = docStage(kind, doc, lines, supply);
  const a = AT[key];
  const names = STEPS[kind] || STEPS.booking;
  const bad = key === 'rejected' || key === 'returned';
  const steps = names.map((label, i) => {
    const s = { n: i + 1, label, state: !a ? 'todo' : i < a.i ? 'done' : i === a.i ? 'current' : 'todo' };
    if (kind === 'request' && SKIP_REQUEST.includes(i)) s.state = 'skipped';
    if (bad && i === a.i) { s.state = 'done'; s.tone = 'bad'; s.label = key === 'returned' ? 'ตีกลับบางรายการ' : 'ตีกลับ'; }
    return s;
  });
  return { key, steps, waiting: a?.wait || null, known: !!a, label: a?.label || 'สถานะไม่รู้จัก', tone: a?.tone || 'none', at: a?.i ?? -1 };
}

/* ── รวมยอดจองของรอบ ─────────────────────────────────────────────────────
   @param {{ month:string, docs:any[], lines:any[], requests?:any[], onOrder?:Record<string,number> }} p
     docs/lines = ใบจอง "ทุกรอบที่ยังไม่จบ" + ใบของรอบที่เลือก · requests = บรรทัดใบเบิกด่วนที่อนุมัติแล้วยังจ่ายไม่ครบ
   ต้องสั่งซื้อ = (ค้างจ่ายทุกรอบ + ใบเบิกด่วนค้างจ่าย) − สโตร์มี − สั่งแล้วรอรับ · ปัดตามแพ็ก
     🔴 คิดรวมทุกรอบเสมอ: ของในสโตร์กองเดียวกัน — คิดแยกรอบ = 2 รอบอ้างของก้อนเดียวกัน แล้วสั่งไม่พอ/สั่งซ้ำ */
export function combineBookings({ month, docs = [], lines = [], requests = [], onOrder = {} } = {}) {
  const docOf = new Map(docs.map(d => [d.id, d]));
  const m = new Map();
  const at = (id, it) => {
    if (!m.has(id)) m.set(id, { item_id: id, it: it || {}, booked: 0, sign: 0, wait: 0, returned: 0, passed: 0, left: 0, otherLeft: 0, lines: [] });
    return m.get(id);
  };
  for (const l of lines) {
    const d = docOf.get(l.booking_id);
    if (!d || n0(l.qty) <= 0 || !['in_review', 'approved', 'issued'].includes(d.status)) continue;
    const a = at(l.item_id, l.su_items);
    const left = d.status === 'approved' ? leftQty('booking', l) : 0;
    if (d.month !== month) { a.otherLeft += left; continue; }
    a.booked += n0(l.qty);
    if (d.status === 'in_review') a.sign += n0(l.qty);
    else if (!l.decision) a.wait += n0(l.qty);
    else if (l.decision === 'returned') a.returned += n0(l.qty);
    a.passed += dueQty('booking', l);
    a.left += left;
    a.lines.push({ ...l, doc: d });
  }
  for (const r of requests) if (m.has(r.item_id)) m.get(r.item_id).otherLeft += leftQty('request', r);
  return [...m.values()].filter(a => a.lines.length).map(a => {
    const need = suggestOrderQty({ booked: a.left + a.otherLeft, minQty: 0, stock: a.it.store_qty, onOrder: n0(onOrder[a.item_id]), packQty: a.it.pack_qty });
    return { ...a, onOrder: n0(onOrder[a.item_id]), need };
  });
}

/** จ่ายครั้งนี้ได้เท่าไร = น้อยกว่าระหว่างค้างจ่ายกับของในสโตร์ (ไม่รู้ยอดสโตร์ = 0 ห้ามเดา) */
export const issueNow = (kind, l, store) => Math.max(0, Math.min(leftQty(kind, l), n0(store)));

/** ผู้ดูแล = มี su:store และ (ยังไม่ตั้งรายชื่อเลย หรืออยู่ในรายชื่อ) — ตรงกับ su_is_keeper() */
export const isKeeper = ({ isStore, keepers, uid }) => !!isStore && (!(keepers || []).length || keepers.some(k => k.user_id === uid));
