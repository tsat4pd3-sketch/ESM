import test from 'node:test';
import assert from 'node:assert/strict';
import { isMneMachine, mneZoneState } from '../mneZone.js';

test('เครื่อง utility = หมวด facility หรือชนิด facility', () => {
  assert.equal(isMneMachine({ equipment_category: 'facility', equipment_kind: 'machine' }), true);
  assert.equal(isMneMachine({ equipment_category: 'production', equipment_kind: 'facility' }), true);
  assert.equal(isMneMachine({ equipment_category: 'production', equipment_kind: 'machine' }), false);
  assert.equal(isMneMachine(null), false);
});

test('ยังไม่โหลด = null · โซนไม่มีเครื่อง = nomne', () => {
  assert.equal(mneZoneState(null), null);
  assert.equal(mneZoneState([]).cat, 'nomne');
});

test('แดง = มีเครื่องใช้ไม่ได้ · เหลือง = ชั่วคราว · เขียว = ปกติ', () => {
  const m = (no, state) => ({ no, state });
  assert.equal(mneZoneState([[m('TR-01', 'down'), m('TR-02', 'temp')]]).cat, 'bad');
  assert.equal(mneZoneState([[m('TR-01', 'ok'), m('TR-02', 'temp')]]).cat, 'ok');
  assert.equal(mneZoneState([[m('TR-01', 'ok')]]).cat, 'good');
});

test('รวมแม่-ลูก ไม่นับเครื่องซ้ำ', () => {
  const s = mneZoneState([[{ no: 'A', state: 'down' }], [{ no: 'A', state: 'down' }, { no: 'B', state: 'ok' }]]);
  assert.equal(s.total, 2); assert.equal(s.down, 1);
});
