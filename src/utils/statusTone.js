/* ══ 🚦 statusTone — "สีบนจอแปลว่าอะไร" จุดเดียวของทั้งระบบ (pure · ไม่มี dependency · 2026-09-23) ══
 *
 * ═══ ทำไมต้องแยกไฟล์นี้ออกมา ════════════════════════════════════════════════════════
 * กติกาสถานะ (`statusOf` · `STATUS_COLOR` · `STATUS_LABEL`) เขียนไว้ถูกต้องแล้วใน `obeyaKpi.js`
 * ตั้งแต่ 21/09 — **แต่ใช้ได้แค่ในห้อง OBEYA** เพราะไฟล์นั้น `import … from './oee.js'`
 * ⇒ หน้าแรก/Dashboard เอาไปใช้ = ลาก `oee.js` เข้ามาในบันเดิลหน้าแรกโดยไม่จำเป็น
 * ⇒ แต่ละหน้าเลยไป **ตั้งสีเอง** จนเกิดอาการที่ user ทักมา 23/09 (จาก brief `DeAI_UI_video_brief.md`):
 *
 *   🔴 **สีในแถวเดียวกันมี 2 ความหมายปนกัน** — หน้าแรกเดิม:
 *      "ไลน์กำลังผลิต 14" เขียว**ตายตัว** · "เช็คชื่อ 14 คน" น้ำเงิน**ตายตัว**
 *      "Downtime ค้าง 1" แดง**เมื่อ > 0** · "4M รออนุมัติ 14" ส้ม**เมื่อ > 0**
 *      ⇒ 4 ใบเรียงกัน ขนาดเท่ากัน แต่ครึ่งหนึ่งสี = "ป้ายชื่อการ์ด" อีกครึ่ง = "ไฟสถานะ"
 *      คนหน้างานที่ถูกฝึกมาว่า เขียว = ปกติ / แดง = มีปัญหา **อ่านใบแรกผิดทันที**
 *      และ "ไลน์กำลังผลิต" จะเขียวอยู่อย่างนั้นแม้เดินจริง 1 จาก 20 ไลน์
 *
 * ไฟล์นี้จึงเป็น **แกนเล็กที่ไม่มี dependency** ให้ทุกหน้าเรียกได้ · `obeyaKpi.js` re-export ต่อ
 * ⇒ ยังมีนิยามชุดเดียวในระบบเหมือนเดิม **ห้ามประกาศตาราง STATUS_* ซ้ำที่อื่นอีก**
 *
 * ═══ 🔴 กฎที่ไฟล์นี้บังคับ (ละเมิดเมื่อไหร่ = จอโกหกคนหน้างาน) ═══════════════════════════
 * 1. **สีเขียว/เหลือง/แดง = ผลเทียบเป้า เท่านั้น** ห้ามใช้เป็น "สีประจำการ์ด/สีประจำหมวด"
 *    (กติกาสากลของ data-viz ข้อเดียวกัน: *status colours are reserved*)
 * 2. **ไม่มีเป้า = เทา ไม่ใช่เขียว** — เลขที่ไม่มีใครตั้งเป้าให้เทียบ ตัดสินไม่ได้ว่าดีหรือแย่
 *    (กฎความซื่อสัตย์ของจอใน CLAUDE.md · `statusOf` คืน `'none'` ให้เองเมื่อ target เป็น null)
 * 3. **เทามี 2 ความหมาย ต้องแยกให้คนอ่านออก** — "ยังไม่มีข้อมูล" ≠ "มีข้อมูลแต่ไม่มีเป้า"
 *    ทั้งคู่ห้ามถูกนับเป็นเขียว และห้ามโชว์เป็น 0
 * 4. **อยากให้การ์ดต่างกันด้วยสายตา ใช้ไอคอน/ป้าย ไม่ใช่สี** — สีเป็นช่องทางที่จองไว้แล้ว
 *
 * ⚠️ ไฟล์นี้ **pure ล้วน** — ห้าม import supabase/DOM/React/oee เข้ามาเด็ดขาด
 *    (เหตุผลทั้งหมดของการมีอยู่ของมันคือ "เบาพอที่หน้าไหนก็เรียกได้")
 */

/* ── ตารางสี/ป้าย — นิยามจริงอยู่ที่นี่ที่เดียว ─────────────────────────────────────── */
/* 🎨 24/12 ธีมกลาง STD: สีสถานะ = **ค่า hex ของ token ในธีมที่เปิดอยู่** (`--green` `--amber` `--red` `--muted`)
   เดิมตายตัว '#22c55e' ฯลฯ (เฉดของธีมมืด) ⇒ ธีมสว่างเขียวสดบนขาว = 2.28 อ่านไม่ออก (colorsweep THEME=light "จาง")
   ทำไมยังคืน **hex** ไม่ใช่ `var(--green)`: ผู้ใช้ ~40 ไฟล์ต่อ alpha แบบ `${c}55` / วาดบน canvas — var() ต่อ alpha ไม่ได้
   · อ่านจาก :root ตอนเรียก + จำไว้ต่อธีม (สลับธีม = อ่านใหม่) · ไม่มี DOM (เทส/เซิร์ฟเวอร์) หรือ CSS ยังไม่โหลด = ค่าเดิมด้านล่าง
   · ไม่ import อะไรเพิ่ม (ไฟล์นี้ต้องเบา) — แตะ DOM แบบมีด่าน `typeof document` เท่านั้น */
const STATUS_HEX_FALLBACK = { good: '#22c55e', warn: '#f59e0b', bad: '#ef4444', none: '#64748b' };
const STATUS_TOKEN = { good: '--green', warn: '--amber', bad: '--red', none: '--muted' };
let themedKey = null;
let themedHex = null;
const readThemeHex = () => {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function' || !document.documentElement) return STATUS_HEX_FALLBACK;
  const root = document.documentElement;
  const key = root.getAttribute('data-theme') || '';
  if (themedHex && key === themedKey) return themedHex;
  const cs = getComputedStyle(root);
  const out = {};
  for (const [k, name] of Object.entries(STATUS_TOKEN)) {
    const v = String(cs.getPropertyValue(name) || '').trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(v)) return STATUS_HEX_FALLBACK;   // CSS ยังไม่โหลด/ค่าไม่ใช่ hex 6 หลัก ⇒ ไม่จำ รอบหน้าอ่านใหม่
    out[k] = v;
  }
  themedKey = key;
  themedHex = out;
  return out;
};
export const STATUS_COLOR = Object.freeze(Object.defineProperties({}, Object.fromEntries(
  Object.keys(STATUS_TOKEN).map(k => [k, { enumerable: true, get: () => readThemeHex()[k] }]),
)));
export const STATUS_LABEL = { good: 'ตามเป้า', warn: 'เฉียดเป้า', bad: 'หลุดเป้า', none: 'ตัดสินไม่ได้' };
export const statusColor = (s) => STATUS_COLOR[s] || STATUS_COLOR.none;
export const statusLabel = (s) => STATUS_LABEL[s] || STATUS_LABEL.none;

/**
 * สถานะเทียบเป้า
 * @param better ทิศทางที่ดี: `'up'` (ยิ่งมากยิ่งดี เช่น OEE) · `'down'` (ยิ่งน้อยยิ่งดี เช่น ของเสีย)
 * เกณฑ์เหลือง = พลาดเป้าไม่เกิน 5% ของค่าเป้า — เลือกให้ตรงกับไฟเหลืองของ Andon ในระบบ
 * ⚠️ เป้า 0 (เช่น "อุบัติเหตุ 0 ครั้ง") ไม่มีแถบเหลือง — เกิน 0 คือแดงทันที ไม่มีครึ่งทาง
 * 🔴 ไม่มีค่า **หรือ** ไม่มีเป้า ⇒ `'none'` เสมอ (กฎข้อ 2 ด้านบน)
 */
export function statusOf(value, target, better = 'up') {
  if (value == null || Number.isNaN(Number(value))) return 'none';
  if (target == null || Number.isNaN(Number(target))) return 'none';
  const v = Number(value), t = Number(target);
  if (better === 'down') {
    if (t === 0) return v === 0 ? 'good' : 'bad';
    if (v <= t) return 'good';
    return v <= t * 1.05 ? 'warn' : 'bad';
  }
  if (v >= t) return 'good';
  return v >= t * 0.95 ? 'warn' : 'bad';
}

/**
 * สีของ "ตัวเลขบนการ์ด KPI" — ตัวช่วยที่หน้าทั่วไปควรเรียก แทนการเลือกสีเอง
 *
 * ใช้ 3 แบบ:
 *   · มีเป้า → `toneOf({ value, target, better })`            ⇒ เขียว/เหลือง/แดง ตามผลจริง
 *   · เป็น "ตัวนับสิ่งที่ค้าง" ที่ 0 = ดี → `toneOf({ value, zeroIsGood: true })`
 *     (เป้าโดยปริยายคือ 0 จึงถือว่ามีเป้า) · `over` = สีตอนไม่เป็นศูนย์ **เลือกตามผลที่เกิดจริง**:
 *       `'bad'` (ค่าเริ่มต้น) = ของกำลังพัง/ผลิตหยุดอยู่ เช่น **Downtime ค้าง**
 *       `'warn'` = เรื่องที่ต้องไปจัดการแต่สายการผลิตยังเดิน เช่น **4M รออนุมัติ · ใบซ่อมค้าง**
 *       ⚠️ อย่าใส่ `'bad'` ให้ทุกคิวที่ยังไม่ว่าง — จอที่แดงตลอดเวลาคือจอที่คนเลิกมอง
 *   · นอกนั้นทั้งหมด → **เทา** เพราะตัดสินไม่ได้ (ห้ามใส่สีให้สวย)
 *
 * @returns `'good' | 'warn' | 'bad' | 'none'`
 */
export function toneOf({ value, target = null, better = 'up', zeroIsGood = false, over = 'bad' } = {}) {
  if (zeroIsGood) {
    const t = statusOf(value, 0, 'down');
    return t === 'bad' ? over : t;
  }
  return statusOf(value, target, better);
}

/**
 * สีตัวหนังสือของตัวเลขบนการ์ด — เทาของ "ตัดสินไม่ได้" ต้องอ่านออกบนจอ TV
 * ⇒ คืน token ของธีม (`--text`) แทนเทาจางๆ เมื่อสถานะเป็น `none`
 *   (เทา `#64748b` ใช้กับ *ไฟ/จุดสถานะ* ได้ แต่ถ้าเอาไปทาตัวเลขใหญ่จะจมพื้นดำบนจอ 43 นิ้ว)
 */
/* 🎨 token ของพาเลต 5 สี (04/11 · UI §6.17) — ใช้กับ style ใหม่ทั้งหมด: `toneVar` = สีตัวอักษร/เส้นหนา ·
   `toneDim` = พื้นจาง · `toneLine` = เส้นขอบ · **ห้าม `${toneVar(s)}20` ต่อ alpha** (เป็น var() ไม่ใช่ hex) */
const TONE_VAR = { good: 'var(--green)', ok: 'var(--green)', warn: 'var(--amber)', bad: 'var(--red)', info: 'var(--blue)', none: 'var(--muted)' };
const TONE_DIM = { good: 'var(--green-dim)', ok: 'var(--green-dim)', warn: 'var(--amber-dim)', bad: 'var(--red-dim)', info: 'var(--blue-dim)', none: 'var(--bg3)' };
const TONE_LINE = { good: 'var(--green-line)', ok: 'var(--green-line)', warn: 'var(--amber-line)', bad: 'var(--red-line)', info: 'var(--blue-line)', none: 'var(--border2)' };
export const toneVar = (s) => TONE_VAR[s] || TONE_VAR.none;
export const toneDim = (s) => TONE_DIM[s] || TONE_DIM.none;
export const toneLine = (s) => TONE_LINE[s] || TONE_LINE.none;
export const toneInk = (s) => (s === 'none' ? 'var(--text)' : statusColor(s));

/** สีตัวเลข (ink) ของค่าเทียบเป้า — ไม่มีค่า = muted · ไม่มีเป้า = สีตัวหนังสือปกติ (ไม่ทาเขียว)
 *  ใช้แทน `o >= 80 ? เขียว : o >= 65 ? เหลือง : แดง` ที่เคยตายตัวอยู่หลายจอ (QC 05/10) */
export const valueInk = (value, target, better = 'up') =>
  (value == null || Number.isNaN(Number(value)) ? 'var(--muted)' : toneInk(statusOf(value, target, better)));

/** มี "เป้า" ให้เทียบจริงไหม — จอควรเขียนกำกับเมื่อไม่มี (ห้ามเงียบแล้วปล่อยให้เดาว่าเขียว = ดี) */
export const hasTarget = (target) => target != null && !Number.isNaN(Number(target));

/** 🎨 `tint(color, 'dim'|'line')` — พื้นจาง/เส้นขอบจากสีใดก็ได้ (05/11 · UI §6.17)
 *  สี token (`var(--red)` …) ต่อ alpha-hex ไม่ได้ (CSS/SVG parse พัง = ดำ) ⇒ คืน `--red-dim` / `--red-line`
 *  · token อื่น (`var(--muted)`) = พื้น/ขอบกลาง · hex จาก DB (สีประจำประเภท/แผนก) ยังต่อ alpha ได้เหมือนเดิม
 *  ใช้แทน `${c}22` / `${c}55` ทุกจุด — ด่าน `regressionGuards` ห้ามต่อ alpha บน var() ตรงๆ */
export const tint = (c, lvl = 'dim') => {
  const m = /^var\(--(green|amber|red|blue)\)$/.exec(c || '');
  if (m) return `var(--${m[1]}-${lvl === 'line' ? 'line' : 'dim'})`;
  if (/^var\(/.test(c || '')) return lvl === 'line' ? 'var(--border2)' : 'var(--bg3)';
  if (!c) return lvl === 'line' ? 'var(--border2)' : 'var(--bg3)';
  return `${c}${lvl === 'line' ? '55' : '22'}`;
};

/* ══ 🎨 สีของ "ตารางป้าย" ใน `src/utils/*` ตามธีม (24/12 · ธีมกลางขั้น 2) ══════════════════════════
   ตารางป้าย (สถานะ/ประเภท/role) เขียน hex เฉดธีมมืดไว้ ⇒ ธีมสว่างซึ่งเป็นค่าตั้งต้นอ่านไม่ออก
   `themed({ … })` ครอบตารางตอนประกาศ — hex ในโค้ดคงเดิม แต่ค่าที่อ่านได้เปลี่ยนตามธีมที่เปิดอยู่:
     · เฉดหลักของ 5 สี (`CORE_HEX`) = ค่าของ token (`--green` `--amber` `--red` `--blue` `--muted`)
     · เฉดอื่น (ม่วง/ส้ม/ฟ้าอมเขียว … ที่ใช้แยกหมวด) = โทนเดิม แต่ปรับเข้ม/อ่อนจนอ่านออกบนพื้นของธีม (4.5:1)
   · คืน **hex** เสมอ (ผู้ใช้ต่อ alpha/วาด canvas ได้เหมือนเดิม) · ไม่มี DOM (เทส) = ค่าเดิมเป๊ะ
   🔴 ห้ามครอบ: สีที่บันทึกลง DB (seed/ค่าตั้งต้นของทะเบียน) · สีใบพิมพ์/PPTX · สีเส้นกราฟ — พวกนี้ต้องไม่ขึ้นกับธีมคนเปิดจอ
   ⚠️ ค่าเป็น getter ⇒ `const c = X.a.color` ระดับโมดูลจะค้างธีมตอนโหลด — อ่านตอนวาดเสมอ */
const CORE_HEX = {
  '#22c55e': '--green', '#3dd65c': '--green',
  '#f59e0b': '--amber',
  '#ef4444': '--red', '#dc2626': '--red', '#e05252': '--red',
  '#3b82f6': '--blue', '#4d9fff': '--blue',
  '#94a3b8': '--muted', '#6b7280': '--muted', '#64748b': '--muted', '#8b8b96': '--muted', '#9ca3af': '--muted',
};
const HEX6 = /^#[0-9a-f]{6}$/i;
const toRgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toHex = (c) => `#${c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);
const lumOf = (c) => {
  const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrastOf = (a, b) => { const [x, y] = [lumOf(a), lumOf(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** ปรับ `hex` ให้อ่านออกบนพื้น `bgHex` และบนชิปพื้นจางของสีตัวเอง (`${c}22`) — โทนเดิม แค่เข้ม/อ่อนขึ้น */
export function readableOn(hex, bgHex) {
  const src = toRgb(hex), bg = toRgb(bgHex);
  const goal = lumOf(bg) > 0.18 ? [0, 0, 0] : [255, 255, 255];
  for (let t = 0; t < 1; t += 0.04) {
    const c = mix(src, goal, t);
    if (contrastOf(c, mix(bg, c, 0x22 / 255)) >= 4.5) return toHex(c);
  }
  return toHex(goal);
}

let hexCacheKey = null;
let hexCache = new Map();
/** สีของป้ายในธีมที่เปิดอยู่ จาก hex ที่เขียนในโค้ด (ค่าที่ไม่ใช่ hex 6 หลัก = คืนตามเดิม) */
export function themeHex(raw) {
  if (!HEX6.test(raw || '') || typeof document === 'undefined' || typeof getComputedStyle !== 'function' || !document.documentElement) return raw;
  const root = document.documentElement;
  const key = root.getAttribute('data-theme') || '';
  if (key !== hexCacheKey) { hexCacheKey = key; hexCache = new Map(); }
  const k = raw.toLowerCase();
  if (hexCache.has(k)) return hexCache.get(k);
  const cs = getComputedStyle(root);
  const token = (name) => String(cs.getPropertyValue(name) || '').trim().toLowerCase();
  const bg = token('--bg3');
  if (!HEX6.test(bg)) return raw;                      // CSS ยังไม่โหลด ⇒ ไม่จำ รอบหน้าอ่านใหม่
  const core = CORE_HEX[k] && token(CORE_HEX[k]);
  const out = HEX6.test(core || '') ? core : readableOn(k, bg);
  hexCache.set(k, out);
  return out;
}

/** ครอบตารางป้าย — ช่อง `color`/`c`/`top` (หรือค่าตรงของแผนที่สี) ที่เป็น hex กลายเป็น getter ตามธีม · คืนตัวเดิม */
export function themed(table) {
  for (const k of Object.keys(table)) {
    const v = table[k];
    if (typeof v === 'string' && HEX6.test(v)) {
      Object.defineProperty(table, k, { enumerable: true, configurable: true, get: () => themeHex(v), set: (n) => { Object.defineProperty(table, k, { value: n, writable: true, enumerable: true, configurable: true }); } });
    } else if (v && typeof v === 'object') themed(v);
  }
  return table;
}
