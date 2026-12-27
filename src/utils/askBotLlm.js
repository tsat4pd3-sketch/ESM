/* ══ 🤖 askBotLlm — ชั้น "AI เลือกเครื่องมือ" ของแชทถามข้อมูล (2026-12-09 · คำสั่ง user "ทำแบบ 3 ก่อน") ══
   แบบ 3 = tool calling: AI อ่านภาษาคน → เลือกเครื่องมือ + ค่า → **โค้ดเราคิดตัวเลข** (สูตรกลางชุดเดิม)

   หลักของไฟล์นี้: AI ไม่ได้เรียก `tool*()` ตรงๆ — ผลที่ AI เลือกถูกแปลงเป็น "คำถามมาตรฐาน"
   (ประโยคที่ `parseQuestion()` เข้าใจแน่นอน) แล้วเดินทางเดิมทั้งหมดใน `answerQuestion()`
   ⇒ ค้นชื่อ/ขอบเขต/สิทธิ์/สูตร/ป้ายช่วงเวลา = ชุดเดียวกับแบบจับคำ **ไม่มีเส้นทางที่ 2**

   🔴 กติกาที่ห้ามแหก
   · **ข้อความที่ AI แต่งเองห้ามขึ้นเป็นคำตอบ** — ตัวเลขต้องมาจากเครื่องมือเท่านั้น (AI แต่งเลขได้)
   · **แปลงไม่ได้/ไม่แน่ใจ = คืน `null`** ให้ผู้เรียกถอยไปใช้คำที่คนพิมพ์ + `parseQuestion()` เดิม
     — รวมถึงเคสคำถามมาตรฐานอ่านกลับแล้วได้เจตนาไม่ตรงกับเครื่องมือที่ AI เลือก (ด่านอ่านกลับ)
   · ไฟล์นี้ **pure** (ไม่ยิงเน็ต ไม่อ่านนาฬิกา) — ตัวส่งไปหา AI (คอมในบริษัท/Edge Function) ยังไม่ทำ
     รอ user เลือกที่รัน · 📄 docs/modules/askbot.md §ขั้น AI */
import { INTENTS, parseQuestion, prodNoFromText } from './askBot.js';

/* ── 1) เครื่องมือที่บอก AI — 1 ตัวต่อ 1 เจตนาใน INTENTS ─────────────────────── */
const PERIODS = ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'month'];
const SHIFTS = ['day', 'night', 'current', 'previous'];

/* ชนิดทะเบียนของ stock_min → คำที่ stockKindOf() อ่านออก */
const KIND_TEXT = { line: 'หน้าไลน์', spare: 'อะไหล่', kanban: 'คัมบัง' };
/* คำอธิบายเครื่องมือ (ให้ AI อ่าน) + ประโยคมาตรฐานที่ parseQuestion จับเจตนาได้แน่ */
const TOOL_DEFS = {
  oee:           { say: 'oee',                desc: 'ค่า OEE (%A %P %Q) ของไลน์ที่ระบุ — ต้องมีชื่อไลน์ · ขอกราฟรายเดือนได้ (chart)', subject: 'line', needSubject: true, chart: true },
  oee_lowest:    { say: 'oee ต่ำสุด',          desc: 'จัดอันดับไลน์ที่ OEE ต่ำสุด', subject: null },
  downtime_top:  { say: 'downtime สูงสุด',     desc: 'สาเหตุเครื่องหยุด (downtime) ที่นานที่สุด — ใส่ไลน์ได้ · ขอกราฟได้ (chart)', subject: 'line', chart: true },
  down_now:      { say: 'เครื่องหยุดตอนนี้',     desc: 'เครื่องที่หยุดอยู่ ณ ตอนนี้ — ใส่ไลน์ได้ · ไม่ใช้ช่วงเวลา', subject: 'line', timeless: true },
  mo_open:       { say: 'MO ค้าง',             desc: 'ใบแจ้งซ่อม (MO) ที่ยังค้าง — ใส่ไลน์ได้ · ไม่ใช้ช่วงเวลา', subject: 'line', timeless: true },
  fourm_pending: { say: '4M ค้าง',             desc: 'ใบ 4M change ที่รออนุมัติ — ใส่ไลน์ได้ · ไม่ใช้ช่วงเวลา', subject: 'line', timeless: true },
  scrap_report:  { say: 'ใบสแครป',             desc: 'ยอดตามใบรายงานของเสีย (scrap report) — ใช้เมื่อพูดถึง "ใบ" สแครปเท่านั้น', subject: 'line' },
  defect_top:    { say: 'ของเสียสูงสุด',        desc: 'ของเสีย/งานเสียจากรายงานผลิต จัดอันดับ — ใส่ไลน์ได้ · ขอกราฟรายเดือนได้ (chart)', subject: 'line', chart: true },
  attendance:    { say: 'มาทำงานกี่คน',         desc: 'จำนวนคนมาทำงาน/ขาดกำลังคน (ทีละวัน) หรือสถานะรายคน — subject ใส่ไลน์ ส่วนงาน (เช่น PD2) หรือชื่อพนักงานได้', subject: 'line' },
  absent_top:    { say: 'ขาดงานบ่อย',           desc: 'รายชื่อพนักงานที่ขาด/ลาบ่อย (เกินค่าเฉลี่ย · 10 อันดับ) — ใส่ไลน์หรือส่วนงานได้ · ผู้ใช้ไม่บอกช่วง = ไม่ต้องใส่ period', subject: 'line' },
  electricity:   { say: 'ค่าไฟ',               desc: 'ค่าไฟ/หน่วยไฟฟ้าที่ใช้ (kWh · บาท) รายเดือน — ไม่ระบุไลน์ = ทั้งโรงงาน', subject: 'line' },
  stock_min:     { say: 'ต่ำกว่าขั้นต่ำ',       desc: 'ของที่ถึง/ต่ำกว่าขั้นต่ำ (min) — kind: line=ของหน้าไลน์ spare=อะไหล่ช่าง kanban=คัมบัง · ผู้ใช้ไม่บอกชนิด = ไม่ต้องใส่ kind', subject: 'line', timeless: true, kind: true },
  dt_search:     { say: 'ปัญหา',               desc: 'ค้นประวัติปัญหา/เครื่องหยุดจากคำในรายละเอียดหรือเลขเครื่อง เช่น "ปัญหา nut feed" · ขอกราฟรายเดือนได้ (chart)', subject: 'keyword', needSubject: true, chart: true },
  overview:      { say: 'สถานการณ์',            desc: 'สรุปสถานการณ์รวม (ยอดผลิต · เครื่องหยุดตอนนี้ · OEE · MO/4M ค้าง) — ใส่ไลน์ได้', subject: 'line' },
  /* 🔎 สอบกลับ (14/12) — ต้องมีพาร์ท + วันเดียว (`date` YYYY-MM-DD) · ไม่ใช้ period ชุดอื่น */
  trace:         { say: 'สอบกลับ',             desc: 'สอบกลับพาร์ท (เลขพาร์ท/MAT) ที่ผลิตในวันที่ระบุ — ยอดผลิต · 4M (คน/เครื่อง/วัสดุ/วิธี) · ของผิดปกติ · ใครผลิต แยกกะ · ใช้เมื่อลูกค้าแจ้งปัญหา/เคลม', subject: 'part', needSubject: true, dateOnly: true },
  /* 🔎 สอบกลับจากเลขใบผลิต (14/12) — วันไม่บังคับ (ใบวนใช้หลายวัน ⇒ ตัวตอบให้เลือกวันเอง) · ชื่อต้องหน้าตาเป็นเลขใบ */
  trace_order:   { say: 'สอบกลับใบผลิต',        desc: 'สอบกลับจากเลขใบผลิต/order (prod_no) — ยอดผลิต · ของผิดปกติ · 4M · ใครผลิต · ใช้เมื่อลูกค้าแจ้งงานหลุด/เคลมพร้อมเลข order · ผู้ใช้ไม่บอกวัน = ไม่ต้องใส่วัน', subject: 'prod_no', needSubject: true },
  production:    { say: 'ยอดผลิต',             desc: 'ยอดผลิต (ชิ้น) ของไลน์หรือพาร์ท — ไม่ระบุชื่อ = ยอดรวมทุกไลน์ (ภาพรวม/ทั้งหมด/ทั้งโรงงาน) · ขอกราฟรายเดือนได้ (chart)', subject: 'any', chart: true },
};

/* ด่านกันลืม: เพิ่มเจตนาใหม่ใน INTENTS แล้วไม่เพิ่มที่นี่ = AI มองไม่เห็นเครื่องมือนั้น (เทสตรวจ) */
export const LLM_TOOL_KEYS = Object.keys(TOOL_DEFS);
export const intentsMissingTool = () => INTENTS.map(i => i.key).filter(k => !TOOL_DEFS[k]);

/** รายการเครื่องมือรูปแบบ OpenAI/Ollama (`tools` ของ /api/chat · /v1/chat/completions) */
export function llmTools() {
  return LLM_TOOL_KEYS.map(key => {
    const d = TOOL_DEFS[key];
    const props = {};
    const required = [];
    if (d.subject) {
      props.subject = { type: 'string', description: d.subject === 'any' ? 'ชื่อไลน์หรือพาร์ทตามที่ผู้ใช้พิมพ์ (ห้ามแปล/ห้ามเดา) — ถามรวม/ทั้งหมด = ไม่ต้องใส่'
        : d.subject === 'part' ? 'เลขพาร์ทหรือ MAT ตามที่ผู้ใช้พิมพ์ (ห้ามแปล/ห้ามเดา)'
        : d.subject === 'prod_no' ? 'เลขใบผลิต/order ตามที่ผู้ใช้พิมพ์ทุกหลัก (ห้ามแปล/ห้ามตัด 0)'
        : d.subject === 'keyword' ? 'คำค้นตามที่ผู้ใช้พิมพ์ (ห้ามแปล)' : 'ชื่อไลน์ตามที่ผู้ใช้พิมพ์ (ห้ามแปล/ห้ามเดา) — ไม่ระบุ = ทุกไลน์ในขอบเขต' };
      if (d.needSubject) required.push('subject');
    }
    /* 📊 21/12 — ผู้ใช้ขอกราฟ = ส่ง chart · ตัวเลขยังมาจากเครื่องมือเดิม (AI ไม่สร้างตัวเลข) */
    if (d.chart) props.chart = { type: 'string', enum: ['month'], description: 'ผู้ใช้ขอกราฟ/รายเดือน = month · ไม่ได้ขอ = ไม่ต้องใส่' };
    if (d.kind) props.kind = { type: 'string', enum: Object.keys(KIND_TEXT), description: 'ชนิดทะเบียน · ไม่ได้บอก = ไม่ต้องใส่' };
    if (d.dateOnly) {
      props.date = { type: 'string', description: 'วันผลิตที่ผู้ใช้ระบุ รูปแบบ YYYY-MM-DD (ปี ค.ศ.)' };
      props.shift = { type: 'string', enum: ['day', 'night'], description: 'กะ: day=กะเช้า night=กะดึก · ไม่ได้บอก = ไม่ต้องใส่ (ตอบทั้ง 2 กะ)' };
      required.push('date');
    } else if (!d.timeless) {
      props.period = { type: 'string', enum: PERIODS, description: 'ช่วงเวลา · month = เดือนที่ระบุ (ใส่ month + year) · ไม่ได้บอก = ไม่ต้องใส่ · ผู้ใช้บอกวันที่เจาะจง = ใช้ date แทน' };
      /* 14/12 user ทัก: ถาม "7/12/26" แล้ว AI แปลงเป็น month=12 ⇒ ตอบทั้งเดือน — ต้องมีช่องวันเดียว */
      props.date = { type: 'string', description: 'วันเดียวที่ผู้ใช้ระบุ รูปแบบ YYYY-MM-DD (ปี ค.ศ.) — ห้ามแปลงวันที่เป็นเดือน · ใส่ date แล้วไม่ต้องใส่ period' };
      props.month = { type: 'integer', minimum: 1, maximum: 12, description: 'เลขเดือน เมื่อ period = month' };
      props.year = { type: 'integer', description: 'ปี ค.ศ. หรือ พ.ศ. เมื่อ period = month · ไม่ได้บอก = ไม่ต้องใส่' };
      props.shift = { type: 'string', enum: SHIFTS, description: 'กะ: day=กะเช้า night=กะดึก current=กะนี้ previous=กะที่แล้ว/เมื่อกี้ · ไม่ได้บอก = ไม่ต้องใส่' };
    }
    return { type: 'function', function: { name: key, description: d.desc, parameters: { type: 'object', properties: props, required } } };
  });
}

/** ข้อความระบบ + คำถาม (ส่งเป็น `messages`) — วันที่/กะส่งเข้ามา ไฟล์นี้ไม่อ่านนาฬิกาเอง */
export function llmMessages(question, { today, shiftNow = null } = {}) {
  const sys = [
    'คุณคือตัวเลือกเครื่องมือของแชทถามข้อมูลโรงงาน',
    'งานเดียวของคุณ: เลือกเครื่องมือ 1 ตัวที่ตรงคำถาม แล้วใส่ค่าตามที่ผู้ใช้พิมพ์',
    'ห้ามตอบตัวเลขเอง ห้ามเดาชื่อไลน์/พาร์ท ถ้าไม่ตรงเครื่องมือใดเลย ให้ตอบว่า "ไม่มีเครื่องมือ" โดยไม่เรียกเครื่องมือ',
    'ผู้ใช้ระบุวันที่เจาะจง (เช่น 7/12/26) ให้ใส่ date = YYYY-MM-DD ห้ามแปลงเป็นทั้งเดือน · ไม่บอกเรื่องที่จะดู = ไม่ต้องเรียกเครื่องมือ',
    `วันทำงานวันนี้ = ${today}${shiftNow ? ` · กะตอนนี้ = ${shiftNow === 'day' ? 'กะเช้า' : 'กะดึก'}` : ''}`,
  ].join('\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: String(question || '').slice(0, 300) }];
}

/* ── 2) แกะผลที่ AI ส่งกลับ ─────────────────────────────────────────────────── */
/** รับ message ของ Ollama (`arguments` เป็น object) หรือ OpenAI (`arguments` เป็นสตริง JSON)
 *  คืน `{ name, args }` ตัวแรก · ไม่มี/อ่านไม่ได้ = `null` */
export function firstToolCall(message) {
  const call = message?.tool_calls?.[0]?.function;
  if (!call?.name) return null;
  let args = call.arguments ?? {};
  if (typeof args === 'string') { try { args = JSON.parse(args || '{}'); } catch { return null; } }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return null;
  return { name: String(call.name), args };
}

const PERIOD_TEXT = { today: 'วันนี้', yesterday: 'เมื่อวาน', this_week: 'สัปดาห์นี้', last_week: 'สัปดาห์ที่แล้ว', this_month: 'เดือนนี้', last_month: 'เดือนที่แล้ว' };
const SHIFT_TEXT = { day: 'กะเช้า', night: 'กะดึก', current: 'กะนี้', previous: 'กะที่แล้ว' };

/* ชื่อที่ AI ส่งมา: เก็บเฉพาะอักษร/ตัวเลข/ช่องว่าง/ขีด — กันคำสั่งแปลกๆ หลุดเข้าประโยค
   🔴 ต้องมี \p{M} — วรรณยุกต์/สระบนล่างไทยเป็น "เครื่องหมาย" ไม่ใช่ "ตัวอักษร" (ไม่มี = "ต่ำ" กลายเป็น "ต ำ") */
const cleanSubject = (s) => String(s ?? '').replace(/[^\p{L}\p{M}\p{N}\s\-_/.]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

/**
 * แปลงเครื่องมือที่ AI เลือก → คำถามมาตรฐาน (ภาษาเดียวกับที่ `parseQuestion()` อ่าน)
 * @returns {{ text:string, intent:string } | null}  `null` = ถอยไปใช้คำที่คนพิมพ์
 */
export function toolCallToQuestion(call, { today, shiftNow = null } = {}) {
  if (!call || !TOOL_DEFS[call.name] || !today) return null;
  const d = TOOL_DEFS[call.name];
  const a = call.args || {};
  const parts = [d.say];

  const subject = d.subject ? cleanSubject(a.subject) : '';
  if (d.needSubject && !subject) return null;          // ไม่มีชื่อ = ให้ทางเดิมถามกลับเอง
  /* เลขใบผลิตต้องอ่านกลับเป็นเลขใบได้ (มีตัวเลข · ยาว ≥ 6 · ไม่มีช่องว่าง) — ไม่งั้นประโยคไหลไปเจตนาอื่นเงียบๆ */
  if (d.subject === 'prod_no' && prodNoFromText(`order ${subject}`) !== subject.toUpperCase()) return null;
  if (subject) parts.push(subject);
  if (a.chart != null) {
    if (!d.chart || a.chart !== 'month') return null;
    parts.push('กราฟรายเดือน');
  }
  if (d.kind && a.kind != null) {
    if (!KIND_TEXT[a.kind]) return null;
    parts.push(KIND_TEXT[a.kind]);
  }

  if (d.dateOnly) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(a.date || ''))) return null;
    parts.push(String(a.date));
    if (a.shift != null) {
      if (!['day', 'night'].includes(a.shift)) return null;
      parts.push(SHIFT_TEXT[a.shift]);
    }
  } else if (!d.timeless && a.date != null) {
    /* วันเดียว — ใส่คู่กับ period = ขัดกัน ⇒ ถอยไปคำที่คนพิมพ์ (ตัวอ่านวันที่ทางเดิมอ่านเองได้) */
    if (a.period != null || !/^\d{4}-\d{2}-\d{2}$/.test(String(a.date))) return null;
    parts.push(String(a.date));
    if (a.shift != null) {
      if (!SHIFTS.includes(a.shift)) return null;
      parts.push(SHIFT_TEXT[a.shift]);
    }
  } else if (!d.timeless) {
    if (a.period != null && !PERIODS.includes(a.period)) return null;
    if (a.period === 'month') {
      const m = Number(a.month), y = a.year == null ? null : Number(a.year);
      if (!Number.isInteger(m) || m < 1 || m > 12) return null;
      if (y != null && !Number.isInteger(y)) return null;
      parts.push(y ? `เดือน ${m}/${y}` : `เดือน ${m}`);
    } else if (a.period) parts.push(PERIOD_TEXT[a.period]);
    if (a.shift != null) {
      if (!SHIFTS.includes(a.shift)) return null;
      parts.push(SHIFT_TEXT[a.shift]);
    }
  }

  const text = parts.join(' ');
  /* ด่านอ่านกลับ: ประโยคที่ประกอบต้องได้เจตนาเดียวกับเครื่องมือ — ชื่อไลน์บางชื่อมีคำที่ไปชนเจตนาอื่นได้ */
  const back = parseQuestion(text, today, { shiftNow });
  if (back.intent !== call.name) return null;
  return { text, intent: call.name };
}

/* ── 3) Gemini (ต้นแบบ 09/12 · คำสั่ง user "ใช้ gemini free" · admin เท่านั้น) ─────────────────────
   เบราว์เซอร์ประกอบ body → Edge Function `askbot-ai` (Main · ถือคีย์) ส่งต่อ Gemini แล้วคืน "เฉพาะเครื่องมือที่เลือก"
   🔴 ชื่อเครื่องมือที่ Edge Function ยอมรับ = `ALLOWED` ใน supabase/functions/askbot-ai/index.ts
      ต้องตรงกับ LLM_TOOL_KEYS (เทสอ่านไฟล์เทียบ) · ข้อความที่ AI พิมพ์เอง Edge Function ทิ้งตั้งแต่ต้นทาง */

/** body ของ Gemini generateContent — แปลงจาก llmTools()/llmMessages() ชุดเดียวกัน (ไม่มีนิยามชุดที่ 2) */
export function geminiBody(question, { today, shiftNow = null } = {}) {
  const [sys, user] = llmMessages(question, { today, shiftNow });
  return {
    systemInstruction: { parts: [{ text: sys.content }] },
    contents: [{ role: 'user', parts: [{ text: user.content }] }],
    tools: [{ functionDeclarations: llmTools().map(t => ({
      name: t.function.name, description: t.function.description, parametersJsonSchema: t.function.parameters,
    })) }],
  };
}

/** ผลจาก Edge Function `{ calls: [{ name, args }] }` → รูป message ที่ firstToolCall() อ่าน */
export function aiCallsToMessage(calls) {
  if (!Array.isArray(calls)) return null;
  return { tool_calls: calls.map(c => ({ function: { name: c?.name, arguments: c?.args ?? {} } })) };
}
