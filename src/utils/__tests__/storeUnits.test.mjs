/* 🏬 Store เมนูเดียว 6 แท็บ + ตัวเลือกสโตร์ (27/12) — ลิงก์เก่าต้องพาไปที่ใหม่ · ทุกตู้/ทุกจอเดิมต้องมีบ้าน */
import test from 'node:test';
import assert from 'node:assert/strict';
import { STORE_UNITS, STORE_SUBS, UNIT_BOARD, legacyStoreTarget, oldStorePathTarget, planKindsOf } from '../storeUnits.js';
import { OPS_STORES_OUT, OPS_STORES_IN } from '../storeOps.js';
import { LINE_STOCK_TABS } from '../navSubTabs.js';
import { BOARD_GROUPS } from '../monitorBoards.js';

const homes = (t) => legacyStoreTarget(t);
const p = (t) => { const r = homes(t); return r && Object.fromEntries(Object.entries(r.params).filter(([, v]) => v)); };
const TABS = LINE_STOCK_TABS.map(t => t.key);
/* ปลายทางใน /line-stock ต้องเปิดได้จริง: แท็บมี · หน้าย่อยมี · ตู้อยู่ในสโตร์นั้น · พาไปแล้วไม่เด้งซ้ำ */
const valid = (r, from) => {
  if (r.path) return assert.match(r.path, /^\/(rack-center|production-plan|customer-demand)$/, from);
  const q = r.params;
  assert.ok(TABS.includes(q.tab), `${from} → แท็บ ${q.tab}`);
  if (q.fn) assert.ok((STORE_SUBS[q.tab] || []).some(s => s.key === q.fn), `${from} → ${q.tab}/${q.fn}`);
  if (q.un) assert.ok(STORE_UNITS.some(u => u.key === q.un), from);
  if (q.store) assert.ok(UNIT_BOARD[q.un || ''][q.tab].includes(q.store), `${from} → ตู้ ${q.store}`);
  assert.equal(legacyStoreTarget(q), null, `${from} เด้งวน`);
};

test('Store: 6 แท็บ และสโตร์ทุกตัวมีหน้ารับเข้า/จ่ายออก', () => {
  assert.deepEqual(TABS, ['home', 'in', 'out', 'stock', 'check', 'settings']);
  for (const k of ['', ...STORE_UNITS.map(u => u.key)]) for (const d of ['in', 'out']) assert.ok(UNIT_BOARD[k][d].length, `${k}.${d}`);
});

test('Store: ลิงก์ของทุกตู้เดิม (ops in/out) มีบ้าน — ห้ามมีตู้หายจากจอ', () => {
  for (const [tab, list] of [['out', OPS_STORES_OUT], ['in', OPS_STORES_IN]]) for (const store of list) {
    const r = homes({ tab, store });
    if (r) valid(r, `${tab}/${store}`); else assert.ok(UNIT_BOARD[''][tab].includes(store), `ตู้ ${store} ไม่มีบ้าน`);
  }
});

test('Store: เมนูและแท็บเดิมทุกแบบ (เมนูรายสโตร์ · ส่วนกลาง · ก่อน 08/12) พาไปที่ใหม่ได้', () => {
  for (const u of STORE_UNITS) for (const tab of ['', 'dash', 'in', 'out', 'loc']) valid(oldStorePathTarget(u.oldPath, { tab }), `${u.oldPath}?tab=${tab}`);
  for (const tab of ['', 'abnormal']) valid(oldStorePathTarget('/store-dashboard', { tab }), `/store-dashboard ${tab}`);
  assert.equal(oldStorePathTarget('/line-stock'), null);
  for (const fn of ['all', 'count', 'diff', 'wip', 'gap', 'reqlog', 'rack', 'other', 'monitoring']) valid(homes({ tab: 'other', fn }), `other/${fn}`);
  for (const fn of ['', 'pending', 'view', 'mb52']) valid(homes({ tab: 'sap', fn }), `sap/${fn}`);
  for (const tab of ['store', 'purchase', 'receipts', 'monitoring', 'count', 'diff', 'reqlog', 'sapview', 'sapstock', 'timeboard', 'levels', 'zones', 'delivery', 'inflow']) valid(homes({ tab }), tab);
  assert.deepEqual(p({ tab: 'raw', fn: 'in' }), { tab: 'in', un: 'raw' });
  assert.deepEqual(p({ tab: 'out', store: 'raw' }), { tab: 'out', un: 'raw' });
  assert.deepEqual(p({ tab: 'in', store: 'purchase' }), { tab: 'in', un: 'pur' });
  assert.deepEqual(p({ tab: 'out', store: 'gap' }), { tab: 'check', fn: 'gap' });
  assert.equal(homes({ tab: 'out' }), null);
  assert.equal(homes({ tab: 'settings' }), null);
  assert.equal(homes({}), null);
});

test('Store: บอร์ด Monitoring ทุกแท็บมีบ้าน — สโตร์ = แผนรายวัน · แผน = Planning · FG = จัดส่งลูกค้า', () => {
  const covered = new Set(planKindsOf(''));
  for (const g of BOARD_GROUPS) for (const s of g.subs) {
    const r = homes({ tab: 'monitoring', mon: s.key });
    if (g.key === 'plan') assert.equal(r.path, '/production-plan', s.key);
    else if (g.key === 'wh') assert.equal(r.path, '/customer-demand', s.key);
    else { valid(r, s.key); for (const k of s.kinds) assert.ok(covered.has(k), `บอร์ดชนิด ${k} ไม่มีสโตร์ไหนเปิดได้`); }
  }
});

test('แท็บหลักห้ามขยับ: หน้าย่อยไม่ปนในแถวแท็บหลัก (30/12 · UI §6.80)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = (f) => readFileSync(new URL(`../../components/${f}`, import.meta.url), 'utf8');
  assert.doesNotMatch(src('PageHeader.jsx'), /mergedView/, 'หัวเพจกลับไปรวมแท็บย่อยเข้าแถวแรก');
  assert.match(src('StdFilterBar.jsx'), /<SubPagePicker \/>/, 'แถวตัวกรองไม่วาดตัวเลือกหน้าย่อย');
  assert.deepEqual(p({ tab: 'home', fn: 'short' }), { tab: 'stock', fn: 'short' });
});
