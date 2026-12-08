/* ══ 🔍 LPA — "ลงผล/แก้ผลวันนี้ได้ไหม" ตามชั้นผู้ตรวจ (pure · 2026-12-02 · Daily Checker มาตรฐาน รอบ 2) ══
 *
 * user เคาะ 02/12 (หลังวัดข้อมูลจริง: ใบ Supervisor 63% ลงช้ากว่าวันตรวจ):
 *   · **Leader (รายวัน) = ลงได้เฉพาะกะปัจจุบัน** — แบบเดียวกับ Poka-Yoke
 *   · **Supervisor / Manager / GM = ย้อนได้ภายในรอบของตัวเอง** (สัปดาห์ 1-7/8-14/15-21/22+ · เดือน · ไตรมาส)
 *     ห้ามล่วงหน้า · ใบที่ลงย้อน = ติดป้าย "ลงย้อนหลัง" (คิดจาก created_at > audit_date ตอนแสดง)
 *   · รอบ = `lpaPeriodRange()` (`utils/lpaPlanStatus.js`) ตัวเดียวกับสถานะแผน/รายงาน — **ห้ามเขียนชุดที่ 2**
 *   · ฝั่ง DB: trigger `trg_lpa_audits_period` (migration 20261202_lpa_audit_period_main.sql) — ตรรกะต้องตรงกัน
 *
 * เวลาเข้าเป็นพารามิเตอร์ `now` เสมอ (กฎเทส "นาฬิกา +400 วัน")
 */
import { getWorkDate, getCurrentShift } from '../utils/workDate.js';
import { lpaPeriodRange } from '../utils/lpaPlanStatus.js';

const SHIFT_TH = { day: 'กะเช้า', night: 'กะดึก' };

/**
 * @param {{ layer:string, date:string, shift:'day'|'night', now?:Date }} p
 * @returns {{ ok:boolean, code:'ok'|'future'|'past_period'|'other_shift'|'bad_input', text:string,
 *             backdated:boolean, minDate:string|null, maxDate:string, cur:{date:string, shift:string} }}
 *   minDate/maxDate = ช่วงที่ช่องวันที่เลือกได้ (ให้จอตั้ง min/max)
 */
export function lpaAuditGate({ layer, date, shift, now = new Date() } = {}) {
  const cur = { date: getWorkDate(now), shift: getCurrentShift(now) };
  const range = lpaPeriodRange(layer, cur.date);
  if (!range) return { ok: false, code: 'bad_input', text: 'ไม่รู้จักชั้นผู้ตรวจนี้', backdated: false, minDate: null, maxDate: cur.date, cur };
  const minDate = range[0], maxDate = cur.date;
  const base = { minDate, maxDate, cur };

  if (layer === 'leader') {
    if (date === cur.date && shift === cur.shift) return { ok: true, code: 'ok', text: '', backdated: false, ...base };
    return { ok: false, code: date === cur.date ? 'other_shift' : date > cur.date ? 'future' : 'past_period', backdated: false, ...base,
      text: `Leader ลงผลได้เฉพาะกะปัจจุบัน (${SHIFT_TH[cur.shift]} · ${cur.date}) — ห้ามลงย้อนหลัง/ล่วงหน้า` };
  }
  if (!date || date > maxDate) return { ok: false, code: 'future', backdated: false, ...base, text: `ห้ามลงผลล่วงหน้า — ลงได้ถึง ${maxDate}` };
  if (date < minDate) return { ok: false, code: 'past_period', backdated: false, ...base,
    text: `รอบของชั้นนี้ปิดแล้ว — ลงย้อนได้เฉพาะในรอบปัจจุบัน (${minDate} ถึง ${maxDate})` };
  return { ok: true, code: 'ok', text: '', backdated: date < cur.date, ...base };
}

/** ใบนี้ "ลงย้อนหลัง" ไหม — บันทึกครั้งแรกเกินวันตรวจ (วันทำงานของ created_at > audit_date) */
export function lpaIsBackdated(audit) {
  if (!audit?.created_at || !audit?.audit_date) return false;
  return getWorkDate(new Date(audit.created_at)) > audit.audit_date;
}
