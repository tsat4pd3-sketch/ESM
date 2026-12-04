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
