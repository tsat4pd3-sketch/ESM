/* 👥 TPM แท็บแยกตามทีม (src/utils/tpmTeams.js) · 2026-12-10 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { median } from '../median.js';
import {
  TEAM_TABS, moStats, teamRows, teamKpis, condRows, condKpis, mlReadiness, ML_RULES, mlByTeam, monthsBetween,
} from '../tpmTeams.js';
import * as TT from '../tpmTeams.js';

const machines = [
  { id: 'm1', machine_no: 'SW-10', equipment_kind: 'machine' },
  { id: 'm2', machine_no: 'RB-37', equipment_kind: 'machine' },
  { id: 'd1', machine_no: 'DIE-A OP10', equipment_kind: 'die' },
  { id: 'j1', machine_no: 'JHYD08-08', equipment_kind: 'jig' },
];
// report_at ตอน 10:00 ไทย = วันทำงานเดียวกัน
const at = (ymd) => `${ymd}T03:00:00Z`;

test('TEAM_TABS — 3 ทีมช่างมีชนิดสินทรัพย์ · คีย์ไม่ซ้ำ', () => {
  assert.equal(new Set(TEAM_TABS.map(t => t.key)).size, TEAM_TABS.length);
  assert.deepEqual(TEAM_TABS.filter(t => t.cls).map(t => t.cls), ['machine', 'die', 'jig']);
});

test('moStats — 30 วันล่าสุด vs ก่อนหน้า · SW10 = SW-10 · ไม่อยู่ทะเบียนนับแยก ไม่หาย', () => {
  const r = moStats([
    { machine_no: 'SW10', report_at: at('2026-12-09') },               // now · จับคู่ m1
    { machine_no: 'sw-10', report_at: at('2026-11-01') },              // prev (ก่อน 11-10)
    { machine_no: 'JHYD08-08', report_at: at('2026-12-01'), failure_mode: 'wear' },
    { machine_no: 'เครื่องปั๊มนอกทะเบียน', item_type: 'PRESS', report_at: at('2026-12-05') },
    { machine_no: 'SW-10', report_at: at('2026-09-01') },              // เก่าเกิน 60 วัน = ไม่นับ
  ], machines, '2026-12-09');
  assert.equal(r.byClass.machine.now, 2);
  assert.equal(r.byClass.machine.prev, 1);
  assert.equal(r.byClass.machine.unmatchedNow, 1);
  assert.equal(r.byClass.machine.noFailureNow, 2);
  assert.equal(r.byClass.jig.noFailureNow, 0);
  assert.deepEqual(r.byMachine.get('SW10'), { now: 1, prev: 1 });
});

const item = (key, kind, pd = {}, pv = {}) => ({
  key, kind, machineNo: key,
  pd: { trend: 'stable', stopsR: 0, riskMin30: null, mtbfMin: null, mttrMin: null, etaDays: null, ...pd },
  pv: { hasPlan: false, hasCycle: false, status: 'none', ...pv },
});

test('teamRows — กรองตามชนิด · แย่ลงขึ้นก่อน แม้หยุดน้อยกว่า', () => {
  const rows = teamRows([
    item('A', 'machine', { trend: 'stable', stopsR: 50, riskMin30: 900 }),
    item('B', 'machine', { trend: 'worse', stopsR: 5, riskMin30: 100 }),
    item('C', 'die', { trend: 'worse', stopsR: 9 }),
  ], 'machine');
  assert.deepEqual(rows.map(r => r.key), ['B', 'A']);
  assert.deepEqual(rows[0].mo, { now: 0, prev: 0 });
});

test('teamKpis + median — ไม่มีค่า = null (ห้าม 0)', () => {
  assert.equal(median([]), null);
  assert.equal(median([3, null, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  const k = teamKpis([
    { pd: { trend: 'new', stopsR: 4, mtbfMin: 100, mttrMin: 30, etaDays: 3 }, pv: { status: 'overdue', hasCycle: true } },
    { pd: { trend: 'quiet', stopsR: 0, mtbfMin: null, mttrMin: null }, pv: { status: 'none', hasCycle: false } },
  ]);
  assert.equal(k.worse, 1);
  assert.equal(k.etaSoon, 1);
  assert.equal(k.pmOverdue, 1);
  assert.equal(k.mtbfMed, 100);
  assert.equal(teamKpis([]).mttrMed, null);
});

test('condRows — ช่างประกาศชนะใบซ่อม · ใบซ่อมยังไม่เสร็จ = ใช้ไม่ได้ · AM อ่านไม่ได้ = unknown', () => {
  const ms = [
    { id: 'm1', machine_no: 'SW-10', equipment_kind: 'machine' },
    { id: 'm2', machine_no: 'RB-37', equipment_kind: 'machine', usability: 'ok' },
    { id: 'm3', machine_no: 'RB-38', equipment_kind: 'machine' },
  ];
  const openMos = [
    { machine_no: 'SW10', repair_done_at: null, report_at: '2026-12-09T01:00:00Z' },
    { machine_no: 'RB-37', repair_done_at: null },
    { machine_no: 'ไม่มีในทะเบียน', repair_done_at: null },
  ];
  const amToday = new Map([['m2', { n: 2, ng: 1 }]]);
  const { rows, unmatchedMo } = condRows({ machines: ms, openMos, amToday, amMachines: new Set(['m1', 'm2']) });
  assert.equal(unmatchedMo, 1);
  const by = Object.fromEntries(rows.map(r => [r.m.id, r]));
  assert.equal(by.m1.u.state, 'down');     // เดาจากใบซ่อม
  assert.equal(by.m2.u.state, 'ok');       // ประกาศแล้วชนะ
  assert.equal(by.m1.am, 'todo');
  assert.equal(by.m2.am, 'ng');
  assert.equal(by.m3.am, 'none');
  assert.equal(rows[0].m.id, 'm1');        // ใช้ไม่ได้ขึ้นก่อน
  const k = condKpis(rows);
  assert.equal(k.down, 1);
  assert.equal(k.amDue, 2);
  assert.equal(k.amDone, 1);
  assert.equal(k.pmSoon, null);            // ไม่ส่งแผน = ไม่รู้
  const unk = condRows({ machines: ms, openMos: [], amToday: null, amMachines: null });
  assert.equal(unk.rows[0].am, 'unknown');
  assert.equal(condKpis(unk.rows).amDone, null);
});

test('mlReadiness — อ่านไม่ได้ = pass null (เทา) · ผ่าน/ไม่ผ่านตามเกณฑ์', () => {
  assert.equal(monthsBetween('2026-07-14', '2026-12-10'), 4.9);
  const r = mlReadiness({ moTotal: 100, moLinked: 96, moFailure: 0, moCause: 90, firstYmd: '2026-07-14', todayStr: '2026-12-10',
    enoughMachines: 22, equipTotal: null, sensorEquip: 2, dtTotal: 0, dtLinked: 0, planTotal: 10, planWithCycle: 9 });
  const by = Object.fromEntries(r.rules.map(x => [x.key, x]));
  assert.equal(r.rules.length, ML_RULES.length);
  assert.equal(by.linked.pass, true);
  assert.equal(by.failure.pass, false);
  assert.equal(by.history.pass, false);
  assert.equal(by.sensor.pass, null);      // ไม่รู้จำนวนอุปกรณ์
  assert.equal(by.dtLinked.pass, null);    // ตัวหาร 0 = ไม่รู้ ไม่ใช่ 0%
  assert.equal(r.passed, 3);
  assert.equal(r.known, 6);
});

test('mlByTeam — แยกตามชนิดจากทะเบียน · ใบไม่ผูกทะเบียนอยู่ถัง unlinked · sensor อ่านไม่ได้ = null', () => {
  const t = mlByTeam([
    { machine_no: 'SW-10', failure_mode: 'x', root_cause: 'สึก' },
    { machine_no: 'ZZZ', root_cause: '' },
  ], machines, new Set(['j1']));
  assert.equal(t.machine.equip, 2);
  assert.equal(t.machine.mo, 1);
  assert.equal(t.machine.failure, 1);
  assert.equal(t.jig.sensor, 1);
  assert.equal(t.unlinked.mo, 1);
  assert.equal(mlByTeam([], machines, null).machine.sensor, null);
});

test('mlStats — ชุดที่ไม่ได้ส่ง = null · นับผูกทะเบียน/เครื่องที่มีใบพอ', () => {
  const { mlStats } = TT;
  const many = Array.from({ length: 20 }, () => ({ machine_no: 'SW-10', report_at: at('2026-08-01'), root_cause: 'x' }));
  const s = mlStats({ allMos: [...many, { machine_no: 'ZZZ', report_at: at('2026-07-14') }], machines, sensorIds: new Set(['m1']),
    downtimes: [{ machine_no: 'SW10' }, { machine_no: 'เลเซอร์' }], preventive: { withPlan: 10, withCycle: 4 }, todayStr: '2026-12-10' });
  assert.equal(s.moTotal, 21);
  assert.equal(s.moLinked, 20);
  assert.equal(s.enoughMachines, 1);
  assert.equal(s.moCause, 20);
  assert.equal(s.firstYmd, '2026-07-14');
  assert.equal(s.sensorEquip, 1);
  assert.equal(s.dtLinked, 1);
  const n = mlStats({ todayStr: '2026-12-10' });
  assert.equal(n.moTotal, null);
  assert.equal(n.dtTotal, null);
  assert.equal(n.planTotal, null);
});

test('อาการ "ระบุไม่ได้" ไม่นับเป็นมีอาการเสีย · mlStats นับแยกให้จอโชว์', () => {
  const r = moStats([{ machine_no: 'SW-10', report_at: at('2026-12-09'), failure_mode: 'unknown' }], machines, '2026-12-09');
  assert.equal(r.byClass.machine.noFailureNow, 1);
  const s = TT.mlStats({ allMos: [{ machine_no: 'SW-10', failure_mode: 'unknown' }, { machine_no: 'SW-10', failure_mode: 'wear' }], todayStr: '2026-12-10' });
  assert.equal(s.moFailure, 1);
  assert.equal(s.moUnknown, 1);
});
