/* ตารางเลื่อน: ตรึงช่องแรก (UI §6.84) — ต้องเห็นว่าแถวไหนเสมอ แต่ห้ามกินจอจนข้อมูลไม่มีที่ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../../components/TableScrollHost.jsx', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('const NAMED'), src.indexOf('const set')) + src.slice(src.indexOf('export function pinCount'), src.indexOf('const clear')).replace('export ', '');
const pinCount = new Function(`${body}; return pinCount;`)();

test('ช่องแรกเป็นชื่อ = ตรึงช่องเดียว', () => assert.equal(pinCount([200, 90, 90], 800), 1));
test('ช่องแรกเป็นลำดับ/รูป = ตรึงถึงช่องที่เป็นชื่อ', () => assert.equal(pinCount([40, 180, 90], 800), 2));
test('รวมแล้วเกินครึ่งกล่อง = ตรึงเท่าที่พอดี', () => assert.equal(pinCount([40, 260, 90], 340), 1));
test('ช่องแรกกว้างเกินครึ่งก็ยังตรึง 1 (CSS ตัดด้วย …)', () => assert.equal(pinCount([300, 90], 340), 1));

/* 1/1/2027: ตัดเทียบจอ = กล่องแคบบนจอคอมโดนช่องแรกบังหมด · ตัดสินจากความกว้างที่ตัดแล้ว = สลับกว้าง/แคบทุกครั้งที่หน้าเปลี่ยน */
test('ช่องแรกที่ถูกตัด: วัดก่อนตัด แล้วค่อยตัดเทียบกล่อง', () => {
  const undo = src.indexOf("=== 'cap') set(t, 'data-pin', '')"), measure = src.indexOf('getBoundingClientRect().width');
  assert.ok(undo > 0 && undo < measure);
  assert.match(src, /'--pin-cap'.*box\.clientWidth/);
  const css = fs.readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
  for (const rule of css.match(/table\[data-pin="cap"\][^}]*}/g)) assert.match(rule, /var\(--pin-cap/);
});
