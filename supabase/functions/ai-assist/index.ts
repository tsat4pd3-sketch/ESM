/* 🤖 ai-assist — ผู้ช่วย AI ฟรี (Gemini) ท่อกลางของงาน "ข้อเสนอ" 5 ชนิด (2026-12-15 · คำสั่ง user "1+2+3+6 ลุยเลย")
   Project: MAIN ("MAIN" · ewhdfqwfwofivojtsizn) · verify_jwt = true · 📄 docs/modules/ai-assist.md

   🔴 ผลทุกตัว = "ข้อเสนอ" ให้คนตัดสิน · function นี้ไม่อ่าน/ไม่เขียน DB · จอห้ามเขียนผลลงฐานเองโดยไม่มีคนกด
   🔒 กันเป็นท่อ LLM ทั่วไป: คำสั่ง (prompt) ประกอบที่นี่เท่านั้น · เบราว์เซอร์ส่งได้แค่ "ข้อมูล" ของงานที่อยู่ใน TASKS
      · ทุกช่องมีเพดานความยาว · ผลถูกกรองกลับ (หมวดต้องอยู่ในลิสต์ที่ส่งมา · คำแปลต้องเป็นของคำที่ส่งมา ฯลฯ)
   auth: token ผู้ใช้ → rpc has_perm('ai:assist') (admin ผ่านเสมอ · ยังไม่ seed role อื่น)
   body: { task: 'classify'|'draft8d'|'whywhy'|'translate'|'duplicates', input: {...} }
   ตอบ:  { ok: true, result, model } | { error }   (รูปผลรายงาน → ฟังก์ชัน clean* ด้านล่าง)
   secret: GEMINI_API_KEY (ตัวเดียวกับ askbot-ai · ไม่ตั้ง = 503 จอบอกว่าใช้ไม่ได้) · GEMINI_MODEL (ไม่บังคับ)
   ⚠️ Gemini free อาจเอาข้อความไปปรับปรุงโมเดล ⇒ จอที่ส่งต้องเขียนบอกว่าส่งอะไรออกไป */

/* ต้องตรงกับ AI_TASKS ใน src/utils/aiAssist.js — เทส aiAssist.test.mjs อ่านไฟล์นี้เทียบ */
const TASKS = ['classify', 'draft8d', 'whywhy', 'translate', 'duplicates'] as const;
const MODEL = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite';   // ตัวเดียวกับ askbot-ai (09/12 ลองจริง ~1 วิ)
const MAX_BODY = 40_000;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

// deno-lint-ignore no-explicit-any
type Any = any;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const strList = (v: unknown, maxN: number, maxLen: number) =>
  Array.isArray(v) ? [...new Set(v.map(x => str(x, maxLen)).filter(Boolean))].slice(0, maxN) : [];

/* ── แต่ละงาน: validate input → { sys, user, schema } · clean(output, input) → result ─────────── */
type Spec = { build: (i: Any) => { sys: string; user: string; schema: Any } | null; clean: (o: Any, i: Any) => Any };

const SPECS: Record<string, Spec> = {
  /* ① เดาหมวดของข้อความที่คนพิมพ์ (ใบที่ระบบชี้เป้าไม่ได้) — หมวดต้องมาจากลิสต์ที่ส่งมาเท่านั้น (AI ห้ามตั้งหมวดใหม่) */
  classify: {
    build: (i) => {
      const categories = strList(i?.categories, 80, 80);
      const items = (Array.isArray(i?.items) ? i.items : []).slice(0, 40)
        .map((x: Any) => ({ id: str(String(x?.id ?? ''), 40), text: str(x?.text, 300) })).filter((x: Any) => x.id && x.text);
      if (categories.length < 2 || !items.length) return null;
      return {
        sys: 'คุณคือผู้ช่วยจัดหมวดปัญหาเครื่องจักรในโรงงานปั๊มขึ้นรูปโลหะ. เลือกหมวดจากรายการที่ให้เท่านั้น ' +
          'ห้ามตั้งหมวดใหม่. ถ้าข้อความกำกวมหรือไม่พอจะตัดสิน ให้ category เป็นค่าว่าง "" (ตกถังดีกว่าเดาผิด). ' +
          'confidence 0-1 คือความมั่นใจจริง. reason สั้นไม่เกิน 15 คำ เป็นภาษาไทย.',
        user: `หมวดที่เลือกได้:\n${categories.map(c => `- ${c}`).join('\n')}\n\nข้อความ (id: ข้อความ):\n` +
          items.map((x: Any) => `${x.id}: ${x.text}`).join('\n'),
        schema: { type: 'OBJECT', properties: { results: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
          id: { type: 'STRING' }, category: { type: 'STRING' }, confidence: { type: 'NUMBER' }, reason: { type: 'STRING' } },
          required: ['id', 'category', 'confidence'] } } }, required: ['results'] },
      };
    },
    clean: (o, i) => {
      const cats = new Set(strList(i?.categories, 80, 80));
      const ids = new Set((i?.items || []).map((x: Any) => String(x?.id ?? '')));
      return (Array.isArray(o?.results) ? o.results : []).filter((r: Any) => ids.has(String(r?.id)))
        .map((r: Any) => {
          const c = str(r?.category, 80);
          const conf = Number(r?.confidence);
          return { id: String(r.id), category: cats.has(c) ? c : null,
            confidence: Number.isFinite(conf) ? Math.max(0, Math.min(1, conf)) : null, reason: str(r?.reason, 160) };
        });
    },
  },

  /* ② ร่าง 8D (D3 กักกัน · D4 สาเหตุแบบ 5-Why · D5 แก้ไขถาวร) จากอาการที่คนกรอก */
  draft8d: {
    build: (i) => {
      const problem = str(i?.problem, 1500);
      if (problem.length < 8) return null;
      const ctx = ['part', 'line', 'customer_claim', 'known_cause'].map(k => [k, str(i?.[k], 300)]).filter(([, v]) => v);
      return {
        sys: 'คุณคือวิศวกรคุณภาพในโรงงานปั๊มขึ้นรูปโลหะชิ้นส่วนยานยนต์ ช่วยร่าง 8D เป็นภาษาไทย กระชับ เป็นข้อๆ. ' +
          'ห้ามแต่งตัวเลข/ชื่อคน/วันที่ที่ไม่มีในข้อมูล ให้เว้นเป็น [ระบุ] แทน. ' +
          'd4 เขียนเป็น Why-Why 3-5 ขั้น (ทำไม 1 … ทำไม N) แล้วสรุปสาเหตุราก (ฝั่งเกิด + ฝั่งหลุด). ' +
          'd3 = การกักกันทันที (คัดแยก/ตรวจ 100%/ล็อตที่ต้องตาม). d5 = แก้ไขถาวรที่ตรงสาเหตุราก.',
        user: `อาการ/ปัญหา (D2):\n${problem}` + (ctx.length ? `\n\nข้อมูลประกอบ:\n${ctx.map(([k, v]) => `${k}: ${v}`).join('\n')}` : ''),
        schema: { type: 'OBJECT', properties: { d3: { type: 'STRING' }, d4: { type: 'STRING' }, d5: { type: 'STRING' } }, required: ['d3', 'd4', 'd5'] },
      };
    },
    clean: (o) => ({ d3: str(o?.d3, 2000), d4: str(o?.d4, 2000), d5: str(o?.d5, 2000) }),
  },

  /* ③ ร่าง Why-Why ของใบซ่อม (3-5 ขั้น) + แนวทางกันเกิดซ้ำ */
  whywhy: {
    build: (i) => {
      const symptom = str(i?.symptom, 600);
      const cause = str(i?.root_cause, 600), fix = str(i?.solution, 600), machine = str(i?.machine, 120);
      if ((symptom + cause).length < 6) return null;
      return {
        sys: 'คุณคือช่างซ่อมบำรุงอาวุโสในโรงงานปั๊มโลหะ ช่วยร่าง Why-Why ภาษาไทย 3-5 ขั้น ' +
          'แต่ละขั้นเป็นประโยคสั้น (ไม่เกิน 25 คำ) ไล่จากอาการลงไปถึงสาเหตุราก ที่แก้ได้ด้วยมาตรการ (ไม่ใช่ "คนประมาท"). ' +
          'prevent = มาตรการกันเกิดซ้ำ 1-2 ประโยค. ห้ามแต่งตัวเลขที่ไม่มีในข้อมูล.',
        user: [machine && `เครื่อง: ${machine}`, symptom && `อาการ: ${symptom}`, cause && `สาเหตุที่ช่างเขียน: ${cause}`, fix && `วิธีแก้: ${fix}`]
          .filter(Boolean).join('\n'),
        schema: { type: 'OBJECT', properties: { whys: { type: 'ARRAY', items: { type: 'STRING' } }, prevent: { type: 'STRING' } }, required: ['whys'] },
      };
    },
    clean: (o) => ({ whys: strList(o?.whys, 5, 240), prevent: str(o?.prevent, 400) }),
  },

  /* ④ แปลป้ายบนจอ ไทย → อังกฤษ (พจนานุกรม src/i18n/en.js · คนตรวจก่อนเอาไปวาง) */
  translate: {
    build: (i) => {
      const texts = strList(i?.texts, 60, 200);
      if (!texts.length) return null;
      return {
        sys: 'Translate Thai UI labels of a factory shopfloor management web app (metal stamping, automotive parts) into concise English UI text. ' +
          'Keep emoji, numbers, codes, placeholders like {n} or ${x} and punctuation exactly. Use common manufacturing terms ' +
          '(downtime, defect, OEE, MO = maintenance order, PM, AM, 4M, line, shift). Title Case only for headings; buttons short. ' +
          'Return one result per input, th copied exactly.',
        user: texts.map((t, n) => `${n + 1}. ${t}`).join('\n'),
        schema: { type: 'OBJECT', properties: { results: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
          th: { type: 'STRING' }, en: { type: 'STRING' } }, required: ['th', 'en'] } } }, required: ['results'] },
      };
    },
    clean: (o, i) => {
      const asked = new Set(strList(i?.texts, 60, 200));
      const seen = new Set<string>();
      return (Array.isArray(o?.results) ? o.results : []).map((r: Any) => ({ th: str(r?.th, 200), en: str(r?.en, 300) }))
        .filter((r: Any) => asked.has(r.th) && r.en && !seen.has(r.th) && seen.add(r.th));
    },
  },

  /* ⑤ ชี้ป้ายในทะเบียนที่ "อาจเป็นเรื่องเดียวกัน" — ให้คนตัดสินยุบเอง (AI ห้ามตั้งชื่อหมวด · ห้ามยุบเอง) */
  duplicates: {
    build: (i) => {
      const labels = strList(i?.labels, 250, 80);
      if (labels.length < 2) return null;
      return {
        sys: 'คุณช่วยตรวจทะเบียนชื่อปัญหา/หมวดในโรงงาน หา "กลุ่มป้ายที่น่าจะหมายถึงสิ่งเดียวกัน" ' +
          '(พิมพ์ผิด สะกดต่าง ไทย-อังกฤษ คำพ้อง). ระวัง: ชื่อที่ใช้คำร่วมกันแต่คนละอาการ ไม่ใช่กลุ่มเดียวกัน ' +
          '(เช่น "ราง Conveyor มีปัญหา" กับ "ชิ้นงานเต็มราง Conveyor" คนละเรื่อง). ใช้ป้ายตามที่ให้มาเป๊ะ ห้ามแต่งป้ายใหม่. ' +
          'reason ภาษาไทยสั้นๆ. ไม่แน่ใจ = ไม่ต้องใส่.',
        user: labels.map(l => `- ${l}`).join('\n'),
        schema: { type: 'OBJECT', properties: { groups: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
          labels: { type: 'ARRAY', items: { type: 'STRING' } }, reason: { type: 'STRING' } }, required: ['labels'] } } }, required: ['groups'] },
      };
    },
    clean: (o, i) => {
      const known = new Set(strList(i?.labels, 250, 80));
      return (Array.isArray(o?.groups) ? o.groups : []).map((g: Any) => ({
        labels: [...new Set((Array.isArray(g?.labels) ? g.labels : []).map((l: Any) => str(l, 80)).filter((l: string) => known.has(l)))],
        reason: str(g?.reason, 200),
      })).filter((g: Any) => g.labels.length >= 2).slice(0, 60);
    },
  },
};

async function callGemini(key: string, body: unknown) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`;
  let last = '';
  for (let n = 0; n < 2; n++) {                       // 503/429 = Google คนแน่น/โควต้าเต็ม → ลองซ้ำ 1 ครั้ง
    const r = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body), signal: AbortSignal.timeout(40_000),
    });
    if (r.ok) return { data: await r.json() };
    last = `${r.status} ${(await r.text()).slice(0, 200)}`;
    if (r.status !== 503 && r.status !== 429) break;
    await new Promise(res => setTimeout(res, 1500));
  }
  return { error: last };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const auth = req.headers.get('authorization') || '';
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const perm = await fetch(`${url}/rest/v1/rpc/has_perm`, {
    method: 'POST', headers: { apikey: anon, authorization: auth, 'content-type': 'application/json' },
    body: JSON.stringify({ perm_key: 'ai:assist' }),
  }).then(async r => (r.ok ? { data: await r.json() } : { error: `${r.status}` })).catch(e => ({ error: String(e) }));
  if ('error' in perm) return json({ error: `ตรวจสิทธิ์ไม่ได้: ${perm.error}` }, 401);
  if (perm.data !== true) return json({ error: 'ไม่มีสิทธิ์ใช้ผู้ช่วย AI (ai:assist)' }, 403);

  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return json({ error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY' }, 503);

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: 'ข้อมูลใหญ่เกิน' }, 413);
  let parsed: Any = null;
  try { parsed = JSON.parse(raw); } catch { /* ด้านล่างตอบ 400 */ }
  const task = String(parsed?.task || '');
  if (!(TASKS as readonly string[]).includes(task)) return json({ error: 'ไม่รู้จักงานนี้' }, 400);
  const spec = SPECS[task];
  const p = spec.build(parsed?.input);
  if (!p) return json({ error: 'ข้อมูลไม่พอหรือรูปแบบไม่ถูกต้อง' }, 400);

  const body = {
    systemInstruction: { parts: [{ text: p.sys }] },
    contents: [{ role: 'user', parts: [{ text: p.user }] }],
    /* ไม่ตั้ง temperature (askbot-ai 09/12: ตั้ง 0 แล้ว Gemini 3 ค้าง) · บังคับตอบเป็น JSON ตาม schema */
    generationConfig: { responseMimeType: 'application/json', responseSchema: p.schema },
  };

  const t0 = Date.now();
  try {
    const r = await callGemini(key, body);
    const ms = Date.now() - t0;
    if (r.error) {
      console.log(JSON.stringify({ ai_assist: 'error', task, ms, model: MODEL, error: r.error.slice(0, 120) }));
      return json({ error: r.error.startsWith('429') ? 'โควต้า AI ฟรีเต็มชั่วคราว — ลองใหม่อีกสักครู่' : `Gemini: ${r.error}` }, 502);
    }
    const u = r.data?.usageMetadata || {};
    console.log(JSON.stringify({ ai_assist: 'ok', task, ms, model: MODEL, finish: r.data?.candidates?.[0]?.finishReason,
      prompt: u.promptTokenCount, out: u.candidatesTokenCount }));   // ไม่ log ข้อความที่ส่ง
    const text = (r.data?.candidates?.[0]?.content?.parts || []).map((x: Any) => x?.text || '').join('');
    let out: Any = null;
    try { out = JSON.parse(text); } catch { return json({ error: 'AI ตอบผิดรูปแบบ — ลองใหม่' }, 502); }
    return json({ ok: true, result: spec.clean(out, parsed.input), model: MODEL });
  } catch (e) {
    console.log(JSON.stringify({ ai_assist: 'throw', task, ms: Date.now() - t0, model: MODEL, error: String((e as Error)?.message || e).slice(0, 120) }));
    return json({ error: `Gemini: ${String((e as Error)?.message || e).slice(0, 200)}` }, 502);
  }
});
