import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekCol, barsOf, todayCol } from '../planGantt.js';

test('ช่องสัปดาห์: 12 เดือน × 4 · วันที่ 22 ขึ้นไป = สัปดาห์ 4 · นอกปี = -1 / 48', () => {
  assert.equal(weekCol('2026-01-01', 2026), 0);
  assert.equal(weekCol('2026-01-08', 2026), 1);
  assert.equal(weekCol('2026-01-31', 2026), 3);
  assert.equal(weekCol('2026-12-31', 2026), 47);
  assert.equal(weekCol('2025-12-31', 2026), -1);
  assert.equal(weekCol('2027-01-01', 2026), 48);
  assert.equal(weekCol('', 2026), null);
});

test('แท่ง: เสร็จตามแผน / ยังไม่เสร็จ (ถึงวันนี้) / เสร็จช้า (ส่วนเกิน = แดง)', () => {
  const done = barsOf({ start_date: '2026-02-02', end_date: '2026-02-13', progress: 100, done_on: '2026-02-13' }, 2026, '2026-06-01');
  assert.deepEqual(done.plan, { from: 4, to: 5, clipL: false, clipR: false });
  assert.deepEqual(done.actual, { from: 4, to: 5 });
  assert.equal(done.late, null);
  assert.equal(done.tone, 'green');

  const going = barsOf({ start_date: '2026-03-01', end_date: '2026-11-30', progress: 50 }, 2026, '2026-06-10');
  assert.deepEqual(going.actual, { from: 8, to: 21 });

  const late = barsOf({ start_date: '2026-06-02', end_date: '2026-06-06', progress: 100, done_on: '2026-06-26' }, 2026, '2026-12-01');
  assert.deepEqual(late.actual, { from: 20, to: 20 });
  assert.deepEqual(late.late, { from: 21, to: 23 });
  assert.equal(late.tone, 'red');

  const none = barsOf({ start_date: '2026-03-01', end_date: '2026-03-31', progress: 0 }, 2026, '2026-03-15');
  assert.equal(none.actual, null);
  assert.equal(barsOf({ progress: 0 }, 2026, '2026-01-01').plan, null);
  assert.equal(barsOf({ start_date: '2025-01-01', end_date: '2025-02-01', progress: 0 }, 2026, '2026-01-01').plan, null);
});

test('เส้นวันนี้อยู่เฉพาะปีที่ดู', () => {
  assert.equal(todayCol('2026-11-28', 2026), 43);   // พ.ย. (เดือน 11) สัปดาห์ 4
  assert.equal(todayCol('2026-11-28', 2025), null);
});

/* 📐 แกนช่วงวัน (08/12 · ของกลางแผนงาน — NPI Tooling ข้ามปี) */
import { monthRange, axisCols, axisMonths, colOf } from '../planGantt.js';

test('แกนช่วงวัน: ครอบเต็มเดือน · ข้ามปี · 1 ช่อง = 1 วัน', () => {
  const ax = monthRange(['2026-05-21', '2027-01-19'], '2026-12-08');
  assert.deepEqual(ax, { start: '2026-05-01', end: '2027-01-31' });
  assert.equal(axisCols(ax), 276);
  assert.equal(colOf('2026-05-01', ax), 0);
  assert.equal(colOf('2026-04-30', ax), -1);
  const ms = axisMonths(ax);
  assert.equal(ms.length, 9);
  assert.deepEqual(ms[0], { y: 2026, m: 5, from: 0, to: 30 });
  assert.deepEqual(ms.at(-1), { y: 2027, m: 1, from: 245, to: 275 });
  assert.equal(monthRange([], null), null);
});

test('แกนช่วงวัน: แท่งแผน/จริง/ช้า + เส้นวันนี้ · actual_start ขยับจุดเริ่มจริง', () => {
  const ax = { start: '2026-05-01', end: '2027-01-31' };
  const b = barsOf({ start_date: '2026-10-19', end_date: '2026-12-11', actual_start: '2026-10-29', progress: 0 }, ax, '2026-12-08');
  assert.deepEqual(b.plan, { from: 171, to: 224, clipL: false, clipR: false });
  assert.deepEqual(b.actual, { from: 181, to: 221 });   // เริ่มจริง → วันนี้ (แม้ % = 0)
  const late = barsOf({ start_date: '2026-09-07', end_date: '2026-11-30', actual_start: '2026-09-14', progress: 70 }, ax, '2026-12-08');
  assert.deepEqual(late.late, { from: 214, to: 221 });
  assert.equal(todayCol('2026-12-08', ax), 221);
  assert.equal(todayCol('2027-03-01', ax), null);
});

test('แกนปี: แถวไม่มี actual_start ทำงานเหมือนเดิม (ไม่มี % = ไม่มีแท่งจริง)', () => {
  assert.deepEqual(axisMonths(2026)[11], { y: 2026, m: 12, from: 44, to: 47 });
  assert.equal(axisCols(2026), 48);
  assert.equal(barsOf({ start_date: '2026-03-01', end_date: '2026-03-31', progress: 0 }, 2026, '2026-03-15').actual, null);
});
