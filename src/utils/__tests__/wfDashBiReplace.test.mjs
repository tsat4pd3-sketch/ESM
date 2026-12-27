/* 🧩 22/12 การ์ด BI แทนการ์ดเก่า (user "เติม BI ก่อนแล้วค่อยตัด") — ทุกข้อเทียบกับสูตรของการ์ดเก่าตัวที่จะแทน */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customAggregate, customError, chartsFor, normalizeCustom, extraColOptions, drillTable, dimSig, customWfDefKeys, needsCustomTasks, needsCustomFormData } from '../wfDashCustom.js';
import { leadTime, openByStep, openByPerson, oldestOpen, byField, cardError, defKeysNeeded, needsData, needsTasks } from '../wfDash.js';
import { oeeByLine } from '../wfDashProd.js';
import { sensorSeries, sensorPlan } from '../wfDashSensor.js';
import { crossApplies, keepOfSel, selOf } from '../wfDashFilter.js';

const H = 36e5;
const NOW = Date.parse('2026-12-05T03:00:00Z');
const wfRows = [
  { id: 'w1', def_id: 'D1', version_id: 'v1', status: 'approved', created_at: '2026-12-01T02:00:00Z', closed_at: '2026-12-01T12:00:00Z', doc_no: 'A-1', data: { kind: 'ไฟฟ้า', ok: 'yes' } },
  { id: 'w2', def_id: 'D1', version_id: 'v1', status: 'approved', created_at: '2026-12-01T02:00:00Z', closed_at: '2026-12-02T02:00:00Z', doc_no: 'A-2', data: { kind: 'ไฟฟ้า', ok: 'no' } },
  { id: 'w3', def_id: 'D1', version_id: 'v1', status: 'approved', created_at: '2026-12-02T02:00:00Z', closed_at: '2026-12-02T04:00:00Z', doc_no: 'A-3', data: { kind: 'เก่า' } },
  { id: 'w4', def_id: 'D1', version_id: 'v1', status: 'in_progress', current_step: 1, created_at: '2026-12-02T02:00:00Z', updated_at: '2026-12-03T03:00:00Z', doc_no: 'A-4', data: {} },
  { id: 'w5', def_id: 'D2', version_id: 'v2', status: 'in_progress', current_step: 0, created_at: '2026-12-01T02:00:00Z', updated_at: '2026-12-01T03:00:00Z', doc_no: 'B-1' },
  { id: 'w6', def_id: 'D2', version_id: 'v2', status: 'returned', current_step: 0, created_at: '2026-12-02T02:00:00Z', updated_at: '2026-12-04T03:00:00Z', doc_no: 'B-2' },
];
const steps = { v1: ['ยื่น', 'หัวหน้า'], v2: ['QA'] };
const field = { key: 'kind', type: 'select', label: 'ประเภท', options: ['ไฟฟ้า', 'กล', 'ลม'] };
const tasks = [
  { instance_id: 'w4', assignee_id: 'u-a', status: 'open' }, { instance_id: 'w4', assignee_id: 'u-b', status: 'open' },
  { instance_id: 'w5', assignee_id: 'u-a', status: 'open' },
];
const names = { 'u-a': 'สมชาย', 'u-b': 'สมหญิง' };
const D = {
  wfRows, wfTasks: tasks, wfNowMs: NOW, from: '2026-12-01', to: '2026-12-03', scale: 'day',
  defIdOf: (k) => ({ f1: 'D1', f2: 'D2' }[k] || null), defName: (id) => ({ D1: 'ใบ 1', D2: 'ใบ 2' }[id] || null),
  stepLabel: (r) => steps[r.version_id]?.[r.current_step] || null, personName: (id) => names[id] || null,
  fieldOf: (def, fk) => (def === 'f1' && fk === 'kind' ? field : null),
};

test('เวลาอนุมัติ: มัธยฐาน/นานสุด = leadTime ของการ์ดเก่า', () => {
  const l = leadTime(wfRows, D);
  const med = customAggregate({ src: 'wf', dim: 'none', measure: 'wf_lead_med', chart: 'kpi' }, D);
  const mx = customAggregate({ src: 'wf', dim: 'none', measure: 'wf_lead_max', chart: 'kpi' }, D);
  assert.equal(med.total, Math.round(l.median * 10) / 10);
  assert.equal(mx.total, Math.round(l.max * 100) / 100);
  assert.equal(customError({ src: 'wf', dim: 'none', measure: 'wf_lead_med', chart: 'kpi' }), null);
});

test('งานค้าง ตามขั้น = openByStep (ไม่เลือกใบงาน = นำหน้าชื่อใบงาน) · ไม่ขึ้นกับช่วงเวลา', () => {
  const old = openByStep(wfRows, D.stepLabel, { withDef: true, defName: D.defName });
  const r = customAggregate({ src: 'wf_open', dim: 'wf_step', measure: 'wf_open_n', chart: 'bar' }, { ...D, from: '2030-01-01', to: '2030-01-02' });
  assert.equal(old.total, 3);
  assert.equal(r.total, old.total);
  assert.deepEqual(r.rows.map(x => [x.label, x.value]).sort(), old.items.map(x => [x.label, x.n]).sort());
});

test('งานค้าง ตามคน = openByPerson · ใบเดียวรอ 2 คน นับใบละครั้งในยอดรวม + จอเขียนบอก', () => {
  const openIds = new Set(wfRows.filter(r => ['in_progress', 'returned'].includes(r.status)).map(r => r.id));
  const old = openByPerson(tasks, openIds, (id) => names[id]);
  const r = customAggregate({ src: 'wf_open', dim: 'wf_person', measure: 'wf_open_n', chart: 'bar' }, D);
  assert.equal(old.items.length, 2);
  for (const it of old.items) assert.equal(r.rows.find(x => x.label === it.label).value, it.n);
  assert.equal(r.rows.find(x => x.key === '__opener').value, 1);   // ใบส่งกลับ = รอผู้เปิดใบ (การ์ดเก่าไม่นับ · ที่นี่ห้ามหาย)
  assert.equal(r.total, 3);                                         // ใบค้างจริง 3 ใบ ไม่ใช่ 4 งาน
  assert.equal(r.notes.multiAssignee, true); assert.equal(r.notes.openForms, 3);
});

test('งานค้าง รายใบ + รอนานสุด เรียงมาก→น้อย = oldestOpen', () => {
  const old = oldestOpen(wfRows, NOW, 5);
  const r = customAggregate({ src: 'wf_open', dim: 'wf_doc', measure: 'wf_wait_max', chart: 'table', sort: 'desc', topN: 10 }, D);
  assert.equal(old.items.length, 3);
  assert.deepEqual(r.rows.map(x => x.key), old.items.map(x => x.row.id));
  assert.deepEqual(r.rows.map(x => x.value), old.items.map(x => Math.round(x.days * 100) / 100));
  const t = drillTable({ src: 'wf_open' }, r.rows[0].items, { wfNowMs: NOW, defName: D.defName });
  assert.equal(t.total, 1); assert.equal(t.rows[0][0], 'B-1');
});

test('ช่องในฟอร์ม = byField: ตัวเลือกที่ไม่มีใบขึ้น 0 · ค่านอกตัวเลือก/ไม่ได้กรอก ไม่หาย', () => {
  const card = { src: 'wf', def: 'f1', dim: 'wf_field', field: 'kind', measure: 'wf_count', chart: 'bar' };
  const old = byField(wfRows.filter(r => r.def_id === 'D1'), field, D);
  const r = customAggregate(card, D);
  assert.equal(r.total, old.total);
  assert.deepEqual(r.rows.filter(x => !x.vague && !x.label.includes('ไม่อยู่')).map(x => [x.label, x.value]), old.items.filter(x => !x.stale).map(x => [x.label, x.n]));
  assert.equal(r.rows.find(x => x.vague).value, old.blank);
  assert.equal(r.rows.find(x => x.key === 'เก่า').value, 1);
  assert.match(customError({ ...card, def: '' }), /เลือกใบงาน/);
  assert.match(customError({ ...card, field: '' }), /ช่อง/);
  assert.match(customError(card, { fieldsOf: () => [] }), /ไม่มีในฟอร์ม/);
  assert.equal(customError(card, { fieldsOf: () => [field] }), null);
  assert.equal(needsCustomFormData([{ type: 'custom', ...card }]), true);
  assert.equal(needsData([{ type: 'custom', ...card }]), true);
});

test('กรองข้ามการ์ด: ช่องในฟอร์ม กรองได้เฉพาะการ์ดใบงาน+ช่องเดียวกัน', () => {
  const a = { id: 'a', type: 'custom', src: 'wf', def: 'f1', field: 'kind', dim: 'wf_field' };
  const sel = selOf(a, { key: 'ไฟฟ้า', label: 'ไฟฟ้า' }, 'day');
  assert.equal(sel.sig, dimSig(a, 'wf_field'));
  assert.equal(crossApplies({ ...a, id: 'b', dim: 'none' }, sel), true);
  assert.equal(crossApplies({ ...a, id: 'c', field: 'other' }, sel), false);
  const r = customAggregate({ ...a, id: 'b', dim: 'none', measure: 'wf_count', chart: 'kpi' }, { ...D, keep: keepOfSel(sel) });
  assert.equal(r.total, 2);
  const other = customAggregate({ ...a, id: 'c', field: 'ok', dim: 'none', measure: 'wf_count', chart: 'kpi' }, { ...D, keep: keepOfSel(sel) });
  assert.equal(other.total, 4);   // ช่องอื่น = ไม่กรอง
});

test('คอลัมน์เพิ่มในตาราง: OEE · A · P · Q รายไลน์ = การ์ดเก่า OEE รายไลน์', () => {
  const S = (id, line, oee, a, p, q, mins = 480) => ({ id, line_name: line, work_date: '2026-12-01', shift: 'day', status: 'closed', shift_min: mins, oee, oee_a: a, oee_p: p, oee_q: q, actual_qty: 100, qty_ng: 0, qty_suspect: 0, qty_repair: 0 });
  const sessions = [S('s1', 'L-01', 70, 90, 80, 97), S('s2', 'L-01', 60, 85, 75, 94, 240), S('s3', 'L-02', 80, 95, 85, 99), { ...S('s4', 'L-03', null, null, null, null), status: 'open' }];
  const card = normalizeCustom({ src: 'session', dim: 'line', measure: 'oee', chart: 'table', cols: ['oee_a', 'oee_p', 'oee_q', 'shifts', 'nope'] });
  assert.deepEqual(card.cols, ['oee_a', 'oee_p', 'oee_q', 'shifts']);
  const r = customAggregate(card, { sessions, lines: [], from: '2026-12-01', to: '2026-12-01', scale: 'day' });
  const old = oeeByLine(sessions, {}, []);
  const withVal = old.rows.filter(x => x.value != null);
  assert.equal(withVal.length, 2);
  for (const o of withVal) {
    const row = r.rows.find(x => x.key === o.line);
    assert.deepEqual([row.value, ...row.extra], [o.value, o.a, o.p, o.q, o.shifts]);
  }
  assert.deepEqual([r.total, ...r.extra.slice(0, 3).map(x => x.total)], [old.total.value, old.total.a, old.total.p, old.total.q]);
  assert.ok(r.rows.find(x => x.key === 'L-03'), 'ไลน์ที่กะยังไม่ปิดต้องไม่หาย (มีในคอลัมน์จำนวนกะ)');
  assert.deepEqual(extraColOptions({ ...card, chart: 'bar' }), []);
  assert.deepEqual(extraColOptions({ ...card, dim2: 'shift' }), []);
});

test('เซนเซอร์สด: ค่าล่าสุดรายจุด = sensorSeries.latest · ค่าเก่าติดธง · หลายจุดรวมค่าล่าสุดไม่ได้', () => {
  const now = Date.parse('2026-12-05T03:00:00Z');
  const at = (m) => new Date(now - m * 60_000).toISOString();
  const minuteRows = [
    { kind_key: 'temp', point: 'P1', bucket_at: at(30), value: 50 }, { kind_key: 'temp', point: 'P1', bucket_at: at(2), value: 52 },
    { kind_key: 'temp', point: 'P2', bucket_at: at(40), value: 60 }, { kind_key: 'temp', point: 'P2', bucket_at: at(600), value: 99 },
    { kind_key: 'vib', point: 'P1', bucket_at: at(1), value: 3 },
  ];
  const old = sensorSeries({ kind: 'temp', win: '1h' }, { minuteRows, nowMs: now });
  const card = { type: 'custom', src: 'sensor_live', kind: 'temp', win: '1h', dim: 'point', measure: 's_last', chart: 'table' };
  const r = customAggregate(card, { sensorMinute: minuteRows, sensorNowMs: now });
  assert.equal(old.latest.length, 2);
  assert.deepEqual(r.rows.map(x => [x.key, x.value, x.stale]), old.latest.map(x => [x.point, x.value, x.stale]));
  assert.deepEqual(r.notes.stale, ['P2']);
  const all = customAggregate({ ...card, dim: 'none', chart: 'kpi' }, { sensorMinute: minuteRows, sensorNowMs: now });
  assert.equal(all.total, null); assert.equal(all.notes.latestMulti, true);
  assert.ok(chartsFor(card).includes('gauge'));
  assert.equal(customError({ ...card, chart: 'gauge' }), null);
  const plan = sensorPlan([card, { type: 'sensor_trend', kind: 'vib', win: '8h' }]);
  assert.deepEqual(plan.kinds, ['temp', 'vib']); assert.equal(plan.minuteMin, 480);
});

test('เซนเซอร์สด แกนเวลา: จุดละ 5 นาที (1 ชม.) · เฉลี่ยในจุด · จุดที่ไม่มีค่า = null (เส้นขาด)', () => {
  const now = Date.parse('2026-12-05T03:00:00Z');
  const at = (m) => new Date(now - m * 60_000).toISOString();
  const minuteRows = [{ kind_key: 'temp', point: 'P1', bucket_at: at(1), value: 10 }, { kind_key: 'temp', point: 'P1', bucket_at: at(3), value: 20 }];
  const r = customAggregate({ src: 'sensor_live', kind: 'temp', win: '1h', dim: 's_time', measure: 's_avg', chart: 'line' }, { sensorMinute: minuteRows, sensorNowMs: now });
  assert.equal(r.liveStep, 5);
  assert.equal(r.rows.length, 13);
  assert.equal(r.rows.at(-2).value, 15);   // 02:55 bucket ← นาที -1, -3 (now = 03:00 พอดี → จุดสุดท้ายเป็นจุดของ 03:00 ที่ยังไม่มีค่า)
  assert.equal(r.rows[0].value, null);
  assert.equal(r.rows.at(-2).label, '09:55');
});

test('ข้อมูลที่ต้องโหลด: งานค้าง = ใบงาน + งาน (wf_tasks)', () => {
  const c = { type: 'custom', src: 'wf_open', def: 'f2', dim: 'wf_person', measure: 'wf_open_n', chart: 'bar' };
  assert.deepEqual(customWfDefKeys([c]), ['f2']);
  assert.deepEqual(defKeysNeeded([c]), ['f2']);
  assert.equal(needsCustomTasks([c]), true); assert.equal(needsTasks([c]), true);
  assert.equal(cardError(c, [{ key: 'f2' }]), null);
});
