import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyKindOf, errorText } from '../emptyState.js';

test('ลำดับ: loading > error > filtered > none · มีของ = null', () => {
  assert.equal(emptyKindOf({ loading: true, error: 'x', total: 5, shown: 0 }), 'loading');
  assert.equal(emptyKindOf({ error: { message: 'boom' }, total: 0, shown: 0 }), 'error');
  assert.equal(emptyKindOf({ total: 12, shown: 0 }), 'filtered');
  assert.equal(emptyKindOf({ total: 0, shown: 0 }), 'none');
  assert.equal(emptyKindOf({ total: 3, shown: 3 }), null);
  assert.equal(emptyKindOf(), 'none');
});

test('🔴 โหลดล้มแล้วได้ [] มา ต้องเป็น error ไม่ใช่ none (จอห้ามโกหกว่า "ไม่มี")', () => {
  assert.equal(emptyKindOf({ error: new Error('timeout'), total: 0, shown: 0 }), 'error');
});

test('errorText รับได้ทุกรูป', () => {
  assert.equal(errorText(null), '');
  assert.equal(errorText('x'), 'x');
  assert.equal(errorText(new Error('e1')), 'e1');
  assert.equal(errorText({ code: '42501' }), '42501');
});
