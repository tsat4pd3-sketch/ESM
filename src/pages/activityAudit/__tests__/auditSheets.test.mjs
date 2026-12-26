/* 📄 แบบตรวจ/ทีม ⇄ Excel — ดาวน์โหลดแล้วอัพโหลดกลับต้องไม่มีอะไรเปลี่ยน · แถวผิดต้องบอกเลขแถว ไม่เดา */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORM_HEAD, TEAM_HEAD, formAoa, planForm, planTeam, sheetOrigin, teamAoa, teamCodes } from '../auditSheets.js';
import { teamKeyOf } from '../../../utils/teamRoles.js';

const topics = [{ chk_topic: 't1', topic_no: 1, topic_name: 'PPE', is_open: true }, { chk_topic: 't2', topic_no: 2, topic_name: 'ไฟฟ้า', is_open: false }];
const items = [{ chk_item: 'a', chk_topic: 't1', item_no: 1, item_name: 'สวมครบ', score_max: 5, is_open: true }, { chk_item: 'b', chk_topic: 't1', item_no: 2, item_name: 'สภาพดี', score_max: 3, is_open: false }];
const sh = (rows) => [{ name: 'x', rows }];
const form = (...r) => planForm(sh([FORM_HEAD, ...r]), { topics, items });

test('แบบตรวจ: ดาวน์โหลดแล้วอัพโหลดกลับ = ไม่มีอะไรเปลี่ยน', () => {
  assert.deepEqual(planForm(sh(formAoa(topics, items)), { topics, items }), { rows: [], errors: [], topics: [], items: [], keep: 0 });
});
test('แบบตรวจ: เพิ่ม/แก้ + เว้นหัวข้อ = หัวข้อแถวบน · ค่าว่าง = 5 และเปิด · ไม่อยู่ในไฟล์ = นับ ไม่ลบ', () => {
  const p = form([1, 'PPE ใหม่', 1, 'สวมครบ', 5, 'เปิด'], [3, 'ดับเพลิง', 1, 'ถังไม่ถูกขวาง', '', ''], ['', '', 2, 'มีบันทึก', 4, 'ปิด'], []);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.topics, [{ topic_no: 1, topic_name: 'PPE ใหม่' }, { topic_no: 3, topic_name: 'ดับเพลิง' }]);
  assert.deepEqual(p.items.map(i => [i.topic_no, i.item_no, i.score_max, i.is_open]), [[3, 1, 5, true], [3, 2, 4, false]]);
  assert.equal(p.keep, 1);
});
test('แบบตรวจ: แถวผิดบอกเลขแถวใน Excel', () => {
  const p = form(['x', 'A', 1, 'a'], [1, 'PPE', 1, 'a', 6], [1, 'อื่น', 2, 'b'], [1, 'PPE', '', 'b'], [1, 'PPE', 3, 'c'], [1, 'PPE', 3, 'd'], [1, 'PPE', 4, 'e', 5, 'ใช่']);
  assert.deepEqual(p.errors.map(e => e.n), [2, 3, 4, 5, 7, 8]);
  assert.equal(p.errors[4].ref, 6);
});
test('ไฟล์อื่น = null', () => {
  assert.equal(form && planForm(sh([['a', 'b']]), { topics, items }), null);
  assert.equal(teamCodes(sh([FORM_HEAD])), null);
});

const areas = [{ act_area: 'A', area_code: 'A01', act_area_name: 'HDF' }];
const row = (o) => { const r = { activity: 'act11', year: 2026, employee_name: 'ก', unit: null, act_area: null, department: null, status: 'Active', ...o }; return { ...r, team_key: teamKeyOf(r) }; };
const team = [row({ employee_code: '1000001', role: 'chairman' }), row({ employee_code: '1000002', role: 'owner', unit: 'ทีมตรวจ', act_area: 'A' })];
const people = new Map([['1000001', 'ก'], ['1000002', 'ก'], ['1000003', 'ค']]);
const plan = (rows) => planTeam(sh(rows), { team, areas, people, activity: 'act11', year: 2026 });

test('ทีม: ดาวน์โหลดแล้วอัพโหลดกลับ = ไม่มีอะไรเปลี่ยน', () => assert.deepEqual(plan(teamAoa(team, areas)), { rows: [], errors: [], save: [], keep: 0 }));
test('ทีม: เพิ่มใหม่ใช้ชื่อจากทะเบียน · รหัสพื้นที่อย่างเดียวก็ได้ · รหัสเป็นตัวเลขก็ได้', () => {
  const p = plan([TEAM_HEAD, [1000003, 'พิมพ์ผิด', 'ทีมตรวจ', 'ผู้รับผิดชอบพื้นที่', 'A01', 'PD1', '']]);
  assert.deepEqual(p.errors, []);
  assert.deepEqual([p.save[0].employee_name, p.save[0].role, p.save[0].act_area, p.save[0].status, p.save[0].team_key], ['ค', 'owner', 'A', 'Active', 'act11|2026|1000003|owner|ทีมตรวจ|A']);
  assert.equal(p.keep, 2);
});
test('ทีม: แถวผิดทุกแบบ', () => {
  const p = plan([TEAM_HEAD, ['12', '', 'ทีม', 'สมาชิก'], ['9999999', '', 'ทีม', 'สมาชิก'], ['1000001', '', '', 'ประธาน'], ['1000001', '', 'คณะกรรมการ', 'สมาชิก'],
    ['1000001', '', 'ทีม', 'ผู้รับผิดชอบพื้นที่', ''], ['1000001', '', 'ทีม', 'ผู้ตรวจ', 'A01'], ['1000001', '', 'ทีม', 'ผู้รับผิดชอบพื้นที่', 'Z9'], ['1000001', '', 'ทีม', 'ผู้ตรวจ', '', '', 'ลา'],
    ['1000001', '', 'ทีม', 'ผู้ตรวจ'], ['1000001', '', 'ทีม', 'ผู้ตรวจ']]);
  assert.equal(p.errors.length, 9); assert.equal(p.save.length, 1);
});
test('ที่มาของไฟล์', () => assert.deepEqual(sheetOrigin(sh([['ที่มาของไฟล์', 'act07', 'Lean', 2026]])), { code: 'act07', name: 'Lean', year: 2026 }));
