// ✍️ ตรวจค่าในช่องกรอก (UI §6.63) — ว่าง = ผ่าน · required · ตัวเลข/จำนวนเต็ม/ช่วง · กฎข้ามช่อง
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkValue, checkForm, blockingFields, isBlank } from '../fieldCheck.js';

test('ว่าง = ผ่าน ถ้าไม่ required (ว่าง = "ยังไม่รู้" ห้ามบังคับเลข)', () => {
  assert.equal(checkValue('', { int: true, min: 1 }), null);
  assert.equal(checkValue(null, { min: 0 }), null);
  assert.equal(checkValue('   ', {}), null);
});

test('required: ว่าง/ช่องว่างล้วน = error', () => {
  assert.equal(checkValue('', { required: true }).level, 'error');
  assert.equal(checkValue('  ', { required: true }).level, 'error');
  assert.equal(checkValue('A', { required: true }), null);
  assert.ok(isBlank(undefined) && isBlank(' ') && !isBlank(0));
});

test('ตัวเลข: แปลงไม่ได้ / ไม่ใช่จำนวนเต็ม / ต่ำกว่า min / เกิน max', () => {
  assert.equal(checkValue('abc', { min: 0 }).level, 'error');
  assert.equal(checkValue('1.5', { int: true }).level, 'error');
  assert.equal(checkValue('0', { int: true, min: 1 }).level, 'error');     // ชิ้น/shot = 0 เคยบันทึกเงียบ
  assert.equal(checkValue('-2', { min: 0 }).level, 'error');
  assert.equal(checkValue('11', { max: 10 }).level, 'error');
  assert.equal(checkValue('2', { int: true, min: 1 }), null);
  assert.equal(checkValue('1,200', { min: 0 }), null);                     // คั่นหลักพันได้
  assert.equal(checkValue(0, { min: 0 }), null);
});

test('ข้อความ min 0 = "ห้ามติดลบ" (บอกเหตุแบบคนอ่านเข้าใจ)', () => {
  assert.match(checkValue('-1', { min: 0 }).msg, /ติดลบ/);
  assert.match(checkValue('0', { min: 1 }).msg, /1/);
});

test('ช่องข้อความล้วน (ไม่มี int/min/max) ไม่ถูกตรวจเป็นตัวเลข', () => {
  assert.equal(checkValue('abc', { required: true }), null);
});

test('checkForm: เฉพาะช่องที่มีปัญหา · กฎข้ามช่องไม่ทับผลของกฎช่องเอง', () => {
  const rules = { a: { required: true }, b: { int: true, min: 0 }, c: { min: 0 } };
  const cross = (v) => ({ b: { level: 'warn', msg: 'x' }, c: { level: 'warn', msg: 'y' } });
  const r = checkForm({ a: '', b: '-1', c: '5' }, rules, cross);
  assert.deepEqual(Object.keys(r).sort(), ['a', 'b', 'c']);
  assert.equal(r.b.level, 'error');           // ผลของกฎช่องเองชนะ
  assert.equal(r.c.level, 'warn');
  assert.deepEqual(blockingFields(r).sort(), ['a', 'b']);   // warn ไม่บล็อก
});

test('checkForm: ฟอร์มปิด (null) = ไม่มีผล', () => {
  assert.deepEqual(checkForm(null, { a: { required: true } }), {});
});

test('num/msg/step — ทศนิยมผ่าน · ข้อความเฉพาะช่อง · step ยังรายงานผล (ตัว hook เป็นคนเลือกว่าเช็คตอนไหน)', () => {
  assert.equal(checkValue('0.25', { num: true }), null);
  assert.equal(checkValue('abc', { num: true }).level, 'error');
  assert.equal(checkValue('', { num: true }), null);
  assert.equal(checkValue('', { required: true, msg: 'เลือก disposition ก่อน' }).msg, 'เลือก disposition ก่อน');
  assert.deepEqual(blockingFields(checkForm({ a: '' }, { a: { required: true, step: true } })), ['a']);
});
