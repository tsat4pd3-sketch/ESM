/* 🏭 11/12 (คำสั่ง user) — ธง "ประเภทนี้เป็นเครื่องจักรจริงไหม" (`machine_types.counts_as_machine`)
   เดิมแยกได้แค่รายเครื่อง (`machines.equipment_kind`) ⇒ ตั้งผิดทีเดียว อุปกรณ์ทั่วไปหลุดเข้าสูตร
   MTTR/MTBF/MTTA/TPM breakdown ทันที โดยทะเบียนประเภทไม่ได้ทัดทานอะไรเลย
   ด่านนี้กันพฤติกรรม 4 ข้อที่ห้ามหาย — โดยเฉพาะ "ไม่รู้ = ไม่ตัด" (fail-open) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitMachineAssets, machineAssetsOnly, typeAllowsMachineKind } from '../machineAssets.js';

const TYPES = [{ id: 'ok', counts_as_machine: true }, { id: 'no', counts_as_machine: false }];
const ROWS = [
  { id: 1, equipment_kind: 'machine', machine_type_id: 'ok' },
  { id: 2, equipment_kind: 'machine', machine_type_id: 'no' },   // อุปกรณ์ทั่วไปที่ตั้งชนิดผิด
  { id: 3, equipment_kind: 'die', machine_type_id: 'ok' },
  { id: 4, equipment_kind: 'machine', machine_type_id: null },   // ยังไม่ผูกประเภท
  { id: 5, equipment_kind: 'machine', machine_type_id: 'ghost' },// ประเภทที่ไม่อยู่ในทะเบียนแล้ว
];

test('🔴 ประเภทที่ติดธง "ไม่ใช่เครื่องจักร" ต้องถูกตัดออกจากสูตร และนับได้ว่าตัดกี่ตัว', () => {
  const r = splitMachineAssets(ROWS, TYPES);
  assert.deepEqual(r.machines.map(m => m.id), [1, 4, 5]);
  assert.deepEqual(r.excluded.map(m => m.id), [2], 'ตัวที่ติดธงต้องอยู่ใน excluded ให้จอเขียนบนจอได้');
  assert.equal(r.typeFlagKnown, true);
});

test('🔴 ไม่ส่งทะเบียนประเภทมา = พฤติกรรมเดิมเป๊ะ (ผู้เรียกเดิมห้ามเปลี่ยนเงียบ)', () => {
  assert.deepEqual(machineAssetsOnly(ROWS).map(m => m.id), [1, 2, 4, 5]);
  const r = splitMachineAssets(ROWS);
  assert.equal(r.typeFlagKnown, false);
  assert.deepEqual(r.excluded, []);
});

test('🔴 ทะเบียนยังไม่มีคอลัมน์ (ยังไม่ apply migration) = ไม่กรองด้วยธง', () => {
  const old = [{ id: 'ok' }, { id: 'no' }];
  const r = splitMachineAssets(ROWS, old);
  assert.equal(r.typeFlagKnown, false);
  assert.deepEqual(r.machines.map(m => m.id), [1, 2, 4, 5]);
});

test('🔴 ไม่รู้จักประเภท / ยังไม่ผูกประเภท = ยังนับ (ห้าม fail-closed จนเครื่องหายทั้งก้อน)', () => {
  const r = splitMachineAssets(ROWS, TYPES);
  assert.ok(r.machines.some(m => m.id === 4), 'ยังไม่ผูกประเภทต้องยังนับ');
  assert.ok(r.machines.some(m => m.id === 5), 'ประเภทที่หายจากทะเบียนต้องยังนับ');
});

test('ด่านตอนตั้งชนิดเป็น "เครื่องจักร" — บล็อกเฉพาะประเภทที่ติดธงจริง', () => {
  assert.equal(typeAllowsMachineKind('no', TYPES), false);
  assert.equal(typeAllowsMachineKind('ok', TYPES), true);
  assert.equal(typeAllowsMachineKind('ghost', TYPES), true, 'ไม่รู้จัก = ปล่อยผ่าน');
  assert.equal(typeAllowsMachineKind(null, TYPES), true, 'ยังไม่เลือกประเภท = ปล่อยผ่าน');
  assert.equal(typeAllowsMachineKind('no', []), true, 'ทะเบียนว่าง = ปล่อยผ่าน');
});

test('จอทะเบียนเครื่องต้องมีด่านชั้น 2 ตอนบันทึกจริง (ซ่อนช่องไม่ใช่ด่าน)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../pages/MachineDatabase.jsx', import.meta.url), 'utf8');
  assert.match(src, /typeAllowsMachineKind\(/, 'handleSave ต้องเรียกด่านก่อนเขียน DB');
  assert.match(src, /hasCountsCol/, 'ฟอร์มประเภทต้องอ่านคอลัมน์แบบ tolerant');
});
