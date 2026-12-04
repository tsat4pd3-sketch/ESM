/* kpiDefForLine — หานิยาม KPI ที่ครอบไลน์และแคบที่สุด (04/12 · ผังรวมโรงงานตัดสินสีตาม KPI) */
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildOrgScope } from '../orgScope.js';
import { kpiDefForLine, lineScopeOf } from '../lineKpi.js';
import { scoreDef } from '../kpiSetup.js';

const nodes = [
  { id: 's3', kind: 'section', code: 'PD3', name: 'PD3', parent_id: null, division: 'production', sort_order: 3 },
  { id: 's4', kind: 'section', code: 'PD4', name: 'PD4', parent_id: null, division: 'production', sort_order: 4 },
  { id: 'd-apr', kind: 'department', code: 'LINE APRON ASSY', name: 'LINE APRON ASSY', parent_id: 's3', sort_order: 61 },
  { id: 'l-apr', kind: 'line', name: 'APRON ASSY', parent_id: 'd-apr', ref_line_id: 6 },
];
const lines = [
  { id: 6, name: 'LINE APRON ASSY', section: 'PD3', parent_line_name: null },
  { id: 60, name: 'Line 60', section: 'PD3', parent_line_name: 'LINE APRON ASSY' },
  { id: 61, name: 'Line 61', section: 'PD3', parent_line_name: 'LINE APRON ASSY' },
  { id: 70, name: 'Line 70', section: 'PD4', parent_line_name: null },
];
const idx = buildOrgScope({ nodes, lines, divisions: [{ code: 'production', label: 'ฝ่ายผลิต', sort_order: 10 }], costCenters: [] });
const cat = (slot) => ({ kpi_catalog: { board_slot: slot } });
const def = (id, kind, value, c, t, slot = 'oee') => ({
  id, ...cat(slot), scope_kind: kind, scope_value: value, section: kind === 'section' ? value : null,
  commit_compare: '>=', commit_value: c, target_compare: '>=', target_value: t, is_active: true,
});

test('ไลน์ลูกได้นิยามของส่วนงานที่ครอบ (ตกทอด)', () => {
  const r = kpiDefForLine({ defs: [def('a', 'section', 'PD3', 83, 85)], index: idx, lineName: 'Line 60', slot: 'oee' });
  assert.equal(r.state, 'ok'); assert.equal(r.def.id, 'a');
});

test('นิยามแคบกว่าชนะนิยามกว้าง', () => {
  const r = kpiDefForLine({
    defs: [def('sec', 'section', 'PD3', 83, 85), def('ln', 'line', 'Line 60', 70, 75)],
    index: idx, lineName: 'Line 60', slot: 'oee',
  });
  assert.equal(r.def.id, 'ln');
  // ไลน์พี่น้องยังได้ของส่วนงาน
  assert.equal(kpiDefForLine({ defs: [def('sec', 'section', 'PD3', 83, 85), def('ln', 'line', 'Line 60', 70, 75)], index: idx, lineName: 'Line 61', slot: 'oee' }).def.id, 'sec');
});

test('ส่วนงานอื่น / ช่องบอร์ดอื่น / ไม่ตั้งเป้า = none (ห้ามยืมของหน่วยอื่น)', () => {
  assert.equal(kpiDefForLine({ defs: [def('a', 'section', 'PD3', 83, 85)], index: idx, lineName: 'Line 70', slot: 'oee' }).state, 'none');
  assert.equal(kpiDefForLine({ defs: [def('a', 'section', 'PD3', 83, 85, 'ppm')], index: idx, lineName: 'Line 60', slot: 'oee' }).state, 'none');
  assert.equal(kpiDefForLine({ defs: [def('a', 'section', 'PD3', null, null)], index: idx, lineName: 'Line 60', slot: 'oee' }).state, 'none');
});

test('ระดับเดียวกันเป้าไม่ตรงกัน = conflict ห้ามเดา · เป้าเท่ากัน = ok', () => {
  const r = kpiDefForLine({ defs: [def('a', 'section', 'PD3', 83, 85), def('b', 'section', 'PD3', 80, 85)], index: idx, lineName: 'Line 60', slot: 'oee' });
  assert.equal(r.state, 'conflict'); assert.equal(r.def, null);
  assert.equal(kpiDefForLine({ defs: [def('a', 'section', 'PD3', 83, 85), def('b', 'section', 'PD3', 83, 85)], index: idx, lineName: 'Line 60', slot: 'oee' }).state, 'ok');
});

test('ไลน์ไม่อยู่ในผัง = no_scope · โหลดไม่ได้ = unreadable', () => {
  assert.equal(lineScopeOf(idx, 'ไม่มีไลน์นี้'), null);
  assert.equal(kpiDefForLine({ defs: [], index: idx, lineName: 'ไม่มีไลน์นี้', slot: 'oee' }).state, 'no_scope');
  assert.equal(kpiDefForLine({ defs: null, index: idx, lineName: 'Line 60', slot: 'oee' }).state, 'unreadable');
  assert.equal(kpiDefForLine({ defs: [], index: null, lineName: 'Line 60', slot: 'oee' }).state, 'unreadable');
});

test('กลุ่มไลน์ (กรอบแม่) หานิยามได้ด้วย', () => {
  const r = kpiDefForLine({ defs: [def('a', 'section', 'PD3', 83, 85)], index: idx, lineName: 'LINE APRON ASSY', slot: 'oee' });
  assert.equal(r.state, 'ok');
});

test('ตัดสินด้วย scoreDef: ถึง Target เขียว · ถึง Commitment เหลือง · ตก แดง', () => {
  const d = def('a', 'section', 'PD3', 83, 85);
  assert.equal(scoreDef(86, d).status, 'good');
  assert.equal(scoreDef(84, d).status, 'warn');
  assert.equal(scoreDef(70, d).status, 'bad');
  const p = { ...def('p', 'section', 'PD3', 350, 300, 'ppm'), commit_compare: '<=', target_compare: '<=' };
  assert.equal(scoreDef(250, p).status, 'good');
  assert.equal(scoreDef(320, p).status, 'warn');
  assert.equal(scoreDef(400, p).status, 'bad');
});
