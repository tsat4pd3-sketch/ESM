/* 🛡️ โหลดสถานะ Safety device รายไลน์ (DR) — ให้แท็บ Safety ของ /factory-map เรียกใช้ (2026-12-08)
   ตัดสินสีที่ `src/utils/safetyDeviceLine.js` (pure) · ไฟล์นี้แค่ดึงข้อมูล · 📄 docs/modules/safety-device-check.md

   เส้นทาง: jig_checkpoints (is_safety_device) → checklists → jigs (line_name ก่อน ไม่มีถอยไปไลน์ของเครื่องที่ผูก)
            + pm_plans (planDueBucket = overdue → เหลือง) + inspection_results ทั้งประวัติของข้อเหล่านั้น
   ⚠️ ไลน์ตัดสินแบบเดียวกับ loadPM ใน FactoryMap.jsx (checklists.equipment_id ชี้ jigs.id ไม่ใช่ machines.id)
   🔴 อ่านไม่ได้ = คืน `error` (ห้ามคืนผลว่าง — ผลว่าง = "ทุกไลน์เทา" ซึ่งเป็นคำตอบผิด) ⇒ ผู้เรียกคงค่าเดิม/เขียนบนจอ
   🔴 ทุก `.in()` ผ่าน fetchByIds (chunk + แบ่งหน้า · กันเพดาน 1000 แถว/URL ยาว) */
import { supabaseDR } from '../supabaseClient'
import { fetchByIds } from '../utils/fetchByIds'
import { fetchAllRows } from '../utils/fetchAllRows'
import { cachedMaster, mrows } from '../utils/masterCache'
import { getWorkDate } from '../utils/workDate'
import { planDueBucket } from './pmSchedule'
import { safetyDeviceByLine } from '../utils/safetyDeviceLine'

const EMPTY = { byLine: {}, orphan: { total: 0, ng: 0 } }

/** @returns {Promise<{ summary: {byLine, orphan} | null, error: string|null, truncated: boolean }>} */
export async function loadSafetyDeviceByLine({ today = getWorkDate() } = {}) {
  const cpRes = await fetchAllRows(supabaseDR, 'jig_checkpoints', 'id, checklist_id, type, name',
    q => q.eq('is_safety_device', true).order('id'))
  if (cpRes.error) return { summary: null, error: cpRes.error.message || String(cpRes.error), truncated: false }
  const checkpoints = cpRes.data || []
  if (!checkpoints.length) return { summary: EMPTY, error: null, truncated: false }

  const clIds = [...new Set(checkpoints.map(c => c.checklist_id).filter(Boolean))]
  const clRes = await fetchByIds(clIds, c => supabaseDR.from('checklists').select('id, equipment_id').in('id', c))
  if (clRes.error) return { summary: null, error: clRes.error, truncated: false }
  const eqIds = [...new Set(clRes.rows.map(c => c.equipment_id).filter(Boolean))]

  const [jgRes, machines, plRes, rsRes] = await Promise.all([
    fetchByIds(eqIds, c => supabaseDR.from('jigs').select('id, line_name, machine_id').in('id', c)),
    cachedMaster('machines:idline:v2', async () =>
      mrows(await fetchAllRows(supabaseDR, 'machines', 'id, line_name', q => q.eq('is_active', true).order('id'))))
      .catch(() => null),
    fetchByIds(clIds, c => supabaseDR.from('pm_plans')
      .select('id, checklist_id, next_due_date, last_done_at, interval_days, cycle_basis, deferred_to, deferred_at')
      .eq('is_active', true).in('checklist_id', c)),
    fetchByIds(checkpoints.map(c => c.id), c => supabaseDR.from('inspection_results')
      .select('id, checkpoint_id, status, value_attribute, final_status, inspections!inner(inspected_at, approval_status)')
      .in('checkpoint_id', c)),
  ])
  const err = jgRes.error || plRes.error || rsRes.error || (machines == null ? 'อ่านทะเบียนเครื่องจักรไม่ได้' : null)
  if (err) return { summary: null, error: String(err), truncated: false }

  const lineOfMachine = {}; (machines || []).forEach(m => { lineOfMachine[m.id] = m.line_name })
  const lineOfEq = {}; jgRes.rows.forEach(j => { lineOfEq[j.id] = j.line_name || lineOfMachine[j.machine_id] || '' })
  const lineOfChecklist = {}; clRes.rows.forEach(c => { lineOfChecklist[c.id] = lineOfEq[c.equipment_id] || '' })

  /* ใบเดียวมีหลายแผนได้ (แยกทีม) — แผนใดเลยรอบ = ใบนั้นเลยรอบ */
  const planBucketOf = {}
  plRes.rows.forEach(p => {
    const { bucket } = planDueBucket(p, today, { soonDays: 7 })
    if (bucket === 'overdue' || !planBucketOf[p.checklist_id]) planBucketOf[p.checklist_id] = bucket
  })

  return {
    summary: safetyDeviceByLine({ checkpoints, lineOfChecklist, results: rsRes.rows, planBucketOf }),
    error: null,
    truncated: !!(rsRes.truncated || jgRes.truncated || plRes.truncated),
  }
}
