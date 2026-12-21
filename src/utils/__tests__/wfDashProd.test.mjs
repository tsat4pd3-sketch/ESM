/* 🏭 wfDashProd — การ์ด OEE รายไลน์ · Downtime พาเรโต (07/12) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oeeByLine, dtPareto, inCardLines, fmtMin } from '../wfDashProd.js';
import { axisOee } from '../obeyaKpi.js';
import { newCard, cardError, isProdCard, needsProd, needsDowntime } from '../wfDash.js';

const S = (o) => ({ id: o.id, line_name: 'L1', shift_min: 480, oee: 60, oee_a: 80, oee_p: 85, oee_q: 90, actual_qty: 100, qty_ng: 0, ...o });

test('newCard การ์ดผลิต: ไม่ผูกใบงาน · ขอบเขตไลน์ว่าง = ทุกไลน์ · cardError ไม่ฟ้องเรื่องใบงาน', () => {
  const c = newCard('oee_line', { def: 'x' });
  assert.equal(c.def, ''); assert.deepEqual(c.lines, []); assert.ok(isProdCard(c));
  assert.equal(cardError(c, []), null);
  assert.equal(newCard('dt_pareto').dtCat, 'all');
  assert.ok(needsProd([c])); assert.ok(!needsDowntime([c])); assert.ok(needsDowntime([newCard('dt_pareto')]));
  assert.ok(inCardLines({ lines: [] }, 'X')); assert.ok(!inCardLines({ lines: ['A'] }, 'X'));
});

test('oeeByLine: ใช้ axisOee ของกลางทั้งรายไลน์และรวม · กะยังไม่ปิดนับแยก · ไม่มีกะปิด = total null', () => {
  const ss = [S({ id: 1 }), S({ id: 2, oee: 40, shift_min: 240 }), S({ id: 3, line_name: 'L2', oee: 70 }), S({ id: 4, oee: null })];
  const r = oeeByLine(ss, {}, []);
  assert.deepEqual(r.rows.map(x => x.line), ['L1', 'L2']);
  assert.equal(r.rows[0].value, axisOee({ sessions: ss.slice(0, 2) }).value);
  assert.equal(r.rows[0].shifts, 2);
  assert.equal(r.total.value, axisOee({ sessions: ss.slice(0, 3) }).value);
  assert.equal(r.notClosed, 1);
  const only = oeeByLine(ss, { lines: ['L2'] }, []);
  assert.deepEqual(only.rows.map(x => x.line), ['L2']); assert.equal(only.notClosed, 0);
  const none = oeeByLine([S({ id: 9, oee: null })], {}, []);
  assert.equal(none.total, null); assert.equal(none.rows.length, 0); assert.equal(none.notClosed, 1);
});

test('dtPareto: นาทีเต็ม (ไม่หักพัก) · หมวดตรึงชนะทะเบียน · หมวดไม่ทราบนับแยก · ใบเปิดนับถึง now', () => {
  const line = new Map([['s1', 'L1'], ['s2', 'L2']]);
  const T = (o) => ({ session_id: 's1', duration_min: 30, ended_at: '2026-12-01T05:00:00Z', machine_no: 'M1', description: '', dr_downtime_types: { name_th: 'เปลี่ยนแม่พิมพ์', category: 'planned' }, ...o });
  const rows = [
    T({ id: 1 }),
    T({ id: 2, duration_min: 50, dr_downtime_types: { name_th: 'เครื่องเสีย', category: 'unplanned' } }),
    T({ id: 3, duration_min: 20, dt_category: 'unplanned', dr_downtime_types: { name_th: 'เครื่องเสีย', category: 'planned' } }),   // ตรึงไว้ = นอกแผน
    T({ id: 4, duration_min: 10, dr_downtime_types: { name_th: 'ไม่รู้หมวด', category: null } }),
    T({ id: 5, session_id: 's2', duration_min: 99 }),
    T({ id: 6, duration_min: null, ended_at: null, started_at: '2026-12-01T04:00:00Z', dr_downtime_types: { name_th: 'เครื่องเสีย', category: 'unplanned' } }),
  ];
  const now = Date.parse('2026-12-01T04:15:00Z');
  const all = dtPareto(rows, line, { lines: ['L1'], dtCat: 'all' }, now);
  assert.equal(all.count, 5); assert.equal(all.open, 1); assert.equal(all.unknownCat, 0);
  assert.equal(all.items[0].name, 'เครื่องเสีย'); assert.equal(all.items[0].min, 85);   // 50+20+15
  assert.equal(all.totalMin, 30 + 50 + 20 + 10 + 15);
  const un = dtPareto(rows, line, { lines: ['L1'], dtCat: 'unplanned' }, now);
  assert.deepEqual(un.items.map(x => [x.name, x.min]), [['เครื่องเสีย', 85]]);
  assert.equal(un.unknownCat, 1);
  const pl = dtPareto(rows, line, { lines: ['L1'], dtCat: 'planned' }, now);
  assert.deepEqual(pl.items.map(x => [x.name, x.min]), [['เปลี่ยนแม่พิมพ์', 30]]);
  assert.equal(dtPareto([], line, {}, now).items.length, 0);
  assert.equal(fmtMin(45), '45 น.'); assert.equal(fmtMin(90), '1 ชม. 30 น.'); assert.equal(fmtMin(1800), '30 ชม.'); assert.equal(fmtMin(null), '—');
});
