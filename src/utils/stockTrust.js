/* ══ 🔢 สีสถานะสต็อก — นับเป็น "กล่อง" ตาม Packing std. ไม่ใช่ชิ้น (2026-12-11 · คำสั่ง user ก่อน TCM 14/12) ══════
   ที่มา: user "ไม่อยากให้มีสต็อกชิ้นงานโชว์แดงจากระบบ เพราะของจริงมันไม่แดง — ปัญหาจากโปรแกรมกับ user ที่ยังไม่ align"
   (11/12 วัดจริง: 115 คู่ไลน์+พาร์ท ติดลบรวม −325,018 ชิ้น · ต้นเหตุ = ตัดตาม BOM มากกว่ายอดรับเข้า/ยอดยกมา)
   แล้วเคาะกติกา (11/12): "logic ต้องคำนวณกับ Packing std. ไม่ใช่จำนวนชิ้น เพราะเบิกจ่ายตาม packing ต้องนับเป็น packaging"

   กติกา (กล่อง = ปัดขึ้น · เศษกล่องนับเป็น 1 กล่อง · Min/Max ในทะเบียนเก็บเป็นชิ้น ⇒ หารด้วยชิ้นต่อกล่องก่อนเทียบ):
     ยอด ≤ 0            → ⚪ เทา   "เช็คสต็อก" — ยอดในระบบยังเชื่อไม่ได้ (ติดลบเป็นไปไม่ได้ · 0 ต้องยืนยันว่าหมดจริง)
     เหลือ 1 กล่อง       → 🔴 แดง
     > 1 กล่อง ถึง Min   → 🟡 เหลือง (ถึงจุดเรียกเติม)
     > Min ถึง Max       → 🟢 เขียว
     > Max              → 🔵 ฟ้า   "ล้น" (ไม่ใช่เหตุหยุดไลน์ ⇒ ไม่ใช้แดง/เหลือง)
   ไม่รู้ Packing std  → นับเป็นกล่องไม่ได้ ⇒ ใช้ชิ้นเทียบ Min/Max แทน + ธง `noPack` ให้จอเขียนบอก (ห้ามเดาขนาดกล่อง)
   ไม่ได้ตั้ง Min/Max  → เทาอ่อน "ยังไม่ตั้ง Min/Max" (ยกเว้นกฎ ≤0 / 1 กล่อง ที่ไม่ต้องพึ่ง Min)

   🔴 จอ/สูตรที่ตัดสินสีหรือ "ขาด/หมด" ของสต็อก ต้องผ่านไฟล์นี้ — ห้ามเขียน `qty <= 0 ? red` / `qty < min` เองในหน้า
   🔴 ยอด ≤ 0 ห้ามเอาไปคิดเวลาของหมด/ยอดเติม (ยังไม่รู้ยอดจริง) · ห้ามซ่อนแถว — ต้องเห็นว่ามีกี่รายการที่ต้องเช็ค
   📄 docs/UI-CONVENTIONS.md §6.54 · docs/modules/demand-flow-tower.md §สต็อกติดลบ */

const toNum = (v) => (typeof v === 'number' ? v : (v == null || v === '' ? NaN : Number(v)));

/** ยอดคงเหลือนี้ "ยังเชื่อไม่ได้ ต้องเช็คของจริง" ไหม (≤ 0) · ค่าที่อ่านไม่ออก/ไม่มีบัญชี = false (ไม่รู้ ≠ ต้องเช็ค) */
export function isUnreconciled(qty) {
  const n = toNum(qty);
  return Number.isFinite(n) && n <= 0;
}

/** ยอดติดลบ (เป็นไปไม่ได้ทางกายภาพ) — ใช้ในสูตรคำนวณยอดเติม/Min (`replenish.js`) ที่ 0 สดๆ ยังแปลว่า "ต้องเติมเต็ม Max" ได้
 *  · ส่วน "สี/ป้าย" ใช้ `isUnreconciled()`/`stockLevel()` (≤ 0 = เช็คสต็อก) — คนละคำถาม ห้ามสลับ */
export function isNegativeStock(qty) {
  const n = toNum(qty);
  return Number.isFinite(n) && n < 0;
}

/** ป้าย/สีของสถานะ "เช็คสต็อก" — เทา (ไม่ใช่สัญญาณเตือนการผลิต) + บอกทางแก้ */
export const UNRECONCILED = Object.freeze({
  key: 'unreconciled',
  icon: '🔢',
  label: 'ยอด ≤ 0 — เช็คสต็อก',
  short: 'เช็คสต็อก',
  hint: 'ยอดในระบบ ≤ 0 — ยังเชื่อไม่ได้ (ติดลบเป็นไปไม่ได้ · 0 ต้องยืนยันว่าหมดจริง) · ระบบตัดตาม BOM มากกว่ายอดที่ลงรับเข้า · นับของจริงแล้วลงยอดที่ "นับสต็อก"',
  tone: 'muted',
  color: 'var(--muted)',
  bg: 'var(--bg3-surf)',
});

/** 5 ระดับ + 1 สถานะ "ยังไม่ตั้ง" — สี/ป้ายชุดเดียวทั้งระบบ */
export const STOCK_LEVEL = Object.freeze({
  check: { key: 'check', icon: UNRECONCILED.icon, label: UNRECONCILED.label, short: UNRECONCILED.short, color: 'var(--muted)', bg: 'var(--bg3-surf)', low: false },
  one:   { key: 'one',   icon: '🔴', label: 'เหลือ 1 กล่อง',   short: '1 กล่อง',   color: 'var(--red)',   bg: 'var(--red-dim)',   low: true },
  low:   { key: 'low',   icon: '🟡', label: 'ถึง Min',         short: 'ถึง Min',   color: 'var(--amber)', bg: 'var(--amber-dim)', low: true },
  ok:    { key: 'ok',    icon: '🟢', label: 'ปกติ',            short: 'ปกติ',      color: 'var(--green)', bg: 'var(--green-dim)', low: false },
  over:  { key: 'over',  icon: '🔵', label: 'เกิน Max (ล้น)',   short: 'ล้น',       color: 'var(--blue)',  bg: 'var(--blue-dim)',  low: false },
  noStd: { key: 'noStd', icon: '⚪', label: 'ยังไม่ตั้ง Min/Max', short: 'ไม่มี Min/Max', color: 'var(--text2)', bg: 'var(--bg3-surf)', low: false },
});

/**
 * ตัดสินสถานะสต็อกเป็นกล่อง
 * @param {number} qty  ยอดคงเหลือ (ชิ้น)
 * @param {number|null} pack  ชิ้นต่อกล่อง (Packing std · `kanban_standards.qty_per_kanban`)
 * @param {number|null} min   Min (ชิ้น) · @param {number|null} max  Max (ชิ้น)
 * @returns {{ ...STOCK_LEVEL[x], boxes:number|null, minBoxes:number|null, maxBoxes:number|null, noPack:boolean }}
 */
export function stockLevel({ qty, pack = null, min = null, max = null } = {}) {
  const q = toNum(qty);
  const pk = toNum(pack);
  const hasPack = Number.isFinite(pk) && pk > 0;
  const mn = toNum(min), mx = toNum(max);
  const hasMin = Number.isFinite(mn) && mn > 0;
  const hasMax = Number.isFinite(mx) && mx > 0;
  const toBoxes = (v) => (hasPack ? v / pk : v);          // ไม่รู้ขนาดกล่อง = เทียบเป็นชิ้น (ธง noPack)
  const boxes = Number.isFinite(q) ? (hasPack ? Math.ceil(q / pk) : q) : null;
  const base = { boxes, minBoxes: hasMin ? toBoxes(mn) : null, maxBoxes: hasMax ? toBoxes(mx) : null, noPack: !hasPack };
  if (!Number.isFinite(q) || q <= 0) return { ...STOCK_LEVEL.check, ...base };
  if (hasPack && boxes <= 1) return { ...STOCK_LEVEL.one, ...base };
  if (hasMax && toBoxes(q) > base.maxBoxes) return { ...STOCK_LEVEL.over, ...base };
  // 01/01/2027: เทียบเป็นชิ้น — ปัดกล่องขึ้นทำให้ของต่ำกว่า MIN ดูเหมือนยังพอ
  if (hasMin && q <= mn) return { ...STOCK_LEVEL.low, ...base };
  if (!hasMin && !hasMax) return { ...STOCK_LEVEL.noStd, ...base };
  return { ...STOCK_LEVEL.ok, ...base };
}
