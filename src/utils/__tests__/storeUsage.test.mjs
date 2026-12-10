import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonthsKey, bookingWindow, isLateBooking, bookingFlag, suggestOrderQty, lineValue } from '../storeUsage.js';
import { stockStatus } from '../storeUsage.js';

test('addMonthsKey ข้ามปี + แกะไม่ออก = null', () => {
  assert.equal(addMonthsKey('2026-12', 1), '2027-01');
  assert.equal(addMonthsKey('2027-01', -1), '2026-12');
  assert.equal(addMonthsKey('x', 1), null);
});

test('bookingWindow — ก่อน/ตรง/หลังวันปิดรับ', () => {
  assert.deepEqual(bookingWindow('2026-12-04', 20), { month: '2027-01', deadline: '2026-12-20', daysLeft: 16 });
  assert.deepEqual(bookingWindow('2026-12-20', 20), { month: '2027-01', deadline: '2026-12-20', daysLeft: 0 });
  assert.deepEqual(bookingWindow('2026-12-21', 20), { month: '2027-02', deadline: '2027-01-20', daysLeft: 30 });
  assert.equal(bookingWindow('bad'), null);
  // ค่าตั้งต้น = รอบจองจริงของสโตร์ (1–7 ของเดือน → รับเดือนหน้า)
  assert.deepEqual(bookingWindow('2026-12-04'), { month: '2027-01', deadline: '2026-12-07', daysLeft: 3 });
  assert.deepEqual(bookingWindow('2026-12-08'), { month: '2027-02', deadline: '2027-01-07', daysLeft: 30 });
});

test('isLateBooking', () => {
  assert.equal(isLateBooking('2027-01', '2026-12-20', 20), false);
  assert.equal(isLateBooking('2027-01', '2026-12-21', 20), true);
  assert.equal(isLateBooking('2027-02', '2026-12-21', 20), false);
});

test('bookingFlag — ไม่มีประวัติ ≠ ใช้ 0', () => {
  assert.equal(bookingFlag('', 10), null);
  assert.equal(bookingFlag(5, null), 'no_history');
  assert.equal(bookingFlag(20, 10), 'high');
  assert.equal(bookingFlag(4, 10), 'low');
  assert.equal(bookingFlag(10, 10), 'ok');
  assert.equal(bookingFlag(3, 0), 'high');
});

test('suggestOrderQty — หักคงคลัง/ค้างรับ · ปัดแพ็ค · ไม่รู้คงคลัง = null', () => {
  assert.equal(suggestOrderQty({ booked: 100, minQty: 20, stock: 30, onOrder: 10 }), 80);
  assert.equal(suggestOrderQty({ booked: 100, minQty: 20, stock: 30, onOrder: 10, packQty: 12 }), 84);
  assert.equal(suggestOrderQty({ booked: 10, minQty: 0, stock: 50 }), 0);
  assert.equal(suggestOrderQty({ booked: 10, stock: null }), null);
});

test('lineValue — ไม่มีราคา = null', () => {
  assert.equal(lineValue(3, 25), 75);
  assert.equal(lineValue(3, null), null);
});

import { topUpQty, usageLineState, budgetState } from '../storeUsage.js';

test('topUpQty — เติมถึง MAX · ไม่รู้คงเหลือ = null', () => {
  assert.equal(topUpQty({ max: 3, onHand: 1 }), 2);
  assert.equal(topUpQty({ max: 8, onHand: 2 }), 6);
  assert.equal(topUpQty({ max: 3, onHand: 5 }), 0);
  assert.equal(topUpQty({ max: 3, onHand: null }), null);
});

test('usageLineState — ตัวเลขจากใบจริง JIG ธ.ค. 69', () => {
  assert.deepEqual(usageLineState({ max: 8, min: 2, onHand: 2, qty: 4 }), { after: 6, flag: 'ok' });
  assert.deepEqual(usageLineState({ max: 3, min: 1, onHand: 4, qty: 6 }), { after: 10, flag: 'over_max' });
  assert.deepEqual(usageLineState({ max: 300, min: 100, onHand: -300, qty: 400 }), { after: 100, flag: 'ok' });
  assert.deepEqual(usageLineState({ max: 10, min: 5, onHand: 1, qty: 2 }), { after: 3, flag: 'under_min' });
  assert.deepEqual(usageLineState({ max: 3, min: 1, onHand: 1, qty: '' }), { after: null, flag: null });
});

test('budgetState — ไม่มีงบ ≠ งบ 0', () => {
  assert.equal(budgetState(2676, 10000).state, 'ok');
  assert.equal(budgetState(9500, 10000).state, 'near');
  assert.equal(budgetState(12000, 10000).state, 'over');
  assert.equal(budgetState(100, null).state, 'no_budget');
});

test('stockStatus — ตรงสูตร Status ในไฟล์ Stock Usage ของสโตร์ (ลำดับเช็คเดียวกัน)', () => {
  assert.equal(stockStatus({ onHand: 2, max: 5, min: 1 }), 'normal');
  assert.equal(stockStatus({ onHand: 20, max: 10, min: 2 }), 'over');
  assert.equal(stockStatus({ onHand: 0, max: 5, min: 1 }), 'short');
  assert.equal(stockStatus({ onHand: -100, max: 100, min: 20 }), 'risk');   // ติดลบ ≠ Short (สูตรเดิมเช็ค =0 เท่านั้น)
  assert.equal(stockStatus({ onHand: 20, max: 100, min: 20 }), 'wait_pr');
  assert.equal(stockStatus({ onHand: 0, max: 0, min: 0 }), 'short');        // =0 มาก่อน =MIN
  assert.equal(stockStatus({ onHand: '', max: 5, min: 1 }), null);
});

/* 👥 ผู้เบิก / Admin ราย CC (06/12) — ต้องตรงกับ su_can_request() / su_can_minmax() ฝั่ง DB */
import { memberRights, canEditMinMax } from '../storeUsage.js';
test('memberRights: ผู้เบิกแยกสิทธิ์ เบิก/จอง (09/12) · เจ้าหน้าที่ดูแล = ได้ทั้งคู่ · ไม่มีคอลัมน์ = true', () => {
  const rows = [
    { role: 'requester', user_id: 'r1', can_request: true, can_book: false },
    { role: 'requester', user_id: 'b1', can_request: false, can_book: true },
    { role: 'requester', user_id: 'old' },
    { role: 'admin', user_id: 'a1', can_request: false, can_book: false },
  ];
  assert.deepEqual([memberRights(rows, 'r1').canRequest, memberRights(rows, 'r1').canBook], [true, false]);
  assert.deepEqual([memberRights(rows, 'b1').canRequest, memberRights(rows, 'b1').canBook], [false, true]);
  assert.deepEqual([memberRights(rows, 'old').canRequest, memberRights(rows, 'old').canBook], [true, true], 'แถวเดิมไม่มีคอลัมน์ = ได้ทั้งคู่');
  assert.deepEqual([memberRights(rows, 'a1').canRequest, memberRights(rows, 'a1').canBook], [true, true], 'เจ้าหน้าที่ดูแลได้ทั้งคู่เสมอ');
  assert.deepEqual([memberRights(rows, 'x').canRequest, memberRights(rows, 'x').canBook], [false, false]);
  assert.equal(memberRights([], 'x').canBook, true, 'ยังไม่ตั้งผู้เบิก = จองได้ตามเดิม');
});

test('memberRights: CC ยังไม่ตั้งผู้เบิก = เบิกได้ตามเดิม · ตั้งแล้ว = ต้องมีชื่อ (ผู้เบิก หรือ Admin)', () => {
  assert.equal(memberRights([], 'u1').canRequest, true);
  const rows = [{ role: 'requester', user_id: 'u1' }, { role: 'admin', user_id: 'u2' }];
  assert.equal(memberRights(rows, 'u1').canRequest, true);
  assert.equal(memberRights(rows, 'u2').canRequest, true, 'Admin ของ CC เบิกได้');
  assert.equal(memberRights(rows, 'u3').canRequest, false, 'ไม่อยู่ในรายชื่อ = เบิกไม่ได้');
  assert.equal(memberRights(rows, null).canRequest, false);
  /* มีแต่ Admin ไม่มีผู้เบิก = ยังไม่เริ่มจำกัดผู้เบิก */
  assert.equal(memberRights([{ role: 'admin', user_id: 'u2' }], 'u9').canRequest, true);
});
test('canEditMinMax: สโตร์ผ่านเสมอ · แต่งตั้ง Admin แล้ว = เฉพาะ Admin · ยังไม่แต่งตั้ง = ตามเดิม', () => {
  const admins = memberRights([{ role: 'admin', user_id: 'u2' }], 'u1');
  assert.equal(canEditMinMax({ isStore: true, rights: admins, legacyOk: false }), true);
  assert.equal(canEditMinMax({ isStore: false, rights: admins, legacyOk: true }), false);
  assert.equal(canEditMinMax({ isStore: false, rights: memberRights([{ role: 'admin', user_id: 'u1' }], 'u1'), legacyOk: false }), true);
  assert.equal(canEditMinMax({ isStore: false, rights: memberRights([], 'u1'), legacyOk: true }), true);
  assert.equal(canEditMinMax({ isStore: false, rights: memberRights([], 'u1'), legacyOk: false }), false);
});
