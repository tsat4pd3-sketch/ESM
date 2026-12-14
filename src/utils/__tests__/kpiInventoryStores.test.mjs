/* 📦 สต็อกรายคลัง (ชีท 8.1 Inventory by Store) — ตัวแกะข้อความ/กริด (14/12) · ตัวเลขทุกตัวในเทสเป็นของจำลอง */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInventoryStoreRows, isInventoryStoreSheet, planHeader, monthYearHeader, isSlocCode, sumStores, unlinkedSummary, storeLinked } from '../kpiInventoryStores.js';
import { rowsFromText, whichImport, IMPORTS } from '../importRegistry.js';

const D = 'Day (Up KPI)';
const grid = [
  ['Company: X'],
  ['Inventory Balance (Day) -  2026'],
  ['Manager ', 'Sloc SAP', 'Name Sloc ', '', '', 'Commit 2026', '', '', 'Target 2026', '', '', 'Jan-26', '', '', 'Feb-26', '', '', 'Dec-25', '', ''],
  ['', '', '', D, D, ' Amount  ', 'Day', D, ' Amount  ', 'Day', D, ' Amount  ', 'Day', D, ' Amount  ', 'Day', D, ' Amount  ', 'Day', D],
  ['คุณ ก', 'P401', 'ปั๊ม A', 1, 1, ' 1,000.50 ', '0.01', 1, ' 900.00 ', '0.01', 1, ' -   ', '0.00', 0, ' 1,200 ', '0.02', 1, '5', '0', 0],
  ['คุณ ก', 'P402', 'ปั๊ม B', 1, 1, ' 2,000 ', '0.02', 1, ' 1,800 ', '0.02', 1, ' 2,500 ', '0.05', 1, '#DIV/0!', '#DIV/0!', '#DIV/0!', '7', '0', 0],
  ['คุณ ก Total', '', '', 1, 1, ' 3,000.50 ', '0.03', 1, ' 2,700 ', '0.03', 1, ' 2,500 ', '0.05', 1, ' 1,200 ', '0.02', 1, '12', '0', 0],
  ['คุณ ข', 'Maker', 'Maker', 2, 2, ' 50,000 ', '1.00', 1, ' 45,000 ', '0.90', 1, ' 60,000 ', '1.20', 2, '#DIV/0!', '#DIV/0!', '#DIV/0!', '', '', ''],
  ['Summary KPI', '', '', 3, 3, ' 53,000.50 ', '1.03', 1, ' 47,700 ', '0.93', 1, ' 62,500 ', '1.25', 2, ' 1,200 ', '0.02', 1, '', '', ''],
  ['Inventory Turn Ove (Day)', '', '', '', '', '', '', '1', '', '', '1', '', '', '2'],
];

test('หัวตาราง: Commit/Target/เดือน-ปี · รหัสคลัง', () => {
  assert.deepEqual(planHeader('Commit 2026'), { kind: 'commit', year: 2026 });
  assert.deepEqual(planHeader('Target 2026'), { kind: 'target', year: 2026 });
  assert.equal(planHeader('Day (Up KPI)'), null);
  assert.deepEqual(monthYearHeader('Jan-26'), { month: 1, year: 2026 });
  assert.deepEqual(monthYearHeader('Dec-25'), { month: 12, year: 2025 });
  assert.deepEqual(monthYearHeader('ม.ค. 69'), { month: 1, year: 2026 });
  assert.equal(monthYearHeader('Amount'), null);
  assert.ok(isSlocCode('P401') && isSlocCode('s408') && isSlocCode('Maker'));
  assert.ok(!isSlocCode('คุณ ก Total') && !isSlocCode('Summary KPI') && !isSlocCode(''));
});

test('แกะกริด: คลัง 3 · เป้า · ค่า ม.ค./ก.พ. · ข้ามเดือนปีก่อน · "-"/#DIV/0! = ไม่มีค่า (ไม่ใช่ 0) · แถว Total/Summary ไม่ใช่คลัง', () => {
  assert.ok(isInventoryStoreSheet(grid));
  const r = parseInventoryStoreRows(grid);
  assert.equal(r.year, 2026);
  assert.deepEqual(r.months, [1, 2]);                          // Dec-25 ถูกข้าม (คนละปี)
  assert.deepEqual(r.stores.map(s => s.sloc), ['P401', 'P402', 'Maker']);
  assert.equal(r.stores[0].manager, 'คุณ ก');
  assert.equal(r.stores[0].name, 'ปั๊ม A');
  assert.deepEqual(r.targets.P401, { commit_amount: 1000.5, commit_days: 0.01, target_amount: 900, target_days: 0.01 });
  assert.deepEqual(r.values.P401, { 2: 1200 });                 // ม.ค. "-" = ไม่มีค่า
  assert.deepEqual(r.values.P402, { 1: 2500 });                 // ก.พ. #DIV/0! = ไม่มีค่า
  assert.deepEqual(r.values.Maker, { 1: 60000 });
  assert.deepEqual(r.summary.byMonth, { 1: 62500, 2: 1200 });
  assert.deepEqual(r.warnings, []);                            // ผลรวมตรง Summary
});

test('ผลรวมไม่ตรง Summary = เตือน (ไม่บล็อก) · ปีที่ดูไม่ตรงหัวตาราง = เตือน', () => {
  const g = grid.map(r => r.slice());
  g[8] = g[8].slice(); g[8][11] = ' 99,999 ';
  const r = parseInventoryStoreRows(g);
  assert.ok(r.warnings.some(w => w.includes('≠')));
  const r2 = parseInventoryStoreRows(grid, { year: 2025 });
  assert.ok(r2.warnings.some(w => w.includes('2025')));
  assert.equal(r2.year, 2025);
});

test('ข้อความที่วางจาก Excel (tab) อ่านด้วยตัวเดียวกัน · ทะเบียนนำเข้ารู้จักชีทนี้', () => {
  const txt = grid.map(r => r.join('\t')).join('\n');
  const rows = rowsFromText(txt);
  assert.ok(isInventoryStoreSheet(rows));
  assert.equal(whichImport([{ name: 'x', rows }]), 'kpi_inv_store');
  assert.ok(IMPORTS.kpi_inv_store.to.startsWith('/obeya'));
  const r = parseInventoryStoreRows(rows);
  assert.equal(r.stores.length, 3);
  assert.equal(r.values.P402[1], 2500);
});

test('ไม่ใช่ชีทคลัง = ไม่แกะ + เตือน · กริดว่าง', () => {
  assert.ok(!isInventoryStoreSheet([['Item', 'Project Name', 'JAN']]));
  const r = parseInventoryStoreRows([['a', 'b']]);
  assert.equal(r.stores.length, 0);
  assert.ok(r.warnings.length >= 1);
  assert.equal(parseInventoryStoreRows([]).stores.length, 0);
});

test('ผลรวมบนจอ: ไม่มีค่าสักคลัง = null (ห้าม 0) · คลังที่ยังไม่ผูกหน่วยนับได้', () => {
  const stores = [{ sloc: 'A', scope_kind: 'section', scope_value: 'PD1' }, { sloc: 'B', scope_kind: null, scope_value: null }, { sloc: 'C', scope_kind: null, scope_value: null }];
  const vals = { A: { 1: 10 }, B: { 1: 5 } };
  assert.equal(sumStores(stores, vals, 1), 15);
  assert.equal(sumStores(stores, vals, 2), null);
  assert.deepEqual(unlinkedSummary(stores, vals, 1), { n: 2, amount: 5 });
  assert.ok(storeLinked(stores[0]) && !storeLinked(stores[1]));
});
