import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockMonthOf, cellNum, packOf, buildStoreUsageImport, chunkRows } from '../storeUsageImport.js';

test('blockMonthOf — ป้ายรอบจองในไฟล์จริง (ปี พ.ศ. 2 หลัก)', () => {
  assert.equal(blockMonthOf('  จองผ่านระบบ 01 - 07 พ.ย. 69 ( Usage รับเข้าเดือน ธ.ค. 69 ) '), '2026-11');
  assert.equal(blockMonthOf('จองผ่านระบบ 01 - 07 ก.ย. 68 ( Usage รับเข้าเดือน ต.ค. 68 )'), '2025-09');
  assert.equal(blockMonthOf('จองผ่านระบบ 01 - 07 มี.ค. 69'), '2026-03');
  assert.equal(blockMonthOf('จองผ่านระบบ 01 - 07 เม.ษ. 69'), '2026-04');   // สะกดผิดในไฟล์จริง
  assert.equal(blockMonthOf('Stock : Usage'), null);
});

test('cellNum — "-" / ว่าง = null ไม่ใช่ 0', () => {
  assert.equal(cellNum(' 1,170.00 '), 1170);
  assert.equal(cellNum(' -   '), null);
  assert.equal(cellNum(''), null);
  assert.equal(cellNum(0), 0);
  assert.equal(cellNum(-100), -100);
});

test('packOf — "PACK (100 PC)"', () => {
  assert.deepEqual(packOf('PACK (100 PC)'), { factor: 100, base: 'PC' });
  assert.deepEqual(packOf('PC'), { factor: 1, base: 'PC' });
});

const band = (m) => [`จองผ่านระบบ 01 - 07 ${m} ( Usage … )`, '', '', '', '', ''];
const blockHdr = ['Cost Center', 'สั่งซื้อ', 'ยอดเบิก', 'คงเหลือ', 'คงเหลือ', 'หมายเหตุ'];
const STOCK = [
  [''],
  ['Stock : Usage', '', '', '', '', '', '', '', '', '', ...band('ต.ค. 69'), ...band('พ.ย. 69')],
  ['Department', 'Material', 'Material Description', 'BUN', 'Val. Price', 'Crcy', 'Total val.', 'Status', 'MAX', 'MIN', ...blockHdr, ...blockHdr],
  //                                                                         ต.ค.: CC  สั่ง เบิก เหลือ ต้นเดือนหน้า      พ.ย.
  ['JIG Mtn', '70016717', 'CABLE TIE 12"', 'PC', 1.2, 'THB', '', '', 300, 100, '2140562300', 400, '', 100, 500, '', '2140562300', '', 50, 450, 450, ''],
  ['QA', '70016717', 'CABLE TIE 12"', 'PC', 1.3, 'THB', '', '', 100, 20, '2140441000', '', 100, -100, -100, '', '2140441000', '', '', -100, -100, ''],
  ['QA (ซ้ำ)', '70016717', 'CABLE TIE 12"', 'PC', 1.2, 'THB', '', '', 150, 10, '2140441000', '', '', 0, 0, '', '2140441000', 30, '', 0, 30, ''],
  ['PE', '70000001', 'ไม่เคยเคลื่อนไหว', 'EA', 10, 'THB', '', '', 5, 1, '2140450000', '', '', 2, 2, '', '2140450000', '', '', 2, 2, ''],
];
const HUB = [['รายการสินค้า Store Hub'], ['Item', 'Material', 'Material Description', 'BUN', 'หน่วยนับ', 'คงเหลือ'],
  ['1', '70016717', 'CABLE TIE', 'PACK (100 PC)', '1 แพ็ค = 100 ชิ้น', 7], ['2', '70099999', 'ของ Hub ใหม่', 'PC', 'ชิ้น', 15], ['3', '70088888', 'ไม่มียอด', 'PC', 'ชิ้น', '']];
const RULES = [['', 'รายการสั่งซื้อจำกัดจำนวน'], ['', 'Item', 'Material', 'Material Description', 'BUN', 'จำนวนสั่งซื้อจำกัด  ห้ามมีเศษ', 'หมายเหตุ'],
  ['', 1, '70016717', 'CABLE TIE', 'PC', 100, 'สั่งซื้อห้ามมีเศษ']];

test('buildStoreUsageImport — ไฟล์ย่อส่วนตามโครงจริง', () => {
  const r = buildStoreUsageImport({ "Stock Usage Oct'26": STOCK, 'Store Hub': HUB, 'สั่งซื้อจำกัดจำนวน ': RULES, 'ทรัพย์สินส่วนบุคคล': [['x']] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.months, ['2026-10', '2026-11']);
  assert.equal(r.latestMonth, '2026-11');
  assert.deepEqual(r.skippedSheets, ['ทรัพย์สินส่วนบุคคล']);   // ข้อมูลรายคน ไม่นำเข้า

  const jig = r.cc.find(c => c.cc === '2140562300');
  assert.equal(jig.on_hand, 450);                       // ยอดต้นเดือนถัดไปของรอบล่าสุด
  const qa = r.cc.find(c => c.cc === '2140441000');
  assert.equal(qa.on_hand, 0);                          // -100 + 30 = -70 ⇒ ลง 0
  assert.equal(qa.max, 150); assert.equal(qa.min, 20);  // รวมซ้ำ = ค่าที่สูงกว่า
  assert.equal(qa.dept_label, 'QA / QA (ซ้ำ)');
  assert.equal(r.issues.negative.length, 1);
  assert.equal(r.issues.negative[0].value, -70);
  assert.deepEqual(r.issues.merged.map(m => m.cc), ['2140441000']);

  const item = r.items.find(i => i.mat_no === '70016717');
  assert.equal(item.unit_price, 1.2);                   // ใช้ราคาแถวแรก + แจ้งว่าไม่ตรง
  assert.equal(r.issues.priceConflict.length, 1);
  assert.equal(item.pack_qty, 100);
  assert.equal(item.order_rule, 'สั่งซื้อห้ามมีเศษ');

  // ประวัติ: เก็บเดือนที่มีสั่ง/เบิก + เดือนล่าสุด (PE ต.ค. นิ่ง = ไม่เก็บ)
  assert.ok(!r.hist.some(h => h.cc === '2140450000' && h.month === '2026-10'));
  assert.ok(r.hist.some(h => h.cc === '2140450000' && h.month === '2026-11'));
  const qaOct = r.hist.find(h => h.cc === '2140441000' && h.month === '2026-10');
  assert.equal(qaOct.used, 100);
  assert.equal(qaOct.closing, -100);                    // ประวัติเก็บตามไฟล์ ไม่แต่ง

  // Store Hub: แพ็ค → ชิ้น · ของใหม่สร้างทะเบียน · ไม่มียอด = แจ้ง ไม่เดา 0
  assert.deepEqual(r.store.find(s => s.mat_no === '70016717'), { mat_no: '70016717', qty: 700 });
  assert.ok(r.items.some(i => i.mat_no === '70099999'));
  assert.deepEqual(r.issues.hubNoQty.map(x => x.mat_no), ['70088888']);
});

test('buildStoreUsageImport — ไม่มีชีตหลัก = บอกเหตุผล', () => {
  assert.deepEqual(buildStoreUsageImport({ Sheet1: [[]] }), { ok: false, reason: 'no_stock_sheet' });
});

test('chunkRows', () => {
  assert.deepEqual(chunkRows([1, 2, 3], 2), [[1, 2], [3]]);
  assert.deepEqual(chunkRows([], 2), []);
});

test('stockUsageAoa — หัวคอลัมน์ตามไฟล์สโตร์ · ไม่รู้ราคา = ช่องว่างไม่ใช่ 0', async () => {
  const { stockUsageAoa } = await import('../storeUsageImport.js');
  const aoa = stockUsageAoa([
    { dept_label: 'JIG Mtn', mat_no: '70016717', name: 'CABLE TIE', uom: 'PC', unit_price: 1.2, max_qty: 300, min_qty: 100, cost_center: '2140562300', on_hand: 450, status: 'over' },
    { dept_label: null, mat_no: '1', name: 'x', uom: 'EA', unit_price: null, max_qty: null, min_qty: null, cost_center: 'C', on_hand: 2, status: 'normal' },
  ]);
  assert.equal(aoa[0][1], 'Material');
  assert.deepEqual(aoa[1].slice(4, 8), [1.2, 'THB', 540, 'Over']);
  assert.equal(aoa[2][6], '');
});

/* 📋 06/12 ไฟล์ทะเบียน MAX/MIN แบบใหม่ (Drive "Store_usage" · ชีต ms_usage + ms_ordermin) */
const MS_USAGE = [
  ['usage_id', 'section', 'objectname', ' costcenter', 'material', 'material_description', ' bun', ' crcy', ' price', ' total_price', 'min', 'current', 'max', 'last_receive', ' last_issue', 'last_update', ' status'],
  ['ACC-0001', 'ACC', 'Acct Div Plant 4', 2100413600, 70059369, 'POST IT # 683-5', 'PC', 'THB', 49.5, '', 1, '', 2, '', '', '', 'Short'],
  ['ACC-0002', 'ACC', 'Acct Div Plant 4', 2100413600, 70028895, 'กระดาษ A3', 'REA', 'THB', 195, '', 1, '', 5, '', '', '', 'Normal'],
  ['DEL-0001', 'DEL', 'Billing Sec', 2140527100, 70005173, 'แฟ้ม', 'PC', 'THB', 30, '', 1, '', 3, '', '', '', 'Short'],
  ['DEL-0002', 'DEL', 'Billing Sec', 2140527100, 70005173, 'แฟ้ม', 'PC', 'THB', 32, '', 2, '', 2, '', '', '', 'Short'],
  ['X-1', 'X', 'x', '', 70000001, 'ไม่มี CC', 'PC', 'THB', 1, '', 1, '', 2, '', '', '', ''],
];
const MS_ORDERMIN = [
  ['item', 'material', 'material_description', 'bun', 'order_min', 'current', 'remark'],
  ['ordm-001', 70028895, 'กระดาษ A3', 'REA', 5, '', 'สั่งซื้อห้ามมีเศษ'],
  ['ordm-002', 99999999, 'ไม่อยู่ในทะเบียน', 'PC', 10, '', 'x'],
];

test('buildStoreUsageImport — ไฟล์ทะเบียน ms_usage: CC×MAT · ซ้ำรวม MAX/MIN สูงกว่า · current ว่าง = ไม่ส่ง on_hand · status ไม่นำเข้า', () => {
  const r = buildStoreUsageImport({ ms_usage: MS_USAGE, ms_ordermin: MS_ORDERMIN });
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'master');
  assert.equal(r.hasOnHand, false);
  assert.deepEqual(r.hist, []);
  assert.deepEqual(r.store, []);
  assert.equal(r.items.length, 4);
  assert.equal(r.cc.length, 3);                                   // แถวไม่มี CC ข้าม · คู่ซ้ำรวมเหลือ 1
  const dup = r.cc.find(c => c.mat_no === '70005173');
  assert.deepEqual(dup, { cc: '2140527100', mat_no: '70005173', max: 3, min: 2, dept_label: 'DEL' });
  assert.ok(!('on_hand' in dup));                                 // 🔴 ไม่ส่ง = RPC ไม่แตะยอดคงเหลือ (ห้ามเดา 0)
  assert.equal(r.issues.merged.length, 1);
  assert.equal(r.issues.priceConflict[0].kept, 30);
  assert.equal(r.issues.noCc.length, 1);
  const a3 = r.items.find(i => i.mat_no === '70028895');
  assert.equal(a3.pack_qty, 5);
  assert.equal(a3.order_rule, 'สั่งซื้อห้ามมีเศษ');
  assert.equal(a3.uom, 'REA');
  assert.ok(!r.items.some(i => i.mat_no === '99999999'));        // ชีตกติกาไม่สร้างของใหม่
});

test('buildStoreUsageImport — ms_usage มี current: ส่ง on_hand · ติดลบ = 0 + ขึ้นลิสต์', () => {
  const rows = MS_USAGE.slice(0, 3).map((r, i) => (i === 1 ? [...r.slice(0, 11), 4, ...r.slice(12)] : i === 2 ? [...r.slice(0, 11), -2, ...r.slice(12)] : r));
  const r = buildStoreUsageImport({ ms_usage: rows });
  assert.equal(r.hasOnHand, true);
  assert.equal(r.cc.find(c => c.mat_no === '70059369').on_hand, 4);
  assert.equal(r.cc.find(c => c.mat_no === '70028895').on_hand, 0);
  assert.equal(r.issues.negative.length, 1);
});
