/* 📑 Smart Factory → จุด OEE → Production-Summary / Dies Change Time Standard — กฎล้วน (06/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { breakdownRows, sortRange, dieChangeRows, lossRowsInWindows, timeFromRows, lossTabCounts, lossTables, timeSummary, typeChips, dieChangeSummary, dieOfMat, filterRows, stdNote, summaryRows, summaryTotals } from '../prod800.js';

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

test('sortRange: ไม่ตัดช่วง (09/12 ถอดเพดาน 31 วัน) · กลับด้านได้', () => {
  assert.deepEqual(sortRange('2026-06-01', '2026-12-05'), { from: '2026-06-01', to: '2026-12-05' });
  assert.deepEqual(sortRange('2026-12-05', '2026-12-01'), { from: '2026-12-01', to: '2026-12-05' });
});

test('timeFromRows: ค้นพาร์ท = ผลรวมช่วงของแถวที่เจอ · พัก = null · นับกะไม่ซ้ำ · overlap ส่งต่อ', () => {
  const rows = [
    { sessionId: 1, totalMin: 200, plannedLossMin: 30, unplannedLossMin: 20, runMin: 150, overlap: false },
    { sessionId: 1, totalMin: 100, plannedLossMin: 10, unplannedLossMin: 5, runMin: 85, overlap: true },
    { sessionId: 2, totalMin: 60, plannedLossMin: 0, unplannedLossMin: 0, runMin: 60, overlap: false },
  ];
  const t = timeFromRows(rows);
  assert.deepEqual(t, { availMin: 360, planLossMin: 40, breakMin: null, lossMin: 25, runMin: 295, shifts: 2, overlap: true });
  assert.equal(t.runMin + t.planLossMin + t.lossMin, t.availMin);   // แถบเวลาปิดยอดเต็มช่วง
});

test('lossRowsInWindows: ใบ downtime ที่คาบช่วงพาร์ทในกะเดียวกันเท่านั้น (รวมใบไม่ระบุพาร์ท)', () => {
  const M = 60000;
  const rows = [{ sessionId: 1, start: 100 * M, end: 200 * M }];
  const loss = [
    { key: 'a', sessionId: 1, at: 150 * M, min: 10, mat: null },      // ใน + ไม่ระบุพาร์ท → นับ
    { key: 'b', sessionId: 1, at: 90 * M, min: 20, mat: 'X' },       // คาบหัวช่วง → นับ
    { key: 'c', sessionId: 1, at: 200 * M, min: 5, mat: 'A' },       // เริ่มตอนจบช่วงพอดี → ไม่นับ
    { key: 'd', sessionId: 2, at: 150 * M, min: 5, mat: 'A' },       // คนละกะ → ไม่นับ
    { key: 'e', sessionId: 1, at: null, min: 5 },                    // ไม่มีเวลา → ไม่นับ
  ];
  assert.deepEqual(lossRowsInWindows(loss, rows).map(r => r.key), ['a', 'b']);
  assert.deepEqual(lossRowsInWindows(loss, []), []);
});

const dt = (id, at, min, name, loss, cat = 'unplanned', extra = {}) => ({ id, session_id: 1, started_at: at ? iso(T(at)) : null, duration_min: min,
  dr_downtime_types: { name_th: name, six_big_loss: loss, category: cat }, ...extra });

test('breakdownRows: ใหม่→เก่า · ไม่จัดหมวด = none · ในแผนอ่านผ่าน dtCategoryOf (ค่าที่ตรึงชนะ)', () => {
  const rows = breakdownRows({ downtimes: [
    dt(1, '09:00', 10, 'แม่พิมพ์ชำรุด', 'breakdown', 'unplanned', { mat_no: 'A', description: 'แตก' }),
    dt(2, '10:00', 30, 'Set up Machine', 'setup', 'unplanned', { dt_category: 'planned' }),
    dt(3, '11:00', 5, 'อื่นๆ (นอกแผน)', null),
  ], sessById: new Map([[1, { work_date: '2026-12-05', shift: 'day' }]]), products });
  assert.deepEqual(rows.map(r => r.key), [3, 2, 1]);
  assert.equal(rows[0].loss, 'none');
  assert.equal(rows[1].planned, true);
  assert.equal(rows[2].name, 'Part A');
  assert.equal(rows[2].detail, 'แตก');
  assert.deepEqual(lossTabCounts(rows), { none: 1, setup: 1, breakdown: 1 });
});

test('typeChips / lossTables: อื่นๆ ไม่ขึ้นอันดับ 1 แม้นาทีมากสุด · MTTR = นาที ÷ ครั้ง · แยกในแผน/นอกแผน', () => {
  const rows = breakdownRows({ downtimes: [
    dt(1, '08:00', 100, 'อื่นๆ (นอกแผน)', null), dt(2, '09:00', 20, 'แม่พิมพ์ชำรุด', 'breakdown'), dt(3, '10:00', 10, 'แม่พิมพ์ชำรุด', 'breakdown'),
    dt(4, '11:00', 60, 'Set up Machine', 'setup', 'planned'),
  ] });
  assert.equal(typeChips(rows)[0].type, 'แม่พิมพ์ชำรุด');
  const lt = lossTables(rows);
  assert.equal(lt.unplanned.rows[0].name, 'แม่พิมพ์ชำรุด');
  assert.equal(lt.unplanned.rows[0].mttr, 15);
  assert.equal(lt.unplanned.rows.at(-1).vague, true);
  assert.equal(lt.unplanned.vaguePct, 77);
  assert.equal(lt.planned.total, 60);
});

test('timeSummary: รวมฐานเวลาจาก computeSessionOee รายกะ · ไม่มีผล = 0 กะ', () => {
  const t = timeSummary([{ R: { shiftMin: 600, plannedDT: 80, policyBreakMin: 60, loggedUnplannedDT: 40, runMin: 480 } }, { R: null }]);
  assert.deepEqual(t, { availMin: 600, planLossMin: 80, breakMin: 60, lossMin: 40, runMin: 480, shifts: 2 });
  assert.equal(timeSummary([]).shifts, 0);
});
