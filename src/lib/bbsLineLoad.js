/* 🦺 โหลด BBS รายไลน์ "วันนี้ · กะปัจจุบัน" ให้แท็บ Safety → BBS ของ /factory-map (2026-12-10)
   ตัดสินที่ `src/utils/bbsLine.js` (pure) · ไฟล์นี้แค่ดึงข้อมูล · 📄 docs/modules/bbs-safety.md §ผังโรงงาน

   เส้นทาง (Main): wf_grid_sheets (def_key 'bbs_grid' · เดือนนี้) → wf_grid_cells (col = วันนี้)
                 + employees (รายชื่อ = ครอบครัวไลน์ของใบ — ชุดเดียวกับ `WfGridSheet`)
                 + กะของคน = `resolveAssignedShift` (override → merge event → ตารางกะ · สูตรเดียวกับ /checkin)
                 + ปฏิทินบริษัท · (DR) production_sessions ผ่าน `loadRunDays` = "กะนี้ไลน์เปิดไหม"
   🔴 อ่านใบ/ช่อง/พนักงาน/ตารางกะไม่ได้ = คืน `error` (ห้ามคืนผลว่าง = ทุกไลน์ "ไม่มีใบ" ซึ่งเป็นคำตอบผิด)
   🔴 อ่าน run days ไม่ได้ = `runs: null` ⇒ ไม่รู้ว่าเดินไหม ⇒ ตัดสินตามปกติ (ห้ามถือว่าไม่เดิน) */
import { supabase } from '../supabaseClient'
import { fetchByIds } from '../utils/fetchByIds'
import { fetchAllRows } from '../utils/fetchAllRows'
import { loadLinesRes } from '../utils/useProductionLines'
import { getWorkDate, getCurrentShift } from '../utils/workDate'
import { buildScheduleMaps, resolveAssignedShift } from '../utils/shiftAssign'
import { loadCompanyCalendar } from '../utils/companyCalendar'
import { loadRunDays } from '../utils/runDays'
import { getLineFamilyNames } from '../utils/lineHierarchy'
import { BBS_GRID_KEY } from '../utils/checkGrid'
import { bbsPeopleByLine } from '../utils/bbsLine'

const msg = (e) => (e ? (e.message || String(e)) : null)

/** @returns {Promise<{ byLine, today, shift, isOff, runSet: Set<string>|null, truncated, error }>} */
export async function loadBbsToday({ now = new Date() } = {}) {
  const today = getWorkDate(now)
  const shift = getCurrentShift(now)
  const day = Number(today.slice(8, 10))
  const fail = (e) => ({ byLine: null, today, shift, isOff: false, runSet: null, truncated: false, error: msg(e) })

  const shRes = await supabase.from('wf_grid_sheets').select('id, line_name')
    .eq('def_key', BBS_GRID_KEY).eq('period_from', `${today.slice(0, 7)}-01`)
  if (shRes.error) return fail(shRes.error)
  const sheets = shRes.data || []

  const [cRes, eRes, lRes, schRes, ovRes, mgRes, cal] = await Promise.all([
    fetchByIds(sheets.map(s => s.id), c => supabase.from('wf_grid_cells')
      .select('id, sheet_id, row_key, mark').eq('col', day).in('sheet_id', c)),
    fetchAllRows(supabase, 'employees', 'id, line_id, team, department', q => q.eq('is_active', true).order('id')),
    loadLinesRes(),
    /* cap-ok: shift_schedules วันเดียว (≈45 แถว/วัน · วัด 11/11/26 ที่ Checkin) */
    supabase.from('shift_schedules').select('line_id, dept_name, day_team').eq('work_date', today),
    supabase.from('shift_overrides').select('employee_id, shift').eq('work_date', today),
    supabase.from('shift_merge_events').select('line_id, section, target_shift').lte('start_date', today).gte('end_date', today),
    loadCompanyCalendar().catch(() => null),
  ])
  const err = cRes.error || eRes.error || lRes.error || schRes.error || ovRes.error || mgRes.error
  if (err) return fail(err)
  const lines = lRes.data || []

  const maps = buildScheduleMaps(schRes.data || [], lines)   // ส่ง lines = ไลน์ลูกตกทอดกะจากไลน์แม่
  const override = {}; (ovRes.data || []).forEach(o => { override[o.employee_id] = o.shift })
  const secOf = {}; lines.forEach(l => { secOf[l.id] = l.section })
  const merges = mgRes.data || []
  const shiftOf = (emp) => {
    const me = merges.find(m => m.line_id === emp.line_id) || merges.find(m => m.section && m.section === secOf[emp.line_id])
    return resolveAssignedShift(emp, { overrideShift: override[emp.id], mergeShift: me?.target_shift, maps })
  }

  const byLine = bbsPeopleByLine({ sheets, cells: cRes.rows, employees: eRes.data || [], lines, shiftOf, shift })

  const ty = cal?.get?.(today)
  const isOff = ty ? ty !== 'working' : [0, 6].includes(new Date(`${today}T00:00:00Z`).getUTCDay())

  /* กะนี้ไลน์ไหนเปิดบ้าง (ครอบครัวไลน์ของทุกใบ) — ล้ม = null (ไม่รู้) */
  const names = [...new Set(sheets.flatMap(s => getLineFamilyNames(lines, s.line_name).concat(s.line_name)))]
  const runs = await loadRunDays({ lineNames: names, from: today, to: today }).catch(() => null)
  const runSet = runs?.ok && runs.byKey ? (runs.byKey.get(`${today}|${shift}`) || new Set()) : null

  return { byLine, today, shift, isOff, runSet, truncated: !!cRes.truncated, error: null }
}
