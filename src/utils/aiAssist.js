/* 🤖 aiAssist — ของกลางฝั่งจอของ "ผู้ช่วย AI ฟรี" (Gemini ผ่าน Edge Function `ai-assist` · Main · 2026-12-15)
   pure ล้วน (ไม่ import supabase) · ตัวเรียกจริงอยู่ `src/lib/aiAssist.js` · 📄 docs/modules/ai-assist.md

   🔴 กติกา (ห้ามหลุด):
   1. ผล AI = "ข้อเสนอ" เสมอ — **ห้ามเขียนลงฐานเองโดยไม่มีคนกด** (กฎ "ห้ามเขียนผลเดากลับฐาน" mtn-problem-analysis.md)
      · 16/12 user "แนะนำและทำอะไรต่อได้": ข้อเสนอมีปุ่มลงมือต่อได้ — **คนเห็นรายการ เลือก/แก้ แล้วกดเอง** ·
        การเขียนที่แก้ข้อมูลเดิม (รวมป้าย · บันทึกหมวดลงใบ) จด `label_merge_log` ก่อนเสมอ ⇒ ย้อนได้ (`src/lib/labelMerge.js`)
   2. AI ห้ามตั้ง/ตั้งชื่อหมวดใหม่ — classify เลือกจากลิสต์ที่ส่งไปเท่านั้น · duplicates แค่ชี้กลุ่ม คนเลือกป้ายที่เก็บเอง
   3. AI ล่ม/โควต้าเต็ม = จอบอกเหตุผล (ห้ามเงียบ) และงานหลักต้องทำต่อได้ (ไม่มีจอไหนรอ AI ก่อนบันทึก)
   4. ส่งออกไป Google = ข้อความที่จอเขียนบอกไว้เท่านั้น (Gemini free อาจเอาไปปรับปรุงโมเดล) */

/** ต้องตรงกับ TASKS ใน supabase/functions/ai-assist/index.ts (เทสอ่านไฟล์นั้นเทียบ) */
export const AI_TASKS = ['classify', 'draft8d', 'whywhy', 'translate', 'duplicates']

/** เพดานต่อครั้ง — ตรงกับฝั่ง edge (เกินถูกตัดที่ server อยู่แล้ว · ตรงนี้ไว้แบ่งชุดฝั่งจอ) */
export const AI_LIMITS = { classifyItems: 40, classifyText: 300, translateTexts: 60, translateLen: 200, duplicateLabels: 250 }

/** ข้อความบอกผู้ใช้ว่าส่งอะไรออกไป (ใช้ชุดเดียวทุกจอ) */
export const AI_PRIVACY_NOTE = 'ส่งเฉพาะข้อความในช่องที่ระบุไปให้ AI ฟรีของ Google (Gemini) — อาจถูกใช้ปรับปรุงโมเดล · ห้ามใส่ข้อมูลลับ/ชื่อลูกค้า/ราคา'

/** ป้ายผล AI บนจอ (ให้เห็นว่าเป็นข้อเสนอ ไม่ใช่ข้อมูลจริง) */
export const AI_BADGE = '🤖 AI เสนอ'

/** ผลจาก AI ที่ต้องเป็นลิสต์ — ผิดรูป (object/null) = ลิสต์ว่าง ห้ามทำจอพัง (เจอ 16/12: object → "is not iterable" ทั้งหน้า) */
export const asList = x => (Array.isArray(x) ? x : [])

/* ── ① เดาหมวด ─────────────────────────────────────────────────────────── */

/** แบ่งแถวเป็นชุดละ ≤ classifyItems · ข้ามแถวที่ไม่มีข้อความ (ไม่มีอะไรให้ AI อ่าน) */
export function classifyBatches(rows, { idOf = r => r.id, textOf, size = AI_LIMITS.classifyItems } = {}) {
  const items = []
  for (const r of rows || []) {
    const text = String(textOf(r) || '').replace(/\s+/g, ' ').trim().slice(0, AI_LIMITS.classifyText)
    const id = idOf(r)
    if (id == null || text.length < 3) continue
    items.push({ id: String(id), text })
  }
  const out = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return { batches: out, skipped: (rows?.length || 0) - items.length }
}

/** เกณฑ์ขั้นต่ำที่จอยอมโชว์ว่า "AI เสนอหมวด" — ต่ำกว่านี้ถือว่า AI ไม่แน่ใจ (ตกถังดีกว่าเดาผิด · mtn-problem-analysis §รอบ 3) */
export const CLASSIFY_MIN_CONF = 0.6

/** รวมผลหลายชุดเป็น Map id → { category, confidence, reason } (เฉพาะที่ผ่านเกณฑ์) + นับที่ AI ไม่แน่ใจ */
export function mergeClassify(results, { minConf = CLASSIFY_MIN_CONF } = {}) {
  const map = new Map()
  let unsure = 0
  for (const r of asList(results)) {
    if (r?.category && (r.confidence ?? 0) >= minConf) map.set(String(r.id), r)
    else unsure++
  }
  return { map, unsure }
}

/* ── ④ แปล ไทย → อังกฤษ ────────────────────────────────────────────────── */

const HAS_THAI = /[฀-๿]/

/** คำที่ยังไม่มีคำแปล (จาก trMissing()) → ตัดซ้ำ/ไม่มีอักษรไทย/ยาวเกิน แล้วเรียง */
export function translateQueue(missing) {
  return [...new Set([...(missing || [])].map(s => String(s ?? '').trim()))]
    .filter(s => s && HAS_THAI.test(s) && s.length <= AI_LIMITS.translateLen)
    .sort((a, b) => a.localeCompare(b, 'th'))
}

const esc = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')

/** ผลแปล → บรรทัดโค้ดสำหรับวางใน src/i18n/en.js (ย้ายคำแปลเสริมจากฐานลงไฟล์ถาวร · คนตรวจก่อนวาง) */
export function enLines(results) {
  return asList(results).filter(r => r?.th && r?.en).map(r => `  '${esc(r.th)}': '${esc(r.en)}',`).join('\n')
}

/* ── ⑤ ป้ายที่อาจซ้ำ ───────────────────────────────────────────────────── */

/** ป้ายในทะเบียน → ลิสต์ไม่ซ้ำ เรียง (ส่งให้ AI) */
export function duplicateInput(labels) {
  return [...new Set((labels || []).map(s => String(s ?? '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'th')).slice(0, AI_LIMITS.duplicateLabels)
}

/** คำกว้างที่บอกแค่ว่า "มีปัญหา" ไม่บอกว่าปัญหาอะไร (17/12 คำสั่ง user: ไม่ให้ AI จับคู่ป้ายกว้างกับป้ายชัด)
 *  มีปัญหา (รวมที่พิมพ์ผิด มัปัญหา/มีปํญหา) · อื่นๆ · ไม่ระบุ · "ผิดปกติ" ที่ตามหลังช่องว่าง/ต้นข้อความ/คำว่าทำงาน
 *  ("ความร้อนสูงผิดปกติ" "สั่นผิดปกติ" บอกอาการแล้ว = ไม่นับว่ากว้าง) */
const BROAD_RE = /ม[ีั]ป[ัํ]ญหา|อื่น\s*ๆ|ไม่ระบุ|(^|\s|ทำงาน)ผิดปกติ/
export const isBroadLabel = label => BROAD_RE.test(String(label ?? ''))

/** กลุ่มที่ AI เสนอ → แยกป้ายกว้างออกจากกลุ่มที่ปนป้ายชัด
 *  กลุ่มที่ปนกัน: ตัดป้ายกว้างออก (เหลือป้ายชัดไม่ถึง 2 = ทิ้งกลุ่ม) · ป้ายกว้างไปอยู่ broad พร้อมป้ายชัดที่ AI จับคู่ไว้ (near)
 *  กลุ่มที่เป็นป้ายกว้างล้วน หรือป้ายชัดล้วน = คงไว้ตามเดิม */
export function splitBroadGroups(groups) {
  const kept = []
  const near = new Map()
  for (const g of asList(groups)) {
    const labels = asList(g?.labels)
    const broad = labels.filter(isBroadLabel)
    const sharp = labels.filter(l => !isBroadLabel(l))
    if (!broad.length || !sharp.length) { kept.push(g); continue }
    for (const b of broad) near.set(b, [...new Set([...(near.get(b) || []), ...sharp])])
    if (sharp.length >= 2) kept.push({ ...g, labels: sharp })
  }
  const broad = [...near].map(([label, n]) => ({ label, near: n })).sort((a, b) => a.label.localeCompare(b.label, 'th'))
  return { groups: kept, broad }
}

/* ── ③ Why-Why ─────────────────────────────────────────────────────────── */

/** เติมข้อเสนอ Why-Why ลงเฉพาะช่องว่าง (ช่องที่คนเขียนแล้วห้ามทับ) · คืน array ใหม่ */
export function fillEmptyWhys(current, proposed, max = 5) {
  const out = [...(current || [])]
  const queue = [...(proposed || [])].filter(Boolean)
  for (let i = 0; i < max && queue.length; i++) {
    if (!String(out[i] ?? '').trim()) out[i] = queue.shift()
    else queue.shift()
  }
  return out
}

/* ── ทั่วไป ────────────────────────────────────────────────────────────── */

/** ข้อความผิดพลาดจากท่อ → ข้อความบนจอ (ไม่ throw) */
export function aiErrorText(err) {
  const m = String(err || '').trim()
  if (!m) return 'AI ใช้ไม่ได้ตอนนี้'
  if (/GEMINI_API_KEY/.test(m)) return 'ยังไม่ได้ตั้งคีย์ AI (GEMINI_API_KEY) ที่ Supabase MAIN'
  if (/ai:assist|ไม่มีสิทธิ์/.test(m)) return 'บัญชีนี้ยังไม่มีสิทธิ์ใช้ผู้ช่วย AI (ai:assist)'
  return `AI ใช้ไม่ได้: ${m.slice(0, 120)}`
}
