/* 📋 Store › สรุป (30/12) — 1 ใบ/1 ยอดอยู่แถวเดียว · คิวที่อ่านไม่ได้ห้ามเป็น 0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { storeSummary } from '../storeSummary.js';
import { STORE_SUBS } from '../storeUnits.js';
import { STEP_COLS } from '../storeSlips.js';

const NOW = Date.parse('2026-12-27T10:00:00Z');
const ago = (m) => new Date(NOW - m * 60000).toISOString();
const w = (id, status, m = 5) => ({ id, status, mat_no: '20066542', line_name: 'A', requested_at: ago(m) });
const D = {
  receipts: [{ id: 1, status: 'pending', mat_no: '20066542', source_line: 'A', dest_line_name: 'STORE', qty_expected: 5, created_at: ago(5) }], plating: [{ id: 5, after_mat: '20066542', before_mat: '20066542', qty_sent: 10, sent_at: ago(5) }],
  lots: [{ id: 1, status: 'pending', child_mat_no: '20066542' }, { id: 2, status: 'producing', child_mat_no: '20066542', created_at: ago(31 * 1440) }],
  buys: [{ mat_no: '30047784', status: 'pending', first_at: ago(9) }, { mat_no: '30047785', status: 'ordered', first_at: ago(9) }],
  wips: [w(1, 'pending'), w(2, 'preparing'), w(3, 'delivered')], raws: [], rounds: [], sent: [], workDate: '2026-12-27',
  short: [{ code: 'A', line_name: 'STORE', mat_no: '30047784' }, { code: 'A', line_name: 'STORE', mat_no: '30047784' }, { code: 'E', line_name: 'STORE', mat_no: '30047784' }, { code: 'F', line_name: 'A', mat_no: '20066542' }],
  gaps: [{ line_name: 'A', mat_no: '20066542', overdue: true }],
  neg: [{ line_name: 'A', mat_no: '20066542' }, { line_name: 'B', mat_no: '20066542' }],
};
const flat = (cards) => Object.fromEntries(cards.flatMap(c => c.rows).map(r => [r.key, r]));
const nums = (cards) => Object.fromEntries(Object.entries(flat(cards)).map(([k, r]) => [k, r.n]));

test('สรุป Store: แต่ละใบนับครั้งเดียว · ยอดติดลบที่อยู่ในคิวรอลงจ่ายแล้วไม่นับซ้ำ', () => {
  const s = storeSummary(D, NOW);
  assert.deepEqual(nums(s), { prep: 1, send: 1, in: 1, order: 1, arrive: 3, take: 1, low: 1, gap: 1, neg: 1 });
  const r = flat(s);
  assert.deepEqual([r.low.notes[0][1], r.gap.notes[0][1], r.arrive.notes[0][1]], [1, 1, 1]);
});

test('สรุป Store: กรองสโตร์ · ขอบเขตไลน์ · อ่านไม่ได้ = null ไม่ใช่ 0', () => {
  assert.deepEqual(nums(storeSummary(D, NOW, { unit: 'pur' })), { prep: 0, send: 0, in: 0, order: 1, arrive: 1, take: 0, low: 1, gap: 0, neg: 0 });
  assert.equal(nums(storeSummary(D, NOW, { lineOk: (l) => l !== 'A' })).gap, 0);
  for (const [k, rows] of Object.entries({ wips: ['prep', 'send', 'take'], buys: ['order', 'arrive'], extras: ['in', 'arrive'], short: ['low'], gaps: ['gap', 'neg'], neg: ['neg'], lots: ['arrive'], sent: ['prep', 'send', 'take'] })) {
    const n = nums(storeSummary(D, NOW, { bad: [k] }));
    assert.deepEqual(Object.keys(n).filter(x => n[x] === null).sort(), rows.sort(), k);
  }
});

test('สรุป Store: ทุกแถวพาไปหน้าที่มีจริง', () => {
  for (const r of Object.values(flat(storeSummary({ ...D, short: [...D.short, { code: 'D', line_name: 'A', mat_no: '1' }] }, NOW)))) {
    if (r.to.fn) assert.ok(STORE_SUBS[r.to.tab].some(x => x.key === r.to.fn), r.key);
    if (r.to.step) assert.ok(STEP_COLS[r.to.tab].some(x => x.key === r.to.step), r.key);
  }
});
