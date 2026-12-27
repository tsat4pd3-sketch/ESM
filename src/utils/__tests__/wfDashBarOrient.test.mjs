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

// 📊 22/12 ข้อ 1 Combo แกนเดียว — หน่วยเดียวกันเท่านั้น (ไม่ขัด no-dual-y-axis)
import { canCombo, isCombo } from '../wfDashCustom.js';
test('canCombo: หน่วยเดียวกัน + แท่ง/เส้น/พื้นที่ · ไม่มีแบ่งย่อย', () => {
  const b = { src: 'session', dim: 'time', chart: 'bar', measure: 'oee', measure2: 'oee_a' };
  assert.equal(canCombo(b), true, '% กับ %');
  assert.equal(canCombo({ ...b, measure2: 'produced' }), false, '% กับ ชิ้น = ต่างหน่วย');
  assert.equal(canCombo({ ...b, chart: 'table' }), false);
  assert.equal(canCombo({ ...b, measure2: '' }), false);
  assert.equal(canCombo({ ...b, dim2: 'shift' }), false);
  assert.equal(isCombo(b), false, 'ต้องเลือกโหมด combo เอง');
  assert.equal(isCombo({ ...b, m2mode: 'combo' }), true);
  assert.equal(isCombo({ ...b, measure2: 'produced', m2mode: 'combo' }), false, 'ต่างหน่วย = กลับเป็นกราฟใบที่สองเอง');
  assert.deepEqual(fieldWells({ ...b, m2mode: 'combo' }), { dim: 'x', measure: 'colY', dim2: 'legend', measure2: 'lineY' });
});

// 📊 22/12 ข้อ 2 พื้นที่เรียงซ้อน / 100%
test('stackModeOf: พื้นที่ใช้โหมดเดียวกับแท่ง · ไม่ใช่ผลรวม = ไม่เรียงซ้อน', () => {
  const a = { src: 'downtime', chart: 'area', dim: 'time', dim2: 'dt_type', measure: 'dt_min' };
  assert.equal(stackModeOf(a), 'stack');
  assert.equal(stackModeOf({ ...a, stack: 'pct' }), 'pct');
  assert.equal(stackModeOf({ ...a, stack: 'group' }), 'group');
  assert.equal(stackModeOf({ ...a, chart: 'line', stack: 'pct' }), 'group', 'เส้นไม่เรียงซ้อน');
  assert.equal(stackModeOf({ src: 'session', chart: 'area', dim: 'time', dim2: 'shift', measure: 'oee', stack: 'pct' }), 'group', 'OEE รวมกันไม่ได้');
});

// 📊 22/12 ข้อ 3-9 — สูตรของกราฟชนิดใหม่
import { chartsFor, waterfallRows, histBins, histOf, boxStats, boxAllowed, heatLevel, sparkDelta, sparkAllowed, niceStep, seriesSlotOf, legendPosOf, dimKeyOf } from '../wfDashCustom.js';
test('chartsFor: ชนิดใหม่ขึ้นตามเงื่อนไข', () => {
  const dt = { src: 'downtime', dim: 'machine', measure: 'dt_min' };
  for (const k of ['waterfall', 'hist', 'treemap', 'box']) assert.ok(chartsFor(dt).includes(k), k);
  const oee = { src: 'session', dim: 'line', measure: 'oee' };
  assert.ok(!chartsFor(oee).includes('waterfall'), 'OEE รวมกันไม่ได้ = ไม่มีน้ำตก');
  assert.ok(!chartsFor(oee).includes('treemap'));
  assert.ok(chartsFor(oee).includes('box') && chartsFor(oee).includes('hist'));
  assert.ok(chartsFor({ ...dt, dim2: 'shift' }).includes('matrix'));
  assert.ok(!chartsFor({ src: 'session', dim: 'time', measure: 'oee' }).includes('box'), 'แกนเวลา = box ไม่ได้');
  assert.ok(!chartsFor({ ...oee, measure2: 'oee_a' }).includes('hist'));
  assert.equal(boxAllowed({ src: 'kpi', dim: 'kpi_item', measure: 'kpi_value' }), false, 'KPI ไม่มีแกนเวลารายวัน');
});
test('waterfallRows: สะสม + แท่งรวมจาก 0 · ค่าติดลบ = แท่งลง', () => {
  const w = waterfallRows([{ key: 'a', value: 10, n: 1 }, { key: 'b', value: -3, n: 2 }, { key: 'c', value: null, n: 0 }]);
  assert.deepEqual(w.map(x => x.range), [[0, 10], [7, 10], [7, 7], [0, 7]]);
  assert.equal(w[1].down, true);
  assert.equal(w[3].total, true); assert.equal(w[3].end, 7); assert.equal(w[3].n, 3);
});
test('histBins: ขั้นสวย · ค่าสูงสุดตกขอบอยู่ช่องสุดท้าย · ไม่ตกหล่น', () => {
  assert.equal(niceStep(7), 10); assert.equal(niceStep(0.23), 0.25); assert.equal(niceStep(1.4), 2);
  const v = [0, 5, 10, 15, 20, 25, 30, 35, 40, 50];
  const b = histBins(v);
  assert.equal(b.reduce((a, x) => a + x.n, 0), v.length, 'นับครบ');
  assert.equal(b[b.length - 1].hi, 50, 'ไม่เปิดช่องว่างเกินค่าสูงสุด');
  assert.deepEqual(histBins([3, 3, 3]), [{ lo: 3, hi: 3, n: 3 }]);
  assert.deepEqual(histBins([]), []);
  const h = histOf([{ value: 60, n: 2 }, { value: 0, n: 0 }, { value: 70, n: 1, vague: true }, { value: 80, n: 3 }]);
  assert.equal(h.used, 2); assert.equal(h.skipped, 2, 'แท่งไม่มีรายการ/ชี้เป้าไม่ได้ ไม่นับเป็น 0');
});
test('boxStats: QUARTILE.INC + หนวด 1.5×IQR + ค่าผิดปกติ', () => {
  const b = boxStats([1, 2, 3, 4, 5, 6, 7, 8, 100]);
  assert.equal(b.q1, 3); assert.equal(b.med, 5); assert.equal(b.q3, 7);
  assert.equal(b.hi, 8); assert.deepEqual(b.out, [100]); assert.equal(b.lo, 1);
  assert.equal(boxStats([null, undefined]), null);
});
test('heatLevel/sparkDelta/สี/คำอธิบาย', () => {
  assert.equal(heatLevel(null, 10), null, 'ไม่มีค่า ห้ามระบายเป็น 0');
  assert.equal(heatLevel(5, 10), 0.5); assert.equal(heatLevel(-20, 10), 1);
  assert.equal(sparkDelta([{ value: 1, n: 1 }]), null);
  const d = sparkDelta([{ label: 'a', value: 50, n: 1 }, { label: 'b', value: 60, n: 2 }, { label: 'c', value: 0, n: 0 }]);
  assert.equal(d.diff, 10); assert.equal(d.pct, 20); assert.equal(d.last.label, 'b', 'แท่งที่ไม่มีข้อมูลไม่นับเป็นล่าสุด');
  assert.equal(sparkAllowed({ src: 'session', chart: 'kpi' }), true);
  assert.equal(sparkAllowed({ src: 'wf_open', chart: 'kpi' }), false, 'ณ ตอนนี้ ไม่มีแกนเวลา');
  assert.equal(seriesSlotOf({ colors: [2, null, 9] }, 0), 2);
  assert.equal(seriesSlotOf({ colors: [2, null, 9] }, 2), null, 'นอกพาเลต = ไม่ใช้');
  assert.equal(legendPosOf({ legend: 'x' }), 'bottom');
});
test('มิติ 6 Big Loss: อ่านจากประเภท downtime · ไม่ได้จัด = คลุมเครือ', () => {
  assert.equal(dimKeyOf('loss6', { r: { dr_downtime_types: { six_big_loss: 'setup' } } }).key, 'setup');
  assert.equal(dimKeyOf('loss6', { r: { dr_downtime_types: {} } }).vague, true);
});
