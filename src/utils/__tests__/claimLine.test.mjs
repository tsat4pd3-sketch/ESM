import test from 'node:test';
import assert from 'node:assert/strict';
import { claimMonthRange, claimsByLine, claimLineState } from '../claimLine.js';

const rows = [
  { id: 1, claim_date: '2026-12-03', line_name: 'Assy GOR', customer: 'FORD', qty_claim: 5, status: 'open' },
  { id: 2, claim_date: '2026-12-05', line_name: 'Laser GOR', customer: 'FORD', qty_claim: 3, status: 'cancelled' },
  { id: 3, claim_date: '2026-12-10', line_name: null, customer: 'AAT', qty_claim: 1, status: 'open' },
  { id: 4, claim_date: '2026-11-25', line_name: 'LASER E50', customer: 'AAT', qty_claim: 112, status: 'open' },
  { id: 5, claim_date: '2026-12-31', line_name: 'Assy GOR', customer: 'AAT', qty_claim: 2, status: 'closed' },
];

test('ช่วงเดือน: ธันวาคม → ข้ามปี · วันที่ผิดรูป = null', () => {
  assert.deepEqual(claimMonthRange('2026-12-14'), { from: '2026-12-01', to: '2027-01-01' });
  assert.deepEqual(claimMonthRange('2026-02-03'), { from: '2026-02-01', to: '2026-03-01' });
  assert.equal(claimMonthRange(''), null);
});

test('นับเฉพาะเดือนนี้ · ใบยกเลิก/ไม่มีไลน์ไม่นับ · ใบปิดแล้วยังนับ (รับเดือนนี้)', () => {
  const by = claimsByLine(rows, '2026-12-14');
  assert.deepEqual(Object.keys(by), ['Assy GOR']);
  assert.deepEqual(by['Assy GOR'].map(c => c.id), [1, 5]);
});

test('สรุปกรอบ: มีเคลม = แดง · ไม่มี = เขียว · ใบซ้ำแม่-ลูกนับครั้งเดียว · ยังไม่โหลด = null', () => {
  const by = claimsByLine(rows, '2026-12-14');
  const st = claimLineState([by['Assy GOR'], by['Assy GOR']]);
  assert.equal(st.n, 2); assert.equal(st.qty, 7); assert.deepEqual(st.customers, ['FORD', 'AAT']); assert.equal(st.cat, 'bad');
  assert.equal(claimLineState([]).cat, 'good');
  assert.equal(claimLineState(null), null);
});
