import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normMat, parseGridPaste, putGridQty, resolveGrid } from '../storeUsage.js';

const known = ['10001234', 'AB-77', '00500'];
const items = known.map((mat_no, i) => ({ id: `i${i}`, mat_no }));

test('วางแบบ SAP: Itm · Material · จำนวน · UnE · Plnt — จำนวน = คอลัมน์ที่หัวเขียนว่า Qty', () => {
  const r = parseGridPaste('Itm\tMaterial\tDesc\tQty\tUnE\tPlnt\n1\t10001234\tถุงมือ 2 ชั้น\t1,200\tPC\t2140\n2\tab-77\tเทป\t3\tEA\t2140\n', 'mat', known);
  assert.deepEqual(r.rows, [{ mat: '10001234', qty: '1200' }, { mat: 'ab-77', qty: '3' }]);
  assert.equal(r.header, 1);
  assert.deepEqual(r.qtyCols.map(c => c.label), ['Qty', 'Plnt']);
});

test('ไม่มีหัวตาราง = ตัวเลขคอลัมน์แรกหลัง MAT · เลือกคอลัมน์จำนวนเองได้ (ไฟล์มีราคาคั่น)', () => {
  const t = '10001234\tถุงมือ\t18.5\t12\nAB-77\tเทป\t40\t3';
  assert.deepEqual(parseGridPaste(t, 'mat', known).rows.map(r => r.qty), ['18.5', '40']);
  const r = parseGridPaste(t, 'mat', known, 3);
  assert.deepEqual(r.rows.map(x => x.qty), ['12', '3']);
  assert.deepEqual(r.qtyCols.map(c => c.i), [2, 3]);
});

test('แถวไม่มีจำนวน / 0 / แถวรวมยอด = ข้ามพร้อมนับ · MAT ไม่รู้จัก + จำนวนอ่านไม่ได้ = ยังอยู่ในตาราง', () => {
  const r = parseGridPaste('10001234\tx\t0\nAB-77\tx\t\n\tรวม\t9\n99999\tx\t5\n00500\tx\tห้า', 'mat', known);
  assert.equal(r.noQty, 3);
  assert.deepEqual(r.rows, [{ mat: '99999', qty: '5' }, { mat: '00500', qty: 'ห้า' }]);
});

test('ไม่มี MAT ไหนอยู่ในรายการเลย = ใช้คอลัมน์ที่หน้าตาเป็นรหัส ไม่ใช่เลขลำดับ', () => {
  assert.deepEqual(parseGridPaste('1\t30009999\t4\n2\t30009998\t6', 'mat', known).rows, [{ mat: '30009999', qty: '4' }, { mat: '30009998', qty: '6' }]);
});

test('วางคอลัมน์เดียว = ลงช่องนั้นตรงแถว (บรรทัดว่างคงไว้)', () => {
  assert.deepEqual(parseGridPaste('5\n\n7\n', 'qty', known).rows, [{ qty: '5' }, { qty: '' }, { qty: '7' }]);
  assert.deepEqual(parseGridPaste('Material\nAB-77\n', 'mat', known).rows, [{ mat: 'AB-77' }]);
});

test('เซลล์ที่ขึ้นบรรทัดใหม่ในตัวไม่ทำแถวแตก', () => {
  assert.deepEqual(parseGridPaste('10001234\t"ถุงมือ\nเบอร์ 9"\t4\nAB-77\t2"\t5', 'mat', known).rows.map(r => r.qty), ['4', '5']);
});

test('resolveGrid: MAT ตัด 0 นำหน้า · ซ้ำ = รวม · แถวที่ใช้ไม่ได้นับเป็น bad', () => {
  assert.equal(normMat(' 00500 '), '500');
  const r = resolveGrid([{ mat: '500', qty: '7' }, { mat: '0500', qty: '3' }, { mat: '777', qty: '1' }, { mat: '888', qty: '1' }, { mat: 'AB-77', qty: '-2' }, { mat: 'AB-77', qty: '' }, { mat: '', qty: '4' }, { mat: '', qty: '' }, { mat: '10001234', qty: '0' }],
    items, [{ id: 'z', mat_no: '777' }]);
  assert.deepEqual(r.rows.map(x => x.state), ['ok', 'ok', 'not_dept', 'unknown', 'bad_qty', 'no_qty', 'no_mat', 'empty', 'zero']);
  assert.equal(r.qty.get('i2'), '10'); assert.equal(r.rows[1].dupOf, 1); assert.equal(r.bad, 5);
  assert.equal(resolveGrid([{ mat: '777', qty: '1' }], items, null).rows[0].state, 'wait');
});

test('putGridQty: แก้แถวเดิม · ยุบซ้ำ · ว่าง = เอาออก · ใหม่ = ลงแถวว่างแรก', () => {
  const g = [{ mat: 'AB-77', qty: '1' }, { mat: 'ab-77', qty: '2' }, { mat: '', qty: '' }];
  assert.deepEqual(putGridQty(g, 'AB-77', '9'), [{ mat: 'AB-77', qty: '9' }, { mat: '', qty: '' }]);
  assert.deepEqual(putGridQty(g, 'AB-77', ''), [{ mat: '', qty: '' }]);
  assert.deepEqual(putGridQty(g, '00500', '4')[2], { mat: '00500', qty: '4' });
});
