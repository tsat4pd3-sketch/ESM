/* ⏰ e-Workflow SLA (23/12) — สถานะงานจาก due_at/warn_at (กำหนดคิดที่ DB ที่เดียว) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slaState, escalationOf, stepSla } from '../wfSla.js';

const T = (due, warn, extra = {}) => ({ status: 'open', due_at: due, warn_at: warn, ...extra });
const NOW = Date.parse('2026-12-23T07:00:00Z');   // 14:00 ไทย

test('ไม่มี SLA = null (ไม่ใช่ "ทันเวลา")', () => {
  assert.equal(slaState(T(null, null), NOW), null);
  assert.equal(slaState({ status: 'open' }, NOW), null);
  assert.equal(slaState(null, NOW), null);
});

test('ทันเวลา / ใกล้ครบ / เกินกำหนด ตามขอบเวลา', () => {
  const due = '2026-12-23T09:00:00Z'; const warn = '2026-12-23T08:00:00Z';
  assert.equal(slaState(T(due, warn), NOW), 'ok');
  assert.equal(slaState(T(due, warn), Date.parse(warn)), 'warn');           // ถึงจุดเตือนพอดี = เตือน
  assert.equal(slaState(T(due, warn), Date.parse(due)), 'overdue');         // ถึงกำหนดพอดี = เกิน
  assert.equal(slaState(T(due, null), Date.parse('2026-12-23T08:30:00Z')), 'ok');   // ไม่มีจุดเตือน = ไม่เตือน
});

test('งานที่ปิดแล้วไม่ตัดสิน', () => {
  assert.equal(slaState(T('2026-12-01T00:00:00Z', null, { status: 'done' }), NOW), null);
});

test('ค่าเวลาอ่านไม่ออก = null (ห้ามเดา)', () => {
  assert.equal(slaState(T('not-a-date', null), NOW), null);
  assert.equal(slaState(T('2026-12-23T09:00:00Z', null), 'x'), null);
});

test('escalationOf: ไม่พบหัวหน้า = notified 0 (จอต้องเขียนบอก)', () => {
  assert.equal(escalationOf(T(null, null)), null);
  assert.deepEqual(escalationOf(T(null, null, { escalated_at: 'x', escalated_to: [] })), { at: 'x', notified: 0 });
  assert.deepEqual(escalationOf(T(null, null, { escalated_at: 'x', escalated_to: ['a', 'b'] })), { at: 'x', notified: 2 });
});

test('stepSla: หลายคนในขั้นเดียว → สถานะหนักสุด + กำหนดเร็วสุด', () => {
  const r = stepSla([
    T('2026-12-23T09:00:00Z', '2026-12-23T08:00:00Z'),
    T('2026-12-23T06:00:00Z', null, { escalated_at: 'e', escalated_to: ['h'] }),
    T(null, null),
  ], NOW);
  assert.equal(r.state, 'overdue');
  assert.equal(r.due, '2026-12-23T06:00:00.000Z');
  assert.equal(r.escalation.notified, 1);
  assert.equal(stepSla([T(null, null)], NOW), null);
  assert.equal(stepSla([], NOW), null);
});
