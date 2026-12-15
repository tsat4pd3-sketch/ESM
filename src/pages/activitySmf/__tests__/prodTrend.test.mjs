import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKeys, monthKeys, keyFn, oeeByPart, lossStack } from '../prodTrend.js';
import { lineBuckets } from '../oeeLine.js';

test('dayKeys รวมปลาย · กลับด้านได้ · ไม่ตัดช่วง (09/12 ถอดเพดาน 62 วัน)', () => {
  assert.deepEqual(dayKeys('2026-12-01', '2026-12-03').keys, ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.deepEqual(dayKeys('2026-12-03', '2026-12-01').keys.length, 3);
  const r = dayKeys('2026-01-01', '2026-12-31');
  assert.equal(r.keys.length, 365); assert.equal(r.from, '2026-01-01'); assert.equal(r.to, '2026-12-31');
});

test('monthKeys + keyFn', () => {
  assert.equal(monthKeys(2026)[11], '2026-12');
  assert.equal(keyFn('month')({ work_date: '2026-12-07' }), '2026-12');
  assert.equal(keyFn('day')({ work_date: '2026-12-07' }), '2026-12-07');
  assert.equal(keyFn('shift')({ shift: 'night' }), 'night');
});

test('lineBuckets รายวัน: ถังไม่มีกะ = null · SPH Gross ≤ Net · dtLoss แยก 6 Big Loss · NG พาเรโตนับของสงสัยด้วย', () => {
  const sessions = [
    { id: 1, work_date: '2026-12-01', shift: 'day', shift_min: 480, oee: 60, oee_a: 75, oee_p: 90, oee_q: 99, actual_qty: 900, qty_ng: 5 },
    { id: 2, work_date: '2026-12-01', shift: 'night', shift_min: 480, oee: 50, oee_a: 50, oee_p: 100, oee_q: 100, actual_qty: 600, qty_ng: 0 },
  ];
  const orders = [{ session_id: 1, mat_no: 'A', qty_actual: 1800 }, { session_id: 2, mat_no: 'A', qty_actual: 1200 }];
  const downtimes = [
    { session_id: 1, duration_min: 30, type: { name_th: 'Set up', six_big_loss: 'setup' } },
    { session_id: 2, duration_min: 20, type: { name_th: 'เครื่องเสีย', six_big_loss: 'breakdown' } },
  ];
  const defects = [{ session_id: 1, qty_ng: 3, qty_suspect: 2, prod_orders: { mat_no: 'A' }, dr_defect_types: { name_th: 'ครีบ' } }];
  const r = lineBuckets({ keyOf: keyFn('day'), keys: ['2026-12-01', '2026-12-02'], sessions, orders, downtimes, defects, partName: (m) => (m === 'A' ? 'พาร์ท A' : null) });
  const d1 = r.buckets[0].v;
  assert.equal(r.buckets[1].v, null);
  assert.equal(d1.shifts, 2);
  assert.ok(d1.sphGross <= d1.sph);
  assert.equal(d1.sphGross, Math.round((3000 / 16) * 10) / 10);
  assert.deepEqual(d1.dtLoss, { setup: 30, breakdown: 20 });
  assert.equal(d1.smedN, 1);
  assert.deepEqual(r.ngTypes, [{ name: 'ครีบ', label: null, n: 1, qty: 5 }]);
  assert.equal(r.ngParts[0].label, 'พาร์ท A');
  const st = lossStack(r.buckets, ['setup', 'breakdown', 'minor_stop']);
  assert.deepEqual(st[0], { k: '2026-12-01', setup: 30, breakdown: 20, minor_stop: 0 });
  assert.deepEqual(st[1], { k: '2026-12-02', setup: null, breakdown: null, minor_stop: null });
});

test('oeeByPart: ตัวตั้งรวม ÷ ตัวหารรวม · เรียง OEE น้อยก่อน', () => {
  const base = { name: 'X', pNo: 'P', customer: 'C', totalMin: 100, plannedLossMin: 0, unplannedLossMin: 0 };
  const rows = [
    { ...base, mats: ['A'], loadMin: 100, runMin: 50, stdMin: 50, pcs: 100, good: 100, ng: 0, qBasePcs: 100 },
    { ...base, mats: ['A'], loadMin: 100, runMin: 100, stdMin: 50, pcs: 100, good: 100, ng: 0, qBasePcs: 100 },
    { ...base, mats: ['B'], loadMin: 100, runMin: 100, stdMin: 100, pcs: 10, good: 10, ng: 0, qBasePcs: 10 },
  ];
  const g = oeeByPart(rows);
  assert.equal(g[0].key, 'A'); assert.equal(g[0].n, 2);
  assert.equal(g[0].A, 75); assert.equal(g[0].P, Math.round((100 / 150) * 1000) / 10);
  assert.equal(g[1].oee, 100);
});

test('lineBuckets: กะนอกถังที่ขอ ไม่นับในยอดรวม', () => {
  const sessions = [{ id: 1, work_date: '2026-12-01', shift: 'day', shift_min: 480, oee: 60, oee_a: 75, oee_p: 90, oee_q: 99, actual_qty: 10 },
    { id: 2, work_date: '2025-01-01', shift: 'day', shift_min: 480, oee: 10, oee_a: 10, oee_p: 10, oee_q: 10, actual_qty: 10 }];
  const r = lineBuckets({ keyOf: keyFn('day'), keys: ['2026-12-01'], sessions });
  assert.equal(r.total.shifts, 1);
});
