/* 📊 ตัวนับงานค้างฝ่ายคุณภาพ — เคลมซ้ำ + สอบเทียบเครื่องมือวัด (24/12 · UI-CONVENTIONS §6.69)
   การ์ดบน Dashboard คุณภาพ กับตาราง/ปุ่มกรองในแท็บ ต้องใช้สูตรเดียวกันจากที่นี่ เลขจะได้ไม่ขัดกัน */
import { localDateStr } from './workDate.js';
import { findRepeats, sureRepeats } from './peLink.js';
import { QA_CANCELLED } from './qaDocStatus.js';

/** เคลมซ้ำ แยก 2 ระดับ — ซ้ำแน่ (ข้อความตรง) vs อาจซ้ำ (ตรงแค่กลุ่มคำ) · ห้ามยุบรวม
    `scoped` = ใบที่จะนับ · `all` = ทุกใบที่ใช้เทียบหาของเก่า · ใบยกเลิกไม่ใช่เคลมซ้ำ */
export function claimRepeatSets(scoped, all) {
  const live = all.filter(c => c.status !== QA_CANCELLED);
  const sure = new Set(), maybe = new Set();
  for (const c of scoped) {
    if (c.status === QA_CANCELLED) continue;
    const r = findRepeats(c, live);
    if (r.length) (sureRepeats(r).length ? sure : maybe).add(c.id);
  }
  return { sure, maybe };
}

/** วันครบกำหนดสอบเทียบ = สอบล่าสุด + รอบ (เดือน) · ไม่เคยสอบ = null */
export function nextCalDue(inst) {
  if (!inst.last_calibrated) return null;
  const d = new Date(inst.last_calibrated + 'T00:00:00');
  const day = d.getDate();
  d.setMonth(d.getMonth() + (inst.cal_freq_months || 12));
  if (d.getDate() !== day) d.setDate(0);   // 01/01/2027: 31 ส.ค. + 6 เดือน = สิ้น ก.พ. ไม่ใช่ล้นไป 3 มี.ค.
  return localDateStr(d);
}

/** kind: off (ส่งซ่อม/ยกเลิกใช้) · never (ยังไม่สอบเทียบ) · overdue · soon (≤30 วัน) · ok */
export function calState(inst, now = new Date()) {
  if (inst.status !== 'active') return { kind: 'off', label: inst.status === 'repair' ? 'ส่งซ่อม' : 'ยกเลิกใช้', color: '#6b7280' };
  const due = nextCalDue(inst);
  if (!due) return { kind: 'never', label: 'ยังไม่สอบเทียบ', color: 'var(--red)' };
  if (due < localDateStr(now)) return { kind: 'overdue', label: 'เกินกำหนด!', color: 'var(--red)' };
  const soon = new Date(now); soon.setDate(soon.getDate() + 30);
  if (due <= localDateStr(soon)) return { kind: 'soon', label: 'ใกล้ครบกำหนด', color: 'var(--amber)' };
  return { kind: 'ok', label: 'ปกติ', color: 'var(--green)' };
}

/** ยังไม่เคยสอบเทียบ นับรวมกับเกินกำหนด */
export const isCalOverdue = (inst) => ['never', 'overdue'].includes(calState(inst).kind);
export const isCalSoon = (inst) => calState(inst).kind === 'soon';
