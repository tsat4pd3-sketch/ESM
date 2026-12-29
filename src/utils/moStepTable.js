/* ══ 🧭 moStepTable — ใบ MO 1 ใบ อยู่คอลัมน์ไหนของตาราง Step (2026-12-29 · user เลือก "ตาราง Step") ══
   ตารางมี 7 ขั้นชุดเดียวให้ทุกทีมอ่านเทียบกันได้ ทั้งที่ฟอร์มจริงมี 2 แบบ (JIG/DIE/ผลิต 7 ขั้น · MTN 8 ขั้น ไม่มี QA):
   · ใบทีม MTN = คอลัมน์ "ตรวจคุณภาพ" ขึ้น "ไม่มี" · ลายเซ็น 3 ชั้นท้ายของ MTN รวมอยู่คอลัมน์ "ปิดใบ"
   🔴 ขั้นที่รอ = `moWaitMeta().stage` เท่านั้น ห้ามอ่าน `current_step` หรือเลขขั้น (เลขเดียวกันคนละความหมาย 2 ฟอร์ม)
   🔴 จำนวนวัน = `stageAgeOf()` ตัวเดียวกับแผงใบค้าง · ไม่รู้วัน = ไม่เขียนเลข
   ฟังก์ชันล้วน (เทส: __tests__/moStepTable.test.mjs) */
import { moWaitMeta, isMoOpen, isQaSkipped } from './mtnStepPerm.js';
import { isMtnFormRow } from './mtnMoForm.js';
import { stageAgeOf, STALE_HARD_DAYS } from './mtnStale.js';

export const MO_STEPS = Object.freeze([
  { key: 'report', label: 'แจ้งซ่อม', who: 'ผู้เปิดใบแก้' },
  { key: 'assign', label: 'จ่ายงาน', who: 'หัวหน้าช่าง' },
  { key: 'repair', label: 'ซ่อม', who: 'ช่าง' },
  { key: 'check', label: 'ตรวจหลังซ่อม', who: 'ผู้เปิด/หัวหน้าช่าง' },
  { key: 'qa', label: 'ตรวจคุณภาพ', who: 'QA' },
  { key: 'handover', label: 'รับมอบ', who: 'หัวหน้าแผนก' },
  { key: 'close', label: 'ปิดใบ', who: 'ผู้จัดการ' },
]);
export const MO_STEP_KEYS = MO_STEPS.map(s => s.key);
const QA = MO_STEP_KEYS.indexOf('qa');
const STAGE_COL = Object.freeze({
  approve_first: 'assign', assign: 'assign', service: 'repair', accept_work: 'check', qa: 'qa', handover: 'handover',
  close: 'close', mtn_head: 'close', mtn_approve: 'close', cost_mgr_close: 'close',
});
/* ใบที่เปิดอยู่แต่ไม่อยู่ในลูปขั้น */
const OFF_LOOP_COL = Object.freeze({ returned: 'report', waiting_vendor: 'repair' });

/** คีย์ขั้นที่ใบนี้รออยู่ · `null` = จบแล้ว หรือสถานะไม่รู้จัก (ห้ามเดา) */
export function moStepKeyOf(o = {}) {
  if (!isMoOpen(o)) return null;
  return STAGE_COL[moWaitMeta(o).stage] || OFF_LOOP_COL[String(o.status || '').trim()] || null;
}

/** → แถวของ <StepTable> : `at` ขั้นที่รอ (7 = ครบแล้ว · -1 = ไม่รู้) · `skip` ขั้นที่ไม่มี · `days` · `bad` เกิน 30 วัน
 *  `pr` = ปิดใบไม่ได้เพราะรอจัดซื้อ (ผู้เรียกตัดสินด้วย `moPrBlocked`) */
export function moStepRow(o = {}, { now = Date.now(), pr = false } = {}) {
  const st = String(o.status || '').trim();
  const skip = isMtnFormRow(o) || isQaSkipped(o) ? [QA] : [];
  if (st === 'closed') return { at: MO_STEPS.length, skip, days: null, bad: false, kind: 'done' };
  if (!isMoOpen(o)) {
    // ปฏิเสธ/ยกเลิก/ส่งต่อ = หยุดกลางทาง · บอกว่าหยุดหลังขั้นที่ผ่านจริง (มีเวลาซ่อมเสร็จ/รับงาน) ไม่วาดว่าครบ
    return { at: o.repair_done_at ? 3 : o.accept_at ? 2 : 1, skip, days: null, bad: false, kind: 'stop' };
  }
  const key = moStepKeyOf(o);
  if (!key) return { at: -1, skip, days: null, bad: false, kind: 'unknown' };
  const { days } = stageAgeOf(o, now);
  const kind = st === 'returned' ? 'back' : st === 'waiting_vendor' ? 'vendor' : pr ? 'pr' : 'wait';
  return { at: MO_STEP_KEYS.indexOf(key), skip, days, bad: days != null && days >= STALE_HARD_DAYS, kind };
}

/** ลำดับตั้งต้น: ขั้นต้น → ขั้นท้าย · ในขั้นเดียวกันค้างนานสุดก่อน · ใบที่จบแล้วต่อท้ายตามลำดับเดิม */
export function sortByStep(rows, rowOf) {
  const rank = (r) => (r.kind === 'done' || r.kind === 'stop' ? 99 : r.at < 0 ? 98 : r.at);
  return rows.map((o, i) => ({ o, i, r: rowOf(o) }))
    .sort((a, b) => rank(a.r) - rank(b.r) || (rank(a.r) < 98 ? (b.r.days ?? -1) - (a.r.days ?? -1) : 0) || a.i - b.i)
    .map(x => x.o);
}

/** จำนวนใบต่อขั้น (เฉพาะใบที่ยังไม่ปิด) */
export function countSteps(orders) {
  const n = Object.fromEntries(MO_STEP_KEYS.map(k => [k, 0]));
  for (const o of orders) { const k = moStepKeyOf(o); if (k) n[k] += 1; }
  return n;
}

/** ฝ่ายที่แจ้ง — ในใบก่อน · ว่าง = อ่านจากทะเบียนไลน์ · ไม่รู้ = '' */
export const orderSection = (o, sectionOfLine = {}) =>
  String(o?.dept_section || '').trim() || String(sectionOfLine[o?.line_name] || '').trim();
