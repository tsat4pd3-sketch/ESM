/* 📝 อัพเดทแผนงานเป็นช่วงเวลา (26/12) — ข้อมูลล้วน · ตาราง act_task_update · หน้าต่าง = components/PlanUpdateModal.jsx */
import { weekCol } from './planGantt.js';

const pad = (n) => String(n).padStart(2, '0');
export const UPDATE_PHOTO_MAX = 4;
/** รหัสกิจกรรมของตารางแผน (คู่กับ act_task_table ฝั่งฐาน) */
export const planActivity = (dbTable, activity) => ({ act02_task: 'act02', act03_task: 'act03' }[dbTable] || activity || '');

/** ช่องสัปดาห์ (0–47) ที่คลิก → วันที่ตั้งต้นของอัพเดท: สัปดาห์ที่มีวันนี้/หลังวันนี้ = วันนี้ · สัปดาห์ที่ผ่านมา = วันแรกของสัปดาห์นั้น */
export function dateOfWeek(col, year, today) {
  const d = `${year}-${pad(Math.floor(col / 4) + 1)}-${pad((col % 4) * 7 + 1)}`;
  return col === weekCol(today, year) || d > today ? today : d;
}
/** จุดบน Gantt: Map(act_task → [{ col, n }]) */
export function updateMarks(list, year) {
  const m = new Map();
  for (const u of list) {
    const col = weekCol(u.on_date, year);
    if (col == null || col < 0 || col > 47) continue;
    const a = m.get(u.act_task) || m.set(u.act_task, []).get(u.act_task);
    const hit = a.find(x => x.col === col);
    if (hit) hit.n += 1; else a.push({ col, n: 1 });
  }
  return m;
}
/** อัพเดทใหม่สุดก่อน (วันที่ แล้วเวลาบันทึก) — กติกาเดียวกับ act_task_report */
export const newestFirst = (list) => [...list].sort((a, b) => String(b.on_date).localeCompare(String(a.on_date)) || String(b.created_at).localeCompare(String(a.created_at)));
/** ฉันเป็นผู้รับผิดชอบข้อนี้ = อัพเดทได้ แต่แก้/ลบแผนไม่ได้ (คู่กับ act_is_task_owner) */
export const ownsTask = (row, myCode) => !!myCode && String(row?.owner_code || '').trim().toUpperCase() === myCode;
/** สถานะที่เลือก → % ที่บันทึก · คืนข้อความ (ภาษาไทย) ถ้ายังบันทึกไม่ได้ */
export const progressOf = (status, pct) => (status === 'done' ? 100 : status === 'wait' ? 0 : Math.round(Number(pct)));
export function updateBlock({ on, status, pct, detail }, today) {
  if (!on) return 'เลือกวันที่';
  if (on > today) return 'วันที่อัพเดทต้องไม่เกินวันนี้';
  if (status === 'doing' && !(Number(pct) >= 1 && Number(pct) <= 99)) return 'ความคืบหน้าของงานที่กำลังทำ = 1–99%';
  if (!String(detail || '').trim()) return 'พิมพ์รายละเอียด';
  return null;
}
