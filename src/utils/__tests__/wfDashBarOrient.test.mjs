// 📊 22/12 การ์ด BI: แท่งนอน + ซ้อน 100% (user "เติมแท่งนอนกับ 100% stacked ก่อน")
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canHorizontal, isHorizontal, stackModeOf, pctStackRows, normalizeCustom } from '../wfDashCustom.js';

const base = { type: 'custom', src: 'session', dim: 'line', measure: 'produced', chart: 'bar' };

test('แท่งนอน: ได้เฉพาะแท่ง · แกนกลุ่มไม่ใช่เวลา · ไม่มีตัวชี้วัดที่สอง', () => {
  const c = normalizeCustom(base);
  assert.equal(canHorizontal(c), true);
  assert.equal(isHorizontal({ ...c, orient: 'h' }), true);
  assert.equal(isHorizontal({ ...c, orient: 'v' }), false);
  assert.equal(isHorizontal(c), false, 'ไม่ตั้ง = แท่งตั้งเหมือนเดิม');
  assert.equal(canHorizontal({ ...c, chart: 'pareto' }), false, 'พาเรโตต้องแท่งตั้งเสมอ');
  assert.equal(canHorizontal({ ...c, chart: 'table' }), false);
  const t = normalizeCustom({ ...base, dim: 'time' });
  assert.equal(canHorizontal(t), false, 'แกนเวลา = แท่งตั้ง');
  assert.equal(isHorizontal({ ...t, orient: 'h' }), false, 'ค่าที่เก็บไว้แต่ใช้ไม่ได้ = ไม่มีผล');
  assert.equal(canHorizontal({ ...c, measure2: 'oee' }), false, '2 กราฟต้องแกน X เดียวกัน');
  assert.equal(canHorizontal({ ...c, dim: 'none' }), false);
});

test('โหมดแท่งย่อย: ซ้อน (ค่าตั้งต้น) / ซ้อน 100% / คู่ · ตัวชี้วัดบวกไม่ได้ = คู่เสมอ', () => {
  const c = normalizeCustom({ ...base, dim2: 'shift' });
  assert.equal(c.dim2, 'shift');
  assert.equal(stackModeOf(c), 'stack');
  assert.equal(stackModeOf({ ...c, stack: 'pct' }), 'pct');
  assert.equal(stackModeOf({ ...c, stack: 'group' }), 'group');
  assert.equal(stackModeOf({ ...c, stack: 'xx' }), 'stack');
  assert.equal(stackModeOf({ ...c, measure: 'oee', stack: 'pct' }), 'group', 'OEE (สัดส่วน) ซ้อนไม่ได้');
  assert.equal(stackModeOf({ ...c, dim2: '', stack: 'pct' }), 'group');
  assert.equal(stackModeOf({ ...c, chart: 'line', stack: 'pct' }), 'group');
});

test('pctStackRows: % ของผลรวมแถว · รวม 100 · แถวไม่มีข้อมูล = null ไม่ใช่ 0%', () => {
  const out = pctStackRows([
    { key: 'a', s: [30, 10, null] },
    { key: 'b', s: [0, 0, 0] },
    { key: 'c', s: [] },
    { key: 'd', s: [5, -1, 2] },
  ], 3);
  assert.deepEqual(out[0].p, [75, 25, null]);
  assert.equal(out[0].p[0] + out[0].p[1], 100);
  assert.deepEqual(out[0].s, [30, 10, null], 'ค่าจริงยังอยู่ (tooltip ใช้)');
  assert.deepEqual(out[1].p, [null, null, null]);
  assert.deepEqual(out[2].p, [null, null, null]);
  assert.deepEqual(out[3].p, [null, null, null], 'มีค่าติดลบ = สัดส่วนไม่มีความหมาย');
});

// 🏷️ 22/12 ชื่อช่องแผงสร้างการ์ด = field well ของ Power BI (เปลี่ยนตามชนิดแผนภูมิ)
import { fieldWells, WELL } from '../wfDashCustom.js';
test('fieldWells: ชื่อช่องตามชนิดแผนภูมิแบบ Power BI · ตัวชี้วัดที่สองไม่ใช่แกน Y รอง', () => {
  assert.deepEqual(fieldWells({ chart: 'bar', dim: 'line', measure: 'produced' }), { dim: 'x', measure: 'y', dim2: 'legend', measure2: 'second' });
  assert.deepEqual(fieldWells({ chart: 'bar', dim: 'line', measure: 'produced', orient: 'h' }).dim, 'y');
  assert.deepEqual(fieldWells({ chart: 'bar', dim: 'line', measure: 'produced', orient: 'h' }).measure, 'x');
  assert.equal(fieldWells({ chart: 'bar', dim: 'time', measure: 'produced', orient: 'h' }).dim, 'x', 'แกนเวลาแท่งนอนไม่ได้ = ยังเป็นคอลัมน์');
  assert.equal(fieldWells({ chart: 'line', dim: 'time' }).dim, 'x');
  assert.deepEqual(fieldWells({ chart: 'pie' }).dim, 'legend');
  assert.equal(fieldWells({ chart: 'table' }).dim, 'rows');
  assert.deepEqual(fieldWells({ chart: 'scatter' }), { dim: 'values', measure: 'x', dim2: 'legend', measure2: 'y' });
  for (const ch of ['bar', 'line', 'area', 'pareto', 'table', 'pie', 'kpi', 'gauge']) {
    assert.equal(fieldWells({ chart: ch }).measure2, 'second', `${ch}: วาดเป็นกราฟใบที่สอง ห้ามเรียกแกน Y รอง`);
  }
  assert.ok(!/รอง|Secondary/.test(WELL.second));
  for (const v of Object.values(WELL)) assert.match(v, /\(.+\)$/, 'ไทย + วงเล็บชื่อ Power BI');
});
