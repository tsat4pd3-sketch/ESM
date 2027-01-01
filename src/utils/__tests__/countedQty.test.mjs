import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countedQty } from '../countedQty.js';

test('countedQty — ช่องว่าง ≠ 0 (เดิม Number("") = 0 ⇒ ยอดกลายเป็น 0 เงียบๆ)', () => {
  for (const v of ['', '   ', null, undefined]) assert.deepEqual(countedQty(v), { ok: false, reason: 'blank' });
  assert.deepEqual(countedQty('0'), { ok: true, qty: 0 });
  assert.deepEqual(countedQty(0), { ok: true, qty: 0 });
});
test('countedQty — ลบ/ไม่ใช่ตัวเลข = ไม่รับ · มีคอมมาได้', () => {
  assert.equal(countedQty('-1').reason, 'bad');
  assert.equal(countedQty('abc').reason, 'bad');
  assert.deepEqual(countedQty('1,200.5'), { ok: true, qty: 1200.5 });
});
test('countedQty — เกินที่ส่งมา = ไม่รับ · เท่ากันพอดีรับ', () => {
  assert.equal(countedQty('5000', { max: 200 }).reason, 'over');
  assert.deepEqual(countedQty('200', { max: 200 }), { ok: true, qty: 200 });
});
