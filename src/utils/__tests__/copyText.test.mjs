import test from 'node:test';
import assert from 'node:assert/strict';
import copyText from '../copyText.js';

const fakeDoc = (result) => {
  const log = { added: 0, removed: 0, copied: null };
  const ta = { style: {}, focus() {}, select() {}, setSelectionRange() {}, remove() { log.removed++; } };
  return { log, createElement: () => ta, body: { appendChild: () => { log.added++; } }, activeElement: null,
    execCommand: () => { log.copied = ta.value; if (result instanceof Error) throw result; return result; } };
};

test('มี clipboard API = ใช้ตัวนั้น ไม่แตะวิธีสำรอง', async () => {
  let got; const doc = fakeDoc(true);
  assert.equal(await copyText('abc', { nav: { clipboard: { writeText: async s => { got = s; } } }, doc }), true);
  assert.equal(got, 'abc'); assert.equal(doc.log.added, 0);
});

test('🔴 ไม่มี clipboard API (http:// ในวง LAN · จอ TV) หรือเบราว์เซอร์ปฏิเสธ = ถอยไปวิธีสำรอง แล้วเก็บกล่องทิ้ง', async () => {
  for (const nav of [{}, undefined, { clipboard: { writeText: async () => { throw new Error('denied'); } } }]) {
    const doc = fakeDoc(true);
    assert.equal(await copyText('abc', { nav: nav ?? null, doc }), true);
    assert.equal(doc.log.copied, 'abc'); assert.equal(doc.log.removed, 1);
  }
});

test('🔴 ทำไม่ได้จริง = คืน false ไม่ throw (ปุ่มต้องบอกบนจอ)', async () => {
  for (const r of [false, new Error('x')]) {
    const doc = fakeDoc(r);
    assert.equal(await copyText('abc', { nav: {}, doc }), false);
    assert.equal(doc.log.removed, 1);
  }
  assert.equal(await copyText('abc', { nav: {}, doc: {} }), false);
  assert.equal(await copyText('', { nav: {}, doc: fakeDoc(true) }), false, 'ข้อความว่าง ≠ คัดลอกสำเร็จ');
  assert.equal(await copyText(null, { nav: {}, doc: fakeDoc(true) }), false);
});
