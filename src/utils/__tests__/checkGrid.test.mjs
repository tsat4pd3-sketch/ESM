import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gridOf, cellGlyph, ppeToGridCell, validateGrid, emptyGrid, daysOfMonth, isBbsGridMonth, gridTally, bbsCellGate } from '../checkGrid.js';
import { ppeToMark } from '../bbsMarks.js';
import { isItemGrid, itemRows, myGridTier, canWriteGroup, groupOfRowKey, groupNoteKey, itemAutoCells, itemPassMark, GRID_ITEM_AUTO } from '../checkGrid.js';

const BBS = {
  type: 'checkgrid', rows: 'line_employees', recordPerm: 'bbs:record', autofill: 'ppe_daily',
  marks: [{ key: 'ok', glyph: '✓', label: 'เหมาะสม' }, { key: 'ng', glyph: '#', label: 'ไม่เหมาะสม', needsItem: true },
          { key: 'fixed', glyph: 'm', label: 'ปรับแก้' }, { key: 'na', glyph: '✗', label: 'ไม่ได้ตรวจ' }],
  items: [{ seq: 1, text: 'หมวก', auto: 'helmet' }, { seq: 2, text: 'รองเท้า', auto: 'boots' }, { seq: 3, text: 'ถุงมือ', auto: 'gloves' }, { seq: 4, text: 'ชุด' }],
};

test('ตัวเติม PPE ของตารางกลาง = กติกาเดียวกับ BBS เดิม (ppeToMark) ทุกกรณี', () => {
  const bySrc = { helmet: 1, boots: 2, gloves: 3 };
  const logs = [null, { is_present: false }, { is_present: true, has_helmet: true, has_boots: true, has_gloves: true },
    { is_present: true, has_helmet: false, has_boots: true, has_gloves: true },
    { is_present: true, has_helmet: false, has_boots: false, has_gloves: true }, { is_present: true }];
  for (const l of logs) {
    const a = ppeToMark(l, bySrc), b = ppeToGridCell(l, BBS);
    if (!a) { assert.equal(b, null); continue; }
    assert.equal(b.mark, a.mark); assert.equal(b.item_seq ?? null, a.agreement_seq ?? null); assert.equal(b.note ?? null, a.note ?? null);
  }
});

test('ไม่มีสัญลักษณ์ปลายทางในฟอร์ม = ไม่เติม (ห้ามเดา)', () => {
  const cfg = { ...BBS, marks: [{ key: 'ok', glyph: '✓', label: 'x' }] };
  assert.equal(ppeToGridCell({ is_present: false }, cfg), null);
  assert.equal(ppeToGridCell({ is_present: true, has_helmet: false }, cfg), null);
});

test('cellGlyph — ต้องระบุข้อ = เลขข้อ · ไม่รู้จัก = ?', () => {
  assert.equal(cellGlyph(BBS, { mark: 'ng', item_seq: 5 }), '5');
  assert.equal(cellGlyph(BBS, { mark: 'ok' }), '✓');
  assert.equal(cellGlyph(BBS, { mark: 'zzz' }), '?');
  assert.equal(cellGlyph(BBS, null), '');
});

test('validateGrid — ผ่านแม่แบบ BBS · ด่านคีย์สิทธิ์/หัวข้อ/ตัวเติม', () => {
  assert.deepEqual(validateGrid(BBS), []);
  assert.ok(validateGrid({ ...BBS, recordPerm: '' }).length);
  assert.ok(validateGrid({ ...BBS, items: [] }).length);
  assert.ok(validateGrid({ ...BBS, items: BBS.items.map(i => ({ ...i, auto: null })) }).length);
  const e = emptyGrid(); assert.ok(validateGrid(e).some(x => x.includes('คีย์สิทธิ์')));
});

test('ตัวช่วยอื่น', () => {
  assert.equal(gridOf({ fields: [{ type: 'text' }, BBS] }), BBS);
  assert.equal(gridOf(null), null);
  assert.equal(daysOfMonth('2026-02'), 28);
  assert.equal(daysOfMonth('x'), 0);
  assert.equal(isBbsGridMonth('2026-08'), true);   // 02/12 ทุกเดือนใช้ตารางกลาง (ย้ายข้อมูลเก่าแล้ว)
  assert.equal(isBbsGridMonth('2026-12'), true);
  assert.equal(isBbsGridMonth(''), false);
  assert.equal(isBbsGridMonth('2027-01'), true);
  const t = gridTally(BBS, { a: { mark: 'ok', source: 'ppe' }, b: { mark: 'ng', source: 'manual' } });
  assert.deepEqual([t.by.ok, t.by.ng, t.auto, t.manual], [1, 1, 1, 1]);
});

/* 🕗 02/12 BBS ติ๊กมือ = วันนี้ · เติม PPE = ในเดือน ≤ วันนี้ — ตรรกะต้องตรงกับ trigger trg_wf_grid_cells_bbs_today (20261202b) */
test('bbsCellGate — ติ๊กมือวันนี้เท่านั้น · ตัวเติมย้อนได้ในเดือน', () => {
  const today = '2026-12-10';
  assert.equal(bbsCellGate({ month: '2026-12', day: 10, today }).ok, true);
  assert.equal(bbsCellGate({ month: '2026-12', day: 9, today }).code, 'past');
  assert.equal(bbsCellGate({ month: '2026-12', day: 11, today }).code, 'future');
  assert.equal(bbsCellGate({ month: '2026-11', day: 30, today }).code, 'past');
  assert.equal(bbsCellGate({ month: '2026-12', day: 1, source: 'ppe', today }).ok, true);
  assert.equal(bbsCellGate({ month: '2026-12', day: 11, source: 'ppe', today }).code, 'future');
  assert.equal(bbsCellGate({ month: '2026-11', day: 30, source: 'ppe', today }).code, 'other_month');
  assert.equal(bbsCellGate({ month: '2026-12', day: 'x', today }).ok, false);
});

/* 📋 01/12 แถว = หัวข้อหน้าที่ แบ่งกลุ่มตามระดับ — ตรรกะต้องตรงกับ DB `wf_grid_can_write_row()` (migration 20261201)
   ผลจำลองบนฐานจริง 01/12: หัวหน้าไลน์ = กลุ่ม ✓ แผนก ✗ ส่วน ✗ · หัวหน้าแผนก = กลุ่ม ✓ แผนก ✓ ส่วน ✗ · ผจก.(ไม่อยู่กลุ่มไหน) = ✗ ทั้งหมด */
const DUTY = {
  type: 'checkgrid', rows: 'items', recordPerm: 'lpa:record',
  marks: [{ key: 'ok', glyph: '/', label: 'ปฏิบัติ' }, { key: 'ng', glyph: '×', label: 'ไม่ปฏิบัติ' }],
  groups: [
    { key: 'dept', title: 'หัวหน้าแผนก', tier: 2, positions: ['dept_head'], note: true, rows: [{ key: 'r1', text: 'ประชุม' }, { key: 'r2', text: 'ตรวจเอกสาร' }] },
    { key: 'group', title: 'หัวหน้ากลุ่ม', tier: 1, positions: ['line_leader', 't1'], note: true, rows: [{ key: 'r1', text: 'เตรียมงาน' }] },
    { key: 'section', title: 'หัวหน้าส่วน', tier: 3, positions: ['section_head'], note: false, rows: [{ key: 'r1', text: 'ภาพรวม' }] },
  ],
};
test('แถวหัวข้อหน้าที่ — แถวเรียงตามกลุ่ม · คีย์ <กลุ่ม>.<แถว> · หมายเหตุ note:<กลุ่ม>', () => {
  assert.equal(isItemGrid(DUTY), true);
  assert.equal(isItemGrid(BBS), false);
  assert.deepEqual(itemRows(DUTY).map(r => r.id), ['dept.r1', 'dept.r2', 'group.r1', 'section.r1']);
  assert.deepEqual(itemRows(BBS), []);
  assert.equal(groupOfRowKey(DUTY, 'group.r1').key, 'group');
  assert.equal(groupOfRowKey(DUTY, groupNoteKey(DUTY.groups[0])).key, 'dept');
  assert.equal(groupOfRowKey(DUTY, 'x.r1'), null);
});
test('ติ๊กได้ = กลุ่มตัวเอง + ระดับต่ำกว่า (ทดแทน) · ไม่รู้ตำแหน่ง = ไม่ได้ · ไม่มี role ข้าม · ใบแถวพนักงานไม่แตะ', () => {
  const [dept, group, section] = DUTY.groups;
  const ok = (pos, g, o = {}) => canWriteGroup(DUTY, g, { position: pos, ...o }).ok;
  assert.equal(myGridTier(DUTY, 'dept_head'), 2);
  assert.equal(ok('line_leader', group), true);
  assert.equal(ok('line_leader', dept), false);
  assert.equal(ok('dept_head', group), true);      // ทดแทนหัวหน้ากลุ่มที่ไม่มา
  assert.equal(ok('dept_head', dept), true);
  assert.equal(ok('dept_head', section), false);
  assert.equal(ok('section_head', dept), true);
  assert.equal(ok('manager', group), false);       // ไม่อยู่กลุ่มไหน
  assert.equal(ok(null, group), false);
  assert.equal(canWriteGroup(BBS, null, { position: null }).ok, true);
});
test('validateGrid แถวหัวข้อ — ต้องมีกลุ่ม/ตำแหน่ง/หัวข้อ · ห้ามสัญลักษณ์ระบุข้อและตัวเติม', () => {
  assert.deepEqual(validateGrid(DUTY), []);
  assert.ok(validateGrid({ ...DUTY, groups: [] }).some(e => /อย่างน้อย 1 กลุ่ม/.test(e)));
  assert.ok(validateGrid({ ...DUTY, groups: [{ ...DUTY.groups[0], positions: [] }] }).some(e => /ตำแหน่ง/.test(e)));
  assert.ok(validateGrid({ ...DUTY, marks: [...DUTY.marks, { key: 'x', label: 'x', needsItem: true }] }).some(e => /ต้องระบุข้อ/.test(e)));
  assert.ok(validateGrid({ ...DUTY, autofill: 'ppe_daily' }).some(e => /ตัวเติม/.test(e)));
});
test('migration 20261201 — DB ใช้ตรรกะเดียวกัน (กลุ่ม = ก่อนจุด / note: · ระดับ ≤ ระดับสูงสุดของตำแหน่ง)', () => {
  const sql = readFileSync(new URL('../../../supabase/migrations/20261201_wf_grid_item_rows_main.sql', import.meta.url), 'utf8');
  assert.match(sql, /split_part\(p_row_key, '\.', 1\)/);
  assert.match(sql, /p_row_key like 'note:%'/);
  assert.match(sql, /coalesce\(\(g->>'tier'\)::int, 0\) <= my_tier/);
  assert.match(sql, /coalesce\(f->>'rows', ''\) <> 'items' then return true/);
});

test('ตัวเติมรายหัวข้อ — มีหลักฐาน = "ทำแล้ว" เท่านั้น · ไม่มี = เว้นว่าง · ไม่ทับที่กรอกเอง · ไม่เกินวันของเดือน', () => {
  const cfg = { ...DUTY, groups: [
    { ...DUTY.groups[0], rows: [{ key: 'r1', text: 'ปิดกะ', auto: 'session_close' }, { key: 'r2', text: 'ประชุม' }] },
    { ...DUTY.groups[1], rows: [{ key: 'r1', text: 'PPE', auto: 'ppe' }] },
  ] };
  assert.equal(itemPassMark(cfg), 'ok');
  const ev = { session_close: new Set([1, 2, 40]), ppe: new Set([2]) };
  const cells = { 'dept.r1|2': { mark: 'ng', source: 'manual' } };
  const { rows, skipManual } = itemAutoCells(cfg, ev, cells, { sheetId: 's1', maxDay: 30 });
  assert.deepEqual(rows.map(r => `${r.row_key}|${r.col}|${r.mark}|${r.source}`).sort(), ['dept.r1|1|ok|session_close', 'group.r1|2|ok|ppe']);
  assert.equal(skipManual, 1);
  assert.ok(rows.every(r => r.mark === 'ok'));                       // ห้ามเติม × เด็ดขาด
  assert.equal(itemAutoCells(cfg, {}, {}, { sheetId: 's1' }).rows.length, 0);   // อ่านไม่ได้/ไม่มีหลักฐาน = ไม่เติม
  assert.equal(itemAutoCells({ ...cfg, marks: [{ key: 'done', glyph: '/' }] }, ev, {}, { sheetId: 's1' }).rows.length, 0);   // ไม่มีสัญลักษณ์ "ทำแล้ว" = ไม่เดา
  assert.deepEqual(GRID_ITEM_AUTO.map(a => a.key), ['session_close', 'four_m', 'pokayoke', 'ppe', 'qa_sheet', 'session_open', 'quality_problem', 'am']);
});
test('validateGrid — ตัวเติมรายหัวข้อที่ไม่รู้จัก = ผิด', () => {
  const bad = { ...DUTY, groups: [{ ...DUTY.groups[0], rows: [{ key: 'r1', text: 'x', auto: 'nope' }] }] };
  assert.ok(validateGrid(bad).some(e => /ตัวเติมอัตโนมัติไม่รู้จัก/.test(e)));
});
