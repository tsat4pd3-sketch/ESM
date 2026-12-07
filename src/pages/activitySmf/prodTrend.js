/* ══ 📊 จุด OEE → Summary Daily / Monthly / Summary Type (07/12 · loop smf01 · Scope of work "Smart OEE Stamping") ══
   user 07/12: "Scope of work Smart OEE Stamping … อ่านรายละเอียดเพิ่มเติม เพิ่มสร้างหน้า"
   Scope › Screen Transition › Summary: Downtime · NG · SPH · Die change · OEE แต่ละตัวมี Daily / Monthly / Summary Type
   · ไฟล์กฎล้วน — ตัวเลขรายถังมาจาก `lineBuckets()` (oeeLine.js · ค่า OEE ที่ตรึงตอนปิดกะ ถ่วงน้ำหนักแบบ obeya) · ไม่มีสูตร OEE ใหม่
   · OEE รายพาร์ท (Summary Type) = แถว Production-Summary (`computeSessionOee().byProduct`) ยุบตามพาร์ทด้วย `summaryTotals` (ตัวตั้งรวม ÷ ตัวหารรวม)
   · ถังที่ไม่มีกะ = null (ห้าม 0) */
import { addDaysStr } from '../../utils/workDate.js';
import { summaryTotals } from './prod800.js';

export const METRICS = [
  { value: 'dt', label: 'Downtime' },
  { value: 'ng', label: 'NG' },
  { value: 'sph', label: 'SPH' },
  { value: 'die', label: 'Die change' },
  { value: 'oee', label: 'OEE' },
];
export const PERIODS = [
  { value: 'day', label: 'Daily' },
  { value: 'month', label: 'Monthly' },
  { value: 'type', label: 'Summary Type' },
];
export const DAY_MAX = 62;

/** วันทุกวันในช่วง (รวมปลาย) · เกิน DAY_MAX = ตัดเหลือช่วงท้าย + cut */
export function dayKeys(from, to) {
  if (!from || !to) return { keys: [], from, to, cut: false };
  let [a, b] = from <= to ? [from, to] : [to, from];
  const minFrom = addDaysStr(b, -(DAY_MAX - 1));
  const cut = !!minFrom && a < minFrom;
  if (cut) a = minFrom;
  const keys = [];
  for (let d = a; d && d <= b && keys.length <= DAY_MAX; d = addDaysStr(d, 1)) keys.push(d);
  return { keys, from: a, to: b, cut };
}

export const monthKeys = (year) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);

/** คีย์ถังของกะตามมุมมอง · Summary Type ใช้กะ (เช้า/ดึก) เป็นแกนของ SPH/OEE รวม */
export function keyFn(period) {
  if (period === 'month') return (s) => String(s.work_date || '').slice(0, 7) || null;
  if (period === 'shift') return (s) => (s.shift === 'night' ? 'night' : 'day');
  return (s) => String(s.work_date || '').slice(0, 10) || null;
}

/** OEE รายพาร์ท — ยุบแถว Production-Summary (กะ × พาร์ท) ตามชุด MAT · เรียง OEE น้อย→มาก (ตัวที่ต้องแก้ขึ้นก่อน) */
export function oeeByPart(rows = []) {
  const m = new Map();
  for (const r of rows) {
    const k = r.mats.join('/');
    if (!m.has(k)) m.set(k, { key: k, mats: r.mats, name: r.name, pNo: r.pNo, customer: r.customer, list: [] });
    m.get(k).list.push(r);
  }
  return [...m.values()].map(g => ({ ...g, n: g.list.length, ...summaryTotals(g.list), list: undefined }))
    .sort((a, b) => (a.oee ?? 999) - (b.oee ?? 999));
}

/** นาทีหยุดของถังแยก 6 Big Loss (แท่งซ้อน) — คีย์ที่ไม่มีในถัง = 0 เฉพาะถังที่มีกะ · ถังไม่มีกะ = null ทุกช่อง */
export function lossStack(buckets = [], lossKeys = []) {
  return buckets.map(b => {
    const row = { k: b.k };
    for (const l of lossKeys) row[l] = b.v ? (b.v.dtLoss?.[l] || 0) : null;
    return row;
  });
}
