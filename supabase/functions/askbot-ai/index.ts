/* 🤖 askbot-ai — ตัว "เลือกเครื่องมือ" ของแชทถามข้อมูล ด้วย Gemini (ต้นแบบ · 2026-12-09 · คำสั่ง user "ใช้ gemini free")
   Project: MAIN ("MAIN" · ewhdfqwfwofivojtsizn) · verify_jwt = true · 📄 docs/modules/askbot.md §ขั้น AI

   🔴 หน้าที่เดียว: ส่งคำถามให้ Gemini เลือกเครื่องมือ → คืน **ชื่อเครื่องมือ + ค่า** เท่านั้น
      · ข้อความที่ AI พิมพ์เอง **ทิ้งที่นี่** (ห้ามขึ้นเป็นคำตอบ — AI แต่งเลขได้) · ไม่อ่าน/ไม่เขียน DB
      · ตัวเลขทั้งหมดมาจากเครื่องมือเดิมฝั่งเบราว์เซอร์ (`answerQuestion`) · ส่งไป Google = ข้อความคำถามอย่างเดียว
   🔒 กันเป็นท่อ LLM ทั่วไป: body ถูก "ประกอบใหม่" ไม่ส่งผ่านตรง · ชื่อเครื่องมือต้องอยู่ใน ALLOWED ·
      คำถาม ≤ 300 ตัว · ไม่มี google search/code execution · ไม่คืน text
   auth: token ผู้ใช้ → rpc has_perm('askbot:ai') (admin ผ่านเสมอ · คีย์ยังไม่ seed role อื่น)
   body: { gemini: <ผลของ geminiBody() ใน src/utils/askBotLlm.js> }
   ตอบ:  { calls: [{ name, args }], model } (calls ว่าง = AI ไม่เจอเครื่องมือที่ตรง) | { error }
   secret: GEMINI_API_KEY (ไม่ตั้ง = 503 · จอถอยไปแบบจับคำเอง) · GEMINI_MODEL (ไม่บังคับ) */
import { createClient } from 'jsr:@supabase/supabase-js@2';

/* ต้องตรงกับ LLM_TOOL_KEYS ใน src/utils/askBotLlm.js — เทส askBotLlm.test.mjs อ่านไฟล์นี้เทียบ */
const ALLOWED = new Set(['oee', 'oee_lowest', 'downtime_top', 'down_now', 'mo_open', 'fourm_pending', 'scrap_report', 'defect_top', 'attendance', 'absent_top', 'electricity', 'stock_min', 'dt_search', 'overview', 'trace', 'trace_order', 'production']);
const MODEL = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite';   // 09/12 ลองจริง: 3.8-flash ค้าง/503 · 3.5-flash-lite ~1 วิ
const MAX_Q = 300, MAX_SYS = 1500, MAX_BODY = 20_000;
/* ⏱️ 09/12 ลองจริงครั้งแรก 15 วิ ไม่พอ (Gemini ยังไม่ตอบ) ⇒ 28 วิ + log เวลา/โทเคนคิด (ไม่ log ข้อความคำถาม) */

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

// deno-lint-ignore no-explicit-any
type Any = any;

/** ประกอบ body ใหม่จากของที่เบราว์เซอร์ส่งมา — ผิดรูป = null */
function rebuild(g: Any) {
  const sys = g?.systemInstruction?.parts?.[0]?.text;
  const q = g?.contents?.[0]?.parts?.[0]?.text;
  const decls = g?.tools?.[0]?.functionDeclarations;
  if (typeof sys !== 'string' || sys.length > MAX_SYS) return null;
  if (typeof q !== 'string' || !q.trim() || q.length > MAX_Q) return null;
  if (g.contents.length !== 1 || g.contents[0].parts.length !== 1) return null;
  if (!Array.isArray(decls) || !decls.length || decls.length > ALLOWED.size) return null;
  const clean = [];
  for (const d of decls) {
    if (!ALLOWED.has(d?.name) || typeof d?.description !== 'string') return null;
    if (!d.parametersJsonSchema || typeof d.parametersJsonSchema !== 'object') return null;
    clean.push({ name: d.name, description: d.description.slice(0, 300), parametersJsonSchema: d.parametersJsonSchema });
  }
  return {
    systemInstruction: { parts: [{ text: sys }] },
    contents: [{ role: 'user', parts: [{ text: q }] }],
    tools: [{ functionDeclarations: clean }],
    /* ไม่ตั้ง temperature/toolConfig (09/12): ใส่ temperature 0 แล้ว Gemini 3 ไม่ตอบใน 28 วิ ·
       Google แนะนำให้คงค่า default (ต่ำกว่า = วนซ้ำ/ช้า) · ชุดที่เคยตอบได้จริง (agent บนคอม user) ไม่ตั้งทั้งคู่ */
  };
}

async function callGemini(key: string, body: unknown) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`;
  let last = '';
  for (let i = 0; i < 2; i++) {                       // 503/429 = Google คนแน่น → ลองซ้ำ 1 ครั้ง
    const r = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body), signal: AbortSignal.timeout(28_000),
    });
    if (r.ok) return { data: await r.json() };
    last = `${r.status} ${(await r.text()).slice(0, 200)}`;
    if (r.status !== 503 && r.status !== 429) break;
    await new Promise(res => setTimeout(res, 1200));
  }
  return { error: last };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const auth = req.headers.get('authorization') || '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { authorization: auth } } });
  const perm = await sb.rpc('has_perm', { perm_key: 'askbot:ai' });
  if (perm.error) return json({ error: `ตรวจสิทธิ์ไม่ได้: ${perm.error.message}` }, 401);
  if (perm.data !== true) return json({ error: 'ไม่มีสิทธิ์ใช้โหมด AI (askbot:ai)' }, 403);

  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return json({ error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY' }, 503);

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: 'body ใหญ่เกิน' }, 413);
  let parsed: Any = null;
  try { parsed = JSON.parse(raw); } catch { /* ด้านล่างตอบ 400 */ }
  const body = rebuild(parsed?.gemini);
  if (!body) return json({ error: 'รูปแบบคำขอไม่ถูกต้อง' }, 400);

  const t0 = Date.now();
  try {
    const r = await callGemini(key, body);
    const ms = Date.now() - t0;
    if (r.error) { console.log(JSON.stringify({ askbot_ai: 'error', ms, model: MODEL, error: r.error.slice(0, 120) })); return json({ error: `Gemini: ${r.error}` }, 502); }
    const u = r.data?.usageMetadata || {};
    console.log(JSON.stringify({ askbot_ai: 'ok', ms, model: MODEL, finish: r.data?.candidates?.[0]?.finishReason,
      prompt: u.promptTokenCount, thoughts: u.thoughtsTokenCount, out: u.candidatesTokenCount }));
    const parts: Any[] = r.data?.candidates?.[0]?.content?.parts || [];
    const calls = parts.filter(p => p?.functionCall && ALLOWED.has(p.functionCall.name))
      .map(p => ({ name: p.functionCall.name, args: p.functionCall.args ?? {} }));
    return json({ calls, model: MODEL });
  } catch (e) {
    console.log(JSON.stringify({ askbot_ai: 'throw', ms: Date.now() - t0, model: MODEL, error: String((e as Error)?.message || e).slice(0, 120) }));
    return json({ error: `Gemini: ${String((e as Error)?.message || e).slice(0, 200)}` }, 502);
  }
});
