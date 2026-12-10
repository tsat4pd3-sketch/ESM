/* 🤖 askBotAi — ส่งคำถามให้ AI (Gemini ผ่าน Edge Function `askbot-ai` · Main) เลือกเครื่องมือ (ต้นแบบ 09/12)
   คืน `{ q: { text, intent } | null, note }`
   · `q` = คำถามมาตรฐานที่จะส่งเข้า answerQuestion() เดิม (ตัวเลขมาจากเครื่องมือเดิมเท่านั้น)
   · `q = null` = ถอยไปใช้คำที่คนพิมพ์ + แบบจับคำ · `note` = บอกบนจอว่าเกิดอะไร (ห้ามถอยเงียบ)
   ไม่ throw · 📄 docs/modules/askbot.md §ขั้น AI */
import { supabase } from '../supabaseClient'
import { geminiBody, aiCallsToMessage, firstToolCall, toolCallToQuestion } from '../utils/askBotLlm'

const TIMEOUT_MS = 35_000   // ต้องมากกว่ารอฝั่ง Edge Function (28 วิ) · 09/12 ลองจริง 15 วิไม่พอ

export async function aiRoute(question, { today, shiftNow = null } = {}) {
  let res
  try {
    res = await Promise.race([
      supabase.functions.invoke('askbot-ai', { body: { gemini: geminiBody(question, { today, shiftNow }) } }),
      new Promise(r => setTimeout(() => r({ error: { message: 'หมดเวลารอ AI' } }), TIMEOUT_MS)),
    ])
  } catch (e) { res = { error: e } }

  if (res?.error) {
    /* FunctionsHttpError เก็บข้อความจริงไว้ใน response body */
    let msg = res.error?.message || String(res.error)
    try { const b = await res.error?.context?.json?.(); if (b?.error) msg = b.error } catch { /* ใช้ข้อความเดิม */ }
    return { q: null, note: `🤖 AI ใช้ไม่ได้ (${String(msg).slice(0, 100)}) — ตอบแบบจับคำแทน` }
  }
  const call = firstToolCall(aiCallsToMessage(res?.data?.calls))
  if (!call) return { q: null, note: '🤖 AI ไม่เจอเครื่องมือที่ตรงคำถาม — ลองแบบจับคำแทน' }
  const q = toolCallToQuestion(call, { today, shiftNow })
  if (!q) return { q: null, note: '🤖 ผลจาก AI ไม่ผ่านด่านตรวจ — ตอบแบบจับคำแทน' }
  return { q, note: `🤖 AI ตีความเป็น: «${q.text}»` }
}
