/* 5S Issue: กำหนดเสร็จ = วันก่อนสัปดาห์ที่ตรวจรอบถัดไปตามแผน · สถานะเกินกำหนดคิดสด (05/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { planWeekStart, nextPlanOf, dueByNextPlan, issueState, auditWindow, planEnd, weekOfDate, shiftYear } from '../dash.js';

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

/* 05/12 รอบ 2: แผนเป็นช่วงวันที่ */
const ranged = [
  { act_area: 'A', year: 2026, month: 3, week: 2, start_date: '2026-03-09', end_date: '2026-03-13', round: 1, team: 'B' },
  { act_area: 'A', year: 2026, month: 6, week: 1, start_date: '2026-06-03', end_date: '2026-06-05', round: 2, team: 'B' },
  { act_area: 'C', year: 2026, month: 3, week: 1, start_date: '2026-03-02', end_date: '2026-03-06', round: 1, team: 'D' },
];

test('มีช่วงวันที่จริง = ใช้วันเริ่มจริง (ไม่ใช่วันที่ 1/8/15/22)', () => {
  assert.equal(dueByNextPlan(ranged, 'A', '2026-03-10'), '2026-06-02');
  assert.equal(planEnd({ year: 2026, month: 6, week: 2 }), '2026-06-14');   // แถวเก่าไม่มีช่วง = สัปดาห์ละ 7 วัน
});

test('Committee: ต้องอยู่ในช่วง + ทีมตรงแผน', () => {
  assert.equal(auditWindow({ type: 'COMMITTEE', plans: ranged, area: 'A', team: 'B', day: '2026-03-09' }).ok, true);
  assert.equal(auditWindow({ type: 'COMMITTEE', plans: ranged, area: 'A', team: 'B', day: '2026-03-13T16:00' }).ok, true);
  const late = auditWindow({ type: 'COMMITTEE', plans: ranged, area: 'A', team: 'B', day: '2026-03-14' });
  assert.equal(late.ok, false);
  assert.match(late.ranges, /09\/03–13\/03/);
  assert.equal(auditWindow({ type: 'COMMITTEE', plans: ranged, area: 'A', team: 'C', day: '2026-03-10' }).ok, false);   // ทีมไม่ตรง
  assert.equal(auditWindow({ type: 'COMMITTEE', plans: ranged, area: 'X', team: 'B', day: '2026-03-10' }).ok, false);   // ไม่มีแผน
  assert.equal(auditWindow({ type: 'COMMITTEE', plans: ranged, area: 'A', team: 'B', day: '2026-03-10' }).plan.round, 1);
});

test('Self: ก่อนวันเริ่มรอบได้ · อยู่ในช่วงตรวจ = ช้าไปแล้ว · พื้นที่อื่นไม่ปน', () => {
  assert.equal(auditWindow({ type: 'SELF', plans: ranged, area: 'A', day: '2026-03-08' }).ok, true);
  assert.equal(auditWindow({ type: 'SELF', plans: ranged, area: 'A', day: '2026-03-08' }).plan.round, 1);
  assert.equal(auditWindow({ type: 'SELF', plans: ranged, area: 'A', day: '2026-03-09' }).ok, false);
  assert.equal(auditWindow({ type: 'SELF', plans: ranged, area: 'A', day: '2026-04-01' }).ok, true);
  assert.equal(auditWindow({ type: 'SELF', plans: ranged, area: 'C', day: '2026-03-10' }).ok, true);
});

test('สัปดาห์ของวันที่ + เลื่อนปี', () => {
  assert.equal(weekOfDate('2026-03-07'), 1);
  assert.equal(weekOfDate('2026-03-08'), 2);
  assert.equal(weekOfDate('2026-03-31'), 4);
  assert.equal(shiftYear('2026-03-09', 1), '2027-03-09');
  assert.equal(shiftYear('2028-02-29', 1), '2029-02-28');
});

test('สถานะรายรอบ: Committee ในช่วง · Self ก่อนรอบ · ค้างเมื่อพ้นช่วง', async () => {
  const { roundStats } = await import('../dash.js');
  const plans = [
    { act_audit_plan: 'p1', act_area: 'A', round: 1, start_date: '2026-03-09', end_date: '2026-03-13' },
    { act_audit_plan: 'p2', act_area: 'B', round: 1, start_date: '2026-03-16', end_date: '2026-03-20' },
    { act_audit_plan: 'p3', act_area: 'A', round: 2, start_date: '2026-06-08', end_date: '2026-06-12' },
  ];
  const audits = [
    { status: 'COMPLETED', audit_type: 'SELF', act_area: 'A', audited_at: '2026-03-02T03:00:00Z' },
    { status: 'COMPLETED', audit_type: 'COMMITTEE', act_area: 'A', audited_at: '2026-03-10T03:00:00Z' },
    { status: 'COMPLETED', audit_type: 'SELF', act_area: 'B', audited_at: '2026-03-17T03:00:00Z' },   // ช้า (อยู่ในช่วงแล้ว)
    { status: 'COMPLETED', audit_type: 'SELF', act_area: 'A', audited_at: '2026-03-12T03:00:00Z' },   // ในช่วงรอบ 1 = ไม่นับเป็น Self ก่อนรอบ 2
  ];
  const r = roundStats({ plans, audits, today: '2026-04-01' });
  assert.deepEqual(r.map(x => [x.round, x.planned, x.committee, x.self, x.lateCommittee, x.state]), [[1, 2, 1, 1, 1, 'past'], [2, 1, 0, 0, 0, 'upcoming']]);
  assert.equal(r[0].start, '2026-03-09');
  assert.equal(r[0].end, '2026-03-20');
});
