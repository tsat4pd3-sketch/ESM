import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTeamChart } from '../teamChart.js';

const r = (code, role, unit = null, extra = {}) => ({ employee_code: code, employee_name: `n${code}`, role, unit, ...extra });

test('คณะกรรมการ: ประธานบนสุด · แถวล่างเรียง รองประธาน → ผู้ประสานงาน → ที่ปรึกษา', () => {
  const { committee } = buildTeamChart([r('3', 'advisor'), r('1', 'chairman'), r('4', 'admin'), r('2', 'vice')], { teams: [] });
  assert.deepEqual(committee.chair.map(p => p.employee_code), ['1']);
  assert.deepEqual(committee.second.map(x => x.title), ['รองประธาน', 'ผู้ประสานงาน', 'ที่ปรึกษา']);
});

test('ทีมย่อย: chairman = หัวหน้าทีม · vice = รอง · ที่เหลือ = สมาชิก · ทีมที่ไม่รู้จักไม่หาย', () => {
  const rows = [r('1', 'chairman', 'std'), r('2', 'vice', 'std'), r('3', 'standard', 'std'), r('4', 'member', 'zzz')];
  const { teams } = buildTeamChart(rows, { teams: [{ key: 'std', label: 'ทีมมาตรฐาน' }, { key: 'pr', label: 'ประชาสัมพันธ์' }] });
  assert.equal(teams.length, 3);
  assert.deepEqual(teams[0].lead.map(p => p.employee_code), ['1']);
  assert.deepEqual(teams[0].vice.map(p => p.employee_code), ['2']);
  assert.deepEqual(teams[0].members.map(m => m.title), ['สมาชิก']);
  assert.equal(teams[1].members.length, 0);          // ทีมว่างยังแสดง
  assert.equal(teams[2].key, 'zzz');                 // หน่วยที่ไม่อยู่ในรายการ = ต่อท้าย
});

test('กลุ่มย่อยสมาชิก: เรียงตาม groupOrder และติดป้ายกลุ่ม', () => {
  const rows = [r('9', 'owner', 'audit'), r('8', 'auditor', 'audit'), r('7', 'chairman', 'audit')];
  const { teams } = buildTeamChart(rows, {
    teams: [{ key: 'audit', label: 'ทีมตรวจประเมิน' }],
    memberGroup: (m) => (m.role === 'auditor' ? 'สมาชิกตรวจประเมิน' : m.role === 'owner' ? 'สมาชิกรับผิดชอบพื้นที่' : ''),
    groupOrder: ['สมาชิกตรวจประเมิน', 'สมาชิกรับผิดชอบพื้นที่'],
  });
  assert.deepEqual(teams[0].members.map(m => m.group), ['สมาชิกตรวจประเมิน', 'สมาชิกรับผิดชอบพื้นที่']);
  assert.deepEqual(teams[0].lead.map(p => p.employee_code), ['7']);
});
