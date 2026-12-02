/* ═══ 🔧 AM "ข้อช่างตรวจ" + ใบงานช่างแบบตามงาน (2026-12-01 · คำสั่ง user) ═══════════════════════════════
   user: "AM บางหัวข้อต้องเป็นช่างของฝ่ายผลิตเช็ค (โดยเฉพาะเครื่องเลเซอร์) · ตอนนี้พนักงานตรวจแทน
          เพราะไม่ตรวจข้อนั้นก็เซฟไม่ได้ — เช่น 15 ข้อ พนักงานตรวจ 13 ช่างตรวจ 2"
          + "ใบตรวจ base on job — ใบงานช่างเลือกได้ว่าต้องไปตรวจเครื่องไหนบ้าง ในหัวข้ออะไร"
   user เลือก 01/12:
     · แยกเป็น 2 ใบ — ใบพนักงาน (ไม่มีข้อช่าง) / ใบช่าง (เฉพาะข้อช่าง) · ผูกเครื่องเดียวกัน
     · เครื่อง "ตรวจ AM ครบ" ของกะนั้น = มีใบพนักงาน **และ** ข้อช่างที่ถึงรอบตรวจแล้ว (ยังไม่ครบจนกว่าช่างจะตรวจ)
     · ใบช่าง = สแกนบัตร + บัตรต้องเป็น "ช่าง" ในทะเบียนพนักงาน (`employees.staff_kind`)
     · ใบงานช่างอยู่แท็บใหม่ข้างใบ AM เดิม · เฉพาะข้อ AM (ใบ PM ของทีมช่างไม่เกี่ยว)

   คอลัมน์ (DR · migration 20261201e):
     `jig_checkpoints.am_checker`       operator (ค่าเดิม) / tech
     `jig_checkpoints.am_checker_since` วันทำงานที่เริ่มเป็นข้อช่าง (trigger ตั้งให้) — ก่อนวันนี้ไม่ถือว่าข้อช่างค้าง
     `inspections.am_part`              operator (ค่าเดิม) / tech
   🔴 ใบช่างห้ามถูกนับเป็น "พนักงานตรวจเครื่องแล้ว" — ทุกจุดที่ตัดสินใบ AM ของกะต้องกรองผ่าน `isTechInsp()`
   🔴 รอบตรวจ (ทุกกะ/รายวัน/สัปดาห์/เดือน) ของข้อช่างใช้ `periodKey()` ชุดเดียวกับข้อพนักงาน (utils/amCheckFreq.js)
   🔴 ไฟล์นี้ pure — ตัวโหลดอยู่ src/lib/dailyAmBoard.js
   📄 docs/modules/pm-hub-check-setup.md §ข้อช่างตรวจ AM */
import { amFreqOf, periodKey, amFreqSetupIssue } from './amCheckFreq.js'
import { staffGroupOf, STAFF_TECHNICIAN } from './staffKind.js'

export const AM_CHECKERS = ['operator', 'tech']
export const AM_CHECKER_META = {
  operator: { label: 'พนักงาน', icon: '🧑‍🏭' },
  tech:     { label: 'ช่าง',    icon: '🔧' },
}

/** ข้อนี้ใครตรวจ (ว่าง/ไม่รู้จัก = พนักงาน = พฤติกรรมเดิม) */
export const amCheckerOf = (cp) => (cp?.am_checker === 'tech' ? 'tech' : 'operator')
export const isTechCp = (cp) => amCheckerOf(cp) === 'tech'
/** ใบนี้เป็นใบช่างไหม (ว่าง/ไม่รู้จัก = ใบพนักงาน) */
export const isTechInsp = (insp) => insp?.am_part === 'tech'

/** แยกข้อของใบ AM เป็น ของพนักงาน / ของช่าง
 *  🔴 จุดคำนวณ (calc) ของพนักงานที่อ้างข้อช่าง ⇒ ข้อช่างตัวนั้นตามไปอยู่ใบพนักงานด้วย (ไม่งั้นคิดค่าไม่ได้ = ค้างกรอกตลอด) */
export function splitByChecker(cps = []) {
  const list = (cps || []).filter(Boolean)
  const opIds = new Set(list.filter(c => !isTechCp(c)).map(c => c.id))
  for (const c of list) {
    if (!opIds.has(c.id) || !c.calc?.a || !c.calc?.b) continue
    opIds.add(String(c.calc.a)); opIds.add(String(c.calc.b))
  }
  return { operator: list.filter(c => opIds.has(c.id)), tech: list.filter(c => !opIds.has(c.id)) }
}

/**
 * ข้อช่างที่ "ค้าง" ของช่อง (วันทำงาน + กะ) หนึ่งช่อง
 * @param {object[]} techCps  ข้อช่างของเครื่อง (am_checker='tech')
 * @param {{workDate:string, shift:string}} slot
 * @param {Map<string,{workDate:string,shift:string}[]>|null} techDoneByCp  ช่องที่ข้อนั้นมีผลจาก "ใบช่าง"
 *        · `null` = อ่านไม่ได้
 * @returns {object[]|null}  ข้อที่ยังไม่ได้ตรวจในรอบของช่องนี้ · `null` = ไม่รู้ (อ่านประวัติไม่ได้)
 *  · ข้อที่ติดป้ายช่างหลังวันของช่อง (`am_checker_since` > workDate) = ไม่นับ (ตอนนั้นยังเป็นข้อพนักงาน)
 *  · ตรวจที่ไหนก็ได้ในรอบเดียวกัน (รายสัปดาห์ = ภายใน จ–อา เดียวกัน) = ไม่ค้าง
 */
export function techPendingAt(techCps = [], slot = null, techDoneByCp = null) {
  if (!slot?.workDate) return null
  const active = (techCps || []).filter(c => isTechCp(c) && (!c.am_checker_since || String(c.am_checker_since) <= slot.workDate))
  if (!active.length) return []
  if (!techDoneByCp) return null
  return active.filter(cp => {
    const f = amFreqOf(cp)
    const cur = periodKey(f, slot.workDate, slot.shift)
    return !(techDoneByCp.get(cp.id) || []).some(s => periodKey(f, s.workDate, s.shift) === cur)
  })
}

/** ด่านบัตรผู้ตรวจของใบช่าง — ต่อจาก `amBadgeGate()` (บัตรต้องเจอในทะเบียนก่อน) · บัตรต้องเป็น "ช่าง"
 *  @param {{ employee?:{ staff_kind?:string, name?:string }|null, code?:string }} p
 *  @returns {{ ok:boolean, text:string }} */
export function techBadgeGate({ employee = null, code = '' } = {}) {
  if (!employee) return { ok: false, text: 'ใบงานช่างต้องสแกนบัตรช่างก่อนบันทึก' }
  if (staffGroupOf(employee) === STAFF_TECHNICIAN) return { ok: true, text: '' }
  return {
    ok: false,
    text: `บัตร ${code || ''} (${employee.name || 'ไม่ทราบชื่อ'}) ไม่ใช่ "ช่าง" ในทะเบียนพนักงาน — ข้อช่างต้องให้ช่างตรวจ`
      + ' · ถ้าคนนี้เป็นช่างจริง ให้แก้ชนิดพนักงานเป็น 🔧 ช่าง ที่หน้าทะเบียนพนักงาน',
  }
}

/** ตั้งค่าใบ AM ผ่านไหม (PM Setup ก่อนบันทึก) — '' = ผ่าน
 *  ใบพนักงานต้องมีอย่างน้อย 1 ข้อ "ทุกกะ" (กฎเดิม `amFreqSetupIssue` · นับเฉพาะข้อพนักงาน) —
 *  ทุกข้อเป็นข้อช่าง = ใบพนักงานว่างทุกกะ แต่บอร์ดยังรอใบพนักงาน ⇒ เครื่องขึ้นขาดตรวจตลอด */
export function amSheetSetupIssue(cps = []) {
  const list = (cps || []).filter(Boolean)
  if (!list.length) return ''
  const op = splitByChecker(list).operator
  if (!op.length) return 'ใบ AM ต้องมีอย่างน้อย 1 ข้อที่พนักงานตรวจ — ทุกข้อเป็นข้อช่าง บอร์ด AM จะนับเครื่องนี้ว่าขาดตรวจทุกกะ'
  return amFreqSetupIssue(op)
}

/** ผลตรวจ AM ของกะ (ใบพนักงาน) + ข้อช่างค้าง ⇒ ผลที่บอร์ดใช้ตัดสิน "ตรวจครบ"
 *  · ใบพนักงานผ่าน แต่ข้อช่างยังค้าง = ยังไม่ครบ (`status:'pending'` + `techWait` รายชื่อข้อ) — user เลือก 01/12
 *  · NG ยังเป็น NG (แดงชนะทุกอย่าง) · ไม่มีใบพนักงาน = คงเดิม (ขาดตรวจอยู่แล้ว)
 *  · `pendingByJig[jig] = null` (อ่านประวัติใบช่างไม่ได้) = ถือว่าค้าง (fail-safe) + `techUnknown`
 *  @param {Object<string,{status:string}>} resultByJig
 *  @param {Object<string,object[]|null>} pendingByJig  ผลของ `techPendingAt()` ต่อเครื่อง (ไม่มีคีย์ = ไม่มีข้อช่าง)
 *  @returns {Object<string,object>} สำเนาใหม่ (ไม่แก้ของเดิม) */
export function applyTechPending(resultByJig = {}, pendingByJig = {}) {
  const out = { ...resultByJig }
  for (const [jig, pend] of Object.entries(pendingByJig || {})) {
    const r = out[jig]
    if (!r || r.status !== 'pass') continue
    if (pend == null) out[jig] = { ...r, status: 'pending', opStatus: r.status, techWait: [], techUnknown: true }
    else if (pend.length) out[jig] = { ...r, status: 'pending', opStatus: r.status, techWait: pend.map(c => c.name) }
  }
  return out
}

/* ── 🔔 เตือนข้อช่างค้าง (02/12 · คำสั่ง user "ให้เตือนข้อช่างค้างด้วย") ─────────────────────────────
   user เลือก: ทุกกะ/รายวัน = 60 นาทีหลังเริ่มผลิต (กติกาเดียวกับส้มของพนักงาน) · สัปดาห์/เดือน = วันสุดท้ายของรอบ
   ผู้รับ = ชุดเดียวกับเตือนส้ม AM (แจ้งในแอป · `notification_rules.am_tech_pending`)
   🔴 ตัวเตือนจริงอยู่ edge `pm-daily-scan` — สำเนาของฟังก์ชันนี้อยู่ `supabase/functions/pm-daily-scan/amRun.js`
      (ด่าน pmDailyScanParity เทียบผล) แก้ที่หนึ่งต้องแก้อีกที่ */

/** วันนี้เป็นวันสุดท้ายของรอบไหม (สัปดาห์ = อาทิตย์ · เดือน = วันสิ้นเดือน) */
export function isLastDayOfPeriod(freq, workDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(workDate || ''))
  if (!m) return false
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  if (freq === 'weekly') return d.getUTCDay() === 0
  if (freq === 'monthly') { const n = new Date(d); n.setUTCDate(n.getUTCDate() + 1); return n.getUTCMonth() !== d.getUTCMonth() }
  return true
}

/**
 * ข้อช่างที่ต้อง "เตือน" ตอนนี้ — แยก 2 กอง
 * @returns {{ inShift: object[], endOfPeriod: object[] } | null}
 *   inShift      = ข้อทุกกะ/รายวันที่ค้าง (ผู้เรียกเตือนเมื่อเครื่องเดินกะนี้ + เกิน 60 นาทีหลังเริ่มผลิต)
 *   endOfPeriod  = ข้อรายสัปดาห์/รายเดือนที่ค้าง และวันนี้เป็นวันสุดท้ายของรอบ (เตือนไม่ต้องรอเครื่องเดิน)
 *   null = อ่านประวัติใบช่างไม่ได้ (ผู้เรียกห้ามเตือนมั่ว — ไม่รู้ ≠ ยังไม่ทำ)
 */
export function techAlertSplit(techCps = [], slot = null, techDoneByCp = null) {
  const pend = techPendingAt(techCps, slot, techDoneByCp)
  if (pend == null) return null
  const inShift = [], endOfPeriod = []
  for (const cp of pend) {
    const f = amFreqOf(cp)
    if (f === 'shift' || f === 'daily') inShift.push(cp)
    else if (isLastDayOfPeriod(f, slot.workDate)) endOfPeriod.push(cp)
  }
  return { inShift, endOfPeriod }
}
