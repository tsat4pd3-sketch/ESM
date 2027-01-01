/* ตาราง → การ์ดบนมือถือ (UI §6.83): ห้ามมีข้อมูลหาย · ปุ่มท้ายแถวต้องอยู่เสมอ */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// .jsx import ใน node ตรงๆ ไม่ได้ ⇒ ยกเฉพาะฟังก์ชัน pure ออกมา
const src = fs.readFileSync(new URL('../../components/MobileCardsHost.jsx', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('const LONG'), src.indexOf('const set')) + src.slice(src.indexOf('export function cardRoles'), src.indexOf('function mark')).replace('export ', '');
const cardRoles = new Function(`${body}; return cardRoles;`)();
const c = o => ({ label: '', hint: '', text: '', span: 1, art: false, act: false, field: false, wide: false, ...o });

test('ชื่อ = ช่องแรกที่มีข้อความ ข้ามลำดับ · สถานะขึ้นมุมขวา · ปุ่มไม่มีหัวไปท้ายการ์ด', () => {
  assert.deepEqual(cardRoles([
    c({ label: '#', text: '1' }), c({ label: 'รหัส', text: 'A-1' }), c({ label: 'สถานะ', text: 'เปิด' }),
    c({ label: 'หมายเหตุ', text: 'ข้อความที่ยาวเกินครึ่งการ์ดแน่นอน' }), c({ text: 'แก้ไข', act: true }),
  ]), ['half', 'title', 'side', 'full', 'act']);
});

test('ช่องว่างเปล่าจริงเท่านั้นที่ซ่อน — มีรูป/ปุ่ม/ช่องกรอกต้องเห็น', () => {
  const r = cardRoles([c({ label: 'รหัส', text: 'A' }), c({ label: 'ผล' }), c({ label: 'รูป', art: true }), c({ label: 'นับได้', field: true }), c({ act: true })]);
  assert.deepEqual(r, ['title-full', 'hide', 'half', 'half', 'act']);
});

test('แถวที่รวมช่อง (แถวกาง/แถวว่าง) = เต็มแถวทุกช่อง', () => {
  assert.deepEqual(cardRoles([c({ text: 'ไม่มีรายการ', span: 5 })]), ['full']);
});

test('data-m ที่หัวคอลัมน์ชนะการเดา', () => {
  assert.deepEqual(cardRoles([c({ label: 'วันที่', text: '1' }), c({ label: 'พาร์ท', text: 'P', hint: 'title' }), c({ label: 'ผล', text: 'ผ่าน', hint: 'side' })]), ['half', 'title', 'side']);
});

test('ไม่ถอดตัวเลื่อนของป๊อปอัป (1/1/2027: ป๊อปอัปเตรียมของ/รับของเลื่อนลงไม่ได้)', () => {
  assert.match(src, /POPUP = '[^']*\.m-scroll-host/);
  assert.match(src, /for \(let el = table[^\n]*!box\.matches\(POPUP\)/);
  const modal = fs.readFileSync(new URL('../../components/Modal.jsx', import.meta.url), 'utf8');
  assert.match(modal, /className="m-scroll-host"[^\n]*overflowY: 'auto'/);
});
