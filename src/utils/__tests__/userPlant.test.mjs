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

test('คอลัมน์โรงงาน — ชื่อโรงงาน + SPG/บริษัทเหนือขึ้นไป (ไม่รวมกลุ่มบริษัท) · ไม่รู้ = null', async () => {
  const { plantCell } = await import('../userPlant.js');
  const M = [
    { id: 'g', kind: 'company_group', parent_id: null, name: 'TSG' },
    { id: 'spg', kind: 'spg', parent_id: 'g', name: 'AMF' },
    { id: 'co', kind: 'company', parent_id: 'spg', name: 'TSAT' },
    { id: 'p4', kind: 'plant', parent_id: 'co', name: 'TSAT-P4' },
    { id: 'p9', kind: 'plant', parent_id: 'spg', name: 'P9' },
  ];
  assert.deepEqual(plantCell('p4', M), { name: 'TSAT-P4', upper: 'AMF · TSAT' });
  assert.deepEqual(plantCell('p9', M), { name: 'P9', upper: 'AMF' });
  assert.equal(plantCell('zz', M), null);
  assert.equal(plantCell(null, M), null);
});

test('orgChainOf — แตกชั้น SPG/บริษัท/โรงงาน/แผนก · ไม่มี = null ไม่เดา', async () => {
  const { orgChainOf } = await import('../userPlant.js');
  const T = [
    { id: 'g', kind: 'spg', parent_id: null, name: 'AMF' },
    { id: 'c', kind: 'company', parent_id: 'g', name: 'TSAT4' },
    { id: 'p', kind: 'plant', parent_id: 'c', name: 'BP' },
    { id: 'sec', kind: 'section', parent_id: 'p', name: 'PD3' },
    { id: 'd', kind: 'department', parent_id: 'sec', name: 'LINE APRON ASSY' },
    { id: 'l', kind: 'line', parent_id: 'd', name: 'APRON ASSY' },
  ];
  assert.deepEqual(orgChainOf({ org_node_id: 'l', plant_node_id: 'p' }, T),
    { spg: 'AMF', company: 'TSAT4', plant: 'BP', department: 'LINE APRON ASSY' });
  assert.deepEqual(orgChainOf({ org_node_id: 'sec' }, T), { spg: 'AMF', company: 'TSAT4', plant: 'BP', department: null });
  assert.deepEqual(orgChainOf({ org_node_id: null }, T), { spg: null, company: null, plant: null, department: null });
  assert.deepEqual(orgChainOf({ org_node_id: 'l' }, null), { spg: null, company: null, plant: null, department: null });
});
