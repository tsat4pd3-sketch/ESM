/* ══ 📅 แผนภูมิแท่งเวลา (Gantt) ของแผนงานกิจกรรม — คิดตำแหน่งแท่ง (28/11 · แบบเว็บ TSAT4 Activity "Schedule") ══
   กริดรายปี = 12 เดือน × 4 สัปดาห์ = 48 ช่อง · สัปดาห์ของเดือน = วันที่ 1–7 → 1 · 8–14 → 2 · 15–21 → 3 · 22 ขึ้นไป → 4
   · แท่งแผน = วันเริ่ม → วันจบ · แท่งทำจริง = วันเริ่ม → วันเสร็จ (เสร็จแล้ว) หรือ → วันนี้ (ยังไม่เสร็จ แต่มี % แล้ว)
   · ส่วนที่เลยวันจบของแผน = ช่วงช้า (วาดสีแดงต่อท้าย)
   · นอกปีที่ดู = ตัดที่ขอบ (from 0 / to 47) และบอก `clipL` / `clipR`
   ไฟล์ข้อมูลล้วน · ทุกฟังก์ชันรับ `today` เป็นพารามิเตอร์
   · 📐 แกน 2 แบบ (08/12 · ของกลางแผนงาน "กราฟแผนงาน = ตัวเดียวทั้งระบบ"):
       `year` (ตัวเลข) = กริดรายปี 48 สัปดาห์แบบเดิม **เป๊ะ** (กิจกรรมทุกตัว)
       `{ start, end }` = ช่วงวันใดๆ ข้ามปีได้ (NPI Tooling 21/05/69 → 19/01/70) · 1 ช่อง = 1 วัน · ตัดที่ขอบเหมือนกัน
     ทุกฟังก์ชันที่รับ `year` รับแกนช่วงวันได้ด้วย — ผู้เรียกเดิมไม่ต้องแก้ */
import { planStatus } from './planTasks.js';
import { addDaysStr } from './workDate.js';

export const WEEKS = 48;

/** ช่องสัปดาห์ (0–47) ของวันที่ YYYY-MM-DD ในปี `year` · ก่อนปี = -1 · หลังปี = 48 */
export function weekCol(date, year) {
  const [y, m, d] = String(date).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  if (y < year) return -1;
  if (y > year) return WEEKS;
  return (m - 1) * 4 + Math.min(4, Math.floor((d - 1) / 7) + 1) - 1;
}

/* ── แกนช่วงวัน ─────────────────────────────────────────────────────────────── */
const dayNo = (d) => { const [y, m, dd] = String(d || '').slice(0, 10).split('-').map(Number); return y && m && dd ? Date.UTC(y, m - 1, dd) / 86400000 : null; };
const isRange = (axis) => axis != null && typeof axis === 'object';

/** ช่วงวันเต็มเดือนที่ครอบทุกวันที่ให้มา (+ วันนี้) — `{ start: 'YYYY-MM-01', end: วันสุดท้ายของเดือน }` · ไม่มีวันเลย = null */
export function monthRange(dates, today) {
  const ds = [...(dates || []), today].filter(d => dayNo(d) != null).map(d => String(d).slice(0, 10)).sort();
  if (!ds.length) return null;
  const start = `${ds[0].slice(0, 7)}-01`;
  const [ey, em] = ds[ds.length - 1].slice(0, 7).split('-').map(Number);
  const next = em === 12 ? `${ey + 1}-01-01` : `${ey}-${String(em + 1).padStart(2, '0')}-01`;
  return { start, end: addDaysStr(next, -1) };
}

/** จำนวนช่องของแกน (ปี = 48 · ช่วงวัน = จำนวนวัน) */
export function axisCols(axis) {
  if (!isRange(axis)) return WEEKS;
  const a = dayNo(axis.start), b = dayNo(axis.end);
  return a == null || b == null || b < a ? 1 : b - a + 1;
}

/** ช่องของวันที่บนแกน · ก่อนแกน = ติดลบ · หลังแกน = ≥ จำนวนช่อง · แกะวันไม่ออก = null */
export function colOf(date, axis) {
  if (!isRange(axis)) return weekCol(date, axis);
  const d = dayNo(date), a = dayNo(axis.start);
  return d == null || a == null ? null : d - a;
}

/** เดือนบนแกน (หัวตาราง/เส้นแบ่ง): [{ y, m, from, to }] — ช่องเริ่ม/จบของเดือนนั้น (ตัดที่ขอบแกน) */
export function axisMonths(axis) {
  if (!isRange(axis)) return Array.from({ length: 12 }, (_, i) => ({ y: axis, m: i + 1, from: i * 4, to: i * 4 + 3 }));
  const cols = axisCols(axis), out = [];
  let [y, m] = String(axis.start).slice(0, 7).split('-').map(Number);
  for (let guard = 0; guard < 240; guard++) {
    const first = `${y}-${String(m).padStart(2, '0')}-01`;
    const from = Math.max(0, colOf(first, axis));
    if (from > cols - 1) break;
    const nm = m === 12 ? [y + 1, 1] : [y, m + 1];
    const to = Math.min(cols - 1, colOf(`${nm[0]}-${String(nm[1]).padStart(2, '0')}-01`, axis) - 1);
    out.push({ y, m, from, to });
    [y, m] = nm;
  }
  return out;
}

function span(from, to, axis) {
  const cols = axisCols(axis);
  const a = colOf(from, axis), b = colOf(to, axis);
  if (a == null || b == null || b < 0 || a > cols - 1) return null;   // ทั้งช่วงอยู่นอกแกนนี้
  return { from: Math.max(0, a), to: Math.min(cols - 1, b), clipL: a < 0, clipR: b > cols - 1 };
}

/** สีของสถานะ (ป้าย/จุด) — ตามคำอธิบายของเว็บเดิม */
export const STATUS_TONE = { early: 'green', done: 'green', ahead: 'blue', ontrack: 'blue', behind: 'amber', overdue: 'red', late: 'red', waiting: 'muted', none: 'muted' };
export const STATUS_LEGEND = [
  { tone: 'green', label: 'เสร็จก่อนแผน / ตามแผน' },
  { tone: 'blue',  label: 'เร็วกว่าแผน / ตามแผน (ยังไม่เสร็จ)' },
  { tone: 'amber', label: 'ช้ากว่าแผน' },
  { tone: 'red',   label: 'เลยกำหนด / เสร็จช้า' },
];

/**
 * แท่งของแถวแผนงาน 1 แถว · `axis` = ปี (ตัวเลข) หรือ `{ start, end }`
 * · แถวที่มี `actual_start` (NPI) = แท่งทำจริงเริ่มที่วันเริ่มจริง และวาดตั้งแต่เริ่มจริงแม้ % ยัง 0
 *   (กิจกรรมไม่มีคอลัมน์นี้ ⇒ พฤติกรรมเดิมเป๊ะ)
 * @returns {{ plan: {from,to,clipL,clipR}|null, actual: {from,to}|null, late: {from,to}|null, status: {code,text}, tone: string }}
 */
export function barsOf(row, axis, today) {
  const year = axis;
  const status = planStatus(row, today);
  const tone = STATUS_TONE[status.code] || 'muted';
  if (!row.start_date || !row.end_date) return { plan: null, actual: null, late: null, status, tone };
  const plan = span(row.start_date, row.end_date, year);
  const p = Number(row.progress) || 0;
  let actualEnd = null;
  if (p >= 100) actualEnd = row.done_on || row.end_date;
  else if (row.actual_start ? today >= row.actual_start : (p > 0 && today >= row.start_date)) actualEnd = today;
  const actualStart = row.actual_start || row.start_date;
  let actual = null, late = null;
  if (actualEnd && actualEnd >= actualStart) {
    const full = span(actualStart, actualEnd, year);
    if (full) {
      const endCol = colOf(row.end_date, year);
      if (actualEnd > row.end_date && endCol != null && full.to > endCol) {
        /* ส่วนเลยวันจบ = ช้า (แดง) · ส่วนก่อน = ทำจริงปกติ */
        actual = endCol >= full.from ? { from: full.from, to: Math.min(full.to, endCol) } : null;
        late = { from: Math.max(full.from, endCol + 1), to: full.to };
      } else {
        actual = { from: full.from, to: full.to };
      }
    }
  }
  return { plan, actual, late, status, tone };
}

/** ช่องของ "วันนี้" บนแกน (null = ไม่อยู่ในแกนนี้ → ไม่วาดเส้น) */
export function todayCol(today, axis) {
  const c = colOf(today, axis);
  return c != null && c >= 0 && c < axisCols(axis) ? c : null;
}
