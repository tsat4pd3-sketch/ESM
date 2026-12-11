import test from 'node:test';
import assert from 'node:assert/strict';
import { bbsCellState, bbsPeopleByLine, mergeBbsPeople, bbsLineState } from '../bbsLine.js';

const lines = [
  { id: 1, name: 'Line 60' },
  { id: 2, name: 'Line 61' },
  { id: 3, name: 'Assy', parent_line_name: null },
  { id: 4, name: 'Assy-1', parent_line_name: 'Assy' },
];
const emp = (id, line_id, sh) => ({ id, line_id, sh });
const shiftOf = (e) => e.sh;

test('สถานะช่อง: ว่าง = ยังไม่ตรวจ · na = ไม่ได้ตรวจ · ng = ไม่เหมาะสม · อื่น = ตรวจแล้ว', () => {
  assert.equal(bbsCellState(undefined), 'wait');
  assert.equal(bbsCellState('na'), 'absent');
  assert.equal(bbsCellState('ng'), 'unsafe');
  assert.equal(bbsCellState('ok'), 'checked');
  assert.equal(bbsCellState('fixed'), 'checked');
});

test('นับเฉพาะคนกะปัจจุบัน · ✗ ไม่นับตัวหาร · ไม่รู้กะ = แยกนับ ไม่เดา', () => {
  const r = bbsPeopleByLine({
    sheets: [{ id: 's60', line_name: 'Line 60' }], lines, shiftOf, shift: 'day',
    employees: [emp('a', 1, 'day'), emp('b', 1, 'day'), emp('c', 1, 'day'), emp('d', 1, 'night'), emp('e', 1, null), emp('x', 2, 'day')],
    cells: [{ sheet_id: 's60', row_key: 'a', mark: 'ok' }, { sheet_id: 's60', row_key: 'b', mark: 'na' }, { sheet_id: 's60', row_key: 'd', mark: 'ok' }],
  });
  assert.deepEqual(r['Line 60'].emps, { a: 'checked', b: 'absent', c: 'wait' });
  assert.deepEqual(r['Line 60'].noShift, ['e']);
  const st = bbsLineState(mergeBbsPeople([r['Line 60']]), { ran: true });
  assert.equal(st.total, 2); assert.equal(st.checked, 1); assert.equal(st.wait, 1); assert.equal(st.absent, 1);
  assert.equal(st.cat, 'ok'); assert.equal(st.noShift, 1);
});

test('สี: ไม่เหมาะสม = แดง · ครบ = เขียว · ไม่มีใบ = nobbs', () => {
  const p = (emps) => ({ emps, noShift: [] });
  assert.equal(bbsLineState(p({ a: 'unsafe', b: 'wait' }), { ran: true }).cat, 'bad');
  assert.equal(bbsLineState(p({ a: 'checked', b: 'absent' }), { ran: true }).cat, 'good');
  assert.equal(bbsLineState(null).cat, 'nobbs');
  assert.equal(bbsLineState(p({ b: 'absent' }), { ran: true }).cat, 'idle');
});

test('วันหยุด/ไลน์ไม่เดิน = เทา · ไม่รู้ว่าเดินไหม = ตัดสินตามปกติ (ห้ามกลบ)', () => {
  const p = { emps: { a: 'wait' }, noShift: [] };
  assert.equal(bbsLineState(p, { isOff: true }).cat, 'bbsoff');
  assert.equal(bbsLineState(p, { ran: false }).cat, 'bbsoff');
  assert.equal(bbsLineState(p, { ran: null }).cat, 'ok');
  // มีผลตรวจแล้ว = ตรวจจริง แม้วันหยุด
  assert.equal(bbsLineState({ emps: { a: 'checked' }, noShift: [] }, { isOff: true }).cat, 'good');
});

test('ใบแม่ + ใบลูกรายชื่อซ้อนกัน: ไม่นับคนซ้ำ · ตรวจในใบใดใบหนึ่ง = ตรวจแล้ว', () => {
  const r = bbsPeopleByLine({
    sheets: [{ id: 'sA', line_name: 'Assy' }, { id: 'sA1', line_name: 'Assy-1' }], lines, shiftOf, shift: 'night',
    employees: [emp('p', 4, 'night'), emp('q', 3, 'night')],
    cells: [{ sheet_id: 'sA1', row_key: 'p', mark: 'ok' }],
  });
  const m = mergeBbsPeople([r.Assy, r['Assy-1']]);
  assert.deepEqual(m.emps, { p: 'checked', q: 'wait' });
  assert.equal(bbsLineState(m, { ran: true }).total, 2);
});
