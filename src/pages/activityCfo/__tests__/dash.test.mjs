import test from 'node:test';
import assert from 'node:assert/strict';
import { calcQty, changePct, compareYearOf, cumulate, dueMonths, groupLabel, progressOf, summarize, tco2eOf } from '../dash.js';

const row = (month, scope, tco2e, extra = {}) => ({ month: `2026-${String(month).padStart(2, '0')}-01`, scope, scope_code: `${scope}-1`, scope_name: 'x', tco2e, ...extra });

test('summarize: ยอดต่อ Scope ไม่รวมรายงานแยก · เป้า = ปีเทียบ × (1 − %)', () => {
  const cur = [row(1, 1, 10), row(1, 2, 5), row(2, 3, 1.2346), row(1, 1, 99, { separate: true })];
  const base = [{ ...row(1, 1, 20), month: '2025-01-01' }];
  const s = summarize({ cur, base, target: 5 });
  assert.equal(s.total, 16.2346);
  assert.deepEqual(s.scopes, [10, 5, 1.2346]);
  assert.equal(s.months[0].total, 15);
  assert.equal(s.months[0].base, 20);
  assert.equal(s.months[0].target, 19);
  assert.equal(s.months[2].total, null);          // ไม่มีข้อมูล = null ไม่ใช่ 0
  assert.equal(s.months[2].target, null);
  assert.equal(s.separate, 99);
});

test('compareYearOf / changePct / dueMonths', () => {
  assert.deepEqual(compareYearOf(2026, { base_year: '2024' }), { year: 2024, isBase: true });
  assert.deepEqual(compareYearOf(2026, {}), { year: 2025, isBase: false });
  assert.equal(changePct(90, 100), -10);
  assert.equal(changePct(5, 0), null);
  assert.equal(dueMonths(2025, '2026-11-29'), 12);
  assert.equal(dueMonths(2026, '2026-11-29'), 11);
  assert.equal(dueMonths(2027, '2026-11-29'), 0);
});

test('progressOf: นับเดือนที่บันทึกเทียบที่ถึงกำหนด · ข้าม part upstream', () => {
  const efScope = new Map([[3, { scope: 1, scope_code: '1-2', unit: 'Liter', name: 'B7' }]]);
  const rows = [
    { activity_id: 1, month: '2026-01-01', qty: 10, tco2e: 0.025, part: 'main' },
    { activity_id: 1, month: '2026-02-01', qty: 5, tco2e: 0.0125, part: 'main' },
    { activity_id: 1, month: '2026-02-01', qty: 5, tco2e: 0.001, part: 'upstream' },
  ];
  const [p] = progressOf({ activities: [{ id: 1, ef_id: 3 }], efScope, rows, year: 2026, today: '2026-04-10' });
  assert.equal(p.done, 2);
  assert.equal(p.due, 4);
  assert.equal(p.pct, 50);
  assert.equal(p.qty, 15);
  assert.equal(p.tco2e, 0.0375);
  assert.equal(p.scope, 1);
});

test('cumulate: ปีนี้หยุดที่เดือนสุดท้ายที่มีข้อมูล · ปีเทียบสะสมทั้งปี', () => {
  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, total: i < 2 ? 10 : null, base: 5, target: 4.75 }));
  const c = cumulate(months);
  assert.equal(c[1].cur, 20);
  assert.equal(c[2].cur, null);
  assert.equal(c[11].base, 60);
  assert.equal(c[11].target, 57);
  assert.equal(cumulate(months.map(m => ({ ...m, base: null, target: null })))[0].base, null);
  assert.equal(groupLabel({ scope_code: '1-2', scope_name: 'Mobile Combustion', kind: 'Mobile Source' }), '1-2 Mobile Combustion (Mobile Source)');
});

test('calcQty: สูตรเว็บเดิม (บ่อเกรอะ ข้อมูลจริง 391 คน × 249 วัน = 1,168.308 kg CH₄)', () => {
  const st = { septic_bod: '40', septic_b0: '0.6', septic_mcf: '0.5', septic_i: '1' };
  assert.equal(calcQty('septic', { people: 391, days: 249 }, st).qty, 1168.308);
  assert.ok(calcQty('septic', { people: 5, days: 0 }, st).error);
  assert.equal(calcQty('tkm', { tons: 2.5, km: 100 }).qty, 250);
  assert.equal(calcQty('km_fuel', { km: 1000, km_per_l: 8 }).qty, 125);
  assert.ok(calcQty('km_fuel', { km: 1000, km_per_l: 0 }).error);
  assert.equal(calcQty('', { qty: '116.2790698' }).qty, 116.2790698);
  assert.ok(calcQty(null, { qty: '' }).error);
  assert.ok(calcQty(null, { qty: '-1' }).error);
});

test('tco2eOf: บ่อเกรอะใช้ GWP CH₄ · กิจกรรมทั่วไป kgco2e + 3-3', () => {
  assert.equal(tco2eOf({ qty: 1168.308, calc: 'septic', gwpCh4: 28 }).total, 32.712624);
  const t = tco2eOf({ qty: 100, calc: null, kgco2e: 2.5503727392, kg3: 0.304761 });
  assert.equal(t.main, 0.255037);
  assert.equal(t.up, 0.030476);
});
