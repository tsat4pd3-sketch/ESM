import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCheck, checkKaizen, checkReview, gradeOf, gradeRanges, isPermanentCode, participantsOf, participation, scoreTotal } from '../kaizen.js';

test('gradeOf — ก1 ชั่วโมง ตามตาราง FM-QSM-039', () => {
  assert.deepEqual(gradeOf('hours', { hours_saved: 8001 }), { grade: 'A', reward: 500, value: 8001 });
  assert.equal(gradeOf('hours', { hours_saved: 8000 }).grade, 'B');
  assert.equal(gradeOf('hours', { hours_saved: 31 }).grade, 'H');
  assert.equal(gradeOf('hours', { hours_saved: 10 }).reward, 20);
  assert.equal(gradeOf('hours', { hours_saved: 9.5 }), null);       // ต่ำกว่าขั้นล่าง = ไม่มีเกรด
  assert.equal(gradeOf('hours', { hours_saved: '' }), null);
});

test('gradeOf — ก2 บาท', () => {
  assert.equal(gradeOf('baht', { baht_saved: 3000001 }).grade, 'Q');
  assert.equal(gradeOf('baht', { baht_saved: 3000000 }).grade, 'R');
  assert.deepEqual(gradeOf('baht', { baht_saved: 300 }), { grade: 'Z', reward: 10, value: 300 });
  assert.equal(gradeOf('baht', { baht_saved: 301 }).grade, 'Y');
  assert.equal(gradeOf('baht', { baht_saved: 99 }), null);
});

test('gradeOf — ข คะแนน 6 หัวข้อ ต้องครบ', () => {
  const s = { idea: 5, effort: 5, apply: 5, quality: 5, safety: 5, efficiency: 5 };
  assert.equal(scoreTotal(s), 30);
  assert.deepEqual(gradeOf('score', { scores: s }), { grade: 'J', reward: 100, value: 30 });
  assert.equal(gradeOf('score', { scores: { ...s, idea: 0, effort: 0, apply: 0, quality: 0, safety: 0, efficiency: 4 } }).grade, 'P');
  assert.equal(gradeOf('score', { scores: { ...s, idea: 0, effort: 0, apply: 0, quality: 0, safety: 0, efficiency: 3 } }), null);
  assert.equal(scoreTotal({ ...s, safety: '' }), null);
  assert.equal(scoreTotal({ ...s, safety: 6 }), null);
  assert.equal(gradeOf('score', { scores: { ...s, idea: 3, effort: 3, apply: 3, quality: 3, safety: 3, efficiency: 4 } }).grade, 'L'); // 19
});

test('gradeRanges — ช่วงบน = ขั้นก่อนหน้า -1', () => {
  const r = gradeRanges('hours');
  assert.equal(r[0].max, null);
  assert.equal(r[1].max, 8000);
  assert.equal(r.at(-1).max, 30);
});

test('พนักงานประจำ = รหัส 7 หลัก · ทีมนับทุกคน', () => {
  assert.ok(isPermanentCode('2102899'));
  assert.ok(!isPermanentCode('ST00123'));
  assert.deepEqual(participantsOf({ employee_code: '2100001', kind: 'individual', members: [{ code: '2100002' }] }), ['2100001']);
  assert.deepEqual(participantsOf({ employee_code: '2100001', kind: 'team', members: [{ code: '2100002' }, { code: 'PT0001' }, { code: '2100001' }] }), ['2100001', '2100002']);
});

test('participation — % = คนประจำที่อนุมัติแล้ว ÷ คนประจำ · ไม่มีคน = null', () => {
  const employees = [
    { employee_id_code: '2100001', section: 'PD1', department: 'BIG' },
    { employee_id_code: '2100002', section: 'PD1', department: 'BIG' },
    { employee_id_code: '2100003', section: 'PD1', department: 'BIG' },
    { employee_id_code: 'ST00001', section: 'PD1', department: 'BIG' },      // ผู้รับเหมา ไม่นับ
    { employee_id_code: '2100004', section: 'QA', department: '' },
  ];
  const kaizens = [
    { status: 'approved', employee_code: '2100001', kind: 'team', members: [{ code: '2100002' }] },
    { status: 'submitted', employee_code: '2100003', kind: 'individual' },
    { status: 'rejected', employee_code: '2100004', kind: 'individual' },
    { status: 'checked', employee_code: '2100009', kind: 'individual' },   // ไม่อยู่ทะเบียน — ไม่นับ
  ];
  const p = participation({ kaizens, employees });
  const big = p.units.find(u => u.department === 'BIG');
  assert.equal(big.headcount, 3);
  assert.equal(big.done, 2);
  assert.equal(big.pending, 1);
  assert.equal(Math.round(big.pct), 67);
  const qa = p.units.find(u => u.section === 'QA');
  assert.equal(qa.done, 0);
  assert.equal(qa.pct, 0);
  assert.deepEqual(p.total, { headcount: 4, done: 2, pending: 1, pct: 50 });
  assert.equal(participation({ kaizens: [], employees: [] }).total.pct, null);
});

test('checkKaizen / checkReview', () => {
  const ok = { employee_code: '2100001', section: 'PD1', title: 't', kaizen_date: '2026-12-06', kind: 'individual', members: [], before_text: 'a', after_text: 'b', categories: ['Q'] };
  assert.equal(checkKaizen(ok), null);
  assert.match(checkKaizen({ ...ok, employee_code: 'ST1' }), /พนักงานประจำ/);
  assert.match(checkKaizen({ ...ok, kind: 'team' }), /สมาชิก/);
  assert.match(checkKaizen({ ...ok, categories: ['O'] }), /อื่นๆ/);
  assert.match(checkKaizen({ ...ok, cost_baht: -1 }), /ค่าบวก/);
  assert.equal(checkReview({ decision: 'approved', eval_method: 'hours', hours_saved: 50 }), null);
  assert.match(checkReview({ decision: 'approved', eval_method: 'hours', hours_saved: 5 }), /10 ชม/);
  assert.match(checkReview({ decision: 'returned' }), /แก้อะไร/);
  assert.equal(checkReview({ decision: 'rejected', ineligible_reasons: [2] }), null);
  assert.equal(checkCheck({ decision: 'checked' }), null);
  assert.match(checkCheck({ decision: 'approved' }), /เลือก/);           // หัวหน้างานอนุมัติไม่ได้
  assert.match(checkCheck({ decision: 'returned' }), /แก้อะไร/);
});
