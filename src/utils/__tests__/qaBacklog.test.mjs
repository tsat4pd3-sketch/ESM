import test from 'node:test';
import assert from 'node:assert/strict';
import { calState, nextCalDue } from '../qaBacklog.js';

const now = new Date('2026-12-24T12:00:00');
const kind = (o) => calState({ status: 'active', cal_freq_months: 12, ...o }, now).kind;

test('calState: เส้นแบ่ง เกินกำหนด / ใกล้ครบ 30 วัน / ปกติ', () => {
  assert.equal(nextCalDue({ last_calibrated: '2025-12-24', cal_freq_months: 12 }), '2026-12-24');
  assert.equal(kind({ last_calibrated: '2025-12-23' }), 'overdue');
  assert.equal(kind({ last_calibrated: '2025-12-24' }), 'soon');     // ครบวันนี้ = ยังไม่เกิน
  assert.equal(kind({ last_calibrated: '2026-01-23' }), 'soon');     // ครบใน 30 วันพอดี
  assert.equal(kind({ last_calibrated: '2026-01-24' }), 'ok');
});

test('calState: ไม่เคยสอบ ≠ ปกติ · ส่งซ่อม/เลิกใช้ ไม่นับเป็นงานค้าง', () => {
  assert.equal(kind({ last_calibrated: null }), 'never');
  assert.equal(kind({ status: 'repair', last_calibrated: null }), 'off');
  assert.equal(kind({ status: 'retired', last_calibrated: '2020-01-01' }), 'off');
});
