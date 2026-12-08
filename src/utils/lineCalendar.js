/**
 * 🗓️ ปฏิทินวันหยุด "รายไลน์" (2026-12-07 · คำสั่ง user · loop smf01)
 * user: "ปฏิทินวันหยุด ซึ่งบางไลน์หยุดบางไลน์ ไม่หยุด จะต้องออกแบบให้ซัพพอร์ต" · เคาะ: ทับรายไลน์ ใช้กับผลิต/OEE ก่อน
 *
 * ตาราง `line_calendar` (Main) = แถวที่ "ไลน์นี้ วันนี้ ต่างจากปฏิทินบริษัท" (`off` / `working`)
 * 🔴 จุดเดียวที่ตัดสิน "ไลน์นี้หยุดวันนี้ไหม" = `lineDayState()` — ห้ามอ่าน `line_calendar` แล้วตัดสินเองในหน้า
 *    ลำดับ: แถวของไลน์ตัวเอง → แถวของไลน์แม่ (ไล่ขึ้น) → ปฏิทินบริษัท (`isWorkingDayFrom` กฎวันทำงานชุดเดียวของโปรเจค)
 * 🔴 ไม่แตะ `company_calendar` และไม่เปลี่ยนสูตร OEE/หักพัก/ค่าแรง OT — ตอนนี้ใช้บอก "วันหยุดของไลน์" บนจอผลิต/Smart OEE
 * ไฟล์นี้ไม่ import supabaseClient ในส่วนสูตร (เทสใน node ได้) — ตัวโหลดรับ client เข้ามา
 */
import { isWorkingDayFrom } from './workingDay.js';
import { fetchAllPages } from './fetchByIds.js';

export const LINE_DAY_TYPES = { off: 'หยุด (ไลน์นี้)', working: 'ทำงาน (ไลน์นี้)' };

/** ดัชนีแถว line_calendar → Map(`${line_id}|${work_date}` → แถว) */
export function indexLineCalendar(rows = []) {
  const m = new Map();
  for (const r of rows || []) if (r?.line_id != null && r.work_date) m.set(`${r.line_id}|${String(r.work_date).slice(0, 10)}`, r);
  return m;
}

/**
 * ไลน์นี้ วันนี้ เป็นวันทำงานไหม
 * @param {{ lineName:string, date:string, index:Map, lines:object[], dayTypeMap:Map|object|null }} a
 *   lines = ทะเบียนไลน์ ({ id, name, parent_line_name }) · dayTypeMap = ปฏิทินบริษัท (Map work_date → day_type)
 * @returns {{ working: boolean|null, source: 'line'|'parent'|'company'|'unknown', row: object|null, company: boolean|null }}
 *   working null = ไม่รู้ (ปฏิทินบริษัทยังไม่โหลด และไม่มีแถวรายไลน์) — ห้ามเดา
 */
export function lineDayState({ lineName, date, index = new Map(), lines = [], dayTypeMap = null }) {
  const company = isWorkingDayFrom(dayTypeMap, date);
  const byName = new Map((lines || []).map(l => [l.name, l]));
  const seen = new Set();
  let cur = byName.get(lineName) || null;
  let depth = 0;
  while (cur && !seen.has(cur.name)) {
    seen.add(cur.name);
    const row = index.get(`${cur.id}|${date}`);
    if (row) return { working: row.day_type === 'working', source: depth ? 'parent' : 'line', row, company };
    cur = cur.parent_line_name ? byName.get(cur.parent_line_name) || null : null;
    depth += 1;
  }
  return { working: company, source: company == null ? 'unknown' : 'company', row: null, company };
}

/** วันหยุดของไลน์ในชุดวันที่ (Set ของ 'YYYY-MM-DD') — วันที่ "ไม่รู้" ไม่นับเป็นหยุด */
export function lineOffDays(dates = [], a = {}) {
  const out = new Set();
  for (const d of dates) if (lineDayState({ ...a, date: d }).working === false) out.add(d);
  return out;
}

/** โหลดแถวช่วงวันที่ · คืน { rows, error } (อ่านไม่ได้ = error ให้จอเขียนบอก ห้ามตีเป็น "ไม่มีวันหยุด") */
export async function loadLineCalendar(client, from, to) {
  const r = await fetchAllPages(() => client.from('line_calendar').select('id, line_id, work_date, day_type, note').gte('work_date', from).lte('work_date', to));
  return { rows: r.error ? [] : (r.rows || []), error: r.error ? String(r.error) : '' };
}
