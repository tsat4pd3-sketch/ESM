import test from 'node:test';
import assert from 'node:assert/strict';
import { latestPmResults, pmFailLineState } from '../pmFailLine.js';

test('ผลล่าสุดต่อแผน: pass ใหม่กว่าล้าง fail · pending ไม่ใช่ผลตัดสิน', () => {
  const l = latestPmResults([
    { id: 'a1', checklist_id: 'A', status: 'fail', inspected_at: '2026-10-18T10:00:00Z' },
    { id: 'a2', checklist_id: 'A', status: 'pass', inspected_at: '2026-11-01T10:00:00Z' },
    { id: 'b1', checklist_id: 'B', status: 'fail', inspected_at: '2026-12-09T10:00:00Z' },
    { id: 'b2', checklist_id: 'B', status: 'pending', inspected_at: '2026-12-10T10:00:00Z' },
  ]);
  assert.equal(l.A.id, 'a2'); assert.equal(l.B.id, 'b1');
});

const f = (id, state) => ({ inspection_id: id, follow: { state } });

test('ยังไม่โหลด = null · ไม่มีแผน PM = nopm', () => {
  assert.equal(pmFailLineState(null), null);
  assert.equal(pmFailLineState([]).cat, 'nopm');
});

test('สีเหมือน AM fails: แดง/เหลือง/เขียว', () => {
  assert.equal(pmFailLineState([{ plans: 3, fails: [f('x', 'no_mo'), f('y', 'mo_open')] }]).cat, 'bad');
  assert.equal(pmFailLineState([{ plans: 3, fails: [f('x', 'mo_void')] }]).cat, 'bad');
  assert.equal(pmFailLineState([{ plans: 3, fails: [f('x', 'mo_open')] }]).cat, 'ok');
  assert.equal(pmFailLineState([{ plans: 3, fails: [f('x', 'unknown')] }]).cat, 'ok');
  assert.equal(pmFailLineState([{ plans: 3, fails: [f('x', 'mo_closed')] }]).cat, 'good');
  assert.equal(pmFailLineState([{ plans: 3, fails: [] }]).cat, 'good');
});

test('รวมแม่-ลูก ไม่นับใบซ้ำ', () => {
  const s = pmFailLineState([{ plans: 2, fails: [f('x', 'no_mo')] }, { plans: 1, fails: [f('x', 'no_mo')] }]);
  assert.equal(s.ng, 1); assert.equal(s.plans, 3); assert.equal(s.noMo, 1);
});
