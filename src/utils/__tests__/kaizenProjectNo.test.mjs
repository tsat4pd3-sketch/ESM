import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectNoMap, unitAbbr, yy } from '../kaizenProjectNo.js';

test('unitAbbr = กติกาเดียวกับ reg_no ของ act05_kaizen', () => {
  assert.equal(unitAbbr('PD3'), 'PD3');
  assert.equal(unitAbbr('qa'), 'QA');
  assert.equal(unitAbbr('P/D-1 '), 'PD1');
  assert.equal(unitAbbr('ฝ่ายผลิต'), 'KZ');
  assert.equal(unitAbbr(null), 'KZ');
});

test('yy ใช้เวลาไทย — 31/12 เวลา 18:00 UTC = ปีถัดไปแล้ว', () => {
  assert.equal(yy('2026-06-01T00:00:00Z'), '26');
  assert.equal(yy('2026-12-31T18:00:00Z'), '27');
  assert.equal(yy('ไม่ใช่วันที่'), null);
});

test('projectNoMap: ลำดับตามวันเปิด แยกหน่วยงาน+ปี · ยกเลิกยังนับ', () => {
  const sec = { 'LINE A': 'PD1', 'HDF1': 'PD3', 'QA LAB': 'QA' };
  const items = [
    { id: 3, line_name: 'HDF1', created_at: '2026-10-28T03:00:00Z', status: 'done' },
    { id: 1, line_name: 'HDF1', created_at: '2026-08-19T03:00:00Z', status: 'cancelled' },
    { id: 2, line_name: 'LINE A', created_at: '2026-09-01T03:00:00Z' },
    { id: 4, line_name: 'QA LAB', created_at: '2026-11-01T03:00:00Z' },
    { id: 5, line_name: 'HDF1', created_at: '2025-12-01T03:00:00Z' },
    { id: 6, line_name: 'ไม่รู้จัก', created_at: '2026-11-02T03:00:00Z' },
    { id: 7, line_name: 'HDF1', created_at: null },
  ];
  const m = projectNoMap(items, n => sec[n]);
  assert.equal(m.get(1), 'PD3-26-001');
  assert.equal(m.get(3), 'PD3-26-002');
  assert.equal(m.get(2), 'PD1-26-001');
  assert.equal(m.get(4), 'QA-26-001');
  assert.equal(m.get(5), 'PD3-25-001');
  assert.equal(m.get(6), 'KZ-26-001');
  assert.equal(m.has(7), false);
});
