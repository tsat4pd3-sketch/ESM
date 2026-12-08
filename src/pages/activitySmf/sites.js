/* ══ 🏭 Smart Factory Layout — กฎล้วนของ "จุดโปรเจคบนผัง" (act03_site) · Action (act03_action) · KPI รายเดือน (act03_site_kpi) ══
   2026-12-05 · คำสั่ง user "Layout โรงงาน มีโปรเจค OEE, TPM, VISION กดเข้าไปเป็น Dashboard ย่อย Monitor + Edit Action" · loop smf01
   ไฟล์ข้อมูล/สูตรล้วน (ไม่มี React) — ป้ายเป็นไทยล้วน แปล tr() ตอนวาด · ฟังก์ชันที่ขึ้นกับวันนี้รับ `today` เป็นพารามิเตอร์ (เทสตรึงค่า) */

export const SITE_STATUS = [
  { value: 'Plan',    label: 'วางแผน',       tone: 'muted' },
  { value: 'Install', label: 'กำลังติดตั้ง',  tone: 'amber' },
  { value: 'Running', label: 'ใช้งานจริง',    tone: 'green' },
  { value: 'Hold',    label: 'หยุดชั่วคราว',  tone: 'red' },
];
export const ACTION_STATUS = [
  { value: 'Open',   label: 'ยังไม่เริ่ม', tone: 'muted' },
  { value: 'Doing',  label: 'กำลังทำ',    tone: 'blue' },
  { value: 'Done',   label: 'เสร็จ',       tone: 'green' },
  { value: 'Cancel', label: 'ยกเลิก',      tone: 'muted' },
];
export const KPI_BETTER = [
  { value: 'up',   label: 'ยิ่งมากยิ่งดี' },
  { value: 'down', label: 'ยิ่งน้อยยิ่งดี' },
];

/* โครงการแยกด้วย "ไอคอน" ไม่ใช่สี — สีหมุดสงวนไว้บอกสถานะ (พาเลต ≤5 สี · UI-CONVENTIONS) */
export const projectIcon = (code) => ({ oee: '📈', energy: '⚡', tpm: '🔧', vision: '📷', workflow: '🔁' }[code] || '🏭');

export const toneOf = (list, v) => list.find(x => x.value === v)?.tone || 'muted';

/** Action ค้างเกินกำหนดไหม — เฉพาะงานที่ยังไม่ปิด (Open/Doing) และมีวันกำหนด · `today` = 'YYYY-MM-DD' (วันทำงาน) */
export const isOverdue = (a, today) => !!a.due_date && (a.status === 'Open' || a.status === 'Doing') && a.due_date < today;

/** สรุป Action ของจุด: นับตามสถานะ + เกินกำหนด · % เสร็จ คิดจากงานที่ไม่ยกเลิก (ไม่มีงาน = null ห้ามโชว์ 0%) */
export function actionSummary(actions, today) {
  const s = { total: 0, open: 0, doing: 0, done: 0, cancel: 0, overdue: 0, pct: null };
  for (const a of actions || []) {
    s.total += 1;
    if (a.status === 'Open') s.open += 1;
    else if (a.status === 'Doing') s.doing += 1;
    else if (a.status === 'Done') s.done += 1;
    else if (a.status === 'Cancel') s.cancel += 1;
    if (isOverdue(a, today)) s.overdue += 1;
  }
  const live = s.total - s.cancel;
  s.pct = live > 0 ? Math.round((s.done / live) * 100) : null;
  return s;
}

/** ตัดสินค่า KPI เทียบเป้า: 'good' ถึงเป้า · 'bad' ไม่ถึง · 'none' ไม่มีเป้า/ไม่มีค่า (เทา — ห้ามเดาเป็นเขียว) */
export function kpiJudge(value, target, better = 'up') {
  if (value == null || target == null || !Number.isFinite(Number(value)) || !Number.isFinite(Number(target))) return 'none';
  const v = Number(value), t = Number(target);
  return (better === 'down' ? v <= t : v >= t) ? 'good' : 'bad';
}

/** ค่า KPI ล่าสุดของจุด (เดือนมากสุดที่มีค่า) · ไม่มี = null */
export function latestKpi(rows) {
  let best = null;
  for (const r of rows || []) if (r.value != null && (!best || r.month > best.month)) best = r;
  return best;
}

/** สีหมุด: หยุดชั่วคราว = แดง · KPI ล่าสุดไม่ถึงเป้า = แดง · มี Action เกินกำหนด = เหลือง · ใช้งานจริง+ปกติ = เขียว · ที่เหลือ = ฟ้า
    คืน { tone, reason } — จอต้องเขียน reason ให้เห็น (สีอย่างเดียวห้ามเป็นเหตุผล) */
export function pinState(site, sum, kpi) {
  if (site.status === 'Hold') return { tone: 'red', reason: 'หยุดชั่วคราว' };
  const j = kpi ? kpiJudge(kpi.value, site.kpi_target, site.kpi_better) : 'none';
  if (j === 'bad') return { tone: 'red', reason: 'KPI ไม่ถึงเป้า' };
  if (sum?.overdue) return { tone: 'amber', reason: `Action เกินกำหนด ${sum.overdue}` };
  return { tone: site.status === 'Running' ? 'green' : 'blue', reason: '' };
}

/** พิกัดคลิกบนรูป → % (0–100 · ปัดทศนิยม 2) · กรอบกว้าง/สูง 0 = null */
export function pctFromClick(clientX, clientY, rect) {
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;
  const clamp = (n) => Math.max(0, Math.min(100, Math.round(n * 100) / 100));
  return { x: clamp(((clientX - rect.left) / rect.width) * 100), y: clamp(((clientY - rect.top) / rect.height) * 100) };
}

/** 'YYYY-MM' → 'YYYY-MM-01' (ผิดรูป = null) */
export const monthKey = (s) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(s || '')) ? `${s}-01` : null);

/** ตรวจฟอร์ม Action ก่อนเขียน — คืนข้อความผิด หรือ null */
export function checkAction(f) {
  if (!String(f.title || '').trim()) return 'ต้องพิมพ์หัวข้อ Action';
  if (!ACTION_STATUS.some(s => s.value === f.status)) return 'เลือกสถานะ';
  if (f.status === 'Done' && !f.done_on) return 'งานเสร็จต้องใส่วันที่เสร็จ';
  return null;
}
