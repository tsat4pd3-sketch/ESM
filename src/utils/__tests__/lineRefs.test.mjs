/* lineRefs — ด่านลบไลน์ต้องนับปลายทางครบ 2 ฐาน (20/12 · smf01) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { LINE_REF_TARGETS, summarizeLineRefs, countLineRefs, lineDeleteBlockText } from '../lineRefs.js';

/* client ปลอม: ตอบตาม map ของ `${table}.${col}=${val}` → { count } | { error } */
const fakeClient = (answers, log = []) => ({
  from: (table) => ({
    select: () => ({
      eq: (col, val) => { log.push(`${table}.${col}=${val}`); return Promise.resolve(answers[`${table}.${col}`] ?? { count: 0, error: null }); },
    }),
  }),
});

test('ทะเบียนปลายทางไม่ว่าง + ไม่มีแถวซ้ำ + ชนิดจับคู่ถูก', () => {
  for (const side of ['main', 'dr']) {
    const rows = LINE_REF_TARGETS[side];
    assert.ok(rows.length >= 10, `${side} น้อยผิดปกติ`);
    const keys = rows.map(([t, c]) => `${t}.${c}`);
    assert.equal(new Set(keys).size, keys.length, `${side} มีแถวซ้ำ`);
    for (const r of rows) assert.ok(['id', 'name'].includes(r[3]), `${r[0]} ชนิดจับคู่ผิด`);
  }
  // FK ที่ cascade/set null ต้องอยู่ในลิสต์ (ตัวที่ทำให้ข้อมูลหายเงียบ)
  const main = LINE_REF_TARGETS.main.map(([t, c]) => `${t}.${c}`);
  for (const k of ['shift_schedules.line_id', 'line_technicians.line_id', 'line_calendar.line_id', 'line_helpers.to_line_id', 'profiles.line_id', 'org_nodes.ref_line_id', 'employees.line_id'])
    assert.ok(main.includes(k), `ขาด ${k}`);
  // ตารางที่ handleDeleteLine ลบตามไลน์เองห้ามอยู่ในลิสต์ (ไม่งั้นลบอะไรไม่ได้เลย)
  for (const own of ['workstations', 'line_layouts', 'machine_points', 'machine_flow_links', 'wip_buffer_points'])
    assert.ok(!main.some(k => k.startsWith(`${own}.`)), `${own} เป็นของไลน์เอง ห้ามนับ`);
});

test('summarize: รวมตามป้าย · schema gap = 0 · error อื่น/ไม่มี count = partial', () => {
  const s = summarizeLineRefs([
    { label: 'ใบ 4M', res: { count: 2 } },
    { label: 'ใบ 4M', res: { count: 3 } },
    { label: 'กะผลิต', res: { count: 10 } },
    { label: 'X', res: { error: { code: '42P01' } } },
    { label: 'Y', res: { count: 0 } },
  ]);
  assert.equal(s.partial, false);
  assert.equal(s.total, 15);
  assert.deepEqual(s.rows, [{ label: 'กะผลิต', n: 10 }, { label: 'ใบ 4M', n: 5 }]);
  assert.equal(summarizeLineRefs([{ label: 'A', res: { error: { code: '42501' } } }]).partial, true);
  assert.equal(summarizeLineRefs([{ label: 'A', res: null }]).partial, true);
  assert.equal(summarizeLineRefs([{ label: 'A', res: { count: null } }]).partial, true);
});

test('countLineRefs: id ไปตาราง FK · ชื่อไปตาราง text · 2 ฐานแยก client', async () => {
  const logM = [], logD = [];
  const main = fakeClient({ 'shift_schedules.line_id': { count: 4 } }, logM);
  const dr = fakeClient({ 'production_sessions.line_name': { count: 7 } }, logD);
  const s = await countLineRefs({ main, dr }, { id: 58, name: 'Coating' });
  assert.equal(s.total, 11);
  assert.ok(logM.includes('shift_schedules.line_id=58'));
  assert.ok(logM.includes('four_m_logs.line_name=Coating'));
  assert.ok(logD.includes('production_sessions.line_name=Coating'));
  assert.ok(!logD.some(x => x.includes('=58')), 'ฝั่ง DR ต้องจับคู่ด้วยชื่อเท่านั้น');
});

test('countLineRefs: client พัง/ไม่มี/ไม่มี line = partial (fail-closed)', async () => {
  const boom = { from: () => ({ select: () => ({ eq: () => Promise.reject(new Error('net')) }) }) };
  assert.equal((await countLineRefs({ main: boom, dr: fakeClient({}) }, { id: 1, name: 'A' })).partial, true);
  assert.equal((await countLineRefs({ main: fakeClient({}), dr: null }, { id: 1, name: 'A' })).partial, true);
  assert.equal((await countLineRefs({ main: fakeClient({}), dr: fakeClient({}) }, { name: 'A' })).partial, true);
  const ok = await countLineRefs({ main: fakeClient({}), dr: fakeClient({}) }, { id: 1, name: 'A' });
  assert.equal(ok.partial, false); assert.equal(ok.total, 0);
});

test('ข้อความบล็อก: partial/มีอ้าง = บล็อก · ว่างจริง = null', () => {
  assert.equal(lineDeleteBlockText({ rows: [], total: 0, partial: false }, 'A'), null);
  assert.match(lineDeleteBlockText({ rows: [], total: 0, partial: true }, 'A'), /ไม่ครบ/);
  assert.match(lineDeleteBlockText(null, 'A'), /ไม่สำเร็จ/);
  const t = lineDeleteBlockText({ rows: [{ label: 'กะผลิต', n: 1200 }], total: 1200, partial: false }, 'A');
  assert.match(t, /ปลดระวาง/); assert.match(t, /1,200/);
});
