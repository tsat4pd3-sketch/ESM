import test from 'node:test';
import assert from 'node:assert/strict';
import { committeeSigners, committeeSummary } from '../dash.js';

const areas = [
  { act_area: 'o1', area_code: 'A02', act_area_name: 'HRM', area_type: 'office', status: 'Active' },
  { act_area: 'o0', area_code: 'A01', act_area_name: 'Accounting', area_type: 'office', status: 'Active' },
  { act_area: 'f1', area_code: 'B01', act_area_name: 'Hydroform', area_type: 'factory', status: 'Active' },
  { act_area: 'fx', area_code: 'B09', act_area_name: 'ปิดแล้ว', area_type: 'factory', status: 'Inactive' },
];
const plans = [
  { act_audit_plan: 'p1a', round: 1, start_date: '2026-03-02' }, { act_audit_plan: 'p1b', round: 1, start_date: '2026-03-09' },
  { act_audit_plan: 'p2', round: 2, start_date: '2026-05-04' },
];
const A = (id, area, plan, pct, extra = {}) => ({ act_audit: id, act_area: area, act_audit_plan: plan, percent_score: pct, audit_type: 'COMMITTEE', status: 'COMPLETED', ...extra });

test('committeeSummary: รอบ/เดือน · เฉลี่ยในรอบ · ว่าง = null · ไม่ผูกแผน = unlinked ไม่เดา', () => {
  const r = committeeSummary({
    areas, plans,
    team: [{ role: 'owner', status: 'Active', act_area: 'o0', employee_name: 'คุณเอ' }],
    audits: [
      A('1', 'o0', 'p1a', 80), A('2', 'o0', 'p1b', 90), A('3', 'o0', 'p2', 91.25),
      A('4', 'f1', 'p2', 70), A('5', 'f1', null, 99),
      A('6', 'o1', 'p1a', 50, { audit_type: 'SELF' }), A('7', 'o1', 'p1a', 50, { status: 'DRAFT' }),
    ],
  });
  assert.deepEqual(r.rounds, [{ round: 1, month: 3 }, { round: 2, month: 5 }]);
  assert.deepEqual(r.office.map(x => x.code), ['A01', 'A02']);
  assert.deepEqual(r.office[0].scores, [85, 91.25]);
  assert.equal(r.office[0].average, 88.13);
  assert.equal(r.office[0].owner, 'คุณเอ');
  assert.deepEqual(r.office[1].scores, [null, null]);
  assert.equal(r.office[1].average, null);
  assert.deepEqual(r.factory.map(x => x.code), ['B01']);   // พื้นที่ปิดที่ไม่มีคะแนน = ไม่ขึ้น
  assert.deepEqual(r.factory[0].scores, [null, 70]);
  assert.equal(r.unlinked, 1);
});

test('committeeSigners: หัวหน้า/รองหัวหน้า ทีมตรวจประเมิน · Active · ไม่ซ้ำ · สูงสุด 2', () => {
  const s = committeeSigners([
    { unit: 'audit', role: 'vice', status: 'Active', employee_code: '2', employee_name: 'รอง' },
    { unit: 'audit', role: 'chairman', status: 'Active', employee_code: '1', employee_name: 'หัวหน้า' },
    { unit: 'audit', role: 'chairman', status: 'Inactive', employee_code: '9', employee_name: 'เก่า' },
    { unit: null, role: 'chairman', status: 'Active', employee_code: '8', employee_name: 'ประธานใหญ่' },
    { unit: 'audit', role: 'vice', status: 'Active', employee_code: '3', employee_name: 'รอง 2' },
  ]);
  assert.deepEqual(s.map(x => [x.code, x.title]), [['1', 'หัวหน้าทีมตรวจประเมิน'], ['2', 'รองหัวหน้าทีมตรวจประเมิน']]);
});
