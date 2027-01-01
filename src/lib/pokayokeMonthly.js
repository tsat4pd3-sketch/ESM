/* ══ 🛡️ Poka-Yoke — กฎ "ลงผลได้เฉพาะกะนี้" + ตารางรายเดือน (pure · 2026-12-01 · ต้นแบบมาตรฐาน Daily Checker) ══
 *
 * user เคาะ 01/12 (ไล่ UX Daily Checker ทุกแท็บ): *"ห้ามย้อนวันเลย"* · *"ผู้ตรวจสแกนบัตร"* · ทำ Poka-Yoke เป็นต้นแบบก่อน
 *   · ลงผลได้เฉพาะ **วันทำงาน + กะปัจจุบัน** — จอไม่มีช่องเลือกวัน/กะ + DB trigger ปฏิเสธซ้ำ
 *     (`20261201b_pokayoke_current_shift_main.sql` — ตรรกะต้องตรงกับ `pokayokeShiftGate` ข้างล่าง)
 *   · ตารางรายเดือน = อ่านอย่างเดียว · สถานะช่องว่าง = `checkDayState()` ชุดเดียวกับ AM/LPA/BBS (ห้ามแต่งเอง)
 *
 * ไฟล์นี้ไม่แตะ supabase ⇒ เทส node ได้ · เวลาเข้ามาเป็นพารามิเตอร์ `now` เสมอ (กฎเทส "นาฬิกา +400 วัน")
 */
import { getWorkDate, getCurrentShift } from '../utils/workDate.js';
import { checkDayState, CHECK_DAY, summarizeCheckDays, ranOn } from '../utils/dailyCheckDay.js';
import { tr } from '../utils/i18n.js';

/** ผลทดสอบในช่อง "ตรวจแล้ว" — ตัวอักษรลอย (≠ สถานะวันที่เป็น chip มีกรอบ · แบบเดียวกับ AM_RESULT_META) */
export const PY_RESULT_META = {
  pass: { mark: '✓', label: 'ผ่าน (จับ NG ได้)', color: 'var(--green)' },
  fail: { mark: '✗', label: 'ไม่ผ่าน (จับ NG ไม่ได้)', color: 'var(--red)' },
};

/**
 * ลงผล/แก้ผลของ (วัน, กะ) นี้ได้ไหม — ได้เฉพาะกะที่กำลังเดินอยู่
 * @param {{ date:string, shift:'day'|'night', now?:Date }} p
 * @returns {{ ok:boolean, code:'ok'|'past'|'future'|'other_shift', text:string, cur:{date:string, shift:string} }}
 */
export function pokayokeShiftGate({ date, shift, now = new Date() } = {}) {
  const cur = { date: getWorkDate(now), shift: getCurrentShift(now) };
  if (date === cur.date && shift === cur.shift) return { ok: true, code: 'ok', text: '', cur };
  const shiftTh = (s) => (s === 'night' ? tr("กะดึก") : tr("กะเช้า"));
  const code = date < cur.date ? 'past' : date > cur.date ? 'future' : 'other_shift';
  return {
    ok: false, code, cur,
    text: `${tr("ลงผลได้เฉพาะกะปัจจุบัน (")}${shiftTh(cur.shift)} · ${cur.date}${tr(") — ใบ")} ${shiftTh(shift)} · ${date} ${tr("ปิดรับแล้ว (ห้ามลงย้อนหลัง/ล่วงหน้า)")}`,
  };
}

/** วันทั้งเดือน `'YYYY-MM'` → `['YYYY-MM-01', …]` (UTC ล้วน ไม่พึ่ง timezone เครื่อง) */
export function daysOfMonth(month) {
  const [y, m] = String(month || '').split('-').map(Number);
  if (!(y > 0 && m >= 1 && m <= 12)) return [];
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/**
 * ตารางรายเดือน: แถว = อุปกรณ์ · คอลัมน์ = วัน (กะเดียว)
 * @param {object} p
 * @param {string} p.month 'YYYY-MM' · @param {'day'|'night'} p.shift
 * @param {object[]} p.devices  อุปกรณ์ของไลน์ (รวมตัวที่ปิดใช้งานแต่มีผลในเดือนนี้ — ผู้เรียกคัดมาแล้ว)
 * @param {object[]} p.checks   pokayoke_checks ของเดือนนี้ (ทุกกะ — กรองกะในนี้)
 * @param {object|null} p.runs  ผลของ `loadRunDays` · `null`/`days:null` = ไม่รู้ว่าผลิตไหม
 * @param {((d:string)=>boolean|null)|null} p.isWorkingDay  ปฏิทินบริษัท · `null` = ยังไม่รู้ (ไม่ระบายวันหยุด)
 * @param {Date} [p.now]
 * @returns {{ days:string[], rows:{device:object, cells:{date:string, state:string, check:object|null}[], sum:object, failN:number}[], sum:object, failN:number }}
 */
export function buildPokayokeMonthly({ month, shift, devices = [], checks = [], runs = null, isWorkingDay = null, now = new Date() } = {}) {
  const days = daysOfMonth(month);
  const cur = { date: getWorkDate(now), shift: getCurrentShift(now) };
  const byKey = new Map();
  for (const c of checks || []) if (c?.shift === shift) byKey.set(`${c.device_id}|${c.check_date}`, c);

  // ยังไม่ถึงกะ / กะที่กำลังเดินอยู่ = ยังไม่ตัดสิน (ไม่นับขาด) — กะเช้าเดินก่อนกะดึกของวันเดียวกัน
  const notYet = (d) => d > cur.date || (d === cur.date && (shift === cur.shift || (shift === 'night' && cur.shift === 'day')));

  const rows = (devices || []).map((device) => {
    const cells = days.map((date) => {
      const check = byKey.get(`${device.id}|${date}`) || null;
      const wd = isWorkingDay ? isWorkingDay(date) : null;
      const state = checkDayState({
        hasResult: !!check, isFuture: notYet(date), isOff: wd === false,
        // 01/01/2027: วันก่อนขึ้นทะเบียนอุปกรณ์ = ยังไม่ต้องตรวจ (เดิมขึ้นแดง "ไม่ได้ตรวจ" ทั้งต้นเดือน)
        planned: device.created_at && date < getWorkDate(new Date(device.created_at)) ? false : null,
        ran: ranOn(runs, date, shift),
      });
      return { date, state, check };
    });
    const sum = summarizeCheckDays(cells.map(c => c.state));
    const failN = cells.filter(c => c.check?.result === 'fail').length;
    return { device, cells, sum, failN };
  });
  const sum = summarizeCheckDays(rows.flatMap(r => r.cells.map(c => c.state)));
  const failN = rows.reduce((a, r) => a + r.failN, 0);
  return { days, rows, sum, failN };
}

/** ข้อความในช่อง (จอ + Excel ใช้ตัวเดียวกัน) — ตรวจแล้ว = ✓/✗ · ช่องว่าง = mark ของสถานะวัน */
export function pokayokeCellText(cell, metaOf) {
  if (cell.state === CHECK_DAY.done) return PY_RESULT_META[cell.check?.result]?.mark || '•';
  return metaOf?.(cell.state)?.mark || '';
}

/** Excel ชีตแรก — แถวแรก = หัวตาราง (เลขฟอร์มอยู่ที่ชื่อไฟล์ ห้ามแทรกแถวบนสุด · CLAUDE.md §doc-forms) */
export function pokayokeMonthlyAoa(rep, metaOf) {
  const head = [tr("รหัส"), tr("อุปกรณ์"), tr("จุดงาน"), ...rep.days.map(d => Number(d.slice(8))), tr("ต้องตรวจ"), tr("ตรวจแล้ว"), tr("ขาด"), tr("ไม่ผ่าน"), tr("ความครบ %")];
  const body = rep.rows.map(r => [
    r.device.code || '', `${r.device.name || ''}${r.device.is_active === false ? tr(" (ปิดใช้งาน)") : ''}`, r.device.station || '',
    ...r.cells.map(c => pokayokeCellText(c, metaOf)),
    r.sum.due, r.sum.done, r.sum.missed, r.failN, r.sum.pct ?? '',
  ]);
  return [head, ...body];
}
