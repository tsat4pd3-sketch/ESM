/* ═══════════════════════════════════════════════════════════════════════════
   เคสเดิม + เสียซ้ำ ของใบแจ้งซ่อม MO — pure (2026-12-17 · คำสั่ง user บนสาย "เอาทั้งหมดเลย")

   ① เคสคล้าย: ตอนแจ้ง/เปิดใบ บอกช่างว่า "เครื่องเดิม อาการเดิม เคยแก้ยังไง"
      — จับกลุ่มใบเก่าตาม "สาเหตุ" (ข้อความที่ช่างลงไว้) นับครั้ง + วิธีแก้ที่ใช้บ่อยสุดของสาเหตุนั้น
   ② เสียซ้ำ: เตือนเมื่ออาการเดิมกลับมาที่เครื่องเดิม ภายใน `REPEAT_DAYS` วัน หลังใบก่อนที่ซ่อมเสร็จแล้ว

   ที่มา (อ่านฐานจริง 16/12 · read-only): ใบ MO 2,808 ใบ · ช่างลงสาเหตุ/วิธีแก้ 93% แต่สั้น (~20 ตัวอักษร)
   · 1,318 ใบเป็นเครื่องเดิม+อาการเดิมซ้ำภายใน 7 วัน ⇒ ข้อมูลพอให้ "นับจากของจริง" ไม่ต้องให้ AI แต่งคำ

   🔴 กฎที่ยึด
   1. **ไม่เขียนฐาน · ไม่ส่งข้อมูลออกนอกระบบ** — นับจากใบที่มีอยู่เท่านั้น (ไม่เรียก Gemini)
   2. **เทียบเครื่องด้วย `machineKey()` เท่านั้น** (`SW10` = `SW-10`) · เครื่องว่าง = ไม่มีผล
   3. **ใบที่ไม่ใช่การซ่อมจริงไม่นับ** — `rejected`/`cancelled`/`transferred` + งานตัวอย่าง (`is_sample`)
   4. **อาการกว้าง (`isVague` เช่น "อื่นๆ", "Alarm อื่นๆ โปรดระบุ") ห้ามจับคู่ด้วยอาการ** —
      เคสคล้ายถอยไปเป็น "ทุกใบของเครื่องนี้" และ**บอกบนจอ**ว่าอาจคนละเรื่อง · เสียซ้ำ = ไม่เตือน (เตือนมั่ว = คนเลิกอ่าน)
   5. **รับ `now`/`refAt` เป็นพารามิเตอร์** — เทสรอบ "นาฬิกา +400 วัน" ห้ามอ่านเวลาเอง
   6. **เตือน ห้ามบล็อก** เหมือนกล่องใบซ้ำ (`mtnDuplicate.js`) — คนหน้างานตัดสินเอง
   ═══════════════════════════════════════════════════════════════════════════ */
import { machineKey } from './machineNo.js';
import { isVague } from './unclassified.js';

/** จำนวนวันที่ถือว่า "อาการเดิมกลับมา" (ตัวเลขที่ user เลือกบนสาย 17/12) */
export const REPEAT_DAYS = 7;
/** สาเหตุที่โชว์สูงสุดต่อใบ — มากกว่านี้ช่างไม่อ่าน */
export const TOP_CAUSES = 3;

const NOT_REPAIR = new Set(['rejected', 'cancelled', 'transferred']);
const DAY = 86400000;

/** ข้อความสำหรับเทียบ (ตัวพิมพ์/ช่องว่าง/เครื่องหมาย) — ไม่ตัดคำ ไม่เดา */
export const normText = (s) => String(s ?? '').normalize('NFC').toLowerCase()
  .replace(/[\s\-_.,:;/()[\]{}'"!?]+/g, ' ').trim();

const timeOf = (iso) => { const t = new Date(iso || '').getTime(); return Number.isFinite(t) ? t : null; };

/** ใบนี้นับเป็น "การซ่อมจริง" ไหม */
export const isRealRepair = (o) => !!o && !o.is_sample && !NOT_REPAIR.has(String(o.status || '').trim());

/** ใบนี้ซ่อมเสร็จแล้วไหม (มีเวลาซ่อมเสร็จ หรือ มีวิธีแก้) */
const isFixed = (o) => timeOf(o.repair_done_at) != null || !!String(o.solution || '').trim();

/** ใบเก่าของ "เครื่องเดียวกัน" (+ ไลน์ในสายเดียวกันเมื่อรู้ทั้งคู่) ที่เป็นการซ่อมจริง */
function sameMachine(history, { machineNo, excludeId = null, lineNames = null }) {
  const key = machineKey(machineNo);
  if (!key) return [];
  const fam = Array.isArray(lineNames) && lineNames.length
    ? new Set(lineNames.map(n => machineKey(n)).filter(Boolean)) : null;
  return (Array.isArray(history) ? history : []).filter(o => {
    if (!isRealRepair(o) || o.id === excludeId || machineKey(o.machine_no) !== key) return false;
    // เลขเครื่องกลางๆ ("CONVEYOR") ซ้ำข้ามสาย = คนละตัว · ไม่รู้ไลน์ฝั่งใดฝั่งหนึ่ง = ไม่ตัด (ห้ามเดา)
    const ln = machineKey(o.line_name);
    return !fam || !ln || fam.has(ln);
  });
}

/**
 * ① เคสคล้าย — "เครื่องนี้ อาการนี้ เคยแก้ยังไง"
 * @param {Array} history ใบของเครื่องนี้ (จาก RPC `mtn_orders_by_machine`)
 * @param {object} q { machineNo, characteristic, excludeId, lineNames, top }
 * @returns {{ broad:boolean, total:number, causes:Array<{cause,count,fix,fixCount,lastAt,lastMo}>, noCause:number }}
 *   broad = อาการกว้าง ⇒ นับทุกใบของเครื่อง (จอต้องบอก) · total = ใบที่ใช้นับ · noCause = ใบที่ไม่ได้ลงสาเหตุ
 */
export function pastFixes(history, { machineNo, characteristic, excludeId = null, lineNames = null, top = TOP_CAUSES } = {}) {
  const base = sameMachine(history, { machineNo, excludeId, lineNames }).filter(isFixed);
  const sym = normText(characteristic);
  const broad = !sym || isVague(characteristic);
  const pool = broad ? base : base.filter(o => normText(o.problem_characteristic) === sym);
  const groups = new Map();
  let noCause = 0;
  for (const o of pool) {
    const raw = String(o.root_cause || '').trim();
    const k = normText(raw);
    if (!k) { noCause++; continue; }
    if (!groups.has(k)) groups.set(k, { cause: raw, count: 0, fixes: new Map(), lastAt: null, lastMo: '' });
    const g = groups.get(k);
    g.count++;
    const fx = String(o.solution || '').trim();
    const fk = normText(fx);
    if (fk) {
      const f = g.fixes.get(fk) || { text: fx, n: 0 };
      f.n++; g.fixes.set(fk, f);
    }
    const t = timeOf(o.report_at);
    if (t != null && (g.lastAt == null || t > g.lastAt)) { g.lastAt = t; g.lastMo = o.mo_no || ''; }
  }
  const causes = [...groups.values()]
    .map(g => {
      const best = [...g.fixes.values()].sort((a, b) => b.n - a.n)[0] || null;
      return { cause: g.cause, count: g.count, fix: best?.text || '', fixCount: best?.n || 0,
        lastAt: g.lastAt == null ? null : new Date(g.lastAt).toISOString(), lastMo: g.lastMo };
    })
    .sort((a, b) => (b.count - a.count) || ((b.lastAt || '').localeCompare(a.lastAt || '')))
    .slice(0, Math.max(1, top));
  return { broad, total: pool.length, causes, noCause };
}

/**
 * ② เสียซ้ำ — ใบก่อนหน้าที่ "ซ่อมเสร็จแล้ว" บนเครื่องเดิม อาการเดิม โดย **ซ่อมเสร็จ** ภายใน `days` วันก่อน `refAt`
 *    (ใบที่ยังเปิดค้าง = กล่อง "ใบซ้ำ" ของ mtnDuplicate.js เตือนอยู่แล้ว ไม่นับซ้ำที่นี่)
 *    · วัดจาก `repair_done_at` (ซ่อมนานหลายวันก็ยังจับได้) · ใบเก่าที่ไม่มีเวลาซ่อมเสร็จ (มีแค่ solution) ⇒ ใช้ `report_at` แทน
 *    · ต้องแจ้งก่อนและซ่อมเสร็จก่อน `refAt` — ดูใบเก่า ใบที่มาซ่อมเสร็จทีหลังไม่นับ (review 17/12)
 * @param {object} q { machineNo, characteristic, refAt (ISO|ms · ตอนแจ้งใบนี้ หรือ now ตอนกำลังแจ้ง), excludeId, lineNames, days }
 * @returns {Array} ใบก่อนหน้า ใหม่สุดก่อน + `_daysBefore` (วันห่าง ปัดลง) · อาการกว้าง/ไม่รู้เวลา = []
 */
export function repeatsOf(history, { machineNo, characteristic, refAt, excludeId = null, lineNames = null, days = REPEAT_DAYS } = {}) {
  if (!normText(characteristic) || isVague(characteristic)) return [];
  const ref = typeof refAt === 'number' ? refAt : timeOf(refAt);
  if (ref == null) return [];
  const sym = normText(characteristic);
  return sameMachine(history, { machineNo, excludeId, lineNames })
    .filter(o => normText(o.problem_characteristic) === sym && isFixed(o))
    .map(o => ({ o, rep: timeOf(o.report_at), t: timeOf(o.repair_done_at) ?? timeOf(o.report_at) }))
    .filter(x => x.t != null && x.rep != null && x.rep < ref && x.t < ref && ref - x.t <= days * DAY)
    .sort((a, b) => b.t - a.t)
    .map(x => ({ ...x.o, _daysBefore: Math.floor((ref - x.t) / DAY) }));
}
