import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSteps, cleanBox, totalMinutes, fmtMin, symText, submitProblems, unplacedMarks, wiSignRows, wiEditable } from '../wiDoc.js';

test('normalizeSteps: ช่องหาย = ค่าว่าง ไม่ล้ม · กรอบเสีย = null', () => {
  const s = normalizeSteps([{ head: 'a', marks: [{ text: 'x', box: { x: 10, y: 10, w: 0, h: 5 } }, { text: 'y', box: { x: 95, y: 0, w: 20, h: 10 } }], minutes: '0.4' }, null]);
  assert.equal(s.length, 2);
  assert.equal(s[0].marks[0].box, null);
  assert.deepEqual(s[0].marks[1].box, { x: 95, y: 0, w: 5, h: 10 });   // ตัดให้อยู่ในรูป
  assert.equal(s[0].minutes, 0.4);
  assert.equal(s[1].head, '');
  assert.deepEqual(normalizeSteps('x'), []);
});

test('cleanBox / totalMinutes / symText', () => {
  assert.equal(cleanBox(null), null);
  assert.equal(totalMinutes([{ minutes: 0.1 }, { minutes: 0.4 }, { minutes: -1 }]).toFixed(2), '0.50');
  assert.equal(fmtMin('abc'), '0.00');
  assert.equal(symText({ S: true, Q: true }), 'Q,S');
  assert.equal(symText({}), '');
});

test('submitProblems + unplacedMarks', () => {
  assert.deepEqual(submitProblems({ title: ' ', steps: [] }), ['ยังไม่ได้ใส่ชื่อเรื่อง', 'ยังไม่มีขั้นตอน']);
  const steps = normalizeSteps([{ head: 'h', detail: 'd', image: 'u', marks: [{ text: 'a', box: { x: 1, y: 1, w: 5, h: 5 } }, { text: 'b' }] }, { head: 'h2' }]);
  assert.deepEqual(submitProblems({ title: 't', steps }), ['ขั้นที่ 2: ยังไม่มีข้อความในตาราง "ขั้นตอนการปฏิบัติงาน"']);
  assert.deepEqual(unplacedMarks(steps), ['1.2']);
});

test('wiSignRows: ผู้จัดทำ = ส่งล่าสุด · ลายเซ็นก่อนส่งรอบใหม่ไม่นับ', () => {
  const flow = { steps: [{ sig_label: 'ผู้ตรวจสอบ' }, { sig_label: 'ผู้อนุมัติ' }] };
  const acts = [
    { action: 'submit', actor_name: 'A', acted_at: '2026-12-01T01:00:00Z', step_index: null },
    { action: 'approve', actor_name: 'B', acted_at: '2026-12-01T02:00:00Z', step_index: 0 },
    { action: 'submit', actor_name: 'A2', acted_at: '2026-12-01T03:00:00Z', step_index: null },
  ];
  const r = wiSignRows(flow, acts);
  assert.deepEqual(r.map(x => x.label), ['ผู้จัดทำ', 'ผู้ตรวจสอบ', 'ผู้อนุมัติ']);
  assert.equal(r[0].name, 'A2');
  assert.equal(r[1].name, null);
  assert.equal(wiSignRows(null, []).length, 3);
  assert.equal(wiEditable('rejected'), true);
  assert.equal(wiEditable('approved'), false);
});
