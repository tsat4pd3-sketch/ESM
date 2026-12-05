/* 📅 5S กำหนดปิดรอบ KPI 10 ธ.ค. (05/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { bkkDay, cutOf, daysBetween, judgeDue, kpiDeadline, stdKpi, trainKpi } from '../kpiCut.js';

test('bkkDay: เวลา UTC ข้ามวันตามเวลาไทย · วันที่เปล่าคืนเดิม · ว่าง = null', () => {
  assert.equal(bkkDay('2026-03-01T18:30:00Z'), '2026-03-02');
  assert.equal(bkkDay('2026-03-01'), '2026-03-01');
  assert.equal(bkkDay(null), null);
  assert.equal(bkkDay('xx'), null);
});

test('kpiDeadline: ถึง 10 ธ.ค. = ปีนั้น · หลัง 10 ธ.ค. = ปีหน้า', () => {
  assert.equal(cutOf(2026), '2026-12-10');
  assert.equal(kpiDeadline('2026-01-05'), '2026-12-10');
  assert.equal(kpiDeadline('2026-12-10'), '2026-12-10');
  assert.equal(kpiDeadline('2026-12-11'), '2027-12-10');
  assert.equal(kpiDeadline(''), null);
  assert.equal(daysBetween('2026-12-05', '2026-12-10'), 5);
});

test('judgeDue: ทัน/หลัง/ใกล้/เลย/ปีหน้า', () => {
  const y = 2026;
  assert.equal(judgeDue({ start: '2026-03-01', done: '2026-12-10', year: y, today: '2026-12-20' }).state, 'ontime');
  assert.equal(judgeDue({ start: '2026-03-01', done: '2026-12-11', year: y, today: '2026-12-20' }).state, 'late');
  assert.deepEqual(judgeDue({ start: '2026-03-01', done: null, year: y, today: '2026-12-05' }), { state: 'risk', deadline: '2026-12-10', daysLeft: 5 });
  assert.equal(judgeDue({ start: '2026-03-01', done: null, year: y, today: '2026-06-01' }).state, 'open');
  assert.equal(judgeDue({ start: '2026-03-01', done: null, year: y, today: '2026-12-11' }).state, 'overdue');
  assert.equal(judgeDue({ start: '2026-12-15', done: null, year: y, today: '2026-12-20' }).state, 'next');
});

test('stdKpi: % ทันกำหนดไม่นับรอบปีหน้า · เฉลี่ยวันรับเรื่อง/ปิด · รายเดือน', () => {
  const rows = [
    { act_std_issue: 'a', status: 'CLOSED', reported_at: '2026-03-01T02:00:00Z', progress_at: '2026-03-03T02:00:00Z', closed_at: '2026-03-11T02:00:00Z' },
    { act_std_issue: 'b', status: 'IN_PROGRESS', reported_at: '2026-03-20T02:00:00Z', progress_at: '2026-03-21T02:00:00Z', closed_at: null },
    { act_std_issue: 'c', status: 'OPEN', reported_at: '2026-12-15T02:00:00Z', progress_at: null, closed_at: null },
  ];
  const k = stdKpi(rows, 2026, '2026-12-05');
  assert.equal(k.total, 2);
  assert.equal(k.next, 1);
  assert.equal(k.ontime, 1);
  assert.equal(k.risk, 1);
  assert.equal(k.pctOnTime, 50);
  assert.equal(k.avgAccept, 1.5);
  assert.equal(k.avgDone, 10);
  assert.deepEqual(k.months[2], { month: 3, total: 2, done: 1, avgDays: 10 });
  assert.equal(k.months[0].avgDays, null);
  assert.equal(k.waitAccept, 0);
  assert.equal(stdKpi([], 2026, '2026-12-05').pctOnTime, null);
});

test('trainKpi: กลุ่มปี = เริ่มงานในปีนั้น และไม่ก่อนวันเริ่มนับ', () => {
  const emps = [{ id: 1, start_date: '2026-02-01' }, { id: 2, start_date: '2026-05-01' }, { id: 3, start_date: '2025-11-01' }, { id: 4, start_date: '2026-01-10' }];
  const trained = new Map([[1, { trained_on: '2026-02-11' }]]);
  const k = trainKpi(emps, trained, 2026, '2026-01-15', '2026-12-11');
  assert.equal(k.total, 2);
  assert.equal(k.ontime, 1);
  assert.equal(k.overdue, 1);
  assert.equal(k.avgDone, 10);
  assert.equal(k.daysToCut, -1);
});
