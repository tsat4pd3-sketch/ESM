/* ══ 📊 wfDash — สูตรการ์ด dashboard ใบงาน e-Workflow (ชิ้น ③ · 2026-12-04) ═══════════════════════
   user: "ออกแบบ dashboard แบบ drag&drop low code" → เคาะ: การ์ดใบงาน e-Workflow ก่อน · สร้างแล้วแชร์ให้ role/ส่วนงาน ·
         จัดหน้าบนคอม ดูบนมือถือได้ · อยู่แท็บใหม่ใน /workflows
   🔴 ตัวเลขทุกการ์ดออกจากไฟล์นี้ที่เดียว (pure · มีเทส) — คอมโพเนนต์ห้ามนับ/หารเอง
   🔴 นับเฉพาะ "ใบที่ผู้ดูมีสิทธิ์เห็น" (RLS `wf_can_see`) ⇒ คนละคนดู dashboard เดียวกันได้เลขต่างกันได้ — จอต้องเขียนบอก
   🔴 ข้อมูลไม่พอ = `null` ห้ามคืน 0 (กฎความซื่อสัตย์ของจอ) · ค่าที่ไม่ได้กรอกต้องนับแยกให้เห็น ห้ามทิ้งเงียบ
   ═══════════════════════════════════════════════════════════════════════════════════════════════ */
import { WF_STATUS } from './wfFlow.js';
import { bkkDateStr } from './workDate.js';
import { bucketAxis, bucketKey, bucketLabel } from './timeRange.js';
import { CUSTOM_DEFAULT, customError, needsCustomDowntime, isProdSrc, customWfDefKeys, needsCustomFormData, needsCustomTasks, WF_OPEN_STATUSES } from './wfDashCustom.js';

/** สถานะที่ "ยังค้างอยู่" (รอคนลงมือ) */
export const OPEN_STATUSES = WF_OPEN_STATUSES;

/** คลังการ์ด — `range` = การ์ดนี้ตามช่วงเวลาที่เลือกไหม (false = "ณ ตอนนี้") · `field` = ต้องเลือกช่องในฟอร์ม */
export const DASH_CARDS = [
  { type: 'status_count', legacy: true, icon: '🧮', label: 'จำนวนใบตามสถานะ', hint: 'ใบที่เปิดในช่วงที่เลือก แยกตามสถานะ', range: true, w: 3 },
  { type: 'open_by_step', legacy: true, icon: '⏳', label: 'ค้างอยู่ที่ขั้นไหน', hint: 'ใบที่รออนุมัติตอนนี้ แยกตามขั้น', range: false, w: 1 },
  { type: 'open_by_person', legacy: true, icon: '👤', label: 'ค้างอยู่ที่ใคร', hint: 'งานที่รอแต่ละคนตอนนี้', range: false, w: 1 },
  { type: 'oldest_open', legacy: true, icon: '🐢', label: 'ใบค้างนานสุด', hint: 'ใบที่รอที่ขั้นปัจจุบันนานที่สุด', range: false, w: 1 },
  { type: 'lead_time', legacy: true, icon: '⏱️', label: 'เวลาอนุมัติ', hint: 'เปิดใบ → อนุมัติครบ (ใบที่อนุมัติครบในช่วง)', range: true, w: 1 },
  { type: 'trend', legacy: true, icon: '📈', label: 'ใบเปิดใหม่ตามช่วงเวลา', hint: 'จำนวนใบที่เปิดต่อแท่ง', range: true, w: 2 },
  { type: 'by_field', legacy: true, icon: '🔢', label: 'นับใบตามค่าในช่อง', hint: 'เช่น นับตามประเภท / ใช่-ไม่ใช่', range: true, w: 1, field: true },
  /* 🏭 07/12 user "เพิ่มการ์ด OEE รายไลน์ กับ downtime" — ข้อมูลผลิต (DR) ไม่ใช่ใบงาน · สูตร `utils/wfDashProd.js` */
  { type: 'oee_line', legacy: true, icon: '🏭', label: 'OEE รายไลน์', hint: 'OEE · A · P · Q ของกะที่ปิดแล้วในช่วง', range: true, w: 2, prod: true },
  { type: 'dt_pareto', legacy: true, icon: '⏸️', label: 'Downtime พาเรโต', hint: 'นาทีที่เครื่องหยุด เรียงมาก→น้อย', range: true, w: 2, prod: true },
  /* 🧩 10/12 user "คล้าย power bi เลือกตาราง เลือกกราฟ เลือกข้อมูล" — เฟส 1-2 · สูตร `utils/wfDashCustom.js`
     · เป็นการ์ดผลิตเฉพาะเมื่อแหล่งข้อมูลเป็นข้อมูลผลิต (isProdCard ดู `src`) · แหล่งใบงาน/เซนเซอร์/KPI โหลดแยก */
  { type: 'custom', icon: '🧩', label: 'สร้างเอง (เลือกข้อมูล · กราฟ)', hint: 'เลือกแหล่งข้อมูล · แบ่งตาม · ตัวชี้วัด/สูตร · รูปแบบกราฟ', range: true, w: 2, custom: true },
  /* 📈 07/12 user "สร้างแดชบอร์ดของ machine parameter" — ค่าเซนเซอร์ (DR sensor_readings/sensor_daily) · สูตร `utils/wfDashSensor.js` */
  { type: 'sensor_trend', legacy: true, icon: '🌡️', label: 'Machine Parameter', hint: 'ค่าเซนเซอร์เครื่องจักร (อุณหภูมิ/สั่น) · ค่าล่าสุด + แนวโน้ม', range: false, w: 3, sensor: true },
  /* 📝 17/12 เฟส B ข้อ 13 (user "เริ่มเฟส B") — การ์ดตกแต่ง ไม่มีข้อมูล ไม่โหลดอะไร · ไอคอนวาดผ่าน <Icon glyph> */
  { type: 'text', icon: '📝', label: 'ข้อความ', hint: 'หัวข้อ · คำอธิบาย · หมายเหตุบนหน้า', range: false, w: 3, deco: true },
  { type: 'image', icon: '🖼', label: 'รูป / โลโก้', hint: 'อัปโหลดรูปหรือโลโก้ (ย่อให้เอง)', range: false, w: 1, deco: true },
];
/** การ์ดตกแต่ง (ข้อความ/รูป) — ไม่มีข้อมูล ไม่นับใบ */
export const isDecoCard = (c) => !!cardMeta(c?.type)?.deco;
export const TEXT_SIZES = [{ key: 's', label: 'เล็ก', px: 13 }, { key: 'm', label: 'กลาง', px: 16 }, { key: 'l', label: 'ใหญ่', px: 22 }];
export const IMAGE_FITS = [{ key: 'contain', label: 'เห็นทั้งรูป' }, { key: 'cover', label: 'เต็มกรอบ' }];
/** การ์ดข้อมูลผลิต (ไม่ใช้ใบงาน e-Workflow) */
export const isProdCard = (c) => (c?.type === 'custom' ? isProdSrc(c.src) : !!cardMeta(c?.type)?.prod);
/** การ์ดค่าเซนเซอร์เครื่องจักร (ไม่ใช้ใบงาน · ไม่ใช่รายงานผลิต) */
export const isSensorCard = (c) => !!cardMeta(c?.type)?.sensor;
/** การ์ดที่ไม่ได้นับใบงาน e-Workflow */
export const isDataCard = (c) => isProdCard(c) || isSensorCard(c) || c?.type === 'custom' || isDecoCard(c);
export const cardMeta = (type) => DASH_CARDS.find(c => c.type === type) || null;
/* 🧩 22/12 user "คลังการ์ด…เอา BI แบบเดียว แล้ว user อยากได้อะไรให้ไปเลือกเองในด้านขวา" → "เติม BI ก่อนแล้วค่อยตัด"
   การ์ดสำเร็จรูปเดิม (`legacy`) ออกจากคลังแล้ว — ทุกตัวทำได้ด้วยการ์ด BI (`custom`) · เทียบสูตรใน `__tests__/wfDashBiReplace.test.mjs`
   🔴 ห้ามลบ entry ออกจาก DASH_CARDS — แดชบอร์ดที่บันทึกไว้ยังวาด/แก้การ์ดเดิมได้ (แค่สร้างใหม่ไม่ได้) */
export const LIBRARY_CARDS = DASH_CARDS.filter(c => !c.legacy);
export const isLegacyCard = (c) => !!cardMeta(c?.type)?.legacy;
/* 📋 17/12 หน้าแรกของแดชบอร์ด = รายการ — ไม่มี ?dash ⇒ ไม่เปิดอันแรกให้เอง (ผู้ใช้เลือกจากรายการ)
   autoFirst = แท็บค่าเซนเซอร์ (PM) ยังเปิดอันแรกเหมือนเดิม · ?dash ที่ไม่พบ/ไม่ได้แชร์ = null (ขึ้นข้อความไม่พบ) */
export function pickDash(rows = [], dashId = '', { autoFirst = false } = {}) {
  if (dashId) return rows.find(d => d.id === dashId) || null;
  return autoFirst ? rows[0] || null : null;
}
export const DASH_FIELD_TYPES = ['select', 'yesno'];

let seq = 0;
/** การ์ดใหม่จากคลัง · `def` = key ใบงาน ('' = ทุกใบที่เห็น) */
export function newCard(type, { def = '', field = '' } = {}) {
  const m = cardMeta(type);
  if (!m) return null;
  seq += 1;
  const base = { id: `c${Date.now().toString(36)}${seq}`, type, def: (m.prod || m.sensor || m.custom || m.deco) ? '' : def, field: m.field ? field : '', w: m.w, title: '' };
  if (m.prod || m.custom) Object.assign(base, { sec: '', line: '', lines: [] });   // ขอบเขตไลน์ ('' / [] = ทุกไลน์ผลิต)
  if (type === 'dt_pareto') base.dtCat = 'all';
  if (type === 'custom') Object.assign(base, CUSTOM_DEFAULT);
  if (m.sensor) Object.assign(base, { kind: '', points: [], win: '8h', chart: 'line', warnHi: '', limHi: '', limLo: '', gMax: '' });   // points [] = ทุกจุดของชนิดนั้น
  if (type === 'text') Object.assign(base, { text: '', size: 'm', align: 'left' });
  if (type === 'image') Object.assign(base, { src: '', fit: 'contain', caption: '' });
  return base;
}

/* ── ข้อมูลเข้า ─────────────────────────────────────────────────────────────────────────── */
/** ช่องที่ใช้กับการ์ด by_field ได้ของเวอร์ชันนั้น */
export function dashFieldsOf(version) {
  return (version?.form_schema?.fields || []).filter(f => DASH_FIELD_TYPES.includes(f.type));
}
/** ค่าที่เป็นไปได้ของช่อง (เรียงตามแบบฟอร์ม) */
export function fieldValues(field) {
  if (field?.type === 'yesno') return [{ value: 'yes', label: 'ใช่' }, { value: 'no', label: 'ไม่ใช่' }];
  if (field?.type === 'select') return (field.options || []).filter(o => String(o ?? '').trim() !== '').map(o => ({ value: String(o), label: String(o) }));
  return [];
}

/** ข้อผิดของการ์ด (null = ใช้ได้) · defs = แถว wf_defs · versionOf(defKey) = เวอร์ชันปัจจุบัน */
export function cardError(card, defs = [], versionOf = () => null) {
  const m = cardMeta(card?.type);
  if (!m) return 'การ์ดชนิดนี้ไม่รู้จัก';
  if (card.type === 'custom') return customError(card, { fieldsOf: (k) => dashFieldsOf(versionOf(k)) });
  if (m.prod || m.deco) return null;
  if (m.sensor) return card.kind ? null : 'ยังไม่ได้เลือกชนิดข้อมูล (เช่น อุณหภูมิ / สั่น)';
  if (card.def && !defs.some(d => d.key === card.def)) return 'ไม่พบใบงานที่เลือก (อาจถูกลบ/เลิกใช้)';
  if (m.field) {
    if (!card.def) return 'ต้องเลือกใบงานก่อน (ช่องในฟอร์มแต่ละใบไม่เหมือนกัน)';
    if (!card.field) return 'ยังไม่ได้เลือกช่อง';
    const f = dashFieldsOf(versionOf(card.def)).find(x => x.key === card.field);
    if (!f) return 'ช่องที่เลือกไม่มีในฟอร์มเวอร์ชันปัจจุบันแล้ว';
  }
  return null;
}

/** การ์ดชุดนี้ต้องใช้ใบงานไหน (null = ทุกใบที่เห็น) · ใช้จำกัดคิวรี */
export function defKeysNeeded(cards = []) {
  const wf = cards.filter(c => !isDataCard(c));
  const own = !wf.length ? [] : wf.some(c => !c.def) ? null : wf.map(c => c.def);   // ไม่มีการ์ดใบงาน = ไม่ต้องโหลดใบเลย
  const cus = customWfDefKeys(cards);                                                // 🧩 การ์ดสร้างเองแหล่ง "ใบงาน"
  if (own === null || cus === null) return null;
  return [...new Set([...own, ...cus])];
}
export const needsProd = (cards = []) => cards.some(isProdCard);
export const needsDowntime = (cards = []) => cards.some(c => c.type === 'dt_pareto') || needsCustomDowntime(cards);
export const needsData = (cards = []) => cards.some(c => c.type === 'by_field') || needsCustomFormData(cards);
export const needsTasks = (cards = []) => cards.some(c => c.type === 'open_by_person') || needsCustomTasks(cards);

/* ── ตัวกรอง ────────────────────────────────────────────────────────────────────────────── */
const dayOf = (ts) => { const ms = Date.parse(ts); return Number.isFinite(ms) ? bkkDateStr(ms) : null; };
const inRange = (ts, from, to) => { const d = dayOf(ts); return !!d && d >= from && d <= to; };

/** ใบของการ์ดนี้ (ตามใบงานที่เลือก) · defIdOf(key) → id */
export function rowsForCard(card, rows = [], defIdOf = () => null) {
  if (!card?.def) return rows;
  const id = defIdOf(card.def);
  return id ? rows.filter(r => r.def_id === id) : [];
}

/* ── สูตรรายการ์ด ───────────────────────────────────────────────────────────────────────── */
/** 🧮 ใบที่เปิดในช่วง แยกสถานะ (ลำดับตาม WF_STATUS) */
export function statusCounts(rows, { from, to }) {
  const inR = rows.filter(r => inRange(r.created_at, from, to));
  const by = {};
  for (const r of inR) by[r.status] = (by[r.status] || 0) + 1;
  const order = [...Object.keys(WF_STATUS), ...Object.keys(by).filter(k => !WF_STATUS[k])];
  return { total: inR.length, items: order.filter(k => by[k]).map(k => ({ status: k, n: by[k] })) };
}

/** ⏳ ใบที่รออนุมัติตอนนี้ แยกตามขั้น · stepLabel(row) = ชื่อขั้น · returned = รอผู้เปิดใบแก้ */
export function openByStep(rows, stepLabel = () => null, { withDef = false, defName = () => '' } = {}) {
  const by = new Map();
  for (const r of rows) {
    if (!OPEN_STATUSES.includes(r.status)) continue;
    const base = r.status === 'returned' ? 'ส่งกลับให้ผู้เปิดใบแก้'
      : (stepLabel(r) || (Number.isInteger(r.current_step) ? `ขั้นที่ ${r.current_step + 1}` : 'ไม่ทราบขั้น'));
    const label = withDef ? `${defName(r.def_id) || '?'} · ${base}` : base;
    by.set(label, (by.get(label) || 0) + 1);
  }
  const items = [...by].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'th'));
  return { total: items.reduce((s, x) => s + x.n, 0), items };
}

/** 👤 งานเปิดที่รอแต่ละคน · tasks = wf_tasks สถานะ open ของใบที่ค้าง · 1 ใบอาจรอหลายคน (ใครกดก่อนก็ได้) */
export function openByPerson(tasks = [], openIds = new Set(), nameOf = () => null) {
  const by = new Map();
  const forms = new Set();
  for (const t of tasks) {
    if (t.status !== 'open' || !openIds.has(t.instance_id)) continue;
    forms.add(t.instance_id);
    const k = t.assignee_id || '?';
    by.set(k, (by.get(k) || 0) + 1);
  }
  const items = [...by].map(([id, n]) => ({ id, label: nameOf(id) || 'ไม่ทราบชื่อ', n }))
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'th'));
  return { forms: forms.size, items };
}

/** 🐢 ใบค้างนานสุด — วันที่รอที่ขั้นปัจจุบัน (นับจาก updated_at = ครั้งล่าสุดที่ใบขยับขั้น) */
export function oldestOpen(rows, now, n = 5) {
  const t = now instanceof Date ? now.getTime() : Number(now);
  const out = rows.filter(r => OPEN_STATUSES.includes(r.status))
    .map(r => { const ms = Date.parse(r.updated_at || r.created_at); return { row: r, days: Number.isFinite(ms) ? Math.max(0, (t - ms) / 864e5) : null }; })
    .filter(x => x.days != null)
    .sort((a, b) => b.days - a.days);
  return { total: out.length, items: out.slice(0, n) };
}

/** ⏱️ เวลาเปิดใบ → อนุมัติครบ (ชั่วโมง) ของใบที่อนุมัติครบในช่วง · ไม่มีใบ = null */
export function leadTime(rows, { from, to }) {
  const hrs = rows.filter(r => r.status === 'approved' && r.closed_at && inRange(r.closed_at, from, to))
    .map(r => (Date.parse(r.closed_at) - Date.parse(r.created_at)) / 36e5)
    .filter(h => Number.isFinite(h) && h >= 0)
    .sort((a, b) => a - b);
  if (!hrs.length) return null;
  const mid = Math.floor(hrs.length / 2);
  const median = hrs.length % 2 ? hrs[mid] : (hrs[mid - 1] + hrs[mid]) / 2;
  return { n: hrs.length, median, avg: hrs.reduce((s, h) => s + h, 0) / hrs.length, max: hrs[hrs.length - 1] };
}
/** ชั่วโมง → ข้อความอ่านง่าย */
export function fmtHours(h) {
  if (h == null || !Number.isFinite(h)) return '—';
  if (h < 1) return `${Math.round(h * 60)} นาที`;
  if (h < 48) return `${h.toFixed(h < 10 ? 1 : 0)} ชม.`;
  return `${(h / 24).toFixed(1)} วัน`;
}

/** 📈 ใบเปิดใหม่ต่อแท่ง (แกนเต็มรวมแท่งว่าง · ตามกฎ timeRange) · scale รายชั่วโมงไม่รองรับ (คืน null) */
export function trendBuckets(rows, { from, to, scale }) {
  if (scale === 'hour') return null;
  const axis = bucketAxis(from, to, scale);
  if (!axis?.length) return null;
  const by = {};
  for (const r of rows) {
    if (!inRange(r.created_at, from, to)) continue;
    const k = bucketKey(dayOf(r.created_at), scale);
    if (k != null) by[k] = (by[k] || 0) + 1;
  }
  return axis.map(k => ({ key: k, label: bucketLabel(k, scale), n: by[k] || 0 }));
}

/** 🔢 ใบที่เปิดในช่วง นับตามค่าในช่อง · ค่าที่ไม่ได้กรอก/ไม่อยู่ในตัวเลือก นับแยก (ห้ามทิ้ง) */
export function byField(rows, field, { from, to }) {
  if (!field) return null;
  const vals = fieldValues(field);
  const known = new Map(vals.map(v => [v.value, 0]));
  let blank = 0; const other = new Map();
  let total = 0;
  for (const r of rows) {
    if (!inRange(r.created_at, from, to)) continue;
    total += 1;
    const raw = r.data?.[field.key];
    const v = raw == null ? '' : String(raw).trim();
    if (!v) blank += 1;
    else if (known.has(v)) known.set(v, known.get(v) + 1);
    else other.set(v, (other.get(v) || 0) + 1);
  }
  const items = [
    ...vals.map(v => ({ label: v.label, n: known.get(v.value) })),
    ...[...other].map(([v, n]) => ({ label: v, n, stale: true })),
  ];
  return { total, blank, items };
}
