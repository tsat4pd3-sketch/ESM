import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEEK_HEAD, taskTree, weekPlanRows } from '../planTasks.js';

const topics = new Map([['t1', 'A ถูกหนีบ'], ['t2', 'B ของหนักทับ']]);
const weeks = [{ act_task: 'w2', chk_topic: 't2', week_start: '2026-12-28' }, { act_task: 'w1', chk_topic: 't1', week_start: '2026-12-21' }];
const part = (chk_topic, act_area, audited_on) => ({ chk_topic, act_area, audited_on });
const make = (parts, areaCount = 2) => weekPlanRows({ weeks, topics, parts, areaCount, sortNo: 3, title: 'ตรวจตามพื้นที่' });

test('แผนตรวจ: 1 สัปดาห์ = 1 ข้อย่อย เรียงตามวัน (จันทร์ถึงอาทิตย์ ข้ามปีได้)', () => {
  const [h, ...k] = make([]);
  assert.deepEqual([h.act_task, h.sort_no], [WEEK_HEAD, 3]);
  assert.deepEqual(k.map(r => [r.act_task, r.title, r.start_date, r.end_date, r.progress]), [['w1', 'A ถูกหนีบ', '2026-12-21', '2026-12-27', 0], ['w2', 'B ของหนักทับ', '2026-12-28', '2027-01-03', 0]]);
});
test('% = พื้นที่ที่ตรวจหัวข้อนั้นในสัปดาห์นั้น (พื้นที่เดียวตรวจ 2 ครั้ง = 1) · ครบทุกพื้นที่ = 100 + วันเสร็จ', () => {
  const k = make([part('t1', 'a', '2026-12-21'), part('t1', 'a', '2026-12-22'), part('t2', 'b', '2026-12-23'), part('t1', 'b', '2026-12-20'), part('t2', 'a', '2026-12-28'), part('t2', 'b', '2027-01-03')]);
  assert.deepEqual(k.slice(1).map(r => [r.progress, r.done_on]), [[50, null], [100, '2027-01-03']]);
  assert.equal(taskTree(k)[0].row.progress, 75);
});
test('ไม่มีแผนตรวจ = ไม่มีแถว · ไม่มีพื้นที่ = 0%', () => {
  assert.deepEqual(weekPlanRows({ weeks: [], topics, parts: [], areaCount: 2, sortNo: 1, title: 'x' }), []);
  assert.equal(make([part('t1', 'a', '2026-12-21')], 0)[1].progress, 0);
});
