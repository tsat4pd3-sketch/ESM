import test from 'node:test';
import assert from 'node:assert/strict';
import { plannerChipsOf } from '../plannerChips.js';

const H = 3600000;
const G = Date.UTC(2026, 11, 21, 1);            // 08:00 ไทย
const at = (h) => G + (h - 8) * H;              // ชั่วโมงนับจากเที่ยงคืนของวันบอร์ด (26 = 02:00)
const fmtMs = (ms) => { const m = Math.round((ms - G) / 60000) + 480; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const card = (shift, endH, o = {}) => ({ o: { shift, mat_no: 'A', qty: 60, qty_actual: 0, ...o }, endMs: at(endH), occupiedEndMs: at(endH) });
const run = (o) => plannerChipsOf({ ctByMatNo: { A: 60 }, gridStartMs: G, gridEndMs: G + 24 * H, nowMs: at(10), fmtMs, ...o });
const colors = (o) => run(o).map(c => c.color);

test('กะเช้า: จบก่อน 17:30 = เขียว · ถึง 20:00 = เหลือง + นาที OT · เกิน = แดง', () => {
  assert.deepEqual(colors({ items: [card('day', 16)] }), ['var(--green)']);
  const ot = run({ items: [card('day', 18.5)] });
  assert.equal(ot[0].color, 'var(--amber)');
  assert.match(ot[0].text, /~60 /);
  assert.deepEqual(colors({ items: [card('day', 21)] }), ['var(--red)']);
});

test('กะดึกยังไม่เริ่ม: เข้า 22:30 ทัน = เขียว · ต้องเข้า 20:00 = เหลือง · เกินทั้งคู่ = แดง', () => {
  const night = (hours) => colors({ items: [card('night', 30, { qty: hours * 60 })] });
  assert.deepEqual(night(9), ['var(--green)']);
  assert.deepEqual(night(11), ['var(--amber)']);
  assert.deepEqual(night(13), ['var(--red)']);
});

test('ใบที่จบแล้ว/ยกยอดไม่นับ · ไม่มี cycle time = บอกว่าคาดไม่ได้ · วันย้อนหลัง = งานไม่จบในกะ', () => {
  assert.deepEqual(run({ items: [card('day', 16, { isDone: true }), card('day', 21, { isCarry: true })] }), []);
  assert.deepEqual(colors({ items: [card('day', 16)], ctByMatNo: {} }), ['var(--muted)']);
  assert.deepEqual(colors({ items: [card('day', 16)], isHistorical: true }), ['var(--red)']);
  assert.deepEqual(run({ items: [card('day', 16)], isFutureDay: true }), []);
});

test('EDI: ตอบเฉพาะกะดึกที่ยังไม่มีใบ · หัก stock ก่อน · ไม่ส่ง edi = เงียบ', () => {
  const edi = (demand, stock = {}) => colors({ items: [], edi: { demandByMat: { A: demand }, stockByMat: stock } });
  assert.deepEqual(run({ items: [] }), []);
  assert.deepEqual(edi(9 * 60), ['var(--green)']);
  assert.deepEqual(edi(11 * 60), ['var(--amber)']);
  assert.deepEqual(edi(13 * 60), ['var(--red)']);
  assert.match(run({ items: [], edi: { demandByMat: { A: 100 }, stockByMat: { A: 500 } } })[0].text, /stock/);
});

test('เวลาพักที่คร่อม ถูกยืดออกจากเวลาเสร็จ', () => {
  const o = { items: [card('night', 30, { qty: 9 * 60 })] };
  assert.deepEqual(colors(o), ['var(--green)']);
  assert.deepEqual(colors({ ...o, breaks: [[at(26), at(27)]] }), ['var(--amber)']);
});
