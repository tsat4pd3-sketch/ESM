import test from 'node:test';
import assert from 'node:assert/strict';
import { plantsOf, isMultiPlant, plantName, matchPlant, NO_PLANT, ccRowsForPlant } from '../userPlant.js';

const N = [
  { id: 'spg', kind: 'spg', parent_id: null, name: 'AMF' },
  { id: 'p1', kind: 'plant', parent_id: 'spg', name: 'P1' },
  { id: 'p2', kind: 'plant', parent_id: 'spg', name: 'P2' },
  { id: 'px', kind: 'plant', parent_id: 'spg', name: 'ปิด', is_active: false },
  { id: 's1', kind: 'section', parent_id: 'p1', name: 'QA' },
  { id: 's2', kind: 'section', parent_id: 'p2', name: 'QA' },
];

test('หลายโรงงาน = ระบบกรุ๊ป + เห็นโรงงานเปิดใช้ > 1 · ระบบเดิม = ไม่เคยเป็น', () => {
  assert.deepEqual(plantsOf(N).map((n) => n.id).sort(), ['p1', 'p2']);
  assert.equal(isMultiPlant(true, N), true);
  assert.equal(isMultiPlant(false, N), false);
  assert.equal(isMultiPlant(true, N.filter((n) => n.id !== 'p2')), false);
});

test('ชื่อโรงงาน · ไม่รู้ = null', () => {
  assert.equal(plantName('p2', N), 'P2');
  assert.equal(plantName('zz', N), null);
  assert.equal(plantName(null, N), null);
});

test('ตัวกรองโรงงาน', () => {
  assert.equal(matchPlant({ plant_node_id: 'p1' }, ''), true);
  assert.equal(matchPlant({ plant_node_id: 'p1' }, 'p1'), true);
  assert.equal(matchPlant({ plant_node_id: 'p1' }, 'p2'), false);
  assert.equal(matchPlant({}, NO_PLANT), true);
  assert.equal(matchPlant({ plant_node_id: 'p1' }, NO_PLANT), false);
});

test('แถว CC เฉพาะใต้โรงงาน — QA ของ P1 กับ P2 ไม่ปนกัน', () => {
  const rows = [{ nodeId: 's1', cc: '1' }, { nodeId: 's2', cc: '2' }];
  assert.deepEqual(ccRowsForPlant(rows, 'p1', N).map((r) => r.cc), ['1']);
  assert.deepEqual(ccRowsForPlant(rows, '', N).map((r) => r.cc), ['1', '2']);
});
