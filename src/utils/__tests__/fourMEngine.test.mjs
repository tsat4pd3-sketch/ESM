import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateDefDetailed, presetOf, APPROVER_PRESETS, RECORD_STEP_KEYS } from '../wfSchema.js';

/* fourMEngine.js import supabase (env ของเบราว์เซอร์) — ทดสอบตัว pure ด้วยการอ่านซอร์สแทนการ import */
const src = readFileSync(new URL('../fourMEngine.js', import.meta.url), 'utf8');
const fnSrc = src.slice(src.indexOf('export function fourMEngineRow'), src.indexOf('/** ส่วนงานที่เปิดสวิตช์'));
// eslint-disable-next-line no-new-func
const fourMEngineRow = new Function(`${fnSrc.replace('export ', '')}; return fourMEngineRow;`)();

const FLOW = {
  record: 'four_m',
  steps: [
    { key: 'sv', label: 'SV', kind: 'approve', assignee: { rule: 'perm_in_line', perm: 'four_m:approve_sv', match: 'scope' } },
    { key: 'qa', label: 'QA', kind: 'approve', skip_if: { field: 'requires_qa', eq: false }, assignee: { rule: 'perm_in_unit', perm: 'four_m:approve_qa', unit: 'QA' } },
  ],
};

test('fourMEngineRow — ไม่มีใบงาน = ปุ่มเดิม · มีงานของฉัน = กดได้ · ไม่ใช่ของฉัน = รอ n คน', () => {
  assert.deepEqual(fourMEngineRow(undefined, 'u1'), { engine: false });
  const eng = { inst: { step_rev: 3, blocked_reason: null, doc_no: '4M-2611-001' }, tasks: [{ id: 't1', assignee_id: 'u1' }, { id: 't2', assignee_id: 'u2' }] };
  const mine = fourMEngineRow(eng, 'u1');
  assert.equal(mine.engine, true); assert.equal(mine.mine.id, 't1'); assert.equal(mine.rev, 3); assert.equal(mine.waiting, 2);
  assert.equal(fourMEngineRow(eng, 'u9').mine, null);
  assert.equal(fourMEngineRow({ inst: { blocked_reason: 'x' }, tasks: [] }, 'u1').blocked, 'x');
  assert.equal(fourMEngineRow(eng, null).mine, null);   // ไม่รู้ตัวตน = ไม่มีปุ่ม
});

test('ใบ 4M (record) — ไม่ต้องมีช่องกรอก/role เปิดใบ · ใช้กฎตามไลน์ได้ · โครงขั้นตายตัว', () => {
  const base = { key: 'four_m', name: '4M', ownerSection: 'QA', form: { fields: [] }, startRoles: [] };
  assert.deepEqual(validateDefDetailed({ ...base, flow: FLOW }).map(e => e.msg), []);
  const swapped = { ...FLOW, steps: [FLOW.steps[1], FLOW.steps[0]] };
  assert.ok(validateDefDetailed({ ...base, flow: swapped }).some(e => /ตายตัว/.test(e.msg)));
  const extra = { ...FLOW, steps: [...FLOW.steps, { key: 's3', label: 'x', assignee: { rule: 'creator_head', levels: 1 } }] };
  assert.ok(validateDefDetailed({ ...base, flow: extra }).some(e => /ตายตัว/.test(e.msg)));
  assert.deepEqual(RECORD_STEP_KEYS.four_m, ['sv', 'qa']);
});

test('ใบทั่วไปยังห้ามกฎตามไลน์ + ต้องมีช่องกรอก (พฤติกรรมเดิม)', () => {
  const msgs = validateDefDetailed({ key: 'abc', name: 'x', ownerSection: 'PD1', form: { fields: [] }, flow: { steps: [FLOW.steps[0]] }, startRoles: [] }).map(e => e.msg);
  assert.ok(msgs.some(m => /ตามไลน์/.test(m)));
  assert.ok(msgs.some(m => /ช่องกรอก/.test(m)));
});

test('presetOf — แยก match ของกฎตามไลน์ (scope ≠ line) · ตัวเลือกเดิมไม่เปลี่ยน', () => {
  assert.equal(presetOf(FLOW.steps[0].assignee), 'sv_line');
  assert.equal(presetOf({ rule: 'perm_in_line', perm: 'four_m:approve_sv', match: 'line' }), 'custom');
  assert.equal(presetOf(FLOW.steps[1].assignee), 'qa');
  assert.ok(APPROVER_PRESETS.find(p => p.id === 'sv_line').recordOnly);
});

test('migration 20261130c — ข้ามขั้นด้วย skip_if ตรงกับนิยาม 4M ที่ seed (ค่าตายตัวต้องตรงกัน)', () => {
  const sql = readFileSync(new URL('../../../supabase/migrations/20261130c_four_m_wf_engine_main.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes('"skip_if": {"field": "requires_qa", "eq": false}'));
  assert.ok(sql.includes(`'{"field": "requires_qa", "eq": false}'::jsonb`));
  assert.ok(sql.includes('"match": "scope"'));
});
