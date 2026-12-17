/* 🌐 คำแปลเสริมจากฐาน (`i18n_overrides` · Main) — ตัวอ่าน/เขียน · กติกาอยู่ `src/utils/i18n.js` §คำแปลเสริม
   📄 docs/modules/ai-assist.md §แปลคำ · docs/modules/i18n.md */
import { supabase } from '../supabaseClient'
import fetchAllRows from '../utils/fetchAllRows'
import { addEnEntries } from '../utils/i18n'

/** ดึงชุดล่าสุดมาแทนชุดที่จำไว้ในเครื่อง · อ่านไม่ได้ = คงชุดเดิม (ไม่ล้าง) · คืน { n, error } */
export async function refreshEnOverrides() {
  const { data, error } = await fetchAllRows(supabase, 'i18n_overrides', 'th, en', q => q.order('th'))
  if (error) return { n: 0, error: error.message || String(error) }
  const map = {}
  for (const r of data || []) if (r?.th && r?.en) map[r.th] = r.en
  return { n: addEnEntries(map, { replace: true }), error: null }
}

/** บันทึกคำแปลที่คนตรวจแล้ว (upsert ตามคีย์ไทย) แล้วใช้ในเครื่องนี้ทันที · คืน { n, error } */
export async function saveEnOverrides(rows, byName) {
  const list = (rows || []).filter(r => r?.th && String(r.en || '').trim())
    .map(r => ({ th: r.th, en: String(r.en).trim(), source: r.edited ? 'manual' : 'ai', created_by_name: byName || null }))
  if (!list.length) return { n: 0, saved: [], error: 'ไม่มีคำแปลให้บันทึก' }
  const res = await supabase.from('i18n_overrides').upsert(list, { onConflict: 'th' }).select('th')
  if (res.error) return { n: 0, saved: [], error: res.error.message }
  const saved = new Set((res.data || []).map(r => r.th))
  addEnEntries(Object.fromEntries(list.filter(r => saved.has(r.th)).map(r => [r.th, r.en])))
  if (saved.size < list.length) return { n: saved.size, saved: [...saved], error: `บันทึกได้ ${saved.size}/${list.length} คำ (ที่เหลือไม่มีสิทธิ์หรือถูกปฏิเสธ)` }
  return { n: saved.size, saved: [...saved], error: null }
}

/** คำแปลเสริมทั้งหมดในฐาน (สำหรับคัดลอกลงไฟล์ en.js ถาวร) · คืน { rows:[{th,en}], error } */
export async function listEnOverrides() {
  const { data, error } = await fetchAllRows(supabase, 'i18n_overrides', 'th, en', q => q.order('th'))
  return { rows: data || [], error: error ? (error.message || String(error)) : null }
}
