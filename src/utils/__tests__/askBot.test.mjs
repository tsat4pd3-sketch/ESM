import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseQuestion, periodFromText, defaultPeriod, matchSubject, oeeSummary, downtimeTop, productionTotals,
  rankLinesByOee, openDowntimeList, moOpenSummary, fourMPendingSummary, defectTop, attendanceSummary, makeShiftOf, applyHelpers, scrapReportSummary, prodNoFromText, claimsForPart, claimLotMatch, lotRefParse, periodOnlyHints } from '../askBot.js';
import { dtOpenKind } from '../downtimeRules.js';

/* 💬 แชทถามข้อมูล ขั้นที่ 1 (19/11) — ล็อกตัวอ่านคำถาม + สูตรรวมผล
   ⚠️ ตรึงวันที่เองทุกเคส ห้ามอ้าง new Date() (รอบ "นาฬิกา +400 วัน") */
const T = '2026-11-19';   // วันพฤหัส

test('ประโยคจริงจาก user อ่านได้ครบ: เจตนา + ช่วง + ชื่อ', () => {
  const q = parseQuestion('ขอยอดผลิตงาน apron assy 060 ของเดือน 10 ที', T);
  assert.equal(q.intent, 'production');
  assert.equal(q.period.from, '2026-10-01');
  assert.equal(q.period.to, '2026-10-31');
  assert.equal(q.subject, 'apron assy 060');
  const q2 = parseQuestion('เดือนนี้ ผลิตงาน apron 060 ไปกี่ชิ้นแล้ว', T);
  assert.equal(q2.intent, 'production');
  assert.equal(q2.subject, 'apron 060');
  assert.deepEqual([q2.period.from, q2.period.to], ['2026-11-01', T], 'เดือนนี้ตัดที่วันนี้ ไม่ลากไปอนาคต');
});

test('เจตนา: OEE มาก่อนยอดผลิต · downtime สะกดได้หลายแบบ · ไม่รู้จัก = null (ไม่เดา)', () => {
  assert.equal(parseQuestion('oee HDF1 วันนี้', T).intent, 'oee');
  assert.equal(parseQuestion('oee การผลิต HDF1', T).intent, 'oee');
  for (const s of ['downtime สูงสุด', 'ดาวไทม์อะไรสูงสุด', 'ดาวน์ไทม์', 'เครื่องหยุดอะไรมากสุด'])
    assert.equal(parseQuestion(s, T).intent, 'downtime_top', s);
  assert.equal(parseQuestion('ยอดขายเดือนนี้', T).intent, null);
  assert.equal(parseQuestion('สวัสดี', T).intent, null);
});

test('ไม่ระบุช่วง = null + บอกค่าตั้งต้นของคำถามนั้น (จอต้องเขียนว่าใช้ค่าไหน)', () => {
  const q = parseQuestion('ดาวไทม์อะไรสูงสุด', T);
  assert.equal(q.period, null);
  assert.equal(q.periodDefault, 'week');
  const d = defaultPeriod('week', T);
  assert.deepEqual([d.from, d.to, d.explicit], ['2026-11-16', T, false]);
});

test('ช่วงเวลา: เดือนระบุ · พ.ศ. · ชื่อเดือนไทย · เดือนที่ยังมาไม่ถึง = error (ห้ามเดาเป็นปีที่แล้ว)', () => {
  assert.deepEqual(periodFromText('ต.ค. 2569', T).from, '2026-10-01');
  assert.deepEqual(periodFromText('ตุลาคม', T).to, '2026-10-31');
  assert.equal(periodFromText('เดือน 2/2024', T).to, '2024-02-29', 'ปีอธิกสุรทิน');
  assert.ok(periodFromText('เดือน 12', T).error, 'ธ.ค. ปีนี้ยังมาไม่ถึง');
  assert.ok(periodFromText('เดือน 13', T).error);
  assert.deepEqual([periodFromText('เมื่อวาน', T).from], ['2026-11-18']);
  assert.deepEqual([periodFromText('เดือนที่แล้ว', '2026-01-10').from], ['2025-12-01'], 'ข้ามปี');
  assert.equal(periodFromText('hdf1', T), null);
});

test('ตัดคำฟุ่มเฟือยฝั่งอังกฤษแบบทั้งคำเท่านั้น — ชื่อที่มีคำนั้นอยู่ข้างในต้องไม่ถูกกิน', () => {
  assert.equal(parseQuestion('oee TOPPER line วันนี้', T).subject, 'topper');
  assert.equal(parseQuestion('ยอดผลิต MONTHLY-A', T).subject, 'monthly-a');
});

const LINES = [
  { name: 'HDF1' }, { name: 'HDF2' },
  { name: 'APRON ASSY 060' }, { name: 'APRON ASSY 061' },
];
const PRODUCTS = [
  { mat_no: '10100384', name: 'REINF APRON RH', p_no: 'MB3B-16C274-CF' },
  { mat_no: '10100385', name: 'REINF APRON RH', p_no: 'MB3B-16C274-CF' },   // สินค้าเดียวกัน คนละลูกค้า
  { mat_no: '90031601', name: 'OP HDF', p_no: 'X', is_operation: true },
];

test('ค้นชื่อ: ตรงตัวเดียวตอบเลย · หลายตัว = ให้เลือก (ห้ามเดา) · ตรงเป๊ะชนะ "มีคำนี้ข้างใน"', () => {
  assert.equal(matchSubject('hdf1', { lines: LINES }).pick.name, 'HDF1');
  assert.equal(matchSubject('apron assy 060', { lines: LINES, products: PRODUCTS }).pick.name, 'APRON ASSY 060');
  const many = matchSubject('hdf', { lines: LINES });
  assert.equal(many.pick, null);
  assert.deepEqual(many.choices.map(c => c.name), ['HDF1', 'HDF2']);
  assert.equal(matchSubject('zzz', { lines: LINES }).pick, null);
  assert.equal(matchSubject('zzz', { lines: LINES }).choices.length, 0);
});

test('ค้นพาร์ท: สินค้าเดียวกันหลาย MAT (แกน p_no) = ตัวเลือกเดียว · ชั้น OP ไม่ใช่พาร์ท', () => {
  const m = matchSubject('mb3b-16c274', { lines: LINES, products: PRODUCTS });
  assert.equal(m.pick.kind, 'part');
  assert.deepEqual(m.pick.mats.sort(), ['10100384', '10100385']);
  assert.equal(matchSubject('op hdf', { lines: [], products: PRODUCTS }).pick, null);
  const amb = matchSubject('apron', { lines: LINES, products: PRODUCTS });
  assert.equal(amb.pick, null, 'ชื่อไลน์กับพาร์ทชนกัน = ให้เลือก');
  assert.equal(amb.choices.length, 3);
  assert.equal(matchSubject('hdf1', { lines: LINES, products: PRODUCTS, kinds: ['line'] }).pick.kind, 'line');
});

test('OEE รวม = ถ่วงน้ำหนักตามกะ (ห้ามเฉลี่ย % ตรงๆ) · กะไม่มีค่า stamp ไม่นับแต่ต้องบอกจำนวน', () => {
  const s = oeeSummary([
    { oee: 80, oee_a: 90, oee_p: 90, oee_q: 99, shift_min: 600, actual_qty: 900, qty_ng: 0 },
    { oee: 40, oee_a: 50, oee_p: 90, oee_q: 99, shift_min: 200, actual_qty: 100, qty_ng: 0 },
    { oee: null, shift_min: 600 },
  ]);
  assert.equal(s.n, 2);
  assert.equal(s.oee, 70, '(80×600 + 40×200)/800');
  assert.equal(s.noStamp, 1);
  assert.equal(oeeSummary([]).oee, null, 'ไม่มีกะ = null ไม่ใช่ 0');
});

test('downtime สูงสุด: ไม่นับหยุดตามแผน · "อื่นๆ" แตกตามเครื่อง ไม่ขึ้นอันดับ 1 เป็นก้อนเดียว', () => {
  const T1 = { name_th: 'แม่พิมพ์เสีย', category: 'unplanned' };
  const OTHER = { name_th: 'อื่นๆ', category: 'unplanned' };
  const r = downtimeTop([
    { duration_min: 30, dr_downtime_types: T1 },
    { duration_min: 50, dr_downtime_types: OTHER, machine_no: 'SW10' },
    { duration_min: 50, dr_downtime_types: OTHER, machine_no: 'SW11' },
    { duration_min: 500, dr_downtime_types: { name_th: 'ประชุม', category: 'planned' } },
  ]);
  assert.equal(r.total, 130);
  assert.equal(r.plannedExcluded, 1);
  assert.equal(r.top.length, 3, 'อื่นๆ 2 เครื่อง = 2 แท่ง');
  assert.ok(!r.top.some(e => e.name === 'อื่นๆ'), 'ห้ามมีแท่ง "อื่นๆ" ก้อนเดียว');
  assert.equal(r.trash.vague, 2);
});

test('ยอดผลิต = ชิ้น: งานคู่ RH/LH นับแยก · ชั้น OP ยุบเข้าพาร์ทจริง · ใบไม่มี MAT ยังนับ', () => {
  const conf = (mat_no, qty) => ({ mat_no, status: 'confirmed', qty, qty_ok: qty });
  const t = productionTotals([
    conf('RH', 100), conf('LH', 100),                   // คู่ — ห้ามยุบเหลือ 100
    conf('OP1', 50), conf('OP2', 50),                   // 2 ขั้นของชิ้นเดียวกัน (พาร์ทจริงไม่อยู่ในชุด) = 50
    { mat_no: null, status: 'open', qty_actual: 7 },
  ], { OP1: { parent: 'FG' }, OP2: { parent: 'FG' } });
  assert.equal(t.total, 100 + 100 + 50 + 7);
  assert.equal(t.noMat, 7);
  assert.equal(productionTotals([]).total, 0);
});

test('OEE รวม: หยุดตามแผนลดน้ำหนักกะผ่าน dtMinBySession (ไม่ใช่รวมนาทีเอง)', () => {
  const S = (id, oee) => ({ id, oee, oee_a: oee, oee_p: 100, oee_q: 100, shift_min: 600, work_date: '2026-11-10', shift: 'day', start_time: '2026-11-10T01:00:00Z', actual_qty: 1 });
  const dts = [{ session_id: 'a', duration_min: 300, started_at: '2026-11-10T02:00:00Z', ended_at: '2026-11-10T07:00:00Z',
    dr_downtime_types: { name_th: 'PM', category: 'planned', planned_cap_min: null } }];
  const s = oeeSummary([S('a', 90), S('b', 60)], dts, []);
  assert.equal(s.oee, 70, 'กะ a น้ำหนัก 300 · กะ b 600 ⇒ (90×300+60×600)/900');
});

test('downtime สูงสุด: หยุดตามแผนเกินเพดานของประเภท = ส่วนเกินนับเป็นนอกแผน', () => {
  const r = downtimeTop([{ duration_min: 50, dr_downtime_types: { name_th: 'Set up Machine', category: 'planned', planned_cap_min: 30 } }]);
  assert.equal(r.total, 20);
  assert.equal(r.overMin, 20);
  assert.equal(r.plannedExcluded, 0);
});

test('ชื่อไทยต้องไม่ถูกตัดกลางพยางค์ · ตัวเลขต้องตรงทั้งตัว (เคสจริงตอนลองถาม 19/11)', () => {
  assert.equal(parseQuestion('oee ชุดที่ 1 เดือนนี้', T).subject, 'ชุดที่ 1');
  const L = [{ name: 'APRON ชุดที่ 1' }, { name: 'APRON ชุดที่ 10' }, { name: 'APRON ชุดที่ 12' }];
  assert.equal(matchSubject('ชุดที่ 1', { lines: L }).pick.name, 'APRON ชุดที่ 1');
  assert.equal(matchSubject('060', { lines: [{ name: 'APRON 060' }, { name: 'APRON 0601' }] }).pick.name, 'APRON 060');
});

test('รอบ 2: จับเจตนาใหม่ 6 แบบ · ลำดับความหมาย (ต่ำสุด ก่อน oee · ตอนนี้ ก่อน downtime สูงสุด)', () => {
  const k = (s) => parseQuestion(s, T).intent;
  assert.equal(k('oee ต่ำสุด วันนี้'), 'oee_lowest');
  assert.equal(k('ไลน์ไหน oee แย่ที่สุด เดือนนี้'), 'oee_lowest');
  assert.equal(k('oee HDF1'), 'oee');
  assert.equal(k('เครื่องหยุดตอนนี้'), 'down_now');
  assert.equal(k('ตอนนี้มีเครื่องไหนหยุดอยู่บ้าง'), 'down_now');
  assert.equal(parseQuestion('ตอนนี้มีเครื่องไหนหยุดอยู่บ้าง', T).subject, '', 'ไม่มีชื่อไลน์ = ทั้งขอบเขต');
  assert.equal(k('downtime สูงสุด'), 'downtime_top');
  assert.equal(k('MO ค้าง HDF1'), 'mo_open');
  assert.equal(k('ใบแจ้งซ่อมค้างกี่ใบ'), 'mo_open');
  assert.equal(k('moon'), null, '"mo" ต้องเป็นคำเดี่ยว');
  assert.equal(k('4M ค้าง'), 'fourm_pending');
  assert.equal(k('ของเสียสูงสุด สัปดาห์นี้'), 'defect_top');
  assert.equal(k('ng มากสุด hdf1'), 'defect_top');
  assert.equal(k('มาทำงานกี่คน HDF1'), 'attendance');
});

test('ตัวย่อเดือนไม่มีจุดต้องไม่ถูกอ่านเป็นเดือน ("ซ่อมค้าง" มี "มค")', () => {
  assert.equal(parseQuestion('ใบแจ้งซ่อมค้างกี่ใบ', T).period, null);
  assert.equal(periodFromText('ม.ค.', T).from, '2026-01-01');
});

test('รอบ 2: ไลน์ OEE ต่ำสุด = ไลน์ละ oeeSummary เรียงต่ำ→สูง · ไลน์ไม่มีค่าแยกออก', () => {
  const S = (id, line, oee) => ({ id, line_name: line, oee, shift_min: 600 });
  const r = rankLinesByOee([S(1, 'A', 80), S(2, 'B', 50), S(3, 'B', 70), S(4, 'C', null)]);
  assert.deepEqual(r.ranked.map(x => [x.line, x.oee]), [['B', 60], ['A', 80]]);
  assert.deepEqual(r.noValue, ['C']);
});

test('รอบ 2: เครื่องหยุดตอนนี้ — กะปิดแล้ว = ลืมปิดรายการ (ไม่นับเป็นเครื่องหยุด แต่ไม่ซ่อน)', () => {
  const now = Date.parse('2026-11-19T03:00:00Z');
  const row = (st, at) => ({ machine_no: 'SW10', started_at: at, ended_at: null, duration_min: null,
    production_sessions: { line_name: 'HDF1', status: st }, dr_downtime_types: { name_th: 'แม่พิมพ์เสีย', category: 'unplanned' } });
  const r = openDowntimeList([row('open', '2026-11-19T02:00:00Z'), row('closed', '2026-11-18T02:00:00Z'),
    { ...row('open', '2026-11-19T02:30:00Z'), ended_at: '2026-11-19T02:40:00Z', duration_min: 10 }],
  now, d => dtOpenKind(d, d.production_sessions?.status));
  assert.equal(r.open.length, 1);
  assert.equal(Math.round(r.open[0].min), 60);
  assert.equal(r.forgotten.length, 1);
});

test('รอบ 2: MO ค้าง นับตามสถานะในชุดเปิด · สถานะที่ไม่รู้จักแยกนับ ห้ามเดา', () => {
  const now = Date.parse('2026-11-19T00:00:00Z');
  const r = moOpenSummary([
    { status: 'pending', created_at: '2026-11-09T00:00:00Z' }, { status: 'pending', created_at: '2026-11-18T00:00:00Z' },
    { status: 'repairing', created_at: '2026-11-17T00:00:00Z' }, { status: 'แปลก' },
  ], now);
  assert.equal(r.total, 3);
  assert.deepEqual(r.list.map(e => [e.status, e.n, e.oldestDays]), [['pending', 2, 10], ['repairing', 1, 2]]);
  assert.equal(r.unknown, 1);
});

test('รอบ 2: 4M ค้าง — แยกรอหัวหน้า/รอ QA และใบระบบ [Auto]', () => {
  const r = fourMPendingSummary([
    { status: 'pending', work_date: '2026-11-10', created_by: 'u1', line_name: 'A' },
    { status: 'pending_qa', work_date: '2026-11-18', created_by: null, description: '[Auto] x', line_name: 'A' },
    { status: 'approved', work_date: '2026-11-01', created_by: 'u1' },
  ], T);
  assert.deepEqual([r.total, r.pending, r.pending_qa, r.auto, r.oldestDays], [2, 1, 1, 1, 9]);
});

test('รอบ 2: ของเสียสูงสุด — "อื่นๆ/ไม่ระบุ" ไม่ติดอันดับ แต่ยังรวมในยอดและบอกจำนวน', () => {
  const r = defectTop([
    { qty_ng: 5, dr_defect_types: { name_th: 'รอยบุบ' } },
    { qty_ng: 50, dr_defect_types: { name_th: 'อื่นๆ' } },
    { qty_ng: 3, qty_suspect: 2, dr_defect_types: { name_th: 'Spot หลุด' } },
    { qty_ng: 4 },
  ]);
  assert.deepEqual(r.top.map(e => e.name), ['รอยบุบ', 'Spot หลุด']);
  assert.equal(r.total, 64);
  assert.equal(r.vagueQty, 54);
});

test('รอบ 2: มาทำงาน — แยก มา / แจ้งไม่มา / ยังไม่เช็ค (ห้ามรวมเป็น "ขาด")', () => {
  const name = { 1: 'HDF1', 2: 'HDF2' };
  const r = attendanceSummary(
    [{ id: 'a', line_id: 1 }, { id: 'b', line_id: 1 }, { id: 'c', line_id: 1 }, { id: 'd', line_id: 2 }, { id: 'e', line_id: 9 }],
    [{ employee_id: 'a', is_present: true }, { employee_id: 'b', is_present: false }],
    id => name[id] || null);
  assert.deepEqual([r.head, r.in, r.out, r.none], [4, 1, 1, 2]);
  assert.equal(r.lines[0].line, 'HDF1');
});

test('รอบ 2: เครื่องหยุดที่ไม่มีเวลาเริ่ม = ไม่ทราบ (null) ห้ามเป็น 0 นาที', () => {
  const r = openDowntimeList([{ machine_no: 'X', started_at: null, ended_at: null, duration_min: null,
    production_sessions: { line_name: 'A', status: 'open' } }], Date.parse('2026-11-19T00:00:00Z'), () => 'open');
  assert.equal(r.open[0].min, null);
});

test('ของเสีย: คำที่หน้างานพิมพ์จริง "งานเสีย" ต้องเข้าใจ (user ทัก 19/11)', () => {
  for (const s of ['วันนี้มีงานเสียอะไรบ้าง', 'งานเสีย', 'ชิ้นงานเสีย สัปดาห์นี้', 'reject เดือนนี้']) {
    const q = parseQuestion(s, T);
    assert.equal(q.intent, 'defect_top', s);
    assert.equal(q.subject, '', `${s} → ต้องไม่เหลือคำค้างไปค้นเป็นชื่อไลน์`);
  }
  assert.equal(parseQuestion('งานเสีย HDF1 วันนี้', T).subject, 'hdf1');
});

test('คำพ้องที่หน้างานพิมพ์ (user สั่ง 19/11 · ทาง ก) — เจตนาถูก และไม่เหลือคำค้างไปค้นเป็นชื่อ', () => {
  const cases = [
    ['ประสิทธิภาพ HDF1 วันนี้', 'oee', 'hdf1'], ['ไลน์ไหนประสิทธิภาพต่ำสุด', 'oee_lowest', ''],
    ['เครื่องเสียตอนนี้', 'down_now', ''], ['ไลน์ไหนหยุด', 'down_now', ''], ['เครื่องไหนดาวน์', 'down_now', ''],
    ['เครื่องพังอะไรบ่อย สัปดาห์นี้', 'downtime_top', ''], ['สาเหตุหยุดเดือนนี้', 'downtime_top', ''],
    ['หยุดนานสุด HDF1', 'downtime_top', 'hdf1'],
    ['งานซ่อมค้าง', 'mo_open', ''], ['รอช่างกี่ใบ', 'mo_open', ''], ['ช่างยังไม่มา', 'mo_open', ''],
    ['ของไม่ผ่านวันนี้', 'defect_top', ''],
    ['changing point ค้าง', 'fourm_pending', ''], ['ใบ 4M ค้าง', 'fourm_pending', ''], ['เปลี่ยน 4M รออนุมัติ', 'fourm_pending', ''],
    ['คนมากี่คน HDF1', 'attendance', 'hdf1'], ['ใครลาวันนี้', 'attendance', ''], ['กำลังคน HDF1', 'attendance', 'hdf1'], ['คนครบไหม', 'attendance', ''],
    ['ทำได้กี่ชิ้น HDF1', 'production', 'hdf1'], ['ผลิตได้เท่าไหร่ เดือนนี้ HDF1', 'production', 'hdf1'], ['ยอด HDF1 เดือนนี้', 'production', 'hdf1'],
  ];
  for (const [s, intent, subject] of cases) {
    const q = parseQuestion(s, T);
    assert.equal(q.intent, intent, s);
    assert.equal(q.subject, subject, s);
  }
  assert.equal(parseQuestion('ยอดขายเดือนนี้', T).intent, null, 'ยอดขาย ยังไม่มีเครื่องมือ — ต้องไม่ถูกตีเป็นยอดผลิต');
});

test('กะ (user สั่ง 20/11): กะเช้า/กะดึก/กะนี้ — กะนี้ต้องรู้กะปัจจุบันจากผู้เรียก ห้ามเดา', () => {
  const a = parseQuestion('oee HDF1 กะเช้า', T);
  assert.deepEqual([a.intent, a.subject, a.shift?.key], ['oee', 'hdf1', 'day']);
  const b = parseQuestion('ของเสียสูงสุด สัปดาห์นี้ กะดึก', T);
  assert.deepEqual([b.intent, b.subject, b.shift?.key, b.period.from], ['defect_top', '', 'night', '2026-11-16']);
  const c = parseQuestion('ยอดผลิต HDF1 กะนี้', T, { shiftNow: 'night' });
  assert.deepEqual([c.subject, c.shift?.key, c.period.from, c.period.to], ['hdf1', 'night', T, T], 'กะนี้ไม่บอกช่วง = วันนี้');
  assert.ok(parseQuestion('oee HDF1 กะนี้', T).error, 'ไม่รู้กะปัจจุบัน = ตอบไม่ได้ ห้ามเดา');
  assert.equal(parseQuestion('oee HDF1 วันนี้', T).shift, null, 'ไม่พูดถึงกะ = ทั้งวันเหมือนเดิม');
  assert.equal(parseQuestion('downtime กะเช้า เดือนนี้', T).subject, '');
});

test('มาทำงานแยกกะ (user สั่ง 20/11): กะของคนตามลำดับเดียวกับจอเช็คชื่อ · ไม่รู้กะ = แยกนับ ห้ามเดา', () => {
  const lines = [{ id: 1, name: 'HDF1', section: 'PD1' }, { id: 2, name: 'HDF1-A', parent_line_name: 'HDF1', section: 'PD1' }, { id: 3, name: 'X', section: 'PD9' }];
  const shiftOf = makeShiftOf({
    schedules: [{ line_id: 1, day_team: 'A' }],                 // HDF1 ทีม A เช้า · ไลน์ลูกตกทอด
    overrides: [{ employee_id: 'o', shift: 'day' }],             // คน B ที่สลับมาเช้ารายคน
    merges: [],
    lines,
  });
  const emps = [
    { id: 'a', line_id: 1, team: 'A' }, { id: 'b', line_id: 1, team: 'B' }, { id: 'c', line_id: 2, team: 'C' },
    { id: 'kid', line_id: 2, team: 'B' }, { id: 'o', line_id: 1, team: 'B' }, { id: 'u', line_id: 3, team: 'A' },
  ];
  assert.deepEqual(emps.map(shiftOf), ['day', 'night', 'day', 'night', 'day', null]);
  const name = Object.fromEntries(lines.map(l => [l.id, l.name]));
  const logs = [{ employee_id: 'a', is_present: true }, { employee_id: 'b', is_present: true }, { employee_id: 'u', is_present: true }];
  const day = attendanceSummary(emps, logs, id => name[id], { shift: 'day', shiftOf });
  assert.deepEqual([day.head, day.in, day.none, day.otherShift, day.unknownShift, day.unknownIn], [3, 1, 2, 2, 1, 1]);
  const night = attendanceSummary(emps, logs, id => name[id], { shift: 'night', shiftOf });
  assert.deepEqual([night.head, night.in], [2, 1]);
  const all = attendanceSummary(emps, logs, id => name[id]);
  assert.equal(all.head, 6, 'ไม่ระบุกะ = ทั้งวันเหมือนเดิม');
});

test('ยืมคน (user สั่ง 20/11): นับที่ไลน์ปลายทาง · กะ = กะที่ยืม · ทั้งวันไปคนละไลน์ = ต้นสังกัด ห้ามเดา', () => {
  const emps = [{ id: 'a', line_id: 1, team: 'A' }, { id: 'b', line_id: 1, team: 'A' }, { id: 'c', line_id: 1, team: 'A' }];
  const helpers = [
    { employee_id: 'a', to_line_id: 2, shift: 'night' },
    { employee_id: 'b', to_line_id: 2, shift: 'day' }, { employee_id: 'b', to_line_id: 3, shift: 'night' },
  ];
  const night = applyHelpers(emps, helpers, { shift: 'night' });
  assert.deepEqual(night.emps.map(e => [e.line_id, e._helperShift ?? null]), [[2, 'night'], [3, 'night'], [1, null]]);
  assert.equal(night.emps[0]._homeLineId, 1);
  assert.deepEqual([...night.otherShift], [], 'b ถูกยืมทั้ง 2 กะ = ย้ายแล้ว ไม่ใช่อีกกะ');
  const day = applyHelpers(emps, helpers, { shift: 'day' });
  assert.deepEqual([...day.otherShift], ['a'], 'a ถูกยืมเฉพาะกะดึก = อีกกะ ต้องให้จอเขียนบอก');
  const shiftOf = makeShiftOf({ schedules: [{ line_id: 1, day_team: 'A' }], lines: [{ id: 1, name: 'L1' }, { id: 2, name: 'L2' }, { id: 3, name: 'L3' }] });
  assert.equal(shiftOf(night.emps[0]), 'night', 'ทีม A เป็นกะเช้าตามตาราง แต่ถูกยืมไปกะดึก = นับกะดึก');
  const allDay = applyHelpers(emps, helpers);
  assert.deepEqual([allDay.moved, allDay.split], [1, 1]);
  assert.deepEqual(allDay.emps.map(e => e.line_id), [2, 1, 1]);
  assert.equal(emps[0].line_id, 1, 'ห้ามแก้แถวเดิม');
});

test('สแครป (user สั่ง 20/11 · ทำทั้ง 2): "สแครป" = ของเสียรายงานผลิต + ธงบอก · "ใบสแครป" = ใบรายงานของเสีย', () => {
  const a = parseQuestion('สแครปเดือนนี้ HDF1', T);
  assert.deepEqual([a.intent, a.subject, a.viaScrap], ['defect_top', 'hdf1', true]);
  assert.equal(parseQuestion('ของเสียสูงสุด', T).viaScrap, false);
  for (const s of ['ใบสแครป เดือนนี้', 'ใบ scrap HDF1', 'scrap report เดือน 10', 'ใบรายงานของเสีย สัปดาห์นี้']) {
    const q = parseQuestion(s, T);
    assert.equal(q.intent, 'scrap_report', s);
  }
  assert.equal(parseQuestion('ใบ scrap HDF1', T).subject, 'hdf1');
  assert.equal(parseQuestion('ใบสแครป เดือนนี้', T).subject, '');
});

test('สรุปใบสแครป: นับตามสถานะ · จับพาร์ทด้วย mat→part_no→ชื่อ · ยืนยันไม่เท่ายอด = บอก', () => {
  const r = scrapReportSummary(
    [{ id: 1, status: 'draft' }, { id: 2, status: 'approved' }, { id: 3, status: 'แปลก' }],
    [{ mat_no: 'M1', part_name: 'A', qty: 5, confirm_qty: 5 }, { mat_no: 'M1', qty: 3, confirm_qty: 2 },
     { part_no: 'NUT-6', part_name: 'นัต', qty: 10 }, { part_name: 'สกรู', qty: 1 }]);
  assert.deepEqual([r.reports, r.byStatus.draft, r.byStatus.approved, r.unknownStatus, r.total], [3, 1, 1, 1, 19]);
  assert.deepEqual(r.top.map(e => [e.key, e.qty]), [['NUT-6', 10], ['M1', 8], ['สกรู', 1]]);
  assert.equal(r.confirmDiffers, true);
});

test('"เมื่อกี้" (user สั่ง 20/11) = กะก่อนหน้ากะปัจจุบัน · ไม่รู้กะปัจจุบัน = ตอบไม่ได้ ห้ามเดา', () => {
  const a = parseQuestion('ของเสียเมื่อกี้', T, { shiftNow: 'day' });
  assert.deepEqual([a.intent, a.subject, a.shift?.key, a.period.from], ['defect_top', '', 'night', '2026-11-18'], 'ตอนนี้กะเช้า ⇒ กะดึกเมื่อวาน');
  const b = parseQuestion('oee HDF1 เมื่อกี้', T, { shiftNow: 'night' });
  assert.deepEqual([b.subject, b.shift?.key, b.period.from], ['hdf1', 'day', T], 'ตอนนี้กะดึก ⇒ กะเช้าวันเดียวกัน');
  assert.match(b.shift.label, /กะก่อนหน้า/, 'ป้ายต้องบอกว่าตีความเป็นกะไหน');
  assert.equal(parseQuestion('ยอดผลิต HDF1 กะที่แล้ว', T, { shiftNow: 'day' }).shift.key, 'night');
  assert.ok(parseQuestion('oee HDF1 เมื่อกี้', T).error, 'ไม่รู้กะปัจจุบัน = ตอบไม่ได้');
});

test('เลข 0 นำหน้าไม่นับ: "060" ต้องเจอ "Line 60" (user ทัก 20/11) · ไลน์ชนเลขพาร์ท = ให้เลือก ห้ามเดา', () => {
  const lines = [{ name: 'Line 60' }, { name: 'Line 61' }, { name: 'Line 600' }];
  assert.equal(matchSubject('060', { lines }).pick.name, 'Line 60');
  const products = [{ mat_no: '10100385', name: 'REINF ASY', p_no: 'RB3B-16E060-BA' }];
  const m = matchSubject('060', { lines, products });
  assert.equal(m.pick, null);
  assert.deepEqual(m.choices.map(c => c.kind).sort(), ['line', 'part']);
});

test('ยอดผลิตภาพรวม (09/12 · คำสั่ง user): "ทั้งหมด/รวม/ทั้งโรงงาน" ไม่ใช่ชื่อไลน์ · ชื่อไลน์ยังอ่านได้เหมือนเดิม', () => {
  for (const s of ['วันนี้ผลิตงานได้ทั้งหมดกี่ชิ้นแล้ว', 'ยอดผลิตรวมทั้งโรงงานเดือนนี้', 'ยอดผลิต วันนี้']) {
    const q = parseQuestion(s, T);
    assert.deepEqual([q.intent, q.subject], ['production', ''], s);
  }
  assert.equal(parseQuestion('ยอดผลิต HDF1 วันนี้', T).subject, 'hdf1');
  assert.equal(parseQuestion('downtime ทั้งหมด สัปดาห์นี้', T).subject, '');
});

test('⚡ ค่าไฟ (09/12): เจตนา/ช่วง/ชื่อ · ค่าไฟที่บาทต่อหน่วยผิดปกติ = suspect ไม่แสดงเป็นยอดจริง', async () => {
  const { monthKeysBetween, electricitySummary } = await import('../askBot.js');
  const a = parseQuestion('ค่าไฟเดือน10เท่าไหร่', T);
  assert.deepEqual([a.intent, a.subject], ['electricity', '']);
  assert.equal(parseQuestion('ค่าไฟ HDF1 เดือนนี้', T).subject, 'hdf1');
  assert.equal(parseQuestion('ยอดใช้ไฟเดือนนี้', T).intent, 'electricity', '"ยอด" ต้องไม่ดึงไปเป็นยอดผลิต');
  assert.equal(parseQuestion('ยอดผลิต HDF1 วันนี้', T).intent, 'production');
  assert.deepEqual(monthKeysBetween('2026-11-30', '2027-01-02'), ['2026-11', '2026-12', '2027-01']);
  assert.deepEqual(monthKeysBetween('', '2026-01-01'), []);
  assert.equal(electricitySummary([{ month_key: '2026-10', qty: 617701.46, cost: 3.68 }]).costState, 'suspect');
  const ok = electricitySummary([{ month_key: '2026-10', qty: 600000, cost: 2400000 }]);
  assert.deepEqual([ok.costState, ok.rate], ['ok', 4]);
  assert.equal(electricitySummary([{ month_key: '2026-10', qty: 1, cost: null }]).costState, 'none');
  assert.equal(electricitySummary([{ month_key: '2026-10', qty: 100, cost: 400 }, { month_key: '2026-11', qty: 100, cost: null }]).costState, 'partial');
  assert.equal(electricitySummary([]).qty, null, 'ไม่มีแถว = null ห้าม 0');
});

test('📋 รอบ 3 (10/12): คำถามจริงจาก askbot_unanswered ต้องไม่ตกเป็น "ไม่เข้าใจ"', async () => {
  const { stockKindOf, searchTerms, dtMatchesTerms, isHelpQuestion, followUpText } = await import('../askBot.js');
  const p = (q) => parseQuestion(q, T, { shiftNow: 'day' });
  /* ขั้นต่ำ: ไม่ระบุชนิด = null (ถามกลับ ห้ามเดา) · "stock งาน" ก็ถือว่าไม่ระบุ */
  for (const q of ['รายการที่ใกล้ขั้นต่ำ', 'รายการที่ต่ำกว่าขั้นต่ำ', 'stock งาน รายการไหนน่าเป็นห่วงที่สุด']) {
    assert.deepEqual([p(q).intent, p(q).stockKind, p(q).subject], ['stock_min', null, ''], q);
  }
  assert.equal(p('ต่ำกว่าขั้นต่ำ อะไหล่').stockKind, 'spare');
  assert.deepEqual([p('ขั้นต่ำ คัมบัง HDF1').stockKind, p('ขั้นต่ำ คัมบัง HDF1').subject], ['kanban', 'hdf1']);
  assert.equal(stockKindOf('อะไหล่ คัมบัง'), null, 'ชนิดชนกัน = ไม่เดา');
  /* สถานการณ์ — ห้ามตกที่ยอดผลิต ("ไลน์ผลิต") */
  assert.deepEqual([p('วันนี้สถานการณ์ไลน์ผลิตเป็นยังไงบ้าง').intent, p('วันนี้สถานการณ์ไลน์ผลิตเป็นยังไงบ้าง').subject], ['overview', '']);
  assert.equal(p('สถานการณ์ HDF1').subject, 'hdf1');
  /* พิมพ์ผิด downtime */
  assert.deepEqual([p('รายละเอียด doentime ทั้งหมด').intent, p('รายละเอียด doentime ทั้งหมด').subject], ['downtime_top', '']);
  /* ค้นปัญหา: คำค้นจากข้อความดิบ · "feeder" ต้องเจอ "Feed" */
  assert.deepEqual([p('ปัญหา nut feeder').intent, p('ปัญหา nut feeder').keyword], ['dt_search', 'nut feeder']);
  assert.equal(p('ปัญหา NF-56 เดือนนี้').keyword, 'nf-56');
  const t = searchTerms('nut feeder');
  assert.equal(dtMatchesTerms({ description: 'Nut ติดในราง Feed', machine_no: 'NF-56' }, t), true);
  assert.equal(dtMatchesTerms({ description: 'Nut หลุด', machine_no: 'SW10' }, t), false, 'ทุกคำต้องเจอ');
  assert.equal(dtMatchesTerms({ description: 'x' }, []), false, 'คำค้นว่าง = ไม่เจออะไร');
  /* เมนู + ต่อคำถามเดิม */
  assert.equal(isHelpQuestion('เมนู'), true);
  assert.equal(isHelpQuestion('เมนูอาหาร'), false);
  assert.equal(followUpText('ยอดผลิต HDF1 วันนี้', 'ของเมื่อวาน', T), 'ยอดผลิต hdf1 เมื่อวาน');
  assert.equal(followUpText('oee HDF1 วันนี้', 'แล้วกะดึกล่ะ', T, { shiftNow: 'day' }), 'oee hdf1 กะดึก');
  assert.equal(followUpText(null, 'ของเมื่อวาน', T), null, 'ไม่มีคำถามก่อนหน้า = ไม่เดา');
  assert.equal(followUpText('ยอดผลิต HDF1 วันนี้', 'HDF2', T), null, 'มีชื่อใหม่ = ไม่ใช่คำถามต่อ');
  /* ของเดิมไม่เปลี่ยน */
  assert.equal(p('ยอดผลิต HDF1 วันนี้').intent, 'production');
  assert.equal(p('oee ต่ำสุด วันนี้').intent, 'oee_lowest');
  assert.equal(p('MO ค้าง').intent, 'mo_open');
});

test('🟡 ใกล้ขั้นต่ำ (user กำหนด 10/12) = เหนือ min แต่ไม่เกิน min × 1.2', async () => {
  const { isNearMin, wantsNearMin, NEAR_MIN_RATIO } = await import('../askBot.js');
  assert.equal(NEAR_MIN_RATIO, 1.2);
  assert.equal(isNearMin(11, 10), true);
  assert.equal(isNearMin(12, 10), true, 'ขอบบน 20% พอดี = ใกล้');
  assert.equal(isNearMin(12.1, 10), false);
  assert.equal(isNearMin(10, 10), false, 'ถึง min แล้ว = ไม่ใช่ "ใกล้" (อยู่กลุ่มถึง min)');
  assert.equal(isNearMin(null, 10), false, 'ไม่รู้ยอด = ไม่ตัดสิน');
  assert.equal(isNearMin(5, 0), false, 'ไม่ได้ตั้ง min = ไม่ตัดสิน');
  assert.equal(wantsNearMin('รายการที่ใกล้ขั้นต่ำ'), true);
  assert.equal(wantsNearMin('รายการที่ต่ำกว่าขั้นต่ำ'), false);
});


test('👥 รอบ 4 (11/12) — ส่วนงาน · ชื่อคน · ขาดงานบ่อย', async () => {
  const m = await import('../askBot.js');
  const T = '2026-12-11';
  const p = (q) => m.parseQuestion(q, T, { shiftNow: 'day' });
  /* คำถามจริงจาก askbot_unanswered */
  assert.equal(p('สุวิทชัยมาทำงานมั้ย').intent, 'attendance');
  assert.equal(p('สุวิทชัยมาทำงานมั้ย').subject, 'สุวิทชัย');
  assert.equal(p('Pd2มาทำงานกี่คน').subject, 'pd2');
  assert.equal(p('ขอชื่อพนักงานที่ขาดงานบ่อย').intent, 'absent_top');
  assert.equal(p('ขอชื่อพนักงานที่ขาดงานบ่อย').subject, '');
  assert.equal(p('ขอชื่อพนักงานที่ขาดงานบ่อย').period, null);          // ไม่บอกช่วง ⇒ ผู้เรียกถามกลับ
  assert.equal(p('ใครลาบ่อย เดือนนี้').intent, 'absent_top');
  assert.equal(p('ใครขาดงานมากที่สุด').intent, 'absent_top');
  assert.equal(p('ใครลาวันนี้').intent, 'attendance');                  // ไม่มี "บ่อย" = ยังเป็นนับคน
  /* ส่วนงาน: ตรงเป๊ะเท่านั้น */
  const lines = [{ name: 'L1', section: 'PD2' }, { name: 'L2', section: 'PD2' }, { name: 'L3', section: 'PD3' }];
  assert.deepEqual(m.sectionOfSubject(lines, 'pd2'), { section: 'PD2', names: ['L1', 'L2'] });
  assert.equal(m.sectionOfSubject(lines, 'pd'), null);
  /* ชื่อคน: ทุกคำต้องอยู่ในชื่อ หรือรหัสตรง */
  const emps = [{ id: 1, name: 'สุวิทชัย ใจดี', employee_id_code: 'T001' }, { id: 2, name: 'สมชาย สุวิทชัย', employee_id_code: 'T002' }];
  assert.deepEqual(m.matchEmployees(emps, 'สุวิทชัย').map(e => e.id), [1, 2]);
  assert.deepEqual(m.matchEmployees(emps, 'สุวิทชัย ใจดี').map(e => e.id), [1]);
  assert.deepEqual(m.matchEmployees(emps, 't002').map(e => e.id), [2]);
  /* ขาดงานบ่อย: นับวันไม่ซ้ำ · เกินค่าเฉลี่ยของคนที่ไม่มา · ลาบางช่วงนับ 1 วันแต่บอก */
  const rows = [
    { employee_id: 1, work_date: 'd1' }, { employee_id: 1, work_date: 'd1' }, { employee_id: 1, work_date: 'd2', leave_type: 'ลาป่วย' },
    { employee_id: 1, work_date: 'd3', leave_type: 'ลากิจ', leave_duration: 'half' }, { employee_id: 1, work_date: 'd4' }, { employee_id: 1, work_date: 'd5' },
    { employee_id: 2, work_date: 'd1', leave_type: 'ลาพักร้อน' }, { employee_id: 3, work_date: 'd2' },
  ];
  const r = m.absentRanking(rows, { top: 10 });
  assert.equal(r.people, 3);
  assert.equal(r.total, 7);                       // 5 + 1 + 1
  assert.ok(Math.abs(r.mean - 7 / 3) < 1e-9);
  assert.equal(r.above, 1);
  assert.equal(r.top[0].employee_id, 1);
  assert.equal(r.top[0].days, 5);
  assert.equal(r.top[0].partial, 1);
  assert.deepEqual(r.top[0].kinds[0], ['ขาด/ไม่ระบุ', 3]);
  assert.equal(m.absentRanking([]).mean, null);
});

test('⌨️ คิวคำถามค้าง (11/12) — "ไลน์" พิมพ์ผิดแป้น Shift (ไลฯื) ต้องไม่กลายเป็นชื่อไลน์', () => {
  const r = parseQuestion('วันนี้สถานการณ์ไลฯืผลิตเป็นยังไงบ้าง', '2026-12-11');
  assert.equal(r.intent, 'overview');
  assert.equal(r.subject, '', 'ไลฯื = ไลน์ (ฯ/ื อยู่แป้นเดียวกับ น/์ คนละ Shift) ⇒ ไม่ใช่ชื่อไลน์');
  assert.equal(parseQuestion('วันนี้สถานการณ์ไลน์ผลิตเป็นยังไงบ้าง', '2026-12-11').subject, '');
});

test('🔁 ถามแค่ช่วงเวลา (11/12) — "ของเมื่อวาน" ไม่มีคำถามก่อนหน้า ⇒ ถามกลับว่าเรื่องไหน ห้ามเดา', async () => {
  const m = await import('../askBot.js');
  const h = m.periodOnlyHints('ของเมื่อวาน', '2026-12-11');
  assert.ok(Array.isArray(h) && h.length === m.PERIOD_ONLY_TOPICS.length);
  assert.ok(h.includes('ยอดผลิต เมื่อวาน'));
  for (const x of h) assert.ok(m.parseQuestion(x, '2026-12-11').intent, `ปุ่ม "${x}" ต้องอ่านออก`);
  assert.equal(m.periodOnlyHints('oee เมื่อวาน', '2026-12-11'), null, 'มีเรื่องแล้ว = ไม่ถามกลับ');
  assert.equal(m.periodOnlyHints('สวัสดี', '2026-12-11'), null, 'ไม่มีช่วงเวลา = ไม่ใช่เคสนี้');
});

/* ══ 🔎 สอบกลับพาร์ท + วัน (14/12) ══ */
import { dayFromText, fourMByCategory, fourMManMentions, machineStops, childLotSummary } from '../askBot.js';

test('🔎 วันที่ระบุ: d/m/yy · d/m/yyyy (ค.ศ./พ.ศ.) · d/m · ISO · "วันที่ 7 ธ.ค. 69" · ห้ามเดาปีกำกวม', () => {
  const T2 = '2026-12-14';
  for (const q of ['7/12/26', '7/12/2026', '7/12/2569', '7/12/69', '2026-12-07', 'วันที่ 7 ธ.ค. 69', 'วันที่ 7 ธันวาคม 2569'])
    assert.equal(dayFromText(q, T2)?.from, '2026-12-07', q);
  assert.equal(dayFromText('7/12', T2).from, '2026-12-07');
  assert.match(dayFromText('7/12', T2).label, /ไม่ได้ระบุปี/);
  assert.ok(dayFromText('31/11/26', T2).error, 'วันไม่มีจริง');
  assert.ok(dayFromText('20/12', T2).error, 'ยังมาไม่ถึง');
  assert.ok(dayFromText('7/12/50', T2).error, 'ปี 2 หลักที่ตีความไม่ได้');
  assert.ok(dayFromText('1/12/26 - 7/12/26', T2).error, 'ช่วง = ทีละวันเท่านั้น');
  assert.equal(dayFromText('ยอดผลิต Line 60-61', T2), null, '"-" ไม่ใช่ตัวคั่นวัน');
  assert.equal(dayFromText('ยอดผลิต HDF1 ต.ค.', T2), null, 'ชื่อเดือนไม่มี "วันที่" = ไม่ใช่วัน');
  assert.equal(dayFromText('เดือน 10/2026', T2), null);
});

test('🔎 จับเจตนาสอบกลับ: คำของ user ตรงๆ · "มีปัญหา" ต้องมีวันที่ด้วย · ชื่อพาร์ทเหลือแค่เลข', () => {
  const T2 = '2026-12-14';
  for (const q of ['งาน 060 วันที่ 7/12/26 มีปัญหา', 'สอบกลับ 060 7/12/26', 'ลูกค้าแจ้งว่า 060 วันที่ 7/12 มีปัญหา', 'ลูกค้าเคลม 060 วันที่ 7 ธ.ค. 69']) {
    const p = parseQuestion(q, T2);
    assert.deepEqual([p.intent, p.subject, p.period?.from], ['trace', '060', '2026-12-07'], q);
  }
  assert.equal(parseQuestion('สอบกลับ 060 7/12/26 กะดึก', T2).shift.key, 'night');
  assert.notEqual(parseQuestion('เครื่องไหนมีปัญหา', T2).intent, 'trace', 'มีปัญหาเฉยๆ ไม่ใช่สอบกลับ');
  assert.equal(parseQuestion('ยอดผลิต 060 วันที่ 7/12/26', T2).period.from, '2026-12-07', 'วันที่ใช้กับคำถามอื่นได้ด้วย');
});

test('🔎 4M แยกหมวด · หมวดแปลกไม่ทิ้ง · พาดพิงชื่อ (ช่องว่างกี่ช่องก็ได้ · ชื่อสั้นไม่จับ)', () => {
  const logs = [
    { category: 'Man', status: 'pending_doc', description: 'อัครภู  โสมาบุตร ย้ายไปจุด WELDING' },
    { category: 'method', status: 'approved', description: 'เปลี่ยน WI' },
    { category: 'Machine', status: 'pending', description: 'เปลี่ยนหัวเชื่อม' },
    { category: 'อื่น', status: 'x', description: '?' },
  ];
  const g = fourMByCategory(logs);
  assert.deepEqual([g.Man.length, g.Method.length, g.Machine.length, g.Material.length, g.other.length], [1, 1, 1, 0, 1]);
  assert.equal(g.Man[0].statusLabel, 'รอแนบเอกสาร');
  assert.equal(fourMManMentions(logs, ['อัครภู โสมาบุตร', null]).length, 1);
  assert.equal(fourMManMentions(logs, ['อัค']).length, 0);
});

test('🔎 เครื่องหยุดรายเครื่อง: นับเฉพาะนอกแผน · ไม่ระบุเครื่องไม่ทิ้ง · ล็อตลูกตัดใบยกเลิก', () => {
  const u = (m, min, n) => ({ machine_no: m, duration_min: min, dr_downtime_types: { name_th: n, category: 'unplanned' } });
  const r = machineStops([u('NF-56', 8, 'ราง'), u('NF-56', 20, 'Feeder'), u(null, 5, 'อื่น'),
    { machine_no: null, duration_min: 30, dr_downtime_types: { name_th: 'Set up', category: 'planned' } }]);
  assert.deepEqual([r.count, r.total, r.machines, r.planned, r.plannedMin], [3, 33, 2, 1, 30]);
  assert.deepEqual([r.top[0].machine, r.top[0].min, r.top[0].why], ['NF-56', 28, ['ราง', 'Feeder']]);
  assert.equal(r.top[1].machine, 'ไม่ระบุเครื่อง');
  const c = childLotSummary([{ child_mat_no: 'A', lot_qty: 10 }, { child_mat_no: 'A', lot_qty: 5 }, { child_mat_no: 'B', lot_qty: 1, status: 'cancelled' }]);
  assert.deepEqual([c.mats, c.cancelled], [[{ mat: 'A', lots: 2, qty: 15 }], 1]);
});

test('🔁 ชื่อไลน์ + วัน แต่ไม่บอกเรื่อง ("ไลน์ 060 เมื่อวันที่ 7/12/26") — ปุ่มถามกลับอ่านออกและเป็นวันเดียว', async () => {
  const m = await import('../askBot.js');
  const T2 = '2026-12-14';
  assert.equal(m.periodOnlyHints('ไลน์ 060 เมื่อวันที่ 7/12/26', T2), null, 'ไม่ส่ง allowSubject = เดิม');
  const h = m.periodOnlyHints('ไลน์ 060 เมื่อวันที่ 7/12/26', T2, { allowSubject: true });
  assert.equal(h.length, m.PERIOD_ONLY_TOPICS.length);
  for (const x of h) {
    const p = m.parseQuestion(x, T2);
    assert.ok(p.intent, x);
    assert.deepEqual([p.subject, p.period?.from, p.period?.to], ['060', '2026-12-07', '2026-12-07'], x);
  }
});

test('🔎 เลขใบผลิต: ต้องมีคำนำ order/ออเดอร์/ใบผลิต/prod · เลขต้องมีตัวเลข ≥ 6 · ตัวพิมพ์ใหญ่', () => {
  const T = '2026-12-14';
  const cases = [
    ['เช็คเลข order 98881680 ให้ที มีงานหลุดไปที่ลูกค้า', '98881680', null],
    ['ออเดอร์ 0100760640 วันที่ 7/12/26', '0100760640', '2026-12-07'],
    ['ออร์เดอร์ 98881680', '98881680', null],
    ['Order No. 98881680', '98881680', null],
    ['ใบผลิต manual-261207-202612-en กะดึก', 'MANUAL-261207-202612-EN', null],
    ['สอบกลับใบผลิต 98881680 วันที่ 2026-12-07', '98881680', '2026-12-07'],
  ];
  for (const [t, pn, d] of cases) {
    const q = parseQuestion(t, T);
    assert.equal(q.intent, 'trace_order', t);
    assert.equal(q.prodNo, pn, t);
    assert.equal(q.period?.from ?? null, d, t);
  }
  /* ไม่มีคำนำ / เลขสั้น / ไม่มีตัวเลข = ไม่ใช่เลขใบ (เลข MAT เปล่าๆ ต้องไปทางเดิม) */
  for (const t of ['production 20059346', 'ยอดผลิต line 60', 'order ยอดผลิต 060', 'ต่ำกว่าขั้นต่ำ คัมบัง', 'สอบกลับ 060 วันที่ 7/12/26']) {
    assert.notEqual(parseQuestion(t, T).intent, 'trace_order', t);
  }
  assert.equal(prodNoFromText('order abcdefg'), null);
  /* "งานหลุดไปลูกค้า" + พาร์ท + วัน = สอบกลับพาร์ท (ชื่อพาร์ทไม่ติดคำว่าหลุด) */
  const p = parseQuestion('งาน 060 วันที่ 7/12/26 หลุดไปที่ลูกค้า', T);
  assert.deepEqual([p.intent, p.subject, p.period.from], ['trace', '060', '2026-12-07']);
});

test('📮 claimsForPart: จับด้วยแกนพาร์ทหรือ MAT ตรงตัว · ไม่จับด้วยชื่อ · part_no ว่าง/แกน mat: ไม่จับ', () => {
  const rows = [
    { claim_no: 'A', part_no: 'RB3B-8C306-BC' },
    { claim_no: 'B', part_no: 'MB3B-8A297-CB' },
    { claim_no: 'C', part_no: '20059851' },
    { claim_no: 'D', part_no: '' },
    { claim_no: 'E', part_no: 'rb3b-16e060-ba' },
    { claim_no: 'F', part_no: 'REINF ASY 16E060' },
  ];
  const got = (k) => claimsForPart(rows, k).map(r => r.claim_no);
  assert.deepEqual(got({ cores: ['16E060'], mats: [] }), ['E']);          // ตัวพิมพ์เล็กก็จับ · ชื่อที่มีเลขไม่จับ (แกนไม่ตรง)
  assert.deepEqual(got({ cores: ['8A297'], mats: [] }), ['B']);           // BC/CB ต่างท้าย = สินค้าเดียวกัน (แกนเดียวกัน)
  assert.deepEqual(got({ cores: ['mat:20059851'], mats: ['20059851'] }), ['C']);
  assert.deepEqual(got({ cores: [], mats: [] }), []);
  assert.deepEqual(claimsForPart(null, { cores: ['8C306'] }), []);
});

test('🎯 claimLotMatch: วัน+ใบตรง > วันตรง > เลขใบตรงแต่ไม่มีวัน (ยืนยันไม่ได้) > คนละวัน > ไม่อ้าง', () => {
  const ctx = { d: '2026-12-01', prodNos: ['0124061840'] };
  const m = (c) => claimLotMatch(c, ctx);
  assert.equal(m({ prod_date: '2026-12-01', prod_no: '0124061840' }).rank, 0);
  assert.equal(m({ prod_date: '2026-12-01' }).rank, 1);
  const other = m({ prod_date: '2026-12-01', prod_no: '9999999' });
  assert.equal(other.rank, 1);
  assert.match(other.tag, /ไม่ใช่ใบที่สอบกลับ/);
  const noDay = m({ prod_no: '0124061840' });                 // prod_no วนใช้ ⇒ ห้ามบอกว่า "ตรงใบนี้"
  assert.equal(noDay.rank, 2);
  assert.match(noDay.tag, /ยืนยันไม่ได้/);
  assert.equal(m({ prod_date: '2026-11-20', prod_no: '0124061840' }).rank, 3);
  assert.equal(m({ prod_no: 'X1' }).rank, 3);
  assert.deepEqual(m({}), { rank: 4, tag: null });
  assert.equal(m({ prod_date: '2026-12-01T00:00:00', prod_no: ' 0124061840 ' }).rank, 0);
});

test('🎯 lot_ref: แกะวัน+เลขใบได้ · เลขเปล่าที่ไม่ใช่ใบที่สอบกลับห้ามเดา · หลายวัน = ไม่ใช้ · ช่องเฉพาะชนะ', () => {
  const ctx = { d: '2026-12-01', prodNos: ['0124061840'] };
  const C = (lot, extra = {}) => ({ claim_date: '2026-12-10', lot_ref: lot, ...extra });
  // token ตรงใบที่สอบกลับ + วันไม่มีปี (= ปีของวันเคลม)
  const a = claimLotMatch(C('LOT 0124061840 1/12'), ctx);
  assert.equal(a.rank, 0); assert.match(a.tag, /แกะจาก lot_ref/);
  // มีคำนำ prod → ได้เลขใบแม้ไม่ใช่ใบที่สอบกลับ
  assert.deepEqual(lotRefParse('prod 98881680 วันที่ 1/12/2026', { claimDate: '2026-12-10', prodNos: [] }), { date: '2026-12-01', prodNo: '98881680', yearGuessed: false, yearShifted: false, afterClaim: false, needYear: false });
  // เลขเปล่า (invoice?) ไม่ตรงใบ → ไม่เดาเป็นเลขใบ
  assert.equal(lotRefParse('INV 55512345', { claimDate: '2026-12-10', prodNos: ['0124061840'] }).prodNo, null);
  // เลขใบตรงแต่ไม่มีวัน → ⚠️ ยืนยันไม่ได้
  assert.equal(claimLotMatch(C('0124061840'), ctx).rank, 2);
  // 2 วัน → ไม่ใช้วัน
  assert.equal(lotRefParse('1/12 - 3/12', { claimDate: '2026-12-10' }).date, null);
  // วันหลังวันเคลม (เขียนปีมา) นอกช่วงข้ามปีใหม่ → ไม่ใช้
  // 21/12 คำสั่ง user: เดาปีก่อนเฉพาะข้ามปีใหม่ ≤ 2 เดือน ⇒ เคลม 10/12 อ้าง 20/12 (หลัง 10 วัน · ปีก่อนห่าง ~1 ปี) = ไม่ใช้ + afterClaim
  assert.deepEqual(lotRefParse('20/12/2026', { claimDate: '2026-12-10' }), { date: null, prodNo: null, yearGuessed: false, yearShifted: false, afterClaim: true, needYear: false });
  // ไม่มีปี แล้วตกหลังวันเคลม (เคลม ม.ค. อ้าง 28/12) → เดาปีก่อน (17/12 คำสั่ง user) + ป้ายบอก
  assert.deepEqual(lotRefParse('28/12', { claimDate: '2027-01-05' }), { date: '2026-12-28', prodNo: null, yearGuessed: true, yearShifted: false, afterClaim: false, needYear: false });
  const g = claimLotMatch({ claim_date: '2027-01-05', lot_ref: '0124061840 28/12' }, { d: '2026-12-28', prodNos: ['0124061840'] });
  assert.equal(g.rank, 0); assert.match(g.tag, /เดาเป็นปีก่อนวันเคลม/);
  // เขียนปีมาเอง แล้วตกหลังวันเคลม → ลบ 1 ปีจากปีที่เขียน (17/12 คำสั่ง user) + ป้ายบอก
  assert.deepEqual(lotRefParse('28/12/2027', { claimDate: '2027-01-05' }), { date: '2026-12-28', prodNo: null, yearGuessed: false, yearShifted: true, afterClaim: false, needYear: false });
  assert.equal(lotRefParse('28/12/27', { claimDate: '2027-01-05' }).date, '2026-12-28');
  assert.equal(lotRefParse('28/12/2570', { claimDate: '2027-01-05' }).date, '2026-12-28');     // พ.ศ.
  assert.equal(lotRefParse('2027-12-28', { claimDate: '2027-01-05' }).date, '2026-12-28');
  const h = claimLotMatch({ claim_date: '2027-01-05', lot_ref: '0124061840 28/12/2027' }, { d: '2026-12-28', prodNos: ['0124061840'] });
  assert.equal(h.rank, 0); assert.match(h.tag, /ปีที่เขียนตกหลังวันเคลม = เดาเป็นปีก่อน/);
  // ลบ 1 ปีแล้วยังหลังวันเคลม / ปีไกล → ไม่ใช้ + afterClaim
  assert.equal(lotRefParse('1/6/2028', { claimDate: '2026-12-10' }).afterClaim, true);
  assert.equal(lotRefParse('1/1/2030', { claimDate: '2027-01-05' }).date, null);
  assert.equal(lotRefParse('1/1/2030', { claimDate: '2027-01-05' }).afterClaim, true);
  // ช่วงข้ามปีใหม่ 2 เดือน (21/12): เคลม 28/2/27 อ้าง 28/12 = 28/12/26 (2 เดือนพอดี ✅) · 27/12 = เกิน 2 เดือน ❌
  assert.equal(lotRefParse('28/12', { claimDate: '2027-02-28' }).date, '2026-12-28');
  assert.equal(lotRefParse('27/12', { claimDate: '2027-02-28' }).date, null);
  assert.equal(lotRefParse('27/12', { claimDate: '2027-02-28' }).needYear, true);        // ไม่เขียนปี = ขอปี ไม่ใช่ "หลังวันเคลม"
  // ไม่เขียนปี เคลม พ.ค. อ้าง 28/12 → ห่าง ~5 เดือน = ไม่ใช้ (เดิมเดา)
  assert.equal(lotRefParse('28/12', { claimDate: '2027-05-01' }).date, null);
  assert.match(claimLotMatch({ claim_date: '2027-05-01', lot_ref: '28/12' }, { d: '2026-12-28', prodNos: [] }).tag, /ไม่ระบุปี .* ใส่ปีในใบเคลม/);
  // ไม่เขียนปี ไม่ข้ามปี: เคลม 20/12/26 อ้าง 21/12 → ปีก่อนห่าง 1 ปี = ไม่ใช้ (เคสที่ user ทัก 17/12)
  assert.equal(lotRefParse('21/12', { claimDate: '2026-12-20' }).date, null);
  assert.equal(lotRefParse('21/12/26', { claimDate: '2026-12-20' }).date, null);
  // จอบอกตรวจใบเคลม
  const late = claimLotMatch({ claim_date: '2026-12-20', lot_ref: '21/12/26' }, { d: '2026-12-17', prodNos: [] });
  assert.equal(late.rank, 3); assert.match(late.tag, /วันผลิตที่อ้างอยู่หลังวันเคลม — ตรวจใบเคลม/);
  // ปกติ: ผลิต 17/12 เคลม 20/12 → ตามที่เขียน ไม่ afterClaim
  assert.deepEqual(lotRefParse('17/12/26', { claimDate: '2026-12-20' }), { date: '2026-12-17', prodNo: null, yearGuessed: false, yearShifted: false, afterClaim: false, needYear: false });
  // ปีก่อนไม่มี 29/2 → ไม่ใช้
  assert.equal(lotRefParse('29/2/2028', { claimDate: '2028-01-10' }).date, null);
  // เขียนปีแล้วไม่หลังวันเคลม → ตามที่เขียน ไม่ติดป้าย
  assert.deepEqual(lotRefParse('1/12/2026', { claimDate: '2027-01-05' }), { date: '2026-12-01', prodNo: null, yearGuessed: false, yearShifted: false, afterClaim: false, needYear: false });
  // ไม่มีปี + อยู่ก่อนวันเคลมอยู่แล้ว → ปีเดียวกับวันเคลม ไม่ติดป้ายเดา
  assert.deepEqual(lotRefParse('3/1', { claimDate: '2027-01-05' }), { date: '2027-01-03', prodNo: null, yearGuessed: false, yearShifted: false, afterClaim: false, needYear: false });
  // 29/2 ไม่มีในปีก่อน → ไม่ใช้
  assert.equal(lotRefParse('29/2', { claimDate: '2028-01-10' }).date, null);       // 2028-02-29 หลังวันเคลม · 2027 ไม่มี 29/2
  // ช่องเฉพาะชนะ lot_ref
  const b = claimLotMatch(C('0124061840 1/12', { prod_date: '2026-11-20' }), ctx);
  assert.equal(b.rank, 3); assert.match(b.tag, /2026-11-20/);
  // ไม่มีอะไรเลย
  assert.deepEqual(claimLotMatch(C('ล็อตเช้า'), ctx), { rank: 4, tag: null });
});

test('⌨️ "สัปดา" (ตก ห์) = สัปดาห์ — คิวคำถามจริง b79c1eeb', () => {
  const p = periodFromText('สัปดาที่แล้ว', '2026-12-21');
  assert.equal(p.from, '2026-12-14'); assert.equal(p.to, '2026-12-20');
  assert.equal(periodFromText('สัปดานี้', '2026-12-21').from, '2026-12-21');
  assert.equal(parseQuestion('สัปดาที่แล้ว', '2026-12-21').subject, '');     // ไม่ถูกอ่านเป็นชื่อไลน์
  assert.ok(periodOnlyHints('สัปดาที่แล้ว', '2026-12-21').length > 0);         // ถามกลับว่าเรื่องไหน
  assert.equal(periodFromText('สัปดาห์ที่แล้ว', '2026-12-21').from, '2026-12-14');   // ของเดิมไม่เปลี่ยน
});

/* 📊 21/12 คำสั่ง user — ค้นปัญหา downtime ขอกราฟ = แท่งละเดือนทั้งปี (ครั้ง + นาที) */
import { chartFromText, dtMonthly, chartYearPeriod, searchTerms as _st, defaultPeriod as _dp, dtMatchesTerms } from '../askBot.js';
test('ค้นปัญหา + กราฟรายเดือน: คำสั่งทำกราฟไม่ใช่คำค้น · ไม่บอกช่วง = ทั้งปี (ไม่ก่อนระบบเริ่มเก็บ)', () => {
  const q = parseQuestion('ปัญหา รางconveyor ช่วยทำเป็น กราฟ รายเดือน ไห้ได้มั้ย', '2026-12-21');
  assert.equal(q.intent, 'dt_search'); assert.equal(q.keyword, 'รางconveyor'); assert.equal(q.chart, 'month');
  assert.equal(q.period, null); assert.equal(q.periodDefault, 'year');
  assert.deepEqual([_dp('year', '2026-12-21').from, _dp('year', '2026-12-21').to], ['2026-06-01', '2026-12-21']);
  assert.equal(chartYearPeriod('2027-03-05').from, '2027-01-01');
  const y = parseQuestion('ปัญหา conveyor กราฟรายเดือน ปีนี้', '2026-12-21');
  assert.equal(y.keyword, 'conveyor'); assert.equal(y.period.explicit, true);
  assert.equal(parseQuestion('ปัญหา conveyor กราฟ เดือนที่แล้ว', '2026-12-21').period.from, '2026-11-01');
  // ไม่ขอกราฟ = เดิมเป๊ะ
  const n = parseQuestion('ปัญหา nut feed', '2026-12-21');
  assert.equal(n.chart, null); assert.equal(n.keyword, 'nut feed'); assert.equal(n.periodDefault, 'month');
  assert.equal(chartFromText('oee HDF1 วันนี้'), null);
});
test('คำค้นแยกตรงรอยต่อไทย↔อังกฤษ — "รางconveyor" เจอทั้งแบบเว้นวรรคและติดกัน', () => {
  const t = _st('รางconveyor');
  assert.deepEqual(t, [['ราง'], ['conveyor']]);
  assert.ok(dtMatchesTerms({ description: 'ราง conveyor ติด' }, t));
  assert.ok(dtMatchesTerms({ description: 'รางconveyor หลุด' }, t));
  assert.ok(!dtMatchesTerms({ description: 'conveyor ขาด' }, t));
});
test('dtMonthly: ครบทุกเดือน (เดือนว่าง = 0) · ยังไม่ปิด = นับครั้ง ไม่นับนาที · นอกช่วงไม่นับ', () => {
  const r = dtMonthly([
    { s: { work_date: '2026-07-03' }, duration_min: 10 },
    { s: { work_date: '2026-07-31' }, duration_min: null },
    { s: { work_date: '2026-09-01' }, duration_min: 5 },
    { s: { work_date: '2026-05-31' }, duration_min: 99 },
  ], '2026-06-01', '2026-09-30');
  assert.deepEqual(r.map(b => [b.key, b.count, b.min, b.open]),
    [['2026-06', 0, 0, 0], ['2026-07', 2, 10, 1], ['2026-08', 0, 0, 0], ['2026-09', 1, 5, 0]]);
});

test('OEE ขอกราฟรายเดือน → ลิงก์แท็บแนวโน้ม (22/12) · ชื่อไลน์ไม่ติดคำว่ากราฟ', async () => {
  const { parseQuestion: pq, oeeTrendLink, CHART_INTENTS } = await import('../askBot.js');
  assert.deepEqual(CHART_INTENTS, ['dt_search', 'oee', 'production', 'defect_top', 'downtime_top']);
  const a = pq('ช่วยทำกราฟ oee รายเดือน hdf1 ได้มั้ย', '2026-12-22');
  assert.equal(a.intent, 'oee'); assert.equal(a.subject, 'hdf1'); assert.equal(a.chart, 'month'); assert.equal(a.periodDefault, 'year');
  const b = pq('oee HDF1 วันนี้', '2026-12-22');
  assert.equal(b.chart, null); assert.equal(b.subject, 'hdf1');                 // ไม่ขอกราฟ = เหมือนเดิม
  assert.equal(oeeTrendLink({ lineName: 'HDF1', hasKids: true, period: { from: '2026-06-01', to: '2026-12-22' } }),
    '/oee-analytics?tab=trend&scale=month&from=2026-06-01&to=2026-12-22&dept=HDF1');
  assert.equal(oeeTrendLink({ lineName: 'PD3-01', period: { from: '2026-11-01', to: '2026-11-30' } }),
    '/oee-analytics?tab=trend&scale=month&from=2026-11-01&to=2026-11-30&line=PD3-01');
});

test('ยอดผลิต/ของเสีย ขอกราฟรายเดือน (22/12) · "รายเดือน 060" ไม่ถูกอ่านเป็นเดือน 6 · เดือนไม่มีข้อมูล = null', async () => {
  const { parseQuestion: pq, qtyMonthly, groupByMonth } = await import('../askBot.js');
  const a = pq('ขอกราฟยอดผลิต รายเดือน 060 หน่อย', '2026-12-22');
  assert.equal(a.intent, 'production'); assert.equal(a.subject, '060'); assert.equal(a.chart, 'month');
  assert.equal(a.period, null); assert.equal(a.periodDefault, 'year');
  const b = pq('ของเสีย HDF1 กราฟ เดือนที่แล้ว', '2026-12-22');
  assert.equal(b.intent, 'defect_top'); assert.equal(b.subject, 'hdf1'); assert.equal(b.period.from, '2026-11-01');
  assert.equal(pq('ยอดผลิต HDF1 เดือนนี้', '2026-12-22').chart, null);
  assert.equal(pq('ยอดผลิต MONTHLY-A', '2026-12-22').chart, null);   // ชื่อไลน์ ไม่ใช่คำสั่งกราฟ
  assert.equal(pq('production monthly chart', '2026-12-22').chart, 'month');
  const bars = qtyMonthly('2026-10-01', '2026-12-22', k => (k === '2026-11' ? null : k === '2026-10' ? 0 : 7));
  assert.deepEqual(bars.map(x => x.qty), [0, null, 7]);
  const g = groupByMonth([{ d: '2026-10-03' }, { d: '2026-10-30' }, { d: '2026-12-01' }, { d: null }], x => x.d);
  assert.deepEqual([...g.keys()], ['2026-10', '2026-12']); assert.equal(g.get('2026-10').length, 2);
});

test('downtime สูงสุด ขอกราฟ (22/12) → chart + ชื่อไลน์ไม่ติดคำว่ากราฟ · ไม่ขอ = เดิม', async () => {
  const { parseQuestion: pq } = await import('../askBot.js');
  const a = pq('ขอกราฟ downtime สูงสุด HDF1 เดือนที่แล้ว', '2026-12-22');
  assert.equal(a.intent, 'downtime_top'); assert.equal(a.subject, 'hdf1'); assert.equal(a.chart, 'month'); assert.equal(a.period.from, '2026-11-01');
  const b = pq('downtime สูงสุด กราฟรายเดือน', '2026-12-22');
  assert.equal(b.subject, ''); assert.equal(b.periodDefault, 'year');
  assert.equal(pq('downtime สูงสุด สัปดาห์นี้', '2026-12-22').chart, null);
});
