/* 📸 `close_input_snapshot` — input ตอนปิดกะที่ย้อนหลังหาไม่ได้ (oee.js §snapshot · 2026-12-01)
   ที่มา: 01/12 แก้ %P ของ 7 กะที่ปิดก่อน deploy แล้วพบว่าคิด %A ย้อนหลังให้ตรงของเดิมไม่ได้เลย
          (A ที่คิดใหม่ ≠ A ที่ประทับ ทั้ง 6 ใบ) เพราะ input บนฟอร์มปิดกะไม่ได้ถูกเก็บ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOSE_INPUT_SNAPSHOT_V, makeCloseInputSnapshot, readCloseInputs, computeSessionOee,
} from '../oee.js';

test('ไม่มีอะไรให้ตรึง = null (ไม่เขียนออบเจกต์ว่างให้รก)', () => {
  assert.equal(makeCloseInputSnapshot(), null);
  assert.equal(makeCloseInputSnapshot({ machineCount: 0, matTimeOverride: {} }), null);
});

test('เก็บ input ไม่ใช่ผลลัพธ์ + อ่านกลับได้', () => {
  const snap = makeCloseInputSnapshot({
    machineCount: 4,
    lineFlow: { flow_mode: 'parallel_machine', parallel_stations: 4, name: 'X' },
    affectsLanes: { 'SW-10': 4 },
    matTimeOverride: { '123': { start: '08:00', end: '12:00' } },
  });
  assert.equal(snap.v, CLOSE_INPUT_SNAPSHOT_V);
  assert.equal(snap.machine_count, 4);
  // line_flow เก็บเฉพาะ 2 ช่องที่สูตรใช้ — ไม่ลากทั้งแถวทะเบียนมาเก็บ
  assert.deepEqual(snap.line_flow, { flow_mode: 'parallel_machine', parallel_stations: 4 });
  assert.deepEqual(readCloseInputs({ close_input_snapshot: snap }).affects_lanes, { 'SW-10': 4 });
});

test('เวอร์ชันที่ไม่รู้จัก / ของพัง = null (ถอยไปของสด ห้ามโยน)', () => {
  assert.equal(readCloseInputs({ close_input_snapshot: { v: 999, machine_count: 9 } }), null);
  assert.equal(readCloseInputs({ close_input_snapshot: [1, 2] }), null);
  assert.equal(readCloseInputs({}), null);
  assert.equal(readCloseInputs(null), null);
});

/* ── สูตรจริง: ไลน์เครื่องขนาน 4 เลน หยุด 1 เครื่อง 60 นาที ⇒ หักจากฐานเวลา 60/4 = 15 นาที ── */
const baseSession = {
  id: 's1', line_name: 'L', work_date: '2026-11-24', shift: 'day',
  start_time: '08:00:00', end_time: '17:30:00',
};
/* ⏱️ เวลาในเทสเป็น UTC ล้วน และกรอบกะถูกสร้างจาก `work_date + start_time` ด้วยเวลาเครื่อง
   ⇒ ตัวรันเทสอยู่ UTC ⇒ ใบ/ใบหยุดต้องอยู่ในช่วง 08:00–17:30 UTC ไม่งั้นหลุดกรอบแล้วไม่ถูกหัก */
const orders = [{ id: 'o1', mat_no: 'M1', status: 'carry_over', qty: 200, qty_ok: 100, qty_actual: 100,
  opened_at: '2026-11-24T08:10:00Z', confirmed_at: null }];
const downtimes = [{ id: 'd1', session_id: 's1', machine_no: 'SW-10', duration_min: 60,
  started_at: '2026-11-24T09:00:00Z', dr_downtime_types: { name_th: 'เสีย', category: 'breakdown' } }];
const products = [{ mat_no: 'M1', cycle_time_sec: 60 }];
const run = (session, extra = {}) => computeSessionOee({
  session, orders, downtimes, defects: [], products, kanbanStds: [], breakPolicies: [],
  lineFlow: { flow_mode: 'parallel_machine', parallel_stations: 4 }, machineCount: 4,
  endTime: '17:30', ...extra,
});

test('🔴 ทะเบียนเลน/flow: snapshot ชนะค่าที่ส่งมา (เพิ่มเครื่องปีหน้า เลขกะเก่าต้องไม่ขยับ)', () => {
  const live = run(baseSession);
  // ใบเดียวกันแต่ตรึงไว้ว่า "ตอนนั้นมีเลนเดียว" ⇒ downtime ไม่ถูกหารเลน ⇒ ฐานเวลาน้อยกว่า
  const frozen = run({
    ...baseSession,
    close_input_snapshot: makeCloseInputSnapshot({ machineCount: 1, lineFlow: { flow_mode: 'one_piece_flow' } }),
  });
  /* หยุดนอกแผนหักที่ "เวลาเดินเครื่อง" (runMin) ไม่ใช่ฐานเวลา (netAvail = กะ − พัก − หยุดตามแผน)
     4 เลน ⇒ หัก 60/4 = 15 น. · ตรึงไว้ 1 เลน ⇒ หักเต็ม 60 น. */
  assert.equal(live.runMin - frozen.runMin, 45,
    `snapshot ต้องชนะทะเบียนสด (live ${live.runMin} · frozen ${frozen.runMin})`);
});

test('🔴 ไม่มี snapshot = ผลเท่าเดิมเป๊ะ (กะเก่าทั้งหมดห้ามขยับ)', () => {
  const a = run(baseSession);
  const b = run({ ...baseSession, close_input_snapshot: null });
  assert.deepEqual(
    { A: a.A, P: a.P, netAvail: a.netAvail, runMin: a.runMin },
    { A: b.A, P: b.P, netAvail: b.netAvail, runMin: b.runMin });
});

test('🔴 ของที่คนกรอก: ผู้เรียกที่ส่งมาชนะ snapshot (ปิดใหม่หลังถูกตีกลับ ต้องใช้คำตัดสินรอบใหม่)', () => {
  const session = {
    ...baseSession,
    close_input_snapshot: makeCloseInputSnapshot({
      machineCount: 4, carryQtyActual: { o1: 55 },
    }),
  };
  const fromSnap = run(session);                              // ไม่ส่ง = ใช้ของใน snapshot
  const fromForm = run(session, { carryQtyActual: { o1: 77 } });   // ส่งมา = ของรอบนี้ชนะ
  assert.equal(fromSnap.totalProduced, 55, 'ไม่ส่งมา = ใช้ยอดที่ตรึงไว้ใน snapshot');
  assert.equal(fromForm.totalProduced, 77, 'ส่งมา = ยอดของรอบนี้ชนะ');
});

test('computeSessionOee คืน closeInputSnapshot ของรอบนี้ ให้จอ stamp กลับได้', () => {
  const R = run(baseSession, { matTimeOverride: { M1: { start: '08:00' } } });
  assert.equal(R.closeInputSnapshot.v, CLOSE_INPUT_SNAPSHOT_V);
  assert.equal(R.closeInputSnapshot.machine_count, 4);
  assert.deepEqual(R.closeInputSnapshot.mat_time_override, { M1: { start: '08:00' } });
});

/* ── 🛡️ ด่าน: ทุกจุดที่ stamp `break_snapshot` ต้อง stamp `close_input_snapshot` ด้วย ──────────
   (เป็นกฎ "ต้องมีคู่กัน" จึงเขียนที่นี่ ไม่ใช่ใน regressionGuards ซึ่งเป็นตัวจับ "รูปแบบต้องห้าม")
   เหตุ: ตรึงนโยบายพัก/CT ไว้แล้วแต่ไม่ตรึง input ของคนปิดกะ = ยังคิด %A ย้อนหลังไม่ตรงอยู่ดี */
test('🛡️ จอปิดกะ: stamp break_snapshot ที่ไหน ต้อง stamp close_input_snapshot ที่นั่น', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  /* 📂 /daily-report แยกแท็บไป src/pages/dailyReport/ (refactor รอบ D · 04/12) — อ่านรวมทั้งชุด */
  const src = [join(root, 'pages', 'DailyReport.jsx'), ...readdirSync(join(root, 'pages', 'dailyReport')).filter(f => f.endsWith('.jsx')).sort().map(f => join(root, 'pages', 'dailyReport', f))]
    .map(f => readFileSync(f, 'utf8')).join('\n');
  const brk = (src.match(/break_snapshot:/g) || []).length;
  const cin = (src.match(/close_input_snapshot:/g) || []).length;
  assert.ok(brk > 0, 'หาไม่เจอว่าจอปิดกะ stamp break_snapshot (เทสนี้ล้าสมัยแล้ว ไปแก้เทส)');
  assert.equal(cin, brk,
    `stamp break_snapshot ${brk} จุด แต่ close_input_snapshot ${cin} จุด — ต้องเท่ากัน (oee.js §snapshot)`);
});
