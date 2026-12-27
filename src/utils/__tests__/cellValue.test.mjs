import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCell, compareCells } from '../cellValue.js';
import { dateFieldText } from '../thaiDateField.js';

const sorted = (list, dir = 1) => list.map((s) => [s, parseCell(s)]).sort((a, b) => compareCells(a[1], b[1], dir)).map((x) => x[0]);

test('ตัวเลขเรียงตามค่า ไม่ใช่ตัวหนังสือ', () => {
  assert.deepEqual(sorted(['1,200', '90', '-5', '12.5%', '฿3,000.00']), ['-5', '12.5%', '90', '1,200', '฿3,000.00']);
});
test('วันที่เรียงตามเวลา ทั้งแบบ 31/12/68 และ 2 ก.พ. 69', () => {
  assert.deepEqual(sorted(['01/02/69', '31/12/68', '15/01/69 08:30', '15/01/69 07:00']), ['31/12/68', '15/01/69 07:00', '15/01/69 08:30', '01/02/69']);
  assert.deepEqual(sorted(['12 ม.ค. 69', '2 ก.พ. 69', '30 ธ.ค. 68']), ['30 ธ.ค. 68', '12 ม.ค. 69', '2 ก.พ. 69']);
  assert.deepEqual(sorted(['05/11', '28/02', '01/10 14:00']), ['28/02', '01/10 14:00', '05/11']);
});
test('ระยะเวลาเรียงตามนาทีจริง', () => {
  assert.deepEqual(sorted(['4 ชม. 47 น.', '55 น.', '1 วัน', '2 ชม.']), ['55 น.', '2 ชม.', '4 ชม. 47 น.', '1 วัน']);
});
test('ช่องว่างและขีดอยู่ท้ายทั้งสองทิศ', () => {
  assert.deepEqual(sorted(['—', '2', '', '1']), ['1', '2', '—', '']);
  assert.deepEqual(sorted(['—', '2', '1'], -1), ['2', '1', '—']);
});
test('รหัสเรียงธรรมชาติ', () => {
  assert.deepEqual(sorted(['SP-11', 'SP-2', 'LINE 10', 'LINE 9']), ['LINE 9', 'LINE 10', 'SP-2', 'SP-11']);
});
test('ช่องวันที่ไทย', () => {
  assert.equal(dateFieldText('date', '2026-02-02'), '2 ก.พ. 2569');
  assert.equal(dateFieldText('month', '2026-12'), 'ธ.ค. 2569');
  assert.equal(dateFieldText('datetime-local', '2026-12-26T08:05'), '26 ธ.ค. 2569 08:05');
  assert.equal(dateFieldText('date', ''), '-');
});
