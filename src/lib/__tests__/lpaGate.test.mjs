/* ── LPA ย้อนวันตามชั้น (2026-12-02 · user เคาะ "Leader ห้ามย้อน · SV/M ย้อนได้ในรอบ") ──────────
   ตรรกะต้องตรงกับ trigger trg_lpa_audits_period (20261202_lpa_audit_period_main.sql) · เวลาเข้าเป็นพารามิเตอร์ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lpaAuditGate, lpaIsBackdated } from '../lpaGate.js';

const at = (s) => new Date(s);   // เวลาเครื่อง

test('Leader = กะปัจจุบันเท่านั้น', () => {
  const now = at('2026-12-10T10:00:00');
  assert.equal(lpaAuditGate({ layer: 'leader', date: '2026-12-10', shift: 'day', now }).ok, true);
  assert.equal(lpaAuditGate({ layer: 'leader', date: '2026-12-09', shift: 'day', now }).code, 'past_period');
  assert.equal(lpaAuditGate({ layer: 'leader', date: '2026-12-10', shift: 'night', now }).code, 'other_shift');
  assert.equal(lpaAuditGate({ layer: 'leader', date: '2026-12-11', shift: 'day', now }).code, 'future');
});

test('Leader กะดึกข้ามเที่ยงคืน — 02:00 วันที่ 11 = กะดึกของวันที่ 10', () => {
  assert.equal(lpaAuditGate({ layer: 'leader', date: '2026-12-10', shift: 'night', now: at('2026-12-11T02:00:00') }).ok, true);
});

test('Supervisor = ย้อนได้ในบล็อกสัปดาห์เดียวกัน (8-14) · ข้ามบล็อก/ล่วงหน้าไม่ได้ · กะไหนก็ได้', () => {
  const now = at('2026-12-10T10:00:00');
  const g = (date, shift = 'day') => lpaAuditGate({ layer: 'supervisor', date, shift, now });
  assert.equal(g('2026-12-08').ok, true);
  assert.equal(g('2026-12-08').backdated, true);
  assert.equal(g('2026-12-09', 'night').ok, true);
  assert.equal(g('2026-12-10').backdated, false);
  assert.equal(g('2026-12-07').code, 'past_period');
  assert.equal(g('2026-12-11').code, 'future');
  assert.equal(g('2026-12-10').minDate, '2026-12-08');
});

test('Supervisor บล็อกสุดท้าย 22-สิ้นเดือน', () => {
  const now = at('2026-12-31T10:00:00');
  assert.equal(lpaAuditGate({ layer: 'supervisor', date: '2026-12-22', shift: 'day', now }).ok, true);
  assert.equal(lpaAuditGate({ layer: 'supervisor', date: '2026-12-21', shift: 'day', now }).ok, false);
});

test('Manager = ทั้งเดือน · GM = ทั้งไตรมาส', () => {
  const now = at('2026-12-10T10:00:00');
  assert.equal(lpaAuditGate({ layer: 'manager', date: '2026-12-01', shift: 'day', now }).ok, true);
  assert.equal(lpaAuditGate({ layer: 'manager', date: '2026-11-30', shift: 'day', now }).ok, false);
  assert.equal(lpaAuditGate({ layer: 'gm', date: '2026-10-01', shift: 'night', now }).ok, true);
  assert.equal(lpaAuditGate({ layer: 'gm', date: '2026-09-30', shift: 'day', now }).ok, false);
});

test('ชั้นแปลก = ไม่ผ่าน (ห้ามเดา)', () => {
  assert.equal(lpaAuditGate({ layer: 'xx', date: '2026-12-10', shift: 'day', now: at('2026-12-10T10:00:00') }).ok, false);
});

test('lpaIsBackdated — บันทึกครั้งแรกหลังวันตรวจ', () => {
  assert.equal(lpaIsBackdated({ audit_date: '2026-12-08', created_at: at('2026-12-10T10:00:00').toISOString() }), true);
  assert.equal(lpaIsBackdated({ audit_date: '2026-12-10', created_at: at('2026-12-11T02:00:00').toISOString() }), false);
  assert.equal(lpaIsBackdated({ audit_date: '2026-12-10' }), false);
});
