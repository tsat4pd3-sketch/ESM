/* 🔗 จับคู่ชื่อป้าย "นับรวมเฉพาะในกราฟ" (pure · เทส) — 17/12 คำสั่ง user "รวมเฉพาะในกราฟ"
   ใบซ่อม/ช่องเลือกคงชื่อเดิมที่คนแจ้งเลือก · กราฟ/พาเรโต/สรุป เรียก canonLabel() ให้ชื่อรองนับรวมกับชื่อหลัก
   · ตาราง DR `label_alias` (migration 20261217_label_alias_dr.sql) · อ่าน/เขียน `src/lib/labelAlias.js`
   · 🔴 จุดแสดงรายใบ (การ์ด/ตาราง/ใบพิมพ์/เจาะดู) ห้ามใช้ — ต้องเห็นชื่อที่คนแจ้งเลือกจริง
   📄 docs/modules/ai-assist.md §นับรวมในกราฟ */

const norm = s => String(s ?? '').trim()

/** แถวในตาราง → Map ชื่อรอง → ชื่อหลักปลายทาง (ไล่ต่อทอด a→b→c = a→c · วนกลับ = ไม่จับคู่) · ข้ามแถวที่ยกเลิกแล้ว */
export function aliasMap(rows) {
  const direct = new Map()
  for (const r of rows || []) {
    if (!r || r.removed_at) continue
    const a = norm(r.alias), m = norm(r.main)
    if (a && m && a !== m) direct.set(a, m)
  }
  const out = new Map()
  for (const a of direct.keys()) {
    let cur = a
    const seen = new Set([a])
    while (direct.has(cur)) {
      const nx = direct.get(cur)
      if (seen.has(nx)) { cur = null; break }
      seen.add(nx); cur = nx
    }
    if (cur && cur !== a) out.set(a, cur)
  }
  return out
}

/** ชื่อที่ใช้นับในกราฟ — ไม่มีคู่ = ชื่อเดิม (ตัดช่องว่างหัวท้าย) */
export const canonLabel = (map, label) => {
  const l = norm(label)
  return (l && map?.get(l)) || l
}

/** แผนบันทึกเมื่อคนกด "นับรวม" — ชื่อหลัก = ชื่อหลักปลายทางของป้ายที่เลือกเก็บ
 *  คืน { main, add:[ชื่อรอง], skip:[{label, why}] } · ชื่อรองที่เคยชี้ไปชื่อหลักอื่น = แทนที่ (lib ยกเลิกแถวเก่าให้) */
export function planAliases(keep, merged, map) {
  const main = canonLabel(map, keep)
  const add = [], skip = []
  for (const raw of merged || []) {
    const l = norm(raw)
    if (!l || l === norm(keep)) continue
    if (l === main) { skip.push({ label: l, why: 'เป็นชื่อหลักอยู่แล้ว' }); continue }
    if (canonLabel(map, l) === main) { skip.push({ label: l, why: 'นับรวมกันอยู่แล้ว' }); continue }
    if (!add.includes(l)) add.push(l)
  }
  return { main, add, skip }
}

/** กลุ่มที่ AI เสนอ แต่ทุกป้ายนับรวมกันอยู่แล้ว = ไม่ต้องโชว์ซ้ำ */
export function dropResolvedGroups(groups, map) {
  return (groups || []).filter(g => new Set((g?.labels || []).map(l => canonLabel(map, l))).size >= 2)
}
