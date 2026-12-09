/* 🏬 แผนก Store แตกเป็น "หน่วย" แล้วค่อยแตกเป็น In / Location / Out (2026-12-08 · คำสั่ง user)
   user (ส่งผัง Inbound → Sale & Marketing · Planning · Store → Raw · Semi · Pur · EDP → in · location · out):
   *"มันต้องเจาะอย่างนี้ก่อน คือเริ่มจาก Costcenter ส่วนงาน แผนก หน่วยงาน ประมาณจากใหญ่ไปเล็ก"* ·
   *"จัดแบบที่เสนอเลย แล้วส่วนที่ยังไม่เข้าข่าย นายเพิ่มอื่นๆ มาก่อนแล้วไปไว้ตรงนั่น"*

   ไฟล์นี้ = ทะเบียนเดียวของ "หน่วยไหน · ทำอะไร · ฝังจอไหน" — `/line-stock` (LineStock.jsx) วาดจากที่นี่
   · ตู้ของบอร์ดสโตร์ (`opsStores`) ยังเป็น key เดิมใน `utils/storeOps.js` — ไม่เปลี่ยนกฎ/ปุ่ม/ด่านของบอร์ด แค่จัดว่าไปโผล่หน่วยไหน
   · ลิงก์เก่า `?tab=out|in|stock|count|…` (&store=) พาไปที่ใหม่ด้วย `legacyLineStockTarget()` ที่เดียว */

/** หน่วยของแผนก Store · `mat` = ตู้ตามเลขพาร์ท (`storeOfMat`) ที่ Location กรองให้ · `fns` = ขั้นที่หน่วยนี้มี */
export const STORE_UNITS = [
  { key: 'raw',  label: 'RAW',  hint: 'วัตถุดิบ 5xx',            mat: ['raw'],   fns: ['dash', 'in', 'out', 'loc'] },
  { key: 'semi', label: 'SEMI', hint: 'พาร์ทกึ่งสำเร็จ 2xx',      mat: ['child'], fns: ['dash', 'in', 'out', 'loc'] },
  { key: 'pur',  label: 'PURCHASE', hint: 'ของซื้อ 3xx / สโตร์ภายนอก', mat: ['ext'], fns: ['dash', 'in', 'out', 'loc'] },
  /* EDP ยังไม่มีทะเบียนสต๊อกของตัวเอง — "ของที่อยู่ข้างนอก" = โซนรอรับกลับในบอร์ดงานชุบ (Out) ⇒ ไม่ทำ Location ปลอม */
  { key: 'edp',  label: 'EDP',  hint: 'ชุบ/พ่นสีภายนอก',          mat: [],        fns: ['dash', 'in', 'out'] },
];
export const STORE_UNIT_KEYS = STORE_UNITS.map(u => u.key);

/* 09/12 ชื่อตามผัง Std ของ user (store_functions): Receiving · Issuing · Inventory — key ใน URL คงเดิม in/out/loc
   (Transfer ยังไม่มีของจริง ⇒ ยังไม่ทำแท็บ — แท็บว่าง = จอโกหก) */
/* 09/12 user "Dashboard รายสโตร์ ใส่ไว้ก่อน" — `dash` = เฝ้าระวังสต๊อก (v_store_abnormal) กรองตามเลขพาร์ทของหน่วย */
export const STORE_FN_LABEL = { dash: 'Dashboard', in: 'Receiving', out: 'Issuing', loc: 'Inventory' };

/** ตู้ของบอร์ดสโตร์ที่แต่ละ หน่วย×ขั้น โชว์ (key จาก `STORE_TABS` ของ heijunkaKanban/shared.jsx)
 *  ⚠️ 'purchase' (จัดซื้อ) เป็นตู้เดียวทั้ง 3xx/5xx — โผล่ทั้ง Raw›In และ Pur›In (ใบเดียวกัน ไม่ใช่สำเนา) */
export const UNIT_BOARD = {
  raw:  { in: ['purchase'],          out: ['raw'] },
  semi: { in: ['receipts', 'lots'],  out: ['child', 'fg', 'open'] },
  pur:  { in: ['purchase'],          out: ['ext'] },
  edp:  { in: ['plating_in'],        out: ['plating'] },
};

/** "อื่นๆ" = ของที่ยังไม่เข้าหน่วยไหน (ตะกร้ารับท้าย — ห้ามหายจากจอ) · `perm` = สิทธิ์หน้าเดิม */
export const OTHER_SECTIONS = [
  { key: 'all',        label: 'Stock ทั้งหมด' },
  { key: 'count',      label: 'ตรวจนับ/เฟิร์มยอด' },
  { key: 'diff',       label: 'คลังพัก/ผลต่าง' },
  { key: 'wip',        label: 'WIP ค้างระหว่างขั้น' },
  { key: 'rack',       label: 'ภาชนะ (ดูอย่างเดียว)' },   // ของส่วนงาน Outbound (Rack) — พักไว้ที่นี่จนกว่าจะจัด Outbound
  { key: 'gap',        label: 'ไลน์ใช้แล้ว ยังไม่ลงจ่าย' },
  { key: 'other',      label: 'ใบไม่เข้ากลุ่ม' },
  { key: 'monitoring', label: 'Monitoring แผน-สต๊อก', perm: 'page:/monitoring' },
];
/** ตู้บอร์ดที่อยู่ใน "อื่นๆ" (ทิศ out ทั้งหมด) */
export const OTHER_BOARD = { rack: ['rack'], gap: ['gap'], other: ['other'] };

export const SAP_SECTIONS = [
  { key: 'pending',  label: 'ค้างตัด SAP' },
  { key: 'view',     label: 'เทียบตัดแบบ SAP' },
  { key: 'mb52',     label: 'เทียบยอด SAP (MB52)' },
];

/* ตู้ → หน่วย (ใช้พาลิงก์เก่า `&store=` ไปหน่วยที่ถูก) */
const STORE_TO_UNIT = {
  raw: 'raw', child: 'semi', fg: 'semi', open: 'semi', lots: 'semi', receipts: 'semi',
  ext: 'pur', purchase: 'pur', plating: 'edp', plating_in: 'edp',
};

/** ลิงก์เก่าของ /line-stock → ที่ใหม่ `{ tab, fn?, store? }` · ไม่ใช่ลิงก์เก่า = null
 *  (ก่อน 05/11 `store|purchase|receipts` · ก่อน 08/12 แท็บตามหน้าที่ `out|in|stock|count|…`) */
export function legacyLineStockTarget(tab, store = '') {
  const t = String(tab || '');
  const s = String(store || '');
  if (t === 'store' || t === 'out') {
    if (OTHER_BOARD[s]) return { tab: 'other', fn: s };
    return { tab: STORE_TO_UNIT[s] || 'semi', fn: 'out', store: s || undefined };
  }
  if (t === 'purchase' || t === 'receipts' || t === 'in') {
    const st = s || (t === 'purchase' ? 'purchase' : t === 'receipts' ? 'receipts' : '');
    return { tab: STORE_TO_UNIT[st] || 'semi', fn: 'in', store: st || undefined };
  }
  if (t === 'stock') return { tab: 'other', fn: 'all' };
  if (['count', 'diff', 'wip', 'monitoring'].includes(t)) return { tab: 'other', fn: t };
  if (t === 'sapview') return { tab: 'sap', fn: 'view' };
  if (t === 'sapstock') return { tab: 'sap', fn: 'mb52' };
  return null;
}
