import test from 'node:test';
import assert from 'node:assert/strict';
import { repairUnits, summarizeMo } from '../moOverview.js';

const NOW = Date.parse('2026-12-30T05:00:00Z');
const ago = (d) => new Date(NOW - d * 864e5 - 36e5).toISOString();
const CODE = { maintenance: 'MTN', jig_maintenance: 'JIG', die_maintenance: 'DIE', production: 'PRO' };
const opt = {
  depts: ['production', 'maintenance', 'die_maintenance', 'jig_maintenance'], isLineTeam: k => k === 'production',
  codeOf: k => CODE[k], nameOf: k => `ทีม ${k}`, teamOf: o => o.mtn_dept, secOf: o => o.dept_section || '',
};
const mo = (id, mtn_dept, dept_section, days, over = {}) => ({ id, mtn_dept, dept_section, status: 'pending', current_step: 2, report_at: ago(days), ...over });
const OPEN = [mo(1, 'jig_maintenance', 'PD1', 2), mo(2, 'jig_maintenance', 'PD3', 40), mo(3, 'production', 'PD3', 10), mo(4, 'production', '', 1), mo(5, 'ทีมเก่า', 'PD2', 3)];
const run = (p = {}) => summarizeMo({ units: repairUnits(OPEN, opt), open: OPEN, reported: [], closed: [], teamOf: opt.teamOf, secOf: opt.secOf, now: NOW, ...p });

test('หน่วยเรียง JIG · DIE · MTN · PD3 · PD4 และฝ่ายผลิตอื่นขึ้นเมื่อมีใบ', () => {
  assert.deepEqual(repairUnits([], opt).map(u => u.label), ['JIG', 'DIE', 'MTN', 'PD3', 'PD4']);
  assert.deepEqual(repairUnits([mo(1, 'production', 'PD1', 1), mo(2, 'production', '', 1)], opt).map(u => u.label), ['JIG', 'DIE', 'MTN', 'PD1', 'PD3', 'PD4', 'PRO']);
  assert.ok(repairUnits([], { ...opt, keep: 'production|PD2' }).some(u => u.sec === 'PD2'), 'ฝ่ายที่เลือกอยู่ต้องไม่หายจากปุ่ม');
});

test('ใบทุกใบลงแถวเดียว ยอดรวม = ผลบวกของทุกแถว รวมใบที่ไม่รู้หน่วย', () => {
  const { rows, total } = run();
  assert.equal(total.open, OPEN.length);
  assert.equal(rows.reduce((a, r) => a + r.open, 0), total.open);
  assert.equal(rows.find(r => r.value === '').open, 1);
  assert.equal(rows.find(r => r.label === 'PRO').open, 1);
  for (const r of [...rows, total]) {
    assert.equal(Object.values(r.steps).reduce((a, n) => a + n, 0) + r.noStep, r.open);
    assert.equal(r.fresh + r.mid + r.bad + r.noDays, r.open);
  }
});

test('อายุงาน: ไม่เกิน 7 / 8–29 / 30 วันขึ้นไป และเก่าสุด', () => {
  const { rows, total } = run();
  const jig = rows.find(r => r.label === 'JIG');
  assert.deepEqual([jig.fresh, jig.mid, jig.bad, jig.oldest], [1, 0, 1, 40]);
  assert.deepEqual([total.fresh, total.mid, total.bad], [3, 1, 1]);
  assert.equal(rows.find(r => r.label === 'DIE').oldest, null, 'ไม่มีใบค้าง = ไม่รู้เก่าสุด ไม่ใช่ 0');
});

test('แจ้งในช่วงไม่นับใบปฏิเสธ/ยกเลิก · ปิดโหลดไม่ได้ = null ห้ามเป็น 0', () => {
  const r = run({ reported: [mo(9, 'maintenance', 'PD3', 1), mo(10, 'maintenance', 'PD3', 1, { status: 'cancelled' })], closed: null });
  assert.equal(r.total.reported, 1);
  assert.equal(r.total.closed, null);
  assert.ok(r.rows.every(x => x.closed === null));
  assert.equal(run({ closed: [mo(9, 'production', 'PD4', 1, { status: 'closed' })] }).rows.find(x => x.label === 'PD4').closed, 1);
});
