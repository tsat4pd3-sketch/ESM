/* ══ OEE รวมหลายกะ/หลายพาร์ท — `oeeAggOf()` · `sumOeeAgg()` (oee.js · 09/12) ══
   ที่มา: user ทัก /oee-analytics แท็บแนวโน้ม "OEE ในตารางกับกราฟต่างกัน … แบบนี้ไม่ single truth"
   (กราฟอ่านค่าที่ประทับ + เฉลี่ยถ่วง % รายกะ · ตารางคิดสด + ตัวตั้งรวม ÷ ตัวหารรวม ⇒ 84 vs 91 บนกะชุดเดียวกัน)
   ล็อก 4 อย่าง:
   1. `sumOeeAgg([R.agg])` = A/P/Q/OEE ของกะนั้นเป๊ะ (ตัวรวมไม่เปลี่ยนเลขรายกะ)
   2. กะที่ทำพาร์ทเดียว ⇒ ตัวตั้ง/ตัวหารรายพาร์ท = ของกะ (แถวในตาราง = จุดบนกราฟ)
   3. %P ตัดที่ 100% **ต่อกะ** ก่อนรวม (คำสั่ง user 09/12 ข้อ a) — กะที่ %P ทะลุห้ามดันกะอื่น
   4. ขาที่ไม่มีค่า (null) ไม่ถ่วง ≠ นับเป็น 0% */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSessionOee, oeeAggOf, sumOeeAgg } from '../oee.js';

const WD = '2026-09-22';
const sess = (o = {}) => ({ work_date: WD, shift: 'day', line_name: 'L', start_time: '08:00:00', end_time: '17:30:00', ...o });
/* timestamp ห้ามมี `Z` — กรอบกะสร้างด้วยเวลาเครื่อง (ดู computeSessionOee.test.mjs) */
const ord = (o = {}) => ({ id: o.id || 'o1', mat_no: 'M1', status: 'confirmed', qty: 100,
  opened_at: `${WD}T09:00:00`, confirmed_at: `${WD}T16:00:00`, ...o });
const P = [{ mat_no: 'M1', name: 'PART', p_no: 'PN1', cycle_time_sec: 60, pair_mat_no: null },
           { mat_no: 'M2', name: 'OTHER', p_no: 'PN2', cycle_time_sec: 30, pair_mat_no: null }];
const near = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 1e-9);

test('1. ตัวรวมกับกะเดียว = เลขของกะนั้นเป๊ะ', () => {
  const dt = [{ id: 'd', duration_min: 30, started_at: `${WD}T10:00:00`, ended_at: `${WD}T10:30:00`,
    dr_downtime_types: { category: 'unplanned' } }];
  const R = computeSessionOee({ session: sess(), orders: [ord()], products: P, downtimes: dt,
    defects: [{ id: 'f', qty_ng: 3, prod_orders: { mat_no: 'M1' } }], endTime: '17:30:00' });
  const t = sumOeeAgg([R.agg]);
  assert.ok(near(t.A, R.A) && near(t.P, R.P) && near(t.Q, R.Q) && near(t.oee, R.oee));
});

test('2. กะพาร์ทเดียว — ตัวตั้ง/ตัวหารรายพาร์ท = ของกะ (รวมใบหยุดนอกช่วงใบงาน)', () => {
  /* ใบหยุด 08:10–08:50 อยู่ก่อนเปิดใบงาน (09:00) — ระดับกะหัก ระดับพาร์ทเดิมไม่หัก */
  const dt = [{ id: 'd', duration_min: 40, started_at: `${WD}T08:10:00`, ended_at: `${WD}T08:50:00`,
    dr_downtime_types: { category: 'unplanned' } }];
  const R = computeSessionOee({ session: sess(), orders: [ord()], products: P, downtimes: dt, endTime: '17:30:00' });
  assert.equal(R.byProduct.length, 1);
  assert.deepEqual(R.byProduct[0].agg, R.agg);
  assert.ok(near(sumOeeAgg([R.byProduct[0].agg]).oee, R.oee));
});

test('2b. กะหลายพาร์ท — แต่ละพาร์ทใช้ช่วงใบงานของตัวเอง (ไม่ยืมของกะ)', () => {
  const R = computeSessionOee({ session: sess(), products: P, endTime: '17:30:00', orders: [
    ord({ id: 'a', mat_no: 'M1', opened_at: `${WD}T09:00:00`, confirmed_at: `${WD}T12:00:00` }),
    ord({ id: 'b', mat_no: 'M2', opened_at: `${WD}T13:00:00`, confirmed_at: `${WD}T16:00:00` }),
  ] });
  assert.equal(R.byProduct.length, 2);
  for (const g of R.byProduct) assert.notDeepEqual(g.agg, R.agg);
});

test('3. 🔴 %P ตัดที่ 100% ต่อกะก่อนรวม — กะที่ทะลุห้ามดันค่ารวม', () => {
  const good = oeeAggOf({ aNet: 400, aRun: 400, pDen: 400, P: 0.5, qBase: 100, ng: 0 });
  const over = oeeAggOf({ aNet: 100, aRun: 100, pDen: 100, P: 3.3, qBase: 100, ng: 0 });   // ใบหยุดเกิน/CT ผิด
  assert.equal(over.pStd, 100, 'ตัวตั้ง %P ของกะที่ทะลุ = ตัวหาร (100%) ไม่ใช่ 330');
  const t = sumOeeAgg([good, over]);
  assert.ok(near(t.P, (200 + 100) / 500), `ได้ ${t.P}`);
});

test('4. ขาที่เป็น null ไม่ถ่วง · ไม่มีอะไรเลย = null ทุกขา (ห้ามเป็น 0)', () => {
  const noP = oeeAggOf({ aNet: 100, aRun: 80, pDen: 100, P: null, qBase: 0, ng: 0 });
  const full = oeeAggOf({ aNet: 100, aRun: 100, pDen: 100, P: 0.9, qBase: 50, ng: 5 });
  const t = sumOeeAgg([noP, full]);
  assert.ok(near(t.P, 0.9), 'กะที่ไม่มี %P ต้องไม่ดึง %P รวมลง');
  assert.ok(near(t.A, 180 / 200));
  assert.ok(near(t.Q, 0.9));
  const empty = sumOeeAgg([null, undefined]);
  assert.equal(empty.A, null); assert.equal(empty.P, null); assert.equal(empty.Q, null); assert.equal(empty.oee, null);
});
