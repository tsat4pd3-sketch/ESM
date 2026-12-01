/* ── Poka-Yoke ต้นแบบมาตรฐาน Daily Checker (2026-12-01 · user เคาะ "ห้ามย้อนวันเลย") ──────────
   ล็อก 2 เรื่อง:
     1. ลงผลได้เฉพาะ "วันทำงาน + กะปัจจุบัน" — ตรรกะต้องตรงกับ DB trigger (20261201b_pokayoke_current_shift_main.sql)
        กะดึกข้ามเที่ยงคืน: 02:00 ของวันที่ 2 = กะดึกของวันที่ 1
     2. ตารางรายเดือน: ช่องว่างใช้ checkDayState ชุดกลาง · กะที่กำลังเดิน/ยังไม่ถึง = ไม่นับขาด
   เวลาเข้าเป็นพารามิเตอร์เสมอ (รอบ "นาฬิกา +400 วัน" ต้องผ่าน) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pokayokeShiftGate, daysOfMonth, buildPokayokeMonthly, pokayokeMonthlyAoa, pokayokeCellText } from '../pokayokeMonthly.js';
import { CHECK_DAY, CHECK_DAY_META } from '../../utils/dailyCheckDay.js';

const at = (s) => new Date(s);   // เวลาเครื่อง (เทสรันในโซนเดียวกับที่ getWorkDate ใช้)

test('กะปัจจุบัน = ลงได้ · วันก่อน/วันหน้า/อีกกะ = ปิดรับ', () => {
  const now = at('2026-12-01T10:00:00');
  assert.equal(pokayokeShiftGate({ date: '2026-12-01', shift: 'day', now }).ok, true);
  assert.equal(pokayokeShiftGate({ date: '2026-11-30', shift: 'day', now }).code, 'past');
  assert.equal(pokayokeShiftGate({ date: '2026-12-02', shift: 'day', now }).code, 'future');
  assert.equal(pokayokeShiftGate({ date: '2026-12-01', shift: 'night', now }).code, 'other_shift');
});

test('กะดึกข้ามเที่ยงคืน — 02:00 วันที่ 2 ยังเป็นกะดึกของวันที่ 1', () => {
  const now = at('2026-12-02T02:00:00');
  assert.equal(pokayokeShiftGate({ date: '2026-12-01', shift: 'night', now }).ok, true);
  assert.equal(pokayokeShiftGate({ date: '2026-12-02', shift: 'night', now }).ok, false);
  assert.equal(pokayokeShiftGate({ date: '2026-12-02', shift: 'day', now }).ok, false);
});

test('ขอบกะ 08:00 / 20:00', () => {
  assert.equal(pokayokeShiftGate({ date: '2026-12-01', shift: 'night', now: at('2026-12-02T07:59:00') }).ok, true);
  assert.equal(pokayokeShiftGate({ date: '2026-12-02', shift: 'day', now: at('2026-12-02T08:00:00') }).ok, true);
  assert.equal(pokayokeShiftGate({ date: '2026-12-02', shift: 'day', now: at('2026-12-02T20:00:00') }).ok, false);
  assert.equal(pokayokeShiftGate({ date: '2026-12-02', shift: 'night', now: at('2026-12-02T20:00:00') }).ok, true);
});

test('daysOfMonth — ก.พ. ปีอธิกสุรทิน / ค่าผิด = []', () => {
  assert.equal(daysOfMonth('2028-02').length, 29);
  assert.equal(daysOfMonth('2026-12').at(-1), '2026-12-31');
  assert.deepEqual(daysOfMonth('xx'), []);
});

const dev = { id: 1, code: 'PY1', name: 'เซนเซอร์', station: 'ST1', is_active: true };
const runsOf = (keys) => ({ days: new Set(keys) });

test('ตารางรายเดือน: ผล/ขาด/ไม่ผลิต/วันหยุด/ยังไม่ถึง — ใช้ checkDayState ชุดกลาง', () => {
  const now = at('2026-12-05T10:00:00');   // กะเช้าวันที่ 5 กำลังเดิน
  const rep = buildPokayokeMonthly({
    month: '2026-12', shift: 'day', devices: [dev],
    checks: [
      { device_id: 1, check_date: '2026-12-01', shift: 'day', result: 'pass' },
      { device_id: 1, check_date: '2026-12-02', shift: 'day', result: 'fail' },
      { device_id: 1, check_date: '2026-12-03', shift: 'night', result: 'pass' },   // คนละกะ — ไม่นับ
    ],
    runs: runsOf(['2026-12-01|day', '2026-12-02|day', '2026-12-03|day']),   // 4 ไม่ผลิต
    isWorkingDay: (d) => d !== '2026-12-04',
    now,
  });
  const st = Object.fromEntries(rep.rows[0].cells.slice(0, 6).map(c => [c.date.slice(8), c.state]));
  assert.equal(st['01'], CHECK_DAY.done);
  assert.equal(st['02'], CHECK_DAY.done);
  assert.equal(st['03'], CHECK_DAY.missed);
  assert.equal(st['04'], CHECK_DAY.off);
  assert.equal(st['05'], CHECK_DAY.future);   // กะที่กำลังเดิน = ยังไม่ตัดสิน
  assert.equal(st['06'], CHECK_DAY.future);
  assert.equal(rep.failN, 1);
  assert.equal(rep.sum.pct, 67);              // 2 ÷ (2 + ขาด 1)
});

test('อ่านการเปิดกะไม่ได้ = "?" ไม่ใช่ "ขาด" (ห้ามเดา)', () => {
  const rep = buildPokayokeMonthly({ month: '2026-12', shift: 'day', devices: [dev], checks: [], runs: { days: null },
    now: at('2026-12-03T10:00:00') });
  assert.equal(rep.rows[0].cells[0].state, CHECK_DAY.unknown);
  assert.equal(rep.sum.missed, 0);
});

test('กะดึกของวันนี้ยังไม่เริ่ม (ตอนกะเช้า) = ยังไม่ตัดสิน', () => {
  const rep = buildPokayokeMonthly({ month: '2026-12', shift: 'night', devices: [dev], checks: [],
    runs: runsOf(['2026-12-03|night']), now: at('2026-12-03T10:00:00') });
  assert.equal(rep.rows[0].cells[2].state, CHECK_DAY.future);
});

test('Excel: แถวแรก = หัวตาราง · ช่องผล ✓/✗ · ช่องว่างใช้ mark ของ CHECK_DAY_META', () => {
  const rep = buildPokayokeMonthly({ month: '2026-12', shift: 'day', devices: [dev],
    checks: [{ device_id: 1, check_date: '2026-12-01', shift: 'day', result: 'fail' }],
    runs: runsOf(['2026-12-01|day', '2026-12-02|day']), now: at('2026-12-03T10:00:00') });
  const aoa = pokayokeMonthlyAoa(rep, s => CHECK_DAY_META[s]);
  assert.equal(aoa[0][0], 'รหัส');
  assert.equal(aoa[1][3], '✗');
  assert.equal(aoa[1][4], CHECK_DAY_META.missed.mark);
  assert.equal(pokayokeCellText({ state: CHECK_DAY.done, check: { result: 'pass' } }), '✓');
});
