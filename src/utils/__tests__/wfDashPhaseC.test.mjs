/* 🧩 wfDashCustom เฟส C ข้อ 19 (22/12 · user "ทำเลยสิ") — สูตรหลายตัว · คิดตามเวลา · PPM */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customAggregate, customError, normalizeCustom, calcText, evalCalc, calcTerms, bucketSpan, tcalcAllowed, needsCustomDefects } from '../wfDashCustom.js';
import { axisOee } from '../obeyaKpi.js';
import { ppmFromDefects } from '../oee.js';

const S = (id, line, date, oee, extra = {}) => ({ id, line_name: line, work_date: date, shift: 'day', status: oee == null ? 'open' : 'closed',
  shift_min: 480, oee, oee_a: oee == null ? null : 90, oee_p: oee == null ? null : 85, oee_q: oee == null ? null : 98, actual_qty: 100, qty_ng: 2, qty_suspect: 1, qty_repair: 0, ...extra });

test('evalCalc: × ÷ ก่อน + − · ไม่มีค่า/หารศูนย์ = null · 2 ตัวเหมือนเดิม', () => {
  assert.equal(evalCalc([2, 3, 4], ['+', '*']), 14);
  assert.equal(evalCalc([10, 2, 3], ['-', '-']), 5);
  assert.equal(evalCalc([10, 4, 2, 1], ['/', '*', '+']), 6);
  assert.equal(evalCalc([10, 0], ['/']), null);
  assert.equal(evalCalc([10, null, 3], ['+', '+']), null);
  assert.equal(evalCalc([7, 2], ['-']), 5);
});

test('สูตร 3 ตัว: ยอดผลิต ÷ จำนวนกะ − 3 (× ÷ ก่อน + −) · ค่ารวม = สูตรของยอดรวม', () => {
  const ss = [S('a', 'L-01', '2026-12-01', 70), S('b', 'L-01', '2026-12-02', 80), S('c', 'L-02', '2026-12-01', 60)];
  const c = normalizeCustom({ src: 'session', dim: 'line', measure: 'calc', chart: 'table', topN: 0,
    calc: { a: 'produced', op: '/', b: 'shifts', more: [{ op: '-', m: '', k: '3' }] } });
  assert.equal(customError(c), null);
  assert.equal(calcText(c), 'ยอดผลิต (ชิ้น) ÷ จำนวนกะ − 3');
  const r = customAggregate(c, { sessions: ss, lines: [], from: '2026-12-01', to: '2026-12-03', scale: 'day' });
  assert.equal(r.rows.find(x => x.key === 'L-01').value, 100);   // 206/2 − 3
  assert.deepEqual(r.rows.find(x => x.key === 'L-01').t, [206, 2, 3]);
  assert.equal(r.total, 100);                                     // 309/3 − 3
  assert.equal(r.parts.length, 3);
});

test('สูตรหลายตัว: ตัวที่ผิด/เกิน 4 ตัว = ข้อผิด · การ์ดเก่า (2 ตัว) ใช้ได้เหมือนเดิม', () => {
  const ok = { src: 'session', dim: 'line', measure: 'calc', chart: 'bar', calc: { a: 'produced', op: '/', b: 'shifts' } };
  assert.equal(customError(ok), null);
  assert.equal(calcTerms(ok).terms.length, 2);
  assert.match(customError({ ...ok, calc: { ...ok.calc, more: [{ op: '+', m: 'dt_min' }] } }), /ตัวที่ 3/);
  assert.match(customError({ ...ok, calc: { ...ok.calc, more: [{ op: '+', m: '', k: '' }] } }), /ตัวที่ 3/);
  assert.match(customError({ ...ok, calc: { ...ok.calc, more: [{ op: '+', k: 1 }, { op: '+', k: 1 }, { op: '+', k: 1 }] } }), /ไม่เกิน 4/);
});

test('bucketSpan: วัน/สัปดาห์/เดือน/ปี', () => {
  assert.deepEqual(bucketSpan('2026-02', 'month'), ['2026-02-01', '2026-02-28']);
  assert.deepEqual(bucketSpan('2026-12', 'month'), ['2026-12-01', '2026-12-31']);
  assert.deepEqual(bucketSpan('2026-12-14', 'week'), ['2026-12-14', '2026-12-20']);
  assert.deepEqual(bucketSpan('2026', 'year'), ['2026-01-01', '2026-12-31']);
});

const months = [S('m1', 'L-01', '2026-09-10', 60, { actual_qty: 100 }), S('m2', 'L-01', '2026-10-10', 70, { actual_qty: 200 }),
  S('m3', 'L-01', '2026-11-10', 80, { actual_qty: 300 }), S('m4', 'L-01', '2026-12-10', 90, { actual_qty: 400 })];
const mData = { sessions: months, lines: [], from: '2026-09-01', to: '2026-12-31', scale: 'month' };

test('เทียบช่วงก่อน: แท่งแรก null · ค่ารวม = แท่งสุดท้าย · % ใช้ค่าสัมบูรณ์ของตัวหาร', () => {
  const c = normalizeCustom({ src: 'session', dim: 'time', measure: 'oee', chart: 'bar', tcalc: 'prev' });
  assert.ok(tcalcAllowed(c));
  const r = customAggregate(c, mData);
  assert.deepEqual(r.rows.map(x => x.value), [null, 10, 10, 10]);
  assert.deepEqual(r.rows.map(x => x.base), [60, 70, 80, 90]);
  assert.equal(r.total, 10);
  const p = customAggregate({ ...c, tcalc: 'prev_pct' }, mData);
  assert.equal(p.rows[1].value, 16.67); assert.equal(p.unit, '%');
});

test('สะสมตั้งแต่ต้นปี: OEE ถ่วงใหม่จากกะทั้งช่วง (ไม่ใช่เฉลี่ยของเฉลี่ย) · ช่วงไม่เริ่ม ม.ค. = บอกจอ', () => {
  const c = normalizeCustom({ src: 'session', dim: 'time', measure: 'oee', chart: 'line', tcalc: 'ytd' });
  const r = customAggregate(c, mData);
  const want = Math.round(axisOee({ sessions: months.slice(0, 2) }).value * 10) / 10;
  assert.equal(r.rows[1].value, want);
  assert.equal(r.notes.ytdFrom, '2026-09-01');
  const pc = customAggregate({ ...c, measure: 'produced' }, mData);
  assert.deepEqual(pc.rows.map(x => x.value), [103, 306, 609, 1012]);   // sessionTotalCount สะสม
});

test('ค่าเฉลี่ยเคลื่อนที่: แท่งไม่ครบ N = null · ค่ารวมได้ ÷ N · OEE คิดใหม่ทั้งหน้าต่าง', () => {
  const c = normalizeCustom({ src: 'session', dim: 'time', measure: 'produced', chart: 'line', tcalc: 'ma', maN: 3 });
  assert.equal(customError(c), null);
  const r = customAggregate(c, mData);
  assert.deepEqual(r.rows.map(x => x.value), [null, null, 203, 303]);   // (103+203+303)/3 · (203+303+403)/3
  const o = customAggregate({ ...c, measure: 'oee' }, mData);
  assert.equal(o.rows[3].value, Math.round(axisOee({ sessions: months.slice(1) }).value * 10) / 10);
  assert.match(customError({ ...c, maN: 5 }), /จำนวนช่วง/);
});

test('คิดตามเวลา: ใช้ได้เฉพาะแกนเวลา ไม่มีมิติที่สอง/ตัวชี้วัดที่สอง · normalize ล้างให้', () => {
  assert.equal(tcalcAllowed({ dim: 'line' }), false);
  assert.equal(tcalcAllowed({ dim: 'time', measure2: 'shifts' }), false);
  assert.match(customError({ src: 'session', dim: 'line', measure: 'oee', chart: 'bar', tcalc: 'ytd' }), /คิดตามเวลา/);
  assert.equal(normalizeCustom({ src: 'session', dim: 'line', measure: 'oee', tcalc: 'ytd' }).tcalc, '');
});

test('สูตร + คิดตามเวลา: สะสมของสูตร = สูตรของยอดสะสม', () => {
  const c = normalizeCustom({ src: 'session', dim: 'time', measure: 'calc', chart: 'bar', tcalc: 'ytd', calc: { a: 'produced', op: '/', b: 'shifts' } });
  const r = customAggregate(c, mData);
  assert.equal(r.rows[3].value, 253);   // 1012 / 4
});

test('PPM = ppmFromDefects ของกลาง · กะที่ยังไม่ปิดไม่นับ · งานทดลองกันออกและนับแยก · ต้องโหลดแถวของเสีย', () => {
  const ss = [S('a', 'L-01', '2026-12-01', 70, { actual_qty: 990 }), S('b', 'L-02', '2026-12-01', 80, { actual_qty: 500 }), S('c', 'L-01', '2026-12-02', null)];
  const defects = [
    { session_id: 'a', qty_ng: 10, qty_suspect: 0, excl_from_q: false },
    { session_id: 'a', qty_ng: 5, qty_suspect: 0, is_trial: true },
    { session_id: 'c', qty_ng: 50, qty_suspect: 0, excl_from_q: false },
  ];
  const c = normalizeCustom({ src: 'session', dim: 'line', measure: 'ppm', chart: 'bar', topN: 0 });
  assert.equal(customError(c), null);
  assert.ok(needsCustomDefects([{ ...c, type: 'custom' }]));
  assert.ok(!needsCustomDefects([{ ...c, measure: 'oee', type: 'custom' }]));
  const r = customAggregate(c, { sessions: ss, defects, lines: [], from: '2026-12-01', to: '2026-12-03', scale: 'day' });
  assert.equal(r.rows.find(x => x.key === 'L-01').value, ppmFromDefects(defects.slice(0, 2), 990).ppm);
  assert.equal(r.rows.find(x => x.key === 'L-01').value, 10000);
  assert.equal(r.rows.find(x => x.key === 'L-02').value, 0);
  assert.equal(r.total, ppmFromDefects(defects.slice(0, 2), 1490).ppm);
  assert.equal(r.notes.notClosed, 1); assert.equal(r.notes.ppmTrial, 5);
});

test('PPM ตัดสินจากสถานะกะ ไม่ใช่ OEE: กะปิดที่ไม่มี Cycle Time (OEE ว่าง) ยังนับ · กะเปิดอยู่ไม่นับ', () => {
  const ss = [S('x', 'L-01', '2026-12-01', null, { status: 'closed', actual_qty: 990 }),
    S('y', 'L-01', '2026-12-01', null, { status: 'pending_close', actual_qty: 0 }),
    S('z', 'L-01', '2026-12-02', null, { status: 'open', actual_qty: 500 })];
  const defects = [{ session_id: 'x', qty_ng: 10, qty_suspect: 0, excl_from_q: false }, { session_id: 'z', qty_ng: 40, qty_suspect: 0, excl_from_q: false }];
  const c = normalizeCustom({ src: 'session', dim: 'line', measure: 'ppm', chart: 'bar', topN: 0 });
  const r = customAggregate(c, { sessions: ss, defects, lines: [], from: '2026-12-01', to: '2026-12-03', scale: 'day' });
  assert.equal(r.total, 10000);
  assert.equal(r.total, ppmFromDefects(defects.slice(0, 1), 990).ppm);
  assert.equal(r.notes.notClosed, 1);
});
