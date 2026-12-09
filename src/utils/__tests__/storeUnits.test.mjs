/* 🏬 แผนก Store → หน่วย → In/Location/Out (08/12) — ลิงก์เก่าต้องพาไปที่ใหม่ · ทุกตู้ของบอร์ดต้องมีบ้าน */
import test from 'node:test';
import assert from 'node:assert/strict';
import { STORE_UNITS, UNIT_BOARD, OTHER_BOARD, OTHER_SECTIONS, legacyLineStockTarget } from '../storeUnits.js';
import { OPS_STORES_OUT, OPS_STORES_IN } from '../storeOps.js';
import { LINE_STOCK_TABS } from '../navSubTabs.js';

test('storeUnits: ทุกตู้ของบอร์ด ops (out+in) มีบ้านในหน่วยหรือ "อื่นๆ" — ห้ามมีตู้หายจากจอ', () => {
  const homed = new Set([
    ...Object.values(UNIT_BOARD).flatMap(b => [...(b.in || []), ...(b.out || [])]),
    ...Object.values(OTHER_BOARD).flat(),
  ]);
  for (const k of [...OPS_STORES_OUT, ...OPS_STORES_IN]) assert.ok(homed.has(k), `ตู้ ${k} ไม่มีบ้าน`);
});

test('storeUnits: แท็บ /line-stock มีทุกหน่วย + อื่นๆ · ส่วนใน "อื่นๆ" ที่เป็นบอร์ดมีตู้จริง', () => {
  const keys = LINE_STOCK_TABS.map(t => t.key);
  for (const u of STORE_UNITS) assert.ok(keys.includes(u.key), u.key);
  assert.ok(keys.includes('other'));
  for (const k of Object.keys(OTHER_BOARD)) assert.ok(OTHER_SECTIONS.some(s => s.key === k), k);
  for (const u of STORE_UNITS) for (const f of u.fns) if (f !== 'loc' && f !== 'dash') assert.ok(UNIT_BOARD[u.key][f]?.length, `${u.key}.${f}`);
});

test('storeUnits: ลิงก์เก่า → ที่ใหม่', () => {
  assert.deepEqual(legacyLineStockTarget('out', 'raw'), { tab: 'raw', fn: 'out', store: 'raw' });
  assert.deepEqual(legacyLineStockTarget('out', 'ext'), { tab: 'pur', fn: 'out', store: 'ext' });
  assert.deepEqual(legacyLineStockTarget('out', 'plating'), { tab: 'edp', fn: 'out', store: 'plating' });
  assert.deepEqual(legacyLineStockTarget('out', 'gap'), { tab: 'other', fn: 'gap' });
  assert.deepEqual(legacyLineStockTarget('out', ''), { tab: 'semi', fn: 'out', store: undefined });
  assert.deepEqual(legacyLineStockTarget('in', 'receipts'), { tab: 'semi', fn: 'in', store: 'receipts' });
  assert.deepEqual(legacyLineStockTarget('in', 'plating_in'), { tab: 'edp', fn: 'in', store: 'plating_in' });
  assert.deepEqual(legacyLineStockTarget('purchase'), { tab: 'pur', fn: 'in', store: 'purchase' });
  assert.deepEqual(legacyLineStockTarget('stock'), { tab: 'other', fn: 'all' });
  assert.deepEqual(legacyLineStockTarget('monitoring'), { tab: 'other', fn: 'monitoring' });
  assert.deepEqual(legacyLineStockTarget('sapstock'), { tab: 'sap', fn: 'mb52' });
  assert.equal(legacyLineStockTarget('raw'), null);
  assert.equal(legacyLineStockTarget('settings'), null);
  assert.equal(legacyLineStockTarget('sap'), null);   // key เดิม = key ใหม่ · ห้ามทับ ?fn= ที่ผู้ใช้เลือก
});
