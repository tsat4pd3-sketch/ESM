/* 📈 Smart Factory → จอ Std OEE (แบบ OEE 800Ton) — กฎล้วน (06/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { breakdownMin, dieChanges, dtKind, isPinProject, machineStates, partRows, pctTone, shiftFrame, sphOf, timelineMinutes, timelineSegments } from '../stdOee.js';

const T = (hm, d = '2026-12-05') => new Date(`${d}T${hm}:00`).getTime();
const setup = { type: { six_big_loss: 'setup' }, dt_category: 'unplanned' };
const brk = { type: { six_big_loss: 'breakdown' }, dt_category: 'unplanned' };
const plan = { type: { six_big_loss: 'minor_stop' }, dt_category: 'planned' };

test('isPinProject: หมุดเฉพาะ OEE / Energy / Vision', () => {
  assert.equal(isPinProject('oee'), true);
  assert.equal(isPinProject('energy'), true);
  assert.equal(isPinProject('vision'), true);
  assert.equal(isPinProject('workflow'), false);
  assert.equal(isPinProject('tpm'), false);
});

test('dtKind: setup = เปลี่ยนแม่พิมพ์ (แม้ตามแผน) · ตามแผน = break · breakdown = เครื่องเสีย · อื่น = หยุดอื่น', () => {
  assert.equal(dtKind(setup), 'die');
  assert.equal(dtKind({ ...setup, dt_category: 'planned' }), 'die');
  assert.equal(dtKind(plan), 'break');
  assert.equal(dtKind(brk), 'breakdown');
  assert.equal(dtKind({ type: { six_big_loss: 'minor_stop' }, dt_category: 'unplanned' }), 'stop');
  assert.equal(dtKind({}), 'stop');
});

test('shiftFrame: เช้า 08–20 · ดึก 20–08 ของวันถัดไป', () => {
  assert.deepEqual(shiftFrame('2026-12-05', 'day'), { st: T('08:00'), en: T('20:00') });
  assert.deepEqual(shiftFrame('2026-12-05', 'night'), { st: T('20:00'), en: T('08:00', '2026-12-06') });
});

test('timelineSegments: นอกกะ none · พัก break · downtime ทับ · อนาคตไม่วาด', () => {
  const frame = shiftFrame('2026-12-05', 'day');
  const { segs, noTime } = timelineSegments({
    frame, spans: [{ st: T('08:00'), en: T('17:30') }], breaks: [[T('12:00'), T('13:00')]], nowMs: T('18:00'),
    downtimes: [
      { ...brk, started_at: new Date(T('09:00')).toISOString(), ended_at: new Date(T('09:30')).toISOString() },
      { ...setup, started_at: new Date(T('09:20')).toISOString(), ended_at: new Date(T('10:00')).toISOString() },
      { ...brk, duration_min: 15 },                        // ไม่มีเวลาเริ่ม — วางบนแกนไม่ได้
    ],
  });
  assert.equal(noTime, 1);
  assert.deepEqual(segs.map(s => s.kind), ['work', 'breakdown', 'die', 'work', 'break', 'work', 'none']);
  assert.equal(segs.at(-1).e, T('18:00'));                 // ไม่วาดเลยตอนนี้
  const m = timelineMinutes(segs);
  assert.deepEqual(m, { work: 60 + 120 + 270, break: 60, die: 30, breakdown: 30, stop: 0 });
});

test('timelineSegments: กะยังไม่เริ่ม = ไม่มีแถบ', () => {
  assert.deepEqual(timelineSegments({ frame: shiftFrame('2026-12-05', 'night'), nowMs: T('19:00') }).segs, []);
});

test('machineStates: ใบหยุดค้างตรงเครื่อง = stop · ไม่ตรงจุดไหน = unmatched · ไม่มีกะเปิด = idle', () => {
  const points = [{ machine_no: '8B-01' }, { machine_no: 'RB-18' }];
  const open = [{ ...brk, machine_no: '8b 01' }, { ...setup, machine_no: 'DIE OP10' }];
  const r = machineStates({ points, openDowntimes: open, live: true });
  assert.deepEqual(r.points.map(p => [p.state, p.kind]), [['stop', 'breakdown'], ['run', null]]);
  assert.equal(r.unmatched.length, 1);
  assert.deepEqual(r.line, { state: 'stop', kind: 'breakdown' });
  const idle = machineStates({ points, openDowntimes: [], live: false });
  assert.deepEqual(idle.points.map(p => p.state), ['idle', 'idle']);
  assert.equal(idle.line.state, 'idle');
});

test('partRows: เป้า orderPlanQty · ยอดผลิตรวมของเสีย · คู่ RH/LH ยุบเป็นจังหวะ · SPH หักเวลาหยุด', () => {
  const orders = [
    { mat_no: 'A', status: 'confirmed', qty: 100, qty_ok: 100, qty_target: 120, opened_at: new Date(T('08:00')).toISOString(), confirmed_at: new Date(T('10:00')).toISOString() },
    { mat_no: 'B', status: 'confirmed', qty: 100, qty_ok: 100, qty_target: 100, opened_at: new Date(T('08:00')).toISOString(), confirmed_at: new Date(T('10:00')).toISOString() },
    { mat_no: 'C', status: 'cancelled', qty: 50, qty_target: 50 },
  ];
  const defects = [{ qty_ng: 5, prod_orders: { mat_no: 'A' } }];
  const downtimes = [{ ...brk, started_at: new Date(T('09:00')).toISOString(), ended_at: new Date(T('09:30')).toISOString() }];
  const rows = partRows({ orders, defects, ctMap: { A: 20 }, pairOf: (m) => ({ A: 'B', B: 'A' }[m] || null), downtimes, nowMs: T('12:00'), frame: shiftFrame('2026-12-05', 'day') });
  const a = rows.find(r => r.mat === 'A'), b = rows.find(r => r.mat === 'B');
  assert.equal(rows.length, 2);                            // ใบยกเลิกไม่นับ
  assert.equal(a.plan, 120);
  assert.equal(a.produced, 105);
  assert.equal(a.runMin, 90);
  assert.equal(a.strokes + b.strokes, 100);                // 200 ชิ้นคู่ = 100 จังหวะ
  assert.equal(a.sphTarget, 180);
  assert.equal(b.sphTarget, null);                         // ไม่รู้ CT
  const s = sphOf(rows, 90);
  assert.equal(s.strokes, 100);
  assert.deepEqual(s.noCt, b.strokes > 0 ? ['B'] : []);
});

test('sphOf: ไม่มีจังหวะ/เวลาเดิน = null (ห้าม 0)', () => {
  assert.deepEqual(sphOf([], 0), { strokes: 0, actual: null, target: null, noCt: [] });
});

test('dieChanges + breakdownMin: นาทีเต็ม · ใบค้าง = ถึงตอนนี้', () => {
  const dts = [
    { ...setup, started_at: new Date(T('10:00')).toISOString(), duration_min: 25, machine_no: '8B-01' },
    { ...brk, started_at: new Date(T('11:00')).toISOString(), duration_min: null, ended_at: null },
    { ...brk, duration_min: 10 },
  ];
  assert.deepEqual(dieChanges(dts, T('11:30')).map(d => d.min), [25]);
  assert.equal(breakdownMin(dts, T('11:30')), 40);
});

test('pctTone: ไม่มีค่า muted · ไม่มีเป้า text · ถึงเป้า green · ใกล้ amber · ห่าง red', () => {
  assert.equal(pctTone(null, 85), 'muted');
  assert.equal(pctTone(70, null), 'text');
  assert.equal(pctTone(86, 85), 'green');
  assert.equal(pctTone(80, 85), 'amber');
  assert.equal(pctTone(60, 85), 'red');
});
