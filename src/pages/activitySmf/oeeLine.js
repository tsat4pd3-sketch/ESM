/* ══ 📈 Smart Factory → จุดโปรเจค OEE รายไลน์ — 5 ตัวชี้วัดของบริษัท + OEE (06/12 · คำสั่ง user · loop smf01) ══
   "oee ที่สร้างหน้า คือ เอา PD1 ก่อน · 1 ไลน์ Stamping 800Ton เครื่องจักร 5 โรบอท 7 รองรับงาน 99 รายการ
    · ในบริษัทวัดค่าคือ Man Power, SPH, Downtime, Quality, SMED"
   user เคาะนิยาม (06/12): SPH = Stroke/ชม. · Man Power = คนจริงเทียบมาตรฐาน + ชิ้น/คน-ชม. · SMED = นาที/ครั้ง

   ไฟล์สูตรล้วน (ไม่มี React · ไม่ยิง DB) — ตัวโหลดอยู่ `useOeeLine.js` · จอ `oeeLinePanel.jsx`
   🔴 ข้อมูลมาจากรายงานผลิตจริง (DR) + เช็คชื่อ (Main) — **ห้ามมีช่องกรอกตัวเลขชุดที่ 2**
   🔴 สูตรพื้นฐานยืมของกลาง ห้ามเขียนใหม่: ยอดผลิต `sessionTotalCount` · PPM `ppmOf` · ยุบงานคู่ `collapsePairShots`
   🔴 % ทุกตัวถ่วงน้ำหนักแบบเดียวกับ obeya_year_rollup/obeyaYear.js (ห้ามเฉลี่ย % ตรงๆ):
        OEE·A ถ่วง shift_min · P ถ่วงเวลาเดิน (shift_min × A) · Q ถ่วงยอดผลิต
   · เดือนไม่มีข้อมูล = null (ห้าม 0) · ตัวหาร 0 = null
   · Downtime = นาทีหยุดเต็ม `duration_min` (คำถาม "เครื่องหยุดกี่นาที" — ไม่ใช่ฐานเวลา %A)
   · SMED = แถว downtime ที่ประเภทอยู่กลุ่ม `six_big_loss = 'setup'` (ทะเบียนประเภท downtime · ห้ามจับชื่อ)
   · Man Power = คนที่เช็คชื่อ "มา" ที่จุดงานของไลน์ (assigned_line ∈ workstations ของไลน์) ต่อกะที่เปิดผลิต */
import { collapsePairShots } from '../../utils/pairTotals.js';
import { defectQtyAll, ppmOf, sessionTotalCount } from '../../utils/oee.js';

export const SMED_LOSS = 'setup';
const num = (x) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
const r1 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10);
const div = (a, b) => (b > 0 ? a / b : null);
export const monthOf = (d) => String(d || '').slice(0, 7);
export const shiftKey = (date, shift) => `${String(date).slice(0, 10)}|${shift === 'night' ? 'night' : 'day'}`;

const seed = () => ({
  shifts: 0, wload: 0, oeeW: 0, aLoad: 0, aW: 0, wrun: 0, pW: 0, wprod: 0, qW: 0,
  runMin: 0, strokes: 0, good: 0, ng: 0, produced: 0,
  dtMin: 0, dtN: 0, dtLoss: {}, smedMin: 0, smedN: 0, smedMax: null,
  mpShifts: 0, mpPeople: 0, mpStd: 0, manMin: 0, mpGood: 0,
});

function addSession(acc, s, strokes, people, std) {
  const sm = num(s.shift_min);
  acc.shifts += 1;
  if (s.oee != null) { acc.wload += sm; acc.oeeW += num(s.oee) * sm; }
  if (s.oee_a != null) {
    acc.aLoad += sm; acc.aW += num(s.oee_a) * sm;
    const run = (sm * num(s.oee_a)) / 100;
    acc.runMin += run;                    // SPH: เวลาเดิน = เวลากะ × %A (เฉพาะกะที่รู้ %A)
    acc.strokes += strokes;
  }
  if (s.oee_p != null) { const run = (sm * (s.oee_a != null ? num(s.oee_a) : 100)) / 100; acc.wrun += run; acc.pW += num(s.oee_p) * run; }
  const prod = sessionTotalCount(s);
  if (s.oee_q != null) { acc.wprod += prod; acc.qW += num(s.oee_q) * prod; }
  acc.good += num(s.actual_qty); acc.ng += num(s.qty_ng); acc.produced += prod;
  if (people != null) {
    acc.mpShifts += 1; acc.mpPeople += people; acc.mpStd += std;
    acc.manMin += people * sm; acc.mpGood += num(s.actual_qty);
  }
}

function finish(acc) {
  if (!acc.shifts) return null;
  return {
    shifts: acc.shifts,
    oee: r1(div(acc.oeeW, acc.wload)), a: r1(div(acc.aW, acc.aLoad)), p: r1(div(acc.pW, acc.wrun)), q: r1(div(acc.qW, acc.wprod)),
    strokes: acc.strokes, runHr: r1(acc.runMin / 60), sph: r1(div(acc.strokes, acc.runMin / 60)),
    loadHr: r1(acc.aLoad / 60), sphGross: r1(div(acc.strokes, acc.aLoad / 60)),   // Gross = จังหวะ ÷ ชม.เวลากะ · Net (sph) = ÷ ชม.เดินจริง
    good: acc.good, ng: acc.ng, produced: acc.produced, ppm: ppmOf(acc.ng, acc.good),
    dtMin: Math.round(acc.dtMin), dtN: acc.dtN, dtLoss: Object.fromEntries(Object.entries(acc.dtLoss).map(([k, v]) => [k, Math.round(v)])), dtPerShift: r1(div(acc.dtMin, acc.shifts)),
    smedN: acc.smedN, smedMin: Math.round(acc.smedMin), smedAvg: r1(div(acc.smedMin, acc.smedN)), smedMax: acc.smedMax,
    mpShifts: acc.mpShifts, mpAvg: r1(div(acc.mpPeople, acc.mpShifts)), mpStd: r1(div(acc.mpStd, acc.mpShifts)),
    pcsPerManHr: r1(div(acc.mpGood, acc.manMin / 60)),
  };
}

/** stroke ของ 1 กะ — รวม qty_actual ต่อ MAT แล้วยุบคู่ RH/LH (1 จังหวะ = 2 ชิ้น) · `pairOf` ไม่รู้ = ไม่ยุบ */
export function strokesOf(orders, pairOf = () => null) {
  const byMat = new Map();
  for (const o of orders || []) {
    if (!o?.mat_no) continue;
    byMat.set(o.mat_no, (byMat.get(o.mat_no) || 0) + num(o.qty_actual));
  }
  return collapsePairShots([...byMat].map(([mat_no, qty]) => ({ mat_no, qty })), pairOf).reduce((s, r) => s + num(r.qty), 0);
}

/**
 * สรุปรายเดือน + ทั้งปีของ 1 ไลน์
 * @param {object} a
 * @param {number} a.year
 * @param {Array} a.sessions   production_sessions ที่ไม่ใช่ void { id, work_date, shift, shift_min, oee, oee_a, oee_p, oee_q, actual_qty, qty_ng, qty_suspect, qty_repair }
 * @param {Array} a.downtimes  downtime_logs { session_id, duration_min, machine_no, type: { name_th, six_big_loss } | null }
 * @param {Array} a.orders     prod_orders { session_id, mat_no, qty_actual }
 * @param {Array|null} a.presence  เช็คชื่อที่ "มา" { work_date, shift } (null = โหลดไม่ได้ → Man Power เป็น null ทั้งหมด)
 * @param {(mat:string)=>string|null} [a.pairOf]
 * @param {(shift:string)=>number} [a.stdOf]  กำลังคนมาตรฐานต่อกะ (stdOwnOf)
 */
export function lineMonthly({ year, sessions = [], ...rest }) {
  const keys = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const inYear = sessions.filter(s => monthOf(s.work_date).startsWith(String(year)));
  const r = lineBuckets({ ...rest, sessions: inYear, keyOf: (s) => monthOf(s.work_date), keys });
  return { months: r.buckets, total: r.total, dtTypes: r.dtTypes, smedTypes: r.smedTypes, presenceKnown: r.presenceKnown };
}

/**
 * แกนกลางของ lineMonthly — แบ่งถังตาม `keyOf(session)` (วัน / เดือน / กะ ฯลฯ · 07/12 Scope Smart OEE: Daily · Monthly · Summary Type)
 * · `keys` = ลำดับถังที่จะคืน (ถังไม่มีกะ = v:null · ห้าม 0) · ไม่ส่ง = ถังที่เจอ เรียงตามคีย์
 * · ถังละ: ตัวเลขชุดเดียวกับ finish() + sphGross (จังหวะ ÷ ชม.เวลากะ) + dtLoss (นาทีหยุดเต็มแยก 6 Big Loss)
 * · defects (ถ้าส่ง) → ngTypes / ngParts = ชุดพาเรโต (`defectQtyAll` — ของเสีย+สงสัย · ห้ามสลับกับตัว %Q)
 */
export function lineBuckets({ keyOf, keys = null, sessions = [], downtimes = [], orders = [], defects = [], presence = null, pairOf = () => null, stdOf = () => 0, partName = () => null }) {
  const ordBySess = new Map();
  for (const o of orders) { const k = o.session_id; if (!ordBySess.has(k)) ordBySess.set(k, []); ordBySess.get(k).push(o); }
  const people = new Map();
  if (presence) for (const p of presence) { const k = shiftKey(p.work_date, p.shift); people.set(k, (people.get(k) || 0) + 1); }
  const sessKey = new Map();

  const buckets = new Map();
  const total = seed();
  const get = (m) => { if (!buckets.has(m)) buckets.set(m, seed()); return buckets.get(m); };
  const allowed = keys ? new Set(keys) : null;     // ส่ง keys = กะนอกถังไม่นับในยอดรวมด้วย (ยอดรวมต้องเท่าผลรวมของถัง)
  for (const s of sessions) {
    const m = keyOf(s);
    if (m == null || (allowed && !allowed.has(m))) continue;
    sessKey.set(s.id, m);
    const strokes = strokesOf(ordBySess.get(s.id), pairOf);
    const k = shiftKey(s.work_date, s.shift);
    const ppl = presence ? (people.get(k) ?? null) : null;
    const std = num(stdOf(s.shift === 'night' ? 'night' : 'day'));
    addSession(get(m), s, strokes, ppl, std);
    addSession(total, s, strokes, ppl, std);
  }

  const dtType = new Map(), smedType = new Map(), ngType = new Map(), ngPart = new Map();
  const bump = (map, key, min) => { const x = map.get(key) || { type: key, n: 0, min: 0 }; x.n += 1; x.min += min; map.set(key, x); };
  for (const d of downtimes) {
    const m = sessKey.get(d.session_id);
    if (m == null) continue;
    const min = num(d.duration_min);
    const name = d.type?.name_th || 'ไม่ระบุประเภท';
    const loss = d.type?.six_big_loss || 'none';
    for (const acc of [get(m), total]) { acc.dtMin += min; acc.dtN += 1; acc.dtLoss[loss] = (acc.dtLoss[loss] || 0) + min; }
    bump(dtType, name, min);
    if (d.type?.six_big_loss === SMED_LOSS) {
      for (const acc of [get(m), total]) { acc.smedMin += min; acc.smedN += 1; acc.smedMax = acc.smedMax == null ? min : Math.max(acc.smedMax, min); }
      bump(smedType, name, min);
    }
  }
  for (const f of defects) {
    if (!sessKey.has(f.session_id)) continue;
    const q = defectQtyAll(f);
    if (!(q > 0)) continue;
    bump(ngType, f.dr_defect_types?.name_th || f.type?.name_th || 'ไม่ระบุอาการ', q);
    const mat = f.prod_orders?.mat_no || null;
    bump(ngPart, mat || 'ไม่รู้พาร์ท', q);
  }

  const order = keys || [...buckets.keys()].sort();
  const sortMin = (map) => [...map.values()].map(x => ({ ...x, min: Math.round(x.min), avg: r1(x.min / x.n) })).sort((a, b) => b.min - a.min);
  const sortQty = (map, named) => [...map.values()].map(x => ({ name: x.type, label: named ? (partName(x.type) || null) : null, n: x.n, qty: Math.round(x.min) })).sort((a, b) => b.qty - a.qty);
  return {
    buckets: order.map(k => ({ k, v: buckets.has(k) ? finish(buckets.get(k)) : null })),
    total: finish(total),
    dtTypes: sortMin(dtType),
    smedTypes: sortMin(smedType),
    ngTypes: sortQty(ngType, false),
    ngParts: sortQty(ngPart, true),
    presenceKnown: !!presence,
  };
}

/** ข้อสังเกตคุณภาพข้อมูล — จอต้องเขียนให้เห็น (ข้อมูลไม่พอ ห้ามโชว์เหมือนปกติ) */
export function dataNotes({ sessions = [], total }) {
  const notes = [];
  const withP = sessions.filter(s => s.oee_p != null);
  const p100 = withP.filter(s => num(s.oee_p) >= 100).length;
  if (withP.length && p100 / withP.length >= 0.2) notes.push(`%P ชน 100 ใน ${p100}/${withP.length} กะ — CT ในทะเบียนอาจยาวเกินจริง (P ถูกตัดเพดาน) · ตรวจ CT ของพาร์ทที่ไลน์นี้ผลิต`);
  if (total && total.produced > 0 && total.ng === 0) notes.push('ยังไม่มีของเสียบันทึกในปีนี้ — %Q/PPM อาจดีเกินจริงถ้าหน้างานยังไม่ได้ลงของเสีย');
  if (total && total.shifts > 0 && total.mpShifts < total.shifts) notes.push(`Man Power มีเช็คชื่อ ${total.mpShifts}/${total.shifts} กะ — กะที่ไม่มีเช็คชื่อไม่นับในค่าเฉลี่ย`);
  if (total && total.smedN === 0) notes.push('ยังไม่มี downtime กลุ่ม Setup (six_big_loss = setup) — SMED ว่าง');
  return notes;
}
