/* 💰 100P & CR — ตัวแกะไฟล์สรุป 3 ชีท · สรุปรายเดือน · ส่งออกแล้วนำเข้ากลับได้ (06/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MONTH_HEAD, buildExport, matchKey, monthNo, parseWorkbook, p100PlantDef, planImport, salesByMonth, savingRows, sheetKind, summarize } from '../p100.js';

const M = (vals) => MONTH_HEAD.map((_, i) => (i in vals ? vals[i] : ''));
const SHEET_100P = [
  ['', 'Master List 100P Project Improvement Plan 2026'], [],
  ['', 'Item', 'Project Name', 'Material', 'Material Name', 'Responsibility', 'Action Plan', 'Implement Detail', ...MONTH_HEAD, 'Total Actual Cost Saving (THB)', 'Regjst'],
  ['', 1, 'Productivity up', '', '', '', '', '', ...M({ 1: 300 }), 300],
  ['', '1.1', 'Increase SPH 800T', 10057225, 'EXT RR FLR', 'PD1', 'FEB', 'Revise base qty', ...M({ 0: 0, 1: 100, 2: 50 }), 150, 'Done'],
  ['', '1.1', 'Increase JPH Apron', 10098810, '', 'K.Kwanpon', 'Jan.', 'Improve line', ...M({}), '', ''],
  ['', 2, 'Reduce Cycle time', '', '', '', '', '', ...M({}), 0],
  ['', 2.1, 'Costing lot size', 10093475, 'REINF', 'PC', 'June', 'Revise lot', ...M({ 5: 200 }), 200, 'Done'],
  ['', '2.10', 'Hydro setup', 10100335, 'REINF ASY', 'PD3', 'FEB', 'Hydro', ...M({ 1: 1.5 }), 1.5, 'Done'],
  [], ['', 'TOTAL AMOUNT', '', '', '', '', '', '', ...M({ 1: 101.5, 2: 50, 5: 200 }), 351.5],
];
const SHEET_CR = [
  ['Master List CR (ภายใน) Project Improvement Plan 2026'], [], [], [], [],
  ['Item', 'Project Name', 'Type', 'Responsibility', 'Department', 'Action Plan', 'Actual Status (%)', 'Implement Detail', 'Target ', ...MONTH_HEAD, 'Actual', 'Remark'],
  ['', '', '', '', '', '', '', '', '(Cost Saving)', ...M({}), 'Cost Saving'],
  [1, 'Change locating pins', 'IMPROVE', 'Narongsak', 'JIG MTN', 'Jan', 1, 'reuse pins', 82209.6, ...M({ 0: 82209.6 }), 82209.6, ''],
  [8, 'Cleaning Spark arrester', 'IMPROVE', 'Somwang', 'MTN', 'Mar', 0.82, 'self clean', 1625481, ...M({ 2: 1000, 10: 1000 }), 2000, 'x'],
  ['', 'TOTAL AMOUNT', '', '', '', '', '', '', 1707690.6, ...M({ 0: 82209.6, 2: 1000, 10: 1000 }), 84209.6],
];
const SHEET_SUM = [
  ['RegionII FY2026'], ['100P'],
  ['TSAT-P4', 'Item', ...MONTH_HEAD, 'Total', '', 'L', 'J'],
  ['100P', 'Sales from Product', ...M({ 0: 10000, 1: 20000, 2: 10000, 5: 10000 }), 50000],
  ['', 'Target 1% for Sales', ...M({ 0: 100, 1: 200 }), 300],
  [], ['Cost Reduction'],
  ['TSAT-P4', 'Item', ...MONTH_HEAD, 'Total'],
  ['Cost Reduction', 'Sales from Product', ...M({ 0: 10000 }), 10000],
  ['', 'CR PUR', ...M({ 0: 50, 1: 60 }), 110],
];
const BOOK = [{ name: '100P&CR', rows: SHEET_SUM }, { name: 'TSAT-P4', rows: SHEET_100P }, { name: 'CR ภายใน', rows: SHEET_CR }];

test('monthNo: Jan. · FEB · June · 6 · อ่านไม่ออก = null', () => {
  assert.equal(monthNo('Jan.'), 1);
  assert.equal(monthNo('FEB'), 2);
  assert.equal(monthNo('June'), 6);
  assert.equal(monthNo(6), 6);
  assert.equal(monthNo('-'), null);
});

test('sheetKind: แยก 3 ชีทจากหัวคอลัมน์ · ชีทอื่น = null', () => {
  assert.equal(sheetKind(SHEET_100P), '100P');
  assert.equal(sheetKind(SHEET_CR), 'CR');
  assert.equal(sheetKind(SHEET_SUM), 'summary');
  assert.equal(sheetKind([['a', 'b']]), null);
});

test('parseWorkbook: หมวด 100P · Item ซ้ำได้ · 2.10 ไม่กลายเป็น 2.1 · ข้ามแถว TOTAL/หัวรอง · ยอดขาย + CR PUR', () => {
  const r = parseWorkbook(BOOK);
  const p = r.projects.filter(x => x.kind === '100P');
  assert.equal(p.length, 4);
  assert.deepEqual(p.map(x => x.item_no), ['1.1', '1.1', '2.1', '2.10']);
  assert.deepEqual(p.map(x => x.grp_no), ['1', '1', '2', '2']);
  assert.equal(p[0].grp_name, 'Productivity up');
  assert.equal(p[0].material, '10057225');
  assert.equal(p[0].plan_month, 2);
  assert.equal(p[0].registered, true);
  assert.equal(p[1].registered, false);
  assert.equal(p[0].months[1], 100);
  assert.equal(p[0].months[0], 0);
  assert.equal(p[0].months[3], null);
  const cr = r.projects.filter(x => x.kind === 'CR');
  assert.equal(cr.length, 2);
  assert.equal(cr[1].target, 1625481);
  assert.equal(cr[1].progress, 0.82);
  assert.equal(cr[1].department, 'MTN');
  assert.deepEqual(cr.map(x => x.sort_no), [1, 2]);
  assert.equal(r.sales[0], 10000);
  assert.equal(r.sales[3], null);
  assert.equal(r.crPur[1], 60);
});

test('planImport: จับคู่ด้วย ชนิด+Item+MAT+ชื่อ · Item ซ้ำต่าง MAT = คนละโปรเจค · ที่ไม่อยู่ในไฟล์ไม่แตะ', () => {
  const { projects } = parseWorkbook(BOOK);
  const existing = [
    { id: 7, kind: '100P', item_no: '1.1', material: '10057225', name: 'increase  SPH 800T' },
    { id: 9, kind: 'CR', item_no: '99', material: null, name: 'old one' },
  ];
  const plan = planImport(projects, existing);
  assert.equal(plan.update.length, 1);
  assert.equal(plan.update[0].id, 7);
  assert.equal(plan.insert.length, projects.length - 1);
  assert.equal(plan.untouched, 1);
  assert.notEqual(matchKey(projects[0]), matchKey(projects[1]));
});

test('savingRows: ว่าง/0 ไม่มีแถว', () => {
  assert.deepEqual(savingRows(5, [0, 100, null, 2.5]), [{ project_id: 5, month: 2, amount: 100 }, { project_id: 5, month: 4, amount: 2.5 }]);
});

test('summarize: % = ยอดลด ÷ ยอดขาย · ทั้งปีนับเฉพาะเดือนที่มียอดขาย · ยอดล่วงหน้าแยก · ไม่มียอดขาย = null', () => {
  const projects = [{ id: 1, kind: '100P' }, { id: 2, kind: 'CR' }];
  const savings = [{ project_id: 1, month: 1, amount: 100 }, { project_id: 1, month: 2, amount: 300 }, { project_id: 2, month: 1, amount: 50 }, { project_id: 2, month: 11, amount: 999 }];
  const months = [{ month: 1, sales: 10000, cr_pur: 25 }, { month: 2, sales: 20000, cr_pur: null }];
  const { rows, total, ahead } = summarize({ months, projects, savings });
  assert.equal(rows[0].pct100, 1);
  assert.equal(rows[0].crSum, 75);
  assert.equal(rows[0].pctCr, 0.75);
  assert.equal(rows[1].pctCr, 0);            // มียอดขายแต่ไม่มี CR = 0% (ไม่ใช่ null)
  assert.equal(rows[2].pct100, null);        // ไม่มียอดขาย = null
  assert.equal(total.p100, 400);
  assert.equal(total.sales, 30000);
  assert.ok(Math.abs(total.pct100 - 400 / 300) < 1e-9);   // รวม ÷ รวม (เฉลี่ย % รายเดือนจะได้ 1.25)
  assert.equal(total.crIn, 50);              // พ.ย. ไม่มียอดขาย = ไม่นับ
  assert.equal(ahead.crIn, 999);
  assert.deepEqual(ahead.months, [11]);
  assert.equal(summarize({}).total.pct100, null);
  /* 🔗 08/12 ยอดรวม 100P + CR = ตัวตั้งของ KPI p100_pct · ทั้งปีนับเฉพาะเดือนที่มียอดขาย */
  assert.equal(rows[0].all, 175);
  assert.ok(Math.abs(rows[0].pctAll - 1.75) < 1e-9);
  assert.equal(total.all, 475);
  assert.ok(Math.abs(total.pctAll - 475 / 300) < 1e-9);
});

test('p100PlantDef: นิยาม KPI ทั้งโรงงาน สูตร p100_pct (active) · ไม่มี = null (ห้ามเดาเป้า 1%)', () => {
  const d = { scope_kind: 'plant', provider: 'formula', provider_config: { formula: 'p100_pct' }, is_active: true, target_value: 1 };
  assert.equal(p100PlantDef([]), null);
  assert.equal(p100PlantDef([{ ...d, scope_kind: 'section' }]), null);
  assert.equal(p100PlantDef([{ ...d, is_active: false }]), null);
  assert.equal(p100PlantDef([{ ...d, provider_config: { formula: 'rm_pct' } }]), null);
  assert.equal(p100PlantDef([{ ...d, provider_config: '{"formula":"p100_pct"}' }])?.target_value, 1);
  assert.equal(p100PlantDef([d]), d);
});

test('buildExport → parseWorkbook: ส่งออกแล้วนำเข้ากลับได้ครบ (โปรเจค · เดือน · ยอดขาย · CR PUR)', () => {
  const src = parseWorkbook(BOOK);
  let id = 1;
  const projects = src.projects.map(p => ({ ...p, id: id++ }));
  const savings = projects.flatMap(p => savingRows(p.id, p.months));
  const months = src.sales.map((v, i) => ({ month: i + 1, sales: v, cr_pur: src.crPur[i] }));
  const out = buildExport({ year: 2026, projects, savings, months, pass: (v) => (v == null ? '' : v >= 1 ? 'J' : 'L') });
  assert.deepEqual(out.map(x => x.name), ['100P&CR', 'TSAT-P4', 'CR ภายใน']);
  const back = parseWorkbook(out.map(x => ({ name: x.name, rows: x.aoa })));
  assert.equal(back.projects.length, projects.length);
  for (let i = 0; i < projects.length; i++) {
    const a = projects[i], b = back.projects[i];
    assert.equal(matchKey(a), matchKey(b));
    assert.deepEqual(b.months.map(v => v || null), a.months.map(v => v || null));
    assert.equal(b.grp_name, a.grp_name);
    assert.equal(b.registered, a.registered);
  }
  assert.deepEqual(back.sales, src.sales);
  assert.deepEqual(back.crPur, src.crPur);
  /* Status มีแถวเดียว = ยอดรวม 100P + CR (เป้า KPI ทั้งโรงงาน) */
  const status = out[0].aoa.filter(r => r[1] === 'Status');
  assert.equal(status.length, 1);
  const pct = out[0].aoa.filter(r => r[1] === '%');
  assert.equal(status[0][2], pct[2][2] >= 1 ? 'J' : 'L');
});

/* 🔗 08/12 single source — ยอดขายมาจาก KPI ตัวเลขฐาน (sale_product · ทั้งโรงงาน) เท่านั้น */
test('salesByMonth: ยอดขาย = KPI · CR PUR/หมายเหตุ = act01_month · KPI อ่านไม่ได้ = null (ไม่ถอยไปค่าเก่า)', () => {
  const act = [{ month: 1, sales: 999, cr_pur: 10, remark: 'x' }, { month: 3, cr_pur: 5 }];
  const kpi = [{ month: 1, value: '100' }, { month: 2, value: 200 }];
  const r = salesByMonth(act, kpi);
  assert.deepEqual(r.map(x => [x.month, x.sales, x.cr_pur]), [[1, 100, 10], [2, 200, null], [3, null, 5]]);
  assert.equal(r[0].remark, 'x');
  assert.deepEqual(salesByMonth(act, null).map(x => x.sales), [null, null]);
});
