/* 🔔 นโยบาย QA ของประเภท downtime (04/12 · คำสั่ง user)
 * 🔴 4 สถานะห้ามยุบ — `unset` (ยังไม่มีใครตั้ง) ≠ `none` (ตั้งแล้วว่าไม่เกี่ยว QA) */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QA_POLICIES, QA_POLICY_DB_VALUES, qaPolicyOf, qaPolicyValueForDb, qaPolicyMeta,
  notifiesQa, requiresQaRelease, countQaPolicyUnset,
} from '../dtQaPolicy.js';

test('อ่านนโยบายจากแถวทะเบียน — 3 ค่าในฐาน + null', () => {
  assert.equal(qaPolicyOf({ qa_policy: 'none' }), 'none');
  assert.equal(qaPolicyOf({ qa_policy: 'notify' }), 'notify');
  assert.equal(qaPolicyOf({ qa_policy: 'hold' }), 'hold');
  assert.equal(qaPolicyOf({ qa_policy: null }), 'unset');
});

test('🔴 คิวรีไม่ได้ select คอลัมน์มา / ค่าแปลก = unset ห้ามเดา', () => {
  for (const row of [{}, null, undefined, { qa_policy: '' }, { qa_policy: 'HOLD' }, { qa_policy: true }, { qa_policy: 1 }]) {
    assert.equal(qaPolicyOf(row), 'unset', `ค่า ${JSON.stringify(row)} ต้องเป็น unset`);
  }
});

test('🔴 เก็บลงฐาน: ยังไม่ระบุ = null ห้ามเก็บ none แทน', () => {
  assert.equal(qaPolicyValueForDb('none'), 'none');
  assert.equal(qaPolicyValueForDb('notify'), 'notify');
  assert.equal(qaPolicyValueForDb('hold'), 'hold');
  assert.equal(qaPolicyValueForDb('unset'), null);
  assert.equal(qaPolicyValueForDb('ไม่มีคีย์นี้'), null);
  assert.equal(qaPolicyValueForDb(undefined), null);
});

test('แจ้ง QA = notify + hold · รอปล่อย = hold เท่านั้น · unset ทำเหมือนเดิม', () => {
  const cases = { none: [false, false], notify: [true, false], hold: [true, true], unset: [false, false] };
  for (const [k, [n, r]] of Object.entries(cases)) {
    const row = { qa_policy: k === 'unset' ? null : k };
    assert.equal(notifiesQa(row), n, `${k}: แจ้ง QA`);
    assert.equal(requiresQaRelease(row), r, `${k}: รอปล่อย`);
  }
});

test('ไป-กลับ จอ ↔ ฐาน ไม่เพี้ยน ทุกสถานะ', () => {
  for (const p of QA_POLICIES) {
    assert.equal(qaPolicyOf({ qa_policy: qaPolicyValueForDb(p.key) }), p.key);
  }
  assert.deepEqual([...QA_POLICY_DB_VALUES].sort(), ['hold', 'none', 'notify']);
  assert.equal(QA_POLICIES.length, 4, '4 สถานะห้ามยุบ');
  assert.equal(qaPolicyMeta('xx').key, 'unset');
});

test('นับประเภทที่ยังไม่ตั้ง — ข้ามประเภทที่ปิดใช้', () => {
  const rows = [
    { qa_policy: null, is_active: true },
    { is_active: true },
    { qa_policy: 'none', is_active: true },
    { qa_policy: null, is_active: false },
  ];
  assert.equal(countQaPolicyUnset(rows), 2);
  assert.equal(countQaPolicyUnset(null), 0);
});

import { qaNotifyEventOf, qaNotifyOnSave, QA_NOTIFY_EVENTS } from '../dtQaPolicy.js';

test('เฟส 2 — คีย์เรื่องแจ้งเตือนตามนโยบาย', () => {
  assert.equal(qaNotifyEventOf({ qa_policy: 'notify' }), 'downtime_qa_notify');
  assert.equal(qaNotifyEventOf({ qa_policy: 'hold' }), 'downtime_qa_hold');
  assert.equal(qaNotifyEventOf({ qa_policy: 'none' }), null);
  assert.equal(qaNotifyEventOf({ qa_policy: null }), null, 'ยังไม่ระบุ = ไม่แจ้ง (พฤติกรรมเดิม)');
  assert.equal(qaNotifyEventOf(undefined), null);
  assert.deepEqual(Object.values(QA_NOTIFY_EVENTS).sort(), ['downtime_qa_hold', 'downtime_qa_notify']);
});

test('เฟส 2 — รายการใหม่แจ้ง · แก้เฉยๆ ไม่แจ้งซ้ำ · เปลี่ยนประเภทให้หนักขึ้นค่อยแจ้ง', () => {
  const A = { id: 'a', qa_policy: null }, N = { id: 'n', qa_policy: 'notify' }, H = { id: 'h', qa_policy: 'hold' }, X = { id: 'x', qa_policy: 'none' };
  assert.equal(qaNotifyOnSave({ isNew: true, newType: N }), 'downtime_qa_notify');
  assert.equal(qaNotifyOnSave({ isNew: true, newType: H }), 'downtime_qa_hold');
  assert.equal(qaNotifyOnSave({ isNew: true, newType: A }), null);
  assert.equal(qaNotifyOnSave({ isNew: false, oldType: N, newType: N }), null, 'ประเภทเดิม = แก้เวลา/รายละเอียด ไม่แจ้งซ้ำ');
  assert.equal(qaNotifyOnSave({ isNew: false, oldType: H, newType: H }), null);
  assert.equal(qaNotifyOnSave({ isNew: false, oldType: A, newType: N }), 'downtime_qa_notify');
  assert.equal(qaNotifyOnSave({ isNew: false, oldType: X, newType: H }), 'downtime_qa_hold');
  assert.equal(qaNotifyOnSave({ isNew: false, oldType: N, newType: H }), 'downtime_qa_hold', 'แจ้ง → รอปล่อย = หนักขึ้น');
  assert.equal(qaNotifyOnSave({ isNew: false, oldType: H, newType: { id: 'n2', qa_policy: 'notify' } }), null, 'เบาลงไม่แจ้ง');
  assert.equal(qaNotifyOnSave({ isNew: false, oldType: null, newType: N }), null, 'ไม่รู้ประเภทเดิม = ไม่แจ้ง (กันยิงซ้ำ)');
  assert.equal(qaNotifyOnSave(), null);
});

import { qaHoldState, inQaQueue, qaCloseBlocked, qaRetroOnInsert } from '../dtQaPolicy.js';

test('เฟส 3 — สถานะรายแถวอ่านจาก snapshot ของแถว', () => {
  const H = { qa_policy_snap: 'hold' };
  assert.equal(qaHoldState({ qa_policy_snap: null }), 'none', 'แถวก่อน 07/12 = ไม่ล็อก');
  assert.equal(qaHoldState({ qa_policy_snap: 'notify' }), 'none');
  assert.equal(qaHoldState({ ...H }), 'waiting');
  assert.equal(qaHoldState({ ...H, qa_release_at: 't', qa_release_kind: 'release' }), 'released');
  assert.equal(qaHoldState({ ...H, duration_min: 5, ended_at: 't', carry_over: true }), 'carried');
  assert.equal(qaHoldState({ ...H, duration_min: 5, ended_at: 't' }), 'retro');
  assert.equal(qaHoldState({ ...H, duration_min: 5, qa_release_at: 't', qa_release_kind: 'retro' }), 'retro_ack');
  assert.equal(inQaQueue({ ...H }), true);
  assert.equal(inQaQueue({ ...H, duration_min: 5 }), true);
  assert.equal(inQaQueue({ ...H, duration_min: 5, carry_over: true }), false, 'ส่งต่อ = แถวกะใหม่รอแทน');
});

test('เฟส 3 — ด่านปิดแถว ตรงกับ trigger trg_dt_qa_hold', () => {
  const orig = { id: 1, downtime_type_id: 'h', qa_policy_snap: 'hold' };
  assert.equal(qaCloseBlocked({ orig, closing: true }), true);
  assert.equal(qaCloseBlocked({ orig, closing: false }), false, 'แก้รายละเอียดเฉยๆ ได้');
  assert.equal(qaCloseBlocked({ orig, closing: true, carry: true }), false, 'ส่งต่อกะได้');
  assert.equal(qaCloseBlocked({ orig: { ...orig, qa_release_at: 't' }, closing: true }), false);
  assert.equal(qaCloseBlocked({ orig: { ...orig, duration_min: 3 }, closing: true }), false, 'ปิดไปแล้ว = ไม่ใช่การปิด');
  assert.equal(qaCloseBlocked({ orig, newType: { id: 'n', qa_policy: 'none' }, closing: true }), false, 'เปลี่ยนเป็นประเภทไม่เกี่ยว');
  const none = { id: 2, downtime_type_id: 'n', qa_policy_snap: 'none' };
  assert.equal(qaCloseBlocked({ orig: none, newType: { id: 'h', qa_policy: 'hold' }, closing: true }), true, 'เปลี่ยนเป็น hold แล้วปิดในครั้งเดียว');
  assert.equal(qaCloseBlocked({ orig: none, newType: { id: 'n', qa_policy: 'hold' }, closing: true }), false, 'ประเภทเดิม = ใช้ snapshot ไม่ใช่ทะเบียนวันนี้');
  assert.equal(qaCloseBlocked({ orig: null, closing: true }), false);
  assert.equal(qaRetroOnInsert({ newType: { qa_policy: 'hold' }, closed: true }), true);
  assert.equal(qaRetroOnInsert({ newType: { qa_policy: 'hold' }, closed: false }), false);
});
