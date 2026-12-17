/* ══ 🌐 ชั้นภาษาของ "โครงหลัก" — ปุ่มสลับ ไทย/English (2026-11-02 · คำสั่ง user) ═══════════════
   ที่มา: comment ว่า UX/UI ไม่ professional → user ให้เริ่มจาก "ทำปุ่มสลับ ไทย/Eng · แปลโครงหลักก่อน"
   (เมนู · ชื่อหมวด · ชื่อหน้า/คำอธิบายใต้หัว · แท็บ · ป้ายตัวกรอง · แถบเวลา · หน้า Home) — เนื้อในหน้ายังไทย

   ┌─ หลักออกแบบ ─────────────────────────────────────────────────────────────────────────┐
   │ 1. **ข้อความไทยในโค้ดยังเป็น "คีย์" อยู่เหมือนเดิม — ห้ามแก้ค่าในข้อมูล**                     │
   │    ชื่อหมวด ('ภาพรวม' …) ถูกใช้เป็น identity ของเมนู/สิทธิ์/`alsoIn`/`NAV_GROUP_META` ทั้งระบบ │
   │    ⇒ แปลที่ "จุดวาด" เท่านั้น: `tr(str)` คืนคำแปลถ้ามี · ไม่มี = คืนไทยเดิม (ไม่พัง ไม่เงียบ —  │
   │    จดลง `trMissing()` ให้ audit/เทสเห็น)                                                   │
   │ 2. ป้ายส่วนใหญ่มี emoji นำหน้า ('📋 รายการ MO') ⇒ แยก emoji ออกก่อนค้น แล้วประกอบกลับ       │
   │    พจนานุกรมจึงเก็บเฉพาะ "เนื้อคำ" — คีย์เดียวใช้ได้ทุกที่ไม่ว่าจะมีไอคอนอะไรนำ                 │
   │ 3. ภาษาไทย (`th`) = ทางด่วน: `tr()` คืนค่าเดิมทันที ไม่แตะพจนานุกรม ⇒ จอไทยเหมือนเดิมทุกพิกเซล │
   │ 4. ไฟล์นี้ **ไม่ import react** — เทส node ล้วนอ่านได้ · hook อยู่ `utils/useLang.js`          │
   └──────────────────────────────────────────────────────────────────────────────────────┘

   🔴 ห้ามแปลด้วยการเขียน `lang === 'en' ? 'Save' : 'บันทึก'` กระจายในหน้า — ใช้ `tr('บันทึก')` แล้วเติม
      คำใน `src/i18n/en.js` (ที่เดียว · มีด่านเทส `i18n.test.mjs` ว่าโครงหลักครบ)
   🔴 คีย์ที่ไม่ใช่ข้อความ (number/element/null) ส่งผ่านตามเดิม — ห้าม throw
   📄 docs/modules/i18n.md · UI-CONVENTIONS §6.34

   📦 พจนานุกรม (`src/i18n/en.js` ~2.5 MB) โหลด "เฉพาะคนที่เลือกอังกฤษ" (2026-12-04 · refactor รอบ C)
      เดิม import ตรง ⇒ ทุกเครื่อง (ไทย 99%) โหลด ~690 KB gzip ทุกครั้งที่เปิดแอป
      · เปิดแอปมาเป็นอังกฤษ = top-level await ข้างล่าง ⇒ **ทุกโมดูลที่ import ไฟล์นี้รอจนพจนานุกรมพร้อม**
        (ค่าที่ `tr()` ตอนโหลดโมดูลจึงได้อังกฤษเหมือนเดิม) · ไทย = ไม่โหลดเลย
      · สลับเป็นอังกฤษระหว่างใช้งาน = `loadEn()` ก่อน `setLang('en')` (ทำใน `utils/useLang.js`)
      · 🔴 โหลดไม่สำเร็จ = ไม่ทำแอปล่ม — ป้ายเป็นไทยแทน + `enLoadFailed()` ให้จอบอก (ห้ามเงียบ)
      · 🔴 ห้ามกลับไป `import EN from '../i18n/en.js'` แบบ static ในโค้ดแอป (มีด่าน `i18n-en-lazy`)
   ════════════════════════════════════════════════════════════════════════════════════════ */

export const LANG_KEY = 'esm-lang';
export const LANGS = Object.freeze(['th', 'en']);

let cur = 'th';
try {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(LANG_KEY) : null;
  if (LANGS.includes(saved)) cur = saved;
} catch { /* private mode / harness ไม่มี storage = ไทย */ }

/** ภาษาปัจจุบัน `'th' | 'en'` */
export const getLang = () => cur;

/* ── พจนานุกรมอังกฤษ (โหลดตามต้องการ) ─────────────────────────────────────────── */
let EN = null;
let enPromise = null;
let enFailed = false;

/* ── 🌐 คำแปลเสริมจากฐาน (`i18n_overrides` · Main · 16/12 · user "แปลคำ → ลงไฟล์ให้เลย") ──────────
   คำที่ AI แปล + คนตรวจแล้วกดบันทึกที่ /ai-assist → ใช้ได้ทันทีโดยไม่ต้อง deploy
   🔴 เติมเฉพาะคำที่ en.js ไม่มี (en.js ชนะเสมอ) · ไม่บล็อกการเปิดแอป: ใช้ชุดที่จำไว้ในเครื่องก่อน
      แล้วดึงชุดใหม่เบื้องหลัง (ได้ผลรอบเปิดถัดไป / หรือทันทีถ้าเป็นคนกดบันทึกเอง)
   · โหลดไม่ได้ = เหมือนไม่มีชั้นนี้ (คำนั้นกลับเป็นไทย + เข้า trMissing ตามเดิม · ไม่พัง) */
const missing = new Set();   // คำที่ขาด (ใช้โดย tr() และชั้นคำแปลเสริม)
const OVL_KEY = 'esm-i18n-ovl';
let OVL = {};
try {
  if (cur === 'en' && typeof localStorage !== 'undefined') OVL = JSON.parse(localStorage.getItem(OVL_KEY) || '{}') || {};
} catch { OVL = {}; }
/** เติมคำแปลเสริม (แทนทั้งชุดเมื่อ `replace`) + จำไว้ในเครื่อง — `src/lib/i18nOverrides.js` เป็นคนเรียก */
export function addEnEntries(map, { replace = false } = {}) {
  const clean = {};
  for (const [k, v] of Object.entries(map || {})) if (typeof k === 'string' && k && typeof v === 'string' && v.trim()) clean[k] = v;
  OVL = replace ? clean : { ...OVL, ...clean };
  for (const k of Object.keys(clean)) missing.delete(k);
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(OVL_KEY, JSON.stringify(OVL)); } catch { /* เต็ม/ปิด = ใช้แค่รอบนี้ */ }
  return Object.keys(clean).length;
}
/** จำนวนคำแปลเสริมที่ใช้อยู่ (ให้จอบอก) */
export const enOverlaySize = () => Object.keys(OVL).length;

/** โหลดพจนานุกรมอังกฤษ (ครั้งเดียว · เรียกซ้ำได้) — resolve `true` = พร้อม · `false` = โหลดไม่สำเร็จ (ไม่ throw) */
export function loadEn() {
  if (EN) return Promise.resolve(true);
  if (!enPromise) {
    enPromise = import('../i18n/en.js')
      .then((m) => {
        EN = m.default; enFailed = false;
        // คำแปลเสริมจากฐาน — เบื้องหลัง ไม่รอ (เบราว์เซอร์เท่านั้น · เทส node ไม่แตะเน็ต)
        if (typeof window !== 'undefined') import('../lib/i18nOverrides.js').then(x => x.refreshEnOverrides()).catch(() => {});
        return true;
      })
      .catch((err) => {
        enFailed = true; enPromise = null;   // รอบหน้าลองใหม่ได้
        if (typeof console !== 'undefined') console.warn('[i18n] โหลดพจนานุกรมอังกฤษไม่สำเร็จ', err);
        return false;
      });
  }
  return enPromise;
}
/** พจนานุกรมพร้อมใช้แล้วหรือยัง */
export const enReady = () => !!EN;
/** โหลดพจนานุกรมล้มครั้งล่าสุด (ป้ายอังกฤษจะเป็นไทยแทน) — ให้จอบอกผู้ใช้ */
export const enLoadFailed = () => enFailed;

// เปิดแอปมาเป็นอังกฤษ = รอพจนานุกรมก่อนโมดูลอื่นทำงาน (ไทย = ไม่รอ ไม่โหลด)
if (cur === 'en') await loadEn();

/** ตั้งภาษา (บันทึกลงเครื่อง + `<html lang>`) · ค่าที่ไม่รู้จัก = ไม่เปลี่ยน · คืนภาษาหลังตั้ง */
export function setLang(lang) {
  if (!LANGS.includes(lang)) return cur;
  cur = lang;
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* storage ปิด = จำแค่ใน session */ }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  return cur;
}

export const nextLang = (lang = cur) => (lang === 'th' ? 'en' : 'th');

/* emoji/สัญลักษณ์ + ช่องว่าง ที่นำหน้าป้าย — ตัดออกก่อนค้น แล้วคืนให้ตอนประกอบกลับ
   ครอบ: Misc Symbols/Dingbats (2600–27BF) · Arrows/Geometric (2190–21FF · 25A0–25FF · 2B00–2BFF)
   · Misc Technical (2300–23FF) · Supplementary (1F000–1FAFF) · VS16 FE0F · ZWJ 200D · regional (1F1E6–1F1FF)
   · `●` `▸` ฯลฯ อยู่ใน 25A0–25FF แล้ว */
const LEAD_RE = /^(?:[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{25A0}-\u{25FF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{1F1E6}-\u{1F1FF}]|\s)+/u;
const TRAIL_RE = /(?:\s|[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}])+$/u;


/**
 * แปลข้อความโครงหลักเป็นภาษาปัจจุบัน
 * - ไทย (`th`) → คืนค่าเดิมเป๊ะ (ทางด่วน)
 * - อังกฤษ → ค้น `src/i18n/en.js` ด้วย "เนื้อคำ" (ตัด emoji นำ/ตามออก) · เจอ = ประกอบ emoji คืน
 * - ไม่เจอ = คืนไทยเดิม + จดคีย์ลง `trMissing()` (ไม่เงียบ · ไม่พัง)
 * - ไม่ใช่สตริง (element/number/null) → ส่งผ่านตามเดิม
 */
export function tr(str, lang = cur) {
  if (lang === 'th' || typeof str !== 'string' || !str) return str;
  if (!EN) return str;   // พจนานุกรมยังไม่โหลด/โหลดล้ม = ไทยเดิม (ไม่นับว่าขาดคำ)
  const direct = EN[str];
  if (direct) return direct;
  const lead = str.match(LEAD_RE)?.[0] ?? '';
  const rest = str.slice(lead.length);
  const trail = rest.match(TRAIL_RE)?.[0] ?? '';
  const core = rest.slice(0, rest.length - trail.length);
  if (!core) return str;
  const hit = EN[core];
  if (hit) return `${lead}${hit}${trail}`;
  const ov = OVL[str] || OVL[core];
  if (ov) return OVL[str] ? ov : `${lead}${ov}${trail}`;
  // ข้อความที่ไม่มีอักษรไทยเลย (OEE · Daily Report · MO-2610-001) = ไม่ต้องแปล ไม่นับว่าขาด
  if (!/[฀-๿]/.test(core)) return str;
  missing.add(core);
  return str;
}

/** คีย์ไทยที่เคยถูกขอแปลเป็นอังกฤษแล้วไม่มีในพจนานุกรม (สะสมตั้งแต่เปิดแอป) — ให้ audit/จอ dev อ่าน */
export const trMissing = () => Array.from(missing).sort();
export const trMissingReset = () => missing.clear();
if (typeof window !== 'undefined') window.__trMissing = trMissing;   // ให้ audit/คอนโซลถามได้ว่าคำไหนยังขาด

/** หน่วย "วัน" ที่ตามหลังตัวเลข — อังกฤษผันพหูพจน์ (`30 days` · `1 day`) · ไทยคงเดิม */
/** locale สำหรับ toLocale*String ที่โชว์วันที่/เวลา — ไทย = th-TH (ปี พ.ศ.) · อังกฤษ = en-GB (ปี ค.ศ.) (คำสั่ง user 24/11 "โหมด en เป็น ค.ศ. โหมดไทยเป็น พ.ศ.") */
export const dateLocale = (lang = cur) => (lang === 'th' ? 'th-TH' : 'en-GB');

export const unitDays = (n, lang = cur) => (lang === 'th' ? 'วัน' : (Number(n) === 1 ? 'day' : 'days'));
/** หน่วย "ใบ" (ใบงาน/ใบซ่อม/ใบตรวจ) ที่ตามหลังตัวเลข — อังกฤษผันพหูพจน์ (`5 sheets` · `1 sheet`) · ไทยคงเดิม */
/** ชื่อคนพร้อมคำนำหน้า — ไทย `คุณสมชาย` · อังกฤษ = ชื่อเฉยๆ (ไม่แปล "คุณ" เป็น you) */
export const personWithHonorific = (name, lang = cur) => (lang === 'th' ? `คุณ${name}` : String(name));
export const unitSheets = (n, lang = cur) => (lang === 'th' ? 'ใบ' : (Number(n) === 1 ? 'sheet' : 'sheets'));

/** `allOf(noun)` ฝั่งอังกฤษ — `ทุก<คำนาม>` → `All <noun>` (คำนามแปลต่อผ่าน tr) */
export const allLabel = (noun, lang = cur) => (lang === 'th' ? `ทุก${noun}` : `All ${tr(noun, lang)}`);
