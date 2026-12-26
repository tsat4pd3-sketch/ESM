import test from 'node:test';
import assert from 'node:assert/strict';
import { areaRows, auditSummary, issueState, itemsToCheck, monthPercents, peopleRows, percentBy, rotateWeeks, yearWeeks } from '../chk.js';

const topics = [{ chk_topic: 't2', topic_no: 2 }, { chk_topic: 't1', topic_no: 1 }];
const it = (chk_item, chk_topic, item_no, is_open = true) => ({ chk_item, chk_topic, item_no, item_name: chk_item, score_max: 5, is_open });
const items = [it('a', 't1', 1), it('b', 't1', 2, false), it('c', 't1', 3), it('d', 't2', 1)];
const cfg = { pass_percent: 80, issue_score: 3 };

test('ใบใหม่ = เฉพาะข้อที่เปิดของหัวข้อที่เลือก เรียงตามลำดับ', () => {
  const g = itemsToCheck({ topics, items, picked: ['t2', 't1'] });
  assert.deepEqual(g.map(x => x.items.map(i => i.chk_item)), [['a', 'c'], ['d']]);
});
test('แก้ใบเดิม = ข้อเดิมข้อความเดิม แม้ข้อนั้นปิดแล้ว · ข้อที่เพิ่มทีหลังไม่โดนบังคับ', () => {
  const old = { topics: ['t1'], scores: [{ chk_item: 'a', item_no: 1, item_name: 'เดิม', score_max: 5 }, { chk_item: 'b', item_no: 2, item_name: 'b', score_max: 5 }] };
  const g = itemsToCheck({ topics, items, picked: ['t1', 't2'], old });
  assert.deepEqual(g.map(x => x.items.map(i => i.chk_item)), [['a', 'b'], ['d']]);
  assert.equal(g[0].items[0].item_name, 'เดิม');
});
test('สรุปใบ: ยังไม่ครบ = ยังไม่มีผล · ครบ = เทียบเกณฑ์ · ข้อต่ำ', () => {
  const g = itemsToCheck({ topics, items, picked: ['t1'] });
  assert.equal(auditSummary(g, { a: 5 }, cfg).pass, null);
  const s = auditSummary(g, { a: 5, c: 3 }, cfg);
  assert.deepEqual([s.percent, s.pass, s.low.map(i => i.chk_item)], [80, true, ['c']]);
  assert.equal(auditSummary([], {}, cfg).pass, null);
});
test('พื้นที่ที่ยังไม่ตรวจขึ้นก่อน · กรองเดือนและหัวข้อ · พื้นที่ปิดไม่ขึ้น', () => {
  const areas = [{ act_area: 'x' }, { act_area: 'y' }, { act_area: 'z', status: 'Inactive' }];
  const audits = [{ chk_audit: '1', act_area: 'x', topics: ['t1'], audited_on: '2026-12-02' }];
  const keys = (o) => areaRows({ areas, audits, ...o }).map(r => r.key);
  assert.deepEqual(keys({ month: 12 }), ['todo-y', '1']);
  assert.deepEqual(keys({ month: 12, topic: 't2' }), ['todo-x', 'todo-y']);
  assert.deepEqual(keys({ month: 11 }), ['todo-x', 'todo-y']);
});
test('% รวม = คะแนนรวม ÷ เต็มรวม · เดือนไม่มีใบ = null', () => {
  const p = [{ chk_audit: '1', audited_on: '2026-01-05', score: 5, score_max: 5, topic_name: 'A' }, { chk_audit: '2', audited_on: '2026-01-09', score: 5, score_max: 15, topic_name: 'A' }];
  assert.deepEqual(monthPercents(p).slice(0, 2), [50, null]);
  assert.deepEqual(percentBy(p, r => r.topic_name), [{ key: 'A', name: 'A', audits: 2, last: '2026-01-09', percent: 50 }]);
});
test('เกินกำหนดเฉพาะที่ยังรอแก้', () => {
  assert.equal(issueState({ status: 'OPEN', due_date: '2026-12-01' }, '2026-12-02'), 'OVERDUE');
  assert.equal(issueState({ status: 'OPEN', due_date: '2026-12-02' }, '2026-12-02'), 'OPEN');
  assert.equal(issueState({ status: 'WAIT_VERIFY', due_date: '2026-12-01' }, '2026-12-02'), 'WAIT_VERIFY');
});
test('1 คนหลายกิจกรรม = 1 แถว · คนที่อยู่หลายกิจกรรมขึ้นก่อน', () => {
  const r = peopleRows([
    { activity: 'act07', employee_code: '2', employee_name: 'ข', role: 'auditor', unit: 'ตรวจ' },
    { activity: 'act02', employee_code: '2', role: 'chairman', unit: null },
    { activity: 'act07', employee_code: '1', employee_name: 'ก', role: 'chairman', unit: 'ตรวจ' },
  ], ['act02', 'act07']);
  assert.deepEqual(r.map(p => p.code), ['2', '1']);
  assert.deepEqual(r[0].acts, [{ activity: 'act02', roles: ['ประธาน'] }, { activity: 'act07', roles: ['ผู้ตรวจ'] }]);
  assert.deepEqual(r[1].acts[0].roles, ['หัวหน้าทีม']);
});

test('📅 สัปดาห์ของปี = จันทร์ถึงอาทิตย์ ครบทุกวัน · คาบเกี่ยวปีใหม่อยู่ทั้ง 2 ปี', () => {
  const w = yearWeeks(2026);
  assert.deepEqual([w[0], w[w.length - 1]], [{ no: 1, start: '2025-12-29', end: '2026-01-04' }, { no: 53, start: '2026-12-28', end: '2027-01-03' }]);
  assert.equal(yearWeeks(2027)[0].start, '2026-12-28');
});
test('📅 วนหัวข้อตามลำดับที่เลือก เฉพาะช่วงที่กำหนด', () => {
  const w = yearWeeks(2026);
  assert.deepEqual(rotateWeeks(w, ['b', 'a'], '2026-12-14', '2026-12-28').map(x => [x.week_start, x.chk_topic]), [['2026-12-14', 'b'], ['2026-12-21', 'a'], ['2026-12-28', 'b']]);
  assert.deepEqual(rotateWeeks(w, [], '2026-12-14', '2026-12-28'), []);
});
test('📅 กรองสัปดาห์ = เฉพาะใบในสัปดาห์นั้น', () => {
  const audits = [{ chk_audit: '1', act_area: 'x', topics: ['t'], audited_on: '2026-12-20' }, { chk_audit: '2', act_area: 'x', topics: ['t'], audited_on: '2026-12-21' }];
  assert.deepEqual(areaRows({ areas: [{ act_area: 'x' }], audits, month: 'week', week: { start: '2026-12-21', end: '2026-12-27' } }).map(r => r.key), ['2']);
});
