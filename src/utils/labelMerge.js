/* 🔗 labelMerge — "รวมป้ายที่ซ้ำ" ในทะเบียน (ต่อจาก AI ชี้ป้ายซ้ำ · 2026-12-16 · คำสั่ง user
   "แนะนำและทำอะไรต่อได้จะดีกว่าแค่แนะนำ" + เคาะ "ใบเก่าเปลี่ยนตาม")
   pure ล้วน (ไม่ import supabase) · ตัวอ่าน/เขียนจริงอยู่ `src/lib/labelMerge.js` · 📄 docs/modules/ai-assist.md §รวมป้าย

   🔴 กติกา:
   1. คนเลือก "ป้ายที่จะเก็บ" เอง — AI แค่ชี้กลุ่ม · ไม่มีการรวมอัตโนมัติ
   2. ทะเบียนจับคู่ด้วยข้อความ (ทะเบียนปัญหา MO) ⇒ ต้องแก้ปลายทาง (`mtn_orders`) ครบในคราวเดียว
      นับไม่ได้/นับไม่ครบ = ห้ามรวม (fail-closed · CLAUDE.md "ทะเบียนที่จับคู่ด้วยข้อความ")
   3. ประเภท downtime ผูก FK ⇒ **ไม่แตะ `downtime_logs` เลย** — เปลี่ยนชื่อแถวซ้ำเป็นชื่อที่เก็บ + ปิดใช้
      ⇒ ประวัติคงค่าตั้งเดิมของแถวนั้น (หมวด/เพดาน/นโยบาย QA) · พาเรโตที่จับกลุ่มด้วยชื่อรวมเป็นแท่งเดียว
      · แผนผูกสัญญาณเครื่อง (`machine_reason_map`) ย้ายไปแถวที่เก็บ (ไม่งั้นเครื่องสร้างใบด้วยประเภทที่ปิดแล้ว)
   4. ทุกการรวมจด `label_merge_log` (DR) **ก่อน**เขียน — id ทุกแถว + ค่าเดิม ⇒ ย้อนได้ทั้งก้อน
   5. แถวของทีมช่างอื่นที่ผู้กดแก้ไม่ได้ = บล็อกทั้งก้อน (รวมครึ่งเดียว = พาเรโตแตกต่อ) */

/** ทะเบียนที่รวมได้ — `src` = ตารางทะเบียน · `col` = คอลัมน์ชื่อป้าย · `orderCol` = สำเนาข้อความในใบซ่อม
 *  (คีย์ `src` ไม่ใช้ `table` — ด่าน realtime สแกน `table: '…'`) */
export const MERGE_REGS = Object.freeze({
  mtn_char:  { src: 'mtn_problem_types', col: 'characteristic', orderCol: 'problem_characteristic', teamed: true },
  mtn_group: { src: 'mtn_problem_types', col: 'group_name',     orderCol: 'problem_group',          teamed: true },
  dt_type:   { src: 'dr_downtime_types', col: 'name_th',        fk: true },
  /* ไม่ใช่การรวมป้าย — คนกดรับหมวดที่ AI เดาให้ใบซ่อมที่ตกหมวด (/mtn-analysis) · จดลงประวัติชุดเดียวกันเพื่อย้อนได้ */
  mo_classify: { src: 'mtn_orders', col: 'problem_group', orderCol: 'problem_group', classify: true },
})

/** รายการที่คนติ๊กรับจาก AI → ก้อนแก้ใบซ่อมจัดตาม (ค่าเดิม → หมวดใหม่) · แถวที่ทีมแก้ไม่ได้ = ข้าม (นับคืนให้จอบอก)
 *  items = [{ id, from (ค่า problem_group เดิมตามตัวอักษร · null ได้), to, team }] */
export function planClassifyApply(items, canTeam = () => true) {
  const groups = new Map(), locked = []
  for (const it of items || []) {
    const to = norm(it?.to)
    if (!it?.id || !to) continue
    if (!canTeam(it.team || '')) { locked.push(it); continue }
    const from = it.from == null ? null : String(it.from)
    const k = `${from ?? '\u0000'}→${to}`
    if (!groups.has(k)) groups.set(k, { from, to, ids: [] })
    groups.get(k).ids.push(it.id)
  }
  const orderChanges = [...groups.values()]
  return { orderChanges, locked, count: orderChanges.reduce((s, c) => s + c.ids.length, 0) }
}

/** ค่าตั้งของประเภท downtime ที่ "เปลี่ยนความหมายของตัวเลข" — ต่างกัน = เตือนก่อนรวม (ไม่บล็อก: ประวัติยังใช้ค่าของแถวเดิม) */
export const DT_SETTING_COLS = ['category', 'planned_cap_min', 'qa_policy', 'six_big_loss', 'waste_type', 'mo_problem_group', 'is_machine_breakdown']

const norm = v => String(v ?? '').trim()
const same = (a, b) => (a ?? null) === (b ?? null) || norm(a) === norm(b)

/**
 * วางแผนว่าจะแก้แถวไหนบ้าง (ยังไม่เขียนอะไร)
 * @param {string} regKey  คีย์ใน MERGE_REGS
 * @param {string} keep    ป้ายที่จะเก็บ
 * @param {string[]} merged ป้ายที่จะรวมเข้า keep
 * @param {{ regRows:any[], orders?:any[], reasonMaps?:any[] }} data  แถวทะเบียนที่ชื่อเป็น keep/merged · ใบซ่อมที่ใช้ป้าย merged · แผนผูกสัญญาณ
 * @param {(team:string)=>boolean} [canTeam]  แก้แถวของทีมนี้ได้ไหม (ไม่ส่ง = ได้ทุกทีม)
 * @returns {{ blocks:string[], warns:string[], regChanges:any[], orderChanges:{from:string,ids:string[]}[], mapChanges:any[], counts:object }}
 */
export function planMerge(regKey, keep, merged, data, canTeam = () => true) {
  const reg = MERGE_REGS[regKey]
  const blocks = [], warns = []
  const K = norm(keep)
  const D = [...new Set((merged || []).map(norm).filter(x => x && x !== K))]
  const out = { blocks, warns, regChanges: [], orderChanges: [], mapChanges: [], counts: { reg: 0, orders: 0, maps: 0, teams: {} } }
  if (!reg) { blocks.push('ไม่รู้จักทะเบียนนี้'); return out }
  if (!K) { blocks.push('ยังไม่ได้เลือกป้ายที่จะเก็บ'); return out }
  if (!D.length) { blocks.push('ไม่มีป้ายที่จะรวม'); return out }
  const rows = Array.isArray(data?.regRows) ? data.regRows : []
  const keepRows = rows.filter(r => norm(r[reg.col]) === K)
  if (!keepRows.length) blocks.push(`ไม่พบป้าย "${K}" ในทะเบียน — อาจถูกเปลี่ยนชื่อไปแล้ว รีเฟรชแล้วลองใหม่`)
  const dRows = rows.filter(r => D.includes(norm(r[reg.col])))
  const missing = D.filter(d => !dRows.some(r => norm(r[reg.col]) === d))
  if (missing.length) warns.push(`ไม่พบในทะเบียน: ${missing.join(', ')} (ข้าม)`)

  const lockedTeams = new Set()
  const teamOk = t => { const ok = canTeam(t || ''); if (!ok) lockedTeams.add(t || ''); return ok }

  if (reg.fk) {
    // ── ประเภท downtime: เปลี่ยนชื่อแถวซ้ำ + ปิดใช้ · ย้ายแผนผูกสัญญาณไปแถวที่เก็บ (process เดียวกัน) ──
    const activeKeep = keepRows.filter(r => r.is_active !== false)
    for (const r of dRows) {
      const target = activeKeep.find(k => same(k.process_type, r.process_type))
        || (activeKeep.length === 1 && !r.process_type ? activeKeep[0] : null)
      const diffs = target ? DT_SETTING_COLS.filter(c => !same(r[c], target[c])) : []
      if (diffs.length) warns.push(`"${r[reg.col]}" ตั้งค่าต่างจาก "${K}": ${diffs.join(', ')} — ประวัติเดิมยังใช้ค่าของแถวเดิม รายการใหม่จะใช้ค่าของ "${K}"`)
      out.regChanges.push({ id: r.id, before: { name_th: r.name_th, name_en: r.name_en ?? null, is_active: r.is_active !== false },
        after: { name_th: K, name_en: target?.name_en ?? r.name_en ?? null, is_active: false } })
      const maps = (data?.reasonMaps || []).filter(m => m.downtime_type_id === r.id)
      if (maps.length && !target) blocks.push(`"${r[reg.col]}" ผูกกับสัญญาณเครื่อง ${maps.length} รายการ แต่ไม่มี "${K}" ที่ใช้กับกระบวนการเดียวกัน (${r.process_type || 'ไม่ระบุ'}) — ย้ายสัญญาณไม่ได้`)
      for (const m of maps) if (target) out.mapChanges.push({ id: m.id, from: r.id, to: target.id })
    }
  } else {
    // ── ทะเบียนปัญหา MO: เปลี่ยนข้อความในทะเบียน + ใบซ่อม · แถวที่จะซ้ำเป๊ะกับแถวที่เก็บ = ปิดใช้ด้วย ──
    for (const r of dRows) {
      if (reg.teamed) teamOk(r.team)
      const dupOfKeep = reg.col === 'characteristic' && keepRows.some(k =>
        k.is_active !== false && same(k.detail, r.detail) && same(k.team, r.team))
      out.regChanges.push({ id: r.id, before: { [reg.col]: r[reg.col], is_active: r.is_active !== false },
        after: { [reg.col]: K, is_active: dupOfKeep ? false : r.is_active !== false } })
    }
    if (reg.col === 'characteristic') {
      const gk = new Set(keepRows.map(r => norm(r.group_name)).filter(Boolean))
      const gd = new Set(dRows.map(r => norm(r.group_name)).filter(Boolean))
      const other = [...gd].filter(g => !gk.has(g))
      if (gk.size && other.length) warns.push(`ป้ายที่รวมอยู่คนละกลุ่มกับ "${K}" (${other.join(', ')}) — ใบซ่อมเก่าคงกลุ่มเดิม`)
    }
    const byFrom = new Map()
    for (const o of data?.orders || []) {
      const from = norm(o[reg.orderCol])
      if (!D.includes(from)) continue
      teamOk(o.mtn_dept)
      const t = norm(o.mtn_dept)
      out.counts.teams[t] = (out.counts.teams[t] || 0) + 1
      if (!byFrom.has(from)) byFrom.set(from, [])
      byFrom.get(from).push(o.id)
    }
    // เก็บค่าเดิม "ตามตัวอักษรในใบ" (ไม่ใช่ค่าที่ trim) — ย้อนกลับต้องได้ค่าเดิมเป๊ะ
    for (const [from, ids] of byFrom) out.orderChanges.push({ from, ids })
  }
  if (lockedTeams.size) blocks.push(`มีรายการของทีมที่คุณแก้ไม่ได้ (${[...lockedTeams].map(t => t || 'ไม่ระบุทีม').join(', ')}) — รวมครึ่งเดียวพาเรโตจะยังแตก ให้คนที่มีสิทธิ์ทุกทีมเป็นคนรวม`)
  out.counts.reg = out.regChanges.length
  out.counts.orders = out.orderChanges.reduce((s, c) => s + c.ids.length, 0)
  out.counts.maps = out.mapChanges.length
  if (!out.regChanges.length && !out.counts.orders) blocks.push('ไม่มีแถวที่ต้องแก้')
  return out
}

/** ข้อความยืนยันก่อนรวม (บอกครบ: รวมอะไร · กี่แถว · กระทบอะไร) · `teamName` = คีย์ทีม → ชื่อทีม (`deptNameOf`) */
export function mergeConfirmText(regLabel, keep, merged, plan, { teamName = t => t } = {}) {
  const teams = Object.entries(plan.counts.teams || {}).sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `   · ${t ? (teamName(t) || t) : 'ไม่ระบุทีม'} ${n} ใบ`).join('\n')
  return [
    `รวมป้ายใน "${regLabel}"`,
    `เก็บ: "${keep}"`,
    `รวมเข้ามา: ${merged.map(m => `"${m}"`).join(', ')}`,
    '',
    `· แถวในทะเบียน ${plan.counts.reg} แถว (เปลี่ยนชื่อ${plan.regChanges.some(c => c.after.is_active === false) ? ' + ปิดใช้แถวที่ซ้ำ' : ''})`,
    plan.counts.orders ? `· ใบแจ้งซ่อมเก่า ${plan.counts.orders} ใบ เปลี่ยนเป็น "${keep}"\n${teams}` : '',
    plan.counts.maps ? `· สัญญาณเครื่อง ${plan.counts.maps} รายการ ย้ายไปผูกกับ "${keep}"` : '',
    ...(plan.warns.length ? ['', ...plan.warns.map(w => `⚠️ ${w}`)] : []),
    '',
    'ระบบจดทุกแถวที่แก้ไว้ — ย้อนกลับได้จากประวัติการรวมด้านล่าง',
  ].filter(s => s !== '').join('\n').replace(/\n\n+/g, '\n\n')
}

/** ป้ายในกลุ่มที่ AI ชี้ → ป้ายที่ควรเสนอให้เก็บเป็นค่าตั้งต้น (ใช้บ่อยสุด · เท่ากัน = ตัวแรก) — คนเปลี่ยนได้ */
export function suggestKeep(labels, usage = {}) {
  const list = (labels || []).map(norm).filter(Boolean)
  return list.reduce((best, l) => ((usage[l] || 0) > (usage[best] || 0) ? l : best), list[0] || '')
}

/** ต่อ id เป็นก้อน (กันเพดาน URL ของ `.in()` · กฎเขียน DB ข้อ 5) */
export function chunkIds(ids, size = 120) {
  const out = []
  for (let i = 0; i < (ids || []).length; i += size) out.push(ids.slice(i, i + size))
  return out
}
