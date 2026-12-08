import test from 'node:test';
import assert from 'node:assert/strict';
import { groupSum, bdSafety, bdQuality, bdDelivery, bdMan, bdWhy, bdCost, bdQualityYear, bdHasRows, UNKNOWN } from '../obeyaBreakdown.js';

test('groupSum: เรียงมาก→น้อย · ยอดรวม = Σ ทุกกลุ่มรวม (ไม่ระบุ) · unknownPct บอกสัดส่วนที่ชี้เป้าไม่ได้', () => {
  const g = groupSum([
    { t: 'รอยขีด', q: 5 }, { t: 'บิด', q: 12 }, { t: null, q: 3 }, { t: 'รอยขีด', q: 4 }, { t: 'ว่าง', q: 0 },
  ], r => r.t, r => r.q);
  assert.deepEqual(g.rows.map(r => [r.label, r.value, r.n]), [['บิด', 12, 1], ['รอยขีด', 9, 2], [UNKNOWN, 3, 1], ['ว่าง', 0, 1]]);
  assert.equal(g.total, 24);
  assert.equal(g.rows[0].pct, 50);
  assert.equal(g.unknownPct, 13);   // 3/24
  assert.deepEqual(groupSum([], r => r.t, r => r.q), { rows: [], total: 0, unknownPct: 0 });
});

test('bdSafety: นับเฉพาะคนที่มา · แยกชิ้น/ไลน์/วัน · ยอดรายไลน์ = คน-วันที่ไม่ครบ', () => {
  const logs = [
    { is_present: true, has_helmet: true, has_boots: true, has_gloves: true, work_date: '2026-12-01', ln: 'A' },
    { is_present: true, has_helmet: false, has_boots: true, has_gloves: false, work_date: '2026-12-01', ln: 'A' },
    { is_present: true, has_helmet: false, has_boots: true, has_gloves: true, work_date: '2026-12-02', ln: 'B' },
    { is_present: false, has_helmet: false, has_boots: false, has_gloves: false, work_date: '2026-12-02', ln: 'B' },   // ไม่มา = ไม่นับ
  ];
  const g = bdSafety({ logs, lineOf: l => l.ln });
  const item = g.find(x => x.key === 'item'), line = g.find(x => x.key === 'line');
  assert.deepEqual(item.rows.map(r => [r.label, r.value]), [['หมวก', 2], ['ถุงมือ', 1]]);
  assert.deepEqual(line.rows.map(r => [r.label, r.value]), [['A', 1], ['B', 1]]);
});

test('bdQuality: ชิ้นตาม qtyOf ที่ผู้เรียกส่ง (ไม่มีสูตรชุดที่ 2) · แถว 0 ชิ้นไม่เข้า', () => {
  const defects = [
    { q: 3, type: 'รอยขีด', mat: 'M1', ln: 'A', d: '2026-12-01' },
    { q: 0, type: 'บิด', mat: 'M1', ln: 'A', d: '2026-12-01' },
    { q: 7, type: 'รอยขีด', mat: 'M2', ln: 'B', d: '2026-12-02' },
  ];
  const g = bdQuality({ defects, qtyOf: d => d.q, typeOf: d => d.type, partOf: d => d.mat, lineOf: d => d.ln, dateOfRow: d => d.d });
  assert.deepEqual(g.find(x => x.key === 'type').rows.map(r => [r.label, r.value, r.sub]), [['รอยขีด', 10, '2 ใบ']]);
  assert.deepEqual(g.find(x => x.key === 'part').rows.map(r => [r.label, r.value]), [['M2', 7], ['M1', 3]]);
  assert.equal(g.find(x => x.key === 'type').total, 10);
});

test('bdDelivery: % ต่อกลุ่ม = ทำได้ ÷ แผน · หลุดแผนมากสุดขึ้นก่อน · ใบไม่มีแผนไม่เข้า', () => {
  const orders = [
    { plan: 100, made: 100, ln: 'A' }, { plan: 50, made: 20, ln: 'B' }, { plan: 0, made: 9, ln: 'C' }, { plan: 50, made: 40, ln: 'B' },
  ];
  const g = bdDelivery({ orders, planOf: o => o.plan, madeOf: o => o.made, lineOf: o => o.ln });
  assert.deepEqual(g.find(x => x.key === 'line').rows.map(r => [r.label, r.value, r.made, r.plan]), [['B', 60, 60, 100], ['A', 100, 100, 100]]);
});

test('bdMan: ค่า = คน-วันที่ขาด · sub บอก มา/ทั้งหมด/%', () => {
  const logs = [
    { is_present: true, shift: 'day', ln: 'A', work_date: '2026-12-01' }, { is_present: false, shift: 'day', ln: 'A', work_date: '2026-12-01' },
    { is_present: true, shift: 'night', ln: 'B', work_date: '2026-12-01' },
  ];
  const line = bdMan({ logs, lineOf: l => l.ln }).find(x => x.key === 'line');
  assert.deepEqual(line.rows.map(r => [r.label, r.value, r.sub]), [['A', 1, 'มา 1 / ทั้งหมด 2 · 50%'], ['B', 0, 'มา 1 / ทั้งหมด 1 · 100%']]);
});

test('bdWhy: นาทีตามเครื่อง/ชนิด/ไลน์ + จำนวนครั้ง', () => {
  const dts = [{ min: 30, mc: 'SW10', t: 'Robot', ln: 'A', d: '2026-12-01' }, { min: 15, mc: 'SW10', t: 'Die', ln: 'A', d: '2026-12-01' }, { min: 5, mc: null, t: 'Robot', ln: 'B', d: '2026-12-02' }];
  const g = bdWhy({ downtimes: dts, minOf: d => d.min, machineOf: d => d.mc, typeOf: d => d.t, lineOf: d => d.ln, dateOfRow: d => d.d });
  assert.deepEqual(g.find(x => x.key === 'machine').rows.map(r => [r.label, r.value, r.sub]), [['SW10', 45, '2 ครั้ง'], [UNKNOWN, 5, '1 ครั้ง']]);
  assert.equal(g.find(x => x.key === 'machine').unknownPct, 10);
});

test('bdCost: 4 ก้อนแยกกลุ่ม · พาร์ทไม่มีต้นทุน/ไลน์ไม่มี rate ไม่เข้ายอดแต่ต้องมี note · ค่าเสียโอกาสติด kind opp', () => {
  const g = bdCost({
    defects: [{ label: 'รอยขีด', part: 'M1', line: 'A', baht: 300, qty: 3 }, { label: 'บิด', part: 'M9', line: 'A', baht: 0, qty: 2, noCost: true }],
    ot: [{ by: 'line', label: 'A', baht: 1500, hours: 20, n: 10 }, { by: 'date', label: '2026-12-01', baht: 1500, hours: 20, n: 10 }],
    mo: [{ label: 'MO-12 · A', baht: 200 }, { label: 'MO-13 · B', baht: 0, noCost: true }],
    opp: [{ type: 'Robot', line: 'A', baht: 800, min: 60 }, { type: 'Die', line: 'Z', baht: 0, min: 30, noRate: true }],
  });
  const key = (k) => g.find(x => x.key === k);
  assert.equal(key('ngType').total, 300);
  assert.match(key('ngPart').note, /1 พาร์ทยังไม่มีต้นทุน/);
  assert.deepEqual(key('ot').rows.map(r => [r.label, r.value, r.sub]), [['A', 1500, '10 คน-วัน · 20 ชม.']]);
  assert.equal(key('otDate').rows[0].label, '2026-12-01');
  assert.match(key('mo').note, /1 ใบรับมอบแล้วแต่ยังไม่ลงค่าใช้จ่าย/);
  assert.equal(key('oppType').kind, 'opp');
  assert.deepEqual(key('oppType').rows.map(r => [r.label, r.value, r.sub]), [['Robot', 800, '60 นาที']]);
  assert.match(key('oppLine').note, /ยังไม่ตั้งอัตราค่าแรง/);
  assert.equal(bdHasRows(g), true);
  assert.equal(bdHasRows(bdCost({})), false);
});

test('โหมดปี: bdQualityYear ชิ้น = ng − trial_ng ตามพาร์ท/ไลน์/เดือน', () => {
  const g = bdQualityYear({ defects: [{ m: '2026-01', line: 'A', mat: 'M1', ng: 10, trial_ng: 2 }, { m: '2026-02', line: 'A', mat: 'M2', ng: 5, trial_ng: 0 }] });
  assert.deepEqual(g.find(x => x.key === 'part').rows.map(r => [r.label, r.value]), [['M1', 8], ['M2', 5]]);
  assert.deepEqual(g.find(x => x.key === 'line').rows.map(r => [r.label, r.value]), [['A', 13]]);
  assert.deepEqual(g.find(x => x.key === 'month').rows.map(r => [r.label, r.value]), [['2026-01', 8], ['2026-02', 5]]);
});
