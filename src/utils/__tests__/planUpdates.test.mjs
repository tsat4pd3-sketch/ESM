import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateOfWeek, newestFirst, ownsTask, planActivity, progressOf, updateBlock, updateMarks } from '../planUpdates.js';

test('คลิกสัปดาห์ → วันที่ตั้งต้น: ที่ผ่านมา = วันแรกของสัปดาห์ · สัปดาห์นี้/อนาคต = วันนี้', () => {
  assert.equal(dateOfWeek(0, 2026, '2026-12-26'), '2026-01-01');
  assert.equal(dateOfWeek(34, 2026, '2026-12-26'), '2026-09-15');
  assert.equal(dateOfWeek(47, 2026, '2026-12-26'), '2026-12-26');
  assert.equal(dateOfWeek(47, 2026, '2026-05-10'), '2026-05-10');
  assert.equal(dateOfWeek(5, 2027, '2026-12-26'), '2026-12-26');
});
test('จุดบน Gantt = สัปดาห์ที่มีอัพเดท นับซ้ำในสัปดาห์เดียว · นอกปีไม่นับ', () => {
  const m = updateMarks([{ act_task: 'a', on_date: '2026-06-03' }, { act_task: 'a', on_date: '2026-06-07' }, { act_task: 'b', on_date: '2025-06-03' }], 2026);
  assert.deepEqual(m.get('a'), [{ col: 20, n: 2 }]);
  assert.equal(m.has('b'), false);
});
test('ด่านก่อนบันทึก + % ตามสถานะ', () => {
  const v = { on: '2026-06-03', status: 'doing', pct: '40', detail: 'x' };
  assert.equal(updateBlock(v, '2026-06-03'), null);
  assert.match(updateBlock({ ...v, on: '2026-06-04' }, '2026-06-03'), /ไม่เกินวันนี้/);
  assert.match(updateBlock({ ...v, pct: '100' }, '2026-06-03'), /1–99/);
  assert.match(updateBlock({ ...v, detail: ' ' }, '2026-06-03'), /รายละเอียด/);
  assert.equal(updateBlock({ ...v, status: 'done', pct: '' }, '2026-06-03'), null);
  assert.deepEqual([progressOf('wait', '40'), progressOf('doing', '40'), progressOf('done', '')], [0, 40, 100]);
});
test('ผู้รับผิดชอบ = รหัสตรงกันเท่านั้น · ไม่มีรหัส = ไม่ใช่', () => {
  assert.deepEqual([ownsTask({ owner_code: ' 1000002 ' }, '1000002'), ownsTask({ owner_code: null }, ''), ownsTask({ owner_code: '1000003' }, '1000002')], [true, false, false]);
});
test('เรียงใหม่สุดก่อน · รหัสกิจกรรมของตารางแผน', () => {
  assert.deepEqual(newestFirst([{ on_date: '2026-01-02', created_at: 'a' }, { on_date: '2026-01-03', created_at: 'a' }, { on_date: '2026-01-03', created_at: 'b' }]).map(x => x.on_date + x.created_at), ['2026-01-03b', '2026-01-03a', '2026-01-02a']);
  assert.deepEqual([planActivity('act02_task'), planActivity('act03_task', 'x'), planActivity('act_task', 'act11')], ['act02', 'act03', 'act11']);
});
