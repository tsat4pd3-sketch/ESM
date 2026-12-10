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

test('chartsFor: ไม่แบ่ง = ตัวเลขเท่านั้น · เส้น = แกนเวลา · พาเรโต = ค่ารวมได้ที่ไม่ใช่แกนเวลา', () => {
  assert.deepEqual(chartsFor({ dim: 'none', measure: 'oee' }), ['kpi']);
  assert.deepEqual(chartsFor({ dim: 'line', measure: 'oee' }), ['kpi', 'bar', 'table']);
  assert.deepEqual(chartsFor({ dim: 'time', measure: 'oee' }), ['kpi', 'bar', 'line', 'table']);
  assert.deepEqual(chartsFor({ dim: 'machine', measure: 'dt_min' }), ['kpi', 'bar', 'pareto', 'table']);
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
