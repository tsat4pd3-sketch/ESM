/* 🛡️ Safety device รายไลน์ — ตัวตัดสินสีของแท็บ Safety บน /factory-map (2026-12-08 · คำสั่ง user)
   แหล่ง: หัวข้อตรวจ AM/PM ที่ติ๊ก `jig_checkpoints.is_safety_device` (ดู utils/safetyDevice.js)
   โหลดข้อมูล = `src/lib/safetyDeviceLoad.js` · ไฟล์นี้ pure (ไม่แตะ DB) · 📄 docs/modules/safety-device-check.md

   กติกา (user เลือก 08/12 "ผลตรวจล่าสุดต่อข้อ"):
     🔴 แดง   = ข้อ safety device ใดของไลน์ ผลตรวจล่าสุดเป็น NG
     🟡 เหลือง = ไม่มีข้อ NG แต่มีข้อที่ยังไม่เคยตรวจ / ตรวจแต่ไม่ได้ตอบ / แผนของใบนั้นเลยรอบ (planDueBucket = overdue)
     🟢 เขียว  = ทุกข้อผลล่าสุด OK และไม่มีใบเลยรอบ
     ⚪ เทา    = ไลน์ไม่มีข้อที่ติ๊ก safety device (ไม่ใช่ "ปกติ")
   · "ผลล่าสุด" = ใบตรวจที่ไม่ถูกตีกลับ (`approval_status !== 'rejected'`) ตาม `inspected_at` ล่าสุด
   · มีผลตรวจซ้ำ (`final_status`) = ใช้ผลตรวจซ้ำแทนผลแรก (กติกาเดียวกับใบพิมพ์ FM-JIG-003)
   · ข้อที่ไม่รู้ไลน์ = ห้ามทิ้งเงียบ → นับใน `orphan` ให้จอเขียนบอก */

export const SAFETY_LINE_STATES = ['ng', 'attention', 'ok', 'none']

/* สี hex ชุดเดียวกับ DT_COLOR/NO_DATA_COLOR ใน utils/lineLens.js (marker บนผังเป็น SVG) · tone = token สำหรับชิป/ข้อความ
   Andon: กระพริบเฉพาะแดง เหลืองนิ่ง (UI-CONVENTIONS) */
export const SAFETY_LINE_META = {
  ng:        { label: 'Safety device NG',              color: '#ef4444', tone: 'var(--red)',   blink: true },
  attention: { label: 'ยังไม่ตรวจ / เลยรอบ',            color: '#f59e0b', tone: 'var(--amber)', blink: false },
  ok:        { label: 'Safety device ปกติ',            color: '#22c55e', tone: 'var(--green)', blink: false },
  none:      { label: 'ไม่มีหัวข้อ Safety device',       color: '#6b7280', tone: 'var(--muted)', blink: false },
}

const NUMERIC = new Set(['variable', 'measure'])

/** คำตัดสินของผลตรวจ 1 แถว: 'ng' | 'ok' | 'blank' (ตรวจแต่ไม่ได้ตอบ) */
export function resultVerdict(res, cpType) {
  if (!res) return 'blank'
  if (res.final_status === 'fail') return 'ng'
  if (res.final_status === 'pass') return 'ok'
  if (NUMERIC.has(cpType)) {
    if (res.status === 'fail') return 'ng'
    if (res.status === 'pass' || res.status === 'warning') return 'ok'
    return 'blank'
  }
  const v = String(res.value_attribute || '').toLowerCase()
  if (v === 'ng') return 'ng'
  if (v === 'ok') return 'ok'
  return 'blank'
}

const tsOf = (res) => Date.parse(res?.inspections?.inspected_at || res?.inspected_at || res?.created_at || '') || 0

/** ผลล่าสุดต่อหัวข้อ — ข้ามใบที่ถูกตีกลับ */
export function latestByCheckpoint(results = []) {
  const out = {}
  for (const r of Array.isArray(results) ? results : []) {
    if (!r?.checkpoint_id) continue
    if ((r.inspections?.approval_status ?? r.approval_status) === 'rejected') continue
    const cur = out[r.checkpoint_id]
    if (!cur || tsOf(r) > tsOf(cur)) out[r.checkpoint_id] = r
  }
  return out
}

/**
 * สรุปรายไลน์
 * @param {object} p
 * @param {Array}  p.checkpoints     [{ id, checklist_id, type, name }] เฉพาะข้อที่ is_safety_device
 * @param {object} p.lineOfChecklist { [checklist_id]: line_name }
 * @param {Array}  p.results         แถว inspection_results (+ embed inspections{inspected_at, approval_status})
 * @param {object} p.planBucketOf    { [checklist_id]: bucket จาก planDueBucket }
 * @returns {{ byLine: Object<string, {state,total,ng,ok,never,blank,overdue,items}>, orphan: {total, ng} }}
 */
export function safetyDeviceByLine({ checkpoints = [], lineOfChecklist = {}, results = [], planBucketOf = {} } = {}) {
  const latest = latestByCheckpoint(results)
  const byLine = {}
  const orphan = { total: 0, ng: 0 }
  for (const cp of Array.isArray(checkpoints) ? checkpoints : []) {
    if (!cp?.id) continue
    const res = latest[cp.id]
    const verdict = res ? resultVerdict(res, cp.type) : 'never'
    const overdue = planBucketOf[cp.checklist_id] === 'overdue'
    const ln = lineOfChecklist[cp.checklist_id]
    if (!ln) { orphan.total++; if (verdict === 'ng') orphan.ng++; continue }
    const o = byLine[ln] || (byLine[ln] = { state: 'ok', total: 0, ng: 0, ok: 0, never: 0, blank: 0, overdue: 0, items: [] })
    o.total++
    o[verdict]++
    if (overdue) o.overdue++
    o.items.push({ id: cp.id, name: cp.name || '', checklist_id: cp.checklist_id, verdict, overdue,
      inspected_at: res ? (res.inspections?.inspected_at || res.inspected_at || null) : null })
  }
  for (const o of Object.values(byLine)) {
    o.state = o.ng ? 'ng' : (o.never || o.blank || o.overdue) ? 'attention' : 'ok'
    // ข้อ NG ขึ้นก่อน → ยังไม่ตรวจ/ไม่ได้ตอบ → OK
    const rank = { ng: 0, never: 1, blank: 2, ok: 3 }
    o.items.sort((a, b) => (rank[a.verdict] - rank[b.verdict]) || (b.overdue - a.overdue) || a.name.localeCompare(b.name, 'th'))
  }
  return { byLine, orphan }
}

/** สถานะของไลน์ (ไลน์ที่ไม่มีในผล = 'none' เทา · ห้ามตีเป็นปกติ) */
export const safetyLineState = (summary, lineName) => summary?.byLine?.[lineName]?.state || 'none'
