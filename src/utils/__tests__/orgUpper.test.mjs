/* 🌐 กฎชั้นบนของ /org-setup (22/12) — ทั้ง 4 แท็บอ่านจาก orgUpper.js ที่เดียว
   ข้อมูลจำลองย่อจากทะเบียนจริง: AMF (2000) มี TSAT 3 โรงงาน (2110/2130/2140) · Mocy (4000) ยังไม่ลงผัง */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ORG_LEVEL_META, UPPER_PARENT_KINDS, upperChildKinds, isRegistryGap, upperPath, isUnderUpper, upperRows, upperShapeBlockReason,
  activeChildrenOfUpper, plantsOfCostCenters, registryGaps, companyTreeStatus,
} from '../orgUpper.js';
import { orgSaveBlockReason } from '../orgNodeEdit.js';
import { isUpperKind } from '../orgLayers.js';

const NODES = [
  { id: 'g', kind: 'company_group', name: 'Thai Summit Group', code: 'TSG', parent_id: null },
  { id: 'a', kind: 'spg', name: 'AMF', code: '2000', parent_id: 'g' },
  { id: 'c', kind: 'company', name: 'TSAT', code: '2100', parent_id: 'a' },
  { id: 'p4', kind: 'plant', name: 'TSAT-P4', code: '2140', parent_id: 'c' },
  { id: 's1', kind: 'section', name: 'PD1', parent_id: 'p4' },
  { id: 'd1', kind: 'department', name: 'Press', parent_id: 's1' },
  { id: 'l1', kind: 'line', name: 'LINE A', parent_id: 'd1' },
  { id: 's9', kind: 'section', name: 'ลอย', parent_id: null },
];
const COMPANIES = [
  { code: 'TSAT', spg_no: '2000', spg_name: 'AMF', sap_code: '2100' },
  { code: 'ITSA', spg_no: '2000', spg_name: 'AMF', sap_b1_code: '600' },
  { code: 'TSGP', spg_no: '4000', spg_name: 'Mocy', sap_code: '1400' },
  { code: 'OLD', spg_no: '4000', spg_name: 'Mocy', sap_code: '1499', is_active: false },
];
const PLANTS = plantsOfCostCenters([
  { company: 'TSAT', plant_code: '2110', note: 'SAP2027 TSAT-P1 · Press' },
  { company: 'TSAT', plant_code: '2110', note: 'SAP2027 TSAT-P1 · Weld' },
  { company: 'TSAT', plant_code: '2130', note: 'SAP2027 TSAT-P3 · CAD' },
  { company: 'TSAT', plant_code: '2140', note: 'ORG-009 Outbound' },
  { company: 'TSGP', plant_code: '1410', note: 'SAP2027 TSGP-P1 · x' },
  { company: null, plant_code: '9999', note: '' },
]);
const reg = (nodes) => registryGaps({ nodes, companies: COMPANIES, plants: PLANTS });
const codes = (gaps, kind) => gaps.filter(g => g.kind === kind).map(g => g.code);

test('บันไดเลเวล 0→6 ต่อเนื่อง ไม่ซ้ำ', () => {
  assert.deepEqual(['company_group', 'spg', 'company', 'plant', 'section', 'department', 'line'].map(k => ORG_LEVEL_META[k].level), [0, 1, 2, 3, 4, 5, 6]);
});

test('โรงงานจากทะเบียน: ไม่ซ้ำ · ชื่ออ่านจากหมายเหตุบัญชี · อ่านไม่ได้ = ชื่อย่อบริษัท ห้ามแต่ง', () => {
  assert.deepEqual(PLANTS.map(p => [p.plant_code, p.name]), [['1410', 'TSGP-P1'], ['2110', 'TSAT-P1'], ['2130', 'TSAT-P3'], ['2140', 'TSAT']]);
});

test('สายชั้นบน + ตัวกรองส่วนงาน', () => {
  assert.deepEqual(upperPath('l1', NODES).map(n => n.id), ['g', 'a', 'c', 'p4']);
  assert.deepEqual(upperPath('s9', NODES), []);
  assert.equal(isUnderUpper('s1', 'a', NODES), true);
  assert.equal(isUnderUpper('s9', 'a', NODES), false);
  assert.equal(isUnderUpper('s9', null, NODES), true, 'ไม่เลือก = ไม่กรอง');
  const loop = [{ id: 'x', kind: 'spg', parent_id: 'y' }, { id: 'y', kind: 'spg', parent_id: 'x' }];
  assert.equal(upperPath('x', loop).length, 2, 'วนกันเองต้องไม่ค้าง');
  assert.equal(upperRows(loop).length, 2, 'วนกันเองยังต้องเห็นครบ');
});

test('ยังไม่ลงผัง = ทะเบียนลบผัง · รหัสไม่ซ้ำของจริง · ไม่มีบริษัทปิดใช้', () => {
  const gaps = reg(NODES);
  assert.ok(gaps.every(isRegistryGap));
  assert.deepEqual(codes(gaps, 'spg'), ['4000']);
  assert.deepEqual(codes(gaps, 'plant').sort(), ['1410', '2110', '2130']);
  assert.deepEqual(codes(gaps, 'company'), ['600'], 'บริษัทที่มีโรงงาน เห็นผ่านโรงงาน ไม่ซ้ำชั้น');
  assert.equal(gaps.find(g => g.code === '2110').parent_id, 'c', 'ผังเปิดใช้บริษัท 2100 อยู่ ⇒ วางใต้บริษัท');
  assert.equal(gaps.find(g => g.code === '1410').parent_id, 'reg:spg:4000');
});

test('🔴 ปิดบริษัท TSAT แล้วย้าย P4 ขึ้น AMF ⇒ 2110/2130/2140 อยู่ชั้นเดียวกันใต้ AMF', () => {
  const flat = NODES.map(n => (n.id === 'p4' ? { ...n, parent_id: 'a' } : n.id === 'c' ? { ...n, is_active: false } : n));
  const rows = upperRows([...flat, ...reg(flat)]);
  const tsat = rows.filter(r => ['2110', '2130', '2140'].includes(r.node.code));
  assert.equal(tsat.length, 3);
  assert.ok(tsat.every(r => r.node.parent_id === 'a' && r.depth === 2));
});

test('ไม่มีกลุ่มบริษัท / มีมากกว่าหนึ่ง = ไม่เดา คืนว่าง', () => {
  assert.deepEqual(reg(NODES.filter(n => n.id !== 'g')), []);
  assert.deepEqual(reg([...NODES, { id: 'g2', kind: 'company_group', name: 'อื่น', parent_id: null }]), []);
});

test('สถานะบริษัทเทียบผัง', () => {
  const st = (c) => companyTreeStatus(COMPANIES.find(x => x.code === c), NODES, PLANTS);
  assert.deepEqual([st('TSAT').state, st('TSAT').inTree, st('TSAT').total], ['part', 1, 3]);
  assert.equal(st('ITSA').state, 'out');
  assert.equal(st('TSGP').state, 'out');
});

test('รูปผังชั้นบน: แม่ผิดชั้น/ไม่มีแม่/รหัสว่าง/รหัสซ้ำ = บล็อก แม้เป็น admin', () => {
  const admin = { nodes: NODES, isAdmin: true };
  const save = (f) => orgSaveBlockReason({ editing: null, ...f }, admin);
  assert.equal(save({ kind: 'plant', parentId: 'c', code: '2110' }), null);
  assert.equal(save({ kind: 'plant', parentId: 'a', code: '2110' }), null, 'โรงงานใต้ SPG ตรงๆ ได้');
  assert.equal(save({ kind: 'spg', parentId: 'g', code: '4000' }), null);
  assert.match(save({ kind: 'plant', parentId: 'g', code: '2110' }), /วางใต้หน่วยนี้ไม่ได้/);
  assert.match(save({ kind: 'company', parentId: null, code: '1400' }), /ต้องอยู่ภายใต้/);
  assert.match(save({ kind: 'plant', parentId: 'c', code: ' ' }), /กรอกรหัส/);
  assert.match(save({ kind: 'plant', parentId: 'c', code: '2140' }), /มีอยู่แล้ว/);
  assert.match(save({ kind: 'plant', parentId: 'reg:spg:4000', code: '1410' }), /วางใต้หน่วยนี้ไม่ได้/, 'แถวจากทะเบียนเป็นแม่ไม่ได้');
  assert.match(save({ kind: 'section', parentId: 'a' }), /วางใต้หน่วยนี้ไม่ได้/);
  assert.equal(save({ kind: 'section', parentId: null }), null, 'ส่วนงานยังไม่ผูกโรงงานได้เหมือนเดิม');
  assert.equal(save({ kind: 'line', parentId: 's1' }), null, 'ชั้นใต้ส่วนงาน admin ผ่านเหมือนเดิม');
  assert.equal(upperShapeBlockReason({ kind: 'plant', parentId: 'c', editing: NODES[3], code: '2140' }, NODES), null, 'แก้ตัวเองไม่นับซ้ำ');
});

test('🔴 คนที่ไม่ใช่ org:manage แก้/เพิ่มชั้นบนไม่ได้', () => {
  const own = { nodes: NODES, isAdmin: false, canOwn: true, mySecId: 's1' };
  assert.ok(orgSaveBlockReason({ kind: 'plant', parentId: 'c', editing: null, code: '2110' }, own));
  assert.ok(orgSaveBlockReason({ kind: 'spg', parentId: 'g', editing: NODES[1], code: '2000' }, own));
});

test('ปิดชั้นบนที่ยังมีลูกเปิดอยู่ ต้องรู้ชื่อลูก', () => {
  assert.deepEqual(activeChildrenOfUpper(NODES[2], NODES).map(n => n.id), ['p4']);
  assert.deepEqual(activeChildrenOfUpper(NODES[4], NODES), [], 'ส่วนงานใช้กฎเดิม');
  assert.deepEqual(upperChildKinds('spg'), ['company', 'plant']);
});

test('ด่านหน้า: 4 แท็บใช้ทะเบียน/กฎชุดเดียว · แถวยังไม่ลงผังไม่ถูกส่งไปพิมพ์', () => {
  const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
  const page = read('pages/OrgSetup.jsx');
  const tree = read('components/OrgTreeView.jsx');
  assert.match(page, /<OrgUpperPanel [^>]*registry=\{registry\}/);
  assert.match(page, /<OrgTreeView [^>]*registry=\{registry\}/);
  assert.match(page, /<TreeStatus [^>]*registry=\{registry\}/);
  assert.match(page, /teamGroups\.map/);
  assert.match(tree, /printOrgChart\(\{ \.\.\.opts, nodes \}\)/);
  assert.ok(Object.keys(ORG_LEVEL_META).filter(isUpperKind).every(k => new RegExp(`\\b${k}: '`).test(page)), 'KIND_LABEL/PARENT_LABEL ต้องมีชั้นบนครบ');
});

test('🏛️ iNet: ชั้นบนเป็นของ super user — จอซ่อนปุ่มตรงกับด่านในฐาน (20261225a)', () => {
  const read = (p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');
  const hook = read('src/utils/useOrgRegistry.js');
  assert.match(hook, /const seesAll = !IS_GROUP \|\| isSuper;/, 'ระบบเดิมต้องเห็น/จัดการได้เหมือนเดิม');
  assert.match(hook, /!seesAll \? \[\]/, 'คนที่เห็นผังไม่ครบ ห้ามโชว์แถว "ยังไม่ลงผัง"');
  assert.match(read('src/components/OrgUpperPanel.jsx'), /const canManage = canOrg && seesAll;/);
  // แม่ของแต่ละชั้นใน SQL ต้องตรงกับ UPPER_PARENT_KINDS
  const sql = read('inet/migrations/group/20261225a_grp_org_upper_manage_main.sql');
  const shape = sql.slice(sql.indexOf('function grp.upper_shape_ok'), sql.indexOf('function grp.tree_plants'));
  for (const [kind, parents] of Object.entries(UPPER_PARENT_KINDS)) {
    if (!isUpperKind(kind)) continue;
    const line = shape.split('\n').find(l => l.includes(`when '${kind}'`));
    assert.ok(line, `SQL ไม่มีกฎของ ${kind}`);
    const inSql = [...line.slice(line.indexOf('then')).matchAll(/'([a-z_]+)'/g)].map(m => m[1]).sort();
    assert.deepEqual(inSql, [...parents].filter(Boolean).sort(), `แม่ของ ${kind} ไม่ตรงกัน`);
  }
});
