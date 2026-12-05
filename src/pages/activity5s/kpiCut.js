/* ══ 📅 5S — กำหนดปิดรอบ KPI (10 ธ.ค. ทุกปี) ของ "แจ้งปัญหามาตรฐาน" + "อบรมพนักงานใหม่" (05/12 · คำสั่ง user · loop smf01) ══
   "ช่วงเวลาแก้ไขและปิด Action จากผู้ร้องเรียน จะต้องปิดภายในปี ก่อนเดือน 12 เพราะวันที่ 10 ธ.ค ของทุกปีจะสรุป KPI · อบรมพนักงานใหม่เหมือนกัน"
   ไฟล์สูตรล้วน (ไม่มี React / ไม่ยิง DB) · วันที่ = สตริง 'YYYY-MM-DD' ตามเวลาไทย · ฟังก์ชันที่ต้องรู้ "วันนี้" รับ `today` (เทสตรึงค่า)
   · กำหนดของปี Y = Y-12-10 · เรื่อง/พนักงานที่เข้ามา "หลัง" 10 ธ.ค. = นับรอบปีหน้า (`next` — ไม่เข้า % ของปีนี้ · จอเขียนบอกจำนวน)
   · สถานะ: ontime (เสร็จทันกำหนด) · late (เสร็จหลังกำหนด) · open (ยังไม่เสร็จ เหลือ > 30 วัน) · risk (ยังไม่เสร็จ เหลือ ≤ 30 วัน) · overdue (เลยกำหนดแล้วยังไม่เสร็จ)
   · ค่าเฉลี่ยวัน: ไม่มีรายการ = null (จอเขียน "-" ห้ามโชว์ 0) */

export const KPI_CUT = { month: 12, day: 10 };
export const RISK_DAYS = 30;

const bkkFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' });
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

/** เวลา ISO / วันที่ → 'YYYY-MM-DD' ตามเวลาไทย · อ่านไม่ออก/ว่าง = null */
export function bkkDay(v) {
  if (!v) return null;
  if (isDay(v)) return String(v);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : bkkFmt.format(d);
}

const pad = (n) => String(n).padStart(2, '0');
/** วันปิดรอบ KPI ของปี */
export const cutOf = (year) => `${year}-${pad(KPI_CUT.month)}-${pad(KPI_CUT.day)}`;

/** กำหนดเสร็จของรายการที่เริ่มวันที่ `day`: ไม่เกิน 10 ธ.ค. ปีนั้น = ปีนั้น · หลังจากนั้น = ปีหน้า */
export function kpiDeadline(day) {
  if (!isDay(day)) return null;
  const y = Number(day.slice(0, 4));
  return day <= cutOf(y) ? cutOf(y) : cutOf(y + 1);
}

/** จำนวนวันจาก a → b (b − a) · ข้อมูลไม่ครบ = null */
export function daysBetween(a, b) {
  if (!isDay(a) || !isDay(b)) return null;
  return Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);
}

/** ตัดสิน 1 รายการเทียบกำหนดรอบ KPI ของปี `year` */
export function judgeDue({ start, done, year, today }) {
  const deadline = kpiDeadline(start);
  if (!deadline) return { state: 'unknown', deadline: null, daysLeft: null };
  if (Number(deadline.slice(0, 4)) > year) return { state: 'next', deadline, daysLeft: null };
  if (done) return { state: done <= deadline ? 'ontime' : 'late', deadline, daysLeft: null };
  const daysLeft = daysBetween(today, deadline);
  return { state: daysLeft < 0 ? 'overdue' : daysLeft <= RISK_DAYS ? 'risk' : 'open', deadline, daysLeft };
}

const avg = (xs) => (xs.length ? Math.round((xs.reduce((s, n) => s + n, 0) / xs.length) * 10) / 10 : null);

function summarize(items, year, today) {
  const scope = items.filter(i => i.state !== 'next' && i.state !== 'unknown');
  const n = (st) => scope.filter(i => i.state === st).length;
  const ontime = n('ontime');
  const months = Array.from({ length: 12 }, (_, k) => ({ month: k + 1, total: 0, done: 0, days: [] }));
  for (const i of scope) {
    const m = Number(i.start.slice(5, 7));
    if (Number(i.start.slice(0, 4)) !== year || !months[m - 1]) continue;
    months[m - 1].total += 1;
    if (i.done) { months[m - 1].done += 1; if (i.daysToDone != null) months[m - 1].days.push(i.daysToDone); }
  }
  return {
    cut: cutOf(year),
    daysToCut: daysBetween(today, cutOf(year)),
    total: scope.length,
    done: ontime + n('late'),
    ontime, late: n('late'), open: n('open'), risk: n('risk'), overdue: n('overdue'),
    next: items.filter(i => i.state === 'next').length,
    unknown: items.filter(i => i.state === 'unknown').length,
    pctOnTime: scope.length ? Math.round((ontime / scope.length) * 1000) / 10 : null,
    avgDone: avg(scope.filter(i => i.daysToDone != null).map(i => i.daysToDone)),
    months: months.map(m => ({ month: m.month, total: m.total, done: m.done, avgDays: avg(m.days) })),
    items,
  };
}

/** แจ้งปัญหามาตรฐาน: เริ่ม = วันแจ้ง · รับเรื่อง = progress_at · เสร็จ = closed_at (สถานะ CLOSED)
 * @param {{ act_std_issue:string, status:string, reported_at:string, progress_at?:string|null, closed_at?:string|null }[]} rows */
export function stdKpi(rows, year, today) {
  const items = (rows || []).map(r => {
    const start = bkkDay(r.reported_at);
    const done = r.status === 'CLOSED' ? bkkDay(r.closed_at) : null;
    const accept = bkkDay(r.progress_at) || done;
    const j = judgeDue({ start, done, year, today });
    return { ...r, start, done, ...j, daysToAccept: accept ? daysBetween(start, accept) : null,
      daysToDone: done ? daysBetween(start, done) : null, age: done ? null : daysBetween(start, today) };
  });
  const s = summarize(items, year, today);
  const acc = items.filter(i => i.state !== 'next' && i.daysToAccept != null).map(i => i.daysToAccept);
  return { ...s, avgAccept: avg(acc), waitAccept: items.filter(i => i.state !== 'next' && i.status === 'OPEN').length };
}

/** อบรมพนักงานใหม่: กลุ่มของปี = เริ่มงานในปีนั้น (และไม่ก่อนวันเริ่มนับ `since`) · เสร็จ = วันอบรม
 * @param {{ id:any, start_date:string }[]} emps @param {Map<any,{trained_on:string}>} trained */
export function trainKpi(emps, trained, year, since, today) {
  const items = (emps || [])
    .filter(e => isDay(e.start_date) && Number(e.start_date.slice(0, 4)) === year && (!isDay(since) || e.start_date >= since))
    .map(e => {
      const start = e.start_date;
      const done = bkkDay(trained.get(e.id)?.trained_on) || null;
      const j = judgeDue({ start, done, year, today });
      return { ...e, start, done, ...j, daysToDone: done ? daysBetween(start, done) : null, age: done ? null : daysBetween(start, today) };
    });
  return summarize(items, year, today);
}

export const DUE_STATE = {
  ontime:  { label: 'ทันกำหนด',      tone: 'green' },
  late:    { label: 'เสร็จหลังกำหนด', tone: 'amber' },
  open:    { label: 'ยังไม่เสร็จ',     tone: 'blue' },
  risk:    { label: 'ใกล้กำหนด',      tone: 'amber' },
  overdue: { label: 'เลยกำหนด',      tone: 'red' },
  next:    { label: 'นับรอบปีหน้า',    tone: 'muted' },
  unknown: { label: 'ไม่มีวันที่',      tone: 'muted' },
};
