/* ══ 🔧 อาการเสีย (failure mode) ของใบซ่อม MO — กฎกลางที่เดียว (2026-12-10 · คำสั่ง user) ══
   ช่างเลือกอาการจากทะเบียน `mtn_failure_modes` (DR) ตอนลงผลซ่อม · เก็บ `key` ลง `mtn_orders.failure_mode` (text เดิม · ไม่ผูก FK)
   · บังคับเมื่อ (ตัดสินกับ user 10/12 "1+3"): ประเภทงานติ๊ก `requires_failure_mode` **หรือ** เครื่องเกรด A
   · บังคับที่ขั้นช่างลงผลซ่อม (stage `service`) · ผู้ปิดใบแก้ได้ (ช่องชุดเดียวกัน)
   · "ระบุไม่ได้" (`unknown`) เลือกได้แต่ต้องเขียนหมายเหตุ ⇒ จอวิเคราะห์ต้องโชว์ว่าระบุไม่ได้กี่ %
   🔴 ระบบ "เสนอ" อาการจากข้อความสาเหตุ/วิธีแก้ได้ (`suggestFailureMode`) แต่ **ห้ามเขียนผลเดาลงฐาน** — คนกดเลือกเอง
   🔴 อ่านทะเบียนไม่ได้ = ไม่บังคับ (ไม่รู้ ≠ ห้าม · ใบซ่อมทั้งโรงงานปิดไม่ได้แย่กว่า) แต่จอต้องบอกเหตุผล
   📄 docs/modules/mtn-work-order.md §อาการเสีย · docs/modules/tpm.md */

export const FM_UNKNOWN = 'unknown';
export const FM_NOTE_MIN = 5;

const s = (v) => String(v ?? '').trim();

/** ค่าในใบนี้นับเป็น "มีอาการเสียที่ใช้วิเคราะห์ได้" ไหม — ว่าง/ระบุไม่ได้ = ไม่นับ (ข้อความเก่าที่พิมพ์มือ = นับ) */
export const isFailureCoded = (v) => { const x = s(v); return !!x && x !== FM_UNKNOWN; };

/** ป้ายที่โชว์ — key ในทะเบียน → label · ค่าเก่าที่พิมพ์มือ → ข้อความเดิม */
export function failureLabel(v, modes = []) {
  const x = s(v);
  if (!x) return '';
  return (modes || []).find(m => m.key === x)?.label || (x === FM_UNKNOWN ? 'ระบุไม่ได้' : x);
}

/**
 * ต้องเลือกอาการเสียไหม
 * @param {{ repairType?:string, repairTypes?:object[], gradeRes?:{grade?:string}|null }} p
 * @returns {{ required:boolean, byType:boolean, byGrade:boolean, why:string }}
 */
export function failureRequired({ repairType = '', repairTypes = [], gradeRes = null } = {}) {
  const rt = (repairTypes || []).find(t => s(t.name) === s(repairType));
  const byType = !!rt?.requires_failure_mode;
  const byGrade = gradeRes?.grade === 'A';
  const why = byType && byGrade ? `งาน ${s(repairType)} + เครื่องเกรด A — ต้องเลือกอาการเสีย`
    : byType ? `งาน ${s(repairType)} — ต้องเลือกอาการเสีย`
    : byGrade ? 'เครื่องเกรด A — ต้องเลือกอาการเสีย'
    : 'ประเภทงานนี้ไม่บังคับ — เลือกได้ถ้ารู้';
  return { required: byType || byGrade, byType, byGrade, why };
}

/**
 * ช่องอาการเสียในใบนี้ขาดอะไร (ไม่สนว่าบังคับหรือไม่)
 * @param {{ failure_mode?:string, failure_mode_note?:string }} mo
 * @param {object[]|null} modes ทะเบียน (null = อ่านไม่ได้ ⇒ ไม่ตรวจว่าอยู่ในทะเบียน)
 */
export function failureMissing(mo, modes = null) {
  const v = s(mo?.failure_mode);
  if (!v) return ['อาการเสีย (failure mode)'];
  if (v === FM_UNKNOWN) return s(mo?.failure_mode_note).length >= FM_NOTE_MIN ? [] : [`หมายเหตุว่าทำไมระบุไม่ได้ (อย่างน้อย ${FM_NOTE_MIN} ตัวอักษร)`];
  if (Array.isArray(modes) && modes.length && !modes.some(m => m.key === v)) return ['เลือกอาการเสียจากรายการ'];
  return [];
}

/**
 * ด่านอาการเสีย — ใช้คู่กับ closeGate() ของ Why-Why (utils/tpm.js)
 * @param {{ req:ReturnType<typeof failureRequired>, mo:object, modes:object[]|null, modesFailed?:boolean, gradeLoading?:boolean }} p
 * @returns {{ required:boolean, ok:boolean, missing:string[], why:string, pending:boolean }}
 */
export function failureGate({ req, mo, modes = null, modesFailed = false, gradeLoading = false } = {}) {
  if (modesFailed) return { required: false, ok: true, missing: [], pending: false, why: 'อ่านทะเบียนอาการเสียไม่ได้ — ไม่บังคับรอบนี้' };
  const missing = failureMissing(mo, modes);
  // ประเภทงานบังคับอยู่แล้ว = ไม่ต้องรอเกรด · ไม่บังคับตามประเภท + เกรดยังอ่านไม่เสร็จ = รอ
  const pending = !req?.byType && gradeLoading;
  if (!req?.required) return { required: false, ok: true, missing, pending, why: req?.why || '' };
  return { required: true, ok: missing.length === 0, missing, pending: false, why: req.why };
}

/**
 * เสนออาการจากข้อความ (สาเหตุ/วิธีแก้) — นับคำสำคัญที่ตรง · เสมอกัน = ตัวที่ sort_order น้อยกว่า
 * 🔴 คืนค่าเพื่อ "โชว์ปุ่มเสนอ" เท่านั้น ห้ามเอาไปเขียนลงใบเอง
 * @returns {object|null} แถวทะเบียนที่เสนอ
 */
export function suggestFailureMode(text, modes = []) {
  return suggestFailureModes(text, modes, 1)[0] || null;
}

/** เสนอหลายตัว (มาก→น้อย · เสมอกัน = sort_order) — จอโชว์ 2 ตัวแรกเมื่อคะแนนสูสี ไม่ให้ระบบเลือกข้างแทนคน */
export function suggestFailureModes(text, modes = [], n = 2) {
  const t = s(text).toLowerCase();
  if (!t) return [];
  return [...(modes || [])].filter(m => m.key !== FM_UNKNOWN && m.is_active !== false)
    .map(m => ({ m, hits: (m.keywords || []).filter(k => s(k) && t.includes(s(k).toLowerCase())).length }))
    .filter(x => x.hits > 0)
    .sort((x, y) => y.hits - x.hits || (x.m.sort_order ?? 0) - (y.m.sort_order ?? 0))
    .slice(0, n).map(x => x.m);
}


/** สัดส่วนอาการเสียในชุดใบซ่อม — สำหรับจอวิเคราะห์ (กฎ "อื่นๆ/ระบุไม่ได้ ห้ามจมเงียบ")
 * @returns {{ total:number, coded:number, unknown:number, blank:number, unknownPct:number|null }} */
export function failureMix(mos = []) {
  let coded = 0, unknown = 0, blank = 0;
  for (const m of mos || []) {
    const v = s(m?.failure_mode);
    if (!v) blank += 1; else if (v === FM_UNKNOWN) unknown += 1; else coded += 1;
  }
  const total = coded + unknown + blank;
  const filled = coded + unknown;
  return { total, coded, unknown, blank, unknownPct: filled ? Math.round((unknown / filled) * 1000) / 10 : null };
}
