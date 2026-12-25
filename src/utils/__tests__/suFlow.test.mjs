import test from 'node:test';
import assert from 'node:assert/strict';
import { maxCheck, docStage, docFlow, combineBookings, leftQty, issueNow, isKeeper } from '../suFlow.js';

test('เกิน MAX = ที่มีอยู่ + ที่จอง (user เคาะ 25/12)', () => {
  assert.deepEqual(maxCheck({ onHand: 58, max: 60, qty: 20 }), { after: 78, over: 18, room: 2 });
  assert.equal(maxCheck({ onHand: 40, max: 60, qty: 20 }).over, 0);
  assert.equal(maxCheck({ onHand: 70, max: 60, qty: 5 }).room, 0);
  assert.equal(maxCheck({ onHand: 10, max: 0, qty: 500 }).over, 0, 'MAX 0/ว่าง = ไม่มีเพดาน');
  assert.equal(maxCheck({ onHand: null, max: 60, qty: 5 }).after, null, 'ไม่รู้คงเหลือ ห้ามเดา 0');
  assert.equal(maxCheck({ onHand: 50, max: 60, qty: 40, issued: 30 }).over, 0, 'ของที่จ่ายจากบรรทัดนี้แล้วอยู่ในคงเหลือ ไม่บวกซ้ำ');
});

const L = (o) => ({ item_id: 'g', qty: 20, qty_confirmed: null, decision: null, issued_qty: 0, ...o });
const sup = (store, onOrder) => () => ({ store, onOrder });
test('ใบจองเดินครบ 7 ขั้น', () => {
  const d = { status: 'approved' };
  assert.equal(docStage('booking', { status: 'in_review' }, []), 'sign');
  assert.equal(docStage('booking', d, [L()]), 'check');
  const ok = L({ decision: 'pass', qty_confirmed: 20 });
  assert.equal(docStage('booking', d, [ok, L({ decision: 'returned' })], sup(99, 0)), 'returned');
  assert.equal(docStage('booking', d, [ok], sup(5, 0)), 'buy');
  assert.equal(docStage('booking', d, [ok], sup(5, 15)), 'incoming');
  assert.equal(docStage('booking', d, [ok], sup(20, 0)), 'issue');
  assert.equal(docStage('booking', d, [L({ decision: 'pass', qty_confirmed: 20, issued_qty: 5 })], sup(20, 0)), 'partial');
  assert.equal(docStage('booking', { status: 'issued' }, [ok]), 'receive');
  assert.equal(docStage('booking', { status: 'issued', received_at: 'x' }, [ok]), 'done');
  assert.equal(docFlow('booking', { status: 'issued', received_at: 'x' }, [ok]).steps.every(s => s.state === 'done'), true);
  assert.equal(docFlow('booking', { status: 'zzz' }, []).known, false);
});
test('ตีกลับ = ขั้น 3 สีแดง ไม่ใช่ ✓ เขียว · เบิกด่วนข้ามขั้น 3–5', () => {
  const f = docFlow('booking', { status: 'approved' }, [L({ decision: 'returned' })]);
  assert.equal(f.steps[2].tone, 'bad');
  const r = docFlow('request', { status: 'approved' }, [L()]);
  assert.deepEqual(r.steps.map(s => s.state), ['done', 'done', 'skipped', 'skipped', 'skipped', 'current', 'todo']);
});

test('รวมยอด: หักของสโตร์ ปัดตามแพ็ก แยกตามหน่วยงาน', () => {
  const docs = [{ id: 'a', month: 'M', status: 'approved' }, { id: 'b', month: 'M', status: 'approved' }, { id: 'c', month: 'M', status: 'in_review' }, { id: 'o', month: 'X', status: 'approved' }];
  const it = { store_qty: 10, pack_qty: 20 };
  const lines = [
    L({ booking_id: 'a', qty: 40, decision: 'pass', qty_confirmed: 40, su_items: it }),
    L({ booking_id: 'b', qty: 35, decision: 'reduced', qty_confirmed: 25, issued_qty: 5, su_items: it }),
    L({ booking_id: 'c', qty: 99, su_items: it }),
  ];
  const [r] = combineBookings({ month: 'M', docs, lines });
  assert.equal(r.booked, 174); assert.equal(r.sign, 99); assert.equal(r.passed, 65); assert.equal(r.left, 60);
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
