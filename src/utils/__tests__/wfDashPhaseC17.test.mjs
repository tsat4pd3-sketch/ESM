/* 📦 wfDashCustom เฟส C ข้อ 17 (22/12 · user "ทำตามที่เสนอ") — ช่วงยาวรวมใบ downtime ฝั่งฐาน
   ตัวจำลอง `rollup()` ทำตามกติกาเดียวกับ SQL `wf_dash_dt_rollup` (supabase/migrations/20261222_wf_dash_dt_rollup_dr.sql)
   แล้วเทียบว่าการ์ดได้ตัวเลขเท่าโหลดใบดิบทุกมิติที่ฟังก์ชันรองรับ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customAggregate, normalizeCustom, dtRollupPlan, rowCount, DT_ROLLUP_MIN_DAYS } from '../wfDashCustom.js';

const SESS = [
  { id: 's1', line_name: 'L-01', work_date: '2026-03-02', shift: 'day', status: 'closed' },
  { id: 's2', line_name: 'L-01', work_date: '2026-07-15', shift: 'night', status: 'closed' },
  { id: 's3', line_name: 'L-02', work_date: '2026-11-20', shift: 'day', status: 'open' },
];
const T = (name, category) => ({ name_th: name, category, planned_cap_min: null });
const DT = [
  { id: 1, session_id: 's1', machine_no: 'M1', dt_category: null, duration_min: 10, ended_at: '2026-03-02T02:00:00Z', description: 'เปลี่ยนแม่พิมพ์', dr_downtime_types: T('เปลี่ยนแม่พิมพ์', 'planned') },
  { id: 2, session_id: 's1', machine_no: 'M1', dt_category: null, duration_min: 15, ended_at: '2026-03-02T03:00:00Z', description: 'ซ้ำ', dr_downtime_types: T('เปลี่ยนแม่พิมพ์', 'planned') },
  { id: 3, session_id: 's1', machine_no: ' m1 ', dt_category: 'unplanned', duration_min: 7.5, ended_at: '2026-03-02T04:00:00Z', description: 'x', dr_downtime_types: T('เครื่องเสีย', 'unplanned') },
  { id: 4, session_id: 's1', machine_no: '', dt_category: null, duration_min: 5, ended_at: '2026-03-02T05:00:00Z', description: '', dr_downtime_types: T('อื่นๆ', 'unplanned') },
  { id: 5, session_id: 's1', machine_no: null, dt_category: null, duration_min: 4, ended_at: '2026-03-02T06:00:00Z', description: '', dr_downtime_types: T('อื่นๆ', 'unplanned') },
  { id: 6, session_id: 's2', machine_no: 'M2', dt_category: '', duration_min: null, ended_at: '2026-07-15T13:00:00Z', description: 'ไม่ได้กรอกนาที', dr_downtime_types: T('รอวัตถุดิบ', null) },
  { id: 7, session_id: 's2', machine_no: 'M2', dt_category: 'planned', duration_min: 30, ended_at: null, description: '', dr_downtime_types: T('รอวัตถุดิบ', null) },
  { id: 8, session_id: 's3', machine_no: 'M3', dt_category: null, duration_min: null, ended_at: null, started_at: '2026-11-20T01:00:00Z', description: 'ยังหยุดอยู่', dr_downtime_types: T('เครื่องเสีย', 'unplanned') },
];

/** ตัวจำลอง SQL: ใบปิด = รวมนาที (ว่าง = 0) + นับใบ · ใบเปิด = ทีละใบ · เก็บเฉพาะช่องที่ขอ */
function rollup(rows, { machine, cat }) {
  const out = new Map(), open = [];
  for (const d of rows) {
    const k = {
      session_id: d.session_id, machine_no: machine ? d.machine_no : null, dt_category: cat ? d.dt_category : null,
      name_th: machine ? d.dr_downtime_types?.name_th ?? null : null, t_cat: cat ? d.dr_downtime_types?.category ?? null : null,
    };
    const shape = (x) => ({ session_id: x.session_id, machine_no: x.machine_no, dt_category: x.dt_category,
      dr_downtime_types: { name_th: x.name_th, category: x.t_cat } });
    if (!(d.ended_at || d.duration_min != null)) { open.push({ ...shape(k), duration_min: null, ended_at: null, started_at: d.started_at, n_rows: 1 }); continue; }
    const key = JSON.stringify(k);
    const g = out.get(key) || { ...shape(k), duration_min: 0, ended_at: null, started_at: null, n_rows: 0 };
    g.duration_min += Number(d.duration_min) || 0; g.n_rows += 1;
    if (d.ended_at && (!g.ended_at || d.ended_at > g.ended_at)) g.ended_at = d.ended_at;
    out.set(key, g);
  }
  return [...out.values(), ...open];
}

const base = { sessions: SESS, lines: [{ name: 'L-01', section: 'PD1' }, { name: 'L-02', section: 'PD2' }], from: '2026-01-01', to: '2026-12-31', scale: 'month', nowMs: Date.parse('2026-11-20T01:20:00Z') };
const strip = (r) => ({ total: r.total, rows: r.rows.map(x => [x.key, x.label, x.n, x.value, !!x.vague]), noMachine: r.notes.noMachine, openDt: r.notes.openDt, vague: r.notes.vague });

test('ใบดิบ vs ฐานรวม: นาที/จำนวนครั้ง ตรงกันทุกมิติที่รองรับ (ไลน์ · เวลา · กะ · ส่วนงาน · เครื่อง · ในแผน/นอกแผน)', () => {
  for (const dim of ['none', 'line', 'time', 'shift', 'section', 'machine', 'dt_cat']) {
    for (const measure of ['dt_min', 'dt_count']) {
      const c = normalizeCustom({ src: 'downtime', dim, measure, chart: 'table', topN: 0 });
      const plan = dtRollupPlan([{ type: 'custom', ...c }], base.from, base.to);
      assert.ok(plan, `${dim} ต้องรวมฝั่งฐานได้`);
      const raw = strip(customAggregate(c, { ...base, downtimes: DT }));
      const rolled = strip(customAggregate(c, { ...base, downtimes: rollup(DT, plan) }));
      assert.deepEqual(rolled, raw, `${dim} · ${measure}`);
    }
  }
});

test('ฐานรวมแล้วแถวน้อยลงจริง · rowCount นับใบจริง', () => {
  const r = rollup(DT, { machine: false, cat: false });
  assert.equal(r.length, 3);                        // s1 · s2 · ใบเปิด s3
  assert.equal(r.reduce((s, x) => s + rowCount(x), 0), DT.length);
  assert.equal(rowCount({}), 1);
  assert.equal(rowCount(null), 1);
});

test('dtRollupPlan: ช่วงสั้น · ประเภท downtime · การ์ดพาเรโตเก่า = โหลดใบดิบ · ขอเครื่อง/หมวดตามที่หน้าใช้', () => {
  const dt = (dim, extra = {}) => ({ type: 'custom', src: 'downtime', dim, measure: 'dt_min', ...extra });
  assert.equal(dtRollupPlan([dt('line')], '2026-12-01', '2026-12-31'), null);
  assert.ok(DT_ROLLUP_MIN_DAYS > 31);
  assert.equal(dtRollupPlan([dt('dt_type')], '2026-01-01', '2026-12-31'), null);
  assert.equal(dtRollupPlan([dt('time', { dim2: 'dt_type' })], '2026-01-01', '2026-12-31'), null);
  assert.equal(dtRollupPlan([dt('time'), { type: 'dt_pareto' }], '2026-01-01', '2026-12-31'), null);
  assert.equal(dtRollupPlan([{ type: 'custom', src: 'session', dim: 'line', measure: 'oee' }], '2026-01-01', '2026-12-31'), null);
  assert.deepEqual(dtRollupPlan([dt('time')], '2026-01-01', '2026-12-31'), { machine: false, cat: false });
  assert.deepEqual(dtRollupPlan([dt('shift')], '2026-01-01', '2026-12-31'), { machine: false, cat: false });
  /* ไลน์/ส่วนงาน เจาะลงถึงเครื่องได้ ⇒ ต้องแยกเครื่องไว้ */
  assert.deepEqual(dtRollupPlan([dt('line')], '2026-01-01', '2026-12-31'), { machine: true, cat: false });
  assert.deepEqual(dtRollupPlan([dt('section')], '2026-01-01', '2026-12-31'), { machine: true, cat: false });
  /* การ์ดอื่นในหน้าแบ่งตามในแผน/นอกแผน ⇒ กรองข้ามการ์ดได้ ต้องแยกหมวด */
  assert.deepEqual(dtRollupPlan([dt('time'), dt('dt_cat')], '2026-01-01', '2026-12-31'), { machine: false, cat: true });
});

test('การ์ดเจาะลง ไลน์ → เครื่อง บนฐานรวม = ตัวเลขเท่าใบดิบ', () => {
  const c = normalizeCustom({ src: 'downtime', dim: 'line', measure: 'dt_min', chart: 'bar', topN: 0 });
  const plan = dtRollupPlan([{ type: 'custom', ...c }], base.from, base.to);
  const keep = [{ dim: 'line', key: 'L-01' }];
  const m = normalizeCustom({ ...c, dim: 'machine' });
  const raw = strip(customAggregate(m, { ...base, keep, downtimes: DT }));
  const rolled = strip(customAggregate(m, { ...base, keep, downtimes: rollup(DT, plan) }));
  assert.deepEqual(rolled, raw);
});
