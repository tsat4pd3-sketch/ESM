/* 🧪 บั๊กจากการตรวจโค้ด ข้อ 33-105 (01/01/2027) — กันไม่ให้กลับมา */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { effQty } from '../materialRequest.js';
import { combineBookings, inTransitByItem } from '../suFlow.js';
import { buildLineWip } from '../lineWipLedger.js';
import { vendorHoldMin, holdIntervals, tripsBeforeResend } from '../mtnVendor.js';
import { nextCalDue } from '../qaBacklog.js';
import { partRollup } from '../npi.js';
import { demandByDay } from '../demandSupply.js';
import { stockLevel } from '../stockTrust.js';
import { sumOrders } from '../wipChain.js';
import { pointDueStatus } from '../fixturePoints.js';
import { summarizeMachineHistory } from '../machineRepairHistory.js';
import { operatingMinutesByLine } from '../mtnMetrics.js';
import { buildBoardCards } from '../boardCards.js';
import { guessYear } from '../../../scripts/acct-import/import_base.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

/* dbWrite.js ผูกกับ Toast (jsx) import ตรงใน node ไม่ได้ — หยิบเฉพาะฟังก์ชันจากไฟล์จริง */
const replaceChildren = (await import('data:text/javascript,' + encodeURIComponent(read('src/utils/dbWrite.js').match(/export async function replaceChildren[\s\S]*?\n\}/)[0]))).replaceChildren;

test('ใบเบิก: สโตร์กรอก 0 = 0 · ยังไม่กรอก = จำนวนที่ขอ', () => {
  assert.equal(effQty({ qty: 5, qty_issued: 0 }), 0);
  assert.equal(effQty({ qty: 5, qty_issued: null }), 5);
  assert.equal(effQty({ qty: 5, qty_issued: 3 }), 3);
});

test('Store Usage: ของค้างจ่ายจากใบเบิก/รอบอื่น ต้องมีแถวในรวมยอด', () => {
  const r = combineBookings({ month: '2027-01', requests: [{ item_id: 'x', qty: 4, issued_qty: 0, su_items: { id: 'x', name: 'ถุงมือ', store_qty: 0 } }] });
  assert.equal(r.length, 1);
  assert.equal(r[0].need, 4);
});

test('Store Usage ตรวจนับ: ของที่เตรียมแล้วยังไม่รับ รวมรายสินค้า', () => {
  assert.deepEqual(inTransitByItem([{ lines: [{ item_id: 'x', issued_qty: 5, received_qty: 2, short_qty: 1 }, { item_id: 'y', issued_qty: 3, received_qty: 3 }] }, { lines: [{ item_id: 'x', issued_qty: 4 }] }]), { x: 6 });
});

test('WIP ไลน์: ตรวจนับแล้วเริ่มจากยอดที่นับ ไม่หักของก่อนนับซ้ำ', () => {
  const txns = [
    { type: 'issue', mat_no: 'X', qty: 100, work_date: '2026-12-01', created_at: '2026-12-01T02:00:00Z' },
    { type: 'adjust', mat_no: 'X', qty: -70, work_date: '2026-12-10', created_at: '2026-12-10T02:00:00Z', note: 'ตรวจนับหน้างาน' },   // นับได้ 30
    { type: 'issue', mat_no: 'X', qty: 20, work_date: '2026-12-11', created_at: '2026-12-11T02:00:00Z' },
  ];
  const ord = (qty, at) => ({ matNo: 'A', qty, qtyOk: qty, confirmed: true, workDate: at.slice(0, 10), openedAt: at, confirmedAt: at });
  const orders = [ord(70, '2026-12-05T02:00:00Z'), ord(10, '2026-12-12T02:00:00Z')];
  const out = buildLineWip({ txns, orders, bomOf: () => [{ mat_no: 'X', qty_per_unit: 1 }] });
  const x = (out.parts || out.rows || Object.values(out)).find(r => r.mat_no === 'X');
  assert.equal(x.shouldRemain, 40);   // 30 + 20 − 10 (เดิม = −30)
});

test('ส่งซ่อมนอก 2 รอบ: เวลารอบแรกไม่หาย', () => {
  const first = { vendor_sent_at: '2026-12-01T00:00:00Z', vendor_back_at: '2026-12-01T10:00:00Z', supplier: 'A' };
  const trips = tripsBeforeResend(first);
  assert.equal(trips.length, 1);
  const o = { vendor_trips: trips, vendor_sent_at: '2026-12-02T00:00:00Z', vendor_back_at: '2026-12-02T05:00:00Z' };
  assert.equal(vendorHoldMin(o), 900);
  assert.equal(holdIntervals(o).length, 2);
  assert.equal(vendorHoldMin(first), 600);   // ใบเดิมไม่เปลี่ยน
  assert.deepEqual(tripsBeforeResend({}), []);
});

test('วันสอบเทียบ: สิ้นเดือนไม่ล้นไปเดือนถัดไป', () => {
  assert.equal(nextCalDue({ last_calibrated: '2026-08-31', cal_freq_months: 6 }), '2027-02-28');
  assert.equal(nextCalDue({ last_calibrated: '2026-08-15', cal_freq_months: 6 }), '2027-02-15');
});

test('NPI: พาร์ทที่พัก/ยกเลิก = ไฟเทา ไม่นับเลยกำหนด', () => {
  const ph = [{ id: 'p', seq: 1, planned_end: '2026-01-01', status: 'in_progress' }];
  const dl = [{ id: 'd', phase_id: 'p', due_date: '2026-01-01', status: 'pending' }];
  for (const status of ['on_hold', 'cancelled']) {
    const r = partRollup({ status }, ph, dl, '2027-01-01');
    assert.equal(r.light, 'grey'); assert.equal(r.overdue, 0);
  }
});

test('demand: order ในช่วงเดียวกันเป็นส่วนหนึ่งของ forecast ไม่บวกซ้ำ', () => {
  const { byDay } = demandByDay([{ due_date: '2026-09-01', qty: 500 }], [{ period_month: '2026-09-01', qty: 700, source: 'edi' }], 7);
  const sum = Object.values(byDay).reduce((s, v) => s + (v.order > 0 ? v.order : v.forecast), 0);
  assert.equal(Math.round(sum), 700);
});

test('สต็อกต่ำกว่า MIN เทียบเป็นชิ้น', () => {
  assert.equal(stockLevel({ qty: 91, pack: 10, min: 85, max: 300 }).key, 'ok');
  assert.equal(stockLevel({ qty: 84, pack: 10, min: 85, max: 300 }).key, 'low');
});

test('WIP ระหว่างขั้น: เปิดก่อนนับ แต่ confirm หลังนับ = นับ', () => {
  const t = Date.parse('2026-12-10T05:00:00Z');
  const o = { mat_no: 'A', line_name: 'L', status: 'confirmed', qty: 5, qty_ok: 5, opened_at: '2026-12-10T04:00:00Z', confirmed_at: '2026-12-10T06:00:00Z' };
  assert.equal(sumOrders([o], t).byMat.A, 5);
  assert.equal(sumOrders([{ ...o, confirmed_at: '2026-12-10T04:30:00Z' }], t).byMat.A, undefined);
});

test('จุด shim: นับวันครบกำหนดเป็นวันปฏิทิน', () => {
  const p = { interval_days: 7, last_check_at: '2026-12-01T08:00:00Z' };
  const d = (iso) => pointDueStatus(p, { nowMs: Date.parse(iso) }).daysLeft;
  assert.equal(d('2026-12-08T01:00:00Z'), 0);
  assert.equal(d('2026-12-09T01:00:00Z'), -1);
});

test('ประวัติซ่อม: ใบยกเลิก/โอนทีมไม่นับเป็นการซ่อม', () => {
  const o = (id, status) => ({ id, status, reported_at: '2026-12-01T01:00:00Z', symptom: 'x' });
  const a = summarizeMachineHistory([o(1, 'closed'), o(2, 'cancelled'), o(3, 'transferred')]);
  const b = summarizeMachineHistory([o(1, 'closed')]);
  assert.equal(JSON.stringify(a.pareto ?? a.problems), JSON.stringify(b.pareto ?? b.problems));
});

test('เวลาเดินเครื่อง: เปิดกะ 2 ใบในไลน์เดียวกันยังบวกกัน', () => {
  const s = (id) => ({ id, line_name: 'L', work_date: '2026-12-01', shift: 'day', status: 'closed', shift_min: 100 });
  const r = operatingMinutesByLine([s(1), s(2)]);
  assert.equal([...r.slots.get('L').values()][0], r.byLine.get('L'));
});

test('บอร์ดการ์ด: ใบยกเลิก/กะหน้ารับไปแล้ว ไม่อยู่บนบอร์ด', () => {
  const S = (status) => [{ id: 's', line_name: 'L', orders: [{ id: 'o', status, mat_no: 'A', qty: 1, opened_at: '2026-12-01T02:00:00Z' }] }];
  const n = (st) => JSON.stringify(buildBoardCards(S(st), {})).includes('"o"');
  for (const st of ['cancelled', 'imported', 'carry_over']) assert.equal(n(st), false, st);
});

test('replaceChildren: เขียนชุดใหม่ไม่สำเร็จ = ห้ามลบของเดิม', async () => {
  let deleted = false;
  const client = (err) => ({ from: () => ({
    upsert: () => ({ select: async () => (err ? { error: { message: 'x' } } : { data: [{ id: 1 }] }) }),
    delete: () => { deleted = true; const q = { eq: () => q, not: () => q, then: (f) => f({ error: null }) }; return q; },
  }) });
  assert.equal((await replaceChildren(client(true), 't', { parent: 'p', parentId: 1, rows: [{}], onConflict: 'a' })).message, 'x');
  assert.equal(deleted, false);
  assert.equal(await replaceChildren(client(false), 't', { parent: 'p', parentId: 1, rows: [{}], onConflict: 'a' }), null);
  assert.equal(deleted, true);
});

test('นำเข้าบัญชี: ไฟล์เดือน 12 ไม่มีปี นำเข้าเดือน 1 = ปีก่อน', () => {
  const now = new Date('2027-01-05T03:00:00Z');
  assert.equal(guessYear(12, now), 2026);
  assert.equal(guessYear(1, now), 2027);
});

test('🛡️ PR รับหลายรอบ + PM ปิดเอง + ส่งนอกซ้ำ: จอกับ migration ต้องมาคู่กัน', () => {
  assert.match(read('src/components/MtnPurchase.jsx'), /p_close: !wait/);
  assert.match(read('supabase/migrations/20270101b_pr_partial_receive_dr.sql'), /p_close boolean default true/);
  assert.match(read('src/pages/PmCoordination.jsx'), /manual_done_at: done/);
  assert.match(read('supabase/migrations/20270101c_pm_plan_manual_done_dr.sql'), /greatest\(v_last, manual_done_at\)/);
  assert.match(read('src/pages/MtnRepair.jsx'), /vendor_trips: tripsBeforeResend\(o\)/);
  assert.match(read('supabase/migrations/20270101d_mtn_vendor_trips_dr.sql'), /vendor_trips jsonb/);
});
