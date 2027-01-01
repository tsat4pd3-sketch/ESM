/* ══ 🛒 suFlow — กฎของสายงานเบิก/จอง Store Usage (2026-12-25 · ปรับ 26/12 คำสั่ง user) ══
   ลูปเดียวกับเบิกชิ้นงาน: ผู้เบิก → สโตร์เตรียมของ (ตัดยอด) → ส่งของ → ผู้รับกดรับ (แจ้งขาดได้) · ไม่มีขั้นหัวหน้าเซ็น
   ใบจองรอบเดือน: หน่วยงานส่งจอง → ไม่เกิน MAX ผ่านเอง / เกินรอผู้ดูแลตัดสิน → รวมสั่งซื้อ → ของเข้าสโตร์ → เข้าลูปเดียวกัน
   · เกิน MAX = ของที่หน่วยงานมีอยู่ + ที่จอง · ตีกลับเฉพาะรายการ รายการอื่นเดินต่อ
   🔴 ตรรกะต้องตรงกับ RPC ใน migration 20261225_su_cart_flow_main.sql — จอแค่บอกล่วงหน้า DB เป็นคนตัดสิน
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

/** จำนวนที่ต้องจ่ายของบรรทัด · ใบจอง = ที่ผ่าน · ใบเบิก = ที่ขอ */
export const dueQty = (kind, l) => (kind === 'booking' ? (isPassed(l) ? n0(l.qty_confirmed) : 0) : n0(l?.qty));
/** ค้างเตรียมของบรรทัด */
export const leftQty = (kind, l) => Math.max(0, dueQty(kind, l) - n0(l?.issued_qty));
/** เตรียมแล้วรอส่ง · ส่งแล้วรอกดรับ */
export const toDeliver = (l) => Math.max(0, n0(l?.issued_qty) - n0(l?.delivered_qty));
export const toReceive = (l) => Math.max(0, n0(l?.delivered_qty) - n0(l?.received_qty) - n0(l?.short_qty));

/** เทียบ MAX: ที่มีอยู่ + ที่จอง (ส่วนที่จ่ายจากบรรทัดนี้ไปแล้วอยู่ใน onHand แล้ว ไม่บวกซ้ำ)
 *  @returns {{ after:number|null, over:number, room:number|null }} over = เกินอยู่เท่าไร (0 = ไม่เกิน) · room = ให้ได้ไม่เกินเท่าไรโดยไม่เกิน MAX (null = ไม่มีเพดาน/ไม่รู้คงเหลือ) */
export function maxCheck({ onHand, max, qty, issued = 0 } = {}) {
  if (onHand == null || !Number.isFinite(Number(onHand))) return { after: null, over: 0, room: null };
  const after = Number(onHand) + n0(qty) - n0(issued);
  if (!(Number(max) > 0)) return { after, over: 0, room: null };
  return { after, over: Math.max(0, after - Number(max)), room: Math.max(0, Math.min(n0(qty), Number(max) - Number(onHand) + n0(issued))) };
}

/* ── ใบเบิก: แถบ 4 ขั้น ─────────────────────────────────────────────────── */
const DOC_STEPS = Object.freeze(['ขอเบิก', 'สโตร์เตรียมของ', 'ส่งของ', 'รับของ']);
const AT = Object.freeze({
  draft: { i: 0, label: 'ร่าง', tone: 'none', wait: 'ผู้เบิก — กดส่ง' },
  rejected: { i: 0, label: 'ตีกลับ', tone: 'bad', wait: 'ผู้เบิก — แก้แล้วส่งใหม่' },
  check: { i: 1, label: 'รอตรวจ MAX', tone: 'warn', wait: 'ผู้ดูแล — ตัดสินรายการที่เกิน MAX' },
  returned: { i: 1, label: 'ตีกลับบางรายการ', tone: 'bad', wait: 'หน่วยงาน — แก้หรือยกเลิกรายการที่ตีกลับ' },
  incoming: { i: 1, label: 'รอของเข้า', tone: 'info', wait: 'สโตร์ — รอของเข้าก่อนเตรียม' },
  prepare: { i: 1, label: 'รอเตรียมของ', tone: 'warn', wait: 'สโตร์ — เตรียมของ' },
  deliver: { i: 2, label: 'รอส่งของ', tone: 'warn', wait: 'สโตร์ — ส่งของ' },
  receive: { i: 3, label: 'รอรับของ', tone: 'info', wait: 'ผู้รับ — กดรับของ' },
  done: { i: 4, label: 'รับของแล้ว', tone: 'good', wait: null },
});

/** ใครทำอะไรกับใบนี้ได้ตอนนี้ (ไม่รวมสิทธิ์ของคน) — ใบเดียวอาจทำได้มากกว่า 1 อย่าง เช่น ส่งบางส่วนแล้ว ยังมีที่ต้องเตรียม */
export function docActs(kind, doc, lines = [], storeOf = () => null) {
  const live = ['approved', 'issued'].includes(doc?.status);
  return {
    prepare: doc?.status === 'approved' && lines.some(l => leftQty(kind, l) > 0 && n0(storeOf(l)) > 0),
    deliver: live && lines.some(l => toDeliver(l) > 0),
    receive: live && lines.some(l => toReceive(l) > 0),
    back: kind === 'request' && doc?.status === 'approved' && !lines.some(l => n0(l.issued_qty) > 0),
    edit: ['draft', 'rejected'].includes(doc?.status),
  };
}

/** ใบนี้อยู่ขั้นไหน — คีย์ใน AT หรือ null = สถานะไม่รู้จัก (ห้ามเดา) */
export function docStage(kind, doc, lines = [], storeOf = () => null) {
  const st = doc?.status;
  if (st === 'draft' || st === 'rejected') return st;
  if (st !== 'approved' && st !== 'issued') return null;
  if (doc.received_at) return 'done';
  const ls = lines.filter(l => n0(l.qty) > 0);
  const a = docActs(kind, doc, ls, storeOf);
  if (a.receive) return 'receive';
  if (a.deliver) return 'deliver';
  if (a.prepare) return 'prepare';
  if (ls.some(l => leftQty(kind, l) > 0)) return 'incoming';
  if (kind === 'booking' && ls.some(l => !l.decision)) return 'check';
  if (kind === 'booking' && ls.some(l => l.decision === 'returned')) return 'returned';
  return st === 'issued' ? 'done' : 'check';
}

/** → props ของ <StepFlow> + ป้ายสถานะ */
export function docFlow(kind, doc, lines, storeOf) {
  const key = docStage(kind, doc, lines, storeOf);
  const a = AT[key];
  const steps = DOC_STEPS.map((label, i) => {
    const s = { n: i + 1, label, state: !a ? 'todo' : i < a.i ? 'done' : i === a.i ? 'current' : 'todo' };
    if (key === 'rejected' && i === 0) { s.state = 'current'; s.tone = 'bad'; s.label = 'ตีกลับ'; }   // ยังรอผู้เบิกแก้ — ห้ามวาด ✓
    return s;
  });
  return { key, steps, waiting: a?.wait || null, known: !!a, label: a?.label || 'สถานะไม่รู้จัก', tone: a?.tone || 'none', at: a?.i ?? -1 };
}

/* ── สถานะรายรายการ (ภาพรวมหน่วยงาน + จองรอบเดือน) ───────────────────────── */
const LINE_STEPS = Object.freeze(['ส่งจองแล้ว', 'ผ่าน MAX', 'สั่งซื้อแล้ว', 'ของเข้าสโตร์', 'สโตร์จ่ายของ', 'รับของ']);
export const LINE_META = Object.freeze({
  draft: { i: 0, label: 'ยังไม่ส่ง', tone: 'none', wait: 'หน่วยงาน — กดส่ง' },
  check: { i: 1, label: 'รอตรวจ MAX', tone: 'warn', wait: 'ผู้ดูแล — ตัดสินรายการที่เกิน MAX' },
  returned: { i: 1, label: 'ตีกลับ', tone: 'bad', wait: 'หน่วยงาน — แก้หรือยกเลิกรายการที่ตีกลับ' },
  buy: { i: 2, label: 'รอสั่งซื้อ', tone: 'warn', wait: 'ผู้ดูแล — สั่งซื้อ' },
  incoming: { i: 3, label: 'รอของเข้า', tone: 'info', wait: 'ของเข้าสโตร์' },
  ready: { i: 4, label: 'รอสโตร์จ่าย', tone: 'warn', wait: 'สโตร์ — เตรียมและส่งของ' },
  receive: { i: 5, label: 'รอกดรับของ', tone: 'info', wait: 'ผู้รับ — กดรับของ' },
  part: { i: 4, label: 'ได้รับบางส่วน', tone: 'warn', wait: 'สโตร์ — จ่ายส่วนที่เหลือ' },
  done: { i: 6, label: 'ได้รับครบแล้ว', tone: 'good' },
  dropped: { i: -1, label: 'ยกเลิกแล้ว', tone: 'none' },
});
/** บรรทัดนี้ถึงไหน · supply = { store, onOrder } ของรายการนั้น · null = ไม่รู้จักสถานะใบ */
export function lineStage(kind, doc, l, supply = {}) {
  const st = doc?.status;
  if (st === 'draft' || st === 'rejected') return 'draft';
  if (st !== 'approved' && st !== 'issued') return null;
  if (l.decision === 'dropped') return 'dropped';
  if (kind === 'booking' && l.decision === 'returned') return 'returned';
  if (kind === 'booking' && !l.decision) return 'check';
  if (toReceive(l) > 0) return 'receive';
  if (toDeliver(l) > 0) return 'ready';
  const left = leftQty(kind, l);
  if (left <= 0) return 'done';
  if (n0(l.received_qty) > 0) return 'part';
  const lack = left - n0(supply.store);
  if (lack <= 0) return 'ready';
  return n0(supply.onOrder) >= lack ? 'incoming' : 'buy';
}
/** แถบ 6 ขั้นของรายการ · notes = ข้อความใต้ขั้น (วันที่) ตามลำดับขั้น */
export function lineSteps(key, notes = []) {
  const m = LINE_META[key];
  return LINE_STEPS.map((label, i) => ({ n: i + 1, label, note: notes[i] || null,
    state: !m || m.i < 0 ? 'todo' : i < m.i ? 'done' : i === m.i ? 'current' : 'todo',
    ...(key === 'returned' && i === 1 ? { state: 'current', tone: 'bad', label: 'ตีกลับ' } : null) }));
}

/** รวม "ของที่ขอไว้" รายรายการ (หน่วยงานเดียว · ใบจอง + ใบเบิก ที่ส่งแล้ว) — ภาพรวม / เลือกของ
 *  want = ขอไว้ · got = กดรับแล้ว · left = ยังต้องได้อีก (ตีกลับ = ไม่นับ) · key = ขั้นที่ช้าที่สุดของรายการนั้น */
const SLOW = ['returned', 'check', 'buy', 'incoming', 'part', 'ready', 'receive', 'done'];
export function itemFlow(docs = [], onOrder = {}) {
  const m = {};
  for (const d of docs) for (const l of d.lines || []) {
    if (!(n0(l.qty) > 0)) continue;
    const key = lineStage(d.kind, d, l, { store: l.su_items?.store_qty, onOrder: onOrder[l.item_id] });
    if (!SLOW.includes(key)) continue;
    const a = (m[l.item_id] ||= { want: 0, got: 0, left: 0, rows: [], key: null, slow: null });
    const want = ['returned', 'check'].includes(key) ? n0(l.qty) : dueQty(d.kind, l);
    a.want += want; a.got += n0(l.received_qty);
    if (key !== 'returned') a.left += Math.max(0, want - n0(l.received_qty) - n0(l.short_qty));
    const row = { d, l, key };
    a.rows.push(row);
    if (a.key == null || SLOW.indexOf(key) < SLOW.indexOf(a.key)) { a.key = key; a.slow = row; }
  }
  return m;
}

/* ── รวมสั่งซื้อของรอบ ─────────────────────────────────────────────────────
   @param {{ month:string, docs:any[], lines:any[], requests?:any[], onOrder?:Record<string,number>, orderLines?:any[] }} p
     docs/lines = ใบจอง "ทุกรอบที่ยังไม่จบ" + ใบของรอบที่เลือก · requests = บรรทัดใบเบิกที่ยังเตรียมไม่ครบ · orderLines = บรรทัดใบสั่งซื้อของรอบนี้ (ทุกสถานะ)
   ต้องสั่งซื้อ = (ค้างจ่ายทุกรอบ + ใบเบิกค้างจ่าย) − สโตร์มี − สั่งแล้วรอรับ · ปัดตามแพ็ก
     🔴 คิดรวมทุกรอบเสมอ: ของในสโตร์กองเดียวกัน — คิดแยกรอบ = 2 รอบอ้างของก้อนเดียวกัน แล้วสั่งไม่พอ/สั่งซ้ำ */
export function combineBookings({ month, docs = [], lines = [], requests = [], onOrder = {}, orderLines = [] } = {}) {
  const docOf = new Map(docs.map(d => [d.id, d]));
  const m = new Map();
  const at = (id, it) => {
    if (!m.has(id)) m.set(id, { item_id: id, it: it || {}, booked: 0, wait: 0, returned: 0, passed: 0, left: 0, otherLeft: 0, lines: [], orders: [], ordered: 0, received: 0, out: 0 });
    return m.get(id);
  };
  const other = {};
  for (const l of lines) {
    const d = docOf.get(l.booking_id);
    if (!d || n0(l.qty) <= 0 || !['approved', 'issued'].includes(d.status)) continue;
    const left = d.status === 'approved' ? leftQty('booking', l) : 0;
    /* 01/01/2027: ของที่ค้างจ่ายเฉพาะรอบอื่น/ใบเบิก ต้องมีแถวด้วย — เดิมไม่มีแถว = ไม่มีใครเห็นว่าต้องสั่งซื้อ */
    if (d.month !== month) { other[l.item_id] = (other[l.item_id] || 0) + left; if (left > 0) at(l.item_id, l.su_items); continue; }
    const a = at(l.item_id, l.su_items);
    if (l.decision !== 'dropped') a.booked += n0(l.qty);
    if (!l.decision) a.wait += n0(l.qty);
    else if (l.decision === 'returned') a.returned += n0(l.qty);
    a.passed += dueQty('booking', l);
    a.left += left;
    a.lines.push({ ...l, doc: d });
  }
  for (const r of requests) {
    const left = leftQty('request', r);
    other[r.item_id] = (other[r.item_id] || 0) + left;
    if (left > 0) at(r.item_id, r.su_items);
  }
  for (const o of orderLines) {
    const a = at(o.item_id, o.su_items);
    a.orders.push(o);
    a.ordered += n0(o.qty) - n0(o.closed_qty);
    a.received += n0(o.received_qty);
    a.out += Math.max(0, n0(o.qty) - n0(o.received_qty) - n0(o.closed_qty));
  }
  return [...m.values()].map(a => {
    a.otherLeft = other[a.item_id] || 0;
    const need = suggestOrderQty({ booked: a.left + a.otherLeft, minQty: 0, stock: a.it.store_qty, onOrder: n0(onOrder[a.item_id]), packQty: a.it.pack_qty });
    return { ...a, onOrder: n0(onOrder[a.item_id]), need };
  }).filter(a => a.lines.length || a.orders.length || a.need == null || a.need > 0);   // แถวจากรอบอื่นที่สโตร์มีพอ = ไม่ต้องโชว์ในรอบนี้
}

/** สถานะสั่งซื้อรายรายการของหน้า รวมสั่งซื้อ (เดิน 5 ขั้น) · plan = จำนวนที่ผู้ดูแลจะสั่งเพิ่ม (ร่างในจอ) */
export const ORDER_META = Object.freeze({
  check: { i: 1, label: 'รอตัดสิน', tone: 'warn', wait: 'ผู้ดูแล — ตัดสินรายการที่เกิน MAX' },
  buy: { i: 2, label: 'รอสั่งซื้อ', tone: 'warn', wait: 'ผู้ดูแล — สั่งซื้อ' },
  incoming: { i: 3, label: 'รอของเข้า', tone: 'info', wait: 'ของเข้าสโตร์' },
  part: { i: 3, label: 'ได้รับบางส่วน', tone: 'warn', wait: 'ของเข้าสโตร์ส่วนที่เหลือ' },
  done: { i: 5, label: 'ได้รับของแล้ว', tone: 'good' },
  back: { i: 1, label: 'ตีกลับแล้ว', tone: 'bad', wait: 'หน่วยงาน — แก้หรือยกเลิกรายการที่ตีกลับ' },
  enough: { i: 5, label: 'สโตร์มีพอ', tone: 'good' },
  unknown: { i: 1, label: 'ไม่รู้ยอดในสโตร์', tone: 'warn', wait: 'ผู้ดูแล — นับยอดสโตร์กลาง' },
});
export function orderStage(a, plan = a?.need) {
  if (n0(plan) > 0) return 'buy';
  if (n0(a?.out) > 0) return n0(a.received) > 0 ? 'part' : 'incoming';
  if (a?.need == null && n0(a?.left) + n0(a?.otherLeft) > 0) return 'unknown';
  if (n0(a?.wait) > 0) return 'check';
  if (n0(a?.received) > 0) return 'done';
  return n0(a?.returned) > 0 && !n0(a?.passed) ? 'back' : 'enough';
}
const ORDER_STEPS = Object.freeze(['หน่วยงานจอง', 'รวมยอด', 'สั่งซื้อ', 'รอของเข้า', 'ได้รับของ']);
export const orderSteps = (key) => { const at = ORDER_META[key]?.i ?? -1; return ORDER_STEPS.map((label, i) => ({ n: i + 1, label, state: i < at ? 'done' : i === at ? 'current' : 'todo' })); };

/* ── ปรับสต๊อก: ยกมา + รับเข้า − ใช้ไป = ยกไป ──────────────────────────────
   @param {{ onHand:number, txns:any[], field?:'cc_delta'|'store_delta' }} p  txns = ความเคลื่อนไหวของรายการนั้น "ตั้งแต่ต้นเดือน"
   · ยอดนำเข้าจากไฟล์ (note ขึ้นต้น IMPORT_NOTE) = ตั้งต้น ไม่ใช่การใช้ ⇒ นับเข้า "ยกมา"
   · ใช้ไป = ที่นับแล้วหายไป + ที่บันทึกใช้ (ติดลบได้ = นับได้มากกว่าในระบบ จอเขียนว่า "นับได้เกิน") */
export const IMPORT_NOTE = 'นำเข้าไฟล์';
export function monthStock({ onHand, txns = [], field = 'cc_delta' } = {}) {
  let received = 0, used = 0, seed = 0;
  for (const t of txns) {
    const d = n0(t[field]);
    if (['count_cc', 'count_store'].includes(t.kind) && String(t.note || '').startsWith(IMPORT_NOTE)) { seed += d; continue; }
    if (field === 'cc_delta' ? ['use', 'count_cc'].includes(t.kind) : ['issue', 'count_store'].includes(t.kind)) used -= d;
    else received += d;
  }
  return { opening: n0(onHand) - received + used, received, used, seed, system: n0(onHand) };
}

/** ของที่สโตร์เตรียม/ส่งแล้วแต่หน่วยงานยังไม่ได้รับ รายสินค้า (ยอดหน่วยงานบวกไปแล้วตั้งแต่ตอนเตรียม) */
export function inTransitByItem(docs = []) {
  const m = {};
  for (const d of docs) for (const l of d.lines || []) {
    const q = n0(l.issued_qty) - n0(l.received_qty) - n0(l.short_qty);
    if (q > 0) m[l.item_id] = (m[l.item_id] || 0) + q;
  }
  return m;
}

/** เตรียมครั้งนี้ได้เท่าไร = น้อยกว่าระหว่างค้างกับของในสโตร์ (ไม่รู้ยอดสโตร์ = 0 ห้ามเดา) */
export const issueNow = (kind, l, store) => Math.max(0, Math.min(leftQty(kind, l), n0(store)));

/** ผู้ดูแล = มี su:store และ (ยังไม่ตั้งรายชื่อเลย หรืออยู่ในรายชื่อ) — ตรงกับ su_is_keeper() */
export const isKeeper = ({ isStore, keepers, uid }) => !!isStore && (!(keepers || []).length || keepers.some(k => k.user_id === uid));
