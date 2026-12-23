/* 🧩 wfDashCustom — การ์ด "สร้างเอง" (เฟส 1 · 10/12) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customAggregate, customError, chartsFor, normalizeCustom, customParetoRows, fmtCustom, CUSTOM_SOURCES } from '../wfDashCustom.js';
import { newCard, cardError, isProdCard, needsDowntime, defKeysNeeded } from '../wfDash.js';
import { axisOee } from '../obeyaKpi.js';

const S = (id, line, date, shift, oee, extra = {}) => ({ id, line_name: line, work_date: date, shift, status: oee == null ? 'open' : 'closed',
  shift_min: 480, oee, oee_a: oee == null ? null : 90, oee_p: oee == null ? null : 85, oee_q: oee == null ? null : 98, actual_qty: 100, qty_ng: 2, qty_suspect: 1, qty_repair: 0, ...extra });
const sessions = [
  S('s1', 'L-01', '2026-12-01', 'day', 70), S('s2', 'L-01', '2026-12-02', 'night', 60),
  S('s3', 'L-02', '2026-12-01', 'day', 80), S('s4', 'L-02', '2026-12-03', 'day', null),
];
const base = { sessions, lines: [], from: '2026-12-01', to: '2026-12-03', scale: 'day' };

test('newCard custom: การ์ดผลิต (ขอบเขตไลน์) · ค่าตั้งต้นใช้ได้ · ไม่โหลดใบงาน', () => {
  const c = newCard('custom', { def: 'x' });
  assert.ok(isProdCard(c)); assert.equal(c.def, '');
  assert.equal(c.src, 'session'); assert.equal(c.dim, 'line'); assert.equal(c.measure, 'oee'); assert.equal(c.chart, 'bar');
  assert.equal(cardError(c, []), null);
  assert.deepEqual(defKeysNeeded([c]), []);
  assert.equal(needsDowntime([c]), false);
  assert.equal(needsDowntime([{ ...c, src: 'downtime' }]), true);
});

test('chartsFor: ไม่แบ่ง = ตัวเลข/เกจ · เส้น/พื้นที่ = แกนเวลา · พาเรโต/วงกลม = ค่ารวมได้ที่ไม่ใช่แกนเวลา (เฟส A 15/12)', () => {
  assert.deepEqual(chartsFor({ dim: 'none', measure: 'oee' }), ['kpi', 'gauge']);
  assert.deepEqual(chartsFor({ dim: 'line', measure: 'oee' }), ['kpi', 'bar', 'hist', 'table']);
  assert.deepEqual(chartsFor({ dim: 'time', measure: 'oee' }), ['kpi', 'bar', 'line', 'area', 'hist', 'table']);
  assert.deepEqual(chartsFor({ dim: 'machine', measure: 'dt_min' }), ['kpi', 'bar', 'pareto', 'pie', 'treemap', 'waterfall', 'hist', 'table']);
});

test('normalizeCustom: เปลี่ยนแหล่งข้อมูลแล้วค่าที่ใช้ไม่ได้ถอยไปตัวที่ใช้ได้ · customError จับค่าที่ไม่รู้จัก', () => {
  const n = normalizeCustom({ src: 'downtime', dim: 'line', measure: 'oee', chart: 'line' });
  assert.equal(n.measure, 'dt_min'); assert.equal(n.dim, 'line'); assert.equal(n.chart, 'bar');
  assert.equal(customError(n), null);
  assert.match(customError({ src: 'x' }), /แหล่งข้อมูล/);
  assert.match(customError({ src: 'session', dim: 'machine', measure: 'oee', chart: 'bar' }), /แบ่งตาม/);
  assert.match(customError({ src: 'session', dim: 'line', measure: 'oee', chart: 'pareto' }), /รูปแบบกราฟ/);
  for (const s of CUSTOM_SOURCES) assert.ok(s.dims.length && s.measures.length);
});

test('OEE รายไลน์ = axisOee ของกลาง (ค่าเดียวกับการ์ด OEE) · กะที่ยังไม่ปิดนับแยก ไม่ใช่ 0', () => {
  const r = customAggregate({ src: 'session', dim: 'line', measure: 'oee', chart: 'bar' }, base);
  assert.deepEqual(r.rows.map(x => x.label), ['L-01', 'L-02']);
  assert.equal(r.rows[0].value, axisOee({ sessions: sessions.slice(0, 2) }).value);
  assert.equal(r.total, axisOee({ sessions: sessions.filter(s => s.oee != null) }).value);
  assert.equal(r.notes.notClosed, 1);
});

test('แกนเวลา: เติมแท่งว่าง (ratio = null ไม่ใช่ 0 · ค่ารวมได้ = 0) · แท่งละชั่วโมง = ไม่รองรับ', () => {
  const r = customAggregate({ src: 'session', dim: 'time', measure: 'oee', chart: 'line' }, base);
  assert.deepEqual(r.rows.map(x => x.key), ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.equal(r.rows[2].value, null);
  const p = customAggregate({ src: 'session', dim: 'time', measure: 'shifts', chart: 'bar' }, base);
  assert.deepEqual(p.rows.map(x => x.value), [2, 1, 1]);
  assert.equal(customAggregate({ src: 'session', dim: 'time', measure: 'oee', chart: 'line' }, { ...base, scale: 'hour' }).notes.timeUnsupported, true);
});

test('ตัวกรองกะ + ขอบเขตไลน์ของการ์ด', () => {
  const r = customAggregate({ src: 'session', dim: 'none', measure: 'shifts', chart: 'kpi', shift: 'day', lines: ['L-02'] }, base);
  assert.equal(r.total, 2);
});

test('ยอดผลิต = sessionTotalCount ของกะที่ปิดแล้ว', () => {
  const r = customAggregate({ src: 'session', dim: 'none', measure: 'produced', chart: 'kpi' }, base);
  assert.equal(r.total, 3 * 103); assert.equal(r.notes.notClosed, 1);
});

test('downtime: นาทีเต็มตามกะในขอบเขต · เครื่องยุบเฉพาะรูปแบบ · ไม่ระบุเครื่องไปท้าย + นับแยก', () => {
  const downtimes = [
    { id: 'd1', session_id: 's1', duration_min: 30, ended_at: 'x', machine_no: 'SW-10' },
    { id: 'd2', session_id: 's2', duration_min: 20, ended_at: 'x', machine_no: 'sw10' },
    { id: 'd3', session_id: 's3', duration_min: 90, ended_at: 'x', machine_no: '' },
    { id: 'd4', session_id: 'zz', duration_min: 999, ended_at: 'x', machine_no: 'X' },   // กะไม่อยู่ในช่วง = ไม่นับ
  ];
  const r = customAggregate({ src: 'downtime', dim: 'machine', measure: 'dt_min', chart: 'bar' }, { ...base, downtimes });
  assert.deepEqual(r.rows.map(x => [x.label, x.value]), [['SW-10', 50], ['ไม่ระบุเครื่อง', 90]]);
  assert.equal(r.total, 140); assert.equal(r.notes.vague, 1); assert.equal(r.notes.vagueValue, 90);
  const pr = customParetoRows(r);
  assert.deepEqual(pr.map(x => x.name), ['SW-10']);   // ป้ายคลุมเครือไม่ขึ้นพาเรโต
});

test('ของเสีย: ชิ้น = defectQtyAll (เสีย+สงสัย) · แบ่งตาม MAT', () => {
  const defects = [
    { id: 'f1', session_id: 's1', qty_ng: 3, qty_suspect: 2, prod_orders: { mat_no: 'M1' } },
    { id: 'f2', session_id: 's3', qty_ng: 1, qty_suspect: 0, prod_orders: { mat_no: 'M2' } },
    { id: 'f3', session_id: 's3', qty_ng: 4, qty_suspect: 0, prod_orders: null },
  ];
  const r = customAggregate({ src: 'defect', dim: 'mat', measure: 'ng_qty', chart: 'table' }, { ...base, defects });
  assert.deepEqual(r.rows.map(x => [x.label, x.value]), [['M1', 5], ['M2', 1], ['ไม่ระบุ MAT', 4]]);
  assert.equal(r.total, 10);
});

test('topN ตัดแถว = บอกจำนวนที่ซ่อน · ไม่มีข้อมูล = total null', () => {
  const downtimes = Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, session_id: 's1', duration_min: i + 1, ended_at: 'x', machine_no: `M${i}` }));
  const r = customAggregate({ src: 'downtime', dim: 'machine', measure: 'dt_count', chart: 'bar', topN: 10 }, { ...base, downtimes });
  assert.equal(r.rows.length, 10); assert.equal(r.hidden, 2);
  assert.equal(customAggregate({ src: 'defect', dim: 'none', measure: 'ng_qty', chart: 'kpi' }, base).total, null);
  assert.equal(fmtCustom(null, '%'), '—'); assert.equal(fmtCustom(72.25, '%'), '72.3%');
});

test('ประเภท downtime: ถังขยะที่รู้เครื่อง = แท่งชี้เป้าได้ (เหมือนการ์ดพาเรโตเดิม) · ไม่รู้ทั้งคู่ = คลุมเครือ', () => {
  const downtimes = [
    { id: 'a', session_id: 's1', duration_min: 30, ended_at: 'x', machine_no: 'M-01', dr_downtime_types: { name_th: 'อื่นๆ (นอกแผน)' } },
    { id: 'b', session_id: 's1', duration_min: 10, ended_at: 'x', machine_no: '', dr_downtime_types: { name_th: 'อื่นๆ (นอกแผน)' } },
    { id: 'c', session_id: 's1', duration_min: 20, ended_at: 'x', machine_no: 'M-02', dr_downtime_types: { name_th: 'เครื่องเสีย' } },
  ];
  const r = customAggregate({ src: 'downtime', dim: 'dt_type', measure: 'dt_min', chart: 'pareto' }, { ...base, downtimes });
  assert.equal(r.notes.vague, 1); assert.equal(r.notes.vagueValue, 10);
  assert.deepEqual(customParetoRows(r).map(x => x.value), [30, 20]);
});

/* ── เฟส 2 (10/12): แหล่ง ใบงาน · เซนเซอร์ · KPI + สูตร + drill-down ───────────────────────────── */
import { applyOp, drillTable, calcText, customWfDefKeys, customSensorKinds, kpiEntryStatus, isProdSrc } from '../wfDashCustom.js';
import { statusCounts, leadTime } from '../wfDash.js';
import { scoreDef } from '../kpiSetup.js';

const wfRows = [
  { id: 'w1', def_id: 'D1', status: 'approved', created_at: '2026-12-01T02:00:00Z', closed_at: '2026-12-01T12:00:00Z', doc_no: 'A-1' },
  { id: 'w2', def_id: 'D1', status: 'in_progress', created_at: '2026-12-02T02:00:00Z', closed_at: null, doc_no: 'A-2' },
  { id: 'w3', def_id: 'D2', status: 'approved', created_at: '2026-11-20T02:00:00Z', closed_at: '2026-12-02T02:00:00Z', doc_no: 'B-1' },
  { id: 'w4', def_id: 'D2', status: 'rejected', created_at: '2026-12-03T02:00:00Z', closed_at: '2026-12-03T05:00:00Z', doc_no: 'B-2' },
];
const wfData = { wfRows, from: '2026-12-01', to: '2026-12-03', scale: 'day', defIdOf: (k) => ({ f1: 'D1', f2: 'D2' }[k] || null), defName: (id) => ({ D1: 'ใบ 1', D2: 'ใบ 2' }[id] || null) };

test('ใบงาน: ใบที่เปิดในช่วง = statusCounts · เวลาเดินใบ = leadTime เฉลี่ย (ตามวันอนุมัติ) · กรองใบงานของการ์ด', () => {
  const n = customAggregate({ src: 'wf', dim: 'wf_status', measure: 'wf_count', chart: 'bar' }, wfData);
  assert.equal(n.total, statusCounts(wfRows, wfData).total);
  const lead = customAggregate({ src: 'wf', dim: 'none', measure: 'wf_lead', chart: 'kpi' }, wfData);
  assert.equal(lead.total, Math.round(leadTime(wfRows, wfData).avg * 10) / 10);
  const one = customAggregate({ src: 'wf', def: 'f1', dim: 'wf_def', measure: 'wf_count', chart: 'bar' }, wfData);
  assert.deepEqual(one.rows.map(x => [x.label, x.value]), [['ใบ 1', 2]]);
  assert.equal(customAggregate({ src: 'wf', def: 'gone', dim: 'none', measure: 'wf_count', chart: 'kpi' }, wfData).total, null);
  assert.equal(isProdSrc('wf'), false);
  assert.deepEqual(customWfDefKeys([{ type: 'custom', src: 'wf', def: 'f1' }]), ['f1']);
  assert.equal(customWfDefKeys([{ type: 'custom', src: 'wf', def: '' }]), null);
  assert.deepEqual(customWfDefKeys([{ type: 'custom', src: 'session' }]), []);
  assert.deepEqual(defKeysNeeded([{ type: 'custom', src: 'wf', def: 'f1' }, { type: 'status_count', def: 'f2' }]).sort(), ['f1', 'f2']);
  assert.equal(isProdCard({ type: 'custom', src: 'wf' }), false);
});

const sDaily = [
  { kind_key: 'temp', point: 'P2', day: '2026-12-01', n: 60, v_sum: 600, v_min: 5, v_max: 20 },
  { kind_key: 'temp', point: 'P1', day: '2026-12-01', n: 30, v_sum: 900, v_min: 25, v_max: 35 },
  { kind_key: 'temp', point: 'P1', day: '2026-12-02', n: 90, v_sum: 2700, v_min: 28, v_max: 40 },
  { kind_key: 'vib', point: 'P1', day: '2026-12-02', n: 10, v_sum: 10, v_min: 1, v_max: 1 },
  { kind_key: 'temp', point: 'P1', day: '2026-11-30', n: 10, v_sum: 9999, v_min: 0, v_max: 999 },
];
test('เซนเซอร์: เฉลี่ยถ่วงนาที (Σv_sum ÷ Σn) · สูงสุด/ต่ำสุด · กรองชนิด/จุด/ช่วง · ต้องเลือกชนิด', () => {
  const d = { sensorDaily: sDaily, from: '2026-12-01', to: '2026-12-02', scale: 'day', sensorUnit: '°C' };
  const avg = customAggregate({ src: 'sensor', kind: 'temp', dim: 'point', measure: 's_avg', chart: 'bar' }, d);
  assert.deepEqual(avg.rows.map(x => [x.label, x.value]), [['P1', 30], ['P2', 10]]);
  assert.equal(avg.total, Math.round((4200 / 180) * 100) / 100);
  assert.equal(avg.unit, '°C');
  assert.equal(customAggregate({ src: 'sensor', kind: 'temp', points: ['P1'], dim: 'none', measure: 's_max', chart: 'kpi' }, d).total, 40);
  assert.equal(customAggregate({ src: 'sensor', kind: 'temp', dim: 'none', measure: 's_min', chart: 'kpi' }, d).total, 5);
  const t = customAggregate({ src: 'sensor', kind: 'temp', dim: 'time', measure: 's_avg', chart: 'line' }, { ...d, to: '2026-12-03' });
  assert.equal(t.rows[2].value, null);   // วันไม่มีค่า = null ไม่ใช่ 0
  assert.match(customError({ src: 'sensor', dim: 'none', measure: 's_avg', chart: 'kpi' }), /ชนิดข้อมูล/);
  assert.deepEqual(customSensorKinds([{ type: 'custom', src: 'sensor', kind: 'vib' }, { type: 'custom', src: 'sensor', kind: '' }]), ['vib']);
});

const kDefs = [
  { id: 'k1', year: 2026, name: 'Claim', unit: 'Case', scope_value: 'QA', direction: 'down', target_value: 0, target_compare: '<=', commit_value: 1, commit_compare: '<=' },
  { id: 'k2', year: 2026, name: 'Saving', unit: 'บาท', scope_value: 'MTN', direction: 'up', target_value: 100, target_compare: '>=' },
  { id: 'k3', year: 2026, name: 'ไม่มีค่า', scope_value: 'QA' },
];
const kEnt = [
  { kpi_id: 'k1', month: 10, value: 0 }, { kpi_id: 'k1', month: 11, value: 1 }, { kpi_id: 'k1', month: 12, value: 3 },
  { kpi_id: 'k2', month: 11, value: 150 }, { kpi_id: 'k2', month: 9, value: 10 }, { kpi_id: 'k2', month: 12, value: null },
];
test('KPI: ค่าที่กรอกในช่วงเดือน · สีจาก scoreDef · ค่าจริงต้องเลือก KPI ตัวเดียว · นับ KPI ที่ไม่มีค่า', () => {
  const d = { kpiDefs: kDefs, kpiEntries: kEnt, kpiPlans: {}, from: '2026-10-01', to: '2026-12-31', scale: 'month' };
  const st = customAggregate({ src: 'kpi', dim: 'kpi_status', measure: 'kpi_n', chart: 'bar' }, d);
  assert.equal(st.total, 4);   // k2 เดือน 9 นอกช่วง · ค่า null ไม่นับ
  const exp = {};
  for (const e of kEnt.filter(x => x.value != null && x.month >= 10)) { const s = scoreDef(e.value, kDefs.find(k => k.id === e.kpi_id)).status; exp[s] = (exp[s] || 0) + 1; }
  assert.deepEqual(Object.fromEntries(st.rows.map(x => [x.key, x.value])), exp);
  assert.equal(st.notes.kpiNoValue, 1);
  assert.equal(kpiEntryStatus(kDefs[0], { month: 12, value: 3 }), scoreDef(3, kDefs[0]).status);
  assert.match(customError({ src: 'kpi', dim: 'kpi_month', measure: 'kpi_value', chart: 'line' }), /KPI ตัวเดียว/);
  assert.match(customError({ src: 'kpi', kpi: 'k1', dim: 'kpi_unit', measure: 'kpi_value', chart: 'bar' }), /เดือน/);
  const v = customAggregate({ src: 'kpi', kpi: 'k1', dim: 'kpi_month', measure: 'kpi_value', chart: 'line' }, d);
  assert.deepEqual(v.rows.map(x => [x.key, x.value]), [['2026-10', 0], ['2026-11', 1], ['2026-12', 3]]);
  assert.equal(v.total, 3);   // เดือนล่าสุด
  assert.equal(v.unit, 'Case');
});

test('สูตร: A op B คิดหลังรวมกลุ่ม · ยอดรวม = สูตรของยอดรวม · หาร 0 = null · กลุ่มที่มีแค่ฝั่ง B ไม่หาย', () => {
  assert.equal(applyOp(6, '/', 0), null); assert.equal(applyOp(null, '+', 1), null); assert.equal(applyOp(6, '*', 2), 12);
  const card = normalizeCustom({ src: 'session', dim: 'line', measure: 'calc', chart: 'table', calc: { a: 'produced', op: '/', b: 'shifts' } });
  assert.equal(customError(card), null);
  const r = customAggregate(card, base);
  const prod = customAggregate({ ...card, measure: 'produced' }, base);
  const sh = customAggregate({ ...card, measure: 'shifts' }, base);
  for (const x of r.rows) assert.equal(x.value, Math.round((prod.rows.find(y => y.key === x.key).value / sh.rows.find(y => y.key === x.key).value) * 100) / 100);
  assert.equal(r.total, Math.round((prod.total / sh.total) * 100) / 100);
  assert.equal(r.notes.notClosed, 1);
  const k = customAggregate(normalizeCustom({ src: 'session', dim: 'none', measure: 'calc', chart: 'kpi', calc: { a: 'oee', op: '-', k: '100' } }), base);
  assert.equal(k.total, Math.round((axisOee({ sessions: sessions.filter(s => s.oee != null) }).value - 100) * 100) / 100);
  assert.match(customError({ src: 'session', dim: 'line', measure: 'calc', chart: 'bar', calc: { a: 'produced', op: '/' } }), /ค่าคงที่/);
  assert.match(customError({ src: 'session', dim: 'line', measure: 'calc', chart: 'bar', calc: { a: 'dt_min', op: '/', k: 1 } }), /ตัวชี้วัดตัวแรก/);
  assert.ok(!chartsFor({ dim: 'line', measure: 'calc' }).includes('pareto'));
  assert.equal(calcText(card), 'ยอดผลิต (ชิ้น) ÷ จำนวนกะ');
  /* ไลน์ที่มี downtime 0 ใบ ยังอยู่ในสูตร dt_min ÷ dt_count (B ฝั่งเดียว) */
  const dts = [{ id: 'd1', session_id: 's1', duration_min: 30, ended_at: 'x', machine_no: 'M1' }];
  const dc = customAggregate(normalizeCustom({ src: 'downtime', dim: 'line', measure: 'calc', chart: 'table', calc: { a: 'dt_min', op: '/', b: 'dt_count' } }), { ...base, downtimes: dts });
  assert.deepEqual(dc.rows.map(x => [x.key, x.value]), [['L-01', 30]]);
});

test('drill-down: รายการของกลุ่ม = รายการที่ใช้คิดแท่ง · ผลรวมตรงกับแท่ง · ตัดที่ DRILL_MAX', () => {
  const r = customAggregate({ src: 'session', dim: 'line', measure: 'shifts', chart: 'bar' }, base);
  const g = r.rows.find(x => x.key === 'L-01');
  const t = drillTable({ src: 'session' }, g.items);
  assert.equal(t.total, g.value); assert.equal(t.rows.length, 2);
  assert.deepEqual(t.cols.slice(0, 3), ['วันที่', 'ไลน์', 'กะ']);
  assert.equal(t.rows[0][0], '2026-12-02');   // ล่าสุดก่อน
  const w = customAggregate({ src: 'wf', dim: 'wf_def', measure: 'wf_count', chart: 'bar' }, wfData);
  const wt = drillTable({ src: 'wf' }, w.rows.find(x => x.key === 'D1').items, { defName: wfData.defName });
  assert.equal(wt.rows.length, 2); assert.equal(wt.rows[0][2], 'ใบ 1');
  const many = Array.from({ length: 350 }, (_, i) => ({ r: { day: '2026-12-01', point: `P${i}`, n: 1, v_sum: 1, v_min: 1, v_max: 1 }, d: '2026-12-01' }));
  const mt = drillTable({ src: 'sensor' }, many);
  assert.equal(mt.total, 350); assert.equal(mt.shown, 300);
});

test('16/12 เฟส A: เจาะลงตามเวลา = ยอดรวมนับเฉพาะกะในช่วงที่เจาะ (ไม่นับกะที่โหลดมานอกช่วง)', () => {
  const two = [S('j1', 'L-01', '2026-01-10', 'day', 70), S('d1', 'L-01', '2026-12-10', 'day', 70)];
  const c = normalizeCustom({ src: 'session', dim: 'time', measure: 'produced', chart: 'bar' });
  const year = customAggregate(c, { sessions: two, lines: [], from: '2026-01-01', to: '2026-12-31', scale: 'month' });
  assert.equal(year.total, 206);
  const dec = customAggregate(c, { sessions: two, lines: [], from: '2026-12-01', to: '2026-12-31', scale: 'day' });
  assert.equal(dec.total, 103);
  assert.equal(dec.rows.reduce((a, x) => a + (x.value || 0), 0), 103);
});

test('16/12 เฟส A: ตัวชี้วัดที่สอง — กลุ่มที่มีแค่ในตัวที่สองไม่หาย (ตัวแรก = null)', () => {
  const ss = [S('a', 'L-01', '2026-12-01', 'day', 70), S('b', 'L-02', '2026-12-01', 'day', null)];
  const c = normalizeCustom({ src: 'session', dim: 'line', measure: 'oee', measure2: 'shifts', chart: 'table', topN: 0 });
  const r = customAggregate(c, { sessions: ss, lines: [], from: '2026-12-01', to: '2026-12-03', scale: 'day' });
  assert.deepEqual(r.rows.map(x => [x.key, x.value, x.value2]), [['L-01', 70, 1], ['L-02', null, 1]]);
  assert.equal(r.total2, 2);
});
