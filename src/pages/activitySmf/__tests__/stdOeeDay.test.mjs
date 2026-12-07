import test from 'node:test';
import assert from 'node:assert/strict';
import { dayKpi, mergeParts } from '../stdOee.js';

test('dayKpi — ถ่วงน้ำหนัก: OEE/A ตามเวลากะ · P ตามเวลาเดิน · Q ตามยอดผลิต (ไม่เฉลี่ย % ตรงๆ)', () => {
  const r = dayKpi([
    { kpi: { oee: 60, a: 80, p: 75, q: 100 }, loadMin: 600, produced: 900 },
    { kpi: { oee: 30, a: 50, p: 60, q: 100 }, loadMin: 200, produced: 100 },
  ]);
  assert.equal(r.oee, 52.5);                 // (60×600 + 30×200) / 800
  assert.equal(r.a, 72.5);                   // (80×600 + 50×200) / 800
  assert.equal(r.p, 72.4);                   // เวลาเดิน 480 / 100 → (75×480 + 60×100) / 580 = 72.41
  assert.equal(r.q, 100);
  assert.equal(r.n, 2);
});

test('dayKpi — กะไม่รู้เวลา = ไม่เข้าสูตร + นับ noLoad · ไม่มีค่า = null (ห้าม 0)', () => {
  const r = dayKpi([{ kpi: { oee: 50, a: 50, p: 100, q: 100 }, loadMin: null, produced: 10 }]);
  assert.deepEqual([r.oee, r.a, r.p, r.q, r.noLoad], [null, null, null, null, 1]);
  assert.equal(dayKpi([]).oee, null);
});

test('mergeParts — รวม MAT เดียวกันข้ามกะ แล้วคิด SPH / % แผนจากผลรวม', () => {
  const rows = mergeParts([
    [{ mat: 'A', plan: 100, scanned: 50, produced: 50, strokes: 50, runMin: 30, live: false, openedMs: 1 }],
    [{ mat: 'A', plan: 100, scanned: 100, produced: 100, strokes: 100, runMin: 60, live: true, openedMs: 2 },
     { mat: 'B', plan: 0, scanned: 5, produced: 5, strokes: 5, runMin: null, live: false, openedMs: 3 }],
  ]);
  const a = rows.find(r => r.mat === 'A');
  assert.equal(a.plan, 200); assert.equal(a.produced, 150); assert.equal(a.sph, 100); assert.equal(a.pct, 75); assert.equal(a.live, true);
  const b = rows.find(r => r.mat === 'B');
  assert.equal(b.sph, null); assert.equal(b.pct, null);
});
