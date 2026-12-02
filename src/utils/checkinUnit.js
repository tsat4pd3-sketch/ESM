/* ══ 📸 snapshot ที่ 5 — "สังกัด ณ วันที่เช็คชื่อ" (2026-12-02 · คำสั่ง user "ทำข้อ 2") ══════════
 *
 * ที่มา: ไล่ทั้งระบบว่า "ยังมีที่ไหนคิดย้อนหลังไม่ได้อีก" → ตัวที่กว้างที่สุดคือ **สังกัดคน**
 *   `daily_production_logs` เก็บแค่ `employee_id` ⇒ ทุกจอที่สรุปย้อนหลัง "รายหน่วย"
 *   (คนมา/ขาด/OT/PPE) ต้อง join `employees` ของ **วันนี้**
 *   วัดจาก `audit_log` 90 วัน: ย้ายสังกัด **387 คนจาก 421 · 757 ครั้ง**
 *   (เปลี่ยนไลน์ 257 · โหนดผัง 469 · ทีม 110 · ส่วนงาน 56)
 *   ⇒ ย้ายคน 1 คน = ยอดคนมา/OT ของเดือนก่อน ๆ ย้ายไปอยู่หน่วยใหม่ทั้งก้อน **โดยไม่มีใครเห็น**
 *
 * 🔴 กฎ (ชุดเดียวกับ snapshot 1-4 ใน `utils/oee.js`):
 *    · ค่าที่ตรึงบนแถว (`emp_*`) **ชนะทะเบียนสดเสมอ**
 *    · `null` = ยังไม่ตรึง (ใบที่บันทึกก่อน 02/12) ⇒ **ถอยไปอ่าน `employees` ที่ embed มาเป๊ะ**
 *      ห้ามบล็อก ห้ามเดา ห้าม backfill ใบเก่า (ทะเบียนของวันนั้นเดาไม่ได้
 *      — `audit_log` มีตั้งแต่ 03/09 เท่านั้น และไม่ครอบคลุมคนที่ไม่เคยถูกแก้)
 *    · ไม่ได้ embed `employees` มาด้วย และไม่มีค่าตรึง = **`null` = ตอบไม่ได้** (จอต้องเขียนบอก)
 *
 * ⚠️ `assigned_line` = **id จุดงาน (`workstations.id`)** ตรึงอยู่บนแถวตั้งแต่เดิม — **คนละแกน**
 *    กับสังกัดองค์กรในไฟล์นี้ ห้ามปน (`obeya_attendance_rollup` กรุ๊ปด้วย `assigned_line`)
 *
 * 📄 docs/modules/checkin-unit-stamp.md
 * ═══════════════════════════════════════════════════════════════════════════════════════ */

/** คอลัมน์ที่ตรึงสังกัด — ต่อในทุกคิวรี `daily_production_logs` ที่ embed `employees(...)`
 *  (`select('*')` ได้มาเองแล้ว ไม่ต้องต่อ) */
export const CHECKIN_UNIT_COLS = 'emp_section, emp_team, emp_line_id, emp_org_node_id';

/** ค่าที่ "ตรึงแล้วจริง" — `null`/`''` = ยังไม่ตรึง (ว่างคนละความหมายกับ 0) */
const frozen = (v) => (v != null && v !== '' ? v : null);

/** ส่วนงานของแถวเช็คชื่อนี้ (`null` = ตอบไม่ได้) — **จุดเดียวที่ตัดสิน** */
export function logSectionOf(log) {
  return frozen(log?.emp_section) ?? frozen(log?.employees?.section);
}

/** ทีม (A/B/C) ของแถวเช็คชื่อนี้ */
export function logTeamOf(log) {
  return frozen(log?.emp_team) ?? frozen(log?.employees?.team);
}

/** ไลน์ที่สังกัด ณ วันนั้น (`number|null`) — **ไม่ใช่** `assigned_line` (จุดงาน) */
export function logLineIdOf(log) {
  const f = log?.emp_line_id;
  if (f != null && f !== '') return Number(f);
  const live = log?.employees?.line_id;
  return live != null && live !== '' ? Number(live) : null;
}

/** โหนดผังองค์กร ณ วันนั้น */
export function logOrgNodeOf(log) {
  return frozen(log?.emp_org_node_id) ?? frozen(log?.employees?.org_node_id);
}

/** แถวนี้ตรึงสังกัดไว้แล้วไหม — ให้จอเขียนบอกได้ว่า "ยอดช่วงนี้อิงทะเบียนวันนี้กี่ %" */
export function hasUnitStamp(log) {
  return frozen(log?.emp_section) != null || log?.emp_line_id != null || frozen(log?.emp_org_node_id) != null;
}

/** นับว่าในชุดแถวนี้ ตรึงแล้วกี่แถว — คืน `{ stamped, total, pct }` (`pct` = null เมื่อไม่มีแถว) */
export function unitStampCoverage(rows = []) {
  const total = rows.length;
  if (!total) return { stamped: 0, total: 0, pct: null };
  const stamped = rows.reduce((n, r) => n + (hasUnitStamp(r) ? 1 : 0), 0);
  return { stamped, total, pct: Math.round((stamped / total) * 100) };
}
