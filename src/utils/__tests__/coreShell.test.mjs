import test from 'node:test';
import assert from 'node:assert/strict';
import { readCoreShell, fillCoreTools, CORE_TOOL_KEYS, bangkokParts } from '../coreShell.js';

const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

test('สวิตช์: ค่าตั้งต้น = โครง Core · ?shell=off ถอยเฉพาะเครื่อง (จำไว้) · ?shell=core กลับ', () => {
  const st = mem();
  assert.equal(readCoreShell('', st), true);
  assert.equal(readCoreShell('?shell=off', st), false);
  assert.equal(readCoreShell('', st), false);         // จำไว้ในเครื่อง
  assert.equal(readCoreShell('?shell=core', st), true);
  assert.equal(readCoreShell('', st), true);
});

test('สวิตช์ต้นแบบ: อ่าน storage ไม่ได้ = โครงเดิม (ห้ามพังทั้งแอป)', () => {
  const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
  assert.equal(readCoreShell('?shell=core', bad), false);
});

test('Tool Bar 7 ปุ่มคงที่ เรียงตายตัว · ที่หน้าไม่ส่ง = หรี่ ไม่ซ่อน · ปุ่มเกินต่อท้าย · ค้นหาย้ายไปแถบบน', () => {
  const add = { key: 'add', onClick() {} };
  const out = fillCoreTools([{ key: 'print', label: 'พิมพ์' }, add, { key: 'search' }, { key: 'refresh' }]);
  assert.deepEqual(out.map(t => t.key), [...CORE_TOOL_KEYS, 'print']);
  assert.equal(out[4], add);
  assert.equal(out.find(t => t.key === 'delete').disabled, true);
  assert.equal(out.find(t => t.key === 'refresh').disabled, undefined);
  assert.equal(fillCoreTools([]).length, 7);
});

test('นาฬิกาใช้เวลาไทยไม่ขึ้นกับเครื่อง', () => {
  const p = bangkokParts(new Date('2026-12-20T17:05:09Z'));   // 00:05:09 ของ 21 ธ.ค. เวลาไทย
  assert.deepEqual([p.y, p.m, p.d, p.time], [2026, 11, 21, '00:05:09']);
  assert.equal(p.wd, 1);
});
