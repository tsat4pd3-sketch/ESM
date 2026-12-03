/* 🔗 ตัวเตือน AM (edge `pm-daily-scan`) ต้องตัดสิน "เครื่องไหนต้องตรวจ" ตรงกับจอ /daily-checker?tab=am&sub=status
   ที่มา (05/11): จอเปลี่ยนเป็นรายเครื่องแล้ว (B1 · 02/11) แต่ตัวเตือน Telegram/ในแอปยังตัดสินทั้งไลน์
   ⇒ จอบอก "เครื่องนี้ไม่เดิน ไม่ต้องตรวจ" แต่ข้อความเตือนยังยิงส้มให้เครื่องเดียวกัน
   ไฟล์ `supabase/functions/pm-daily-scan/amRun.js` เป็นสำเนา JS ล้วน (Deno import src/ ไม่ได้) — เทสนี้เทียบผลกับต้นฉบับ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as edge from '../../../supabase/functions/pm-daily-scan/amRun.js';
import { amMachineKeys, amTargetsByRun, runningMachinesByLine } from '../../lib/pmDailyStatus.js';
import { machineKey } from '../machineNo.js';

const NOS = ['SW10', 'SW-10', 'sw 010', 'SP-10/NF86', 'LASER 7', 'ปั๊ม-3', '', null, 'A1,B2'];

test('machineKey / amMachineKeys ของตัวเตือน = ของจอ', () => {
  for (const n of NOS) {
    assert.equal(edge.machineKey(n), machineKey(n), `machineKey(${n})`);
    assert.deepEqual(edge.amMachineKeys(n), amMachineKeys(n), `amMachineKeys(${n})`);
  }
});

const TG = [
  { jig_id: 'j1', machine_no: 'SW-10' }, { jig_id: 'j2', machine_no: 'SW11' },
  { jig_id: 'j3', machine_no: null }, { jig_id: 'j4', machine_no: 'NF86' },
];
const CASES = {
  'ไม่มีใบ': [],
  'รายเครื่องล้วน': [{ machine_no: 'SW10', at: '2026-11-05T01:10:00Z' }, { machine_no: 'SP-10/NF86', at: '2026-11-05T01:05:00Z' }],
  'ไม่ลงเลขเครื่องเลย': [{ machine_no: null, at: '2026-11-05T01:00:00Z' }],
  'ปน': [{ machine_no: 'SW10', at: '2026-11-05T01:10:00Z' }, { machine_no: '', at: '2026-11-05T01:20:00Z' }],
};

test('amTargetsByRun ของตัวเตือน = ของจอ (ทุกโหมด machine/mixed/line_no_mno/line)', () => {
  const lines = [{ id: 'L', name: 'L1', parent_line_name: null }];
  for (const [name, orders] of Object.entries(CASES)) {
    const screenRun = runningMachinesByLine(lines, orders.map(o => ({ ...o, line_name: 'L1' })))['L1'];
    const edgeRun = edge.runOfOrders(orders);
    assert.deepEqual(edgeRun, screenRun ?? { orders: 0, noMno: 0, keys: {} }, `run: ${name}`);
    assert.deepEqual(edge.amTargetsByRun(TG, edgeRun), amTargetsByRun(TG, screenRun), `split: ${name}`);
  }
});

test('🛡️ pm-daily-scan ต้องตัดสินรายเครื่อง (อ่าน machine_no + amTargetsByRun)', () => {
  const src = readFileSync(new URL('../../../supabase/functions/pm-daily-scan/index.ts', import.meta.url), 'utf8');
  assert.match(src, /from '\.\/amRun\.js'/, '\n❌ ตัวเตือน AM เลิกใช้กติการายเครื่องแล้ว — จอกับข้อความเตือนจะนับไม่ตรงกัน\n');
  assert.match(src, /select\('session_id, opened_at, confirmed_at, machine_no'\)/, '\n❌ ไม่ได้ดึง machine_no ของใบผลิต — ตัดสินรายเครื่องไม่ได้\n');
  assert.match(src, /amTargetsByRun\(/);
});

import { stationMateKeysFn } from '../../lib/pmDailyStatus.js';
test('🧩 สถานี AM: กฎเพื่อนร่วมสถานีของตัวเตือน = ของจอ', () => {
  const st = { stations: [{ id: 's', is_active: true }, { id: 'off', is_active: false }],
    members: [{ station_id: 's', jig_id: 'j2' }, { station_id: 's', jig_id: 'j3' }, { station_id: 'off', jig_id: 'j4' }] };
  const no = { j1: 'SW-10', j2: 'SW11', j3: null, j4: 'NF86' };
  const sMates = stationMateKeysFn(st, id => no[id]);
  const eMates = edge.stationMateKeysFn(st, id => no[id]);
  for (const id of ['j1', 'j2', 'j3', 'j4']) assert.deepEqual(eMates(id), sMates(id), id);
  assert.equal(edge.stationMateKeysFn(null, () => null), stationMateKeysFn(null, () => null));
  const lines = [{ id: 'L', name: 'L1', parent_line_name: null }];
  for (const [name, orders] of Object.entries(CASES)) {
    const screenRun = runningMachinesByLine(lines, orders.map(o => ({ ...o, line_name: 'L1' })))['L1'];
    assert.deepEqual(edge.amTargetsByRun(TG, edge.runOfOrders(orders), { mateKeysOf: eMates }),
      amTargetsByRun(TG, screenRun, { mateKeysOf: sMates }), `split+station: ${name}`);
  }
  // j3 (ไม่มีเลขเครื่อง) อยู่สถานีเดียวกับ j2 → ใบผลิต SW11 ⇒ j3 ต้องตรวจผ่านสถานี
  const r = amTargetsByRun(TG, { orders: 1, noMno: 0, keys: { SW11: null } }, { mateKeysOf: sMates });
  assert.ok(r.required.some(t => t.jig_id === 'j3' && t.viaStation));
  assert.ok(r.notRunning.some(t => t.jig_id === 'j1'));
});

/* 🔔 เตือนข้อช่าง AM ค้าง (02/12) — สำเนาฝั่ง edge ต้องตัดสินตรงกับ src/utils/amChecker.js */
test('techAlertSplit / periodKey / amSlotOf ของตัวเตือน = ของจอ', async () => {
  const app = await import('../amChecker.js');
  const freq = await import('../amCheckFreq.js');
  const { amSlotOf } = await import('../../lib/amMonthly.js');
  const cps = [
    { id: 's', am_checker: 'tech' }, { id: 'd', am_checker: 'tech', am_check_freq: 'daily' },
    { id: 'w', am_checker: 'tech', am_check_freq: 'weekly' }, { id: 'm', am_checker: 'tech', am_check_freq: 'monthly' },
    { id: 'n', am_checker: 'tech', am_checker_since: '2026-12-10' }, { id: 'o', am_checker: 'operator' },
  ];
  const done = new Map([['d', [{ workDate: '2026-12-06', shift: 'night' }]], ['w', [{ workDate: '2026-11-30', shift: 'day' }]]]);
  for (const wd of ['2026-12-02', '2026-12-06', '2026-12-31', '2026-11-30', '2026-12-13']) {
    for (const sh of ['day', 'night']) {
      const slot = { workDate: wd, shift: sh };
      for (const dm of [done, new Map(), null]) {
        const a = app.techAlertSplit(cps, slot, dm), b = edge.techAlertSplit(cps, slot, dm);
        assert.deepEqual(b && { i: b.inShift.map(c => c.id), e: b.endOfPeriod.map(c => c.id) },
          a && { i: a.inShift.map(c => c.id), e: a.endOfPeriod.map(c => c.id) }, `${wd} ${sh}`);
      }
      for (const f of ['shift', 'daily', 'weekly', 'monthly']) assert.equal(edge.periodKey(f, wd, sh), freq.periodKey(f, wd, sh));
    }
    assert.equal(edge.lookbackStart(wd), freq.lookbackStart(wd));
  }
  for (const ts of ['2026-12-03T01:00:00Z', '2026-12-03T00:59:00Z', '2026-12-03T13:00:00Z']) assert.deepEqual(edge.amSlotOf(ts), amSlotOf(ts));
  // วันสุดท้ายของรอบ: อาทิตย์ 6/12 · สิ้นเดือน 31/12
  assert.deepEqual(app.techAlertSplit(cps, { workDate: '2026-12-06', shift: 'day' }, new Map()).endOfPeriod.map(c => c.id), ['w']);
  assert.deepEqual(app.techAlertSplit(cps, { workDate: '2026-12-31', shift: 'day' }, new Map()).endOfPeriod.map(c => c.id), ['m']);
  assert.deepEqual(app.techAlertSplit(cps, { workDate: '2026-12-02', shift: 'day' }, done).inShift.map(c => c.id), ['s', 'd']);
});
