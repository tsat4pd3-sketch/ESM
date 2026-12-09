/* 🏛️ TPM 8 เสาหลัก — ทะเบียนขั้น · สถานะความพร้อม · ขั้น AM รายเครื่อง (src/utils/tpmPillars.js) · 2026-12-09 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PILLARS, SIGNALS, stepState, pillarSummary, pillarHead, amStepOf, amStepGate, amStepDistribution, AM_STEP_MAX } from '../tpmPillars.js';

test('ทะเบียน — 8 เสา · คีย์ไม่ซ้ำ · ทุกขั้นชี้ signal ที่มีจริง หรือบอกว่าขาดอะไร', () => {
  assert.equal(PILLARS.length, 8);
  assert.equal(new Set(PILLARS.map(p => p.key)).size, 8);
  for (const p of PILLARS) {
    assert.ok(p.go?.to?.startsWith('/'), `${p.key} ต้องมีหน้าปลายทาง`);
    p.steps.forEach((s, i) => {
      assert.equal(s.n, i + 1, `${p.key} ขั้นต้องเรียง 1..n`);
      if (s.signal) assert.ok(SIGNALS[s.signal], `${p.key} ขั้น ${s.n} อ้าง signal ${s.signal} ที่ไม่มีในทะเบียน`);
      else assert.ok(String(s.missing || '').length > 10, `${p.key} ขั้น ${s.n} ไม่มี signal ต้องบอกว่าขาดอะไร`);
    });
  }
});

test('stepState — ไม่มีที่เก็บ / อ่านไม่ได้ / ว่าง / น้อย / พร้อม', () => {
  const st = { n: 1, signal: 'ftag_90d' };   // min 10
  assert.equal(stepState({ n: 1, signal: null, missing: 'x' }, {}).state, 'missing');
  assert.equal(stepState(st, undefined).state, 'unknown');
  assert.equal(stepState(st, { ftag_90d: { n: null, error: 'boom' } }).state, 'unknown');   // อ่านไม่ได้ ≠ 0
  assert.equal(stepState(st, { ftag_90d: { n: 0 } }).state, 'empty');
  assert.equal(stepState(st, { ftag_90d: { n: 3 } }).state, 'thin');
  assert.equal(stepState(st, { ftag_90d: { n: 10 } }).state, 'ok');
});

test('pillarSummary — โทนรวม: อ่านไม่ได้ = เทา · มีขั้นที่ไม่มีที่เก็บ = แดง · ครบ = เขียว', () => {
  const all = Object.fromEntries(Object.keys(SIGNALS).map(k => [k, { n: 1e6 }]));
  const fi = PILLARS.find(p => p.key === 'fi');   // มีขั้น yokoten ที่ไม่มีที่เก็บ
  assert.equal(pillarSummary(fi, all).tone, 'bad');
  const pm = PILLARS.find(p => p.key === 'pm');   // ทุกขั้นมี signal
  assert.equal(pillarSummary(pm, all).tone, 'good');
  assert.equal(pillarSummary(pm, all).ready, pm.steps.length);
  assert.equal(pillarSummary(pm, { ...all, mo_90d: { n: null, error: 'x' } }).tone, 'none');
  assert.equal(pillarSummary(pm, { ...all, mo_90d: { n: 0 } }).tone, 'warn');
});

test('pillarHead — ไม่รู้ = null (ห้าม 0) · วันปลอดอุบัติเหตุไม่มีบันทึก = null', () => {
  assert.equal(pillarHead('am', {}).value, null);
  assert.equal(pillarHead('she', { head: { lti: { unknown: true, days: null } }, signals: { safety_events: { n: 0 } } }).value, null);
  assert.equal(pillarHead('she', { head: { lti: { unknown: false, days: 12, since: '2026-11-27' } } }).value, 12);
  assert.equal(pillarHead('pm', { head: { pm: { total: 10, overdue: 2, never: 1, no_cycle: 0 } } }).value, 2);
});

const row = (step, result = 'pass', extra = {}) => ({ id: `${step}${result}${extra.cancelled_at ? 'x' : ''}`, step, result, audited_on: '2026-12-01', ...extra });

test('amStepOf — ผ่านต่อเนื่องจากขั้น 1 · ข้ามขั้นไม่นับ · ยกเลิกไม่นับ · ไม่ผ่านไม่ลดขั้น', () => {
  assert.equal(amStepOf([]).step, 0);
  assert.equal(amStepOf([row(1), row(2)]).step, 2);
  const gap = amStepOf([row(1), row(3)]);
  assert.equal(gap.step, 1);
  assert.equal(gap.gap, 3);
  assert.equal(amStepOf([row(1), row(2, 'pass', { cancelled_at: '2026-12-02' })]).step, 1);
  assert.equal(amStepOf([row(1), row(2), row(3, 'fail')]).step, 2);
  assert.equal(amStepOf([row(1), row(2), row(2, 'fail')]).step, 2);
});

test('amStepGate — ผ่านขั้น N ต้องผ่าน N-1 ก่อน · ไม่ผ่านบันทึกได้ทุกขั้น', () => {
  assert.equal(amStepGate([], 1, 'pass').ok, true);
  assert.equal(amStepGate([], 2, 'pass').ok, false);
  assert.equal(amStepGate([], 5, 'fail').ok, true);
  assert.equal(amStepGate([row(1)], 2, 'pass').ok, true);
  assert.equal(amStepGate([row(1)], 0, 'pass').ok, false);
  assert.equal(amStepGate([row(1)], AM_STEP_MAX + 1, 'pass').ok, false);
});

test('amStepDistribution — นับเครื่องต่อขั้น + ค่าเฉลี่ย · ไม่มีเครื่อง = null', () => {
  assert.equal(amStepDistribution({}).avg, null);
  const r = amStepDistribution({ a: [row(1), row(2)], b: [row(1, 'fail')] });
  assert.equal(r.machines, 2);
  assert.equal(r.dist[2], 1);
  assert.equal(r.dist[0], 1);
  assert.equal(r.avg, 1);
});
