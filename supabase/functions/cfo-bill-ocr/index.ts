/* ⚡ cfo-bill-ocr — อ่านรูปบิลค่าไฟ (กฟภ. PEA / กฟน. MEA) ด้วย Claude Vision → ช่องข้อมูล JSON
   Project: MAIN ("MAIN" · ewhdfqwfwofivojtsizn) · verify_jwt = true
   2026-12-05 · คำสั่ง user "CFO : Scope2 ค่าไฟ สแกนรูปบิลค่าไฟ และ OCR" · loop smf01 · 📄 docs/modules/activity-cfo.md §บิลค่าไฟ

   🔴 ฟังก์ชันนี้ "อ่าน" อย่างเดียว ไม่เขียน DB — จอเอาผลไปเติมฟอร์มให้คนตรวจ/แก้ก่อนบันทึกเสมอ
   auth: token ล็อกอินของผู้ใช้ (Authorization) → rpc has_perm('act_cfo:manage') = คีย์เดียวกับปุ่มบนจอ
   body: { image: <base64 ไม่มี prefix>, media_type: 'image/webp'|'image/jpeg'|'image/png' }
   ตอบ:  { ok: true, fields: {...}, model, usage } | { error }
   secret: ANTHROPIC_API_KEY (ไม่ตั้ง = ตอบ 503 "ยังไม่ได้ตั้งค่า" · จอยังกรอกมือได้) */
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'jsr:@supabase/supabase-js@2';

const MODEL = 'claude-opus-5-5';
const MAX_B64 = 7_000_000;           // ~5 MB รูป (จอบีบเป็น webp ~1200px แล้ว ปกติ < 500 KB)
const TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

const num = { type: ['number', 'null'] };
const txt = { type: ['string', 'null'] };
const date = { type: ['string', 'null'], description: 'YYYY-MM-DD ค.ศ. (แปลง พ.ศ. → ค.ศ. ด้วยการลบ 543)' };
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_bill', 'provider', 'ca_no', 'meter_no', 'customer_name', 'invoice_no', 'bill_month',
    'period_start', 'period_end', 'kwh', 'kwh_on_peak', 'kwh_off_peak', 'kw_demand', 'ft_rate', 'amount', 'rate_type', 'notes'],
  properties: {
    is_bill: { type: 'boolean', description: 'รูปนี้เป็นใบแจ้งค่าไฟฟ้า/ใบเสร็จค่าไฟฟ้าจริงไหม' },
    provider: { type: ['string', 'null'], enum: ['PEA', 'MEA', 'OTHER', null] },
    ca_no: { ...txt, description: 'เลขที่ผู้ใช้ไฟฟ้า / บัญชีแสดงสัญญา (CA) ตัวเลขล้วน' },
    meter_no: { ...txt, description: 'รหัสเครื่องวัด / หมายเลขมิเตอร์' },
    customer_name: txt,
    invoice_no: { ...txt, description: 'เลขที่ใบแจ้งหนี้ / เลขที่เอกสาร' },
    bill_month: { type: ['string', 'null'], description: 'เดือนของบิล (ประจำเดือน) รูปแบบ YYYY-MM ค.ศ.' },
    period_start: date,
    period_end: date,
    kwh: { ...num, description: 'หน่วยที่ใช้รวม (kWh) ทั้งบิล' },
    kwh_on_peak: { ...num, description: 'หน่วย On Peak (TOU) ถ้ามี' },
    kwh_off_peak: { ...num, description: 'หน่วย Off Peak + Holiday รวม (TOU) ถ้ามี' },
    kw_demand: { ...num, description: 'ความต้องการพลังไฟฟ้าสูงสุด (kW) ถ้ามี' },
    ft_rate: { ...num, description: 'ค่า Ft บาท/หน่วย (ติดลบได้)' },
    amount: { ...num, description: 'ยอดเงินรวมที่ต้องชำระ (บาท) รวม VAT' },
    rate_type: { ...txt, description: 'ประเภทอัตรา เช่น 3.2.2 / 4.2.2 TOU' },
    notes: { ...txt, description: 'สิ่งที่อ่านไม่ชัด/ไม่แน่ใจ หรือค่าที่ตรวจทานแล้วไม่ลงกัน (ภาษาไทยสั้นๆ)' },
  },
};

const SYSTEM = `คุณอ่านใบแจ้งค่าไฟฟ้า/ใบเสร็จของการไฟฟ้าส่วนภูมิภาค (PEA) หรือการไฟฟ้านครหลวง (MEA) ของโรงงาน
แล้วคืนค่าเป็น JSON ตาม schema เท่านั้น
- ค่าที่ไม่มีในรูปหรืออ่านไม่ออก = null ห้ามเดา ห้ามคำนวณแทนค่าที่ไม่ได้พิมพ์อยู่ (ยกเว้นตรวจทาน)
- ตัวเลขไม่มีจุลภาค ไม่มีหน่วย · วันที่เป็น ค.ศ. (พ.ศ. ลบ 543)
- ตรวจทาน: ถ้ามีเลขอ่านครั้งก่อน/ครั้งนี้และตัวคูณ ให้เทียบกับหน่วยที่ใช้รวม · ถ้ามี On/Off Peak ให้เทียบผลรวม
  ไม่ลงกัน = คงค่าที่พิมพ์บนบิล แล้วเขียนเหตุใน notes
- รูปไม่ใช่บิลค่าไฟ = is_bill false และช่องอื่น null`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const auth = req.headers.get('authorization') || '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { authorization: auth } } });
  const perm = await sb.rpc('has_perm', { perm_key: 'act_cfo:manage' });
  if (perm.error) return json({ error: `ตรวจสิทธิ์ไม่ได้: ${perm.error.message}` }, 401);
  if (perm.data !== true) return json({ error: 'ไม่มีสิทธิ์บันทึก CFO (act_cfo:manage)' }, 403);

  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ error: 'ยังไม่ได้ตั้งค่า AI อ่านบิล (ANTHROPIC_API_KEY) — กรอกเองได้ตามปกติ' }, 503);

  const body = await req.json().catch(() => null) as { image?: string; media_type?: string } | null;
  const image = String(body?.image || '');
  const mediaType = String(body?.media_type || '');
  if (!image || !TYPES.has(mediaType)) return json({ error: 'ต้องส่งรูป (webp/jpeg/png)' }, 400);
  if (image.length > MAX_B64) return json({ error: 'รูปใหญ่เกิน 5 MB' }, 413);

  const client = new Anthropic();
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType as 'image/webp', data: image } },
          { type: 'text', text: 'อ่านบิลค่าไฟนี้' },
        ],
      }],
    // deno-lint-ignore no-explicit-any
    } as any);
    if (res.stop_reason === 'refusal') return json({ error: 'AI ปฏิเสธการอ่านรูปนี้ — กรอกเอง' }, 422);
    if (res.stop_reason === 'max_tokens') return json({ error: 'AI ตอบไม่จบ — ลองใหม่หรือกรอกเอง' }, 502);
    // deno-lint-ignore no-explicit-any
    const text = (res.content as any[]).filter((b) => b.type === 'text').map((b) => b.text).join('');
    let fields: Record<string, unknown>;
    try { fields = JSON.parse(text); } catch { return json({ error: 'อ่านผล AI ไม่ได้ — กรอกเอง' }, 502); }
    return json({ ok: true, fields, model: res.model, usage: res.usage });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'AI คิวเต็ม — รอสักครู่แล้วลองใหม่' }, 429);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'คีย์ AI ไม่ถูกต้อง (ANTHROPIC_API_KEY)' }, 503);
    if (e instanceof Anthropic.APIError) return json({ error: `AI error ${e.status}: ${e.message}` }, 502);
    return json({ error: `อ่านบิลไม่สำเร็จ: ${(e as Error).message}` }, 500);
  }
});
