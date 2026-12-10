import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUsagePaste, normMat } from '../storeUsage.js';

const known = ['10001234', 'AB-77', '00500'];

test('วางแบบ SAP: Itm · Material · คำอธิบาย · จำนวน · UnE · Plnt — จำนวน = ตัวเลขแรกหลัง MAT', () => {
  const t = 'Itm\tMaterial\tDesc\tQty\tUnE\tPlnt\n1\t10001234\tถุงมือ 2 ชั้น\t1,200\tPC\t2140\n2\tab-77\tเทป\t3\tEA\t2140\n';
  const r = parseUsagePaste(t, known);
  assert.equal(r.qty.get('10001234'), 1200);
  assert.equal(r.qty.get('AB-77'), 3);
  assert.equal(r.skipped, 1);
  assert.deepEqual(r.unknown, []); assert.deepEqual(r.bad, []);
});

test('ไม่ทิ้งเงียบ: MAT นอกใบ · จำนวนอ่านไม่ได้/ติดลบ · MAT ซ้ำรวมจำนวน', () => {
  const t = '99999\tอื่น\t5\n10001234\tx\t-2\nAB-77\t\nAB-77\t4\nab-77\t6\n';
  const r = parseUsagePaste(t, known);
  assert.deepEqual(r.unknown, [{ line: 1, mat: '99999' }]);
  assert.equal(r.bad.length, 2);
  assert.equal(r.qty.get('AB-77'), 10);
  assert.deepEqual(r.dup, ['AB-77']);
  assert.equal(r.qty.has('10001234'), false);
});

test('MAT ตัด 0 นำหน้า (Excel กิน 0) ยังจับคู่ได้ · คืนรหัสตามทะเบียน', () => {
  assert.equal(normMat(' 00500 '), '500');
  const r = parseUsagePaste('500\t7', known);
  assert.equal(r.qty.get('00500'), 7);
});

test('ข้อความว่าง = ไม่มีอะไร', () => {
  const r = parseUsagePaste('', known);
  assert.equal(r.qty.size, 0); assert.equal(r.skipped, 0);
});
