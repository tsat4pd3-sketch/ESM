/* 🤖 aiAssist — เรียก Edge Function `ai-assist` (Main · Gemini free) · ไม่ throw
   คืน `{ ok: true, result }` | `{ ok: false, error }` (error = ข้อความพร้อมโชว์บนจอ ผ่าน aiErrorText)
   กติกา/ข้อห้าม → src/utils/aiAssist.js · 📄 docs/modules/ai-assist.md */
import { supabase } from '../supabaseClient'
import { aiErrorText } from '../utils/aiAssist'

const TIMEOUT_MS = 48_000   // ต้องมากกว่ารอฝั่ง Edge Function (40 วิ + ลองซ้ำ)

export async function aiAssist(task, input) {
  let res
  try {
    res = await Promise.race([
      supabase.functions.invoke('ai-assist', { body: { task, input } }),
      new Promise(r => setTimeout(() => r({ error: { message: 'หมดเวลารอ AI' } }), TIMEOUT_MS)),
    ])
  } catch (e) { res = { error: e } }

  if (res?.error) {
    /* FunctionsHttpError เก็บข้อความจริงไว้ใน response body */
    let msg = res.error?.message || String(res.error)
    try { const b = await res.error?.context?.json?.(); if (b?.error) msg = b.error } catch { /* ใช้ข้อความเดิม */ }
    return { ok: false, error: aiErrorText(msg) }
  }
  if (!res?.data?.ok) return { ok: false, error: aiErrorText(res?.data?.error) }
  return { ok: true, result: res.data.result }
}
