/* 📬 ingest-demand-mail — รับไฟล์แนบจากเมล (EDI 830/862) เข้าคิว `demand_mail_inbox`
   Project: DR ("Product DB") · verify_jwt = false (สคริปต์บนเครื่อง user ไม่มี JWT — ใช้ token แทน)

   สายงาน: Outlook → tools/outlook-mail-ingest/esm_mail_ingest.py → ที่นี่ → Storage `demand-mail` + แถวคิว
           → /planner-sales แผง 📬 → ตัวอ่าน EDI เดิมในแอป
   🔴 ฟังก์ชันนี้ **ไม่แกะไฟล์** — แค่เก็บเข้าคิว (ตัวอ่าน 830/862 มีที่เดียวคือ PlannerSales.jsx)

   auth: header `x-ingest-token` → sha256 → ต้องตรงแถว `demand_mail_tokens` ที่ is_active
   body: { action?: 'ping', message_id, subject, sender, received_at, host, kind?: 'demand'|'acct',
           files: [{ name, content_b64 }] }
   · kind (20/10): 'demand' = EDI 830/862 (default · จอ planner-sales) · 'acct' = monthly report ของบัญชี
     (GitHub Actions `acct-import` หยิบไปเขียน kpi_base_inputs ฝั่ง MAIN · ไม่ขึ้นจอ planner-sales)
   ตอบ:  { ok, saved: [..ชื่อไฟล์], duplicate: [..], rejected: [{name, reason}] }
   secrets: SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY (มีให้อัตโนมัติ) — ไม่ต้องตั้งเพิ่ม */
import { createClient } from 'jsr:@supabase/supabase-js@2';

/* 🏭 ระบบกรุ๊ปบน INET — env `GRP_MODE=1` เท่านั้น (Supabase ไม่ตั้ง ⇒ grpScan คืน handler เดิม · fetch ตัวเดิมเป๊ะ)
   งานสแกนวนทีละโรงงาน (`GRP_PLANTS` คั่นจุลภาค · ไม่ตั้ง = `GRP_LEGACY_PLANT` · body ระบุ plant_node_id = โรงงานเดียว) — รอบของโรงงาน P:
   ① อ่าน/แก้ /rest/v1/<ตาราง> ที่มีคอลัมน์ plant_node_id = เติม plant_node_id=eq.P (โครงตารางจาก OpenAPI ของฐานนั้น · อ่านไม่ได้ = ล้มทั้งรอบ)
   ② view ที่ไม่มีคอลัมน์โรงงาน (`GRP_RLS_VIEWS`) = อ่านด้วยบัตรชั่วคราวของโรงงาน P (เซ็นด้วย JWT_SECRET · อ่านอย่างเดียว · 5 นาที)
      ⇒ ด่านโรงงานของตารางใต้ view (security_invoker · 20261208c) กรองให้เอง · ไม่มี JWT_SECRET = ล้มรอบ (ไม่ปล่อยอ่านทั้งก้อน)
      + ตารางค่าตั้งต่อไซต์ (20261214a · E4) = บัตรเดียวกัน ⇒ RLS เลือกค่าของโรงงานนั้น ไม่มี = ค่ากรุ๊ป (กรองด้วย plant_node_id = ได้ 2 แถว)
   ③ upsert ที่ชี้ unique ที่แปลงเป็นรายโรงงานแล้ว (`GRP_PLANT_CONFLICT` = ชุดเดียวกับ src/utils/grpPlantUnique.js · มีด่าน) = เติม plant_node_id ใน on_conflict
   ④ ทุกคำขอแนบ header x-esm-plant (แถวใหม่ลงโรงงาน P · 20261210d · แจ้งเตือนตัดผู้รับคนละโรงงาน · 20261210b)
   ⑤ เรียก /functions/v1/* = ใส่ plant_node_id ใน body (ตัวส่งปลายทางอ่านต่อ)
   📄 docs/modules/group-platform.md §ขั้น B++ */
const GRP_MODE = Deno.env.get('GRP_MODE') === '1';
const GRP_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GRP_LEGACY = Deno.env.get('GRP_LEGACY_PLANT') || '';
const GRP_RLS_VIEWS = new Set(['v_kanban_round_due', 'v_store_abnormal',
  'qa_fme_config', 'obeya_cost_settings', 'dt_alert_config', 'kanban_calc_settings', 'transport_settings']);   // ตารางค่าตั้งต่อไซต์ (E4)
const GRP_PLANT_CONFLICT: Record<string, string> = {
  qa_fme_obligations: 'line_name,work_date,shift,mat_no,stage,seq',
  station_output_rollup: 'work_date,line_name,shift',
  energy_live: 'scope_kind,scope_name,field',
  energy_readings: 'scope_kind,scope_name,bucket_at',
  energy_daily: 'scope_kind,scope_name,day',
  energy_topic_unmapped: 'topic',
};
const grpAls = GRP_MODE ? new (await import('node:async_hooks')).AsyncLocalStorage<string>() : null;
const grpBaseFetch = globalThis.fetch;
const grpB64 = (b: Uint8Array | string) => btoa(typeof b === 'string' ? unescape(encodeURIComponent(b)) : String.fromCharCode(...b))
  .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const grpTokens = new Map<string, { tok: string; exp: number }>();
async function grpPlantToken(plant: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const hit = grpTokens.get(plant);
  if (hit && hit.exp - 60 > now) return hit.tok;
  const secret = Deno.env.get('JWT_SECRET') || '';
  if (!secret) throw new Error('grp: ไม่มี JWT_SECRET — อ่าน view รายโรงงานไม่ได้ หยุดรอบนี้');
  const exp = now + 300;
  const head = grpB64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = grpB64(JSON.stringify({ role: 'authenticated', aud: 'authenticated', iss: 'esm-grp-scan', iat: now, exp,
    grp: { v: 1, see: [plant], write: [], home: plant } }));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${head}.${body}`)));
  const tok = `${head}.${body}.${grpB64(sig)}`;
  grpTokens.set(plant, { tok, exp });
  return tok;
}
const grpCols = new Map<string, Promise<Record<string, boolean>>>();
const grpSameSet = (a: string, b: string) => a.split(',').map((s) => s.trim()).sort().join() === b.split(',').sort().join();
function grpPlantCols(origin: string, h: Headers): Promise<Record<string, boolean>> {
  let p = grpCols.get(origin);
  if (!p) {
    p = (async () => {
      const r = await grpBaseFetch(`${origin}/rest/v1/`, { headers: { apikey: h.get('apikey') ?? '', authorization: h.get('authorization') ?? '', accept: 'application/openapi+json' } });
      if (!r.ok) throw new Error(`grp: อ่านโครงตารางของ ${origin} ไม่ได้ (${r.status}) — หยุดรอบนี้ ไม่ปล่อยอ่านข้ามโรงงาน`);
      // deno-lint-ignore no-explicit-any
      const defs: Record<string, any> = (await r.json())?.definitions ?? {};
      const out: Record<string, boolean> = {};
      for (const [t, d] of Object.entries(defs)) out[t] = !!d?.properties?.plant_node_id;
      return out;
    })();
    p.catch(() => grpCols.delete(origin));
    grpCols.set(origin, p);
  }
  return p;
}
if (GRP_MODE) {
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const plant = grpAls!.getStore();
    if (!plant) return grpBaseFetch(input, init);
    const req = new Request(input, init);
    const url = new URL(req.url);
    const headers = new Headers(req.headers);
    if (['/rest/v1/', '/functions/v1/', '/storage/v1/'].some((p) => url.pathname.includes(p))) headers.set('x-esm-plant', plant);   // ภายนอก (Telegram) = ไม่แนบ
    let body: string | null = req.method === 'GET' || req.method === 'HEAD' ? null : await req.text();
    const m = url.pathname.match(/\/rest\/v1\/([A-Za-z0-9_]+)$/);
    if (m && m[1] !== 'rpc') {
      const t = m[1];
      if (GRP_RLS_VIEWS.has(t)) {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw new Error(`grp: ${t} อ่านอย่างเดียว`);
        headers.set('authorization', `Bearer ${await grpPlantToken(plant)}`);
      } else {
        const cols = await grpPlantCols(url.origin, headers);
        if (cols[t] && req.method !== 'POST' && !url.searchParams.has('plant_node_id')) url.searchParams.append('plant_node_id', `eq.${plant}`);
        const oc = url.searchParams.get('on_conflict');
        if (req.method === 'POST' && oc && GRP_PLANT_CONFLICT[t] && grpSameSet(oc, GRP_PLANT_CONFLICT[t])) url.searchParams.set('on_conflict', `plant_node_id,${oc}`);
      }
    } else if (url.pathname.includes('/functions/v1/') && body) {
      try {
        const o = JSON.parse(body);
        if (o && typeof o === 'object' && !Array.isArray(o) && !o.plant_node_id) body = JSON.stringify({ ...o, plant_node_id: plant });
      } catch (_) { /* ไม่ใช่ JSON = ส่งตามเดิม */ }
    }
    return grpBaseFetch(url.toString(), { method: req.method, headers, body, redirect: req.redirect, signal: req.signal });
  };
}
function grpPlants(): string[] {
  const list = (Deno.env.get('GRP_PLANTS') || '').split(',').map((s) => s.trim()).filter((s) => GRP_UUID.test(s));
  return list.length ? [...new Set(list)] : (GRP_UUID.test(GRP_LEGACY) ? [GRP_LEGACY] : []);
}
// deno-lint-ignore no-explicit-any
function grpScan<H extends (req: Request, ...rest: any[]) => Response | Promise<Response>>(h: H): H {
  if (!GRP_MODE) return h;
  // deno-lint-ignore no-explicit-any
  return (async (req: Request, ...rest: any[]) => {
    const text = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text();
    let one = '';
    try { one = String(JSON.parse(text || '{}')?.plant_node_id ?? ''); } catch (_) { /* ไม่ใช่ JSON */ }
    const plants = GRP_UUID.test(one) ? [one] : grpPlants();
    const hdr = { 'content-type': 'application/json' };
    if (!plants.length) return new Response(JSON.stringify({ error: 'GRP_MODE: ยังไม่ได้ตั้ง GRP_PLANTS / GRP_LEGACY_PLANT' }), { status: 500, headers: hdr });
    const out: { plant: string; status: number; body: string }[] = [];
    for (const p of plants) {
      try {
        const r = await grpAls!.run(p, () => h(new Request(req.url, { method: req.method, headers: req.headers, body: text || undefined }), ...rest));
        out.push({ plant: p, status: r.status, body: (await r.text().catch(() => '')).slice(0, 2000) });
      } catch (e) {
        out.push({ plant: p, status: 500, body: String(e) });
      }
    }
    const ok = out.every((o) => o.status < 400);
    return new Response(JSON.stringify({ ok, plants: out }), { status: ok ? 200 : 500, headers: hdr });
  }) as H;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const OK_EXT = /\.(xlsx|xlsm|xlsb|xls|csv)$/i;
const MAX_BYTES = 20 * 1024 * 1024;

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function b64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
/** ชื่อไฟล์ปลอดภัยสำหรับ path ใน storage (ชื่อจริงเก็บในคอลัมน์ file_name) */
const safeName = (n: string) => n.replace(/[^A-Za-z0-9._-]/g, '_').slice(-120);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const token = req.headers.get('x-ingest-token') || '';
  if (token.length < 20) return json({ error: 'unauthorized' }, 401);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: tok, error: tokErr } = await sb.from('demand_mail_tokens')
    .select(GRP_MODE ? 'id, plant_node_id' : 'id').eq('token_sha256', await sha256(token)).eq('is_active', true).maybeSingle();
  if (tokErr) return json({ error: tokErr.message }, 500);
  if (!tok) return json({ error: 'unauthorized' }, 401);
  await sb.from('demand_mail_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', tok.id);
  // 🏭 GRP_MODE: เมลของ token นี้ = โรงงานของ token (คิว/ไฟล์/เช็คซ้ำ/inspect อยู่ในโรงงานนั้น — บล็อกหัวไฟล์) · Supabase = ทางเดิม
  if (GRP_MODE) {
    if (!GRP_UUID.test(String(tok.plant_node_id || ''))) return json({ error: 'GRP_MODE: ไม่รู้โรงงานของ token' }, 500);
    return grpAls!.run(tok.plant_node_id, () => receive(sb, req));
  }
  return receive(sb, req);
});

// deno-lint-ignore no-explicit-any
async function receive(sb: any, req: Request): Promise<Response> {

  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  if (body?.action === 'ping') return json({ ok: true, pong: true });

  /* 🔎 ตรวจไฟล์ในคิว (2026-10-01) — ไฟล์จากเมลอ่านไม่ออกบนจอ ต้องแยกให้ได้ว่า
     "ไฟล์เสียระหว่างทาง" หรือ "ตัวอ่านในแอป" · อ่านอย่างเดียว คืนลายเซ็นไฟล์ + ชื่อชีต + แถวหัว */
  if (body?.action === 'inspect') {
    const { data: row, error: rErr } = await sb.from('demand_mail_inbox')
      .select('file_name, storage_path, size_bytes').eq('id', String(body.id || '')).maybeSingle();
    if (rErr || !row) return json({ error: rErr?.message || 'not found' }, 404);
    const { data: blob, error: dErr } = await sb.storage.from('demand-mail').download(row.storage_path);
    if (dErr || !blob) return json({ error: dErr?.message || 'download failed' }, 500);
    const buf = new Uint8Array(await blob.arrayBuffer());
    const head = [...buf.slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join(' ');
    const XLSX = await import('npm:xlsx@0.18.5');
    let sheets: unknown = null, readErr: string | null = null;
    try {
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      sheets = wb.SheetNames.map((n: string) => {
        const m = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) as unknown[][];
        return { name: n, rows: m.length, first: m.slice(0, 3).map(r => r.slice(0, 6).map(c => String(c).slice(0, 30))) };
      });
    } catch (e) { readErr = String(e); }
    return json({ file: row.file_name, stored: row.size_bytes, actual: buf.length, head, readErr, sheets });
  }

  const messageId = String(body?.message_id || '').trim();
  const kind = body?.kind === 'acct' ? 'acct' : 'demand';   // ชนิดอื่น/ไม่ส่ง = demand (พฤติกรรมเดิม)
  const files: any[] = Array.isArray(body?.files) ? body.files : [];
  if (!messageId) return json({ error: 'message_id required' }, 400);
  if (!files.length) return json({ ok: true, saved: [], duplicate: [], rejected: [] });

  const saved: string[] = [], duplicate: string[] = [], rejected: { name: string; reason: string }[] = [];
  const month = new Date().toISOString().slice(0, 7);

  for (const f of files) {
    const name = String(f?.name || '').trim();
    if (!name || !OK_EXT.test(name)) { rejected.push({ name, reason: 'ไม่ใช่ไฟล์ Excel/CSV' }); continue; }
    const { data: dup, error: dupErr } = await sb.from('demand_mail_inbox')
      .select('id').eq('message_id', messageId).eq('file_name', name).maybeSingle();
    if (dupErr) return json({ error: dupErr.message }, 500);
    if (dup) { duplicate.push(name); continue; }

    let bytes: Uint8Array;
    try { bytes = b64ToBytes(String(f.content_b64 || '')); } catch { rejected.push({ name, reason: 'base64 เสีย' }); continue; }
    if (!bytes.length) { rejected.push({ name, reason: 'ไฟล์ว่าง' }); continue; }
    if (bytes.length > MAX_BYTES) { rejected.push({ name, reason: 'ใหญ่เกิน 20MB' }); continue; }

    const path = `${month}/${crypto.randomUUID()}_${safeName(name)}`;
    const { error: upErr } = await sb.storage.from('demand-mail').upload(path, bytes, {
      contentType: 'application/octet-stream', cacheControl: '31536000', upsert: false,
    });
    if (upErr) return json({ error: `upload ${name}: ${upErr.message}`, saved, duplicate, rejected }, 500);

    const { error: insErr } = await sb.from('demand_mail_inbox').insert({
      message_id: messageId, file_name: name, storage_path: path, size_bytes: bytes.length,
      subject: body.subject ?? null, sender: body.sender ?? null,
      received_at: body.received_at || null, source_host: body.host ?? null, kind,
    });
    if (insErr) {
      await sb.storage.from('demand-mail').remove([path]);      // ไม่ทิ้งไฟล์กำพร้า
      if (insErr.code === '23505') { duplicate.push(name); continue; }
      return json({ error: `insert ${name}: ${insErr.message}`, saved, duplicate, rejected }, 500);
    }
    saved.push(name);
  }
  return json({ ok: true, saved, duplicate, rejected });
}
