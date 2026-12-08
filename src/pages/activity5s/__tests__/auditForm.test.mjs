import test from 'node:test';
import assert from 'node:assert/strict';
import { auditPrefix, nextAuditNo, scoreSummary } from '../dash.js';

test('เลขที่ใบตรวจ: S|C-พื้นที่-ววดดปป- · ลำดับต่อจากเลขสูงสุด', () => {
  assert.equal(auditPrefix('SELF', 'B01', '2026-11-08T07:53'), 'S-B01-081126-');
  assert.equal(auditPrefix('COMMITTEE', 'A04', '2026-09-26'), 'C-A04-260926-');
  assert.equal(nextAuditNo('S-B01-081126-', []), 'S-B01-081126-01');
  assert.equal(nextAuditNo('S-B01-081126-', ['S-B01-081126-01', 'S-B01-081126-03', 'S-A01-081126-07']), 'S-B01-081126-04');
});

test('คะแนนรวม/% /ผล: ครบทุกข้อจึงตัดสิน', () => {
  const items = Array.from({ length: 25 }, (_, i) => ({ act_checklist: `c${i}`, score_max: 5 }));
  const full = Object.fromEntries(items.map((it, i) => [it.act_checklist, i < 5 ? 4 : 5]));
  const s = scoreSummary(items, full, 85);
  assert.equal(s.total, 120);
  assert.equal(s.percent, 96);
  assert.equal(s.result, 'PASS');
  assert.equal(scoreSummary(items, { c0: 5 }, 85).result, null);
  const low = Object.fromEntries(items.map(it => [it.act_checklist, 4]));
  assert.equal(scoreSummary(items, low, 85).result, 'NEED_IMPROVE');   // 80% < 85
});
