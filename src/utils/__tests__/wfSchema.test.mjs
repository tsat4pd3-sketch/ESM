import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkData, validateDef, nextKey, TEMPLATE_4M, FIELD_TYPE_MAP, moveItem, movedIndex, insertField } from '../wfSchema.js';
import { wfFlow } from '../wfFlow.js';

const FORM = { fields: [
  { key: 'cat', type: 'select', label: 'หมวด', required: true, options: ['A', 'B'] },
  { key: 'qty', type: 'number', label: 'จำนวน' },
  { key: 'h', type: 'heading', label: 'หัวข้อ', required: true },
] };

test('checkData — ช่องบังคับ · ตัวเลข · ตัวเลือก · หัวข้อไม่ต้องกรอก (ตรงกับ wf_check_data)', () => {
  assert.equal(checkData(FORM, {}), 'กรุณากรอก: หมวด');
  assert.equal(checkData(FORM, { cat: '  ' }), 'กรุณากรอก: หมวด');
  assert.equal(checkData(FORM, { cat: 'C' }), 'ค่าที่เลือกไม่อยู่ในตัวเลือก: หมวด');
  assert.equal(checkData(FORM, { cat: 'A', qty: '1x' }), 'ต้องเป็นตัวเลข: จำนวน');
  assert.equal(checkData(FORM, { cat: 'A', qty: '-2.5' }), null);
  assert.equal(checkData(FORM, null), 'ข้อมูลฟอร์มไม่ถูกต้อง');
});

test('validateDef — แม่แบบ 4M ผ่าน · ขาดผู้อนุมัติ/ผู้เปิดอนุมัติเอง/role ว่าง = ไม่ผ่าน', () => {
  const ok = { key: 'test_4m', name: 'x', ownerSection: 'PD3', form: TEMPLATE_4M.form, flow: TEMPLATE_4M.flow, startRoles: TEMPLATE_4M.startRoles };
  assert.deepEqual(validateDef(ok), []);
  const bad = validateDef({ ...ok, key: 'Bad-Key', startRoles: [],
    flow: { steps: [{ key: 's1', label: 'x', kind: 'approve', assignee: { rule: 'creator' } }, { key: 's1', label: 'y', assignee: {} }] } });
  assert.ok(bad.some(e => /รหัสใบงาน/.test(e)));
  assert.ok(bad.some(e => /ผู้เปิดใบอนุมัติเองไม่ได้/.test(e)));
  assert.ok(bad.some(e => /ยังไม่ได้ตั้งผู้อนุมัติ/.test(e)));
  assert.ok(bad.some(e => /ซ้ำ/.test(e)));
  assert.ok(bad.some(e => /role/.test(e)));
});

test('แม่แบบ 4M — ช่องคน/เครื่อง/MAT/ไลน์ ใช้ picker กลาง (UI §5.1.2)', () => {
  for (const t of ['person', 'machine', 'mat', 'line']) assert.ok(FIELD_TYPE_MAP[t].picker, t);
  assert.equal(nextKey('f', [{ key: 'f1' }, { key: 'f2' }]), 'f3');
});

test('wfFlow — ยื่นใบ + ขั้นตามนิยาม · กำลังอนุมัติ/ครบ/ตีกลับ/ยกเลิก/ส่งกลับ/ไม่รู้จัก', () => {
  const flow = TEMPLATE_4M.flow;
  const st = (f) => f.steps.map(s => s.state + (s.tone ? '/' + s.tone : ''));
  assert.deepEqual(st(wfFlow({ status: 'in_progress', current_step: 0 }, flow)), ['done', 'current', 'todo']);
  assert.deepEqual(st(wfFlow({ status: 'in_progress', current_step: 1 }, flow)), ['done', 'done', 'current']);
  assert.deepEqual(st(wfFlow({ status: 'approved', current_step: null }, flow)), ['done', 'done', 'done']);
  assert.deepEqual(st(wfFlow({ status: 'rejected', current_step: 1 }, flow)), ['done', 'done', 'done/bad']);
  assert.deepEqual(st(wfFlow({ status: 'cancelled', current_step: 0 }, flow)), ['done', 'done/none', 'todo']);
  assert.deepEqual(st(wfFlow({ status: 'returned', current_step: 1 }, flow)), ['current', 'todo', 'todo']);
  assert.equal(wfFlow({ status: 'weird' }, flow).known, false);
  assert.match(wfFlow({ status: 'in_progress', current_step: 0, blocked_reason: 'ไม่มีใคร' }, flow).waiting, /หาผู้อนุมัติไม่ได้/);
});

/* ── 30/11 หน้าออกแบบใช้ง่ายขึ้น (ร่างจริง IO-GL / PM Machine) ─────────────────────────── */
import { presetOf, APPROVER_PRESETS, stepKindWarning, validateDefDetailed, autoDefKey, dedupeFieldKeys } from '../wfSchema.js';

test('presetOf — assignee เดิมจับคู่ตัวเลือกภาษาคนได้ · ไม่ตรง = custom · ว่าง = ""', () => {
  for (const p of APPROVER_PRESETS.filter(x => !x.custom)) assert.equal(presetOf(p.assignee), p.id, p.id);
  assert.equal(presetOf({}), '');
  assert.equal(presetOf({ rule: 'perm_in_unit', perm: 'lpa:manage', unit: 'PD1' }), 'custom');
  assert.equal(presetOf({ rule: 'perm_in_line', perm: 'four_m:approve_sv' }), 'custom');
  assert.equal(presetOf({ rule: 'creator_head', levels: 3 }), 'custom');
});

test('stepKindWarning — ชื่อ "อนุมัติ" แต่ตั้งรับทราบ = เตือน (ร่าง IO-GL)', () => {
  assert.match(stepKindWarning({ label: 'หัวหน้างานอนุมัติ', kind: 'ack' }), /รับทราบ/);
  assert.equal(stepKindWarning({ label: 'หัวหน้างานอนุมัติ', kind: 'approve' }), null);
  assert.equal(stepKindWarning({ label: 'แจ้งผู้เกี่ยวข้อง', kind: 'ack' }), null);
});

test('validateDefDetailed — บอกส่วน + ลำดับที่ผิด · validateDef ข้อความเท่าเดิม', () => {
  const d = validateDefDetailed({ key: 'ok_key', name: '', ownerSection: 'PD3',
    form: { fields: [{ key: 'f1', type: 'text', label: '' }] },
    flow: { steps: [{ key: 's1', label: 'x', assignee: {} }] }, startRoles: [] });
  assert.ok(d.some(e => e.where === 'info' && /ชื่อใบงาน/.test(e.msg)));
  assert.ok(d.some(e => e.where === 'field' && e.i === 0 && /ชื่อช่อง/.test(e.msg)));
  assert.ok(d.some(e => e.where === 'step' && e.i === 0 && /ผู้อนุมัติ/.test(e.msg)));
  assert.ok(d.some(e => e.where === 'roles'));
  assert.ok(validateDefDetailed({ key: 'Rev 00' }).some(e => e.where === 'advanced'));
});

test('autoDefKey — ผ่านกติการหัสใบ · ตรึงเวลาได้ (ด่านนาฬิกา +400 วัน)', () => {
  const k = autoDefKey(1764500000000, () => 0.5);
  assert.match(k, /^[a-z][a-z0-9_]{1,39}$/);
  assert.equal(k, autoDefKey(1764500000000, () => 0.5));
});

test('dedupeFieldKeys — รหัสช่องซ้ำ (ร่าง PM Machine มี f1 สองช่อง) ตั้งใหม่ · ช่องที่ไม่ซ้ำไม่แตะ', () => {
  const { fields, changed } = dedupeFieldKeys([{ key: 'f1', label: 'a' }, { key: 'f2', label: 'b' }, { key: 'f1', label: 'c' }]);
  assert.equal(changed, 1);
  assert.deepEqual(fields.map(f => f.key), ['f1', 'f2', 'f3']);
  assert.equal(fields[2].label, 'c');
  assert.equal(dedupeFieldKeys([{ key: 'a1' }]).changed, 0);
});

test('checkData — ช่องหลายค่า: array ว่าง = ยังไม่กรอก (ตรงกับ wf_check_data 20261130)', () => {
  const F = { fields: [{ key: 'm', type: 'machine_multi', label: 'เครื่อง', required: true }] };
  assert.equal(checkData(F, { m: [] }), 'กรุณากรอก: เครื่อง');
  assert.equal(checkData(F, { m: ['', ' '] }), 'กรุณากรอก: เครื่อง');
  assert.equal(checkData(F, { m: ['SP-10'] }), null);
});

test('ลากวาง — moveItem ย้ายไป "ช่องว่างก่อนตำแหน่ง to" · movedIndex ตามไปถูกที่', () => {
  const a = ['A', 'B', 'C', 'D'];
  assert.deepEqual(moveItem(a, 0, 4), ['B', 'C', 'D', 'A']);   // ลาก A ไปท้าย
  assert.deepEqual(moveItem(a, 3, 0), ['D', 'A', 'B', 'C']);   // ลาก D ขึ้นบนสุด
  assert.deepEqual(moveItem(a, 1, 3), ['A', 'C', 'B', 'D']);   // B ไปก่อน D
  assert.equal(moveItem(a, 1, 1), a);                            // วางที่เดิม (ก่อนตัวเอง)
  assert.equal(moveItem(a, 1, 2), a);                            // วางที่เดิม (หลังตัวเอง)
  assert.equal(moveItem(a, 9, 0), a);                            // นอกช่วง = ไม่ย้าย
  assert.equal(moveItem(a, 0, 5), a);
  assert.deepEqual(a, ['A', 'B', 'C', 'D']);                     // ไม่แก้ของเดิม
  for (const [f, t] of [[0, 4], [3, 0], [1, 3], [2, 0]]) assert.equal(moveItem(a, f, t)[movedIndex(a.length, f, t)], a[f]);
});

test('ลากวาง — insertField แทรกตามตำแหน่ง · รหัสไม่ซ้ำ · ชนิดไม่รู้จักไม่แทรก', () => {
  const fs = [{ key: 'f1', type: 'text', label: 'ก' }, { key: 'f2', type: 'number', label: 'ข' }];
  const r = insertField(fs, 'date', 1);
  assert.equal(r.index, 1);
  assert.deepEqual(r.fields.map(f => f.key), ['f1', 'f3', 'f2']);
  assert.equal(r.fields[1].type, 'date');
  assert.equal(r.fields[1].required, false);
  assert.equal(insertField(fs, 'text').index, 2);                // ไม่ระบุ = ท้าย
  assert.equal(insertField(fs, 'text', 99).index, 2);
  assert.deepEqual(insertField(fs, 'nope', 0), { fields: fs, index: -1 });
  const g = insertField([{ key: 'grid', type: 'checkgrid' }], 'checkgrid', 0, () => ({ key: 'grid', type: 'checkgrid', label: 'ตาราง' }));
  assert.equal(g.fields[0].key, 'grid1');                        // รหัสพิเศษชน = ตั้งใหม่
  assert.equal(fs.length, 2);                                     // ไม่แก้ของเดิม
});

/* 🔀 แตกทางตามเงื่อนไข — ตัวอย่างเดียวกับที่จำลองบนฐานจริง 03/12 (wf_next_step / wf_check_when) */
import { stepApplies, nextStep, whenError, flowNodes } from '../wfSchema.js';
const BR_FORM = { fields: [
  { key: 'typ', type: 'select', label: 'ประเภทงาน', required: true, options: ['ซ่อม', 'เปลี่ยนใหม่'] },
  { key: 'q', type: 'yesno', label: 'ด่วน' }, { key: 't', type: 'text', label: 'เรื่อง' } ] };
const BR_STEPS = [
  { key: 'sv', label: 'SV', assignee: { rule: 'creator_head', levels: 1 } },
  { key: 'mtn', label: 'ช่าง', when: { field: 'typ', op: 'eq', value: 'ซ่อม' }, assignee: { rule: 'creator_head', levels: 1 } },
  { key: 'qa', label: 'QA', when: { field: 'typ', op: 'eq', value: 'เปลี่ยนใหม่' }, assignee: { rule: 'creator_head', levels: 1 } },
  { key: 'mgr', label: 'ผจก', kind: 'ack', assignee: { rule: 'creator_head', levels: 2 } } ];

test('แตกทาง — nextStep ตรงกับ wf_next_step (ซ่อม 0→1→3 · เปลี่ยนใหม่ 0→2→3)', () => {
  const r = { typ: 'ซ่อม' }; const n = { typ: 'เปลี่ยนใหม่' };
  assert.deepEqual([nextStep(BR_STEPS, r, 0), nextStep(BR_STEPS, r, 1), nextStep(BR_STEPS, r, 2), nextStep(BR_STEPS, r, 4)], [0, 1, 3, null]);
  assert.deepEqual([nextStep(BR_STEPS, n, 1), nextStep(BR_STEPS, n, 3)], [2, 3]);
  const ne = { when: { field: 'q', op: 'ne', value: 'yes' } };
  assert.equal(stepApplies(ne, { q: 'no' }), true); assert.equal(stepApplies(ne, { q: 'yes' }), false); assert.equal(stepApplies(ne, {}), true);
  // skip_if เดิม (4M ไม่ต้อง QA) — เทียบค่าตรงตัว
  const qa = { skip_if: { field: 'requires_qa', eq: false } };
  assert.equal(stepApplies(qa, { requires_qa: false }), false); assert.equal(stepApplies(qa, { requires_qa: true }), true); assert.equal(stepApplies(qa, {}), true);
});

test('แตกทาง — ด่านเงื่อนไขตรงกับ wf_check_when', () => {
  assert.equal(whenError(BR_STEPS[1], BR_FORM.fields, {}), null);
  assert.match(whenError({ when: { field: 'zz', op: 'eq', value: 'a' } }, BR_FORM.fields, {}), /ไม่มีในฟอร์ม/);
  assert.match(whenError({ when: { field: 't', op: 'eq', value: 'a' } }, BR_FORM.fields, {}), /ใช้ได้กับช่อง/);
  assert.match(whenError({ when: { field: 'typ', op: 'eq', value: 'x' } }, BR_FORM.fields, {}), /ไม่อยู่ในตัวเลือก/);
  assert.match(whenError({ when: { field: 'q', op: 'eq', value: '' } }, BR_FORM.fields, {}), /ยังไม่ได้เลือกค่า/);
  assert.match(whenError(BR_STEPS[1], BR_FORM.fields, { binding: { subject: 'grid' } }), /ใบฟอร์มทั่วไป/);
  const base = { key: 'wf_x1', name: 'x', ownerSection: 'PD1', form: BR_FORM, startRoles: ['admin'] };
  assert.equal(validateDefDetailed({ ...base, flow: { steps: BR_STEPS } }).filter(e => e.where === 'step').length, 0);
  const allCond = validateDefDetailed({ ...base, flow: { steps: [BR_STEPS[1]] } }).map(e => e.msg);
  assert.ok(allCond.some(m => /อย่างน้อย 1 ขั้นที่ไม่มีเงื่อนไข/.test(m)));
});

test('แตกทาง — flowNodes จัดขั้นติดกันที่อ้างช่องเดียวกันเป็นกล่องแยกทาง', () => {
  assert.deepEqual(flowNodes(BR_STEPS), [
    { kind: 'step', i: 0 },
    { kind: 'branch', field: 'typ', start: 1, end: 2, paths: [{ value: 'ซ่อม', items: [1] }, { value: 'เปลี่ยนใหม่', items: [2] }] },
    { kind: 'step', i: 3 },
  ]);
  assert.deepEqual(flowNodes([{ key: 'a' }]), [{ kind: 'step', i: 0 }]);
  assert.equal(flowNodes([{ when: { field: 'q', op: 'ne', value: 'yes' } }])[0].kind, 'step');   // ne = ขั้นเดี่ยวมีเงื่อนไข
});

import { placeStep } from '../wfSchema.js';
test('แตกทาง — placeStep: ย้าย/เพิ่มลงเส้นหลักหรือทางแยก + ตั้ง/ถอดเงื่อนไขให้เอง', () => {
  const keys = (r) => r.steps.map(s => `${s.key}${s.when ? `[${s.when.value}]` : ''}`).join(' ');
  // ผจก (3) ย้ายเข้าทาง "ซ่อม" ต่อท้ายช่าง
  assert.equal(keys(placeStep(BR_STEPS, 3, { branch: 1, value: 'ซ่อม' })), 'sv mtn[ซ่อม] mgr[ซ่อม] qa[เปลี่ยนใหม่]');
  // ช่าง (1) ย้ายออกมาเส้นหลักท้ายสุด → ถอดเงื่อนไข
  const r = placeStep(BR_STEPS, 1, { main: 3 });
  assert.equal(keys(r), 'sv qa[เปลี่ยนใหม่] mgr mtn'); assert.equal(r.index, 3);
  // ช่างย้ายไปทาง "เปลี่ยนใหม่" ก่อน QA
  assert.equal(keys(placeStep(BR_STEPS, 1, { branch: 1, value: 'เปลี่ยนใหม่', at: 0 })), 'sv mtn[เปลี่ยนใหม่] qa[เปลี่ยนใหม่] mgr');
  // ขั้นใหม่ลงเส้นหลักหน้าแรก
  const n = placeStep(BR_STEPS, null, { main: 0 }, { key: 's9', label: '' });
  assert.equal(keys(n), 's9 sv mtn[ซ่อม] qa[เปลี่ยนใหม่] mgr'); assert.equal(n.index, 0);
  // เป้าผิด = ของเดิม
  assert.equal(placeStep(BR_STEPS, 1, { branch: 0, value: 'ซ่อม' }).index, -1);
  assert.equal(placeStep(BR_STEPS, 1, { main: 9 }).index, -1);
  assert.equal(BR_STEPS[1].when.value, 'ซ่อม');   // ไม่แก้ของเดิม
});
