import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pastFixes, repeatsOf, REPEAT_DAYS, normText, isRealRepair } from '../moPastFixes.js';

const NOW = Date.parse('2026-12-17T08:00:00+07:00');
const ago = (d) => new Date(NOW - d * 86400000).toISOString();
// repair_done_at ตั้งต้น = report_at ของใบนั้น (ซ่อมเสร็จวันเดียวกัน) เว้นแต่ใส่เอง
const mo = (id, x = {}) => ({ id, mo_no: `MO-${id}`, machine_no: 'LS-07', line_name: 'LWR BAR', status: 'closed',
  problem_characteristic: 'เลเซอร์มีปัญหา', report_at: ago(10), root_cause: 'Observe ตัดขาด', solution: 'Reset', ...x,
  repair_done_at: 'repair_done_at' in x ? x.repair_done_at : (x.report_at ?? ago(10)) });

const H = [
  mo(1, { report_at: ago(30) }),
  mo(2, { report_at: ago(20), root_cause: 'observe  ตัดขาด' }),             // สะกดต่างแค่ช่องว่าง/ตัวพิมพ์ = สาเหตุเดียวกัน
  mo(3, { report_at: ago(3), root_cause: 'Alarm clamp', solution: 'Check Reset' }),
  mo(4, { report_at: ago(2), status: 'cancelled' }),                       // ยกเลิก = ไม่นับ
  mo(5, { report_at: ago(1), is_sample: true }),                           // งานตัวอย่าง = ไม่นับ
  mo(6, { report_at: ago(1), machine_no: 'LS-08' }),                       // คนละเครื่อง
  mo(7, { report_at: ago(1), problem_characteristic: 'ราง Conveyor มีปัญหา' }),
  mo(8, { machine_no: 'ls07', report_at: ago(5), root_cause: '', solution: 'Reset' }),   // ไม่ลงสาเหตุ
  mo(9, { report_at: ago(4), repair_done_at: null, solution: '', status: 'in_progress' }), // ยังซ่อมไม่เสร็จ
];

test('เคสคล้าย: เครื่องเดิม (machineKey) อาการเดิม จับกลุ่มสาเหตุ + วิธีแก้บ่อยสุด', () => {
  const r = pastFixes(H, { machineNo: 'LS07', characteristic: 'เลเซอร์มีปัญหา' });
  assert.equal(r.broad, false);
  assert.equal(r.total, 4);                       // 1,2,3,8 (4 ยกเลิก · 5 ตัวอย่าง · 6 คนละเครื่อง · 7 คนละอาการ · 9 ยังไม่เสร็จ)
  assert.equal(r.noCause, 1);
  assert.equal(r.causes[0].count, 2);
  assert.equal(r.causes[0].fix, 'Reset');
  assert.equal(r.causes[1].cause, 'Alarm clamp');
});

test('เคสคล้าย: อาการกว้าง ("อื่นๆ") = นับทุกใบของเครื่อง และติดธง broad', () => {
  const r = pastFixes(H, { machineNo: 'LS-07', characteristic: 'Alarm อื่นๆ โปรดระบุ' });
  assert.equal(r.broad, true);
  assert.equal(r.total, 5);                       // + ใบ 7 (คนละอาการ แต่เครื่องเดียวกัน)
});

test('เคสคล้าย: ไม่ใส่เครื่อง = ว่าง · ตัดใบตัวเอง', () => {
  assert.equal(pastFixes(H, { machineNo: '', characteristic: 'เลเซอร์มีปัญหา' }).total, 0);
  assert.equal(pastFixes(H, { machineNo: 'LS-07', characteristic: 'เลเซอร์มีปัญหา', excludeId: 3 }).total, 3);
});

test('เคสคล้าย: เลขเครื่องกลางๆ ซ้ำข้ามสาย = ตัดเมื่อรู้ไลน์ทั้งคู่ · ไม่รู้ไลน์ = ไม่ตัด', () => {
  const C = [mo(1, { machine_no: 'CONVEYOR', line_name: 'HYDROFORM' }), mo(2, { machine_no: 'CONVEYOR', line_name: 'LWR BAR' }),
    mo(3, { machine_no: 'CONVEYOR', line_name: '' })];
  assert.equal(pastFixes(C, { machineNo: 'CONVEYOR', characteristic: 'เลเซอร์มีปัญหา', lineNames: ['LWR BAR', 'Laser LWR'] }).total, 2);
  assert.equal(pastFixes(C, { machineNo: 'CONVEYOR', characteristic: 'เลเซอร์มีปัญหา' }).total, 3);
});

test(`เสียซ้ำ: ใบที่ซ่อมเสร็จแล้ว อาการเดิม ภายใน ${REPEAT_DAYS} วัน`, () => {
  const r = repeatsOf(H, { machineNo: 'LS-07', characteristic: 'เลเซอร์มีปัญหา', refAt: NOW });
  assert.deepEqual(r.map(o => o.id), [3, 8]);      // 9 ยังไม่เสร็จ (กล่องใบซ้ำเตือนแล้ว) · 1,2 เกิน 7 วัน
  assert.equal(r[0]._daysBefore, 3);
});

test('เสียซ้ำ: อาการกว้าง/ว่าง/ไม่รู้เวลา = ไม่เตือน · ใบหลังเวลาอ้างอิงไม่นับ', () => {
  assert.deepEqual(repeatsOf(H, { machineNo: 'LS-07', characteristic: 'อื่นๆ', refAt: NOW }), []);
  assert.deepEqual(repeatsOf(H, { machineNo: 'LS-07', characteristic: '', refAt: NOW }), []);
  assert.deepEqual(repeatsOf(H, { machineNo: 'LS-07', characteristic: 'เลเซอร์มีปัญหา', refAt: null }), []);
  const r = repeatsOf(H, { machineNo: 'LS-07', characteristic: 'เลเซอร์มีปัญหา', refAt: ago(4), excludeId: 9 });
  assert.deepEqual(r.map(o => o.id), [8]);         // ใบ 3 (3 วันก่อน) อยู่หลังใบอ้างอิง (4 วันก่อน) = ไม่นับ · ใบ 8 ก่อน 1 วัน
});

test('เสียซ้ำ: นับจากเวลาซ่อมเสร็จ · ซ่อมนานยังจับได้ · เสร็จหลังเวลาอ้างอิงไม่นับ · ใบเก่าไม่มีเวลาเสร็จใช้เวลาแจ้ง', () => {
  const L = [
    mo(20, { report_at: ago(10), repair_done_at: ago(1) }),                       // แจ้ง 10 วันก่อน ซ่อมเสร็จเมื่อวาน = เสียซ้ำ
    mo(21, { report_at: ago(6), repair_done_at: ago(2) }),
    mo(22, { report_at: ago(2), repair_done_at: null, solution: 'Reset' }),       // ใบเก่า ไม่มีเวลาเสร็จ ⇒ ใช้ report_at
    mo(23, { report_at: ago(12), repair_done_at: ago(9) }),                       // ซ่อมเสร็จเกิน 7 วัน
  ];
  const r = repeatsOf(L, { machineNo: 'LS-07', characteristic: 'เลเซอร์มีปัญหา', refAt: NOW });
  assert.deepEqual(r.map(o => o.id), [20, 21, 22]);
  assert.equal(r[0]._daysBefore, 1);
  // ดูใบที่แจ้งเมื่อ 4 วันก่อน: ใบ 20/21 แจ้งก่อนแต่ซ่อมเสร็จทีหลัง = ยังไม่ใช่ "ซ่อมแล้วกลับมา" · ใบ 23 เสร็จก่อน 5 วัน = นับ
  const old = repeatsOf(L, { machineNo: 'LS-07', characteristic: 'เลเซอร์มีปัญหา', refAt: ago(4) });
  assert.deepEqual(old.map(o => o.id), [23]);
  assert.equal(old[0]._daysBefore, 5);
});

test('ตัวช่วย', () => {
  assert.equal(normText('  Observe-ตัดขาด '), normText('observe ตัดขาด'));
  assert.equal(isRealRepair({ status: 'rejected' }), false);
  assert.equal(isRealRepair({ status: 'closed', is_sample: true }), false);
  assert.equal(isRealRepair({ status: 'checked' }), true);
});
