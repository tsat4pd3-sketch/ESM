import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { colKind, templateEditableCols, templatePatch } from '../groupTemplates.js';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const NOW = new Date('2026-12-18T03:00:00Z');
const COLS = templateEditableCols([
  { name: 'is_enabled', type: 'boolean' }, { name: 'first_due_min', type: 'integer' }, { name: 'mid_lot_ratio', type: 'numeric' },
  { name: 'mid_mode', type: 'text' }, { name: 'updated_at', type: 'timestamp with time zone' }, { name: 'updated_by', type: 'text' },
  { name: 'updated_by_uid', type: 'uuid' }, { name: 'extra', type: 'jsonb' },
]);

test('ช่องที่แก้ได้: ตัดช่องตรวจสอบ + ชนิดที่ไม่มีตัวกรอก', () => {
  assert.deepEqual(COLS.map(c => `${c.name}:${c.kind}`), ['is_enabled:bool', 'first_due_min:num', 'mid_lot_ratio:num', 'mid_mode:text']);
  assert.equal(colKind('numeric(10,2)'), 'num');
  assert.equal(colKind('character varying(20)'), 'text');
  assert.equal(colKind('uuid'), null);
  assert.deepEqual(templateEditableCols(null), []);
});

test('patch: เฉพาะช่องที่เปลี่ยน · ไม่เปลี่ยน = ว่าง (ไม่ใส่ updated_at)', () => {
  const row = { id: 1, is_enabled: true, first_due_min: 20, mid_lot_ratio: '0.5', mid_mode: 'lot', updated_at: 'x' };
  assert.deepEqual(templatePatch(COLS, row, { is_enabled: true, first_due_min: '20', mid_lot_ratio: '0.50', mid_mode: 'lot' }, NOW), {});
  assert.deepEqual(templatePatch(COLS, row, { is_enabled: false, first_due_min: '25', mid_lot_ratio: '0.5', mid_mode: 'lot' }, NOW),
    { is_enabled: false, first_due_min: 25, updated_at: NOW.toISOString() });
});

test('patch: ตัวเลขว่าง = null · พิมพ์ผิด = ไม่ส่ง · ตารางไม่มี updated_at = ไม่เติม', () => {
  const row = { first_due_min: 20, mid_lot_ratio: null };
  assert.deepEqual(templatePatch(COLS, row, { first_due_min: '', mid_lot_ratio: 'abc' }, NOW), { first_due_min: null });
  assert.deepEqual(templatePatch(COLS, row, { first_due_min: 20, mid_lot_ratio: '' }, NOW), {});
});

test('จอแม่แบบ: เขียนผ่าน RPC แม่แบบเท่านั้น (ห้าม update ตารางค่าตั้งตรง = ไปโดนแถวไซต์)', () => {
  const src = readFileSync(join(ROOT, 'src/pages/groupAdmin/GroupTemplates.jsx'), 'utf8');
  assert.match(src, /rpc\('grp_cfg_template_save'/);
  assert.doesNotMatch(src, /\.from\(/);
  const ga = readFileSync(join(ROOT, 'src/pages/GroupAdmin.jsx'), 'utf8');
  assert.match(ga, /me\?\.su && <GroupTemplates/, 'จอแม่แบบโผล่เฉพาะ super user');
});
