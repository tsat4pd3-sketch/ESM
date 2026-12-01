import test from 'node:test';
import assert from 'node:assert/strict';
import { amCheckerOf, isTechInsp, splitByChecker, techPendingAt, techBadgeGate, amSheetSetupIssue } from '../amChecker.js';

test('ค่าว่าง/ไม่รู้จัก = พนักงาน · ใบว่าง = ใบพนักงาน', () => {
  assert.equal(amCheckerOf({}), 'operator');
  assert.equal(amCheckerOf({ am_checker: 'x' }), 'operator');
  assert.equal(amCheckerOf({ am_checker: 'tech' }), 'tech');
  assert.equal(isTechInsp({}), false);
  assert.equal(isTechInsp({ am_part: 'tech' }), true);
});

test('แยกข้อ — จุดคำนวณของพนักงานลากข้อช่างที่อ้างมาด้วย', () => {
  const cps = [
    { id: 'a' }, { id: 't1', am_checker: 'tech' }, { id: 't2', am_checker: 'tech' },
    { id: 'c', calc: { a: 'a', b: 't2' } },
  ];
  const s = splitByChecker(cps);
  assert.deepEqual(s.operator.map(c => c.id), ['a', 't2', 'c']);
  assert.deepEqual(s.tech.map(c => c.id), ['t1']);
});

test('ข้อช่างค้าง: ตามรอบ · ตรวจที่ไหนก็ได้ในรอบ · ก่อนวันติดป้ายไม่นับ · อ่านไม่ได้ = null', () => {
  const tech = [
    { id: 's', am_checker: 'tech' },                                   // ทุกกะ
    { id: 'w', am_checker: 'tech', am_check_freq: 'weekly' },          // รายสัปดาห์
    { id: 'n', am_checker: 'tech', am_checker_since: '2026-12-05' },   // เพิ่งเป็นข้อช่าง
  ];
  const slot = { workDate: '2026-12-02', shift: 'day' };   // พุธ
  assert.deepEqual(techPendingAt(tech, slot, new Map()).map(c => c.id), ['s', 'w']);
  const done = new Map([
    ['s', [{ workDate: '2026-12-02', shift: 'night' }]],    // คนละกะ = ยังค้าง
    ['w', [{ workDate: '2026-12-06', shift: 'day' }]],      // อาทิตย์ของสัปดาห์เดียวกัน = ครบ
  ]);
  assert.deepEqual(techPendingAt(tech, slot, done).map(c => c.id), ['s']);
  assert.deepEqual(techPendingAt(tech, { workDate: '2026-12-07', shift: 'day' }, done).map(c => c.id).sort(), ['n', 's', 'w']);
  assert.equal(techPendingAt(tech, slot, null), null);
  assert.deepEqual(techPendingAt([], slot, null), []);           // ไม่มีข้อช่าง = ไม่ต้องอ่าน
  assert.deepEqual(techPendingAt([{ id: 'n', am_checker: 'tech', am_checker_since: '2026-12-05' }], slot, null), []);
});

test('บัตรใบช่างต้องเป็นช่าง', () => {
  assert.equal(techBadgeGate({ employee: { staff_kind: 'technician' } }).ok, true);
  assert.equal(techBadgeGate({ employee: { staff_kind: 'shopfloor', name: 'ก' }, code: '1' }).ok, false);
  assert.equal(techBadgeGate({ employee: { staff_kind: null } }).ok, false);
  assert.equal(techBadgeGate({}).ok, false);
});

test('ตั้งค่าใบ AM: ต้องมีข้อพนักงาน + ข้อพนักงานต้องมีทุกกะ 1 ข้อ', () => {
  assert.equal(amSheetSetupIssue([]), '');
  assert.match(amSheetSetupIssue([{ id: 't', am_checker: 'tech' }]), /พนักงานตรวจ/);
  // ข้อทุกกะมีแต่ข้อช่าง = ข้อพนักงานไม่มีทุกกะ
  assert.match(amSheetSetupIssue([{ id: 't', am_checker: 'tech' }, { id: 'o', am_check_freq: 'weekly' }]), /ทุกกะ/);
  assert.equal(amSheetSetupIssue([{ id: 't', am_checker: 'tech', am_check_freq: 'weekly' }, { id: 'o' }]), '');
});

test('บอร์ด: ใบพนักงานผ่าน + ข้อช่างค้าง = ยังไม่ครบ · NG ยังแดง · อ่านไม่ได้ = ค้าง', async () => {
  const { applyTechPending } = await import('../amChecker.js');
  const res = { a: { status: 'pass' }, b: { status: 'fail' }, c: { status: 'pass' }, d: { status: 'pass' } };
  const out = applyTechPending(res, { a: [{ name: 'ไฟลำแสง' }], b: [{ name: 'x' }], c: [], d: null, e: [{ name: 'y' }] });
  assert.equal(out.a.status, 'pending'); assert.deepEqual(out.a.techWait, ['ไฟลำแสง']); assert.equal(out.a.opStatus, 'pass');
  assert.equal(out.b.status, 'fail');
  assert.equal(out.c.status, 'pass');
  assert.equal(out.d.status, 'pending'); assert.equal(out.d.techUnknown, true);
  assert.equal(out.e, undefined);
  assert.equal(res.a.status, 'pass');   // ไม่แก้ของเดิม
});
