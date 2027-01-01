/* 📋 ตาราง "ทุกใบ" / งานค้างวันนี้ / ย้ายของ (27/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roundRows, outSlips, inSlips, slipOpen, slipBad, stepAt, stepSkip, STEP_COLS, LONG_WAIT_MIN, inUnit, bySlipOrder, SLIP_KIND, SLIP_STEPS, unitOfMat } from '../storeSlips.js';
import { moveProblem, moveRows, movePlace } from '../storeMove.js';

const NOW = Date.parse('2026-12-27T10:00:00Z');
const ago = (m) => new Date(NOW - m * 60000).toISOString();

test('storeSlips: สโตร์ตามเลขพาร์ท · FG/ไม่มีเลข = ไม่มีสโตร์ (เห็นเฉพาะทุกสโตร์)', () => {
  assert.deepEqual(['50027079', '20066542', '30047784', '10101001', null].map(unitOfMat), ['raw', 'semi', 'pur', null, null]);
});

test('storeSlips: ใบเติมไลน์ — รอนานเตือนเฉพาะช่วงที่สโตร์ต้องทำ · ส่งแล้วรอไลน์รับ = ยังค้าง แต่ไม่นับว่าสโตร์ช้า · ไม่รู้เวลาไม่เตือน', () => {
  const w = (id, status, at) => ({ id, status, mat_no: '20066542', request_qty: 5, line_name: 'A', requested_at: at });
  const s = outSlips({ wips: [w(1, 'pending', ago(40)), w(2, 'delivered', ago(400)), w(3, 'pending', null), w(4, 'cancelled', ago(9))] }, NOW);
  assert.deepEqual(s.map(x => [x.src.id, x.late, stepAt(x), slipOpen(x), x.min]), [[1, true, 0, true, 40], [2, false, 2, true, 400], [3, false, 0, true, null]]);
  assert.deepEqual([...s].sort(bySlipOrder).map(x => x.src.id), [1, 2, 3]);
  assert.ok(inUnit(s[0], 'semi') && inUnit(s[0], '') && !inUnit(s[0], 'raw'));
});

test('storeSlips: ขารับ — ใบล็อตรอปล่อยไม่ใช่งานรับ · จัดซื้อยกเลิกไม่ขึ้น · งานชุบ = ยอดค้างที่ร้าน', () => {
  const s = inSlips({
    lots: [{ id: 1, status: 'waiting', child_mat_no: '20066542' }, { id: 2, status: 'producing', child_mat_no: '20066542', lot_qty: 9 }],
    buys: [{ mat_no: '30047784', status: 'pending', total_qty: 3 }, { mat_no: '30047784', status: 'cancelled' }, { mat_no: '30047784', status: 'received' }],
    plating: [{ id: 5, after_mat: '20066542', qty_sent: 10, qty_received: 4, qty_written_off: 1, vendor: 'ร้าน', sent_at: ago(5) }],
  }, NOW);
  assert.deepEqual(s.map(x => [x.kind, x.qty, stepAt(x), x.unit]), [['lot', 9, 1, 'semi'], ['buy', 3, 0, 'pur'], ['buy', undefined, 3, 'pur'], ['plating_in', 5, 1, 'edp']]);
  assert.equal(new Set(s.map(x => x.key)).size, s.length);
});

test('storeSlips: ทุกชนิดใบมีชื่อและขั้นตอน', () => {
  assert.deepEqual(Object.keys(SLIP_KIND).sort(), Object.keys(SLIP_STEPS).sort());
});

test('ตาราง Step: ใบทุกชนิดทุกขั้นมีคอลัมน์ · ขั้นไม่ถอยหลัง · จบครบขั้น = ออกจากตาราง', () => {
  assert.deepEqual([STEP_COLS.in.length, STEP_COLS.out.length], [3, 3]);
  for (const [kind, steps] of Object.entries(SLIP_STEPS)) {
    const at = [...steps, null].map((_, step) => stepAt({ kind, step }));
    assert.ok(at.every((v, i) => v >= 0 && v <= 3 && (!i || v >= at[i - 1])), `${kind} ${at}`);
    assert.equal(at.at(-1), 3, `${kind} จบแล้วยังค้างในตาราง`);
    assert.ok(stepSkip({ kind }).every(i => i < at[0]), `${kind} ข้ามขั้นที่ใบนี้เดินจริง`);
  }
  assert.deepEqual([{ late: true, min: null }, { late: false, min: null }, { late: false, min: LONG_WAIT_MIN }, { late: false, min: LONG_WAIT_MIN - 1 }].map(slipBad), [true, false, true, false]);
});

test('ย้ายของ: ยอดรวมทั้งระบบไม่เปลี่ยน · โน้ตอ่านกลับได้ · กันข้อมูลไม่ครบ', () => {
  const ok = { mat: '50027079', from: 'STORE', to: 'LINE A', qty: '12.5' };
  assert.equal(moveProblem(ok), '');
  for (const bad of [{ mat: '' }, { from: '' }, { to: '' }, { to: 'STORE' }, { qty: 0 }, { qty: -1 }, { qty: 'x' }]) assert.ok(moveProblem({ ...ok, ...bad }), JSON.stringify(bad));
  const rows = moveRows({ ...ok, note: ' ของเสีย ', workDate: '2026-12-27', by: 'ก' });
  assert.deepEqual(rows.map(r => [r.line_name, r.qty, r.type, r.status]), [['STORE', -12.5, 'issue', 'approved'], ['LINE A', 12.5, 'issue', 'approved']]);
  assert.deepEqual(movePlace(rows[0].note), { from: 'STORE', to: 'LINE A', note: 'ของเสีย' });
  assert.equal(movePlace('จ่ายปกติ'), null);
});

test('storeSlips: รอบส่งค้าง = แดง + อยู่ใน SEMI เหมือนตู้เดิม · ใบเติมไลน์ FG ก็ยังเห็นใน SEMI', () => {
  const r = (n, delivery_time) => ({ id: n, line_name: 'A', shift: 'day', round_no: n, cutoff_time: '08:30', delivery_time });
  /* 27/12 12:00 น. เครื่องตั้งโซนไหนก็ได้ — เทียบวันงานที่จบไปแล้ว (= ค้างส่งแน่นอน) */
  const rows = roundRows([r(1, '09:00'), r(2, '10:00')], [{ line_name: 'A', shift: 'day', round_no: 2 }], '2026-12-20', NOW);
  assert.deepEqual(rows.map(x => [x.sent, x.late, x.status, x.tone]), [[false, true, 'ค้างส่ง', 'red'], [true, false, 'ส่งแล้ว · รอรับ', 'green']]);
  const s = outSlips({ rounds: rows, wips: [{ id: 9, status: 'pending', mat_no: '10101001', requested_at: ago(1) }] }, NOW);
  assert.ok(s.every(x => inUnit(x, 'semi')));
  assert.ok(s.find(x => x.kind === 'round' && x.src.round_no === 1).late);
});

test('🔔 การแจ้งเตือนของ Store ห้ามหาย (27/12 user): เสียงไลน์เรียก · แถบรอบค้างส่ง · ใบเรียกเข้าแบบสด', () => {
  const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  const page = src('pages/LineStock.jsx'), hk = src('pages/HeijunkaKanban.jsx'), un = src('pages/heijunkaKanban/UnifiedStoreBoard.jsx'), today = src('components/StoreTodayBoard.jsx');
  assert.match(page, /const siren = <StoreCallSiren variant="inline" here/);
  for (const re of [/<StoreTodayBoard unit=\{un\} banner=\{siren\}/, /<StoreMonitor mat=[^>]* banner=\{siren\}/, /sub === 'time' && siren/, /<LineIssueGapQueue embedded banner=\{siren\}/]) assert.match(page, re, 'หน้า Store ไม่มีเสียงไลน์เรียก');
  for (const f of ['components/StoreTodayBoard.jsx', 'pages/StoreMonitor.jsx']) assert.match(src(f), /(<\/FilterBar>|<FilterBar noClear \/>)\n\s*\{banner\}/, `${f} รับแถบเสียงมาแต่ไม่วาด`);
  assert.match(page, /tabs=\{topTabs\}/); assert.match(page, /t\.key === 'check' && gapBadge/, 'เลขเตือน ใช้แล้วยังไม่ลงจ่าย หายจากแท็บ');
  assert.match(hk, /!isOps && <StoreCallSiren variant="inline" here/, 'บอร์ดคัมบัง (/heijunka + ในหน้า Store) ไม่มีเสียง');
  assert.equal((hk.match(/<StoreCallSiren/g) || []).length, 1, 'แถบไลน์เรียกของต้องมีตัวเดียว ไม่ลอยทับแท็บ/ตัวกรอง (01/01)');
  assert.match(un, /!ownBar && <StoreCallSiren variant="inline"/);
  assert.match(un, /!ownBar && kpiSlot/, 'แถบตัดยอด/รอบค้างส่งหายจากจอจ่ายออก');
  assert.match(today, /mainTables: \['wip_replenish_requests'\]/, 'ใบที่ไลน์เรียกต้องขึ้นสด');
});

test('↩️ ถอยใบผลิต = ฐานคืนยอดสต็อกเอง และไม่เปิดให้หน้าจอลบสมุดสต็อก (01/01)', () => {
  const sql = readFileSync(new URL('../../../supabase/migrations/20270101_reopen_order_undo_stock_dr.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  assert.match(sql, /t\.ref_order_id = new\.id and t\.created_by = 'auto'/, 'ถอนได้เฉพาะแถวอัตโนมัติของใบนั้น');
  assert.match(sql, /insert into public\.prod_order_stock_undo/, 'แถวที่ถอนต้องเก็บไว้ตรวจย้อนหลัง');
  assert.doesNotMatch(sql, /create policy/i, 'ห้ามเปิด DELETE policy ให้ anon');
});
