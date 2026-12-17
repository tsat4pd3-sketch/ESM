import test from 'node:test';
import assert from 'node:assert/strict';
import { amFailLineState } from '../amFailLine.js';

const ng = (id, state) => ({ inspection_id: id, jig_id: `j${id}`, name: `M${id}`, follow: { state } });
const row = (o) => ({ total: 4, checked: 2, registeredN: 4, hasSession: true, ng: [], ...o });

test('ยังไม่โหลด = null (เทา ห้ามเขียว)', () => {
  assert.equal(amFailLineState(null), null);
});

test('แดง = มี NG ที่ยังไม่เปิด MO · MO ถูกยกเลิก = เท่ากับไม่มี MO', () => {
  const s = amFailLineState([row({ ng: [ng(1, 'no_mo'), ng(2, 'mo_open')] })]);
  assert.equal(s.cat, 'bad'); assert.equal(s.ng, 2); assert.equal(s.noMo, 1); assert.equal(s.moOpen, 1);
  assert.equal(amFailLineState([row({ ng: [ng(3, 'mo_void')] })]).cat, 'bad');
});

test('เหลือง = NG เปิด MO แล้วทุกจุด แต่ยังค้าง · อ่านใบซ่อมไม่ได้ = เหลือง (ห้ามเดาว่าไม่มี MO)', () => {
  assert.equal(amFailLineState([row({ ng: [ng(1, 'mo_open'), ng(2, 'mo_closed')] })]).cat, 'ok');
  const u = amFailLineState([row({ ng: [ng(1, 'unknown')] })]);
  assert.equal(u.cat, 'ok'); assert.equal(u.unknown, 1);
});

test('เขียว = ไม่มี NG กะนี้ / NG ปิด MO แล้วหรือยกเว้น', () => {
  assert.equal(amFailLineState([row({})]).cat, 'good');
  const d = amFailLineState([row({ ng: [ng(1, 'mo_closed'), ng(2, 'waived')] })]);
  assert.equal(d.cat, 'good'); assert.equal(d.done, 2);
});

test('เทา = ไลน์ไม่เดินกะนี้ · ไม่มีจุดตรวจ AM = noam', () => {
  assert.equal(amFailLineState([row({ hasSession: false, checked: 0 })]).cat, 'idle');
  assert.equal(amFailLineState([]).cat, 'noam');
  assert.equal(amFailLineState([row({ total: 0, registeredN: 0, hasSession: true, checked: 0 })]).cat, 'noam');
});

test('รวมแม่-ลูก: ใบตรวจเดียวกันไม่นับซ้ำ · ผลรวมจุดตรวจ', () => {
  const s = amFailLineState([row({ ng: [ng(1, 'no_mo')] }), row({ ng: [ng(1, 'no_mo')], hasSession: false })]);
  assert.equal(s.ng, 1); assert.equal(s.total, 8); assert.equal(s.checked, 4);
});

test('ลงทะเบียนจุดตรวจแต่ไม่มีเครื่องเดินกะนี้ = เทา (ไม่ใช่เขียว)', () => {
  assert.equal(amFailLineState([row({ total: 0, checked: 0, registeredN: 3, hasSession: true })]).cat, 'idle');
});
