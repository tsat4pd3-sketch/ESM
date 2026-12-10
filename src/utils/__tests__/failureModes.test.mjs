/* 🔧 อาการเสียของใบ MO (src/utils/failureModes.js) · 2026-12-10 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FM_UNKNOWN, isFailureCoded, failureLabel, failureRequired, failureMissing, failureGate, suggestFailureMode, failureMix,
} from '../failureModes.js';

const modes = [
  { key: 'wear', label: 'สึกหรอ', keywords: ['สึก', 'ลูกปืน'], sort_order: 10 },
  { key: 'leak', label: 'รั่ว', keywords: ['รั่ว', 'ซึม'], sort_order: 40 },
  { key: 'sensor', label: 'เซนเซอร์ผิดพลาด', keywords: ['sensor', 'เซนเซอร์'], sort_order: 90 },
  { key: FM_UNKNOWN, label: 'ระบุไม่ได้', keywords: [], sort_order: 999 },
];
const types = [
  { name: 'Breakdown Maintenance', requires_failure_mode: true },
  { name: 'Preventive Maintenance', requires_failure_mode: false },
];

test('failureRequired — ประเภทงาน "หรือ" เกรด A · ไม่รู้เกรด = ตามประเภทงาน', () => {
  assert.equal(failureRequired({ repairType: 'Breakdown Maintenance', repairTypes: types }).required, true);
  assert.equal(failureRequired({ repairType: 'Preventive Maintenance', repairTypes: types }).required, false);
  const a = failureRequired({ repairType: 'Preventive Maintenance', repairTypes: types, gradeRes: { grade: 'A' } });
  assert.equal(a.required, true);
  assert.equal(a.byGrade, true);
  assert.equal(failureRequired({ repairType: 'ไม่มีในทะเบียน', repairTypes: types, gradeRes: { grade: 'B' } }).required, false);
});

test('failureMissing — ว่าง · ระบุไม่ได้ต้องมีหมายเหตุ · ค่านอกทะเบียน', () => {
  assert.equal(failureMissing({}).length, 1);
  assert.equal(failureMissing({ failure_mode: FM_UNKNOWN, failure_mode_note: 'สั้น' }).length, 1);
  assert.deepEqual(failureMissing({ failure_mode: FM_UNKNOWN, failure_mode_note: 'ต้องรอผู้ผลิตมาดู' }), []);
  assert.deepEqual(failureMissing({ failure_mode: 'wear' }, modes), []);
  assert.equal(failureMissing({ failure_mode: 'ลูกปืนแตก' }, modes).length, 1);   // พิมพ์มือ ต้องเลือกจากรายการ
  assert.deepEqual(failureMissing({ failure_mode: 'ลูกปืนแตก' }, null), []);      // ไม่รู้ทะเบียน = ไม่ตรวจ
});

test('failureGate — อ่านทะเบียนไม่ได้ = ไม่บังคับ · ไม่บังคับตามประเภท + เกรดยังโหลด = pending', () => {
  const req = failureRequired({ repairType: 'Breakdown Maintenance', repairTypes: types });
  assert.equal(failureGate({ req, mo: {}, modes }).ok, false);
  assert.equal(failureGate({ req, mo: { failure_mode: 'leak' }, modes }).ok, true);
  assert.equal(failureGate({ req, mo: {}, modes, modesFailed: true }).required, false);
  assert.equal(failureGate({ req, mo: {}, modes, gradeLoading: true }).pending, false);
  const pm = failureRequired({ repairType: 'Preventive Maintenance', repairTypes: types });
  const g = failureGate({ req: pm, mo: {}, modes, gradeLoading: true });
  assert.equal(g.required, false);
  assert.equal(g.pending, true);
});

test('suggestFailureMode — นับคำตรง · ไม่เสนอ "ระบุไม่ได้" · ข้อความว่าง = null', () => {
  assert.equal(suggestFailureMode('ลูกปืนสึก เปลี่ยนใหม่', modes).key, 'wear');
  assert.equal(suggestFailureMode('Sensor ไม่จับ', modes).key, 'sensor');
  assert.equal(suggestFailureMode('', modes), null);
  assert.equal(suggestFailureMode('ไม่ทราบสาเหตุ', modes), null);
});

test('isFailureCoded / failureLabel / failureMix', () => {
  assert.equal(isFailureCoded(FM_UNKNOWN), false);
  assert.equal(isFailureCoded(' '), false);
  assert.equal(isFailureCoded('ลูกปืนแตก'), true);
  assert.equal(failureLabel('leak', modes), 'รั่ว');
  assert.equal(failureLabel('ลูกปืนแตก', modes), 'ลูกปืนแตก');
  const m = failureMix([{ failure_mode: 'wear' }, { failure_mode: FM_UNKNOWN }, {}, { failure_mode: 'leak' }]);
  assert.deepEqual([m.total, m.coded, m.unknown, m.blank], [4, 2, 1, 1]);
  assert.equal(m.unknownPct, 33.3);
  assert.equal(failureMix([{}]).unknownPct, null);
});

test('suggestFailureModes — คะแนนเสมอ = เสนอทั้ง 2 ตัว ไม่เลือกข้างแทนคน', async () => {
  const { suggestFailureModes } = await import('../failureModes.js');
  const r = suggestFailureModes('sensor ไม่จับ ลูกปืนสึก', modes, 2).map(m => m.key);
  assert.deepEqual(r, ['wear', 'sensor']);   // wear 2 คำ ก่อน sensor 1 คำ
  assert.deepEqual(suggestFailureModes('ไม่มีคำไหนตรง', modes), []);
});
