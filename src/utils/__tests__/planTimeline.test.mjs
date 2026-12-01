/* เทสไทม์ไลน์จัดแผน (2026-09-30 · คำสั่ง user — ลากจัดแผน สลับก่อนหลัง)
   🔴 ล็อกไว้ว่ากล่องที่คำนวณไม่ได้ **ห้ามหาย ห้ามยาว 0 เงียบๆ** · ยืดข้ามเบรคเหมือนบอร์ดจริง ·
      งานคู่ติดกันไม่กินเวลา 2 เท่า · ล้นปลายกะต้องเห็น
   ⏱️ ตรึงเวลาเอง ไม่มี Date.now() */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutLots, reorderTo, hourTicks } from '../planTimeline.js';

const T0 = Date.parse('2026-10-01T01:00:00Z');        // 08:00 ไทย
const H = 3600_000, M = 60_000;
const END = T0 + 12 * H;                               // 20:00 ไทย
const lot = (id, o = {}) => ({ id, seq: 1, mat_no: 'M1', qty_plan: 60, status: 'planned', ...o });
const CT = { M1: 60, M2: 60 };                         // 60 วิ/ชิ้น ⇒ 60 ชิ้น = 60 นาที
const ctOf = (m) => CT[m] ?? null;
const RULE = { base_min: 20, same_die_min: 5, per_mm_sec: 1, height_steps: [] };
const lay = (lots, o = {}) => layoutLots({ lots, ctOf, startMs: T0, endMs: END, ...o });

test('กล่องยาวตามเวลาจริง · เรียงต่อกันไม่ทับกัน', () => {
  const r = lay([lot('a', { seq: 1 }), lot('b', { seq: 2 })]);
  assert.equal(r.boxes[0].startMs, T0);
  assert.equal(r.boxes[0].endMs, T0 + 60 * M);
  assert.equal(r.boxes[1].startMs, T0 + 60 * M, 'ใบที่ 2 เริ่มตอนใบแรกจบ');
  assert.equal(r.boxes[0].widthPct, (60 * M / (12 * H)) * 100);
});

test('🔴 ไม่มี CT = คำนวณความยาวไม่ได้ ⇒ กล่องยังอยู่ · widthPct = null (ไม่ใช่ 0)', () => {
  const r = lay([lot('a', { mat_no: 'ZZ' })]);
  assert.equal(r.boxes.length, 1, 'ห้ามหายจากจอ');
  assert.equal(r.boxes[0].noCt, true);
  assert.equal(r.boxes[0].widthPct, null);
  assert.equal(r.unknownCount, 1);
});

test('🔴 มีกล่องคำนวณไม่ได้ ⇒ ทุกกล่องถัดไปติดธง afterUnknown (เวลาเชื่อไม่ได้)', () => {
  const r = lay([lot('a', { seq: 1, mat_no: 'ZZ' }), lot('b', { seq: 2 })]);
  assert.equal(r.boxes[0].afterUnknown, true);
  assert.equal(r.boxes[1].afterUnknown, true);
  assert.equal(r.overflowMin, null, 'ตอบไม่ได้ว่าล้นกี่นาที ห้ามบอก 0');
});

test('ยืดข้ามเวลาพัก — กฎเดียวกับบอร์ดจริง', () => {
  /* ใบ 60 นาทีเริ่ม 08:00 · พัก 08:30–09:00 (30 น.) ⇒ ต้องจบ 09:30 ไม่ใช่ 09:00 */
  const breaks = [[T0 + 30 * M, T0 + 60 * M]];
  const r = lay([lot('a')], { breaks });
  assert.equal(r.boxes[0].endMs, T0 + 90 * M);
});

test('เวลาเปลี่ยนรุ่นแทรกก่อนกล่อง — ใบแรกของกะไม่มี', () => {
  const dies = { a: { id: 'D1', die_height_mm: 200 }, b: { id: 'D2', die_height_mm: 260 } };
  const r = lay([lot('a', { seq: 1 }), lot('b', { seq: 2 })], { dieOf: (l) => dies[l.id], rule: RULE });
  assert.equal(r.boxes[0].setupMs, 0, 'ใบแรกไม่มีของเดิมให้ถอด');
  assert.equal(r.boxes[1].setupMs, 21 * M, 'base 20 + 60มม.×1วิ = 1 นาที');
  assert.equal(r.boxes[1].startMs, T0 + 60 * M + 21 * M);
});

test('🔴 ไม่รู้เวลาเปลี่ยนรุ่น = ธง setupKnown:false (ไม่เลื่อนเวลาเดาเอา)', () => {
  const dies = { a: { id: 'D1', die_height_mm: 200 }, b: { id: 'D2', die_height_mm: 260 } };
  const r = lay([lot('a', { seq: 1 }), lot('b', { seq: 2 })], { dieOf: (l) => dies[l.id], rule: null });
  assert.equal(r.boxes[1].setupKnown, false);
  assert.equal(r.boxes[1].setupMs, 0, 'ไม่รู้ = ไม่บวกเวลาเดา แต่ต้องติดธงให้จอเขียนบอก');
  assert.equal(r.setupUnknownCount, 1);
});

test('👯 งานคู่ RH/LH วางติดกัน = ปั๊มจังหวะเดียว ไม่กินเวลา 2 เท่า', () => {
  const pairOf = (m) => ({ M1: 'M2', M2: 'M1' }[m] || null);
  const r = lay([lot('a', { seq: 1, mat_no: 'M1' }), lot('b', { seq: 2, mat_no: 'M2' })], { pairOf });
  assert.equal(r.boxes[1].pairedWithPrev, true);
  assert.equal(r.boxes[1].runMin, 0, 'ยอดเท่ากัน ⇒ ใบหลังไม่กินเวลาเพิ่ม');
  assert.equal(r.endMs, T0 + 60 * M, 'คิวจบที่ 60 นาที ไม่ใช่ 120');
});

test('คู่ที่ยอดไม่เท่ากัน = ใบหลังกินเฉพาะส่วนที่เกิน', () => {
  const pairOf = (m) => ({ M1: 'M2', M2: 'M1' }[m] || null);
  const r = lay([lot('a', { seq: 1, mat_no: 'M1', qty_plan: 60 }),
                 lot('b', { seq: 2, mat_no: 'M2', qty_plan: 90 })], { pairOf });
  assert.equal(r.boxes[1].runMin, 30, '90 − 60 = 30 นาที');
});

test('คู่ที่ถูกพาร์ทอื่นคั่น = คนละรอบ กินเวลาเต็ม', () => {
  /* ⚠️ ตัวคั่นต้องเป็น**คนละพาร์ท**จริงๆ — ถ้าคั่นด้วย M1 ตัวที่สอง แม่พิมพ์คู่ก็ยังอยู่บนเครื่อง
     ⇒ ระบบถือว่ายังปั๊มพร้อมกันได้ (pairedWithPrev = true) ซึ่งถูกแล้ว */
  const pairOf = (m) => ({ M1: 'M2', M2: 'M1' }[m] || null);
  const ct2 = (m) => ({ M1: 60, M2: 60, M9: 60 }[m] ?? null);
  const r = layoutLots({
    lots: [lot('a', { seq: 1, mat_no: 'M1' }), lot('x', { seq: 2, mat_no: 'M9' }),
           lot('b', { seq: 3, mat_no: 'M2' })],
    ctOf: ct2, pairOf, startMs: T0, endMs: END,
  });
  assert.equal(r.boxes[2].pairedWithPrev, false);
  assert.equal(r.boxes[2].runMin, 60);
});

test('🔴 ล้นปลายกะต้องเห็น — ไม่ตัดกล่องทิ้ง ไม่บีบให้พอดี', () => {
  const big = lot('a', { qty_plan: 60 * 13 });          // 13 ชั่วโมง > กะ 12 ชั่วโมง
  const r = lay([big]);
  assert.equal(r.boxes.length, 1);
  assert.equal(r.overflowMin, 60);
  assert.ok(r.boxes[0].widthPct > 100, 'กล่องยาวเกินราง = จอต้องวาดหางล้นออกไป');
});

test('ล็อตที่ยกเลิกไม่อยู่บนไทม์ไลน์', () => {
  const r = lay([lot('a', { seq: 1 }), lot('b', { seq: 2, status: 'cancelled' })]);
  assert.equal(r.boxes.length, 1);
});

/* ── ลากสลับลำดับ ─────────────────────────────────────────────────────── */
test('🧲 ลากไปวางตำแหน่งใหม่ แล้ว seq ต่อเนื่อง', () => {
  const arr = [lot('a', { seq: 1 }), lot('b', { seq: 2 }), lot('c', { seq: 3 })];
  assert.deepEqual(reorderTo(arr, 'c', 0).map(l => l.id), ['c', 'a', 'b']);
  assert.deepEqual(reorderTo(arr, 'c', 0).map(l => l.seq), [1, 2, 3]);
  assert.deepEqual(reorderTo(arr, 'a', 2).map(l => l.id), ['b', 'c', 'a']);
});

test('ลากเกินขอบ / ลาก id ที่ไม่มี = ไม่พัง', () => {
  const arr = [lot('a', { seq: 1 }), lot('b', { seq: 2 })];
  assert.deepEqual(reorderTo(arr, 'a', 99).map(l => l.id), ['b', 'a']);
  assert.deepEqual(reorderTo(arr, 'zz', 0).map(l => l.id), ['a', 'b'], 'id ไม่มี = คืนของเดิม');
});

test('ล็อตที่ยกเลิกไม่ถูกจัดลำดับใหม่ แต่ต้องไม่หายไปจากลิสต์', () => {
  const arr = [lot('a', { seq: 1 }), lot('x', { seq: 2, status: 'cancelled' }), lot('b', { seq: 3 })];
  const out = reorderTo(arr, 'b', 0);
  assert.equal(out.length, 3, 'ของที่ยกเลิกต้องยังอยู่ (เก็บเป็นประวัติ)');
  assert.deepEqual(out.filter(l => l.status !== 'cancelled').map(l => l.id), ['b', 'a']);
});

test('ป้ายชั่วโมงบนหัวราง — รวมป้ายที่ต้นราง', () => {
  /* T0 = 08:00 ตรงชั่วโมงพอดี ⇒ ได้ 08/09/10/11 = 4 ป้าย · ป้ายแรกอยู่ที่ 0% (ป้ายเวลาเริ่มกะ) */
  const t = hourTicks(T0, T0 + 3 * H);
  assert.equal(t.length, 4);
  assert.equal(t[0].pct, 0);
  assert.ok(t[t.length - 1].pct <= 100);
});

/* ══ 🔴 กล่องที่คำนวณไม่ได้ ห้ามทับกัน (เจอจากจอทดสอบ 2026-09-30) ══════════════════════
   เดิม cursor ไม่เลื่อนเมื่อไม่มี CT ⇒ 14 ใบซ้อนกันที่จุดเดียว อ่านไม่ออก กดไม่ได้ ลากไม่ได้ */
test('🔴 หลายล็อตที่ไม่มี CT ต้องไม่ทับกัน — แต่ต้องยังบอกว่าความยาวไม่ใช่เวลาจริง', () => {
  const r = lay([lot('a', { seq: 1, mat_no: 'ZZ' }), lot('b', { seq: 2, mat_no: 'ZZ' }),
                 lot('c', { seq: 3, mat_no: 'ZZ' })]);
  const lefts = r.boxes.map(b => b.leftPct);
  assert.equal(new Set(lefts).size, 3, 'ตำแหน่งต้องต่างกันทั้ง 3 ใบ');
  assert.ok(lefts[0] < lefts[1] && lefts[1] < lefts[2], 'เรียงไปทางขวาตามลำดับ');
  r.boxes.forEach(b => {
    assert.equal(b.widthPct, null, 'widthPct ต้องเป็น null = ความยาวไม่สเกลกับเวลา');
    assert.ok(b.nominalPct > 0, 'แต่ต้องมีความกว้างให้วาด/กดได้');
  });
  assert.equal(r.overflowMin, null, 'ยังต้องตอบไม่ได้ว่าล้นกี่นาที');
});

test('ช่องนามธรรมของกล่องไม่มี CT ไม่ทำให้ตัวที่คำนวณได้เพี้ยนตำแหน่งสัมพัทธ์', () => {
  const r = lay([lot('a', { seq: 1, mat_no: 'ZZ' }), lot('b', { seq: 2 })]);
  assert.equal(r.boxes[1].startMs, r.boxes[0].endMs, 'ใบถัดไปต่อท้ายช่องนามธรรมพอดี');
  assert.equal(r.boxes[1].afterUnknown, true, 'และต้องติดธงว่าเวลาเชื่อไม่ได้');
});

/* ── 🔴 กล่องห้ามทับกัน ไม่ว่ารางจะยาวแค่ไหน (planlab 30/09) ────────────────────────
   ช่องนามธรรมของกล่องที่ไม่มี CT เคยตรึงไว้ 30 นาที ⇒ บนรางหลายกะมันแคบกว่าความกว้าง
   ขั้นต่ำที่จอวาด (4%) แล้วป้ายของ 2 ใบพิมพ์ทับกันจนอ่านไม่ออก */
test('🔴 ช่องนามธรรมกว้าง ≥ ขั้นต่ำที่จอวาดเสมอ ⇒ กล่องไม่ทับกันแม้รางยาว 48 ชม.', async () => {
  const { UNKNOWN_BOX_MIN_PCT } = await import('../planTimeline.js');
  const LONG_END = T0 + 48 * H;
  const r = layoutLots({
    lots: [lot('z', { seq: 1, mat_no: 'ZZ' }), lot('b', { seq: 2 })],
    ctOf, startMs: T0, endMs: LONG_END,
  });
  /* หมายเหตุ: ไม่ส่ง rowSpanMs = บรรทัดยาวเท่ากรอบ (48 ชม.) ⇒ ช่องนามธรรมต้องโตตาม */
  assert.ok(r.boxes[0].nominalPct >= UNKNOWN_BOX_MIN_PCT,
    `ช่องนามธรรม ${r.boxes[0].nominalPct}% ต้องไม่แคบกว่าที่จอวาด ${UNKNOWN_BOX_MIN_PCT}%`);
  assert.ok(r.boxes[1].leftPct >= r.boxes[0].leftPct + r.boxes[0].nominalPct - 1e-9,
    'ใบถัดไปต้องเริ่มหลังกล่องที่ไม่มี CT จบ ไม่ใช่ทับกัน');
  /* รางสั้น (กะเดียว) ต้องยังเป็น 30 นาทีเท่าเดิม — ห้ามเปลี่ยนพฤติกรรมของจอเดิม */
  const short = lay([lot('z', { mat_no: 'ZZ' })]);
  assert.equal(short.boxes[0].endMs - short.boxes[0].startMs, 30 * M);
});

/* ── 🧲 ตรึงเวลาเอง (2026-12-01 · user เลือกแบบ ค "ลากตามเวลาจริง + ข้ามกะ/ข้ามวัน") ──
   🔴 ย้ำจาก user: *"ไม่เกี่ยวกับใบที่ผลิตเปิดนะ เพราะอันนี้งานตีกรอบ"*
      ⇒ ตรึงเวลาเขียนเฉพาะล็อตแผน ไม่แตะ prod_orders */
import { pinnedOffsetMin, dropToOffsetMin, pinLotStart } from '../planTimeline.js';

test('pinnedOffsetMin: ไม่มีค่า = ระบบคิดให้เอง (null) ไม่ใช่ 0', () => {
  assert.equal(pinnedOffsetMin({}), null);
  assert.equal(pinnedOffsetMin({ start_offset_min: null }), null);
  assert.equal(pinnedOffsetMin({ start_offset_min: '' }), null);
  assert.equal(pinnedOffsetMin(undefined), null);
  /* 0 คือ "ตรึงไว้ต้นกะ" ซึ่งเป็นค่าที่ตั้งใจได้จริง ต้องไม่ถูกกลืนเป็น null */
  assert.equal(pinnedOffsetMin({ start_offset_min: 0 }), 0);
  assert.equal(pinnedOffsetMin({ start_offset_min: 90 }), 90);
});

test('pinnedOffsetMin: ค่าเสีย/ติดลบ = ไม่ตรึง (ห้ามวาดนอกกรอบกะ)', () => {
  assert.equal(pinnedOffsetMin({ start_offset_min: -30 }), null);
  assert.equal(pinnedOffsetMin({ start_offset_min: 'มั่ว' }), null);
  assert.equal(pinnedOffsetMin({ start_offset_min: NaN }), null);
});

test('dropToOffsetMin: แปลงตำแหน่งที่ปล่อย → นาที · ปัดเป็นช่วง 5 นาที', () => {
  assert.equal(dropToOffsetMin({ ratio: 0, spanMin: 480 }), 0);
  assert.equal(dropToOffsetMin({ ratio: 0.5, spanMin: 480 }), 240);
  assert.equal(dropToOffsetMin({ ratio: 1, spanMin: 480 }), 480);
  /* 0.26 × 480 = 124.8 → ปัดเป็น 125 */
  assert.equal(dropToOffsetMin({ ratio: 0.26, spanMin: 480 }), 125);
  assert.equal(dropToOffsetMin({ ratio: 0.26, spanMin: 480, snapMin: 15 }), 120);
});

test('dropToOffsetMin: ลากหลุดราง = หนีบไว้ในกรอบ · อ่านค่าไม่ได้ = null ห้ามเดา', () => {
  assert.equal(dropToOffsetMin({ ratio: -0.3, spanMin: 480 }), 0);
  assert.equal(dropToOffsetMin({ ratio: 1.8, spanMin: 480 }), 480);
  assert.equal(dropToOffsetMin({ ratio: NaN, spanMin: 480 }), null);
  assert.equal(dropToOffsetMin({ ratio: 0.5, spanMin: 0 }), null);
  assert.equal(dropToOffsetMin({}), null);
});

test('pinLotStart: ตรึง/ปลดตรึงได้ · ไม่แตะล็อตอื่น · immutable', () => {
  const lots = [{ id: 'a', seq: 1 }, { id: 'b', seq: 2, start_offset_min: 60 }];
  const pinned = pinLotStart(lots, 'a', 125);
  assert.equal(pinned[0].start_offset_min, 125);
  assert.equal(pinned[1].start_offset_min, 60);     // ตัวอื่นไม่ขยับ
  assert.equal(lots[0].start_offset_min, undefined); // ของเดิมไม่ถูกแก้
  const freed = pinLotStart(pinned, 'b', null);
  assert.equal(freed[1].start_offset_min, null);     // ปลดตรึง = กลับไปให้ระบบคิด
});

test('🔴 ตรึงเวลาเป็นเรื่องของแผนล้วน — ไม่มีฟิลด์ของใบผลิตปนเข้ามา', () => {
  const out = pinLotStart([{ id: 'a', mat_no: 'M1', prod_order_id: 'po-1' }], 'a', 30)[0];
  assert.equal(out.prod_order_id, 'po-1');   // ของเดิมคงอยู่ ไม่ถูกเขียนทับ
  assert.equal(out.start_offset_min, 30);
  assert.equal(Object.keys(out).length, 4);  // ไม่มีฟิลด์งอกใหม่
});

test('layoutLots: ล็อตที่ตรึงเวลา เริ่มตรงเวลาที่ตรึง ไม่ไหลตามลำดับ', () => {
  const start = Date.parse('2026-12-01T01:00:00Z');   // ต้นกะ
  const r = layoutLots({
    lots: [
      { id: 'a', seq: 1, mat_no: 'M1', qty_plan: 60 },
      { id: 'b', seq: 2, mat_no: 'M2', qty_plan: 60, start_offset_min: 300 },
    ],
    ctOf: () => 60,            // 60 วิ/ชิ้น × 60 ชิ้น = 60 นาที
    startMs: start, endMs: start + 8 * 3600000,
  });
  assert.equal(r.boxes[0].startMs, start);                       // ตัวแรกเริ่มต้นกะ
  assert.equal(r.boxes[1].startMs, start + 300 * 60000);         // ตัวที่ 2 ตรึงไว้นาทีที่ 300
  assert.equal(r.boxes[1].pinnedMin, 300);
  assert.equal(r.boxes[1].pinOverlap, false);
  assert.equal(r.pinnedCount, 1);
  assert.equal(r.pinOverlapCount, 0);
});

test('🔴 layoutLots: ตรึงแล้วชนล็อตก่อนหน้า = วาดตามที่ตรึง + ติดธง ห้ามดัดให้เงียบ', () => {
  const start = Date.parse('2026-12-01T01:00:00Z');
  const r = layoutLots({
    lots: [
      { id: 'a', seq: 1, mat_no: 'M1', qty_plan: 120 },          // กิน 120 นาที
      { id: 'b', seq: 2, mat_no: 'M2', qty_plan: 60, start_offset_min: 30 },  // ตรึงไว้นาทีที่ 30 = ชน
    ],
    ctOf: () => 60,
    startMs: start, endMs: start + 8 * 3600000,
  });
  assert.equal(r.boxes[1].startMs, start + 30 * 60000);  // ยังวาดตรงที่ตรึง ไม่ถูกดันออกไป
  assert.equal(r.boxes[1].pinOverlap, true);             // แต่ติดธงให้จอเขียนบอก
  assert.equal(r.pinOverlapCount, 1);
});

test('layoutLots: ไม่มีล็อตไหนตรึงเลย = พฤติกรรมเดิมเป๊ะ (pinnedCount 0)', () => {
  const start = Date.parse('2026-12-01T01:00:00Z');
  const r = layoutLots({
    lots: [{ id: 'a', seq: 1, mat_no: 'M1', qty_plan: 60 }, { id: 'b', seq: 2, mat_no: 'M2', qty_plan: 60 }],
    ctOf: () => 60, startMs: start, endMs: start + 8 * 3600000,
  });
  assert.equal(r.pinnedCount, 0);
  assert.equal(r.pinOverlapCount, 0);
  assert.equal(r.boxes[1].pinnedMin, null);
  assert.equal(r.boxes[1].startMs, r.boxes[0].endMs);   // ไหลต่อกันเหมือนเดิม
});

/* ── 📡 เลนของจริง — "ผลิตเปิดอะไรไว้บ้าง ตรงมั้ย" ──────────────────────────────── */
import { layoutActual } from '../planTimeline.js';

const T = (h, m = 0) => `2026-12-01T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`;

test('layoutActual: ใบไม่มีเวลาเปิด = วางไม่ได้ แต่ห้ามทิ้ง (นับใน undated)', () => {
  const r = layoutActual({
    orders: [{ id: '1', mat_no: 'M1' }, { id: '2', mat_no: 'M2', opened_at: T(2) }],
    startMs: Date.parse(T(1)), endMs: Date.parse(T(9)), now: T(5),
  });
  assert.equal(r.undated, 1);
  assert.equal(r.boxes.length, 1);
});

test('layoutActual: ใบที่ยังไม่ปิด = วาดถึงตอนนี้ + ธง openEnded (ห้ามวาดปิดสนิท)', () => {
  const r = layoutActual({
    orders: [{ id: '1', mat_no: 'M1', opened_at: T(2) }],
    startMs: Date.parse(T(1)), endMs: Date.parse(T(9)), now: T(5),
  });
  assert.equal(r.boxes[0].openEnded, true);
  assert.equal(r.boxes[0].endMs, Date.parse(T(5)));   // ถึง now ไม่ใช่ปลายกะ
});

test('layoutActual: ใบปิดแล้วใช้เวลาจริง · confirmed_at ชนะ stopped_at', () => {
  const r = layoutActual({
    orders: [{ id: '1', mat_no: 'M1', status: 'confirmed', opened_at: T(2), confirmed_at: T(4), stopped_at: T(8) }],
    startMs: Date.parse(T(1)), endMs: Date.parse(T(9)), now: T(5),
  });
  assert.equal(r.boxes[0].openEnded, false);
  assert.equal(r.boxes[0].endMs, Date.parse(T(4)));
});

test('🔴 layoutActual: ตอบ "ตรงมั้ย" — ใบที่ MAT ไม่อยู่ในแผน = inPlan false + นับ offPlan', () => {
  const r = layoutActual({
    orders: [
      { id: '1', mat_no: 'M1', status: 'confirmed', opened_at: T(2), confirmed_at: T(3) },
      { id: '2', mat_no: 'ไม่มีในแผน', status: 'confirmed', opened_at: T(3), confirmed_at: T(4) },
    ],
    plannedMats: ['M1'],
    startMs: Date.parse(T(1)), endMs: Date.parse(T(9)), now: T(5),
  });
  assert.equal(r.boxes[0].inPlan, true);
  assert.equal(r.boxes[1].inPlan, false);
  assert.equal(r.offPlan, 1);
});

test('layoutActual: ใบที่อยู่คนละช่วงเวลา = ไม่วาด และไม่นับเป็น undated', () => {
  const r = layoutActual({
    orders: [{ id: '1', mat_no: 'M1', status: 'confirmed', opened_at: T(20), confirmed_at: T(22) }],
    startMs: Date.parse(T(1)), endMs: Date.parse(T(9)), now: T(5),
  });
  assert.equal(r.boxes.length, 0);
  assert.equal(r.undated, 0);
});

test('layoutActual: ไม่มีใบเลย = กล่องว่าง ไม่โยน error', () => {
  const r = layoutActual({ orders: [], startMs: Date.parse(T(1)), endMs: Date.parse(T(9)), now: T(5) });
  assert.deepEqual(r, { boxes: [], undated: 0, offPlan: 0 });
});

test('🔴 layoutActual: เวลาปิดต้องมาจาก `orderCloseMs()` — ใบ imported ปิดที่ stopped_at', () => {
  /* ใบ `imported`/ยกยอด/ยกเลิก ไม่มี confirmed_at ⇒ สูตรกลางอ่าน stopped_at
     ถ้าหน้าไหนอ่าน `confirmed_at || stopped_at` เอง จะได้เวลาต่างกับจออื่น (ด่าน order-close-single-entry) */
  const r = layoutActual({
    orders: [{ id: '1', mat_no: 'M1', status: 'imported', opened_at: T(2), stopped_at: T(6) }],
    startMs: Date.parse(T(1)), endMs: Date.parse(T(9)), now: T(8),
  });
  assert.equal(r.boxes[0].openEnded, false);
  assert.equal(r.boxes[0].endMs, Date.parse(T(6)));
});

test('🔴 layoutActual: ใบที่ยังไม่ปิด แม้มี confirmed_at ค้าง = ยังเปิดอยู่ (สถานะชนะช่อง)', () => {
  const r = layoutActual({
    orders: [{ id: '1', mat_no: 'M1', status: 'open', opened_at: T(2), confirmed_at: T(4) }],
    startMs: Date.parse(T(1)), endMs: Date.parse(T(9)), now: T(5),
  });
  assert.equal(r.boxes[0].openEnded, true);
  assert.equal(r.boxes[0].endMs, Date.parse(T(5)));
});

/* ── 🧲 ตรึงเวลา: ต้นทางการนับนาที + ลากข้ามกะ/ข้ามวัน (01/12 · user เลือกแบบ ค) ──────── */
import { makePinBase, pinLotToSeg } from '../planTimeline.js';

const SEGS = [
  { key: 'd1', workDate: '2026-12-01', shift: 'day',   startMs: Date.parse('2026-12-01T01:00:00Z'), endMs: Date.parse('2026-12-01T10:30:00Z') },
  { key: 'n1', workDate: '2026-12-01', shift: 'night', startMs: Date.parse('2026-12-01T13:00:00Z'), endMs: Date.parse('2026-12-02T00:59:00Z') },
];

test('makePinBase: นับจาก "ต้นกะของล็อตเอง" ไม่ใช่ต้นกรอบ', () => {
  const base = makePinBase({ segments: SEGS, startMs: SEGS[0].startMs });
  assert.equal(base({ work_date: '2026-12-01', shift: 'day' }), SEGS[0].startMs);
  assert.equal(base({ work_date: '2026-12-01', shift: 'night' }), SEGS[1].startMs);
});

test('🔴 makePinBase: หากะของล็อตไม่เจอ = null ห้ามถอยไปใช้ต้นกรอบ', () => {
  const base = makePinBase({ segments: SEGS, startMs: SEGS[0].startMs });
  assert.equal(base({ work_date: '2026-11-20', shift: 'day' }), null);
  assert.equal(base({}), null);
});

test('makePinBase: จอกะเดียว (ไม่ส่ง segments) = นับจากต้นกรอบ = พฤติกรรมเดิม', () => {
  const base = makePinBase({ segments: [], startMs: 1000 });
  assert.equal(base({ work_date: '2026-12-01', shift: 'day' }), 1000);
  assert.equal(base({}), 1000);
});

test('🔴 layoutLots: ตรึงไว้แต่หากะไม่เจอ = ไม่ตรึง + นับ pinOrphanCount (ห้ามวาดผิดที่เงียบๆ)', () => {
  const start = SEGS[0].startMs;
  const r = layoutLots({
    lots: [{ id: 'a', seq: 1, mat_no: 'M1', qty_plan: 60, work_date: '2026-11-20', shift: 'day', start_offset_min: 120 }],
    ctOf: () => 60, startMs: start, endMs: start + 12 * 3600000,
    pinBase: makePinBase({ segments: SEGS, startMs: start }),
  });
  assert.equal(r.pinOrphanCount, 1);
  assert.equal(r.pinnedCount, 0);
  assert.equal(r.boxes[0].pinnedMin, null);
  assert.equal(r.boxes[0].startMs, start);      // ถอยไปให้ระบบคิดตามคิว
});

test('🧲 layoutLots: ตรึงในกะดึก = นับนาทีจากต้นกะดึก (ข้ามกะได้ด้วยเลขเดียว)', () => {
  const start = SEGS[0].startMs;
  const r = layoutLots({
    lots: [{ id: 'a', seq: 1, mat_no: 'M1', qty_plan: 60, work_date: '2026-12-01', shift: 'night', start_offset_min: 60 }],
    ctOf: () => 60, startMs: start, endMs: SEGS[1].endMs,
    pinBase: makePinBase({ segments: SEGS, startMs: start }),
  });
  assert.equal(r.boxes[0].startMs, SEGS[1].startMs + 60 * 60000);
  assert.equal(r.pinOrphanCount, 0);
});

test('pinLotToSeg: ลากข้ามกะ = เขียน work_date/shift พร้อมนาทีในกะนั้น', () => {
  const lots = [{ id: 'a', seq: 1, work_date: '2026-12-01', shift: 'day' }];
  const out = pinLotToSeg(lots, 'a', SEGS[1], 90)[0];
  assert.equal(out.work_date, '2026-12-01');
  assert.equal(out.shift, 'night');
  assert.equal(out.start_offset_min, 90);
  assert.equal(lots[0].start_offset_min, undefined);   // immutable
});

test('🔴 pinLotToSeg: อ่านตำแหน่งที่ปล่อยไม่ได้ = คืนลิสต์เดิม ห้ามเดา 0', () => {
  const lots = [{ id: 'a', seq: 1, work_date: '2026-12-01', shift: 'day' }];
  assert.equal(pinLotToSeg(lots, 'a', SEGS[1], null), lots);
  assert.equal(pinLotToSeg(lots, 'a', SEGS[1], NaN), lots);
});

test('pinLotToSeg: กะไม่มีวันที่ (จอกะเดียว) = ตรึงนาทีเฉยๆ ไม่ย้ายกะ', () => {
  const out = pinLotToSeg([{ id: 'a', seq: 1, work_date: '2026-12-01', shift: 'day' }], 'a',
    { key: 'one', workDate: null, shift: null }, 45)[0];
  assert.equal(out.work_date, '2026-12-01');
  assert.equal(out.shift, 'day');
  assert.equal(out.start_offset_min, 45);
});
