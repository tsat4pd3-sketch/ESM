import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuestion } from '../askBot.js';
import { llmTools, llmMessages, firstToolCall, toolCallToQuestion, LLM_TOOL_KEYS, intentsMissingTool } from '../askBotLlm.js';

/* 🤖 AskBot ขั้น AI (09/12) — จำลองผลที่ AI ส่งกลับ แล้วพิสูจน์ว่าแปลงเป็นคำถามมาตรฐานที่ทางเดิมอ่านได้ตรง
   ⚠️ ตรึงวันที่เอง ห้ามอ้าง new Date() */
const T = '2026-11-19';
const ol = (name, args) => ({ role: 'assistant', content: '', tool_calls: [{ function: { name, arguments: args } }] });          // Ollama
const oa = (name, args) => ({ role: 'assistant', content: null, tool_calls: [{ type: 'function', function: { name, arguments: JSON.stringify(args) } }] }); // OpenAI

test('ทุกเจตนาใน INTENTS มีเครื่องมือให้ AI (เพิ่มเจตนาใหม่แล้วลืมที่นี่ = ตก)', () => {
  assert.deepEqual(intentsMissingTool(), []);
  assert.deepEqual(llmTools().map(t => t.function.name), LLM_TOOL_KEYS);
});

test('เครื่องมือ "สถานะตอนนี้" ไม่มีช่องช่วงเวลา · OEE บังคับชื่อ · ยอดผลิตไม่บังคับ (ภาพรวม 09/12)', () => {
  const by = Object.fromEntries(llmTools().map(t => [t.function.name, t.function.parameters]));
  for (const k of ['down_now', 'mo_open', 'fourm_pending']) assert.equal(by[k].properties.period, undefined, k);
  assert.deepEqual(by.oee.required, ['subject']);
  assert.deepEqual(by.production.required, []);
  assert.equal(by.oee_lowest.properties.subject, undefined);
});

test('จำลอง: ทุกเครื่องมือ × ทุกช่วง × ทุกกะ อ่านกลับได้เจตนาเดียวกัน', () => {
  const periods = [{}, { period: 'today' }, { period: 'yesterday' }, { period: 'this_week' }, { period: 'last_week' },
    { period: 'this_month' }, { period: 'last_month' }, { period: 'month', month: 10 }, { period: 'month', month: 10, year: 2569 }];
  const shifts = [{}, { shift: 'day' }, { shift: 'night' }, { shift: 'current' }, { shift: 'previous' }];
  let n = 0;
  for (const name of LLM_TOOL_KEYS.filter(k => k !== 'trace' && k !== 'trace_order')) for (const p of periods) for (const s of shifts) {   // trace = วันเดียว · trace_order = ชื่อต้องเป็นเลขใบ (เทสแยกข้างล่าง)
    const q = toolCallToQuestion(firstToolCall(ol(name, { subject: 'HDF1', ...p, ...s })), { today: T, shiftNow: 'day' });
    assert.ok(q, `${name} ${JSON.stringify({ ...p, ...s })}`);
    assert.equal(q.intent, name);
    n++;
  }
  assert.ok(n > 400);
});

test('🔎 สอบกลับ: AI ส่งพาร์ท + วัน (YYYY-MM-DD) + กะ → อ่านกลับได้เจตนาเดิม · ไม่มีวัน/รูปผิด = null', () => {
  const q = toolCallToQuestion(firstToolCall(ol('trace', { subject: '060', date: '2026-11-07', shift: 'night' })), { today: T });
  assert.equal(q.text, 'สอบกลับ 060 2026-11-07 กะดึก');
  const p = parseQuestion(q.text, T);
  assert.deepEqual([p.intent, p.subject, p.period.from, p.period.to, p.shift.key], ['trace', '060', '2026-11-07', '2026-11-07', 'night']);
  assert.equal(toolCallToQuestion(firstToolCall(ol('trace', { subject: '060' })), { today: T }), null);
  assert.equal(toolCallToQuestion(firstToolCall(ol('trace', { subject: '060', date: '7/11/26' })), { today: T }), null);
  assert.equal(toolCallToQuestion(firstToolCall(ol('trace', { date: '2026-11-07' })), { today: T }), null);
  assert.equal(toolCallToQuestion(firstToolCall(ol('trace', { subject: '060', date: '2026-11-07', shift: 'current' })), { today: T }), null);
});

test('🔎 สอบกลับเลขใบผลิต: AI ส่งเลขใบ (+วัน/กะ ไม่บังคับ) → อ่านกลับได้ · ชื่อไม่ใช่เลขใบ = null', () => {
  const a = toolCallToQuestion(firstToolCall(ol('trace_order', { subject: '98881680' })), { today: T });
  assert.equal(a.text, 'สอบกลับใบผลิต 98881680');
  assert.equal(parseQuestion(a.text, T).prodNo, '98881680');
  const b = toolCallToQuestion(firstToolCall(ol('trace_order', { subject: 'manual-261107-202612-en', date: '2026-11-07', shift: 'night' })), { today: T });
  const pb = parseQuestion(b.text, T);
  assert.deepEqual([pb.intent, pb.prodNo, pb.period.from, pb.shift.key], ['trace_order', 'MANUAL-261107-202612-EN', '2026-11-07', 'night']);
  assert.equal(toolCallToQuestion(firstToolCall(ol('trace_order', { subject: 'HDF1' })), { today: T }), null);
  assert.equal(toolCallToQuestion(firstToolCall(ol('trace_order', { subject: '9888 1680' })), { today: T }), null);
  assert.equal(toolCallToQuestion(firstToolCall(ol('trace_order', {})), { today: T }), null);
});

test('จำลอง: ช่วง/กะ/ชื่อ ไปถึง parseQuestion ครบ', () => {
  const q = toolCallToQuestion(firstToolCall(ol('production', { subject: 'apron assy 060', period: 'month', month: 10 })), { today: T });
  assert.equal(q.text, 'ยอดผลิต apron assy 060 เดือน 10');
  const p = parseQuestion(q.text, T);
  assert.deepEqual([p.intent, p.subject, p.period.from, p.period.to], ['production', 'apron assy 060', '2026-10-01', '2026-10-31']);

  const o = parseQuestion(toolCallToQuestion(firstToolCall(oa('oee', { subject: 'HDF1', period: 'yesterday', shift: 'night' })), { today: T }).text, T);
  assert.deepEqual([o.intent, o.subject, o.period.from, o.shift.key], ['oee', 'hdf1', '2026-11-18', 'night']);

  const be = parseQuestion(toolCallToQuestion(firstToolCall(ol('defect_top', { period: 'month', month: 10, year: 2569 })), { today: T }).text, T);
  assert.equal(be.period.from, '2026-10-01', 'พ.ศ. แปลงเป็น ค.ศ. ผ่านทางเดิม');
});

test('จำลอง: สถานะตอนนี้ — AI ใส่ช่วงมาก็ไม่ติดเข้าประโยค', () => {
  const q = toolCallToQuestion(firstToolCall(ol('mo_open', { subject: 'HDF1', period: 'yesterday', shift: 'day' })), { today: T });
  assert.equal(q.text, 'MO ค้าง HDF1');
});

test('ไม่แน่ใจ = null (ถอยไปทางจับคำเดิม) — ห้ามเดา', () => {
  const tq = (m) => toolCallToQuestion(firstToolCall(m), { today: T });
  assert.equal(tq({ role: 'assistant', content: 'OEE ไลน์ 60 = 85%' }), null, 'AI ตอบข้อความเอง ไม่เรียกเครื่องมือ = ห้ามใช้');
  assert.equal(tq(ol('sales_total', {})), null, 'เครื่องมือที่ไม่มีจริง');
  assert.equal(tq(ol('oee', {})), null, 'OEE ไม่มีชื่อไลน์');
  assert.equal(tq(ol('oee', { subject: '   ' })), null);
  assert.equal(tq(ol('oee', { subject: 'HDF1', period: 'next_year' })), null, 'ช่วงนอกรายการ');
  assert.equal(tq(ol('oee', { subject: 'HDF1', period: 'month', month: 13 })), null);
  assert.equal(tq(ol('oee', { subject: 'HDF1', period: 'month' })), null, 'period=month แต่ไม่บอกเดือน');
  assert.equal(tq(ol('oee', { subject: 'HDF1', shift: 'evening' })), null);
  assert.equal(tq({ tool_calls: [{ function: { name: 'oee', arguments: '{ไม่ใช่ json' } }] }), null);
  assert.equal(toolCallToQuestion(firstToolCall(ol('oee', { subject: 'HDF1' })), {}), null, 'ไม่ส่งวันที่ = ไม่ตัดสิน');
});

test('ด่านอ่านกลับ: ชื่อที่ไปชนเจตนาอื่น = null ไม่ส่งเจตนาผิด', () => {
  /* "oee" + ชื่อที่มีคำว่า "ต่ำสุด" อ่านกลับได้ oee_lowest ⇒ ต้องไม่ผ่าน */
  assert.equal(toolCallToQuestion(firstToolCall(ol('oee', { subject: 'ต่ำสุด' })), { today: T }), null);
});

test('ชื่อภาษาไทยไม่ถูกตัดวรรณยุกต์/สระ', () => {
  const q = toolCallToQuestion(firstToolCall(ol('production', { subject: 'ชุดที่ 1 ฝาครอบ' })), { today: T });
  assert.equal(q.text, 'ยอดผลิต ชุดที่ 1 ฝาครอบ');
});

test('ชื่อจาก AI ถูกล้างอักขระแปลก + ตัดความยาว', () => {
  const q = toolCallToQuestion(firstToolCall(ol('downtime_top', { subject: 'HDF1"; drop table x; <b>' })), { today: T });
  assert.ok(!/[";<>]/.test(q.text), q.text);
  const long = toolCallToQuestion(firstToolCall(ol('downtime_top', { subject: 'A'.repeat(200) })), { today: T });
  assert.ok(long.text.length < 90);
});

test('ข้อความระบบมีวันที่/กะที่ส่งเข้ามา · คำถามถูกตัดที่ 300 ตัว', () => {
  const m = llmMessages('x'.repeat(500), { today: T, shiftNow: 'night' });
  assert.match(m[0].content, /2026-11-19/);
  assert.match(m[0].content, /กะดึก/);
  assert.equal(m[1].content.length, 300);
});

/* ── Gemini (ต้นแบบ 09/12) ───────────────────────────────────────────────── */
import { readFileSync } from 'node:fs';
import { geminiBody, aiCallsToMessage } from '../askBotLlm.js';

test('Gemini body: เครื่องมือชุดเดียวกับ llmTools() · คำถามตัดที่ 300 ตัว · ไม่มีเครื่องมืออื่นแอบติด', () => {
  const b = geminiBody('x'.repeat(500), { today: T, shiftNow: 'night' });
  assert.equal(b.contents.length, 1);
  assert.equal(b.contents[0].parts[0].text.length, 300);
  assert.match(b.systemInstruction.parts[0].text, /2026-11-19/);
  assert.equal(b.tools.length, 1);
  assert.deepEqual(b.tools[0].functionDeclarations.map(d => d.name), LLM_TOOL_KEYS);
  for (const d of b.tools[0].functionDeclarations) assert.equal(d.parametersJsonSchema.type, 'object');
  assert.ok(b.systemInstruction.parts[0].text.length <= 1500, 'Edge Function ปัด system > 1500');
});

test('ALLOWED ใน Edge Function askbot-ai ตรงกับ LLM_TOOL_KEYS (เพิ่มเครื่องมือแล้วลืมฝั่ง server = ตก)', () => {
  const src = readFileSync(new URL('../../../supabase/functions/askbot-ai/index.ts', import.meta.url), 'utf8');
  const m = src.match(/const ALLOWED = new Set\(\[([^\]]*)\]\)/);
  assert.ok(m, 'หา ALLOWED ไม่เจอ');
  const names = [...m[1].matchAll(/'([a-z_]+)'/g)].map(x => x[1]);
  assert.deepEqual([...names].sort(), [...LLM_TOOL_KEYS].sort());
});

test('จำลองผล Edge Function → คำถามมาตรฐาน · ว่าง/ผิดรูป = null (ถอยไปจับคำ)', () => {
  const msg = aiCallsToMessage([{ name: 'oee', args: { subject: 'HDF1', period: 'yesterday', shift: 'night' } }]);
  const q = toolCallToQuestion(firstToolCall(msg), { today: T });
  assert.equal(q.intent, 'oee');
  assert.equal(parseQuestion(q.text, T).intent, 'oee');
  assert.equal(firstToolCall(aiCallsToMessage([])), null);
  assert.equal(aiCallsToMessage(undefined), null);
  assert.equal(firstToolCall(aiCallsToMessage(null)), null);
  assert.equal(toolCallToQuestion(firstToolCall(aiCallsToMessage([{ name: 'drop_table', args: {} }])), { today: T }), null);
  assert.equal(toolCallToQuestion(firstToolCall(aiCallsToMessage([{ name: 'oee', args: {} }])), { today: T }), null);
});

test('ยอดผลิตภาพรวม (09/12): AI ไม่ใส่ชื่อ → "ยอดผลิต วันนี้" อ่านกลับเป็นยอดผลิตไม่มีชื่อ', () => {
  const q = toolCallToQuestion(firstToolCall(aiCallsToMessage([{ name: 'production', args: { period: 'today' } }])), { today: T });
  assert.equal(q.text, 'ยอดผลิต วันนี้');
  const p = parseQuestion(q.text, T);
  assert.deepEqual([p.intent, p.subject], ['production', '']);
});

test('📅 วันเดียว (14/12 · user ทัก "7/12/26" ตอบทั้งเดือน): ทุกเครื่องมือที่มีช่วงรับ date · date+period ขัดกัน = null', () => {
  const tools = Object.fromEntries(llmTools().map(t => [t.function.name, t.function.parameters]));
  for (const [k, p] of Object.entries(tools)) if (p.properties.period) assert.ok(p.properties.date, `${k} ต้องมีช่อง date`);
  const q = toolCallToQuestion(firstToolCall(ol('production', { subject: 'HDF1', date: '2026-11-07', shift: 'night' })), { today: T });
  const p = parseQuestion(q.text, T);
  assert.deepEqual([p.intent, p.period.from, p.period.to, p.shift.key], ['production', '2026-11-07', '2026-11-07', 'night']);
  assert.equal(toolCallToQuestion(firstToolCall(ol('production', { date: '2026-11-07', period: 'month', month: 11 })), { today: T }), null);
  assert.equal(toolCallToQuestion(firstToolCall(ol('production', { date: '7/11/26' })), { today: T }), null);
});

test('AI ขอกราฟรายเดือนของค้นปัญหาได้ · เครื่องมืออื่นส่ง chart = ไม่ผ่านด่าน (21/12)', () => {
  assert.deepEqual(toolCallToQuestion({ name: 'dt_search', args: { subject: 'รางconveyor', chart: 'month' } }, { today: '2026-12-21' }),
    { text: 'ปัญหา รางconveyor กราฟรายเดือน', intent: 'dt_search' });
  assert.equal(toolCallToQuestion({ name: 'dt_search', args: { subject: 'conveyor', chart: 'week' } }, { today: '2026-12-21' }), null);
  assert.equal(toolCallToQuestion({ name: 'oee', args: { chart: 'month' } }, { today: '2026-12-21' }), null);
  const t = llmTools().find(x => x.function.name === 'dt_search');
  assert.deepEqual(t.function.parameters.properties.chart.enum, ['month']);
});

test('AI: oee รับ chart=month → คำถามมาตรฐานที่ parse กลับได้ intent เดิม', async () => {
  const { toolCallToQuestion: tq } = await import('../askBotLlm.js');
  const r = tq({ name: 'oee', args: { subject: 'HDF1', chart: 'month' } }, { today: '2026-12-22' });
  assert.equal(r.intent, 'oee'); assert.match(r.text, /กราฟรายเดือน/);
});
