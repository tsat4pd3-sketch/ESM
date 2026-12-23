// 🏭 plantScope — แผงที่มีแถวผูกหน่วย เห็นเฉพาะโรงงานที่คลิก (23/12 · คำสั่ง user)
import test from 'node:test';
import assert from 'node:assert/strict';
import { plantScope, upperChildren } from '../orgUpper.js';

const N = [
  { id: 'g', kind: 'company_group', parent_id: null },
  { id: 'spg', kind: 'spg', parent_id: 'g' },
  { id: 'co', kind: 'company', parent_id: 'spg' },
  { id: 'p1', kind: 'plant', parent_id: 'co', name: 'P1' },
  { id: 'p2', kind: 'plant', parent_id: 'spg', name: 'P2' },
  { id: 's1', kind: 'section', parent_id: 'p1' },
  { id: 'd1', kind: 'department', parent_id: 's1' },
  { id: 's2', kind: 'section', parent_id: 'p2' },
];

test('เลือกโรงงาน = กรองเฉพาะหน่วยใต้โรงงานนั้น (รวมตัวโรงงานเอง)', () => {
  const sc = plantScope('p1', N);
  assert.equal(sc.mode, 'plant');
  assert.ok(sc.inScope('d1') && sc.inScope('s1') && sc.inScope('p1'));
  assert.ok(!sc.inScope('s2') && !sc.inScope('spg'));
});

test('เลือกชั้นเหนือโรงงาน = upper (ไม่โชว์ของชั้นหน่วย) · ลูกโดยตรงเท่านั้น', () => {
  const sc = plantScope('spg', N);
  assert.equal(sc.mode, 'upper');
  assert.equal(sc.inScope('s1'), false);
  assert.deepEqual(upperChildren('spg', N).map(n => n.id).sort(), ['co', 'p2']);
});

test('ไม่เลือก: หลายโรงงาน = pick (ไม่ปน) · โรงงานเดียว = all (ระบบเดิมไม่เปลี่ยน)', () => {
  assert.equal(plantScope(null, N).mode, 'pick');
  const one = N.filter(n => n.id !== 'p2' && n.id !== 's2');
  const sc = plantScope(null, one);
  assert.equal(sc.mode, 'all');
  assert.ok(sc.inScope('anything'));
  // โรงงานที่ปิดใช้ ไม่นับ
  assert.equal(plantScope(null, N.map(n => (n.id === 'p2' ? { ...n, is_active: false } : n))).mode, 'all');
});
