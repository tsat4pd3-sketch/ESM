/* 🧭 ตาราง Step ของ MO (29/12) — ใบอยู่คอลัมน์ไหน · เลขบนหัว = จำนวนแถวที่กดแล้วเห็น */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MO_STEPS, MO_STEP_KEYS, moStepKeyOf, moStepRow, sortByStep, countSteps, orderSection } from '../moStepTable.js';
import { MO_STATUS_META, MO_DONE_STATUSES } from '../mtnStepPerm.js';

const NOW = Date.UTC(2026, 11, 29, 3);
const ago = (d) => new Date(NOW - d * 86400000).toISOString();
const mo = (o = {}) => ({ id: Math.random(), mtn_dept: 'production', item_type: 'machine', status: 'pending', report_at: ago(40), ...o });

test('ทุกสถานะที่ยังไม่ปิดต้องมีคอลัมน์ · ที่จบแล้วต้องไม่มี — สถานะใหม่ที่ลืมใส่ = เทสแดง', () => {
  for (const status of Object.keys(MO_STATUS_META)) for (const mtn_dept of ['production', 'jig_maintenance', 'die_maintenance', 'maintenance']) {
    if (mtn_dept === 'maintenance' && status === 'qa') continue;   // ฟอร์ม MTN ไม่มีขั้น QA
    const k = moStepKeyOf(mo({ status, mtn_dept }));
    if (MO_DONE_STATUSES.includes(status)) assert.equal(k, null, status);
    else assert.ok(MO_STEP_KEYS.includes(k), `${mtn_dept}/${status} → ${k}`);
  }
});

test('ใบทีม MTN ไม่มีขั้น QA และลายเซ็นท้ายรวมอยู่ "ปิดใบ"', () => {
  const r = moStepRow(mo({ mtn_dept: 'maintenance', status: 'handover' }), { now: NOW });
  assert.deepEqual(r.skip, [MO_STEP_KEYS.indexOf('qa')]);
  assert.equal(MO_STEP_KEYS[r.at], 'close');
  assert.deepEqual(moStepRow(mo({ status: 'pending' }), { now: NOW }).skip, []);
});

test('วันค้าง · เกิน 30 วัน = แดง · รอ PR/ตีกลับแยกชนิด', () => {
  const old = moStepRow(mo(), { now: NOW });
  assert.equal(old.days, 40); assert.equal(old.bad, true);
  assert.equal(moStepRow(mo({ report_at: ago(3) }), { now: NOW }).bad, false);
  assert.equal(moStepRow(mo(), { now: NOW, pr: true }).kind, 'pr');
  assert.equal(moStepRow(mo({ status: 'returned', returned_at: ago(2) }), { now: NOW }).kind, 'back');
});

test('ใบจบ: ปิดแล้ว = ครบทุกขั้น · ยกเลิก = หยุดกลางทาง ไม่วาดว่าครบ', () => {
  assert.equal(moStepRow(mo({ status: 'closed' })).at, MO_STEPS.length);
  assert.ok(moStepRow(mo({ status: 'cancelled' })).at < MO_STEPS.length);
});

test('เรียง: ขั้นต้นก่อน · ค้างนานก่อน · ใบจบท้ายสุด · และนับต่อขั้นรวมเท่าใบที่เปิด', () => {
  const rows = [mo({ id: 'c', status: 'closed' }), mo({ id: 'a3', report_at: ago(3) }), mo({ id: 'r', status: 'assigned', accept_at: ago(9) }), mo({ id: 'a9', report_at: ago(9) })];
  assert.deepEqual(sortByStep(rows, o => moStepRow(o, { now: NOW })).map(o => o.id), ['a9', 'a3', 'r', 'c']);
  const n = countSteps(rows);
  assert.equal(Object.values(n).reduce((a, b) => a + b, 0), 3); assert.equal(n.assign, 2);
});

test('ฝ่าย: ในใบก่อน → ทะเบียนไลน์ → ว่าง (ห้ามเดา)', () => {
  assert.equal(orderSection({ dept_section: 'PD4', line_name: 'HDF1' }, { HDF1: 'PD3' }), 'PD4');
  assert.equal(orderSection({ line_name: 'HDF1' }, { HDF1: 'PD3' }), 'PD3');
  assert.equal(orderSection({ line_name: 'x' }, {}), '');
});
