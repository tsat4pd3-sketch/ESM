/* 🏭 Smart Factory Layout — กฎล้วน (05/12) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { actionSummary, checkAction, isOverdue, kpiJudge, latestKpi, monthKey, pctFromClick, pinState } from '../sites.js';

const today = '2026-12-05';

test('isOverdue: เฉพาะงานที่ยังไม่ปิด + มีวันกำหนด + เลยวันนี้', () => {
  assert.equal(isOverdue({ status: 'Open', due_date: '2026-12-04' }, today), true);
  assert.equal(isOverdue({ status: 'Doing', due_date: '2026-12-05' }, today), false);
  assert.equal(isOverdue({ status: 'Done', due_date: '2026-11-01' }, today), false);
  assert.equal(isOverdue({ status: 'Open', due_date: null }, today), false);
});

test('actionSummary: นับตามสถานะ · % เสร็จไม่นับยกเลิก · ไม่มีงาน = null (ไม่ใช่ 0%)', () => {
  const s = actionSummary([
    { status: 'Open', due_date: '2026-12-01' }, { status: 'Doing' }, { status: 'Done', done_on: '2026-12-01' }, { status: 'Cancel' },
  ], today);
  assert.deepEqual(s, { total: 4, open: 1, doing: 1, done: 1, cancel: 1, overdue: 1, pct: 33 });
  assert.equal(actionSummary([], today).pct, null);
  assert.equal(actionSummary([{ status: 'Cancel' }], today).pct, null);
});

test('kpiJudge: ทิศทางมาก/น้อยดี · ไม่มีเป้า/ค่า = none', () => {
  assert.equal(kpiJudge(86, 85, 'up'), 'good');
  assert.equal(kpiJudge(80, 85, 'up'), 'bad');
  assert.equal(kpiJudge(120, 150, 'down'), 'good');
  assert.equal(kpiJudge(200, 150, 'down'), 'bad');
  assert.equal(kpiJudge(80, null), 'none');
  assert.equal(kpiJudge(null, 85), 'none');
});

test('latestKpi: เดือนล่าสุดที่มีค่า', () => {
  assert.equal(latestKpi([{ month: '2026-10-01', value: 1 }, { month: '2026-11-01', value: 2 }]).value, 2);
  assert.equal(latestKpi([]), null);
});

test('pinState: Hold > KPI ไม่ถึง > Action เกินกำหนด > สีสถานะ · มีเหตุผลเสมอเมื่อผิดปกติ', () => {
  const site = { project_code: 'oee', status: 'Running', kpi_target: 85, kpi_better: 'up' };
  assert.deepEqual(pinState({ ...site, status: 'Hold' }, { overdue: 2 }, { value: 50 }), { tone: 'red', reason: 'หยุดชั่วคราว' });
  assert.equal(pinState(site, { overdue: 2 }, { value: 50 }).reason, 'KPI ไม่ถึงเป้า');
  assert.equal(pinState(site, { overdue: 2 }, { value: 90 }).tone, 'amber');
  assert.deepEqual(pinState(site, { overdue: 0 }, null), { tone: 'green', reason: '' });
  assert.equal(pinState({ ...site, status: 'Plan' }, null, null).tone, 'blue');
});

test('pctFromClick: % ของกรอบ · หนีบ 0–100 · กรอบ 0 = null', () => {
  assert.deepEqual(pctFromClick(150, 75, { left: 100, top: 50, width: 200, height: 100 }), { x: 25, y: 25 });
  assert.deepEqual(pctFromClick(999, -5, { left: 0, top: 0, width: 100, height: 100 }), { x: 100, y: 0 });
  assert.equal(pctFromClick(1, 1, { left: 0, top: 0, width: 0, height: 10 }), null);
});

test('monthKey + checkAction', () => {
  assert.equal(monthKey('2026-12'), '2026-12-01');
  assert.equal(monthKey('2026-13'), null);
  assert.match(checkAction({ title: '', status: 'Open' }), /หัวข้อ/);
  assert.match(checkAction({ title: 'x', status: 'Done' }), /วันที่เสร็จ/);
  assert.equal(checkAction({ title: 'x', status: 'Done', done_on: '2026-12-01' }), null);
});
