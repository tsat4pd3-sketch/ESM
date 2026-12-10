import test from 'node:test';
import assert from 'node:assert/strict';
import { productionAreas, linesInArea, areaLabel } from '../planAreas.js';

const slocs = [
  { code: 'P401', name: 'พื้นที่ผลิต 1', kind: 'production', line_names: ['LINE C'] },
  { code: 'P402', name: 'พื้นที่ผลิต GM', kind: 'production', line_names: [] },          // ยังไม่ผูกไลน์ = ไม่เป็นหน่วย
  { code: 'P409', name: 'Hydroform', kind: null, line_names: ['HYDROFORM'] },           // kind ว่าง → เดาจากตัวนำ P
  { code: 'S406', name: 'สโตร์ภายใน', kind: 'store_part', line_names: ['LINE C'] },     // ไม่ใช่พื้นที่ผลิต
  { code: 'P499', name: 'เลิกใช้', kind: 'production', line_names: ['X'], is_active: false },
];

test('planAreas: เฉพาะพื้นที่ผลิตที่ active และผูกไลน์แล้ว', () => {
  assert.deepEqual(productionAreas(slocs).map(a => a.code), ['P401', 'P409']);
  assert.equal(areaLabel(productionAreas(slocs)[0]), 'P401 · พื้นที่ผลิต 1');
});

test('planAreas: ไลน์ลูกตกทอดพื้นที่จากไลน์แม่ · ไม่เลือกพื้นที่ = ทุกไลน์', () => {
  const lines = [{ name: 'LINE C' }, { name: 'LINE C-1', parent_line_name: 'LINE C' }, { name: 'HYDROFORM' }];
  const [p401] = productionAreas(slocs);
  assert.deepEqual(linesInArea(p401, lines).map(l => l.name), ['LINE C', 'LINE C-1']);
  assert.equal(linesInArea(null, lines).length, 3);
});
