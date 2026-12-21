import test from 'node:test';
import assert from 'node:assert/strict';
import { limitState, pasteLoss } from '../charLimit.js';

test('โชว์ตั้งแต่ใช้ไป 80% · ครบ = full · ช่องรหัสสั้นๆ/ไม่จำกัด = ไม่นับ', () => {
  assert.equal(limitState(95, 120), null);
  assert.deepEqual(limitState(96, 120), { left: 24, full: false });
  assert.deepEqual(limitState(120, 120), { left: 0, full: true });
  assert.deepEqual(limitState(150, 120), { left: 0, full: true }, 'ของเก่าในฐานยาวเกินเพดาน = ห้ามโชว์ติดลบ');
  assert.equal(limitState(11, 11), null);
  assert.equal(limitState(500, -1), null, 'maxLength ของช่องที่ไม่ตั้ง = -1');
});

test('🔴 วางเกิน = บอกว่าหายกี่ตัว · นับส่วนที่เลือกไว้แล้ววางทับด้วย', () => {
  assert.equal(pasteLoss({ len: 100, pasted: 50, max: 120 }), 30);
  assert.equal(pasteLoss({ len: 100, selected: 40, pasted: 50, max: 120 }), 0);
  assert.equal(pasteLoss({ len: 0, pasted: 500, max: -1 }), 0);
});
