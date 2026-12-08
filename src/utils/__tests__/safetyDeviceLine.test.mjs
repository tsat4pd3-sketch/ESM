import test from 'node:test';
import assert from 'node:assert/strict';
import { resultVerdict, latestByCheckpoint, safetyDeviceByLine, safetyLineState } from '../safetyDeviceLine.js';

const insp = (at, approval_status = 'pending') => ({ inspected_at: at, approval_status });

test('คำตัดสินผลตรวจ: ผลตรวจซ้ำชนะ · ตัวเลขดู status · OK/NG ดู value_attribute', () => {
  assert.equal(resultVerdict({ status: 'fail', final_status: 'pass' }, 'variable'), 'ok');
  assert.equal(resultVerdict({ value_attribute: 'ok', final_status: 'fail' }, 'attribute'), 'ng');
  assert.equal(resultVerdict({ status: 'warning' }, 'measure'), 'ok');
  assert.equal(resultVerdict({ status: null }, 'variable'), 'blank');
  assert.equal(resultVerdict({ value_attribute: 'NG' }, 'attribute'), 'ng');
  assert.equal(resultVerdict({ value_attribute: '' }, 'note'), 'blank');
});

test('ผลล่าสุด = ใบล่าสุดที่ไม่ถูกตีกลับ', () => {
  const m = latestByCheckpoint([
    { checkpoint_id: 'a', value_attribute: 'ok', inspections: insp('2026-12-01T01:00:00Z') },
    { checkpoint_id: 'a', value_attribute: 'ng', inspections: insp('2026-12-05T01:00:00Z', 'rejected') },
    { checkpoint_id: 'a', value_attribute: 'ng', inspections: insp('2026-12-03T01:00:00Z') },
  ]);
  assert.equal(m.a.value_attribute, 'ng');
  assert.equal(m.a.inspections.inspected_at, '2026-12-03T01:00:00Z');
});

test('สีรายไลน์: แดง > เหลือง > เขียว · ไม่มีข้อ = เทา · ไม่รู้ไลน์ = orphan ไม่หายเงียบ', () => {
  const checkpoints = [
    { id: 'c1', checklist_id: 'L1a', type: 'attribute', name: 'E-Stop' },
    { id: 'c2', checklist_id: 'L1a', type: 'attribute', name: 'ม่านแสง' },
    { id: 'c3', checklist_id: 'L2a', type: 'attribute', name: 'Interlock' },
    { id: 'c4', checklist_id: 'L3a', type: 'variable', name: 'แรงดันลม' },
    { id: 'c5', checklist_id: 'L4a', type: 'attribute', name: 'E-Stop' },
    { id: 'c6', checklist_id: 'X', type: 'attribute', name: 'ไม่รู้ไลน์' },
  ];
  const lineOfChecklist = { L1a: 'L1', L2a: 'L2', L3a: 'L3', L4a: 'L4' };
  const results = [
    { checkpoint_id: 'c1', value_attribute: 'ok', inspections: insp('2026-12-07T01:00:00Z') },
    { checkpoint_id: 'c2', value_attribute: 'ng', inspections: insp('2026-12-07T01:00:00Z') },
    { checkpoint_id: 'c3', value_attribute: 'ok', inspections: insp('2026-12-07T01:00:00Z') },
    { checkpoint_id: 'c4', status: 'pass', inspections: insp('2026-12-07T01:00:00Z') },
    { checkpoint_id: 'c6', value_attribute: 'ng', inspections: insp('2026-12-07T01:00:00Z') },
  ];
  const s = safetyDeviceByLine({ checkpoints, lineOfChecklist, results, planBucketOf: { L3a: 'overdue' } });
  assert.equal(safetyLineState(s, 'L1'), 'ng');
  assert.equal(s.byLine.L1.items[0].name, 'ม่านแสง');      // NG ขึ้นก่อน
  assert.equal(safetyLineState(s, 'L2'), 'ok');
  assert.equal(safetyLineState(s, 'L3'), 'attention');      // OK แต่ใบเลยรอบ
  assert.equal(safetyLineState(s, 'L4'), 'attention');      // ยังไม่เคยตรวจ
  assert.equal(s.byLine.L4.never, 1);
  assert.equal(safetyLineState(s, 'L9'), 'none');           // ไม่มีข้อ = เทา ไม่ใช่ปกติ
  assert.deepEqual(s.orphan, { total: 1, ng: 1 });
});

test('ข้อมูลว่าง/เพี้ยน ไม่ล้ม', () => {
  assert.deepEqual(safetyDeviceByLine(), { byLine: {}, orphan: { total: 0, ng: 0 } });
  assert.deepEqual(safetyDeviceByLine({ checkpoints: null, results: null }), { byLine: {}, orphan: { total: 0, ng: 0 } });
  assert.equal(safetyLineState(null, 'L1'), 'none');
});
