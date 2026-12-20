/* jigRetire — เคยตรวจแล้ว = ปลดระวาง ห้ามลบ (20/12) · fail-closed เมื่อนับไม่ได้ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRetiredJig, jigDeleteDecision, countJigInspections, retireJig } from '../jigRetire.js';

function fakeClient(answers = {}, log = []) {
  return {
    from(table) {
      const q = { table, op: 'select', filters: [] };
      const self = {
        select() { return self; },
        update(v) { q.op = 'update'; q.values = v; return self; },
        eq(k, v) { q.filters.push(['eq', k, v]); return self; },
        is(k, v) { q.filters.push(['is', k, v]); return self; },
        in(k, v) { q.filters.push(['in', k, v]); return self; },
        then(res, rej) {
          log.push(q);
          const a = answers[`${q.op}:${table}`] ?? { data: [], error: null, count: 0 };
          return Promise.resolve(a).then(res, rej);
        },
      };
      return self;
    },
  };
}

test('isRetiredJig: ว่าง/ไม่มีคอลัมน์ = ใช้งานอยู่', () => {
  assert.equal(isRetiredJig({}), false);
  assert.equal(isRetiredJig({ retired_at: null }), false);
  assert.equal(isRetiredJig({ retired_at: '2026-12-20T00:00:00Z' }), true);
  assert.equal(isRetiredJig(null), false);
});

test('jigDeleteDecision: มีประวัติ = retire · 0 = delete · นับไม่ได้ = unknown', () => {
  assert.equal(jigDeleteDecision({ count: 5, error: null }), 'retire');
  assert.equal(jigDeleteDecision({ count: 0, error: null }), 'delete');
  assert.equal(jigDeleteDecision({ count: null, error: null }), 'unknown');
  assert.equal(jigDeleteDecision({ count: 0, error: { message: 'x' } }), 'unknown');
  assert.equal(jigDeleteDecision(null), 'unknown');
});

test('countJigInspections: ไม่มี id / คิวรีโยน = นับไม่ได้', async () => {
  assert.equal((await countJigInspections(fakeClient(), null)).count, null);
  const boom = { from() { throw new Error('net'); } };
  assert.equal(jigDeleteDecision(await countJigInspections(boom, 'j1')), 'unknown');
  const ok = await countJigInspections(fakeClient({ 'select:inspections': { count: 3, error: null } }), 'j1');
  assert.equal(ok.count, 3);
});

test('retireJig: ตั้ง retired_at ก่อน · 0 แถว = ไม่ไปปิดแผน · สำเร็จ = ปิดแผน PM + AM', async () => {
  const log0 = [];
  const fail = await retireJig(fakeClient({ 'update:jigs': { data: [], error: null } }, log0), { id: 'j1' });
  assert.equal(fail.ok, false);
  assert.equal(log0.length, 1, 'ปลดไม่สำเร็จ ต้องไม่แตะตารางอื่น');

  const log = [];
  const ok = await retireJig(fakeClient({
    'update:jigs': { data: [{ id: 'j1' }], error: null },
    'select:checklists': { data: [{ id: 'c1' }, { id: 'c2' }], error: null },
    'update:pm_plans': { data: [{ id: 'p1' }], error: null },
    'update:pm_daily_line_targets': { data: [{ id: 't1' }, { id: 't2' }], error: null },
  }, log), { id: 'j1' }, new Date('2026-12-20T09:00:00Z'));
  assert.equal(ok.ok, true);
  assert.equal(ok.plans, 1);
  assert.equal(ok.targets, 2);
  assert.deepEqual(ok.warnings, []);
  assert.equal(log[0].table, 'jigs');
  assert.equal(log[0].values.retired_at, '2026-12-20T09:00:00.000Z');
  assert.ok(!log.some(q => q.op === 'delete'));

  const warn = await retireJig(fakeClient({
    'update:jigs': { data: [{ id: 'j1' }], error: null },
    'select:checklists': { data: null, error: { message: 'down' } },
  }), { id: 'j1' });
  assert.equal(warn.ok, true);
  assert.equal(warn.warnings.length, 1);
});
