import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkHeader, checkReview, checkSubmit, costTotal, monthsBetween, normalizeForms, paretoRows, paybackMonths, progressPct, targetMet, topicScore } from '../qcc.js';

test('monthsBetween — รวมทั้ง 2 ปลาย · ข้ามปี', () => {
  assert.equal(monthsBetween('2026-03-01', '2026-08-01'), 6);
  assert.equal(monthsBetween('2026-11-01', '2027-02-01'), 4);
  assert.equal(monthsBetween('', '2026-01-01'), 12);
});

test('normalizeForms — ทิ้งช่องแปลก · แถวเปล่า · สัปดาห์นอกช่วง', () => {
  const f = normalizeForms({
    hack: 1,
    '022': { steps: [{ plan: [0, 1, 1, 99, -1, 'x'], actual: [2] }] },
    '023': { rows: [{ problem: ' A ', freq: 3, severity: 5, feasible: '2' }, { problem: '' }] },
    '030': { costs: [{ item: 'x', labor: '100', other: -5 }, { item: '' }], perMonth: '50' },
  }, 3);
  assert.equal(f.hack, undefined);
  assert.deepEqual(f['022'].steps[0], { plan: [0, 1], actual: [2] });   // 3 เดือน = 12 ช่อง
  assert.equal(f['022'].steps.length, 11);
  assert.equal(f['023'].rows.length, 1);
  assert.equal(f['023'].rows[0].problem, 'A');
  assert.equal(f['023'].rows[0].severity, 0);                          // นอก 1–3 = ยังไม่เลือก
  assert.deepEqual(f['030'].costs, [{ item: 'x', qty: '', labor: 100, other: 0 }]);
  assert.equal(f['030'].perMonth, 50);
});

test('สูตร: คะแนน 023 · ค่าใช้จ่าย/คืนทุน 030 · ความคืบหน้า 022', () => {
  assert.equal(topicScore({ freq: 2, severity: 3, feasible: 3 }), 18);   // ตัวอย่างใน Excel
  assert.equal(topicScore({ freq: 2, severity: 3 }), 0);
  const forms = { '030': { costs: [{ labor: 1000, other: 500 }, { labor: 0, other: 1500 }], perMonth: 1000 } };
  assert.equal(costTotal(forms), 3000);
  assert.equal(paybackMonths(forms), 3);
  assert.equal(paybackMonths({ '030': { costs: [{ labor: 1 }], perMonth: 0 } }), null);   // ไม่มีผลตอบแทน ≠ 0 เดือน
  assert.equal(progressPct({ '022': { steps: [{ actual: [1] }, { actual: [] }, { actual: [3] }] } }), 18);
});

test('พาเรโต 025 จาก 024 — เรียง · สะสม · ตัดค่า 0', () => {
  const p = paretoRows({ '024': { items: [{ name: 'b', value: 20 }, { name: 'a', value: 60 }, { name: 'c', value: 20 }, { name: 'z', value: 0 }] } });
  assert.deepEqual(p.map(r => r.name), ['a', 'b', 'c']);
  assert.equal(p[0].pct, 60);
  assert.equal(p[2].cumPct, 100);
});

test('targetMet — ทิศเป้า', () => {
  assert.equal(targetMet({ direction: 'up', target: '80', actual: '85' }), true);
  assert.equal(targetMet({ direction: 'down', target: '10', actual: '12' }), false);
  assert.equal(targetMet({ direction: 'down', target: '10', actual: '' }), null);
});

test('ด่านหัวโครงการ / ส่ง / พิจารณา', () => {
  const p = { year: 2026, group_name: 'G', topic: 'T', leader_code: '2101234', section: 'PD1', start_month: '2026-03-01', end_month: '2026-08-01' };
  assert.equal(checkHeader(p), '');
  assert.match(checkHeader({ ...p, leader_code: 'ST1234' }), /หัวหน้ากลุ่ม/);
  assert.match(checkHeader({ ...p, end_month: '2027-03-01' }), /1–12/);
  assert.match(checkHeader({ ...p, start_month: '2025-12-01' }), /ปี 2026/);
  assert.match(checkSubmit({ ...p, forms: normalizeForms({}) }), /022/);
  const forms = normalizeForms({ '022': { steps: [{ plan: [0] }] }, '023': { rows: [{ problem: 'x' }] }, '024': { items: [{ name: 'y', value: 1 }] }, '031': { direct: 'ok' } });
  assert.equal(checkSubmit({ ...p, forms }), '');
  assert.equal(checkReview({ status: 'approved' }), '');
  assert.match(checkReview({ status: 'rejected', note: ' ' }), /ความเห็น/);
});
