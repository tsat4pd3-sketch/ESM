/* 🛡️ KYT — ตาราง ทีม × เดือน · % ส่ง · ตรวจไฟล์วิดีโอ · ฟอร์ม (06/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { VIDEO_MAX_BYTES, assertKytVideo, byDepartment, checkKyt, defaultAttendees, kytMatrix, monthPhase, videoExt } from '../kyt.js';

const NOW = new Date(2026, 9, 15);   // 15 ต.ค. 2026 (ตรึงเวลา — ด่านนาฬิกา +400 วัน)
const G = [
  { id: 1, section: 'PD1', department: 'Press', name: 'A', status: 'Active' },
  { id: 2, section: 'PD1', department: 'Press', name: 'B', status: 'Active' },
  { id: 3, section: 'QA', department: '', name: 'Q', status: 'Inactive' },
];

test('monthPhase แบ่ง อดีต/เดือนนี้/อนาคต จาก now ที่ส่งมา', () => {
  assert.equal(monthPhase(2026, 9, NOW), 'past');
  assert.equal(monthPhase(2026, 10, NOW), 'current');
  assert.equal(monthPhase(2026, 11, NOW), 'future');
  assert.equal(monthPhase(2025, 12, NOW), 'past');
  assert.equal(monthPhase(2027, 1, NOW), 'future');
});

test('kytMatrix: เดือนอนาคตไม่นับ · ทีมปิดไม่นับ · % = ส่ง ÷ ถึงกำหนด', () => {
  const kyts = [{ group_id: 1, year: 2026, month: 1 }, { group_id: 1, year: 2026, month: 10 }, { group_id: 2, year: 2026, month: 10 },
    { group_id: 3, year: 2026, month: 2 }, { group_id: 1, year: 2025, month: 1 }];
  const m = kytMatrix({ groups: G, kyts, year: 2026, now: NOW });
  const [a, b, q] = m.rows;
  assert.equal(a.cells[0].state, 'done');
  assert.equal(a.cells[1].state, 'missing');
  assert.equal(a.cells[10].state, 'future');
  assert.deepEqual([a.done, a.due], [2, 10]);
  assert.deepEqual([b.done, b.due], [1, 10]);
  assert.equal(q.cells[1].state, 'done', 'ทีมที่ปิดแล้วยังเห็นผลงานเดิม');
  assert.equal(q.cells[0].state, 'off');
  assert.deepEqual([q.done, q.due], [0, 0], 'ทีมปิดไม่เข้าตัวหาร');
  assert.deepEqual(m.byMonth[9], { done: 2, due: 2, pct: 100 });
  assert.equal(m.byMonth[11].pct, null, 'เดือนอนาคตยังไม่มีตัวหาร = null ไม่ใช่ 0%');
  assert.equal(m.total.pct, (3 / 20) * 100);
});

test('kytMatrix: ไม่มีทีม = % เป็น null (ห้ามโชว์ 0%)', () => {
  const m = kytMatrix({ groups: [], kyts: [], year: 2026, now: NOW });
  assert.equal(m.total.pct, null);
});

test('byDepartment รวมทีมในแผนกเดียวกัน', () => {
  const m = kytMatrix({ groups: G, kyts: [{ group_id: 1, year: 2026, month: 10 }], year: 2026, now: NOW });
  const d = byDepartment(m);
  const press = d.find(x => x.department === 'Press');
  assert.deepEqual([press.groups, press.done, press.due], [2, 1, 20]);
  assert.equal(d.find(x => x.section === 'QA').pct, null);
});

test('assertKytVideo: ชนิด + เพดาน 10 MB', () => {
  assert.ok(assertKytVideo({ type: 'video/mp4', size: 5e6, name: 'a.mp4' }).bytes);
  assert.ok(assertKytVideo({ type: 'video/mp4', size: VIDEO_MAX_BYTES + 1, name: 'a.mp4' }).error.includes('10 MB'));
  assert.ok(assertKytVideo({ type: 'image/jpeg', size: 1, name: 'a.jpg' }).error);
  assert.ok(assertKytVideo({ type: '', size: 1, name: 'clip.MOV' }).bytes, 'ไม่มี type แต่นามสกุลเป็นวิดีโอ = รับ');
  assert.equal(videoExt({ type: 'video/quicktime' }), 'mov');
  assert.equal(videoExt({ type: '', name: 'x.3gp' }), '3gp');
});

test('defaultAttendees: หัวหน้าก่อน · checkKyt บอกช่องที่ขาด', () => {
  const att = defaultAttendees([{ employee_code: '2000002', employee_name: 'B', role: 'member' }, { employee_code: '2000001', employee_name: 'A', role: 'leader' }]);
  assert.deepEqual(att.map(a => a.code), ['2000001', '2000002']);
  const ok = { group_id: 1, kyt_date: '2026-10-01', attendees: att, r1_problem: 'x', r2_fix: 'y', r3_keyword: 'z' };
  assert.equal(checkKyt(ok), null);
  assert.equal(checkKyt({ ...ok, r3_keyword: ' ' }), 'กรอก R3 KYT Keyword');
  assert.equal(checkKyt({ ...ok, attendees: [] }), 'ต้องมีผู้เข้าร่วมอย่างน้อย 1 คน');
});
