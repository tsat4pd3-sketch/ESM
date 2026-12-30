/* 🏬 Store = เมนูเดียว 6 แท็บตามงาน + ตัวเลือกสโตร์ (2026-12-27 · user "Store หน้าต่างมันซับซ้อน" → "เข้าตาเลย")
   เดิม 6 เมนู (Dashboard · Raw · Semi · Purchase · EDP · ส่วนกลาง) แยกตามสโตร์ ⇒ คนที่คุมหลายสโตร์ต้องวนเปิดทีละหน้า
   ตอนนี้: ทำอะไร = แท็บ (`?tab=`) · สโตร์ไหน = ตัวเลือก (`?un=` · ว่าง = ทุกสโตร์) · หน้าย่อย = `?fn=`

   ไฟล์นี้ = ทะเบียนเดียวของ "แท็บไหนมีหน้าย่อยอะไร · ใครเห็น · ฝังตู้ไหน" — LineStock.jsx วาดจากที่นี่
   · ตู้ของบอร์ดสโตร์ (`opsStores`) ยังเป็น key เดิมใน `utils/storeOps.js` — ไม่เปลี่ยนกฎ/ปุ่ม/ด่านของบอร์ด
   · ลิงก์เก่าทุกแบบพาไปที่ใหม่ด้วย `legacyStoreTarget()` ที่เดียว */
import { subOfKind, BOARD_GROUPS } from './monitorBoards.js';

/** สโตร์ในตัวเลือก · `mat` = ตู้ตามเลขพาร์ท (`storeOfMat`) · `plan` = ชนิดบอร์ดแผนรายวัน (monitorBoards) */
export const STORE_UNITS = [
  { key: 'raw',  label: 'RAW',      hint: 'วัตถุดิบ 5xx',                mat: ['raw'],   plan: ['st_raw', 'raw'],        oldPath: '/store-raw' },
  { key: 'semi', label: 'SEMI',     hint: 'พาร์ทกึ่งสำเร็จ 2xx',          mat: ['child'], plan: ['st_semi', 'st_blank'],  oldPath: '/store-semi' },
  { key: 'pur',  label: 'PURCHASE', hint: 'ของซื้อ 3xx / สโตร์ภายนอก',    mat: ['ext'],   plan: ['st_purchase'],          oldPath: '/store-purchase' },
  /* EDP ไม่มีเลขพาร์ทของตัวเอง ⇒ ยอดคงเหลือ = ของที่อยู่ร้านชุบ (`plating_orders` ที่ยังเปิด) */
  { key: 'edp',  label: 'EDP',      hint: 'ชุบ/พ่นสีภายนอก',             mat: [],        plan: ['st_before', 'vendor', 'st_after'], oldPath: '/store-edp' },
];
export const STORE_UNIT_KEYS = STORE_UNITS.map(u => u.key);
export const storeUnit = (key) => STORE_UNITS.find(u => u.key === key) || null;
/** บอร์ดแผนรายวันของสโตร์ (ว่าง = ทุกสโตร์) */
export const planKindsOf = (un) => (storeUnit(un)?.plan || STORE_UNITS.flatMap(u => u.plan));

const LS = 'page:/line-stock';
/** หน้าย่อยของแต่ละแท็บ · `perm` = สิทธิ์หน้าเดิมของจอนั้น (มีข้อใดข้อหนึ่ง) ⇒ ไม่มีใครเห็นมากกว่าเดิม
 *  `group` = หัวข้อในช่องเลือกหน้าย่อย (แท็บ ตรวจสอบ) · `unit` = ตัวเลือกสโตร์มีผลกับหน้านี้ (ไม่มีผล = ไม่วาด — ช่องที่กดแล้วไม่มีผล = จอโกหก) */
export const STORE_SUBS = {
  home: [
    { key: 'today', label: 'สรุป',         perm: [LS], unit: true },
    { key: 'board', label: 'บอร์ดคัมบัง',   perm: ['page:/heijunka'] },
    { key: 'time',  label: 'บอร์ดเวลา',     perm: [LS] },
  ],
  stock: [
    { key: 'balance', label: 'ยอดคงเหลือ', perm: [LS], unit: true },
    { key: 'short',   label: 'ของจะขาด',   perm: ['page:/store-monitor', LS], unit: true },
    { key: 'plan',    label: 'แผนรายวัน',  perm: ['page:/monitoring'], unit: true },
    { key: 'count',   label: 'ตรวจนับ',    perm: [LS] },
    { key: 'move',    label: 'ย้ายของ',    perm: [LS], unit: true },
  ],
  check: [
    { key: 'gap',     label: 'ใช้แล้วยังไม่ลงจ่าย',      perm: [LS], group: 'ต้องแก้' },
    { key: 'diff',    label: 'ผลต่าง/คลังพัก',        perm: [LS], group: 'ต้องแก้' },
    { key: 'wip',     label: 'WIP ค้างระหว่างขั้น',     perm: [LS], group: 'ต้องแก้' },
    { key: 'pending', label: 'ค้างตัด SAP',           perm: [LS], group: 'เทียบกับ SAP' },
    { key: 'view',    label: 'เทียบตัดแบบ SAP',       perm: [LS], group: 'เทียบกับ SAP' },
    { key: 'mb52',    label: 'เทียบยอด SAP (MB52)',   perm: [LS], group: 'เทียบกับ SAP' },
    { key: 'log',     label: 'ประวัติเบิก-ส่ง',         perm: [LS], group: 'ประวัติ' },
  ],
};

/** หน้าย่อยของบอร์ด รับเข้า/จ่ายออก ต่อสโตร์ (`all` = ตารางทุกใบ · ที่เหลือ = ตู้เดิมที่มีเครื่องมือเฉพาะ) */
export const UNIT_BOARD = {
  '':   { in: ['all', 'receipts', 'plating_in'], out: ['all', 'open', 'plating'] },
  raw:  { in: ['all'],             out: ['all'] },
  semi: { in: ['all', 'receipts'], out: ['all', 'open'] },
  pur:  { in: ['all'],             out: ['all'] },
  edp:  { in: ['plating_in'],      out: ['plating'] },
};

/* ── ลิงก์เก่า ── */
const CABINET_UNIT = { raw: 'raw', child: 'semi', lots: 'semi', receipts: 'semi', open: 'semi', ext: 'pur', purchase: 'pur', plating: 'edp', plating_in: 'edp' };
const KEEP_STORE = { in: ['receipts', 'plating_in'], out: ['open', 'plating'] };   // ตู้ที่ยังเป็นหน้าย่อยของแท็บนั้น
const SETTING_KEYS = ['levels', 'zones', 'delivery', 'inflow'];
const OLD_FN = {
  all: ['stock', 'balance'], count: ['stock', 'count'], diff: ['check', 'diff'], wip: ['check', 'wip'], gap: ['check', 'gap'], reqlog: ['check', 'log'],
};
const at = (tab, fn, un, store) => ({ params: { tab, fn: fn || null, un: un || null, store: store || null } });
const board = (dir, un, store) => at(dir, null, un, KEEP_STORE[dir].includes(store) ? store : null);

/** บอร์ด Monitoring → เจ้าของจอ: สโตร์ = แผนรายวัน · แผนผลิต = Planning · FG = จัดส่งลูกค้า */
function monitoringTarget(mon) {
  const sub = BOARD_GROUPS.flatMap(g => g.subs.map(s => ({ ...s, group: g.key }))).find(s => s.key === mon || s.key === subOfKind(mon));
  if (sub?.group === 'plan') return { path: '/production-plan', params: { tab: 'boards', mon: sub.key } };
  if (sub?.group === 'wh') return { path: '/customer-demand', params: { tab: 'boards', mon: sub.key } };
  return at('stock', 'plan', sub && STORE_UNITS.find(u => sub.kinds.some(k => u.plan.includes(k)))?.key);
}

/** ลิงก์เก่าของ /line-stock → `{ path?, params }` (null ใน params = ลบทิ้ง) · ลิงก์ปัจจุบันอยู่แล้ว = null
 *  @param {{tab?:string, fn?:string, store?:string, mon?:string, set?:string, un?:string}} q */
export function legacyStoreTarget(q = {}) {
  const t = String(q.tab || ''), fn = String(q.fn || ''), s = String(q.store || '');
  if (STORE_UNIT_KEYS.includes(t)) return unitPageTarget(t, fn, s);                         // 08–09/12 ?tab=raw&fn=in
  if (t === 'in' || t === 'out') {
    if (t === 'out' && s === 'gap') return at('check', 'gap');
    if (t === 'out' && s === 'rack') return { path: '/rack-center', params: {} };
    if (!s || KEEP_STORE[t].includes(s)) return null;
    return board(t, q.un || CABINET_UNIT[s], s);
  }
  if (t === 'home' && fn === 'short') return at('stock', 'short', q.un);   // 30/12 ของจะขาด = เรื่องยอดสต๊อก ไม่ใช่หน้าสรุป
  if (t === 'store') return legacyStoreTarget({ ...q, tab: 'out' }) || board('out', q.un, s);   // ก่อน 05/11
  if (t === 'purchase') return at('in', null, 'pur');
  if (t === 'receipts') return board('in', null, 'receipts');
  if (t === 'monitoring' || (t === 'other' && fn === 'monitoring')) return monitoringTarget(String(q.mon || ''));
  if (t === 'other') {
    if (fn === 'rack') return { path: '/rack-center', params: {} };
    if (fn === 'other') return at('out');
    return at(...(OLD_FN[fn] || OLD_FN.all));
  }
  if (OLD_FN[t]) return at(...OLD_FN[t]);
  if (t === 'sap') return at('check', ['pending', 'view', 'mb52'].includes(fn) ? fn : 'pending');
  if (t === 'sapview') return at('check', 'view');
  if (t === 'sapstock') return at('check', 'mb52');
  if (t === 'timeboard' || (t === 'settings' && q.set === 'timeboard')) return { params: { tab: 'home', fn: 'time', set: null } };
  if (SETTING_KEYS.includes(t)) return { params: { tab: 'settings', set: t } };
  return null;
}

/** หน้าสโตร์รายหน่วยเดิม (`/store-raw?tab=in&store=purchase`) → ที่ใหม่ */
export function unitPageTarget(un, tab, store) {
  if (tab === 'in' || tab === 'out') return board(tab, un, store);
  if (tab === 'loc') return at('stock', 'balance', un);
  return at('stock', 'short', un);
}
/** path เมนูเดิม + query → ที่ใหม่ (App.jsx เด้งให้ · บุ๊กมาร์ก/จอที่ตั้ง URL ไว้ต้องไม่ตาย) */
export function oldStorePathTarget(path, q = {}) {
  if (path === '/store-dashboard') return q.tab === 'abnormal' ? at('stock', 'short') : at('home', 'board');
  const u = STORE_UNITS.find(x => x.oldPath === path);
  return u ? unitPageTarget(u.key, q.tab, q.store) : null;
}
