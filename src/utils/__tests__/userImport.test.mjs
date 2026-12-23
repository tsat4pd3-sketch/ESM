import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsvRows, isUserImportSheet, readUserImport, planUserImport, planSummary, genPassword } from '../userImport.js';

const NODES = [
  { id: 'g', kind: 'spg', parent_id: null, name: 'AMF' },
  { id: 'p', kind: 'plant', parent_id: 'g', name: 'TSAT-P4' },
  { id: 'q', kind: 'plant', parent_id: 'g', name: 'อื่น' },
  { id: 'sec', kind: 'section', parent_id: 'p', name: 'PD2' },
  { id: 'sec2', kind: 'section', parent_id: 'q', name: 'PDX' },
];
const EMPS = [
  { id: 'e1', employee_id_code: '2109001', name: 'ก', team: 'A', line_id: 5, section: 'PD2', position: 'operator', org_node_id: 'sec' },
  { id: 'e2', employee_id_code: '2109002', name: 'ข', team: null, line_id: null, section: 'PD2', position: null, org_node_id: 'sec' },
  { id: 'e3', employee_id_code: '2109003', name: 'ค', org_node_id: null },
  { id: 'e4', employee_id_code: '2109004', name: 'ง', section: 'PDX', org_node_id: 'sec2' },
  { id: 'e5', employee_id_code: '2109005', name: 'จ', section: 'PD2', org_node_id: 'sec' },
];
const USERS = [
  { id: 'u5', email: 'jor@x', role: 'user', position: null, employee_id: null },
  { id: 'uA', email: 'boss@x', role: 'admin', employee_id: null },
];
const CTX = { employees: EMPS, users: USERS, roles: ['user', 'leader', 'supervisor', 'admin'], nodes: NODES,
  allowedPlants: new Set(['p']), positionKeyOf: (v) => (v === 'หัวหน้างาน' ? 'leader_pos' : v), positionKeys: new Set(['leader_pos', 'operator']) };

test('parseCsvRows — เครื่องหมายคำพูด ลูกน้ำในช่อง BOM แถวว่าง', () => {
  assert.deepEqual(parseCsvRows('﻿a,b\r\n"x, y","q""z"\n\n'), [['a', 'b'], ['x, y', 'q"z']]);
  assert.deepEqual(parseCsvRows('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
});

test('readUserImport — หัวไทย/อังกฤษ · เลขแถวตาม Excel · หัวไม่ครบ = error', () => {
  const r = readUserImport('Employee Code,Email,Role\n2109001,A@X,Leader');
  assert.equal(r.error, null);
  assert.deepEqual(r.rows[0], { rowNo: 2, empCode: '2109001', name: '', email: 'a@x', position: '', role: 'leader' });
  assert.ok(readUserImport('a,b\n1,2').error);
  assert.equal(isUserImportSheet([['รหัสพนักงาน', 'ชื่อ-สกุล (ช่วยอ่าน)', 'อีเมล login', 'ตำแหน่งที่ปฏิบัติงาน', 'ชุดสิทธิ์']]), true);
});

test('planUserImport — สร้าง/แก้/ไม่เปลี่ยน/ผิด พร้อมเหตุผล', () => {
  const rows = [
    { rowNo: 2, empCode: '2109001', email: 'kor@x', position: 'หัวหน้างาน', role: 'leader' },   // create
    { rowNo: 3, empCode: '2109002', email: 'khor@x', position: '', role: 'leader' },            // leader ไม่มีไลน์
    { rowNo: 4, empCode: '2109003', email: 'kho@x', position: '', role: 'user' },              // ไม่มีสังกัด
    { rowNo: 5, empCode: '2109004', email: 'ngor@x', position: '', role: 'user' },             // โรงงานอื่น
    { rowNo: 6, empCode: '2109005', email: 'jor@x', position: '', role: 'supervisor' },        // update
    { rowNo: 7, empCode: '9999999', email: 'none@x', position: '', role: 'user' },             // ไม่มีในทะเบียน
    { rowNo: 8, empCode: '2109002', email: 'boss@x', position: '', role: 'user' },             // ไม่ error ซ้ำรหัส? (ซ้ำกับแถว 3)
    { rowNo: 9, empCode: '2109008', email: 'x@x', position: '', role: 'admin' },               // admin
    { rowNo: 10, empCode: '2109006', email: 'bad', position: '', role: 'user' },               // อีเมลผิด
    { rowNo: 11, empCode: '2109007', email: 'y@x', position: '', role: 'nope' },               // role ไม่รู้จัก
  ];
  const p = planUserImport(rows, CTX);
  assert.equal(p[0].action, 'create');
  assert.equal(p[0].patch.position, 'leader_pos');
  assert.equal(p[0].plant.id, 'p');
  assert.match(p[1].reason, /ซ้ำในไฟล์/);           // รหัส 2109002 อยู่ 2 แถว
  assert.match(p[2].reason, /ไม่มีสังกัด/);
  assert.match(p[3].reason, /ไม่ใช่โรงงานที่คุณดูแล/);
  assert.equal(p[4].action, 'update');
  assert.deepEqual(p[4].patch, { role: 'supervisor', employee_id: 'e5', account_kind: 'person' });
  assert.match(p[5].reason, /ไม่มีในทะเบียนพนักงาน/);
  assert.match(p[7].reason, /admin/);
  assert.match(p[8].reason, /รูปแบบ/);
  assert.match(p[9].reason, /ไม่รู้จักชุดสิทธิ์/);
  assert.deepEqual(planSummary(p), { create: 1, update: 1, same: 0, error: 8 });
});

test('planUserImport — ไม่เปลี่ยน · leader ไม่มีไลน์ · บัญชี admin เดิม · พนักงานมีบัญชีอื่นแล้ว', () => {
  const users = [{ id: 'u1', email: 'kor@x', role: 'leader', position: 'operator', employee_id: 'e1' },
    { id: 'uA', email: 'boss@x', role: 'admin', employee_id: null }];
  const ctx = { ...CTX, users };
  const [same, lead, adm] = planUserImport([
    { rowNo: 2, empCode: '2109001', email: 'kor@x', position: '', role: 'leader' },
    { rowNo: 3, empCode: '2109002', email: 'khor@x', position: '', role: 'leader' },
    { rowNo: 4, empCode: '2109005', email: 'boss@x', position: '', role: 'user' },
  ], ctx);
  const [other] = planUserImport([{ rowNo: 2, empCode: '2109001', email: 'new@x', position: '', role: 'user' }], ctx);
  assert.equal(same.action, 'same');
  assert.match(lead.reason, /leader ต้องมีไลน์/);
  assert.match(adm.reason, /admin/);
  assert.match(other.reason, /มีบัญชีอยู่แล้ว/);
});

test('allowedPlants = null (ระบบเดิม) ไม่เช็คโรงงาน', () => {
  const [r] = planUserImport([{ rowNo: 2, empCode: '2109004', email: 'ngor@x', position: '', role: 'user' }], { ...CTX, allowedPlants: null });
  assert.equal(r.action, 'create');
});

test('genPassword — ยาวตามสั่ง ไม่มีตัวสับสน', () => {
  let i = 0;
  const pw = genPassword(() => (i++ * 7) % 50, 12);
  assert.equal(pw.length, 12);
  assert.doesNotMatch(pw, /[0O1lI]/);
});
