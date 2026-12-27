/* 🔎 แดชบอร์ดลากวาง เฟส A (15/12 · user "เริ่มเฟส A") — ตัวกรองทั้งหน้า · กรองข้ามการ์ด · เจาะลง · มิติ/ตัวชี้วัดที่สอง · เรียง · เป้า */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPageFilter, cardFollowsPage, crossApplies, keepOfSel, applySelToProd, drillNext, drillView, bucketRange, selOf, isPageShift, extraOfPath } from '../wfDashFilter.js';
import { customAggregate, customError, chartsFor, normalizeCustom, dim2Options, measure2Options, gaugeMaxOf, targetLevel, SERIES_MAX } from '../wfDashCustom.js';
import { oeeByLine } from '../wfDashProd.js';
import { axisOee } from '../obeyaKpi.js';

const S = (id, line, date, shift, oee) => ({ id, line_name: line, work_date: date, shift, status: 'closed', shift_min: 480,
  oee, oee_a: 90, oee_p: 85, oee_q: 98, actual_qty: 100, qty_ng: 2, qty_suspect: 1, qty_repair: 0 });
const sessions = [
  S('s1', 'L-01', '2026-12-01', 'day', 70), S('s2', 'L-01', '2026-12-02', 'night', 60),
  S('s3', 'L-02', '2026-12-01', 'day', 80), S('s4', 'P-09', '2026-12-03', 'night', 50),
];
const lines = [{ name: 'L-01', section: 'Stamping' }, { name: 'L-02', section: 'Stamping' }, { name: 'P-09', section: 'Paint' }];
const downtimes = [
  { id: 'd1', session_id: 's1', duration_min: 30, ended_at: 'x', machine_no: 'M-1' },
  { id: 'd2', session_id: 's2', duration_min: 20, ended_at: 'x', machine_no: 'M-2' },
  { id: 'd3', session_id: 's4', duration_min: 40, ended_at: 'x', machine_no: 'M-9' },
];
const base = { sessions, downtimes, defects: [], lines, from: '2026-12-01', to: '2026-12-03', scale: 'day' };

test('ตัวกรองทั้งหน้า: ไลน์ + กะ กรองกะผลิต แล้วใบ downtime ตามกะที่เหลือ · ไม่เลือก = ข้อมูลเดิมทั้งก้อน', () => {
  const same = applyPageFilter(base, { lines: null, shift: '' });
  assert.equal(same.active, false); assert.equal(same.sessions, sessions);
  const f = applyPageFilter(base, { lines: ['L-01', 'L-02'], shift: 'day' });
  assert.deepEqual(f.sessions.map(s => s.id), ['s1', 's3']);
  assert.deepEqual(f.downtimes.map(d => d.id), ['d1']);
  assert.equal(applyPageFilter(base, { lines: [] }).sessions.length, 0);   // ขอบเขตที่ไม่มีไลน์ผลิต = ว่าง ไม่ใช่ทั้งโรงงาน
  assert.equal(applyPageFilter(base, { shift: 'evil' }).active, false);   // ค่าแปลกใน URL = ไม่กรอง (ไม่เดา)
  assert.equal(isPageShift('night'), true);
});

test('ตัวกรองทั้งหน้า: การ์ดผลิตตาม · ใบงาน/เซนเซอร์/KPI ไม่ตาม (จอต้องติดป้าย) · ตัดกับขอบเขตไลน์ของการ์ด', () => {
  assert.equal(cardFollowsPage({ type: 'oee_line' }), true);
  assert.equal(cardFollowsPage({ type: 'custom', src: 'downtime' }), true);
  assert.equal(cardFollowsPage({ type: 'custom', src: 'wf' }), false);
  assert.equal(cardFollowsPage({ type: 'status_count' }), false);
  const f = applyPageFilter(base, { lines: ['L-02', 'P-09'] });
  const r = customAggregate({ type: 'custom', src: 'session', dim: 'line', measure: 'shifts', chart: 'bar', lines: ['L-01', 'L-02'] }, { ...base, ...f });
  assert.deepEqual(r.rows.map(x => x.key), ['L-02']);   // การ์ดตั้ง L-01/L-02 ∩ หน้าเลือก L-02/P-09
});

test('มิติส่วนงาน: จัดกลุ่มจากทะเบียนไลน์ · OEE ถ่วงใหม่ทั้งกลุ่ม (ไม่ใช่เฉลี่ยของไลน์)', () => {
  const r = customAggregate({ src: 'session', dim: 'section', measure: 'oee', chart: 'bar' }, base);
  assert.deepEqual(r.rows.map(x => x.key), ['Paint', 'Stamping']);
  assert.equal(r.rows[1].value, axisOee({ sessions: sessions.slice(0, 3) }).value);
  const u = customAggregate({ src: 'session', dim: 'section', measure: 'shifts', chart: 'bar' }, { ...base, lines: [] });
  assert.equal(u.rows[0].vague, true); assert.equal(u.notes.vague, 4);   // ไลน์ไม่อยู่ทะเบียน = ไม่ระบุส่วนงาน (ท้ายลิสต์ + นับ)
});

test('กรองข้ามการ์ด: กลุ่มเดียวกับแท่งที่กด · การ์ดต้นทางไม่กรองตัวเอง · มิติที่แหล่งไม่มี = ไม่ขึ้นกับตัวเลือก', () => {
  const src = { id: 'A', type: 'custom', src: 'session', dim: 'line', measure: 'oee', chart: 'bar' };
  const bars = customAggregate(src, base);
  const sel = selOf(src, bars.rows.find(x => x.key === 'L-01'), 'day');
  assert.equal(crossApplies(src, sel), 'self');
  const dt = { id: 'B', type: 'custom', src: 'downtime', dim: 'machine', measure: 'dt_min', chart: 'bar' };
  assert.equal(crossApplies(dt, sel), true);
  const r = customAggregate(dt, { ...base, keep: keepOfSel(sel) });
  assert.deepEqual(r.rows.map(x => x.label), ['M-1', 'M-2']); assert.equal(r.total, 50);
  assert.equal(crossApplies({ id: 'C', type: 'custom', src: 'wf' }, sel), false);
  assert.equal(crossApplies({ id: 'D', type: 'status_count' }, sel), false);
  /* เลือกเครื่องจากการ์ด downtime → การ์ดกะผลิต (ไม่มีมิติเครื่อง) ไม่กรอง */
  const selM = selOf(dt, { key: 'M1', label: 'M-1' }, 'day');
  assert.equal(crossApplies(src, selM), false);
  assert.deepEqual(customAggregate(src, { ...base, keep: keepOfSel(selM) }).rows.length, 3);
});

test('กรองข้ามการ์ดแกนเวลา: ถังตามสเกลตอนกด · การ์ด OEE รายไลน์ (สำเร็จรูป) กรองที่กะ', () => {
  const t = { id: 'T', type: 'custom', src: 'session', dim: 'time', measure: 'shifts', chart: 'bar' };
  const sel = selOf(t, { key: '2026-12-01', label: '1/12' }, 'day');
  assert.equal(sel.scale, 'day');
  const r = customAggregate({ id: 'X', src: 'session', dim: 'line', measure: 'shifts', chart: 'bar' }, { ...base, keep: keepOfSel(sel) });
  assert.deepEqual(r.rows.map(x => [x.key, x.value]), [['L-01', 1], ['L-02', 1]]);
  assert.equal(crossApplies({ id: 'O', type: 'oee_line' }, sel), true);
  const p = applySelToProd(base, sel, lines);
  assert.deepEqual(p.sessions.map(s => s.id), ['s1', 's3']); assert.deepEqual(p.downtimes.map(d => d.id), ['d1']);
  const ol = oeeByLine(p.sessions, { lines: [] });
  assert.ok(Array.isArray(ol.rows || ol));
  assert.equal(crossApplies({ id: 'O', type: 'oee_line' }, selOf({ id: 'B', dim: 'machine' }, { key: 'M-1' }, 'day')), false);
});

test('เจาะลง: ส่วนงาน → ไลน์ → เครื่อง (downtime) / กะ (กะผลิต) · ปี → เดือน → วัน · ชั้นล่างสุด = null', () => {
  const dt = { src: 'downtime' }, ss = { src: 'session' };
  assert.deepEqual(drillNext(dt, 'section'), { dim: 'line' });
  assert.deepEqual(drillNext(dt, 'line'), { dim: 'machine' });
  assert.deepEqual(drillNext(ss, 'line'), { dim: 'shift' });
  assert.equal(drillNext(dt, 'machine'), null);
  assert.deepEqual(drillNext(ss, 'time', 'year'), { dim: 'time', scale: 'month' });
  assert.deepEqual(drillNext(ss, 'time', 'month'), { dim: 'time', scale: 'day' });
  assert.equal(drillNext(ss, 'time', 'day'), null);
  assert.deepEqual(bucketRange('2026-02', 'month'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(bucketRange('2026-11-30', 'week'), { from: '2026-11-30', to: '2026-12-06' });
  assert.equal(bucketRange('x', 'month'), null);
});

test('เจาะลง: ชั้นไลน์ = กรองรายการ + แกนใหม่ · ชั้นเวลา = แคบช่วง + แท่งละเอียดขึ้น · พาเรโตที่ใช้ไม่ได้กับแกนใหม่ถอยเป็นแท่ง', () => {
  const card = { id: 'K', type: 'custom', src: 'downtime', dim: 'section', measure: 'dt_min', chart: 'pareto' };
  const v = drillView(card, [{ dim: 'section', key: 'Stamping', label: 'Stamping' }, { dim: 'line', key: 'L-01', label: 'L-01' }], base);
  assert.equal(v.card.dim, 'machine'); assert.equal(v.path.length, 2);
  const r = customAggregate(v.card, { ...base, keep: v.keep });
  assert.deepEqual(r.rows.map(x => [x.label, x.value]), [['M-1', 30], ['M-2', 20]]);
  const tc = { id: 'Y', type: 'custom', src: 'session', dim: 'time', measure: 'shifts', chart: 'line' };
  const tv = drillView(tc, [{ dim: 'time', key: '2026-12', label: 'ธ.ค.' }], { from: '2026-01-01', to: '2026-12-31', scale: 'month' });
  assert.deepEqual([tv.from, tv.to, tv.scale, tv.card.dim], ['2026-12-01', '2026-12-31', 'day', 'time']);
  const tr = customAggregate(tv.card, { ...base, from: tv.from, to: tv.to, scale: tv.scale });
  assert.equal(tr.rows.length, 31); assert.equal(tr.rows[0].value, 2);
  /* ชั้นที่ไม่ตรงเส้นทาง (แก้การ์ดระหว่างเจาะ) = ตัดทิ้ง ไม่เดา */
  assert.equal(drillView(card, [{ dim: 'line', key: 'L-01' }], base).path.length, 0);
});

test('มิติที่สอง: ยอดชุดย่อยรวม = ยอดแท่ง (ค่ารวมได้) · OEE ชุดย่อยถ่วงใหม่ · เกิน SERIES_MAX ยุบเป็น "อื่นๆ"', () => {
  const c = { src: 'downtime', dim: 'line', dim2: 'machine', measure: 'dt_min', chart: 'bar' };
  assert.equal(customError(c), null);
  const r = customAggregate(c, base);
  assert.deepEqual(r.series.map(x => x.label), ['M-9', 'M-1', 'M-2']);
  for (const row of r.rows) assert.equal(row.s.reduce((a, b) => a + (b || 0), 0), row.value);
  const o = customAggregate({ src: 'session', dim: 'line', dim2: 'shift', measure: 'oee', chart: 'bar' }, base);
  const l1 = o.rows.find(x => x.key === 'L-01');
  assert.deepEqual(l1.s, [70, 60]);
  const many = Array.from({ length: SERIES_MAX + 3 }, (_, i) => ({ id: `m${i}`, session_id: 's1', duration_min: 1, ended_at: 'x', machine_no: `X-${i}` }));
  const m = customAggregate(c, { ...base, downtimes: many });
  assert.equal(m.series.length, SERIES_MAX); assert.equal(m.series.at(-1).other, true);
  assert.equal(m.rows[0].s.reduce((a, b) => a + b, 0), SERIES_MAX + 3);
});

test('มิติ/ตัวชี้วัดที่สอง: กติกาที่ใช้ได้ · normalize ถอดค่าที่ชน · กราฟที่เปิดให้', () => {
  assert.ok(dim2Options({ src: 'downtime', dim: 'line', measure: 'dt_min' }).includes('machine'));
  assert.ok(!dim2Options({ src: 'downtime', dim: 'line', measure: 'dt_min' }).includes('time'));   // ชุดย่อยแกนเวลาไม่เปิด
  assert.deepEqual(dim2Options({ src: 'downtime', dim: 'line', measure: 'calc' }), []);
  assert.deepEqual(measure2Options({ src: 'session', dim: 'none', measure: 'oee' }), []);
  assert.match(customError({ src: 'session', dim: 'line', dim2: 'line', measure: 'oee', chart: 'bar' }), /มิติที่สอง/);
  assert.equal(normalizeCustom({ src: 'wf', dim: 'time', dim2: 'machine', measure: 'wf_count', chart: 'bar' }).dim2, '');
  assert.deepEqual(chartsFor({ dim: 'line', dim2: 'shift', measure: 'oee' }), ['bar', 'table', 'matrix']);
  assert.deepEqual(chartsFor({ dim: 'time', dim2: 'line', measure: 'oee' }), ['bar', 'line', 'area', 'table', 'matrix']);
  assert.ok(chartsFor({ dim: 'line', measure: 'oee', measure2: 'produced' }).includes('scatter'));
  assert.match(customError({ src: 'session', dim: 'line', measure: 'oee', chart: 'scatter' }), /รูปแบบกราฟ|ตัวชี้วัดที่สอง/);
});

test('ตัวชี้วัดที่สอง: ค่าตามกลุ่มเดียวกัน (key ตรง) · กลุ่มที่ฝั่งสองไม่มี = 0 (รวมได้) / null', () => {
  const r = customAggregate({ src: 'session', dim: 'line', measure: 'oee', measure2: 'shifts', chart: 'scatter' }, base);
  assert.deepEqual(Object.fromEntries(r.rows.map(x => [x.key, x.value2])), { 'L-01': 2, 'L-02': 1, 'P-09': 1 });
  assert.equal(r.total2, 4); assert.equal(r.unit2, 'กะ');
});

test('เรียง: มาก→น้อย / น้อย→มาก / ชื่อ · ไม่มีค่าไปท้าย · ป้ายคลุมเครือท้ายเสมอ · topN ใช้หลังเรียง', () => {
  const d = [...downtimes, { id: 'd9', session_id: 's1', duration_min: 99, ended_at: 'x', machine_no: '' }];
  const c = { src: 'downtime', dim: 'machine', measure: 'dt_min', chart: 'bar' };
  assert.deepEqual(customAggregate({ ...c, sort: 'asc' }, { ...base, downtimes: d }).rows.map(x => x.label), ['M-2', 'M-1', 'M-9', 'ไม่ระบุเครื่อง']);
  assert.deepEqual(customAggregate({ ...c, sort: 'label' }, { ...base, downtimes: d }).rows.map(x => x.label), ['M-1', 'M-2', 'M-9', 'ไม่ระบุเครื่อง']);
  const t = customAggregate({ ...c, sort: 'asc', topN: 2 }, { ...base, downtimes: d });
  assert.deepEqual(t.rows.map(x => x.label), ['M-2', 'M-1']); assert.equal(t.hidden, 2);
  const o = customAggregate({ src: 'session', dim: 'line', measure: 'oee', chart: 'bar', sort: 'asc' },
    { ...base, sessions: [...sessions, { ...S('s5', 'L-03', '2026-12-01', 'day', null), status: 'open' }] });
  assert.deepEqual(o.rows.map(x => x.key), ['P-09', 'L-01', 'L-02']);   // ไลน์ที่ยังไม่มีกะปิด ไม่มีแถว (ไม่ใช่ 0 ขึ้นหัว)
});

test('เป้า + เกจ: ตัดสินตามทิศ · เท่าเป้า = ถึง · ไม่ตั้งเป้า = ไม่ตัดสิน · เกจที่ไม่ใช่ % ต้องตั้งเพดาน', () => {
  assert.equal(targetLevel({ target: 85 }, 85), 'good');
  assert.equal(targetLevel({ target: 85 }, 80), 'bad');
  assert.equal(targetLevel({ target: 60, better: 'low' }, 70), 'bad');
  assert.equal(targetLevel({ target: '' }, 70), null); assert.equal(targetLevel({ target: 85 }, null), null);
  assert.equal(gaugeMaxOf({ measure: 'oee' }), 100);
  assert.equal(gaugeMaxOf({ measure: 'dt_min' }), null);
  assert.equal(gaugeMaxOf({ measure: 'dt_min', yMax: '600' }), 600);
  assert.match(customError({ src: 'downtime', dim: 'none', measure: 'dt_min', chart: 'gauge' }), /เกจ/);
  assert.equal(customError({ src: 'session', dim: 'none', measure: 'oee', chart: 'gauge' }), null);
  assert.match(customError({ src: 'session', dim: 'line', measure: 'oee', chart: 'bar', target: 'abc' }), /เป้า/);
  assert.match(customError({ src: 'session', dim: 'line', measure: 'oee', chart: 'bar', yMin: 90, yMax: 50 }), /แกน/);
});

test('กรองข้ามการ์ดจากการ์ดที่เจาะลงอยู่: แนบชั้นบน (ส่วนงาน/ไลน์) ไปด้วย · การ์ดสำเร็จรูปใช้เฉพาะมิติระดับกะ', () => {
  const src = { id: 'A', type: 'custom', src: 'downtime', dim: 'section', measure: 'dt_min', chart: 'bar' };
  const path = [{ dim: 'section', key: 'Stamping', label: 'Stamping' }, { dim: 'line', key: 'L-01', label: 'L-01' }];
  const v = drillView(src, path, base);
  assert.equal(v.card.dim, 'machine');
  const sel = selOf(v.card, { key: 'M1', label: 'M-1' }, v.scale, extraOfPath(v.path));
  assert.deepEqual(keepOfSel(sel).map(k => k.dim), ['section', 'line', 'machine']);
  /* การ์ดกะผลิตแบ่งตามกะ (ไม่มีมิติเครื่อง) — crossApplies ดูมิติที่กด ⇒ ไม่ขึ้นกับตัวเลือก */
  assert.equal(crossApplies({ id: 'S', type: 'custom', src: 'session' }, sel), false);
  /* การ์ด downtime อีกใบแบ่งตามกะ: เหลือเฉพาะ Stamping › L-01 › M-1 */
  const r = customAggregate({ id: 'B', type: 'custom', src: 'downtime', dim: 'shift', measure: 'dt_min', chart: 'bar' }, { ...base, keep: keepOfSel(sel) });
  assert.equal(r.total, 30);
  /* เลือกไลน์ (ระดับกะ) จากชั้นส่วนงาน → การ์ด OEE สำเร็จรูปกรองทั้ง 2 ชั้น */
  const sel2 = selOf({ id: 'A', dim: 'line' }, { key: 'L-01', label: 'L-01' }, 'day', extraOfPath(path.slice(0, 1)));
  assert.deepEqual(applySelToProd(base, sel2, lines).sessions.map(s => s.id), ['s1', 's2']);
});
