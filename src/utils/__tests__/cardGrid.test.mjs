import test from 'node:test';
import assert from 'node:assert/strict';
import { autoCols, cardGrid } from '../cardGrid.js';

test('autoCols — ขั้นต่ำต้องยอมหดเท่ากรอบเสมอ (กรอบแคบกว่าขั้นต่ำ = เหลือ 1 คอลัมน์ ไม่ล้น)', () => {
  assert.equal(autoCols(360), 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))');
  assert.equal(autoCols(300, 'fill'), 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))');
});

test('cardGrid — ค่าเดิมเป๊ะ (DailyReport ใช้อยู่)', () => {
  assert.deepEqual(cardGrid(480, 6), {
    display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 480px), 1fr))', gap: 6, alignItems: 'start',
  });
});
