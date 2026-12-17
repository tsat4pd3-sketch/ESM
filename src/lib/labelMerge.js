/* 🔗 ตัวอ่าน/เขียนของ "รวมป้ายที่ซ้ำ" (DR) — กติกา/แผนอยู่ `src/utils/labelMerge.js` · 📄 docs/modules/ai-assist.md §รวมป้าย
   ลำดับเขียน (สำคัญ): ① จด `label_merge_log` ก่อน (ล้ม = หยุด ไม่แตะอะไร) ② ใบซ่อม ③ ทะเบียน ④ แผนผูกสัญญาณ ⑤ ปิดบันทึกผล
   · ใบซ่อมก่อนทะเบียน: ถ้าทะเบียนล้มกลางทาง ใบซ่อมจะใช้ชื่อที่ยังมีอยู่ในทะเบียน (ไม่ค้างชื่อที่ไม่มีใครรู้จัก)
   · ทุกคำสั่งนับแถว (RLS ปฏิเสธ UPDATE = 0 แถวไม่มี error · กฎเขียน DB ข้อ 2) · ไม่ throw */
import { supabaseDR } from '../supabaseClient'
import { fetchAllPages } from '../utils/fetchByIds'
import { MERGE_REGS, chunkIds } from '../utils/labelMerge'

const REG_COLS = {
  mtn_problem_types: 'id, characteristic, group_name, detail, team, is_active',
  dr_downtime_types: 'id, name_th, name_en, is_active, process_type, category, planned_cap_min, qa_policy, six_big_loss, waste_type, mo_problem_group, is_machine_breakdown',
}

/** อ่านทุกอย่างที่แผนต้องใช้ · error = ห้ามรวม (fail-closed) */
export async function loadMergeData(regKey, labels) {
  const reg = MERGE_REGS[regKey]
  if (!reg) return { error: 'ไม่รู้จักทะเบียนนี้' }
  const list = [...new Set((labels || []).map(s => String(s ?? '').trim()).filter(Boolean))]
  // ทะเบียน: อ่านทั้งตาราง (เล็ก) แล้วกรองเอง — ค่าในฐานอาจมีช่องว่างหัวท้าย `.in()` จะไม่เจอ
  const regRes = await fetchAllPages(() => supabaseDR.from(reg.src).select(REG_COLS[reg.src]))
  if (regRes.error || regRes.truncated) return { error: regRes.error || 'ทะเบียนใหญ่เกินเพดานการอ่าน' }
  const regRows = regRes.rows.filter(r => list.includes(String(r[reg.col] ?? '').trim()))
  let orders = [], reasonMaps = []
  if (reg.orderCol) {
    // ใบซ่อมที่ใช้ชื่อเหล่านี้ตรงตัว (แบบเดียวกับ cascadeRename ของ /mtn-repair) — นับไม่ครบ = ห้ามรวม
    const raw = [...new Set([...list, ...regRows.map(r => r[reg.col]).filter(Boolean)])]
    const r = await fetchAllPages(() => supabaseDR.from('mtn_orders').select(`id, mtn_dept, ${reg.orderCol}`).in(reg.orderCol, raw))
    if (r.error || r.truncated) return { error: r.error || 'ใบซ่อมที่ใช้ชื่อนี้มีมากเกินเพดานการอ่าน' }
    orders = r.rows.filter(o => list.includes(String(o[reg.orderCol] ?? '').trim()))
  }
  if (reg.fk) {
    const ids = regRows.map(r => r.id)
    if (ids.length) {
      const r = await supabaseDR.from('machine_reason_map').select('id, downtime_type_id').in('downtime_type_id', ids)
      if (r.error) return { error: r.error.message }
      reasonMaps = r.data || []
    }
  }
  return { error: null, regRows, orders, reasonMaps }
}

/** รวมจริงตามแผน · คืน { ok, logId, done:{orders,reg,maps}, error } */
export async function runMerge(regKey, keep, merged, plan, actor = {}) {
  const reg = MERGE_REGS[regKey]
  // ① จดก่อน — ล้ม = ไม่แตะอะไรเลย
  const ins = await supabaseDR.from('label_merge_log').insert({
    registry: regKey, keep_label: keep, merged_labels: merged,
    changes: { orderCol: reg.orderCol || null, orders: plan.orderChanges, reg: plan.regChanges, maps: plan.mapChanges },
    by_name: actor.name || null, by_uid: actor.uid || null, status: 'running',
  }).select('id')
  if (ins.error || !ins.data?.length) return { ok: false, error: `จดประวัติก่อนรวมไม่สำเร็จ — ยังไม่ได้แก้อะไร (${ins.error?.message || '0 แถว'})` }
  const logId = ins.data[0].id
  const done = { orders: 0, reg: 0, maps: 0 }
  const errs = []

  // ② ใบซ่อม — แก้ตาม id ที่นับไว้ + ยังเป็นค่าเดิม (ใบที่ถูกแก้ไประหว่างนั้นไม่โดนทับ)
  for (const c of plan.orderChanges) {
    for (const part of chunkIds(c.ids)) {
      const r = await supabaseDR.from('mtn_orders').update({ [reg.orderCol]: keep }).in('id', part).eq(reg.orderCol, c.from).select('id')
      if (r.error) { errs.push(`ใบซ่อม: ${r.error.message}`); break }
      done.orders += (r.data || []).length
    }
  }
  // ③ ทะเบียน — แถวละครั้ง (ไม่กี่แถว) · ต้องยังเป็นชื่อเดิม
  if (!errs.length) {
    for (const c of plan.regChanges) {
      const r = await supabaseDR.from(reg.src).update(c.after).eq('id', c.id).eq(reg.col, c.before[reg.col]).select('id')
      if (r.error) { errs.push(`ทะเบียน: ${r.error.message}`); break }
      done.reg += (r.data || []).length
    }
  }
  // ④ แผนผูกสัญญาณเครื่อง (ประเภท downtime)
  if (!errs.length) {
    for (const m of plan.mapChanges) {
      const r = await supabaseDR.from('machine_reason_map').update({ downtime_type_id: m.to }).eq('id', m.id).eq('downtime_type_id', m.from).select('id')
      if (r.error) { errs.push(`สัญญาณเครื่อง: ${r.error.message}`); break }
      done.maps += (r.data || []).length
    }
  }
  const full = !errs.length && done.orders === plan.counts.orders && done.reg === plan.counts.reg && done.maps === plan.counts.maps
  // ⑤ ปิดบันทึก — ล้มตรงนี้ไม่ย้อนงาน (แก้ไปแล้วจริง) แต่ต้องบอก
  const fin = await supabaseDR.from('label_merge_log').update({ status: full ? 'done' : 'partial', result: { ...done, errors: errs } })
    .eq('id', logId).select('id')
  if (fin.error || !fin.data?.length) errs.push('ปิดบันทึกประวัติไม่สำเร็จ (งานรวมทำไปแล้ว)')
  return { ok: full, logId, done, error: errs.join(' · ') || (full ? null : 'แก้ได้ไม่ครบทุกแถว — บางแถวถูกแก้ไประหว่างนั้นหรือไม่มีสิทธิ์') }
}

/** บันทึกหมวดที่คนติ๊กรับจาก AI ลงใบซ่อม (`problem_group`) — จดประวัติก่อนเขียน ย้อนได้จาก /ai-assist
 *  · แก้เฉพาะใบที่ค่ายังเป็นค่าเดิม (ใบที่มีคนแก้ไประหว่างนั้นไม่โดนทับ) · คืน { ok, logId, done, error } */
export async function runClassifyApply(plan, actor = {}) {
  if (!plan?.orderChanges?.length) return { ok: false, error: 'ไม่มีใบที่จะบันทึก' }
  const cats = [...new Set(plan.orderChanges.map(c => c.to))]
  const ins = await supabaseDR.from('label_merge_log').insert({
    registry: 'mo_classify', keep_label: cats.join(', ').slice(0, 300),
    merged_labels: [...new Set(plan.orderChanges.map(c => c.from ?? '(ว่าง)'))],
    changes: { orderCol: 'problem_group', orders: plan.orderChanges, reg: [], maps: [] },
    by_name: actor.name || null, by_uid: actor.uid || null, status: 'running',
  }).select('id')
  if (ins.error || !ins.data?.length) return { ok: false, error: `จดประวัติก่อนบันทึกไม่สำเร็จ — ยังไม่ได้แก้อะไร (${ins.error?.message || '0 แถว'})` }
  const logId = ins.data[0].id
  let done = 0
  const errs = []
  for (const c of plan.orderChanges) {
    for (const part of chunkIds(c.ids)) {
      let q = supabaseDR.from('mtn_orders').update({ problem_group: c.to }).in('id', part)
      q = c.from == null ? q.is('problem_group', null) : q.eq('problem_group', c.from)
      const r = await q.select('id')
      if (r.error) { errs.push(r.error.message); break }
      done += (r.data || []).length
    }
    if (errs.length) break
  }
  const full = !errs.length && done === plan.count
  const fin = await supabaseDR.from('label_merge_log').update({ status: full ? 'done' : 'partial', result: { orders: done, errors: errs } })
    .eq('id', logId).select('id')
  if (fin.error || !fin.data?.length) errs.push('ปิดบันทึกประวัติไม่สำเร็จ (บันทึกหมวดไปแล้ว)')
  return { ok: full, logId, done, error: errs.join(' · ') || (full ? null : 'บันทึกได้ไม่ครบ — บางใบถูกแก้ไประหว่างนั้น') }
}

/** ประวัติการรวมล่าสุด */
export async function loadMergeLog(limit = 20) {
  const r = await supabaseDR.from('label_merge_log')
    .select('id, registry, keep_label, merged_labels, by_name, created_at, status, result, undone_at, undone_by_name')
    .order('created_at', { ascending: false }).limit(limit)
  return { rows: r.data || [], error: r.error?.message || null }
}

/** ย้อนการรวม 1 ครั้ง — คืนค่าเดิมทุกแถวที่จดไว้ (เฉพาะแถวที่ยังเป็นค่าที่เรารวมไว้ · ที่ถูกแก้ต่อแล้วไม่ทับ) */
export async function undoMerge(logId, actor = {}) {
  const g = await supabaseDR.from('label_merge_log').select('id, registry, keep_label, changes, undone_at').eq('id', logId).maybeSingle()
  if (g.error || !g.data) return { ok: false, error: g.error?.message || 'ไม่พบประวัติ' }
  if (g.data.undone_at) return { ok: false, error: 'ย้อนไปแล้ว' }
  const reg = MERGE_REGS[g.data.registry]
  if (!reg) return { ok: false, error: 'ไม่รู้จักทะเบียนนี้' }
  const ch = g.data.changes || {}
  const keep = g.data.keep_label
  const done = { orders: 0, reg: 0, maps: 0 }
  const errs = []
  for (const m of ch.maps || []) {
    const r = await supabaseDR.from('machine_reason_map').update({ downtime_type_id: m.from }).eq('id', m.id).eq('downtime_type_id', m.to).select('id')
    if (r.error) { errs.push(r.error.message); break }
    done.maps += (r.data || []).length
  }
  for (const c of ch.reg || []) {
    const r = await supabaseDR.from(reg.src).update(c.before).eq('id', c.id).eq(reg.col, keep).select('id')
    if (r.error) { errs.push(r.error.message); break }
    done.reg += (r.data || []).length
  }
  for (const c of ch.orders || []) {
    for (const part of chunkIds(c.ids)) {
      // จัดหมวด (mo_classify) มีหลายหมวดในครั้งเดียว ⇒ ปลายทางอยู่ที่ก้อน (`c.to`) · รวมป้าย = keep
      const r = await supabaseDR.from('mtn_orders').update({ [reg.orderCol]: c.from }).in('id', part).eq(reg.orderCol, c.to ?? keep).select('id')
      if (r.error) { errs.push(r.error.message); break }
      done.orders += (r.data || []).length
    }
  }
  if (!errs.length) {
    const u = await supabaseDR.from('label_merge_log').update({ undone_at: new Date().toISOString(), undone_by_name: actor.name || null, undo_result: done })
      .eq('id', logId).is('undone_at', null).select('id')
    if (u.error || !u.data?.length) errs.push('บันทึกว่าย้อนแล้วไม่สำเร็จ')
  }
  return { ok: !errs.length, done, error: errs.join(' · ') || null }
}
