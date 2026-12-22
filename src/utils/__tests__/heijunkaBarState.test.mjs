/* 🎨 สีแท่ง + กรอบประของบอร์ด Heijunka (22/12 · คำสั่ง user ผ่านคุยโทร 16–21/12)
   ล็อก 3 กติกา: ① กรอบเรียงตามเวลาเปิดใบ (ไม่ใช่ "ปิดแล้วก่อน")
                ② ใบแรกของกะ (เปิดในรอบแรก) กรอบเริ่มที่ต้นกะเอง แล้วยืดข้ามพัก
                ③ สีแท่ง ฟ้า/เขียว/ส้ม/แดง เทียบกับกรอบ · เวลาตรึงค่าทั้งหมด (ด่านนาฬิกา +400 วัน) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeQueuedPositionsFull, barStateOf, BAR_STATE_META, BAR_STATE_ORDER } from '../heijunkaQueue.js';

const T0 = Date.parse('2026-12-22T01:00:00Z');   // 08:00 ไทย = ต้นกรอบวันงาน
const m = (min) => T0 + min * 60000;              // นาทีนับจาก 08:00
const iso = (min) => new Date(m(min)).toISOString();
const ROUND = 2 * 3600000;
const opts = (nowMin, breaks = []) => ({
  breaks, ctByMat: { A: 60 }, nowMs: m(nowMin), frameEndMs: m(24 * 60),
  roundIndexOf: (ms) => Math.floor((ms - T0) / ROUND), roundStartOf: (i) => T0 + i * ROUND,
});
const card = (id, openMin, durMin, extra = {}) => ({
  id, mat_no: 'A', qty: durMin, orderStartMs: m(openMin), orderEndMs: m(openMin + durMin),
  isDone: false, isCarry: false, ...extra,
});
const done = (id, openMin, durMin, confMin) => card(id, openMin, durMin, { isDone: true, confirmed_at: iso(confMin) });
const byId = (arr) => Object.fromEntries(arr.map(it => [it.o.id, it]));

test('② ใบแรกของกะ กรอบเริ่ม 08:00 เอง แล้วยืดข้ามพักประชุม 08:00–08:40', () => {
  const breaks = [[m(0), m(40)]];
  const r = byId(computeQueuedPositionsFull([card('a', 5, 45)], opts(30, breaks)));
  assert.equal(r.a.planStartMs, m(0));
  assert.equal(r.a.plannedEndMs, m(85));   // 08:00 + 45 + พัก 40 = 09:25 (ภาพตัวอย่างของ user)
});

test('② ใบแรกที่เปิดหลังรอบแรก (ไลน์เริ่มสาย) — กรอบไม่ถูกดึงกลับไป 08:00', () => {
  const r = byId(computeQueuedPositionsFull([card('a', 250, 30)], opts(260)));
  assert.equal(r.a.planStartMs, m(250));
});

test('② กะดึกก็เริ่มต้นกะ (20:00) เหมือนกัน', () => {
  const r = byId(computeQueuedPositionsFull([card('a', 0, 30), card('n', 12 * 60 + 10, 30)], opts(12 * 60 + 20)));
  assert.equal(r.n.planStartMs, m(12 * 60));
});

test('① กรอบเรียงตามเวลาเปิดใบ — ใบที่เปิดทีหลังแต่ปิดก่อน ไม่แซงกรอบของใบที่เปิดก่อน', () => {
  // a เปิด 08:00 ยังไม่ปิด · b เปิด 08:10 ปิดแล้ว 09:00 ⇒ คิวจริงเอา b ขึ้นหน้า แต่กรอบต้องเป็น a → b
  const r = byId(computeQueuedPositionsFull([card('a', 0, 30), done('b', 10, 20, 60)], opts(90)));
  assert.equal(r.a.planStartMs, m(0));
  assert.equal(r.a.plannedEndMs, m(30));
  assert.equal(r.b.planStartMs, m(30));
  assert.equal(r.b.plannedEndMs, m(50));
});

test('③ ปิดทันกรอบ = เขียว · ปิดเลยกรอบ = แดง', () => {
  const r = byId(computeQueuedPositionsFull([done('a', 0, 30, 25), done('b', 60, 30, 120)], opts(200)));
  assert.equal(r.a.barState, 'done_on_time');
  assert.equal(r.b.barState, 'done_late');
});

test('③ ยังไม่ปิด: อยู่ในกรอบ = ฟ้า · เลยกรอบแล้ว = ส้ม (ไม่ใช่แดง)', () => {
  const r1 = byId(computeQueuedPositionsFull([card('a', 0, 60)], opts(30)));
  assert.equal(r1.a.barState, 'on_plan');
  const r2 = byId(computeQueuedPositionsFull([card('a', 0, 60)], opts(90)));
  assert.equal(r2.a.barState, 'at_risk');
});

test('③ ยังไม่ปิด และ "คาดว่า" จะจบเลยกรอบ (ถูกใบค้างข้างหน้าดัน) = ส้ม ตั้งแต่ยังไม่ถึงเวลา', () => {
  // a ค้าง (ควรจบ 08:30 ตอนนี้ 09:00) ⇒ b ที่ควร 08:30–09:30 ถูกดันไปจบ 10:00
  const r = byId(computeQueuedPositionsFull([card('a', 0, 30), card('b', 5, 60)], opts(60)));
  assert.equal(r.b.barState, 'at_risk');
});

test('③ ชุดสแกนปิดรวด — ตัดสินทั้งชุดจากใบสุดท้าย ไม่ตีแดงใบแรกๆ เกินจริง', () => {
  // 3 ใบ ใบละ 20 น. กรอบจบ 08:20/08:40/09:00 · สแกนปิดรวด 08:58–09:00
  const r = byId(computeQueuedPositionsFull([done('a', 0, 20, 58), done('b', 1, 20, 59), done('c', 2, 20, 60)], opts(120)));
  assert.deepEqual([r.a.barState, r.b.barState, r.c.barState], ['done_on_time', 'done_on_time', 'done_on_time']);
});

test('🔴 ไม่มีกรอบ = เทา (ห้ามเดาสี) · ใบยิงย้อนหลัง = เทา', () => {
  assert.equal(barStateOf({ o: { isDone: false }, planStartMs: null, plannedEndMs: null }), 'unknown');
  assert.equal(barStateOf({ o: { isDone: true, is_backfill: true }, planStartMs: m(0), plannedEndMs: m(10) }), 'backfill');
});

test('คำอธิบายสีครบทุกสถานะ และเรียงลำดับเดียวกันทุกจอ', () => {
  /* `handoff` ไม่ใช่สีแท่ง (ใบกรอบล้วน ไม่มีแท่ง) — อยู่ในคำอธิบาย "กรอบ" ของจอแทน */
  assert.deepEqual([...BAR_STATE_ORDER].sort(), Object.keys(BAR_STATE_META).filter(k => k !== 'handoff').sort());
});

/* ── ↷ เฟส 2 (22/12 · "แบบ 1: กรอบอยู่ที่แผนเดิม แท่งอยู่กะที่ทำจริง") ─────────────────────── */
test('ใบที่ยกไปกะถัดไปแล้ว = กรอบล้วน (ไม่มีแท่ง) กินเวลาในกรอบแผน แต่ไม่ดันคิวจริง', () => {
  const r = byId(computeQueuedPositionsFull([
    card('h', 0, 60, { isHandoff: true, isCarry: true, status: 'imported' }),
    card('b', 5, 30),
  ], opts(200)));
  assert.equal(r.h.frameOnly, true);
  assert.equal(r.h.barState, 'handoff');
  assert.deepEqual([r.h.planStartMs, r.h.plannedEndMs], [m(0), m(60)]);
  assert.equal(r.b.planStartMs, m(60));     // กรอบของใบถัดไปต่อท้ายกรอบใบที่ยกไป (แผนเดิมของกะ)
  assert.equal(r.b.startMs, m(5));          // แต่คิวจริงไม่ถูกดัน — ใบที่ยกไปไม่ได้ครองเครื่องในคิวนี้
});

test('ใบที่ยกมา: กรอบ = กรอบของใบต้นทางตัวแรกสุด · ไม่กินเวลาในกรอบของกะที่รับ', () => {
  const origin = { planStartMs: m(-600), plannedEndMs: m(-540) };   // แผนเดิมเมื่อคืน
  const r = byId(computeQueuedPositionsFull([
    card('c', 0, 45, { carry_over_from_session_id: 'n1', isDone: true, confirmed_at: iso(50) }),
    card('d', 3, 30),
  ], { ...opts(70), originPlanOf: (o) => (o.id === 'c' ? origin : null) }));
  assert.deepEqual([r.c.planStartMs, r.c.plannedEndMs], [origin.planStartMs, origin.plannedEndMs]);
  assert.equal(r.c.barState, 'done_late');  // ปิดแล้ว แต่เลยกรอบเดิม = แดง
  assert.equal(r.d.planStartMs, m(0));      // แผนกะเช้าเริ่มที่ต้นกะเอง ไม่ต่อท้ายใบที่ยกมา
});

test('ใบที่ยกมาแต่ตามหากรอบเดิมไม่เจอ = เทา ห้ามเดากรอบ', () => {
  const r = byId(computeQueuedPositionsFull([card('c', 0, 45, { carry_over_from_session_id: 'n1' })], opts(20)));
  assert.equal(r.c.planStartMs, null);
  assert.equal(r.c.barState, 'unknown');
  assert.equal(r.c.carryOriginMissing, true);
});
