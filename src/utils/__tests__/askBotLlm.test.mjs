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

test('เครื่องมือ "สถานะตอนนี้" ไม่มีช่องช่วงเวลา · OEE/ยอดผลิต บังคับชื่อ', () => {
  const by = Object.fromEntries(llmTools().map(t => [t.function.name, t.function.parameters]));
  for (const k of ['down_now', 'mo_open', 'fourm_pending']) assert.equal(by[k].properties.period, undefined, k);
  assert.deepEqual(by.oee.required, ['subject']);
  assert.deepEqual(by.production.required, ['subject']);
  assert.equal(by.oee_lowest.properties.subject, undefined);
});

test('จำลอง: ทุกเครื่องมือ × ทุกช่วง × ทุกกะ อ่านกลับได้เจตนาเดียวกัน', () => {
  const periods = [{}, { period: 'today' }, { period: 'yesterday' }, { period: 'this_week' }, { period: 'last_week' },
    { period: 'this_month' }, { period: 'last_month' }, { period: 'month', month: 10 }, { period: 'month', month: 10, year: 2569 }];
  const shifts = [{}, { shift: 'day' }, { shift: 'night' }, { shift: 'current' }, { shift: 'previous' }];
  let n = 0;
  for (const name of LLM_TOOL_KEYS) for (const p of periods) for (const s of shifts) {
    const q = toolCallToQuestion(firstToolCall(ol(name, { subject: 'HDF1', ...p, ...s })), { today: T, shiftNow: 'day' });
    assert.ok(q, `${name} ${JSON.stringify({ ...p, ...s })}`);
    assert.equal(q.intent, name);
    n++;
  }
  assert.ok(n > 400);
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
