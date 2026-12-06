/* ⚡ CFO บิลค่าไฟ Scope 2 — กฎล้วน (05/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { normCa, monthOf, dayOf, numOf, checkBill, ocrToForm, parseImport, billToCells, sumByActivity, BILL_COLS } from '../elecBill.js';

test('normCa ตัดช่องว่าง/ขีด/จุด · ว่าง = null', () => {
  assert.equal(normCa(' 0200-1234 567 '), '02001234567');
  assert.equal(normCa(''), null);
  assert.equal(normCa(null), null);
});

test('monthOf: ค.ศ./พ.ศ./serial Excel · ผิดรูป = null', () => {
  assert.equal(monthOf('2026-3'), '2026-03-01');
  assert.equal(monthOf('2569-11'), '2026-11-01');
  assert.equal(monthOf('2026-10-15'), '2026-10-01');
  assert.equal(monthOf(46023), '2026-01-01');   // serial Excel ของ 2026-01-01
  assert.equal(monthOf('2026-13'), null);
  assert.equal(monthOf('ต.ค. 69'), null);
  assert.equal(monthOf(''), null);
});

test('dayOf: พ.ศ. → ค.ศ. · วันไม่มีจริง = null', () => {
  assert.equal(dayOf('2569-02-28'), '2026-02-28');
  assert.equal(dayOf('2026-02-30'), null);
  assert.equal(dayOf(46081), '2026-02-28');
  assert.equal(dayOf(''), null);
});

test('numOf: จุลภาคได้ · ว่าง = null · ไม่ใช่ตัวเลข = NaN (ห้ามเดา 0)', () => {
  assert.equal(numOf('1,234.5'), 1234.5);
  assert.equal(numOf(''), null);
  assert.ok(Number.isNaN(numOf('abc')));
});

test('checkBill: บังคับ CA/เดือน/kWh · Ft ติดลบได้ · ช่องอื่นติดลบไม่ได้', () => {
  assert.equal(checkBill({ ca_no: '', month: '2026-01', kwh: '1' }).error, 'ไม่มีเลขผู้ใช้ไฟ (CA)');
  assert.match(checkBill({ ca_no: '1', month: 'x', kwh: '1' }).error, /เดือน/);
  assert.match(checkBill({ ca_no: '1', month: '2026-01', kwh: '' }).error, /ใส่ หน่วยรวม/);
  assert.match(checkBill({ ca_no: '1', month: '2026-01', kwh: '-5' }).error, /ติดลบ/);
  const ok = checkBill({ ca_no: '1', month: '2026-01', kwh: '1000', ft_rate: '-0.1532' });
  assert.equal(ok.error, undefined);
  assert.equal(ok.row.ft_rate, -0.1532);
  assert.equal(ok.row.amount, null);
  assert.match(checkBill({ ca_no: '1', month: '2026-01', kwh: '1', period_start: '2026-02-01', period_end: '2026-01-01' }).error, /ก่อนวันเริ่ม/);
});

test('checkBill: On+Off Peak ไม่เท่าหน่วยรวม = เตือน (ไม่บล็อก)', () => {
  const r = checkBill({ ca_no: '1', month: '2026-01', kwh: '1000', kwh_on_peak: '400', kwh_off_peak: '500' });
  assert.equal(r.error, undefined);
  assert.match(r.warn, /ไม่เท่า/);
  assert.equal(checkBill({ ca_no: '1', month: '2026-01', kwh: '900', kwh_on_peak: '400', kwh_off_peak: '500' }).warn, null);
});

const meters = [{ id: 7, ca_no: '020012345', activity_id: 34 }, { id: 8, ca_no: '020099999', activity_id: 34 }, { id: 9, ca_no: '555', activity_id: null }];

test('ocrToForm: จับมิเตอร์ด้วย CA · อ่านไม่ได้ = ว่าง (ไม่ใช่ 0) · เดือนหาย = ใช้เดือนที่เลือก + บอก', () => {
  const r = ocrToForm({ is_bill: true, ca_no: '0200-12345', bill_month: '2569-10', kwh: 45210, ft_rate: null, notes: null }, { meters, fallbackMonth: '2026-12-01' });
  assert.equal(r.meter.id, 7);
  assert.equal(r.value.month, '2026-10');
  assert.equal(r.value.kwh, '45210');
  assert.equal(r.value.ft_rate, '');
  assert.deepEqual(r.notes, []);
  const r2 = ocrToForm({ is_bill: true, ca_no: '111', bill_month: null, kwh: null }, { meters, fallbackMonth: '2026-12-01' });
  assert.equal(r2.meter, null);
  assert.equal(r2.value.month, '2026-12');
  assert.equal(r2.notes.length, 3);
  assert.equal(ocrToForm({ is_bill: false }, { meters }).value, null);
});

test('parseImport: จับหัวด้วยชื่อ · CA ไม่อยู่ทะเบียน/ซ้ำในไฟล์ = error รายแถว · แถวว่างข้าม', () => {
  const head = BILL_COLS.map(c => c.head);
  const blank = () => head.map(() => '');
  const row = (ca, m, k) => { const r = blank(); r[0] = ca; r[1] = m; r[2] = k; return r; };
  const { rows, errors } = parseImport([
    ['CFO บิลค่าไฟ'], head,
    row('020012345', '2026-01', '1,000'),
    blank(),
    row('999', '2026-01', '5'),
    row('020012345', '2026-01', '7'),
    row('020099999', '2569-02', 'x'),
  ], meters);
  assert.equal(rows.length, 1);
  assert.deepEqual({ meter_id: rows[0].meter_id, month: rows[0].month, kwh: rows[0].kwh, source: rows[0].source }, { meter_id: 7, month: '2026-01-01', kwh: 1000, source: 'IMPORT' });
  assert.equal(rows[0].ca_no, undefined);
  assert.equal(errors.length, 3);
  assert.match(errors[0], /^แถว 5: CA 999/);
  assert.match(errors[1], /ซ้ำในไฟล์/);
  assert.match(errors[2], /ไม่ใช่ตัวเลข/);
  assert.match(parseImport([['a', 'b']], meters).errors[0], /ไม่พบหัวคอลัมน์/);
});

test('ส่งออกแล้วนำเข้ากลับได้ค่าเดิม (round trip)', () => {
  const bill = { meter_id: 8, month: '2026-03-01', kwh: 1200.5, kwh_on_peak: null, kwh_off_peak: null, kw_demand: 300, ft_rate: -0.15, amount: 5400, period_start: '2026-02-20', period_end: '2026-03-19', invoice_no: 'INV1', remark: null };
  const cells = billToCells(bill, meters[1]);
  const { rows, errors } = parseImport([BILL_COLS.map(c => c.head), cells], meters);
  assert.deepEqual(errors, []);
  const { source: _s, ...back } = rows[0];
  assert.deepEqual(back, bill);
});

test('sumByActivity: รวม kWh ต่อกิจกรรม · มิเตอร์ไม่ผูกกิจกรรม = ข้าม · แก้หลังลง = ยังไม่ลง', () => {
  const s = sumByActivity([
    { meter_id: 7, kwh: '100', posted_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' },
    { meter_id: 8, kwh: 50, posted_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' },
    { meter_id: 9, kwh: 999, posted_at: null },
  ], meters);
  assert.deepEqual(s.get(34), { kwh: 150, n: 2, posted: true });
  assert.equal(s.has(null), false);
  const s2 = sumByActivity([{ meter_id: 7, kwh: 1, posted_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z' }], meters);
  assert.equal(s2.get(34).posted, false);
});
