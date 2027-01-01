import test from 'node:test';
import assert from 'node:assert/strict';
import { linesUnderDept, narrowEquipment } from '../moFormCascade.js';

const A = 'LINE A ( 800 Ton )', B = 'LINE B ( 600 Ton )', C = 'LINE C ( 200&250 Ton )';
const lines = [{ name: A }, { name: B }, { name: C }, { name: 'Finishing - PD1' }];
const tree = { 'BIG PRESS': [A, B], 'SMALL PRESS': [C] };
const opt = (dept, x = {}) => ({ dept, depts: Object.keys(tree), linesOfDept: d => tree[d] || [], ...x });
const names = (r) => r.map(l => l.name);

test('ส่วนงาน → ไลน์: เหลือไลน์ของส่วนงาน + ไลน์ที่ผังยังไม่ผูก', () => {
  assert.deepEqual(names(linesUnderDept(lines, opt('BIG PRESS'))), [A, B, 'Finishing - PD1']);
  assert.deepEqual(names(linesUnderDept(lines, opt('SMALL PRESS'))), [C, 'Finishing - PD1']);
});
test('ส่วนงานที่ไม่มีไลน์ / ไม่เลือก = ไม่กรอง · ไลน์ที่เลือกค้างไม่หาย', () => {
  assert.equal(linesUnderDept(lines, opt('ทั่วไป')).length, 4);
  assert.equal(linesUnderDept(lines, opt('')).length, 4);
  assert.ok(names(linesUnderDept(lines, opt('SMALL PRESS', { current: A }))).includes(A));
});
test('ส่วนงานที่ผังไม่มีโหนดไลน์ ใช้ชื่อไลน์/ไลน์แม่', () => {
  const pd2 = [{ name: 'Assembly Line B - FORD' }, { name: 'Line D1', parent_line_name: 'Assembly Line D' }, { name: 'SPARE PART' }];
  const o = (dept) => ({ dept, depts: ['Assembly Line B - FORD', 'Assembly Line D'] });
  assert.deepEqual(names(linesUnderDept(pd2, o('Assembly Line D'))), ['Line D1', 'SPARE PART']);
  assert.deepEqual(names(linesUnderDept(pd2, o('Assembly Line B - FORD'))), ['Assembly Line B - FORD', 'SPARE PART']);
});

const dies = [
  { machine_no: 'a1', line_name: A, t: 'DIE TANDEM' }, { machine_no: 'a2', line_name: A, t: 'DIE SINGLE' },
  { machine_no: 'b1', line_name: B, t: 'DIE TANDEM' }, { machine_no: 'b2', line_name: B, t: '' }, { machine_no: 'b3', line_name: B, t: 'DIE SINGLE' },
];
const itemOf = (m) => m.t;
const nos = (r) => r.rows.map(m => m.machine_no);

test('DIE + 800 Ton = เฉพาะแม่พิมพ์ 800 Ton', () => {
  const r = narrowEquipment(dies, { lineNames: [A], itemOf });
  assert.deepEqual(nos(r), ['a1', 'a2']);
  assert.equal(r.byLine, true);
});
test('เลือกชนิดต่อ = แคบลงอีกชั้น · ตัวที่ทะเบียนไม่ระบุชนิดคงไว้และนับให้', () => {
  assert.deepEqual(nos(narrowEquipment(dies, { lineNames: [A], itemType: 'DIE TANDEM', itemOf })), ['a1']);
  const r = narrowEquipment(dies, { lineNames: [B], itemType: 'DIE TANDEM', itemOf });
  assert.deepEqual(nos(r), ['b1', 'b2']);
  assert.equal(r.unknownItem, 1);
});
test('ไลน์ไม่มีของ / ชนิดไม่มีในไลน์ = ไม่กรองชั้นนั้น แต่ติดธง ห้ามลิสต์ว่าง', () => {
  const l = narrowEquipment(dies, { lineNames: ['GOR'], itemOf });
  assert.equal(l.count, 5); assert.equal(l.lineMiss, true);
  const i = narrowEquipment(dies, { lineNames: [A], itemType: 'DIE HYDRO', itemOf });
  assert.equal(i.count, 2); assert.equal(i.itemMiss, true);
});
test('หมายเลขที่เลือกค้างไว้ต้องอยู่ในลิสต์ แต่ไม่นับรวม', () => {
  const r = narrowEquipment(dies, { lineNames: [A], itemOf, current: 'B1' });
  assert.deepEqual(nos(r), ['a1', 'a2', 'b1']); assert.equal(r.count, 2);
});
