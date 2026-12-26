import test from 'node:test';
import assert from 'node:assert/strict';
import { maxCheck, docStage, docFlow, docActs, lineStage, lineSteps, orderStage, orderSteps, LINE_META, ORDER_META, itemFlow, monthStock, combineBookings, leftQty, issueNow, isKeeper } from '../suFlow.js';

test('เกิน MAX = ที่มีอยู่ + ที่จอง (user เคาะ 25/12)', () => {
  assert.deepEqual(maxCheck({ onHand: 58, max: 60, qty: 20 }), { after: 78, over: 18, room: 2 });
  assert.equal(maxCheck({ onHand: 40, max: 60, qty: 20 }).over, 0);
  assert.equal(maxCheck({ onHand: 70, max: 60, qty: 5 }).room, 0);
  assert.equal(maxCheck({ onHand: 10, max: 0, qty: 500 }).over, 0, 'MAX 0/ว่าง = ไม่มีเพดาน');
  assert.equal(maxCheck({ onHand: null, max: 60, qty: 5 }).after, null, 'ไม่รู้คงเหลือ ห้ามเดา 0');
  assert.equal(maxCheck({ onHand: 50, max: 60, qty: 40, issued: 30 }).over, 0, 'ของที่จ่ายจากบรรทัดนี้แล้วอยู่ในคงเหลือ ไม่บวกซ้ำ');
});

const L = (o) => ({ item_id: 'g', qty: 20, qty_confirmed: null, decision: null, issued_qty: 0, ...o });
const store = (n) => () => n;
const ok = (o) => L({ decision: 'pass', qty_confirmed: 20, ...o });
test('ใบเบิกเดิน 4 ขั้น: ขอ → เตรียม → ส่ง → รับ (ไม่มีขั้นหัวหน้าเซ็น · 26/12)', () => {
  const d = { status: 'approved' };
  const st = (l, dd = d) => docStage('request', dd, [L(l)], store(50));
  assert.equal(st({}), 'prepare');
  assert.equal(docStage('request', d, [L()], store(0)), 'incoming');
  assert.equal(st({ issued_qty: 20 }), 'deliver');
  assert.equal(st({ issued_qty: 20, delivered_qty: 20 }, { status: 'issued' }), 'receive');
  assert.equal(st({ issued_qty: 20, delivered_qty: 20, received_qty: 15, short_qty: 5 }, { status: 'issued', received_at: 'x' }), 'done');
  assert.equal(docFlow('request', d, [L()], store(50)).steps.length, 4);
  assert.equal(docFlow('request', { status: 'rejected' }, []).steps[0].tone, 'bad');
  assert.equal(docFlow('request', { status: 'rejected' }, []).steps[0].state, 'current', 'ตีกลับ = ยังรอผู้เบิกแก้ ห้ามวาด ✓');
  assert.equal(docFlow('request', { status: 'in_review' }, []).known, false, 'ขั้นเซ็นเลิกใช้แล้ว = ไม่รู้จัก ห้ามเดา');
});
test('ใบเดียวทำได้มากกว่า 1 อย่าง: ส่งบางส่วนแล้ว ยังเตรียมที่เหลือได้', () => {
  const a = docActs('request', { status: 'approved' }, [L({ issued_qty: 5, delivered_qty: 5 })], store(50));
  assert.deepEqual(a, { prepare: true, deliver: false, receive: true, back: false, edit: false });
  assert.equal(docActs('request', { status: 'approved' }, [L()], store(0)).back, true);
  assert.equal(docActs('booking', { status: 'approved' }, [L({ decision: 'returned' })], store(50)).prepare, false);
});
test('สถานะรายรายการของใบจอง + แถบ 6 ขั้น', () => {
  const d = { status: 'approved' };
  const st = (l, s) => lineStage('booking', d, l, s);
  assert.equal(lineStage('booking', { status: 'draft' }, L()), 'draft');
  assert.equal(st(L()), 'check');
  assert.equal(st(L({ decision: 'returned' })), 'returned');
  assert.equal(st(ok(), { store: 5, onOrder: 0 }), 'buy');
  assert.equal(st(ok(), { store: 5, onOrder: 15 }), 'incoming');
  assert.equal(st(ok(), { store: 20, onOrder: 0 }), 'ready');
  assert.equal(st(ok({ issued_qty: 5, delivered_qty: 5 }), {}), 'receive');
  assert.equal(st(ok({ issued_qty: 5, delivered_qty: 5, received_qty: 5 }), {}), 'part');
  assert.equal(st(ok({ issued_qty: 20, delivered_qty: 20, received_qty: 18, short_qty: 2 }), {}), 'done');
  assert.equal(lineStage('booking', { status: 'in_review' }, L()), null);
  assert.deepEqual(lineSteps('incoming').map(s => s.state), ['done', 'done', 'done', 'current', 'todo', 'todo']);
  assert.equal(lineSteps('returned')[1].tone, 'bad');
  for (const [k, m] of [...Object.entries(LINE_META), ...Object.entries(ORDER_META)]) assert.equal(!!m.wait, !['done', 'dropped', 'enough'].includes(k), `${k}: แถบขั้นต้องบอกว่ารอใคร (ไม่บอก = จอเขียนว่าไม่มีใครต้องทำต่อ)`);
  assert.equal(lineSteps('done').every(s => s.state === 'done'), true);
});
test('ของที่ขอไว้รายรายการ: รวมหลายใบ · ยึดขั้นที่ช้าที่สุด · ร่าง/ตีกลับไม่นับค้าง', () => {
  const g = (o) => ({ item_id: 'g', qty: 20, su_items: { store_qty: 0 }, ...o });
  const a = itemFlow([
    { kind: 'booking', status: 'approved', lines: [g({ decision: 'pass', qty_confirmed: 20 })] },
    { kind: 'request', status: 'issued', lines: [g({ qty: 5, issued_qty: 5, delivered_qty: 5, received_qty: 3, short_qty: 2 })] },
    { kind: 'request', status: 'draft', lines: [g({ qty: 99 })] },
    { kind: 'booking', status: 'approved', lines: [g({ item_id: 'h', decision: 'returned' })] },
  ], { g: 20 });
  assert.deepEqual([a.g.want, a.g.got, a.g.left, a.g.key], [25, 3, 20, 'incoming']);
  assert.deepEqual([a.h.want, a.h.left, a.h.key], [20, 0, 'returned']);
});
test('สถานะสั่งซื้อ: รอสั่งซื้อ → รอของเข้า → ได้รับบางส่วน → ได้รับของแล้ว', () => {
  assert.equal(orderStage({ need: 10 }), 'buy');
  assert.equal(orderStage({ need: 10, out: 5 }, 0), 'incoming', 'ผู้ดูแลตั้งจำนวนสั่ง 0 = ไม่รอสั่ง');
  assert.equal(orderStage({ need: 0, out: 5, received: 5 }), 'part');
  assert.equal(orderStage({ need: 0, out: 0, received: 5 }), 'done');
  assert.equal(orderStage({ need: 0, wait: 3 }), 'check');
  assert.equal(orderStage({ need: null, left: 3 }), 'unknown');
  assert.equal(orderStage({ need: 0, returned: 30, passed: 0 }), 'back', 'ตีกลับหมด ≠ สโตร์มีพอ');
  assert.equal(orderStage({ need: 0, returned: 30, passed: 5 }), 'enough');
  assert.deepEqual(orderSteps('incoming').map(s => s.state), ['done', 'done', 'done', 'current', 'todo']);
});
test('ปรับสต๊อก: ยกมา + รับเข้า − ใช้ไป = ยอดในระบบ · ยอดนำเข้าไฟล์ = ตั้งต้น', () => {
  const t = [{ kind: 'issue', cc_delta: 50 }, { kind: 'count_cc', cc_delta: -30, note: 'ปรับสต๊อก' }, { kind: 'short', cc_delta: -2 }];
  assert.deepEqual(monthStock({ onHand: 38, txns: t }), { opening: 20, received: 48, used: 30, seed: 0, system: 38 });
  assert.equal(monthStock({ onHand: 38, txns: [{ kind: 'count_cc', cc_delta: 38, note: 'นำเข้าไฟล์ a.xlsx' }] }).opening, 38);
  const s = monthStock({ onHand: 60, field: 'store_delta', txns: [{ kind: 'receive', store_delta: 100 }, { kind: 'issue', store_delta: -50 }] });
  assert.equal(s.opening, 10); assert.equal(s.received, 100); assert.equal(s.used, 50);
});

test('รวมยอด: หักของสโตร์ ปัดตามแพ็ก แยกตามหน่วยงาน', () => {
  const docs = [{ id: 'a', month: 'M', status: 'approved' }, { id: 'b', month: 'M', status: 'approved' }, { id: 'c', month: 'M', status: 'approved' }, { id: 'o', month: 'X', status: 'approved' }];
  const it = { store_qty: 10, pack_qty: 20 };
  const lines = [
    L({ booking_id: 'a', qty: 40, decision: 'pass', qty_confirmed: 40, su_items: it }),
    L({ booking_id: 'b', qty: 35, decision: 'reduced', qty_confirmed: 25, issued_qty: 5, su_items: it }),
    L({ booking_id: 'c', qty: 99, su_items: it }),
  ];
  const [r] = combineBookings({ month: 'M', docs, lines });
  assert.equal(r.booked, 174); assert.equal(r.wait, 99); assert.equal(r.passed, 65); assert.equal(r.left, 60);
  assert.equal(r.need, 60, '60 ค้าง − 10 ในสโตร์ = 50 → ปัดเป็น 60');
  assert.equal(r.lines.length, 3);
  // สั่งไปแล้ว 60 = ไม่ต้องสั่งซ้ำ
  assert.equal(combineBookings({ month: 'M', docs, lines, onOrder: { g: 60 } })[0].need, 0);
  // รอบอื่น + เบิกด่วนกินของสโตร์กองเดียวกัน
  const more = [...lines, L({ booking_id: 'o', qty: 30, decision: 'pass', qty_confirmed: 30, su_items: it })];
  const [x] = combineBookings({ month: 'M', docs, lines: more, requests: [L({ qty: 10 })] });
  assert.equal(x.otherLeft, 40); assert.equal(x.need, 100);
  assert.equal(combineBookings({ month: 'M', docs, lines: lines.map(l => ({ ...l, su_items: { store_qty: null } })) })[0].need, null, 'ไม่รู้ยอดสโตร์ = null');
});

test('รวมยอด: รายการที่ผู้ดูแลเพิ่มเอง + ยอดสั่ง/รับ/เลิกรอ', () => {
  const orderLines = [{ item_id: 'z', qty: 100, received_qty: 40, closed_qty: 60, su_items: { store_qty: 40 } }, { item_id: 'g', qty: 60, received_qty: 20, closed_qty: 0, su_items: { store_qty: 0 } }];
  const rows = combineBookings({ month: 'M', orderLines, onOrder: { g: 40 } });
  const z = rows.find(r => r.item_id === 'z'), g = rows.find(r => r.item_id === 'g');
  assert.equal(z.out, 0); assert.equal(z.ordered, 40); assert.equal(orderStage(z), 'done');
  assert.equal(g.out, 40); assert.equal(orderStage(g), 'part');
});

test('จ่ายบางส่วน + ผู้ดูแล', () => {
  const l = L({ decision: 'pass', qty_confirmed: 50, issued_qty: 10 });
  assert.equal(leftQty('booking', l), 40);
  assert.equal(issueNow('booking', l, 15), 15);
  assert.equal(issueNow('booking', l, null), 0);
  assert.equal(leftQty('booking', L({ decision: 'returned' })), 0);
  assert.equal(isKeeper({ isStore: true, keepers: [], uid: 'a' }), true);
  assert.equal(isKeeper({ isStore: true, keepers: [{ user_id: 'b' }], uid: 'a' }), false);
  assert.equal(isKeeper({ isStore: false, keepers: [], uid: 'a' }), false);
});
