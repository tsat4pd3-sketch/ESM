/* 📊 wfDash — สูตรการ์ด dashboard ใบงาน (ชิ้น ③ · 2026-12-04) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DASH_CARDS, newCard, cardError, defKeysNeeded, needsData, needsTasks, rowsForCard,
  statusCounts, openByStep, openByPerson, oldestOpen, leadTime, fmtHours, trendBuckets, byField, fieldValues, pickDash,
} from '../wfDash.js';

/* เวลาไทย 2026-12-01 10:00 = 03:00Z */
const R = (o) => ({ id: o.id, def_id: 'd1', status: 'in_progress', current_step: 0, created_at: '2026-12-01T03:00:00Z', updated_at: '2026-12-01T03:00:00Z', closed_at: null, data: {}, ...o });
const RANGE = { from: '2026-12-01', to: '2026-12-07' };

test('คลังการ์ด: ชนิดไม่ซ้ำ · newCard ตั้งความกว้างตั้งต้น · ชนิดไม่รู้จัก = null', () => {
  assert.equal(new Set(DASH_CARDS.map(c => c.type)).size, DASH_CARDS.length);
  const c = newCard('trend');
  assert.equal(c.type, 'trend'); assert.equal(c.w, 2); assert.equal(c.def, ''); assert.ok(c.id);
  assert.notEqual(newCard('trend').id, c.id);
  assert.equal(newCard('nope'), null);
  assert.equal(newCard('status_count', { field: 'x' }).field, '');   // การ์ดที่ไม่ใช้ช่อง ไม่เก็บช่อง
});

test('cardError: ใบงานหาย / by_field ต้องเลือกใบ+ช่องที่ยังมีอยู่', () => {
  const defs = [{ key: 'a' }];
  const ver = { form_schema: { fields: [{ key: 'typ', type: 'select', options: ['x'] }, { key: 'n', type: 'number' }] } };
  const vo = (k) => (k === 'a' ? ver : null);
  assert.equal(cardError({ type: 'trend', def: '' }, defs, vo), null);
  assert.match(cardError({ type: 'trend', def: 'zz' }, defs, vo), /ไม่พบใบงาน/);
  assert.match(cardError({ type: 'by_field', def: '' }, defs, vo), /เลือกใบงาน/);
  assert.match(cardError({ type: 'by_field', def: 'a', field: '' }, defs, vo), /ยังไม่ได้เลือกช่อง/);
  assert.match(cardError({ type: 'by_field', def: 'a', field: 'n' }, defs, vo), /ไม่มีในฟอร์ม/);   // ช่องตัวเลขใช้ไม่ได้
  assert.equal(cardError({ type: 'by_field', def: 'a', field: 'typ' }, defs, vo), null);
  assert.match(cardError({ type: 'xx' }, defs, vo), /ไม่รู้จัก/);
});

test('defKeysNeeded / needsData / needsTasks — จำกัดคิวรีให้แคบที่สุด', () => {
  assert.deepEqual(defKeysNeeded([]), []);   // 07/12 ไม่มีการ์ดใบงาน = ไม่โหลดใบ
  assert.deepEqual(defKeysNeeded([{ type: 'oee_line', def: '' }]), []);   // การ์ดผลิตไม่ลากใบทุกใบมา
  assert.equal(defKeysNeeded([{ type: 'oee_line', def: '' }, { type: 'trend', def: '' }]), null);
  assert.equal(defKeysNeeded([{ def: 'a' }, { def: '' }]), null);
  assert.deepEqual(defKeysNeeded([{ def: 'a' }, { def: 'b' }, { def: 'a' }]), ['a', 'b']);
  assert.equal(needsData([{ type: 'trend' }]), false);
  assert.equal(needsData([{ type: 'by_field' }]), true);
  assert.equal(needsTasks([{ type: 'open_by_person' }]), true);
});

test('rowsForCard: ใบงานที่เลือกหา id ไม่เจอ = ว่าง (ห้ามถอยไปนับทุกใบ)', () => {
  const rows = [R({ id: 1 }), R({ id: 2, def_id: 'd2' })];
  assert.equal(rowsForCard({ def: '' }, rows).length, 2);
  assert.equal(rowsForCard({ def: 'k' }, rows, () => 'd2').length, 1);
  assert.equal(rowsForCard({ def: 'k' }, rows, () => null).length, 0);
});

test('statusCounts: นับเฉพาะใบที่เปิดในช่วง (วันไทย) · เรียงตาม WF_STATUS', () => {
  const rows = [
    R({ id: 1, status: 'approved' }), R({ id: 2 }), R({ id: 3 }),
    R({ id: 4, created_at: '2026-11-30T17:30:00Z' }),   // = 01/12 00:30 ไทย → อยู่ในช่วง
    R({ id: 5, created_at: '2026-11-30T16:30:00Z' }),   // = 30/11 23:30 ไทย → นอกช่วง
  ];
  const s = statusCounts(rows, RANGE);
  assert.equal(s.total, 4);
  assert.deepEqual(s.items, [{ status: 'in_progress', n: 3 }, { status: 'approved', n: 1 }]);
});

test('openByStep: เฉพาะใบค้าง · returned แยกเป็น "ส่งกลับ" · ไม่มีชื่อขั้น = "ขั้นที่ n"', () => {
  const rows = [R({ id: 1, current_step: 0 }), R({ id: 2, current_step: 1 }), R({ id: 3, current_step: 1 }),
    R({ id: 4, status: 'returned' }), R({ id: 5, status: 'approved' })];
  const s = openByStep(rows, (r) => (r.current_step === 1 ? 'QA' : null));
  assert.equal(s.total, 4);
  assert.deepEqual(s.items.map(x => [x.label, x.n]), [['QA', 2], ['ขั้นที่ 1', 1], ['ส่งกลับให้ผู้เปิดใบแก้', 1]]);
  const w = openByStep(rows, () => 'SV', { withDef: true, defName: () => '4M' });
  assert.equal(w.items[0].label, '4M · SV');
});

test('openByPerson: นับงานเปิดของใบที่ค้าง · 1 ใบรอหลายคน = forms นับใบไม่ซ้ำ', () => {
  const tasks = [
    { instance_id: 1, assignee_id: 'u1', status: 'open' }, { instance_id: 1, assignee_id: 'u2', status: 'open' },
    { instance_id: 2, assignee_id: 'u1', status: 'open' }, { instance_id: 2, assignee_id: 'u3', status: 'done' },
    { instance_id: 9, assignee_id: 'u1', status: 'open' },   // ใบที่ไม่อยู่ในชุดค้าง (มองไม่เห็น/ปิดแล้ว)
  ];
  const s = openByPerson(tasks, new Set([1, 2]), (id) => ({ u1: 'สมชาย', u2: 'สมหญิง' }[id]));
  assert.equal(s.forms, 2);
  assert.deepEqual(s.items.map(x => [x.label, x.n]), [['สมชาย', 2], ['สมหญิง', 1]]);
  assert.equal(openByPerson(tasks, new Set([1]), () => null).items[0].label, 'ไม่ทราบชื่อ');
});

test('oldestOpen: นับวันจาก updated_at (ขยับขั้นล่าสุด) · now ตรึงจากภายนอก', () => {
  const now = Date.parse('2026-12-11T03:00:00Z');
  const rows = [R({ id: 1, updated_at: '2026-12-01T03:00:00Z' }), R({ id: 2, updated_at: '2026-12-09T03:00:00Z' }),
    R({ id: 3, status: 'approved', updated_at: '2026-11-01T03:00:00Z' }), R({ id: 4, status: 'returned', updated_at: '2026-12-05T03:00:00Z' })];
  const s = oldestOpen(rows, now, 2);
  assert.equal(s.total, 3);
  assert.deepEqual(s.items.map(x => [x.row.id, Math.round(x.days)]), [[1, 10], [4, 6]]);
});

test('leadTime: เฉพาะใบอนุมัติครบที่ปิดในช่วง · ไม่มี = null (ห้าม 0) · มัธยฐานคู่/คี่', () => {
  assert.equal(leadTime([R({ id: 1 })], RANGE), null);
  const rows = [
    R({ id: 1, status: 'approved', closed_at: '2026-12-01T05:00:00Z' }),   // 2 ชม.
    R({ id: 2, status: 'approved', closed_at: '2026-12-01T07:00:00Z' }),   // 4 ชม.
    R({ id: 3, status: 'approved', closed_at: '2026-12-02T03:00:00Z' }),   // 24 ชม.
    R({ id: 4, status: 'approved', closed_at: '2026-12-20T03:00:00Z' }),   // ปิดนอกช่วง
    R({ id: 5, status: 'rejected', closed_at: '2026-12-01T04:00:00Z' }),
  ];
  const l = leadTime(rows, RANGE);
  assert.equal(l.n, 3); assert.equal(l.median, 4); assert.equal(l.avg, 10); assert.equal(l.max, 24);
  assert.equal(leadTime(rows.slice(0, 2), RANGE).median, 3);
  assert.equal(fmtHours(null), '—'); assert.equal(fmtHours(0.5), '30 นาที'); assert.equal(fmtHours(4), '4.0 ชม.'); assert.equal(fmtHours(72), '3.0 วัน');
});

test('trendBuckets: แกนเต็มรวมแท่งว่าง · รายชั่วโมง = null', () => {
  const rows = [R({ id: 1 }), R({ id: 2 }), R({ id: 3, created_at: '2026-12-03T03:00:00Z' })];
  const t = trendBuckets(rows, { ...RANGE, scale: 'day' });
  assert.equal(t.length, 7);
  assert.deepEqual(t.slice(0, 3).map(x => x.n), [2, 0, 1]);
  assert.equal(trendBuckets(rows, { ...RANGE, scale: 'hour' }), null);
  const w = trendBuckets(rows, { ...RANGE, scale: 'week' });
  assert.equal(w.reduce((s, x) => s + x.n, 0), 3);
});

test('byField: เรียงตามแบบฟอร์ม · ไม่กรอกนับแยก · ค่าที่ไม่อยู่ในตัวเลือกแล้วติดป้าย stale', () => {
  const f = { key: 'typ', type: 'select', options: ['ซ่อม', 'เปลี่ยนใหม่', ''] };
  assert.deepEqual(fieldValues(f).map(x => x.value), ['ซ่อม', 'เปลี่ยนใหม่']);
  const rows = [R({ id: 1, data: { typ: 'ซ่อม' } }), R({ id: 2, data: { typ: ' ซ่อม ' } }), R({ id: 3, data: {} }),
    R({ id: 4, data: { typ: 'เก่า' } }), R({ id: 5, data: { typ: 'ซ่อม' }, created_at: '2026-12-20T03:00:00Z' })];
  const b = byField(rows, f, RANGE);
  assert.equal(b.total, 4); assert.equal(b.blank, 1);
  assert.deepEqual(b.items, [{ label: 'ซ่อม', n: 2 }, { label: 'เปลี่ยนใหม่', n: 0 }, { label: 'เก่า', n: 1, stale: true }]);
  assert.equal(byField(rows, null, RANGE), null);
  const yn = byField([R({ id: 1, data: { ok: 'yes' } })], { key: 'ok', type: 'yesno' }, RANGE);
  assert.deepEqual(yn.items.map(x => [x.label, x.n]), [['ใช่', 1], ['ไม่ใช่', 0]]);
});

test('pickDash: ไม่มี ?dash = หน้ารายการ (null) · แท็บเซนเซอร์เปิดอันแรก · ?dash ไม่พบ = null', () => {
  const rows = [{ id: 'a' }, { id: 'b' }];
  assert.equal(pickDash(rows, ''), null);
  assert.equal(pickDash(rows, '', { autoFirst: true }).id, 'a');
  assert.equal(pickDash(rows, 'b').id, 'b');
  assert.equal(pickDash(rows, 'x', { autoFirst: true }), null);
  assert.equal(pickDash([], '', { autoFirst: true }), null);
});
