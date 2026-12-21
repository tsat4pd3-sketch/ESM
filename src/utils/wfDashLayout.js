/* ══ 🧱 wfDashLayout — ผัง/หน้า/ตัวกรองที่บันทึก/ธีม/มือถือ/สำเนา ของแดชบอร์ดลากวาง (เฟส B แบบ Power BI · 2026-12-17) ═══════
   user: "เริ่มเฟส B" (แผน 20 ข้อ · ข้อ 10–16) — ไฟล์นี้ pure ทั้งหมด (มีเทส) · คอมโพเนนต์ห้ามคิดผังเอง
   · ข้อ 12 ผัง 12 ช่อง: `cw` = กว้างกี่ช่องใน 12 · ของเก่ามีแต่ `w` (1–3 ของ 3 ช่อง) ⇒ `cardSpan` แปลง w×4 (ผังเดิมหน้าตาเท่าเดิม)
            `h` = สูง px (เว้น = สูงตามเนื้อหา) · กราฟในการ์ดสูงตาม `chartHOf(h)`
   · ข้อ 11 หลายหน้า: `settings.pages` [{id,name}] · การ์ดผูกหน้าด้วย `card.page` (ไม่มี/ไม่พบ = หน้าแรก) · ไม่มี pages = หน้าเดียว (ของเดิม)
   · ข้อ 10 ตัวกรอง: `settings.defaults` (ค่าตั้งต้นตอนเปิด) + `settings.bookmarks` [{id,name,params}] — params = ค่าใน URL ของ FILTER_KEYS
   · ข้อ 14 ธีม: เปลี่ยน token สีหลัก/ชุดสีกราฟของผืนการ์ด (ใช้ token ของระบบเท่านั้น — ห้ามสีดิบ · UI พาเลต 5 สี)
   · ข้อ 16 มือถือ: `settings.mobile` { order:[id], hidden:[id] } · ไม่ตั้ง = เรียงตามหน้าคอม
   · ข้อ 15 สำเนา: `copyOf` — ไม่พาการแชร์ไปด้วย (สำเนาเป็นของคนทำสำเนา ยังไม่แชร์ใคร)
   ═══════════════════════════════════════════════════════════════════════════════════════════════ */

export const GRID_COLS = 12;
export const MIN_SPAN = 2;
export const MIN_H = 120;
export const MAX_H = 1200;
export const H_STEP = 20;
/** ตัวเลือกความกว้าง (ช่องใน 12) */
export const SPAN_OPTIONS = [
  { v: 3, label: '1/4' }, { v: 4, label: '1/3' }, { v: 6, label: '1/2' }, { v: 8, label: '2/3' }, { v: 9, label: '3/4' }, { v: 12, label: 'เต็ม' },
];
/** ตัวเลือกความสูง (0 = ตามเนื้อหา) */
export const HEIGHT_OPTIONS = [0, 240, 320, 420, 560];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isInt = (v) => Number.isInteger(v);

/** กว้างกี่ช่อง (1–12) · ของเก่า w 1–3 ⇒ ×4 */
export function cardSpan(c) {
  const cw = Number(c?.cw);
  if (isInt(cw) && cw >= 1 && cw <= GRID_COLS) return cw;
  const w = Number(c?.w);
  return clamp(isInt(w) && w >= 1 ? w : 1, 1, 3) * 4;
}
/** สูง px (null = ตามเนื้อหา) */
export function cardH(c) {
  const h = Number(c?.h);
  if (!Number.isFinite(h) || h <= 0) return null;
  return clamp(Math.round(h / H_STEP) * H_STEP, MIN_H, MAX_H);
}
/** ความสูงของกราฟในการ์ดที่ตั้งความสูงไว้ (หักหัวการ์ด/หมายเหตุ) · null = ใช้ความสูงเดิมของกราฟ */
export const chartHOf = (h) => (h ? Math.max(100, h - 150) : null);
/** ตั้งความกว้าง — เก็บ w (1–3) คู่ไว้ให้โค้ด/จอเก่าที่ยังอ่าน w */
export const withSpan = (c, cw) => {
  const v = clamp(Math.round(Number(cw) || 0), MIN_SPAN, GRID_COLS);
  return { ...c, cw: v, w: clamp(Math.round(v / 4), 1, 3) };
};
export const withH = (c, h) => ({ ...c, h: h ? cardH({ h }) : null });
/** ลากมุมการ์ด: ระยะที่ลาก (px) → ความกว้าง (ช่อง) + สูง (px) ใหม่ · colW = ความกว้าง 1 ช่อง · gap = ช่องไฟ */
export function resizeTo({ span, h, dx = 0, dy = 0, colW, gap = 0 }) {
  const unit = colW + gap;
  const startPx = span * colW + (span - 1) * gap;
  const cw = unit > 0 ? clamp(Math.round((startPx + dx + gap) / unit), MIN_SPAN, GRID_COLS) : span;
  const nh = clamp(Math.round((h + dy) / H_STEP) * H_STEP, MIN_H, MAX_H);
  return { cw, h: nh };
}

/* ── การตั้งค่าแดชบอร์ด (คอลัมน์ settings) ─────────────────────────────────────────────── */
const str = (v) => (typeof v === 'string' ? v : '');
const ids = (a) => (Array.isArray(a) ? [...new Set(a.filter(x => typeof x === 'string' && x))] : []);
export const FILTER_KEYS = ['scale', 'from', 'to', 'last', 'section', 'dept', 'line', 'unit', 'scope', 'shift', 'auto', 'pg'];
const cleanParams = (p) => {
  const o = {};
  if (p && typeof p === 'object') FILTER_KEYS.forEach(k => { const v = p[k]; if (typeof v === 'string' && v !== '') o[k] = v; });
  return o;
};
/** settings ที่อ่านจากฐาน (อาจว่าง/ของเก่า/พัง) → รูปที่ใช้ได้เสมอ */
export function normSettings(s) {
  const x = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  const pages = (Array.isArray(x.pages) ? x.pages : [])
    .filter(p => p && typeof p.id === 'string' && p.id)
    .filter((p, i, a) => a.findIndex(q => q.id === p.id) === i)
    .map(p => ({ id: p.id, name: str(p.name).trim() || 'หน้า' }));
  const bookmarks = (Array.isArray(x.bookmarks) ? x.bookmarks : [])
    .filter(b => b && typeof b.id === 'string' && b.id && str(b.name).trim())
    .map(b => ({ id: b.id, name: str(b.name).trim(), params: cleanParams(b.params) }));
  const d = cleanParams(x.defaults);
  const m = x.mobile && typeof x.mobile === 'object' ? x.mobile : {};
  return {
    pages, bookmarks,
    defaults: Object.keys(d).length ? d : null,
    theme: DASH_THEMES.some(t => t.key === x.theme) ? x.theme : '',
    mobile: { order: ids(m.order), hidden: ids(m.hidden) },
  };
}
let seq = 0;
const newId = (p) => { seq += 1; return `${p}${Date.now().toString(36)}${seq}`; };

/* ── ข้อ 11 หลายหน้า ─────────────────────────────────────────────────────────────────────── */
/** หน้าที่เปิดอยู่ (ไม่พบ = หน้าแรก · ไม่มีหน้า = '') */
export const activePage = (pages = [], pg = '') => (pages.some(p => p.id === pg) ? pg : pages[0]?.id || '');
/** การ์ดนี้อยู่หน้าไหน */
export const pageOfCard = (c, pages = []) => (!pages.length ? '' : pages.some(p => p.id === c?.page) ? c.page : pages[0].id);
/** การ์ดของหน้า (ไม่มีหน้า = ทุกใบ) */
export function cardsOfPage(cards = [], pages = [], pg = '') {
  if (!pages.length) return cards;
  const cur = activePage(pages, pg);
  return cards.filter(c => pageOfCard(c, pages) === cur);
}
/** เพิ่มหน้า — ครั้งแรกสร้าง "หน้า 1" ให้การ์ดเดิม + หน้าใหม่ · คืน { settings, id } */
export function addPage(settings) {
  const s = normSettings(settings);
  const pages = s.pages.length ? [...s.pages] : [{ id: newId('pg'), name: 'หน้า 1' }];
  const id = newId('pg');
  pages.push({ id, name: `หน้า ${pages.length + 1}` });
  return { settings: { ...settings, pages }, id };
}
export function renamePage(settings, id, name) {
  const s = normSettings(settings);
  return { ...settings, pages: s.pages.map(p => (p.id === id ? { ...p, name: str(name) } : p)) };
}
/** ลบหน้า + การ์ดในหน้านั้น (ต้องเหลืออย่างน้อย 1 หน้า) · คืน { settings, cards, removed } */
export function removePage(settings, cards = [], id) {
  const s = normSettings(settings);
  if (s.pages.length <= 1 || !s.pages.some(p => p.id === id)) return { settings, cards, removed: 0 };
  const keep = cards.filter(c => pageOfCard(c, s.pages) !== id);
  const pages = s.pages.filter(p => p.id !== id);
  /* การ์ดที่ไม่ระบุหน้าเคยตกอยู่หน้าแรก — ลบหน้าแรกแล้วต้องผูกหน้าให้ชัด ไม่งั้นย้ายไปหน้าใหม่แรกเงียบๆ */
  const fixed = keep.map(c => (pages.some(p => p.id === c.page) ? c : { ...c, page: pageOfCard(c, s.pages) }));
  return { settings: { ...settings, pages }, cards: fixed, removed: cards.length - keep.length };
}
/** การ์ดใหม่ลงหน้าที่เปิดอยู่ */
export const onPage = (card, pages = [], pg = '') => (pages.length ? { ...card, page: activePage(pages, pg) } : card);

/* ── ข้อ 10 ค่าตัวกรองตั้งต้น + ชุดตัวกรองที่บันทึกไว้ ──────────────────────────────────────── */
/** ค่าตัวกรองตอนนี้จาก URLSearchParams */
export function filterParamsOf(sp) {
  const o = {};
  FILTER_KEYS.forEach(k => { const v = sp?.get?.(k); if (v) o[k] = v; });
  return o;
}
export const hasFilterParams = (sp, except = []) => FILTER_KEYS.some(k => !except.includes(k) && !!sp?.get?.(k));
/** แพตช์ URL ที่ "แทน" ตัวกรองทั้งชุด (ค่าที่ไม่มีในชุด = ล้าง) */
export const paramsPatch = (params) => Object.fromEntries(FILTER_KEYS.map(k => [k, cleanParams(params)[k] || null]));
/** ชุดตรงกับ URL ตอนนี้ไหม (ไว้โชว์ว่าเลือกชุดไหนอยู่) */
export function sameParams(a, b) {
  const x = cleanParams(a), y = cleanParams(b);
  const kx = Object.keys(x), ky = Object.keys(y);
  return kx.length === ky.length && kx.every(k => x[k] === y[k]);
}
export function addBookmark(settings, name, params) {
  const s = normSettings(settings);
  const nm = str(name).trim();
  if (!nm) return { settings, id: null };
  const id = newId('bm');
  return { settings: { ...settings, bookmarks: [...s.bookmarks, { id, name: nm, params: cleanParams(params) }] }, id };
}
export function removeBookmark(settings, id) {
  const s = normSettings(settings);
  return { ...settings, bookmarks: s.bookmarks.filter(b => b.id !== id) };
}
export function setDefaults(settings, params) {
  const p = cleanParams(params);
  return { ...settings, defaults: Object.keys(p).length ? p : null };
}
/** ข้อความสรุปชุดตัวกรอง (แสดงในแผงตั้งค่า) */
export function paramsText(params, { pages = [], shiftLabel = (k) => k, scaleLabel = (k) => k } = {}) {
  const p = cleanParams(params);
  const out = [];
  if (p.from || p.to) out.push(`${p.from || '…'} – ${p.to || '…'}`);
  else if (p.last) out.push(`ย้อนหลัง ${p.last} วัน`);
  if (p.scale) out.push(`แท่งละ${scaleLabel(p.scale)}`);
  const sc = p.line || p.unit || p.section || p.dept || p.scope;
  if (sc) out.push(sc);
  if (p.shift) out.push(shiftLabel(p.shift));
  if (p.auto) out.push(`รีเฟรชทุก ${p.auto} นาที`);
  if (p.pg) { const pg = pages.find(x => x.id === p.pg); if (pg) out.push(`หน้า ${pg.name}`); }
  return out.length ? out.join(' · ') : 'ค่าปกติ (เดือนนี้ ทุกไลน์ ทุกกะ)';
}

/* ── ข้อ 14 ธีมสี (token ของระบบเท่านั้น) ──────────────────────────────────────────────────── */
const SERIES_DEFAULT = ['var(--accent2)', 'var(--blue)', 'var(--green)', 'var(--amber)', 'var(--blue-line)', 'var(--red)'];
export const DASH_THEMES = [
  { key: '', label: 'ค่าเดิม (เขียว)', accent: null, series: SERIES_DEFAULT },
  { key: 'blue', label: 'ฟ้า', accent: ['var(--blue)', 'var(--blue-dim)'], series: ['var(--blue)', 'var(--accent2)', 'var(--green)', 'var(--amber)', 'var(--blue-line)', 'var(--red)'] },
  { key: 'orange', label: 'ส้ม', accent: ['var(--accent2)', 'var(--accent2-dim)'], series: ['var(--accent2)', 'var(--blue)', 'var(--amber)', 'var(--green)', 'var(--blue-line)', 'var(--red)'] },
  { key: 'mono', label: 'เทา', accent: ['var(--text2)', 'var(--bg3)'], series: ['var(--text2)', 'var(--blue)', 'var(--muted)', 'var(--accent2)', 'var(--blue-line)', 'var(--border2)'] },
];
/** style ของผืนการ์ด (CSS variables) · ค่าเดิม = {} */
export function themeVars(key) {
  const t = DASH_THEMES.find(x => x.key === key);
  if (!t || !t.key) return {};
  const v = {};
  if (t.accent) { v['--accent'] = t.accent[0]; v['--accent-dim'] = t.accent[1]; }
  t.series.forEach((c, i) => { v[`--dash-s${i + 1}`] = c; });
  return v;
}

/* ── ข้อ 16 จัดหน้ามือถือ ─────────────────────────────────────────────────────────────────── */
/** เรียงตามลำดับมือถือ (ใบที่ไม่อยู่ในลำดับ = ต่อท้ายตามลำดับหน้าคอม) */
export function mobileOrdered(cards = [], mobile) {
  const order = ids(mobile?.order);
  const pos = new Map(order.map((id, i) => [id, i]));
  return cards.map((c, i) => ({ c, i })).sort((a, b) => {
    const pa = pos.has(a.c.id) ? pos.get(a.c.id) : order.length + a.i;
    const pb = pos.has(b.c.id) ? pos.get(b.c.id) : order.length + b.i;
    return pa - pb;
  }).map(x => x.c);
}
/** การ์ดที่โชว์บนมือถือ (ตามลำดับ · ตัดใบที่ซ่อน) */
export const mobileCards = (cards = [], mobile) => {
  const hidden = new Set(ids(mobile?.hidden));
  return mobileOrdered(cards, mobile).filter(c => !hidden.has(c.id));
};
/** ย้ายลำดับมือถือในหน้าเดียว — คืน mobile ใหม่ (หน้าอื่นคงลำดับเดิม) */
export function mobileMove(mobile, pageCards = [], from, to) {
  const m = { order: ids(mobile?.order), hidden: ids(mobile?.hidden) };
  const list = mobileOrdered(pageCards, m).map(c => c.id);
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return m;
  const [x] = list.splice(from, 1);
  list.splice(to, 0, x);
  const inPage = new Set(list);
  return { ...m, order: [...list, ...m.order.filter(id => !inPage.has(id))] };
}
export function mobileToggleHidden(mobile, id) {
  const m = { order: ids(mobile?.order), hidden: ids(mobile?.hidden) };
  return { ...m, hidden: m.hidden.includes(id) ? m.hidden.filter(x => x !== id) : [...m.hidden, id] };
}

/* ── ข้อ 15 แชร์รายคน + ทำสำเนา ──────────────────────────────────────────────────────────── */
export const shareUsersOf = (d) => ids(d?.share_users);
/** แถวใหม่ของสำเนา (ไม่พาการแชร์/ผู้สร้างไป) */
export function copyOf(d, suffix = 'สำเนา') {
  const cards = Array.isArray(d?.cards) ? JSON.parse(JSON.stringify(d.cards)) : [];
  const settings = d?.settings && typeof d.settings === 'object' ? JSON.parse(JSON.stringify(d.settings)) : {};
  return {
    name: `${str(d?.name).trim() || 'แดชบอร์ด'} (${suffix})`,
    description: d?.description || null,
    cards, settings, share_roles: [], share_sections: [], share_users: [],
  };
}

/* ── ตัวจัดหน้าแบบหลายหน้า: ทำงานกับการ์ดของหน้าเดียว แต่เก็บในลิสต์รวม ─────────────────────────────── */
/** แทนลำดับของการ์ดชุดย่อย (หน้าเดียว) ในลิสต์รวม — ตำแหน่งของหน้าอื่นคงเดิม */
export function reorderWithin(all = [], subsetInNewOrder = []) {
  const ids = new Set(subsetInNewOrder.map(c => c.id));
  let i = 0;
  return all.map(c => (ids.has(c.id) ? subsetInNewOrder[i++] : c));
}
/** แทรกการ์ดใหม่ที่ลำดับ `at` ของหน้า (เกิน = ต่อท้ายหน้า · หน้าว่าง = ท้ายลิสต์) */
export function insertInPage(all = [], pageCards = [], at, card) {
  const a = [...all];
  if (!pageCards.length) { a.push(card); return a; }
  if (at >= pageCards.length) { const last = a.findIndex(c => c.id === pageCards[pageCards.length - 1].id); a.splice(last + 1, 0, card); return a; }
  const pos = a.findIndex(c => c.id === pageCards[Math.max(0, at)].id);
  a.splice(pos, 0, card);
  return a;
}
