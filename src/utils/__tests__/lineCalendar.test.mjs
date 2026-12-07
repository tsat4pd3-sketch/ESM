import test from 'node:test';
import assert from 'node:assert/strict';
import { indexLineCalendar, lineDayState, lineOffDays } from '../lineCalendar.js';

const lines = [{ id: 1, name: 'PRESS' }, { id: 2, name: 'LINE A', parent_line_name: 'PRESS' }, { id: 3, name: 'LINE B', parent_line_name: 'PRESS' }];
const cal = new Map([['2026-12-10', 'ot2']]);   // พฤหัส = วันหยุดบริษัท

test('ไม่มีแถวรายไลน์ = ตามปฏิทินบริษัท (จ-ศ ทำงาน · ส-อา หยุด · มาร์คหยุด = หยุด)', () => {
  const a = { lineName: 'LINE A', index: new Map(), lines, dayTypeMap: cal };
  assert.equal(lineDayState({ ...a, date: '2026-12-09' }).working, true);
  assert.equal(lineDayState({ ...a, date: '2026-12-12' }).working, false);   // เสาร์
  assert.equal(lineDayState({ ...a, date: '2026-12-10' }).source, 'company');
});

test('แถวของไลน์ชนะปฏิทินบริษัท · ไลน์ลูกตกทอดจากไลน์แม่ · ของตัวเองชนะแม่', () => {
  const index = indexLineCalendar([
    { line_id: 2, work_date: '2026-12-09', day_type: 'off' },
    { line_id: 1, work_date: '2026-12-10', day_type: 'working' },
    { line_id: 3, work_date: '2026-12-10', day_type: 'off' },
  ]);
  const a = { index, lines, dayTypeMap: cal };
  assert.deepEqual([lineDayState({ ...a, lineName: 'LINE A', date: '2026-12-09' }).working, lineDayState({ ...a, lineName: 'LINE B', date: '2026-12-09' }).working], [false, true]);
  const pa = lineDayState({ ...a, lineName: 'LINE A', date: '2026-12-10' });
  assert.deepEqual([pa.working, pa.source], [true, 'parent']);
  assert.equal(lineDayState({ ...a, lineName: 'LINE B', date: '2026-12-10' }).working, false);
  assert.deepEqual([...lineOffDays(['2026-12-09', '2026-12-10', '2026-12-11'], { ...a, lineName: 'LINE A' })], ['2026-12-09']);
});

test('ปฏิทินบริษัทยังไม่โหลด + ไม่มีแถว = ไม่รู้ (null) ห้ามเดา', () => {
  const r = lineDayState({ lineName: 'LINE A', date: '2026-12-09', index: new Map(), lines, dayTypeMap: null });
  assert.deepEqual([r.working, r.source], [null, 'unknown']);
});
