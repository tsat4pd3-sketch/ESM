/* ══ 🔧 แท็บย่อยของ AM ใน /daily-checker (03/12 · Daily Checker มาตรฐาน รอบ 4 · user เคาะ "รวมเป็นแท็บ AM เดียว") ══
   เดิม AM แตก 3 แท็บบน (`pm` บอร์ด+รายงาน · `amcheck` ลงผล · `amtech` งานช่าง) + 4 แท็บย่อยในบอร์ด
   ⇒ รวมเป็น `?tab=am&sub=<key>` ลำดับตามมาตรฐาน UI §6.49: ลงผล → … → ตารางรายเดือน → ตั้งค่า
   · `page` = สิทธิ์เข้าหน้าเดิมของแต่ละส่วน (piggyback · ไม่ seed คีย์ใหม่)
   · ลิงก์เก่าที่ยังลอยอยู่ (แจ้งเตือนในฐาน · edge `pm-daily-scan` · bookmark) → `amLegacyTabRedirect()`
   Pure — ไม่แตะ supabase */

export const AM_HUB_TAB = 'am';

/** ลำดับ = ลำดับบนจอ · `view` = แท็บของ <DailyPM> · `mode` = โหมดของ <PMCheckData> */
export const AM_SUBS = Object.freeze([
  { key: 'record',   label: 'ลงผลกะนี้',            page: '/pm-check', mode: 'am' },
  { key: 'tech',     label: 'งานช่าง AM',            page: '/pm-check', mode: 'amtech' },
  { key: 'status',   label: 'สถานะวันนี้',           page: '/daily-pm', view: 'status' },
  { key: 'monthly',  label: 'ตารางรายเดือน',         page: '/daily-pm', view: 'monthly' },
  { key: 'registry', label: 'ลงทะเบียนเครื่องตรวจ',   page: '/daily-pm', view: 'registry' },
  { key: 'stations', label: 'สถานี (ใบรวม)',          page: '/daily-pm', view: 'stations' },
]);

/** ลิงก์ไปแท็บย่อย AM (ต่อ query อื่นได้ เช่น `amHubLink('record', 'line=L1')`) */
export function amHubLink(sub = 'record', extra = '') {
  const q = `/daily-checker?tab=${AM_HUB_TAB}&sub=${sub}`;
  return extra ? `${q}&${String(extra).replace(/^[?&]/, '')}` : q;
}

/**
 * URL เก่าของ AM → query ใหม่ (สตริง) · ไม่ใช่ลิงก์เก่า = null
 *   `tab=amcheck` → sub=record · `tab=amtech` → sub=tech · `tab=pm` → sub เดิม (status/monthly/registry/stations) หรือ status
 *   param อื่น (line/equip/dept) คงไว้
 * @param {URLSearchParams|string} search
 */
export function amLegacyTabRedirect(search) {
  const sp = new URLSearchParams(typeof search === 'string' ? search : search?.toString?.() || '');
  const t = sp.get('tab');
  let sub = null;
  if (t === 'amcheck') sub = 'record';
  else if (t === 'amtech') sub = 'tech';
  else if (t === 'pm') {
    const old = sp.get('sub');
    sub = ['status', 'monthly', 'registry', 'stations'].includes(old) ? old : 'status';
  }
  if (!sub) return null;
  sp.set('tab', AM_HUB_TAB);
  sp.set('sub', sub);
  return sp.toString();
}
