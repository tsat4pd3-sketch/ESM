/* 🔗 ตัวอ่าน/เขียน "นับรวมเฉพาะในกราฟ" (DR `label_alias`) — กติกาอยู่ `src/utils/labelAlias.js`
   · อ่านไม่ได้ (เช่น ยังไม่ได้ลง migration) = ไม่จับคู่ ⇒ กราฟนับเหมือนเดิม (ไม่ทำหน้าพัง)
   · ทุกคำสั่งเขียนนับแถว (RLS ปฏิเสธ = 0 แถวไม่มี error · กฎเขียน DB ข้อ 2) · ไม่ throw
   📄 docs/modules/ai-assist.md §นับรวมในกราฟ */
import { useEffect, useMemo, useState } from 'react'
import { supabaseDR } from '../supabaseClient'
import { aliasMap, canonLabel } from '../utils/labelAlias'

/** คู่ที่ใช้งานอยู่ (ใหม่สุดก่อน) · คืน { rows, error } */
export async function loadAliases(registry = 'mtn_char') {
  const r = await supabaseDR.from('label_alias').select('id, alias, main, by_name, created_at')
    .eq('registry', registry).is('removed_at', null).order('created_at', { ascending: false })
  if (r.error) return { rows: [], error: r.error.message || String(r.error) }
  return { rows: r.data || [], error: null }
}

/** hook สำหรับจอกราฟ/สรุป — คืนฟังก์ชัน label → ชื่อที่ใช้นับ (ระหว่างโหลด/อ่านไม่ได้ = ชื่อเดิม) */
export function useCanonLabel(registry = 'mtn_char') {
  const [map, setMap] = useState(null)
  useEffect(() => {
    let alive = true
    loadAliases(registry).then(r => { if (alive) setMap(aliasMap(r.rows)) })
    return () => { alive = false }
  }, [registry])
  return useMemo(() => (label => canonLabel(map, label)), [map])
}

/** บันทึกตามแผน planAliases · ชื่อรองที่ชี้ชื่อหลักอื่นอยู่ = ยกเลิกแถวเก่าก่อน · คืน { ok, added, error } */
export async function saveAliases(registry, plan, actor = {}) {
  const now = new Date().toISOString()
  const errs = []
  let added = 0
  for (const alias of plan.add) {
    const old = await supabaseDR.from('label_alias').update({ removed_at: now, removed_by_name: actor.name || null })
      .eq('registry', registry).eq('alias', alias).is('removed_at', null).select('id')
    if (old.error) { errs.push(`${alias}: ${old.error.message}`); continue }
    const ins = await supabaseDR.from('label_alias').insert({ registry, alias, main: plan.main, by_name: actor.name || null }).select('id')
    if (ins.error || !ins.data?.length) {
      // เพิ่มคู่ใหม่ไม่สำเร็จ = คืนคู่เดิมที่เพิ่งยกเลิก (ไม่ให้ชื่อนี้หลุดจากการนับรวมเงียบๆ)
      const oldIds = (old.data || []).map(r => r.id)
      const back = oldIds.length
        ? await supabaseDR.from('label_alias').update({ removed_at: null, removed_by_name: null }).in('id', oldIds).select('id')
        : { data: [] }
      const lost = oldIds.length && (back.error || (back.data || []).length !== oldIds.length)
      errs.push(`${alias}: ${ins.error?.message || '0 แถว'}${lost ? ' · คืนคู่เดิมไม่สำเร็จ ชื่อนี้ไม่ถูกนับรวมแล้ว' : ''}`)
      continue
    }
    added += 1
  }
  return { ok: !errs.length && added === plan.add.length, added, error: errs.join(' · ') || null }
}

/** ยกเลิกการนับรวม 1 คู่ (ไม่ลบแถว) · คืน { ok, error } */
export async function removeAlias(id, actor = {}) {
  const r = await supabaseDR.from('label_alias').update({ removed_at: new Date().toISOString(), removed_by_name: actor.name || null })
    .eq('id', id).is('removed_at', null).select('id')
  if (r.error) return { ok: false, error: r.error.message }
  if (!r.data?.length) return { ok: false, error: 'ไม่มีแถวถูกแก้ (อาจถูกยกเลิกไปแล้ว หรือไม่มีสิทธิ์)' }
  return { ok: true, error: null }
}
