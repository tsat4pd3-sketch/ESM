import test from 'node:test';
import assert from 'node:assert/strict';
import { readingSlotsOf, cpReadingsAvg, cpReadingsFilled, isXyCp } from '../cpReadings.js';

const v3 = { type: 'variable', axis: null };
const vx = { type: 'variable', axis: 'X' };
const xy = { type: 'variable', axis: 'XY' };

test('ปกติ/แกนเดียว = 3 ช่อง ①②③ (พฤติกรรมเดิม)', () => {
  assert.deepEqual(readingSlotsOf(v3).map(s => s.label), ['①', '②', '③']);
  assert.deepEqual(readingSlotsOf(vx).map(s => s.k), ['v1', 'v2', 'v3']);
  assert.equal(cpReadingsAvg(v3, { v1: '1', v2: '2', v3: '3' }), 2);
  assert.equal(cpReadingsAvg(v3, { v1: '1', v2: '2', v3: '' }), null);
  assert.equal(cpReadingsFilled(v3, { v1: '1', v2: '2', v3: '' }), false);
});

test('XY = 2 ช่อง X/Y · ตัดสินที่ค่าเฉลี่ย · ไม่สนช่อง 3', () => {
  assert.equal(isXyCp(xy), true);
  assert.equal(isXyCp({ type: 'measure', axis: 'XY' }), false);
  assert.deepEqual(readingSlotsOf(xy).map(s => s.label), ['X', 'Y']);
  assert.equal(cpReadingsAvg(xy, { v1: '10.02', v2: '9.98', v3: '' }), 10);
  assert.equal(cpReadingsFilled(xy, { v1: '1', v2: '2', v3: '' }), true);
  assert.equal(cpReadingsFilled(xy, { v1: '1', v2: '' }), false);
  assert.equal(cpReadingsAvg(xy, { v1: '0', v2: '0' }), 0);
  assert.equal(cpReadingsAvg(xy, { v1: 'x', v2: '1' }), null);
});
