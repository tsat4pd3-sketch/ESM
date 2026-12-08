/* 📈 Smart Factory OEE รายไลน์ — 5 ตัวชี้วัดบริษัท (06/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataNotes, lineMonthly, strokesOf } from '../oeeLine.js';

const S = (id, date, shift, o = {}) => ({ id, work_date: date, shift, shift_min: 600, oee: 80, oee_a: 90, oee_p: 90, oee_q: 100, actual_qty: 1000, qty_ng: 0, ...o });

test('strokesOf: รวมต่อ MAT แล้วยุบคู่ RH/LH (1 จังหวะ = 2 ชิ้น) · ไม่รู้คู่ = ไม่ยุบ', () => {
  const orders = [{ mat_no: 'R', qty_actual: 100 }, { mat_no: 'L', qty_actual: 100 }, { mat_no: 'R', qty_actual: 50 }, { mat_no: 'X', qty_actual: 30 }];
  const pair = (m) => ({ R: 'L', L: 'R' }[m] || null);
  assert.equal(strokesOf(orders, pair), 150 + 30);
  assert.equal(strokesOf(orders), 280);
  assert.equal(strokesOf([]), 0);
});

test('lineMonthly: OEE ถ่วง shift_min (ไม่เฉลี่ย % ตรง) · SPH = stroke ÷ ชม.เดิน · เดือนว่าง = null', () => {
  const sessions = [S('a', '2026-03-02', 'day', { shift_min: 600, oee: 90 }), S('b', '2026-03-02', 'night', { shift_min: 300, oee: 60 })];
  const orders = [{ session_id: 'a', mat_no: 'M', qty_actual: 540 }, { session_id: 'b', mat_no: 'M', qty_actual: 270 }];
  const r = lineMonthly({ year: 2026, sessions, orders });
  const mar = r.months[2].v;
  assert.equal(mar.oee, 80);                // (90×600 + 60×300) / 900 — เฉลี่ยตรงจะได้ 75
  assert.equal(mar.runHr, 13.5);            // 900 นาที × 90% = 810 นาที
  assert.equal(mar.sph, 60);                // 810 stroke ÷ 13.5 ชม.
  assert.equal(r.months[0].v, null);
  assert.equal(r.total.shifts, 2);
});

test('lineMonthly: Downtime นาทีเต็ม + SMED จากกลุ่ม setup เท่านั้น (เฉลี่ย/สูงสุด ต่อครั้ง)', () => {
  const sessions = [S('a', '2026-05-04', 'day')];
  const downtimes = [
    { session_id: 'a', duration_min: 120, type: { name_th: 'Set up Machine', six_big_loss: 'setup' } },
    { session_id: 'a', duration_min: 40, type: { name_th: 'เปลี่ยนแม่พิมพ์', six_big_loss: 'setup' } },
    { session_id: 'a', duration_min: 30, type: { name_th: 'แม่พิมพ์ชำรุด', six_big_loss: 'breakdown' } },
    { session_id: 'zz', duration_min: 999, type: null },   // กะไม่อยู่ในชุด (void/ปีอื่น) = ไม่นับ
  ];
  const t = lineMonthly({ year: 2026, sessions, downtimes }).total;
  assert.equal(t.dtMin, 190);
  assert.equal(t.dtN, 3);
  assert.equal(t.smedN, 2);
  assert.equal(t.smedAvg, 80);
  assert.equal(t.smedMax, 120);
});

test('lineMonthly: Man Power = คนที่มาต่อกะที่เปิดผลิต เทียบมาตรฐาน · ไม่มีเช็คชื่อ = ไม่นับกะนั้น · โหลดไม่ได้ = null', () => {
  const sessions = [S('a', '2026-06-01', 'day', { actual_qty: 1200 }), S('b', '2026-06-01', 'night')];
  const presence = [1, 2, 3].map(() => ({ work_date: '2026-06-01', shift: 'day' }));
  const r = lineMonthly({ year: 2026, sessions, presence, stdOf: () => 4 });
  assert.equal(r.total.mpShifts, 1);
  assert.equal(r.total.mpAvg, 3);
  assert.equal(r.total.mpStd, 4);
  assert.equal(r.total.pcsPerManHr, 40);    // 1200 ชิ้น ÷ (3 คน × 10 ชม.)
  const none = lineMonthly({ year: 2026, sessions, presence: null });
  assert.equal(none.total.mpAvg, null);
  assert.equal(none.presenceKnown, false);
});

test('lineMonthly: PPM ผ่าน ppmOf · ผลิต 0 = null', () => {
  const t = lineMonthly({ year: 2026, sessions: [S('a', '2026-07-01', 'day', { actual_qty: 9990, qty_ng: 10 })] }).total;
  assert.equal(t.ppm, 1000);
  assert.equal(lineMonthly({ year: 2026, sessions: [S('a', '2026-07-01', 'day', { actual_qty: 0, qty_ng: 5 })] }).total.ppm, null);
});

test('dataNotes: เตือน %P ชน 100 · ไม่มีของเสีย · เช็คชื่อไม่ครบ', () => {
  const sessions = [S('a', '2026-08-01', 'day', { oee_p: 100 }), S('b', '2026-08-02', 'day', { oee_p: 100 })];
  const r = lineMonthly({ year: 2026, sessions, presence: [] });
  const n = dataNotes({ sessions, total: r.total });
  assert.ok(n.some(x => x.includes('%P ชน 100')));
  assert.ok(n.some(x => x.includes('ยังไม่มีของเสีย')));
  assert.ok(n.some(x => x.includes('Man Power')));
});
