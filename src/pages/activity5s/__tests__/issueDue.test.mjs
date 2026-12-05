/* 5S Issue: กำหนดเสร็จ = วันก่อนสัปดาห์ที่ตรวจรอบถัดไปตามแผน · สถานะเกินกำหนดคิดสด (05/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { planWeekStart, nextPlanOf, dueByNextPlan, issueState } from '../dash.js';

const plans = [
  { act_area: 'A', year: 2026, month: 3, week: 2 },
  { act_area: 'A', year: 2026, month: 6, week: 1 },
  { act_area: 'A', year: 2026, month: 9, week: 4 },
  { act_area: 'A', year: 2027, month: 3, week: 3 },
  { act_area: 'B', year: 2026, month: 4, week: 1 },
];

test('สัปดาห์ที่ n ของเดือนเริ่ม 1 · 8 · 15 · 22', () => {
  assert.equal(planWeekStart(2026, 6, 1), '2026-06-01');
  assert.equal(planWeekStart(2026, 6, 2), '2026-06-08');
  assert.equal(planWeekStart(2026, 9, 4), '2026-09-22');
});

test('กำหนดเสร็จ = วันก่อนสัปดาห์ตรวจรอบถัดไปของพื้นที่นั้น', () => {
  assert.equal(dueByNextPlan(plans, 'A', '2026-03-10'), '2026-05-31');   // ตรวจรอบ มี.ค. แล้ว → รอบ มิ.ย. สัปดาห์ 1
  assert.equal(dueByNextPlan(plans, 'A', '2026-06-20'), '2026-09-21');   // → ก.ย. สัปดาห์ 4 (22)
  assert.equal(dueByNextPlan(plans, 'A', '2026-11-05'), '2027-03-14');   // ข้ามปี → มี.ค. 2027 สัปดาห์ 3 (15)
  assert.equal(dueByNextPlan(plans, 'B', '2026-03-01'), '2026-03-31');   // ไม่ปนแผนพื้นที่อื่น
  assert.equal(dueByNextPlan(plans, 'B', '2026-05-01'), null);           // ไม่มีแผนถัดไป = null ห้ามเดา
  assert.equal(dueByNextPlan(plans, 'A', '2026-05-31T23:00'), '2026-05-31');
  assert.deepEqual(nextPlanOf(plans, 'A', '2026-06-01'), nextPlanOf(plans, 'A', '2026-06-02'));   // วันเริ่มรอบนั้นเอง = รอบถัดไป
});

test('สถานะ: เลยกำหนดและยังไม่ส่ง = เกินกำหนด · ส่งแล้ว/ปิดแล้วไม่เป็น', () => {
  const today = '2026-06-01';
  assert.equal(issueState({ status: 'OPEN', due_date: '2026-05-31' }, today), 'OVERDUE');
  assert.equal(issueState({ status: 'OPEN', due_date: '2026-06-01' }, today), 'OPEN');
  assert.equal(issueState({ status: 'OPEN', due_date: null }, today), 'OPEN');
  assert.equal(issueState({ status: 'WAIT_VERIFY', due_date: '2026-01-01' }, today), 'WAIT_VERIFY');
  assert.equal(issueState({ status: 'CLOSED', due_date: '2026-01-01' }, today), 'CLOSED');
});
