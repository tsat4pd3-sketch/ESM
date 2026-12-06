/* 📑 Smart Factory → จุด OEE → Production-Summary / Dies Change Time Standard — กฎล้วน (06/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { clampRange, dieChangeRows, dieChangeSummary, dieOfMat, filterRows, stdNote, summaryRows, summaryTotals } from '../prod800.js';

const T = (hm, d = '2026-12-05') => new Date(`${d}T${hm}:00`).getTime();
const iso = (ms) => new Date(ms).toISOString();
const setup = (at, min, mat, extra = {}) => ({ id: at, started_at: iso(T(at)), duration_min: min, ended_at: iso(T(at) + min * 60000), mat_no: mat, type: { six_big_loss: 'setup' }, dt_category: 'unplanned', ...extra });

const R = {
  ctUsed: { A: 20, B: 30 },
  byProduct: [
    { key: 'g1', matNos: ['A'], name: 'Part A', pNo: 'PA', winStart: T('08:00'), winEnd: T('12:00'), netAvailMin: 180, runMin: 150, stdMin: 120, pcs: 360, good: 350, ngQty: 10, qBasePcs: 360, A: 150 / 180, P: 0.8, Q: 350 / 360, oee: (150 / 180) * 0.8 * (350 / 360), overlap: false },
    { key: 'g2', matNos: ['B'], name: null, pNo: null, winStart: T('13:00'), winEnd: T('17:00'), netAvailMin: 200, runMin: 200, stdMin: 200, pcs: 400, good: 400, ngQty: 0, qBasePcs: 400, A: 1, P: 1, Q: 1, oee: 1, overlap: false },
  ],
};
const products = new Map([['A', { mat_no: 'A', name: 'Part A', p_no: 'PA', customer: 'TSESA' }], ['B', { mat_no: 'B', name: 'Part B', p_no: 'PB', customer: 'SUZUKI' }]]);

test('summaryRows: 1 แถว/กะ×พาร์ท · เวลาทั้งหมด = ช่วงพาร์ท · ในแผน = ช่วง − รับภาระ · นอกแผน = รับภาระ − เดินจริง · ชื่อถอยไปทะเบียน', () => {
  const rows = summaryRows([{ session: { id: 1, work_date: '2026-12-05', shift: 'day' }, R }], products);
  assert.equal(rows.length, 2);
  const [a, b] = rows;
  assert.equal(a.totalMin, 240);
  assert.equal(a.plannedLossMin, 60);
  assert.equal(a.unplannedLossMin, 30);
  assert.equal(a.ct, 20);
  assert.equal(a.A, 83.3);
  assert.equal(a.customer, 'TSESA');
  assert.equal(b.name, 'Part B');                      // byProduct ไม่มีชื่อ = ถอยไปทะเบียน
});

test('summaryTotals: ตัวตั้งรวม ÷ ตัวหารรวม (ไม่ใช่เฉลี่ย %)', () => {
  const rows = summaryRows([{ session: { id: 1, work_date: '2026-12-05', shift: 'day' }, R }], products);
  const t = summaryTotals(rows);
  assert.equal(t.loadMin, 380);
  assert.equal(t.runMin, 350);
  assert.equal(t.A, Math.round((350 / 380) * 1000) / 10);   // ≠ เฉลี่ย (83.3+100)/2
  assert.equal(t.P, Math.round((320 / 350) * 1000) / 10);
  assert.equal(t.ng, 10);
  assert.deepEqual(summaryTotals([]).A, null);               // ไม่มีข้อมูล = null ห้าม 0
});

test('filterRows: ค้น SAP No / Part No / ชื่อ ไม่สนตัวพิมพ์', () => {
  const rows = summaryRows([{ session: { id: 1, work_date: '2026-12-05', shift: 'day' }, R }], products);
  assert.equal(filterRows(rows, 'pb').length, 1);
  assert.equal(filterRows(rows, '').length, 2);
});

test('dieOfMat: เฉพาะชุดที่ผูก MAT แล้ว (ช่อง 1 หรือ 2) · ไม่ผูก = null', () => {
  const sets = [{ set_code: 'D1', mat_no: 'a', mat_no_2: 'B', equipment_die: [{ die_height_mm: 400 }] }, { set_code: 'D9', mat_no: null, mat_no_2: null }];
  assert.deepEqual(dieOfMat(sets, 'B'), { id: 'D1', die_height_mm: 400 });
  assert.equal(dieOfMat(sets, 'Z'), null);
});

test('dieChangeRows: standard จาก setupMinutes · เปลี่ยนจากพาร์ทก่อนหน้า · ไม่มีกฎ = null (ห้าม 0)', () => {
  const orders = [
    { mat_no: 'A', status: 'confirmed', opened_at: iso(T('08:00')) },
    { mat_no: 'B', status: 'confirmed', opened_at: iso(T('10:30')) },
  ];
  const sets = [{ set_code: 'DA', mat_no: 'A', equipment_die: [{ die_height_mm: 400 }] }, { set_code: 'DB', mat_no: 'B', equipment_die: [{ die_height_mm: 460 }] }];
  const rule = { base_min: 10, per_mm_sec: 1 };
  const rows = dieChangeRows({ downtimes: [setup('10:00', 25, 'B'), { id: 'x', type: { six_big_loss: 'breakdown' }, started_at: iso(T('11:00')), duration_min: 5 }], orders, dieSets: sets, rule, products });
  assert.equal(rows.length, 1);                            // นับเฉพาะ setup
  assert.equal(rows[0].fromMat, 'A');
  assert.equal(rows[0].std, 11);                           // 10 + 60mm × 1s
  assert.equal(rows[0].actual, 25);
  assert.equal(rows[0].customer, 'SUZUKI');
  const noRule = dieChangeRows({ downtimes: [setup('10:00', 25, 'B')], orders, dieSets: sets, rule: null, products });
  assert.equal(noRule[0].std, null);
  assert.equal(noRule[0].stdState, 'no_rule');
  assert.ok(stdNote('no_rule'));
});

test('dieChangeRows: ไม่รู้ความสูง = เวลาฐาน + state unknown_height · ใบแรก (ไม่มีพาร์ทก่อน) = std null', () => {
  const orders = [{ mat_no: 'A', status: 'confirmed', opened_at: iso(T('08:00')) }];
  const r = dieChangeRows({ downtimes: [setup('10:00', 20, 'B')], orders, dieSets: [], rule: { base_min: 15 }, products });
  assert.equal(r[0].std, 15);
  assert.equal(r[0].stdState, 'unknown_height');
  const first = dieChangeRows({ downtimes: [setup('07:00', 20, 'A')], orders, dieSets: [], rule: { base_min: 15 }, products });
  assert.equal(first[0].std, null);
});

test('dieChangeSummary: เทียบเฉพาะครั้งที่รู้ทั้งคู่', () => {
  const s = dieChangeSummary([{ std: 10, actual: 12, toMat: 'A' }, { std: null, actual: 30, toMat: null }, { std: 20, actual: 15, toMat: 'B' }]);
  assert.deepEqual(s, { n: 3, known: 2, over: 1, avgActual: 19, noMat: 1 });
});

test('clampRange: เกิน 31 วัน = ตัดเหลือ 31 วันล่าสุด · กลับด้านได้', () => {
  assert.deepEqual(clampRange('2026-10-01', '2026-12-05'), { from: '2026-11-05', to: '2026-12-05', cut: true });
  assert.deepEqual(clampRange('2026-12-05', '2026-12-01'), { from: '2026-12-01', to: '2026-12-05', cut: false });
});
