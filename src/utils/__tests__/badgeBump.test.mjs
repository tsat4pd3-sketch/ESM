import test from 'node:test';
import assert from 'node:assert/strict';
import { bumpStep, badgeText } from '../badgeBump.js';

const run = (steps) => { let seen = null; return steps.map(([n, known]) => { const r = bumpStep(seen, n, known); seen = r.seen; return r.bump; }); };

test('เปิดหน้าครั้งแรก = ไม่เด้ง · เพิ่ม = เด้ง · ลด/เท่าเดิม = ไม่เด้ง', () => {
  assert.deepEqual(run([[3, true], [3, true], [4, true], [2, true], [3, true]]), [false, false, true, false, true]);
});
test('0 → 1 (งานแรก) ต้องเด้ง', () => { assert.deepEqual(run([[0, true], [1, true]]), [false, true]); });
test('🔴 โหลดไม่ครบคืน 0 แล้วกลับมาเท่าเดิม = ไม่เด้งหลอก', () => {
  assert.deepEqual(run([[0, false], [5, true], [0, false], [5, true], [0, false], [6, true]]), [false, false, false, false, false, true]);
});
test('badgeText เกิน 99 = 99+', () => { assert.equal(badgeText(99), '99'); assert.equal(badgeText(100), '99+'); });
