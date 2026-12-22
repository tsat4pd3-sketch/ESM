/* 🗂️ wfDashCustom เฟส C ข้อ 18 (22/12 · user "ทำเลยสิ") — แหล่งใหม่: แจ้งซ่อม MTN · สต็อก Store · QA NCR/เคลม · 5S · 100P
   ค่าต้องตรงกับสูตรกลาง (techRepairMin · isMoOpen · isOpenQaDoc) · รายการที่ไม่นับต้องนับให้จอเขียน */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customAggregate, customError, normalizeCustom, customExtraSrcs, canSeeSource, drillTable, CUSTOM_SOURCES } from '../wfDashCustom.js';
import { techRepairMin } from '../mtnVendor.js';

const RANGE = { from: '2026-12-01', to: '2026-12-31', scale: 'day' };
const card = (x) => normalizeCustom({ type: 'custom', chart: 'bar', ...x });

test('ทุกแหล่งใหม่มีหน้าเจ้าของ + ขอบเขต · การ์ดที่ใช้ = โหลด · เปิดหน้าไม่ได้ = เห็นไม่ได้', () => {
  for (const k of ['mtn', 'store', 'qa', 'claim', 'act5s', 'act100p']) {
    const s = CUSTOM_SOURCES.find(x => x.key === k);
    assert.ok(s?.page && s.scope, k);
  }
  assert.deepEqual(customExtraSrcs([{ type: 'custom', src: 'qa' }, { type: 'custom', src: 'session' }, { type: 'custom', src: 'mtn' }, { type: 'custom', src: 'qa' }]), ['mtn', 'qa']);
  assert.equal(canSeeSource('session', () => false), true);   // แหล่งเดิมไม่ผูกหน้า
  assert.equal(canSeeSource('qa', (p) => p === '/qa'), true);
  assert.equal(canSeeSource('mtn', (p) => p === '/qa'), false);
});

const MO = (id, line, report, accept, done, status = 'closed', extra = {}) => ({ id, mo_no: `MO-${id}`, line_name: line, report_at: report, accept_at: accept, repair_done_at: done, status, problem_group: 'ไฟฟ้า', machine_no: 'P-01', ...extra });

test('แจ้งซ่อม MTN: นับตามวันทำงาน (ตัด 08:00) · ใบค้าง = isMoOpen · MTTR = techRepairMin ของกลาง', () => {
  const rows = [
    MO(1, 'L-01', '2026-12-02T09:00:00+07:00', '2026-12-02T09:10:00+07:00', '2026-12-02T10:10:00+07:00'),
    MO(2, 'L-01', '2026-12-03T07:30:00+07:00', '2026-12-03T07:40:00+07:00', '2026-12-03T08:10:00+07:00'),   // ก่อน 08:00 = วันทำงาน 2/12
    MO(3, 'L-02', '2026-12-02T11:00:00+07:00', null, null, 'pending', { problem_group: '' }),
    MO(4, 'L-02', '2026-11-30T09:00:00+07:00', null, null, 'pending'),   // นอกช่วง
  ];
  const data = { ...RANGE, mtnRows: rows };
  const byTime = customAggregate(card({ src: 'mtn', dim: 'time', measure: 'mo_count' }), data);
  assert.equal(byTime.rows.find(x => x.key === '2026-12-02').value, 3);
  assert.equal(byTime.total, 3);
  const open = customAggregate(card({ src: 'mtn', dim: 'line', measure: 'mo_open' }), data);
  assert.deepEqual(open.rows.map(x => [x.key, x.value]), [['L-01', 0], ['L-02', 1]]);
  const ttr = customAggregate(card({ src: 'mtn', dim: 'none', measure: 'mo_ttr' }), data);
  const want = (techRepairMin(rows[0]) + techRepairMin(rows[1])) / 2;
  assert.equal(ttr.total, Math.round(want * 10) / 10);
  assert.equal(ttr.notes.ttrNone, 1);   // ใบ 3 ยังไม่รับงาน = วัดไม่ได้ ไม่อยู่ในค่าเฉลี่ย (ไม่ใช่ 0)
  const grp = customAggregate(card({ src: 'mtn', dim: 'mo_group', measure: 'mo_count' }), data);
  assert.equal(grp.rows.at(-1).vague, true);   // ไม่ระบุกลุ่ม = ท้ายลิสต์
  const st = customAggregate(card({ src: 'mtn', dim: 'open_state', measure: 'mo_count' }), data);
  assert.deepEqual(Object.fromEntries(st.rows.map(x => [x.key, x.value])), { closed: 2, open: 1 });
  const dt = drillTable(card({ src: 'mtn', dim: 'none', measure: 'mo_count' }), byTime.rows.flatMap(x => x.items));
  assert.equal(dt.cols.length, dt.rows[0].length);
});

test('สต็อก Store: นับเฉพาะที่อนุมัติ · ชิ้นต้องเลือกประเภทเดียว (คนละความหมาย รวมไม่ได้)', () => {
  const rows = [
    { id: 1, work_date: '2026-12-02', line_name: 'L-01', mat_no: 'A1', type: 'issue', qty: 100, status: 'approved' },
    { id: 2, work_date: '2026-12-02', line_name: 'L-01', mat_no: 'A1', type: 'consume', qty: 60, status: 'approved' },
    { id: 3, work_date: '2026-12-03', line_name: 'L-02', mat_no: 'B2', type: 'issue', qty: 50, status: 'pending' },
    { id: 4, work_date: '2026-12-03', line_name: 'L-02', mat_no: 'B2', type: 'issue', qty: 40, status: 'approved' },
  ];
  assert.match(customError(card({ src: 'store', dim: 'line', measure: 'st_qty' })), /ประเภท/);
  const c = card({ src: 'store', dim: 'mat', measure: 'st_qty', stType: 'issue' });
  assert.equal(customError(c), null);
  const r = customAggregate(c, { ...RANGE, storeRows: rows });
  assert.deepEqual(r.rows.map(x => [x.key, x.value]), [['A1', 100], ['B2', 40]]);
  assert.equal(r.notes.stNotApproved, 1);
  const n = customAggregate(card({ src: 'store', dim: 'st_type', measure: 'st_count' }), { ...RANGE, storeRows: rows });
  assert.equal(n.total, 3);
  /* สูตรที่ใช้ชิ้นก็ต้องเลือกประเภท */
  assert.match(customError(card({ src: 'store', dim: 'none', measure: 'calc', calc: { a: 'st_qty', op: '/', b: 'st_count' } })), /ประเภท/);
});

test('QA NCR/เคลม: ใบยกเลิกไม่นับ (นับให้จอเขียน) · ใบไม่ระบุไลน์ยังนับ · ยังไม่ปิด = isOpenQaDoc', () => {
  const ncr = [
    { id: 'a', ncr_no: 'N1', report_date: '2026-12-02', line_name: 'L-01', source: 'IPQC', severity: 'major', qty_ng: 5, status: 'open' },
    { id: 'b', ncr_no: 'N2', report_date: '2026-12-05', line_name: null, source: 'IPQC', severity: 'minor', qty_ng: 3, status: 'closed' },
    { id: 'c', ncr_no: 'N3', report_date: '2026-12-06', line_name: 'L-01', source: 'IPQC', severity: 'minor', qty_ng: 9, status: 'cancelled' },
  ];
  const r = customAggregate(card({ src: 'qa', dim: 'line', measure: 'ncr_qty' }), { ...RANGE, ncrRows: ncr });
  assert.equal(r.total, 8);
  assert.equal(r.notes.qaCancelled, 1);
  assert.equal(r.rows.at(-1).vague, true);   // ไม่ระบุไลน์ = ท้ายลิสต์ แต่ยังนับ
  const o = customAggregate(card({ src: 'qa', dim: 'none', measure: 'ncr_open' }), { ...RANGE, ncrRows: ncr });
  assert.equal(o.total, 1);
  const cl = customAggregate(card({ src: 'claim', dim: 'customer', measure: 'claim_qty' }),
    { ...RANGE, claimRows: [{ id: 'x', claim_date: '2026-12-10', customer: 'OEM-A', qty_claim: 12, status: 'open' }, { id: 'y', claim_date: '2026-12-11', customer: '', qty_claim: 1, status: 'closed' }] });
  assert.deepEqual(cl.rows.map(x => [x.key, x.value]), [['OEM-A', 12], ['', 1]]);
});

test('5S: คะแนนเฉลี่ยเฉพาะใบที่ตรวจเสร็จ (กติกา monthly() ของหน้า 5S · ทศนิยม 2) · ใบไม่เสร็จนับให้จอเขียน', () => {
  const s5 = [
    { act_audit: 1, audit_no: 'A1', audit_type: 'SELF', audited_at: '2026-12-02T03:00:00Z', percent_score: 80, status: 'COMPLETED', area_name: 'Press', area_type: 'factory' },
    { act_audit: 2, audit_no: 'A2', audit_type: 'COMMITTEE', audited_at: '2026-12-03T03:00:00Z', percent_score: 91.333, status: 'COMPLETED', area_name: 'Press', area_type: 'factory' },
    { act_audit: 3, audit_no: 'A3', audit_type: 'SELF', audited_at: '2026-12-04T03:00:00Z', percent_score: 10, status: 'DRAFT', area_name: 'Office', area_type: 'office' },
  ];
  const r = customAggregate(card({ src: 'act5s', dim: 's5_area', measure: 's5_score' }), { ...RANGE, s5Rows: s5 });
  assert.equal(r.total, 85.67);
  assert.equal(r.notes.s5NotDone, 1);
  const t = customAggregate(card({ src: 'act5s', dim: 's5_type', measure: 's5_count' }), { ...RANGE, s5Rows: s5 });
  assert.deepEqual(t.rows.map(x => x.label).sort(), ['กรรมการตรวจ', 'ตรวจตนเอง']);
});

test('100P: ยอดลดรายเดือนตามปีของโครงการ · นอกช่วงไม่นับ · แบ่งตาม 100P / CR', () => {
  const p = [
    { project_id: 1, year: 2026, month: 12, amount: 1000, kind: '100P', department: 'PD3', grp_name: 'G1', name: 'X' },
    { project_id: 2, year: 2026, month: 12, amount: 500, kind: 'CR', department: 'PD3', grp_name: 'G1', name: 'Y' },
    { project_id: 1, year: 2026, month: 11, amount: 700, kind: '100P', department: 'PD3', grp_name: 'G1', name: 'X' },
  ];
  const r = customAggregate(card({ src: 'act100p', dim: 'p_kind', measure: 'p_saving' }), { ...RANGE, p100Rows: p });
  assert.deepEqual(r.rows.map(x => [x.key, x.value]), [['100P', 1000], ['CR', 500]]);
  const m = customAggregate(card({ src: 'act100p', dim: 'kpi_month', measure: 'p_saving' }), { from: '2026-11-01', to: '2026-12-31', scale: 'month', p100Rows: p });
  assert.deepEqual(m.rows.map(x => x.value), [700, 1500]);
});
