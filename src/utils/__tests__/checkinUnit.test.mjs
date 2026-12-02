/* ══ 📸 snapshot ที่ 5 — สังกัด ณ วันที่เช็คชื่อ (02/12) ═══════════════════════════════════
 * กันคลาสบั๊ก: ย้ายคนข้ามหน่วย แล้วยอดคนมา/OT ของเดือนก่อนย้ายตามไปด้วย
 * (วัดจริง audit_log 90 วัน: 387/421 คน · 757 ครั้ง) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHECKIN_UNIT_COLS, logSectionOf, logTeamOf, logLineIdOf, logOrgNodeOf,
  hasUnitStamp, unitStampCoverage,
} from '../checkinUnit.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/* `src/lib/checkinSave.js` import แบบไม่มีนามสกุล (bundler resolve ให้) ⇒ node:test import ตรงไม่ได้
   ⇒ ตัวเขียนตรวจด้วยการสแกนซอร์ส (แพทเทิร์นเดียวกับด่าน close_input_snapshot) */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CHECKIN_SRC = readFileSync(join(ROOT, 'src/lib/checkinSave.js'), 'utf8');

test('ค่าที่ตรึงชนะทะเบียนสด — ย้ายคนแล้วยอดเก่าต้องไม่ขยับ', () => {
  /* คนนี้เช็คชื่อตอนอยู่ PD3 ไลน์ 7 ทีม A · วันนี้ถูกย้ายไป PD1 ไลน์ 2 ทีม B */
  const log = {
    emp_section: 'PD3', emp_team: 'A', emp_line_id: 7, emp_org_node_id: 'node-old',
    employees: { section: 'PD1', team: 'B', line_id: 2, org_node_id: 'node-new' },
  };
  assert.equal(logSectionOf(log), 'PD3');
  assert.equal(logTeamOf(log), 'A');
  assert.equal(logLineIdOf(log), 7);
  assert.equal(logOrgNodeOf(log), 'node-old');
});

test('ยังไม่ตรึง (null/ว่าง) = ถอยไปทะเบียนสดเป๊ะ — ใบที่บันทึกก่อน 02/12', () => {
  const log = { emp_section: null, emp_team: '', emp_line_id: null, emp_org_node_id: null,
                employees: { section: 'PD1', team: 'B', line_id: 2, org_node_id: 'n2' } };
  assert.equal(logSectionOf(log), 'PD1');
  assert.equal(logTeamOf(log), 'B');
  assert.equal(logLineIdOf(log), 2);
  assert.equal(logOrgNodeOf(log), 'n2');
});

test('ไม่รู้ทั้งคู่ = null (ตอบไม่ได้ ห้ามเดา ห้ามยัดเข้า "ไม่ระบุ" เงียบๆ)', () => {
  assert.equal(logSectionOf({}), null);
  assert.equal(logLineIdOf({}), null);
  assert.equal(logTeamOf(null), null);
  assert.equal(logOrgNodeOf(undefined), null);
});

test('logLineIdOf คืนตัวเลขเสมอ — ไลน์ 0 ไม่มีจริง แต่ "0" ที่ตรึงไว้ต้องไม่กลายเป็น null', () => {
  assert.equal(logLineIdOf({ emp_line_id: '7' }), 7);
  assert.equal(logLineIdOf({ employees: { line_id: '2' } }), 2);
});

test('hasUnitStamp / unitStampCoverage — จอต้องบอกได้ว่าอิงทะเบียนวันนี้กี่ %', () => {
  const rows = [
    { emp_section: 'PD3' },                       // ตรึงแล้ว
    { emp_line_id: 7 },                           // ตรึงแล้ว (มีแค่ไลน์)
    { emp_section: null, employees: { section: 'PD1' } },  // ยังไม่ตรึง
    {},                                           // ยังไม่ตรึง
  ];
  assert.equal(hasUnitStamp(rows[0]), true);
  assert.equal(hasUnitStamp(rows[2]), false);
  assert.deepEqual(unitStampCoverage(rows), { stamped: 2, total: 4, pct: 50 });
  assert.deepEqual(unitStampCoverage([]), { stamped: 0, total: 0, pct: null });
});

/* ── ตัวเขียน: แถวที่ส่งลง DB ต้องพกสังกัดไปด้วยทุกครั้ง ───────────────────────────── */
test('checkinLogRow ตรึงสังกัดลงแถวครบ 4 ช่อง (ของกลางทางเขียนมีทางเดียว)', () => {
  for (const col of ['emp_section', 'emp_team', 'emp_line_id', 'emp_org_node_id']) {
    assert.match(CHECKIN_SRC, new RegExp(`${col}:\\s*emp\\.`),
      `\n\n❌ checkinLogRow ไม่ได้ตรึง ${col} ลงแถว ⇒ สรุปย้อนหลังรายหน่วยจะไหลตามคนที่ย้าย\n`);
  }
  /* ห้ามเดาค่าแทนคน — ต้องเป็น `?? null` ไม่ใช่ fallback เป็นค่าอื่น */
  assert.match(CHECKIN_SRC, /emp_section:\s*emp\.section \?\? null/,
    '\n\n❌ ไม่มีช่องสังกัด ต้องเขียน null (= ยังไม่ตรึง ถอยไปทะเบียนสด) ห้ามเดา\n');
});

test('ทางเขียน daily_production_logs มีทางเดียว — ห้ามประกอบแถวเองที่อื่น', () => {
  /* upsert/insert ตรงๆ ที่ไม่ได้มาจาก checkinLogRow = แถวนั้นจะไม่มีสังกัดตรึงไว้เงียบๆ */
  const checkin = readFileSync(join(ROOT, 'src/pages/Checkin.jsx'), 'utf8');
  assert.match(checkin, /ckLogRow\s*=\s*\(emp, rec, userId\)\s*=>\s*checkinLogRow\(/,
    '\n\n❌ /checkin ไม่ได้ประกอบแถวผ่าน checkinLogRow แล้ว\n');
});

test('ชื่อคอลัมน์ตรงกับ migration 20261202', () => {
  assert.equal(CHECKIN_UNIT_COLS, 'emp_section, emp_team, emp_line_id, emp_org_node_id');
});
