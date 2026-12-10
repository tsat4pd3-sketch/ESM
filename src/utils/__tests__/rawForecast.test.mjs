import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRawForecast, isPurchasedAccMat } from '../rawForecast.js';

const NOW = Date.parse('2026-12-09T03:00:00Z');
const ACC = [
  { child_mat_no: '20000001', part_name: 'ชิ้น A', pending_qty: 80, updated_at: '2026-12-08T00:00:00Z' },
  { child_mat_no: '20000002', part_name: 'ชิ้น B', pending_qty: 30, updated_at: '2026-12-08T00:00:00Z' },
  { child_mat_no: '20000003', part_name: 'ไม่ตั้งล็อต', pending_qty: 999, updated_at: '2026-12-08T00:00:00Z' },
  { child_mat_no: '20000004', part_name: 'ไม่มี BOM', pending_qty: 10, updated_at: '2026-12-08T00:00:00Z' },
  { child_mat_no: '50000009', part_name: 'ของซื้อ', pending_qty: 50, updated_at: '2026-12-08T00:00:00Z' },
  { child_mat_no: '20000005', part_name: 'ศูนย์', pending_qty: 0 },
];
const LOTS = { '20000001': 100, '20000002': 200, '20000004': 50, '50000009': 100 };
const BOM = {
  '20000001': [{ mat_no: '50000001', part_name: 'เหล็ก', qty_per_unit: 0.5 }, { mat_no: '50000002', part_name: 'น็อต', qty_per_unit: 2 }],
  '20000002': [{ mat_no: '50000001', part_name: 'เหล็ก', qty_per_unit: 1 }],
};

test('จำนวน = lot × qty_per_unit (สูตรเดียวกับ trigger) · รวมต่อวัตถุดิบ · ใกล้ครบขึ้นก่อน', () => {
  const r = buildRawForecast({ accumulator: ACC, lotSizeMap: LOTS, bomByChild: BOM, now: NOW });
  assert.equal(r.bomFailed, false);
  const steel = r.items.find(i => i.raw_mat_no === '50000001');
  assert.equal(steel.qty, 100 * 0.5 + 200 * 1);
  assert.equal(steel.sources[0].child_mat_no, '20000001');   // 80% มาก่อน 15%
  assert.equal(steel.maxPct, 80);
  assert.equal(r.items.find(i => i.raw_mat_no === '50000002').qty, 200);
});

test('กองที่พยากรณ์ไม่ได้ต้องนับ ห้ามกลืน: ไม่ตั้งล็อต · ไม่มี BOM · ของซื้อแยก', () => {
  const r = buildRawForecast({ accumulator: ACC, lotSizeMap: LOTS, bomByChild: BOM, now: NOW });
  assert.equal(r.noLot, 1);
  assert.deepEqual(r.noBom, ['20000004']);
  assert.equal(r.purchased, 1);
  assert.ok(!r.items.some(i => i.sources.some(s => s.child_mat_no === '50000009')));
});

test('BOM อ่านไม่ได้ (null) = bomFailed ห้ามคืนลิสต์ว่างแบบ "ไม่มีอะไร"', () => {
  const r = buildRawForecast({ accumulator: ACC, lotSizeMap: LOTS, bomByChild: null, now: NOW });
  assert.equal(r.bomFailed, true);
  assert.equal(r.items.length, 0);
  assert.equal(r.sources, 3);
});

test('ของซื้อ = 3xx/5xx', () => {
  assert.equal(isPurchasedAccMat('30001'), true);
  assert.equal(isPurchasedAccMat('50001'), true);
  assert.equal(isPurchasedAccMat('20001'), false);
});
