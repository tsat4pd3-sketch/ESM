/* 🧪 บั๊กจากการตรวจโค้ด 01/01/2027 — กันไม่ให้กลับมา (ตัวคำนวณล้วน) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { sessionProducedQty, computeSessionOee } from '../oee.js';
import { stretchOverBreaks } from '../heijunkaQueue.js';
import { otBookingPlan } from '../otBookingPlan.js';
import { rowsForOrderQty, sameWindowBatchIds, signalKey } from '../pullSignal.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f) => readFileSync(join(SRC, f), 'utf8');
const plan = (ids, ticked, was, booked = was) =>
  otBookingPlan(ids, { ticked: i => ticked.includes(i), was: i => was.includes(i), booked: i => booked.includes(i) });

test('ปิดกะ: พิมพ์ 0 = 0 ชิ้น ไม่ถอยไปยอดที่บันทึกไว้ · ว่าง = ยอดที่บันทึกไว้', () => {
  const o = [{ id: 'a', status: 'started', qty_actual: 50, qty: 100 }];
  assert.equal(sessionProducedQty(o, { a: '0' }), 0);
  assert.equal(sessionProducedQty(o, { a: '' }), 50);
  assert.equal(sessionProducedQty(o, {}), 50);
  assert.equal(sessionProducedQty(o, { a: '30' }), 30);
});

test('กรอบแผนเริ่มกลางเวลาพัก: ยืดเฉพาะเวลาพักที่เหลือ', () => {
  assert.equal(stretchOverBreaks(30, 60, [[0, 40]]), 70);   // เหลือพัก 10 ไม่ใช่ 40
  assert.equal(stretchOverBreaks(0, 60, [[10, 20]]), 70);   // พักกลางกรอบ = เต็มเหมือนเดิม
});

test('กะดึก: เวลา MAT ที่แก้เป็นหลังเที่ยงคืน = วันถัดไป (downtime ช่วงนั้นต้องถูกหัก)', () => {
  const at = (d, hm) => new Date(`2026-12-${d}T${hm}:00`).toISOString();
  const run = (d, start, end, dtS, dtE) => computeSessionOee({
    session: { work_date: '2026-12-20', shift: 'night', start_time: '20:00:00' }, startTime: '20:00', endTime: '08:00',
    orders: [{ id: 'a', mat_no: 'M1', status: 'confirmed', qty: 60, qty_actual: 60, opened_at: at(d, start), confirmed_at: at(d, end) }],
    downtimes: [{ id: 'd', started_at: at(d, dtS), ended_at: at(d, dtE), duration_min: 30, dt_category: 'unplanned', dr_downtime_reasons: { category: 'unplanned' } }],
    products: [{ mat_no: 'M1', ct_sec: 60 }], kanbanStds: [{ mat_no: 'M1', cycle_time_sec: 60 }],
    matTimeOverride: { M1: { start, end } },
  });
  const a = run('20', '21:00', '23:00', '21:30', '22:00'), b = run('21', '01:00', '03:00', '01:30', '02:00');
  assert.equal(a.A, 0.75);
  assert.equal(b.A, a.A);
  assert.equal(b.P, a.P);
});

test('ใบจอง OT: ยกเลิกเฉพาะคนที่เอาติ๊กออก · จองล่วงหน้าที่ยังไม่ติ๊ก = คงไว้', () => {
  assert.deepEqual(plan(['a', 'b', 'c', 'd'], ['a'], ['a', 'b'], ['a', 'b', 'c']),
    { toBook: ['a'], toUnbook: ['b'], kept: ['c'] });
});

test('e-SMART: แถวเดิมของช่วงเดียวกันนับในยอดใบ · ของช่วงอื่นไม่นับ', () => {
  const r = (n, qty) => ({ ship_to: 'G', customer_part_no: 'P', pulled_at: new Date(Date.UTC(2026, 11, 3, n)), dock_code: 'B5', qty });
  const rows = [r(1, 10), r(2, 20), r(3, 5)];
  const dup = new Map([[signalKey(rows[0]), 'own'], [signalKey(rows[1]), 'other']]);
  assert.deepEqual(rowsForOrderQty(rows, dup, ['own']).map(x => x.qty), [10, 5]);
  assert.deepEqual(rowsForOrderQty(rows, dup, []).map(x => x.qty), [5]);
  const w = { windowStart: '2026-12-03T01:00:00Z', windowEnd: '2026-12-03T03:00:00Z' };
  assert.deepEqual(sameWindowBatchIds([
    { id: 'x', window_start: '2026-12-03T01:00:00+00:00', window_end: '2026-12-03T03:00:00+00:00' },
    { id: 'y', window_start: '2026-12-02T01:00:00+00:00', window_end: '2026-12-02T03:00:00+00:00' },   // ชื่อไฟล์ซ้ำ คนละวัน
  ], w), ['x']);
});

test('ด่านโค้ด: จุดที่แก้ 01/01/2027 ห้ามถอยกลับ', () => {
  assert.match(read('lib/carryDebtOps.js'), /\.eq\('production_sessions\.line_name', session\.line_name\)\.neq/, 'รับงานค้าง: ปิดใบต้นทางเฉพาะไลน์นี้');
  assert.match(read('utils/companyCalendar.js'), /if \(error\)[^\n]*return cache/, 'ปฏิทิน: อ่านล้มห้าม cache');
  assert.ok(!/toBook\s*=\s*savable\.filter|toUnbook\w*\s*=\s*savable\.filter/.test(read('pages/Checkin.jsx')), 'เช็คชื่อ: ใบจอง OT ต้องผ่าน otBookingPlan');
  assert.match(read('components/QaCheckSheet.jsx'), /if \(!readyToSave\(\)\) return null;/, 'QA: อ่านใบเดิมไม่ได้ ห้ามบันทึกทับ');
  assert.match(read('pages/operator.jsx'), /luDoc\?\.reqId === req\.id \? luDoc\.file : null/, 'อนุมัติทักษะ: ไฟล์ต้องผูกกับคำขอ');
});
