/* ══ 🧩 wfDashTemplates — แม่แบบตอน "สร้างแดชบอร์ด" (2026-12-22 · user: หน้ารายการไม่ user friendly → "มีแม่แบบให้เลือกตอนสร้างใหม่") ═══
   4 ชุดตามที่ user เลือก: ภาพรวมการผลิต · งานค้าง e-Workflow · สภาพเครื่อง (เซนเซอร์) · คุณภาพ / ของเสีย
   · ทุกการ์ด = การ์ด BI (`custom`) ที่มีอยู่แล้ว ⇒ เลือกแม่แบบแล้วแก้ต่อในแผงขวาได้ทุกช่อง (ไม่มีการ์ดชนิดพิเศษ)
   · ไม่ผูกไลน์/ส่วนงาน/ใบงาน (ทุกไลน์ผลิต · ทุกใบที่เห็น) — ขอบเขตตามสิทธิ์ผู้ดูเหมือนการ์ดที่สร้างเอง
   · 🔴 เซนเซอร์: ไม่รู้ว่าโรงงานมีชนิดข้อมูลอะไร/เกณฑ์เท่าไร ⇒ เว้น `kind`/เกณฑ์ว่าง ให้คนเลือกเอง (การ์ดขึ้นบอก "ยังไม่ได้เลือกชนิดข้อมูล") ห้ามเดา
   · pure — ไม่ import supabase (มีเทส `__tests__/wfDashTemplates.test.mjs`) */
import { newCard } from './wfDash.js';
import { normalizeCustom } from './wfDashCustom.js';

/** การ์ด BI หนึ่งใบ: ค่าตั้งต้นของการ์ดใหม่ ← ตั้งค่าของแม่แบบ ← normalizeCustom (กันคีย์ที่แหล่งไม่รองรับ) */
function bi(title, cw, cfg) {
  const c = normalizeCustom({ ...newCard('custom'), title, ...cfg });
  return { ...c, cw, w: Math.min(3, Math.max(1, Math.round(cw / 4))) };
}

export const DASH_TEMPLATES = [
  {
    key: 'blank', icon: '➕', name: 'แดชบอร์ดเปล่า', hint: 'เริ่มจากหน้าว่าง แล้วลากการ์ดจากคลังเอง',
    build: () => [],
  },
  {
    key: 'prod', icon: '🏭', name: 'ภาพรวมการผลิต', hint: 'OEE รวม · OEE รายไลน์ (A/P/Q) · ยอดผลิตตามวัน · Downtime พาเรโต',
    build: () => [
      bi('OEE รวม', 4, { src: 'session', dim: 'none', measure: 'oee', chart: 'kpi' }),
      bi('OEE รายไลน์', 8, { src: 'session', dim: 'line', measure: 'oee', chart: 'table', cols: ['oee_a', 'oee_p', 'oee_q'] }),
      bi('ยอดผลิตตามวัน', 6, { src: 'session', dim: 'time', measure: 'produced', chart: 'bar' }),
      bi('Downtime พาเรโต', 6, { src: 'downtime', dim: 'dt_type', measure: 'dt_min', chart: 'pareto' }),
    ],
  },
  {
    key: 'wf', icon: '📋', name: 'งานค้าง e-Workflow', hint: 'ใบค้างตอนนี้ · ค้างที่ใคร · ค้างที่ขั้นไหน · ใบค้างนานสุด · เวลาเดินใบ',
    build: () => [
      bi('ใบค้างตอนนี้', 4, { src: 'wf_open', dim: 'none', measure: 'wf_open_n', chart: 'kpi' }),
      bi('เวลาเดินใบ (มัธยฐาน)', 4, { src: 'wf', dim: 'none', measure: 'wf_lead_med', chart: 'kpi' }),
      bi('รอนานสุด', 4, { src: 'wf_open', dim: 'none', measure: 'wf_wait_max', chart: 'kpi' }),
      bi('ค้างที่ใคร', 6, { src: 'wf_open', dim: 'wf_person', measure: 'wf_open_n', chart: 'bar', orient: 'h' }),
      bi('ค้างที่ขั้นไหน', 6, { src: 'wf_open', dim: 'wf_step', measure: 'wf_open_n', chart: 'bar', orient: 'h' }),
      bi('ใบค้างนานสุด', 12, { src: 'wf_open', dim: 'wf_doc', measure: 'wf_wait_max', chart: 'table', sort: 'desc' }),
    ],
  },
  {
    key: 'sensor', icon: '🌡️', name: 'สภาพเครื่อง (เซนเซอร์)', hint: 'เกจค่าล่าสุดรายจุด · เส้นแนวโน้ม 8 ชม. — เลือกชนิดข้อมูล + ใส่เกณฑ์เองหลังสร้าง',
    build: () => [
      bi('ค่าล่าสุดรายจุด', 12, { src: 'sensor_live', kind: '', dim: 'point', measure: 's_last', chart: 'gauge', win: '8h' }),
      bi('แนวโน้ม 8 ชม.', 12, { src: 'sensor_live', kind: '', dim: 's_time', dim2: 'point', measure: 's_avg', chart: 'line', win: '8h' }),
    ],
  },
  {
    key: 'quality', icon: '🎯', name: 'คุณภาพ / ของเสีย', hint: 'ของเสียรวม · พาเรโตประเภทของเสีย · ของเสียตามไลน์ (ซ้อน 100% ตามกะ)',
    build: () => [
      bi('ของเสียรวม', 4, { src: 'defect', dim: 'none', measure: 'ng_qty', chart: 'kpi' }),
      bi('พาเรโตประเภทของเสีย', 8, { src: 'defect', dim: 'defect_type', measure: 'ng_qty', chart: 'pareto' }),
      bi('ของเสียตามไลน์ แยกกะ', 12, { src: 'defect', dim: 'line', dim2: 'shift', measure: 'ng_qty', chart: 'bar', stack: 'pct' }),
    ],
  },
];

export const templateOf = (key) => DASH_TEMPLATES.find(t => t.key === key) || DASH_TEMPLATES[0];

/** ร่างแดชบอร์ดจากแม่แบบ — ชื่อ = ชื่อแม่แบบ (แก้ได้) · ยังไม่แชร์ใคร · ไม่บันทึกจนกด 💾 */
export function draftFromTemplate(key, emptyDraft) {
  const t = templateOf(key);
  return { ...emptyDraft, name: t.key === 'blank' ? '' : t.name, cards: t.build() };
}

/** ค้นในหน้ารายการ: ชื่อ · คำอธิบาย · ผู้สร้าง · ชื่อการ์ด (ไม่สนตัวพิมพ์ · ช่องว่างหลายคำ = ต้องเจอทุกคำ) */
export function matchDash(d, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [d?.name, d?.description, d?.created_by_name, ...(Array.isArray(d?.cards) ? d.cards.map(c => c?.title) : [])]
    .filter(Boolean).join(' ').toLowerCase();
  return words.every(w => hay.includes(w));
}
