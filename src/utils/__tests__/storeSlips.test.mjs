/* 📋 ตาราง "ทุกใบ" / งานค้างวันนี้ / ย้ายของ (27/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { outSlips, inSlips, slipDone, inUnit, bySlipOrder, SLIP_KIND, SLIP_STEPS, unitOfMat } from '../storeSlips.js';
import { moveProblem, moveRows, movePlace } from '../storeMove.js';

const NOW = Date.parse('2026-12-27T10:00:00Z');
const ago = (m) => new Date(NOW - m * 60000).toISOString();

test('storeSlips: สโตร์ตามเลขพาร์ท · FG/ไม่มีเลข = ไม่มีสโตร์ (เห็นเฉพาะทุกสโตร์)', () => {
  assert.deepEqual(['50027079', '20066542', '30047784', '10101001', null].map(unitOfMat), ['raw', 'semi', 'pur', null, null]);
});

test('storeSlips: ใบเติมไลน์ — รอนานเตือนเฉพาะช่วงที่สโตร์ต้องทำ · ส่งแล้ว = จบฝั่งสโตร์ · ไม่รู้เวลาไม่เตือน', () => {
  const w = (id, status, at) => ({ id, status, mat_no: '20066542', request_qty: 5, line_name: 'A', requested_at: at });
  const s = outSlips({ wips: [w(1, 'pending', ago(40)), w(2, 'delivered', ago(400)), w(3, 'pending', null), w(4, 'cancelled', ago(9))] }, NOW);
  assert.deepEqual(s.map(x => [x.src.id, x.late, slipDone(x), x.min]), [[1, true, false, 40], [2, false, true, 400], [3, false, false, null]]);
  assert.deepEqual([...s].sort(bySlipOrder).map(x => x.src.id), [1, 2, 3]);
  assert.ok(inUnit(s[0], 'semi') && inUnit(s[0], '') && !inUnit(s[0], 'raw'));
});

test('storeSlips: ขารับ — ใบล็อตรอปล่อยไม่ใช่งานรับ · จัดซื้อยกเลิกไม่ขึ้น · งานชุบ = ยอดค้างที่ร้าน', () => {
  const s = inSlips({
    lots: [{ id: 1, status: 'waiting', child_mat_no: '20066542' }, { id: 2, status: 'producing', child_mat_no: '20066542', lot_qty: 9 }],
    buys: [{ mat_no: '30047784', status: 'pending', total_qty: 3 }, { mat_no: '30047784', status: 'cancelled' }, { mat_no: '30047784', status: 'received' }],
    plating: [{ id: 5, after_mat: '20066542', qty_sent: 10, qty_received: 4, qty_written_off: 1, vendor: 'ร้าน', sent_at: ago(5) }],
  }, NOW);
  assert.deepEqual(s.map(x => [x.kind, x.qty, slipDone(x), x.unit]), [['lot', 9, false, 'semi'], ['buy', 3, false, 'pur'], ['buy', undefined, true, 'pur'], ['plating_in', 5, false, 'edp']]);
  assert.equal(new Set(s.map(x => x.key)).size, s.length);
});

test('storeSlips: ทุกชนิดใบมีชื่อและขั้นตอน', () => {
  assert.deepEqual(Object.keys(SLIP_KIND).sort(), Object.keys(SLIP_STEPS).sort());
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
