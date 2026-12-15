/* 🔧 ตัวโหลด PM fails ของ /factory-map (2026-12-15) — ผลตรวจ PM ล่าสุดต่อแผน + ใบซ่อมที่ผูก
   ตัดสินที่ `utils/pmFailLine.js` (pure) · สถานะใบซ่อมใช้ `amNgFollowState` ชุดเดียวกับ AM fails
   🔴 ล้ม = `{ ok:false }` (จอคงค่าเดิม + ชิปแดง · ห้ามล้างเป็น "ไม่มี fail")
   · ใบซ่อมอ่านไม่ได้ ≠ ล้มทั้งก้อน — `moFollow.ok=false` ⇒ fail ทุกใบเป็น `unknown` (เหลือง + เขียนบนจอ) */
import { supabaseDR } from '../supabaseClient'
import { fetchByIds } from '../utils/fetchByIds'
import { latestPmResults } from '../utils/pmFailLine'
import { amNgFollowState } from './pmDailyStatus'
import { AM_MO_COLS } from './dailyAmBoard'

/**
 * @param {{ pmChecklists: {id:string}[], lineOfChecklist: Object<string,string> }} p  checklist ของทีม PM (ไม่ใช่ AM)
 * @returns {Promise<{ ok:true, byLine:Object, orphanFails:number, moOk:boolean } | { ok:false, error:any }>}
 */
export async function loadPmFails({ pmChecklists = [], lineOfChecklist = {} } = {}) {
  try {
    const ids = pmChecklists.map(c => c.id)
    const byLine = {}
    let orphanFails = 0
    if (!ids.length) return { ok: true, byLine, orphanFails, moOk: true }
    const r = await fetchByIds(ids, c => supabaseDR.from('inspections')
      .select('id, jig_id, checklist_id, status, inspected_at').in('checklist_id', c).in('status', ['pass', 'fail']))
    if (r.error) return { ok: false, error: r.error }
    if (r.truncated) return { ok: false, error: 'inspections truncated' }
    const latest = latestPmResults(r.rows)
    const failIds = Object.values(latest).filter(i => i.status === 'fail').map(i => i.id)

    const moFollow = { ok: true, moByInsp: {}, waiverByInsp: {} }
    if (failIds.length) {
      const mo = await fetchByIds(failIds, c => supabaseDR.from('mtn_orders').select(AM_MO_COLS).in('source_inspection_id', c))
      if (mo.error) moFollow.ok = false
      else for (const m of mo.rows) moFollow.moByInsp[m.source_inspection_id] = m
      const w = await fetchByIds(failIds, c => supabaseDR.from('inspections').select('id, mo_waived_reason').in('id', c))
      if (!w.error) for (const x of w.rows) if (x.mo_waived_reason) moFollow.waiverByInsp[x.id] = { reason: x.mo_waived_reason }
    }

    for (const c of pmChecklists) {
      const ln = lineOfChecklist[c.id]
      const ins = latest[c.id]
      const isFail = ins?.status === 'fail'
      if (!ln) { if (isFail) orphanFails++; continue }
      const e = (byLine[ln] ||= { plans: 0, fails: [] })
      e.plans++
      if (isFail) e.fails.push({ inspection_id: ins.id, jig_id: ins.jig_id, inspected_at: ins.inspected_at, follow: amNgFollowState(ins.id, moFollow) })
    }
    return { ok: true, byLine, orphanFails, moOk: moFollow.ok }
  } catch (e) {
    return { ok: false, error: e }
  }
}
