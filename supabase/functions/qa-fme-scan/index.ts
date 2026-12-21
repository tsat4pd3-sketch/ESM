// ══ QA FME scan — ฝ่ายผลิตเรียก QA มาตรวจชิ้นงาน (First–Middle–End) ═══════════════════
//
// "ระบบ 2" ตาม docs/INSPECTION_ALARM_SYSTEMS.md (ระบบ 1 = pm-daily-scan · ระบบ 3 = pm-plan-reminder)
//
// ⚠️ หน่วยงานตรวจ = ไลน์ × วันงาน × กะ × **รุ่น** ไม่ใช่ต่อออเดอร์ (คำสั่ง user: ลอตนึงมี 50 เลขออเดอร์)
//    → 50 ใบงานของรุ่นเดียวกัน = เรียก QA ครั้งเดียว
//    → งานคู่ RH/LH นับเป็นรุ่นเดียวกัน (จับกลุ่มด้วย dr_products.pair_mat_no) ไม่งั้นเรียกรัวๆ
//
// อ่านข้อมูลผลิตจาก DR (DR_URL/DR_ANON_KEY) · เขียน obligation + route Telegram ฝั่ง Main
// cron ทุก 5 นาที (ดู migration 20260819_qa_fme_scan_cron.sql) · verify_jwt=false เหมือน scan ตัวอื่น
//
// ปิดทั้งระบบได้ที่ qa_fme_config.is_enabled (default false — ต้องกดเปิดเองที่ /qa)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

/* 🏭 ระบบกรุ๊ปบน INET ไม่ใช้ Telegram (user 10/12) — env `GRP_MODE=1` เท่านั้น (Supabase ไม่ตั้ง ⇒ ส่ง Telegram เหมือนเดิมเป๊ะ)
   ตัดทุก request ไป api.telegram.org ก่อนออกเน็ต — ฐานสำเนามี bot_token จริงติดมา (ล้างใน 20261210f ด้วย) · ตอบ 403 แบบที่ Telegram ตอบ
   ⇒ โค้ดเดิมถือว่า "ส่งไม่สำเร็จ" ตามทางปกติ แจ้งเตือนในแอปเดินต่อ · 📄 docs/modules/group-platform.md §ขั้น B++ */
if (Deno.env.get('GRP_MODE') === '1') {
  const grpTgBase = globalThis.fetch;
  globalThis.fetch = ((input: Request | URL | string, init?: RequestInit) => {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (u.startsWith('https://api.telegram.org/')) {
      return Promise.resolve(new Response(JSON.stringify({ ok: false, error_code: 403, description: 'Telegram ปิดบนระบบกรุ๊ป (INET)' }),
        { status: 403, headers: { 'content-type': 'application/json' } }));
    }
    return grpTgBase(input, init);
  }) as typeof fetch;
}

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

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN');
const TELEGRAM_CHAT_ID   = Deno.env.get('TELEGRAM_CHAT_ID');
// ⚠️ ต้องตั้ง secret DR_URL / DR_ANON_KEY ที่ Supabase project (Edge Functions → Secrets)
// ⚠️ `clean()` ตัดอักขระที่ใส่ใน HTTP header ไม่ได้ทิ้ง (นอกช่วง ASCII printable) — เจอจริง 2026-08-19:
//    คนวาง secret โดยก๊อป "ค่าที่ถูกปิดบัง" จากหน้าเว็บมา ได้ตัว • (U+2022) มาทั้งพวง แล้ว fetch โยน
//    "not a valid ByteString" ซึ่งอ่านไม่ออกว่าต้นเหตุคืออะไร · ตัดทิ้งแล้วจะได้ 401 จาก DR แทน
//    = error ที่ชี้ทางถูก ("key ผิด") · ดูค่าที่ตั้งไว้จริงได้ที่ `?diag=1`
const clean = (s: string) => s.replace(/[^\x20-\x7E]/g, '').trim();
const DR_URL = clean(Deno.env.get('DR_URL') || '').replace(/\/$/, '');
// 🔐 2026-12-17 แผนปิด anon บน DR: ตั้ง secret DR_SERVICE_ROLE_KEY แล้วใช้ตัวนั้นก่อน · ไม่ตั้ง = ใช้ DR_ANON_KEY ตามเดิม
const DR_KEY = clean(Deno.env.get('DR_SERVICE_ROLE_KEY') || Deno.env.get('DR_ANON_KEY') || '');
let BOT_TOKEN: string | undefined = TELEGRAM_BOT_TOKEN;

/* ── วันงานไทย (ตัด 08:00) — กฎเดียวกับ getWorkDate ทั้งระบบ ห้ามใช้ toISOString ตรงๆ ── */
function bangkok(d: Date) { return new Date(d.getTime() + 7 * 3600_000); }
function workDateOf(d: Date): string {
  const b = bangkok(d);
  if (b.getUTCHours() < 8) b.setUTCDate(b.getUTCDate() - 1);
  return b.toISOString().slice(0, 10);
}
function hhmm(iso: string | null): string {
  if (!iso) return '-';
  const b = bangkok(new Date(iso));
  return `${String(b.getUTCHours()).padStart(2, '0')}:${String(b.getUTCMinutes()).padStart(2, '0')}`;
}
const norm = (s: unknown) => String(s ?? '').replace(/[\s-]/g, '').toUpperCase();
/* "พาร์ทจริง" = สินค้า ไม่ใช่ MAT ตัวเดียว (กฎเหล็ก CLAUDE.md · 13/11 user: สาย 60/61 มี FTM/AAT/FVL
   คนละ MAT แต่เลขพาร์ทลูกค้าเดียวกัน ⇒ สลับลูกค้า ≠ เปลี่ยนรุ่น · ห้ามเรียก First ใหม่)
   🔴 ตรรกะต้องตรงกับ `partCoreOf()` ใน src/utils/partGroup.js ทุกบรรทัด (edge import src ไม่ได้) */
function partCoreOf(pNo: unknown): string {
  const toks = String(pNo || '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  if (!toks.length) return '';
  if (toks.length >= 3) {
    const mid = toks.slice(1, -1).join('');
    if (mid.length >= 3 && /\d/.test(mid)) return mid;
  }
  return toks.join('');
}

/* ── Telegram routing (pattern เดียวกับ mtn-daily-summary) ── */
type Route = { enabled: boolean; chats: string[]; template?: string | null };
async function getBotToken(): Promise<string | undefined> {
  try {
    const { data } = await supabase.from('notification_settings').select('bot_token').eq('id', 1).maybeSingle();
    const t = data?.bot_token ? String(data.bot_token).trim() : '';
    return t || TELEGRAM_BOT_TOKEN || undefined;
  } catch { return TELEGRAM_BOT_TOKEN || undefined; }
}
async function loadRoutes(): Promise<Record<string, Route>> {
  try {
    const [{ data: rules }, { data: channels }] = await Promise.all([
      supabase.from('notification_rules').select('event_key, is_enabled, channel_ids, channel_id'),
      supabase.from('telegram_channels').select('id, chat_id, is_active'),
    ]);
    const chatById = new Map<string, string>();
    for (const c of channels ?? []) {
      if (c.is_active && c.chat_id) chatById.set(String(c.id), String(c.chat_id).trim());
    }
    const map: Record<string, Route> = {};
    for (const r of rules ?? []) {
      const ids: string[] = Array.isArray((r as Record<string, unknown>).channel_ids)
        ? ((r as Record<string, unknown>).channel_ids as string[])
        : (r as { channel_id?: string }).channel_id ? [(r as { channel_id: string }).channel_id] : [];
      const chats = [...new Set(ids.map((id) => chatById.get(String(id))).filter((v): v is string => !!v))];
      map[r.event_key as string] = { enabled: r.is_enabled as boolean, chats };
    }
    return map;
  } catch { return {}; }
}
function chatsFor(routes: Record<string, Route>, key: string): string[] | null {
  const r = routes[key];
  if (r && !r.enabled) return null;                       // ปิดที่ /notification-config = ไม่ส่ง
  if (r && r.chats.length) return r.chats;
  /* 🔔 มีกฎแต่ไม่ได้เลือกห้อง = ในแอปอย่างเดียว (13/11 · กฎ: แจ้งเตือนใหม่ = ในแอป ห้ามเพิ่มทาง Telegram)
     เดิมถอยไปห้อง default ⇒ เปิดสวิตช์ FME แล้วข้อความเด้งเข้ากลุ่ม Telegram รวมโดยไม่มีใครตั้ง */
  if (r) return [];
  return TELEGRAM_CHAT_ID ? [TELEGRAM_CHAT_ID] : [];      // ไม่มีกฎเลย (ยังไม่ apply migration) = ห้อง default
}
/* ── 🔔 แจ้งเตือน "ในแอป" (กระดิ่ง + Web Push ผ่าน trigger trg_notify_push) ───────────────
   เดิมฟังก์ชันนี้ส่ง **Telegram ทางเดียว** — ถอด Telegram ออกเมื่อไหร่ การแจ้งเตือนหายสนิท
   (พบตอนสำรวจการย้ายระบบลง on-premise 2026-09-14 · ดู docs/LOCAL-SERVER-MIGRATION-SPEC.md §13)
   ⚠️ ผู้รับมาจาก RPC `notify_recipients` จุดเดียวของระบบ (role × ส่วนงาน × แผนก)
      **ห้ามเขียนเงื่อนไขกรองผู้รับในไฟล์นี้** — Telegram กับในแอปต้องอ้างกติกาแถวเดียวกัน
   ⚠️ ไม่ตั้ง `inapp_roles` ที่ /notification-config = ไม่แจ้งในแอป (opt-in)
      ⇒ deploy แล้วพฤติกรรมเดิมเป๊ะ จนกว่า admin จะตั้งผู้รับ
   คืนค่า: ส่งถึงใครจริงไหม (ผู้เรียกบางจุดใช้ตัดสินว่าจะ mark ว่าแจ้งแล้วหรือยัง) */
async function notifyInApp(eventKey: string, htmlMessage: string, type = 'info'): Promise<boolean> {
  const { data: rule, error: ruleErr } = await supabase
    .from('notification_rules').select('label, inapp_roles').eq('event_key', eventKey).maybeSingle();
  if (ruleErr) { console.error('qa-fme-scan: load rule', ruleErr.message); return false; }
  const roles = Array.isArray(rule?.inapp_roles) ? (rule!.inapp_roles as string[]) : [];
  if (!roles.length) return false;                    // ยังไม่ตั้งผู้รับ = เงียบตามเดิม
  let users: string[] = [];
  const { data, error } = await supabase.rpc('notify_recipients', { p_event: eventKey, p_section: null });
  if (error) {                                        // RPC ล่ม = ถอยไปตาม role ห้ามเงียบ
    console.error('qa-fme-scan: notify_recipients', error.message);
    const { data: byRole } = await supabase.from('profiles').select('id').in('role', roles);
    users = (byRole ?? []).map((p) => p.id as string);
  } else {
    users = (data ?? []).map((r: unknown) =>
      typeof r === 'string' ? r : (r as { notify_recipients?: string })?.notify_recipients).filter(Boolean) as string[];
  }
  const ids = [...new Set(users.filter(Boolean))];
  if (!ids.length) return false;
  const body = String(htmlMessage)
    .replace(/<[^>]+>/g, '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
  // supabase-js ไม่ throw — ต้องอ่าน error เอง ไม่งั้นแจ้งเตือนหายเงียบ (กฎเหล็กข้อ 1 ใน CLAUDE.md)
  const { error: insErr } = await supabase.from('notifications').insert(
    ids.map((uid) => ({ user_id: uid, title: rule?.label || eventKey, body, type })),
  );
  if (insErr) { console.error('qa-fme-scan: insert notifications', insErr.message); return false; }
  return true;
}

/* ── 🔔 กระดิ่งในแอป "รายไลน์" — ส่งเฉพาะ QC ที่ดูแลไลน์นั้น (30/11 · คำสั่ง user) ──────────────
   วัด 30/11: qa_fme_call + qa_fme_overdue = 32% ของกระดิ่งทั้งระบบ · ถึง QA ทั้ง 25 คนทุกรอบ · อ่าน 1%
   ⇒ ผู้รับต่อไลน์ = RPC `qa_fme_recipients(event, line)` (notify_recipients ∩ qa_inspector_scopes ·
      ไลน์ที่ยังไม่ตั้งผู้ตรวจ = ทุกคนเหมือนเดิม) แล้วประกอบ **1 ใบ/คน/รอบ** ที่มีเฉพาะไลน์ของคนนั้น
   ⚠️ ยังเป็นกฎ "1 ข้อความต่อรอบ" ต่อคน (ห้ามวนส่งรายรายการ) · RPC ล่ม = ถอยไป notifyInApp แบบเดิม ห้ามเงียบ
   blocks: [{ line, html, count, unlinked }] · header(n) / footer(unlinked) ประกอบข้อความตามจำนวนของคนนั้น */
async function notifyInAppByLine(
  eventKey: string,
  blocks: { line: string; html: string; count: number; unlinked: number }[],
  header: (n: number) => string,
  footer: (unlinked: number) => string,
  fallbackMsg: string,
  type = 'info',
): Promise<boolean> {
  const { data: rule, error: ruleErr } = await supabase
    .from('notification_rules').select('label, inapp_roles').eq('event_key', eventKey).maybeSingle();
  if (ruleErr) { console.error('qa-fme-scan: load rule', ruleErr.message); return false; }
  const roles = Array.isArray(rule?.inapp_roles) ? (rule!.inapp_roles as string[]) : [];
  if (!roles.length) return false;                    // ยังไม่ตั้งผู้รับ = เงียบตามเดิม
  const lines = [...new Set(blocks.map(b => b.line))];
  const byUser = new Map<string, typeof blocks>();
  for (const line of lines) {
    const { data, error } = await supabase.rpc('qa_fme_recipients', { p_event: eventKey, p_line: line });
    if (error) {                                      // RPC ล่ม/ยังไม่ลง migration = ถอยไปแบบเดิมทั้งก้อน
      console.error('qa-fme-scan: qa_fme_recipients', error.message);
      return notifyInApp(eventKey, fallbackMsg, type);
    }
    const ids = (data ?? []).map((r: unknown) =>
      typeof r === 'string' ? r : (r as { qa_fme_recipients?: string })?.qa_fme_recipients).filter(Boolean) as string[];
    for (const uid of new Set(ids)) {
      if (!byUser.has(uid)) byUser.set(uid, []);
      byUser.get(uid)!.push(...blocks.filter(b => b.line === line));
    }
  }
  if (!byUser.size) return false;
  const strip = (html: string) => String(html)
    .replace(/<[^>]+>/g, '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const rows = [...byUser.entries()].map(([uid, bl]) => {
    const n = bl.reduce((a, b) => a + b.count, 0);
    const unlinked = bl.reduce((a, b) => a + b.unlinked, 0);
    const shown = bl.slice(0, MAX_LINES_INAPP);
    const more = bl.length - shown.length;
    const body = strip(header(n) + '\n\n' + shown.map(b => b.html).join('\n')
      + (more > 0 ? `\n…อีก ${more} ไลน์` : '') + footer(unlinked)).slice(0, 300);
    return { user_id: uid, title: rule?.label || eventKey, body, type };
  });
  const { error: insErr } = await supabase.from('notifications').insert(rows);
  if (insErr) { console.error('qa-fme-scan: insert notifications (by line)', insErr.message); return false; }
  return true;
}
const MAX_LINES_INAPP = 12;

/* ⚠️ ต้องคืนว่า "ส่งออกจริงไหม" — ผู้เรียกใช้ค่านี้ตัดสินว่าจะ mark alert_count หรือไม่
   ส่งพลาดแล้ว mark = งานตรวจก้อนนั้นเงียบถาวรทั้งที่ไม่มีใครเคยได้รับแจ้ง
   (กฎเดียวกับ shipping-phase-scan / store-daily-scan — ห้าม .catch(() => {}) เปล่าๆ) */
async function sendTelegram(message: string, chats: string[]): Promise<boolean> {
  const list = [...new Set(chats.filter(Boolean))];
  if (!BOT_TOKEN || !list.length) return false;
  const res = await Promise.all(list.map(async (chat) => {
    try {
      const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text: message, parse_mode: 'HTML' }),
      });
      if (!r.ok) console.error(`qa-fme-scan: telegram ${chat} → ${r.status} ${await r.text()}`);
      return r.ok;
    } catch (e) {
      console.error(`qa-fme-scan: telegram ${chat} →`, (e as Error)?.message || e);
      return false;
    }
  }));
  return res.some(Boolean);
}

/* ── DR REST (คนละ project — ใช้ anon key ตาม convention ของ supabaseDR) ── */
/* ⚠️ PostgREST ตัดที่ 1000 แถว/คำขอเงียบๆ — อ่านทีละหน้าจนหมดเสมอ (13/11 · dry-run จริงเจอ
   ใบผลิต 2 วัน = 1,011 ใบ แต่อ่านได้ 1,000 ⇒ รุ่นที่ตกไปไม่เกิดงาน First/End โดยไม่มีใครรู้)
   `orderCol` = คอลัมน์ไม่ซ้ำที่ใช้เรียงให้หน้าไม่เหลื่อมกัน (ไม่เรียง = หน้าซ้อน/ข้ามแถวได้) */
const DR_PAGE = 1000;
async function dr<T>(path: string, orderCol = 'id'): Promise<T[]> {
  if (!DR_URL || !DR_KEY) return [];
  const out: T[] = [];
  for (let off = 0; ; off += DR_PAGE) {
    const url = `${DR_URL}/rest/v1/${path}${path.includes('?') ? '&' : '?'}order=${orderCol}&limit=${DR_PAGE}&offset=${off}`;
    const res = await fetch(url, { headers: { apikey: DR_KEY, Authorization: `Bearer ${DR_KEY}` } });
    if (!res.ok) throw new Error(`DR ${path} → ${res.status} ${await res.text()}`);
    const rows = await res.json() as T[];
    out.push(...rows);
    if (rows.length < DR_PAGE) return out;
    if (off >= 50 * DR_PAGE) throw new Error(`DR ${path} → เกิน ${50 * DR_PAGE} แถว (หยุดกันวนไม่จบ)`);
  }
}

type Sess = { id: string; work_date: string; line_name: string; shift: string; status: string; closed_at: string | null };
type Ord  = { id: string; session_id: string; mat_no: string | null; part_name: string | null;
              status: string; opened_at: string | null; confirmed_at: string | null;
              qty: number | null; qty_ok: number | null; qty_actual: number | null;
              /* 📦 ใบนี้ยกยอดมาจากกะก่อนไหม (2026-12-08) — ใบยกยอดถูก "เปิด" ตอนเปิดกะ 08:00
                 แต่หน้างานเริ่มเดินจริง 08:30-09:00 ⇒ เรียก QA ตอน 08:00 = เรียกตอนยังไม่ผลิต */
              carry_over_from_session_id: string | null };
type Prod = { mat_no: string | null; pair_mat_no: string | null; name: string | null;
              p_no: string | null; is_operation: boolean | null; op_parent_mat: string | null };

const STAGE_LABEL: Record<string, string> = { first: 'ชิ้นแรก (First)', middle: 'ระหว่างผลิต (Middle)', end: 'ชิ้นสุดท้าย (End)' };
const REASON_LABEL: Record<string, string> = {
  shift_start: 'เริ่มกะ', model_change: 'เปลี่ยนรุ่น', mid_run: 'รุ่นนี้ผลิตต่อเนื่องนาน',
  model_change_out: 'จบรุ่น (กำลังเปลี่ยนรุ่น)', shift_end: 'ปิดกะ', lot_end: 'ครบล็อต',
};
// สเตจของ obligation ↔ stage ในใบตรวจ (qa_inspection_sheets.stage) — ใช้จับคู่ว่า "ตรวจแล้ว"
const SHEET_STAGE: Record<string, string> = { first: 'setup_first', middle: 'inprocess', end: 'final' };

Deno.serve(grpScan(async (req) => {
  try {
    // ?diag=1 = ตรวจว่า secret ที่ตั้งไว้ใช้ได้จริงไหม (ยาวเท่าไหร่ · เป็น ASCII ล้วนไหม · หัว/ท้าย)
    // ไม่โชว์ค่าเต็ม · มีไว้เพราะ "วาง secret ผิด" วินิจฉัยจาก error ปลายทางไม่ออก (เคยเจอวางตัว • มา)
    if (new URL(req.url).searchParams.get('diag') === '1') {
      const raw = { url: Deno.env.get('DR_URL') || '', key: Deno.env.get('DR_ANON_KEY') || '' };
      const info = (s: string) => ({
        len: s.length,
        ascii_only: /^[\x20-\x7E]*$/.test(s),
        head: s.slice(0, 8),
        tail: s.slice(-8),
        bad_chars: [...new Set([...s].filter(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) > 126))]
          .map(c => `U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`),
      });
      return json({ ok: true, raw: { DR_URL: info(raw.url), DR_ANON_KEY: info(raw.key) },
                    used: { DR_URL: info(DR_URL), DR_ANON_KEY: info(DR_KEY) } });
    }

    // ?dry=1 = โหมดทดลอง — อ่านข้อมูลผลิตจริงแล้วบอกว่า "จะเรียกอะไรบ้าง"
    // **ไม่เขียน DB · ไม่ส่ง Telegram** · ใช้ดูผลก่อนกดเปิดสวิตช์จริง (ทำงานได้แม้ระบบยังปิดอยู่)
    const dry = new URL(req.url).searchParams.get('dry') === '1';

    const { data: cfg } = await supabase.from('qa_fme_config').select('*').eq('id', 1).maybeSingle();
    if (!cfg) return json({ ok: false, error: 'ยังไม่มี qa_fme_config (apply migration 20260819_qa_fme_call.sql)' });
    if (!cfg.is_enabled && !dry) return json({ ok: true, skipped: 'ปิดอยู่ (qa_fme_config.is_enabled = false)' });
    if (!DR_URL || !DR_KEY) return json({ ok: false, error: 'ยังไม่ได้ตั้ง secret DR_URL / DR_ANON_KEY' });

    BOT_TOKEN = await getBotToken();
    const routes = await loadRoutes();
    const now = new Date();
    const today = workDateOf(now);
    const yest  = workDateOf(new Date(now.getTime() - 86400_000));

    /* ── 1) ข้อมูลผลิต 2 วันงานล่าสุด (กะดึกข้ามวัน) ── */
    const sessions = await dr<Sess>(
      `production_sessions?select=id,work_date,line_name,shift,status,closed_at&work_date=in.(${today},${yest})`);
    if (!sessions.length) return json({ ok: true, note: 'ไม่มีกะในช่วงที่สแกน' });

    const sIds = sessions.map(s => s.id);
    const orders = await dr<Ord>(
      `prod_orders?select=id,session_id,mat_no,part_name,status,opened_at,confirmed_at,qty,qty_ok,qty_actual,carry_over_from_session_id&session_id=in.(${sIds.join(',')})`);
    const products = await dr<Prod>('dr_products?select=mat_no,pair_mat_no,name,p_no,is_operation,op_parent_mat');
    /* เพดาน 1000 แถว: `dr()` อ่านทีละหน้าจนหมดแล้ว (13/11) — `truncated` เหลือไว้ให้รูปคำตอบเดิมไม่เปลี่ยน */
    const truncated: string[] = [];
    /* lot_size รายพาร์ท = ฐานของคาบตรวจ Middle (คำสั่ง user 2026-08-20)
       ⚠️ ไม่ตั้ง lot_size = ไม่เดา → พาร์ทนั้นไม่มี Middle แต่ต้องรายงานออกมา ห้ามเงียบ */
    /* ⚠️ kanban_standards ไม่มีคอลัมน์ line_name (เจอตอน dry-run 2026-08-21 → 42703)
       ไลน์ผูกผ่าน product_id → dr_products.line_name · ที่นี่เอาแค่ product_id พอสำหรับแยกแถวซ้ำ */
    type Kstd = { mat_no: string; product_id: string | null; lot_size: number | null;
                  qty_per_kanban: number | null; min_qty: number | null; max_qty: number | null };
    const kstd = await dr<Kstd>(
      'kanban_standards?select=mat_no,product_id,lot_size,qty_per_kanban,min_qty,max_qty&is_active=eq.true');
    /* ⚠️ 1 mat มีได้หลายแถว (คนละไลน์/ปลายทาง) — เดิม `set()` ทับกันไปเรื่อยๆ แถวสุดท้ายชนะ
       = หยิบ lot_size มาแบบสุ่มโดยไม่มีใครรู้ · ถ้าค่าไม่ตรงกัน **ไม่เลือกให้เอง** ต้องรายงาน */
    const lotRows = new Map<string, Kstd[]>();
    for (const k of kstd) if (k.mat_no) lotRows.set(k.mat_no, [...(lotRows.get(k.mat_no) ?? []), k]);

    /* ⚠️⚠️ `kanban_standards.lot_size` ใช้เป็นขนาดล็อตผลิตไม่ได้ (พิสูจน์จาก dry-run จริง 2026-08-21)
       PlannerSales ตอนกด Apply เขียน **จำนวนใบคัมบังต่อล็อต** (`kanbanPerLot = ⌈lot_qty/packaging⌉`)
       ลงคอลัมน์นี้เมื่อ calc_type = production → ค่า 1 = "1 ใบต่อล็อต" ไม่ใช่ 1 ชิ้น
       ข้อมูลจริง: 8 พาร์ทได้ 1 · 4 พาร์ทได้ 3,000-6,000 · 13 พาร์ทไม่มีค่า = ไม่มีตัวไหนเป็นล็อตผลิต

       ขนาดล็อตจริงอยู่ที่ `kanban_calc_params` (ค่าที่ planner กรอกเองในแท็บคำนวณ Kanban):
         · production → `lot_qty`  = **ชิ้น** อยู่แล้ว (พิสูจน์: `infoLT = lot_qty × CT` เวลา = ชิ้น × วิ/ชิ้น)
         · withdrawal → `lot_size` = **ใบคัมบัง** (พิสูจน์: `totalKanban = maxKanban + lotSize` บวกกับจำนวนใบ
           · ตรงกับหน้าจอจริง MAX 121 + LOT 40 = TOTAL 161)
           **1 ใบ = 1 กล่อง = packaging ชิ้น** ⇒ ชิ้น = `lot_size × packaging`
           ตรวจกับข้อมูลจริง 2026-08-21: 10100335 = 50×10 · 10101158 = 40×14 · 10100333 = 15×35
           → ออกมา 500-600 ชิ้นทุกตัว = ล็อตที่ตั้งใจตั้งไว้จริง ไม่ใช่ค่ามั่ว */
    type Kparam = { mat_no: string; calc_type: string | null; lot_qty: number | null;
                    lot_size: number | null; packaging: number | null };
    const kparam = await dr<Kparam>('kanban_calc_params?select=mat_no,calc_type,lot_qty,lot_size,packaging', 'mat_no');
    const paramRows = new Map<string, Kparam>();
    for (const p of kparam) if (p.mat_no) paramRows.set(p.mat_no, p);

    const lotByMat = new Map<string, number>();
    const lotSource = new Map<string, string>();   // mat → เอาค่ามาจากช่องไหน (ต้องบอกได้เสมอ)
    const lotConflict = new Map<string, number[]>();
    const pos = (v: unknown) => { const n = Number(v); return n > 0 ? n : 0; };
    for (const mat of new Set([...lotRows.keys(), ...paramRows.keys()])) {
      const p = paramRows.get(mat);
      // (1) ล็อตผลิต (แท็บ Production) เป็น "ชิ้น" อยู่แล้ว
      const lotQty = pos(p?.lot_qty);
      if (lotQty > 0) { lotByMat.set(mat, lotQty); lotSource.set(mat, 'calc_params.lot_qty (ชิ้น)'); continue; }
      // (2) ล็อตเบิกถอน (แท็บ Withdrawal) เป็น "ใบ" → × packaging (ชิ้น/กล่อง) ให้เป็นชิ้น
      //     ไม่รู้ packaging = แปลงไม่ได้ → ไม่เดา ปล่อยตกไปข้อถัดไป
      const lotCards = pos(p?.lot_size);
      const pkg = pos(p?.packaging) || pos((lotRows.get(mat) ?? []).find(k => pos(k.qty_per_kanban))?.qty_per_kanban);
      if (lotCards > 0 && pkg > 0) {
        lotByMat.set(mat, lotCards * pkg);
        lotSource.set(mat, `calc_params.lot_size ${lotCards} ใบ × ${pkg} ชิ้น/กล่อง`);
        continue;
      }
      // ท้ายสุดค่อยใช้ kanban_standards (ปนหน่วย "ใบ" กับ "ชิ้น" — ด่าน mid_min_pcs จะกรองอีกชั้น)
      const vals = [...new Set((lotRows.get(mat) ?? []).map(r => pos(r.lot_size)).filter(v => v > 0))];
      if (vals.length === 1) { lotByMat.set(mat, vals[0]); lotSource.set(mat, 'kanban_standards.lot_size'); }
      else if (vals.length > 1) lotConflict.set(mat, vals.sort((a, b) => a - b));
    }
    const { data: partRules } = await supabase.from('qa_fme_part_rules').select('*');
    const ruleByMat = new Map<string, { mid_every_pcs: number | null; is_active: boolean;
      mid_mode?: string | null; mid_every_min?: number | null; sample_n?: number | null }>();
    for (const r of partRules ?? []) ruleByMat.set(r.mat_no, r);

    /* ── 2) จับคู่ RH/LH เป็น "รุ่นเดียวกัน" — ตัวแทนกลุ่ม = mat ที่เรียงน้อยกว่า ── */
    const pairOf = new Map<string, string>();
    const nameOf = new Map<string, string>();
    const opParent = new Map<string, string>();   // รายการขั้นตอน (OP) → พาร์ทจริง
    const opNoParent = new Set<string>();         // OP ที่ยังไม่ผูกพาร์ทจริง (ต้องบอก ห้ามซ่อน)
    const pnoOf = new Map<string, string>();      // mat SAP → เลขพาร์ทลูกค้า (เส้นที่เชื่อมกับ QA)
    for (const p of products) {
      if (!p.mat_no) continue;
      if (p.name) nameOf.set(p.mat_no, p.name);
      if (p.p_no) pnoOf.set(p.mat_no, p.p_no);
      if (p.pair_mat_no) pairOf.set(p.mat_no, p.pair_mat_no);
      if (p.is_operation) {
        if (p.op_parent_mat) opParent.set(p.mat_no, p.op_parent_mat);
        else opNoParent.add(p.mat_no);
      }
    }
    // ⚠️ ยุบ "รายการขั้นตอน (OP)" เข้าพาร์ทจริงก่อนเสมอ แล้วค่อยจับคู่ RH/LH
    //    OP (ขับนัท/สปอต เช่น `E025 (M6 ไม่มีเกลียว)`) ไม่ใช่ "รุ่น" ที่ QA ตรวจ — เป็นขั้นตอนย่อย
    //    ของพาร์ทเดียวกัน · ไม่ยุบ = เรียก QA ซ้ำหลายรอบต่อพาร์ทเดียว (dry-run 2026-08-19 เจอ
    //    14/30 รายการเป็น OP) · กฎเหล็กชั้น Operation ใน CLAUDE.md
    //    OP ที่ยังไม่ผูกพาร์ทจริง (op_parent_mat null) = ใช้เลขเดิมไปก่อน + ติดธงบอกให้ไปผูก
    // MAT ทุกตัวที่เลขพาร์ทลูกค้าแกนเดียวกัน → ตัวแทน = เลขที่เรียงน้อยสุด (ไม่ใช่ OP · OP ยุบเข้าพาร์ทจริงแล้ว)
    const coreOf = (mat: string) => partCoreOf(pnoOf.get(mat));
    const coreRep = new Map<string, string>();
    const coreMats = new Map<string, string[]>();
    for (const p of products) {
      if (!p.mat_no || p.is_operation) continue;
      const c = partCoreOf(p.p_no);
      if (!c) continue;
      const cur = coreRep.get(c);
      if (!cur || p.mat_no < cur) coreRep.set(c, p.mat_no);
      coreMats.set(c, [...(coreMats.get(c) ?? []), p.mat_no]);
    }
    const repOf = (mat: string) => { const c = coreOf(mat); return (c && coreRep.get(c)) || mat; };
    const canon1 = (mat: string) => {
      const base = repOf(opParent.get(mat) || mat);
      const pairRaw = pairOf.get(opParent.get(mat) || mat) || pairOf.get(base);
      const pair = pairRaw ? repOf(pairRaw) : null;
      return pair && pair < base ? pair : base;
    };
    /* 🔴 OP ที่เป็นคู่ RH/LH กันเอง (ปั๊มทีเดียวได้ 2 ตัว) = รุ่นเดียว แม้พาร์ทแม่คนละตัว (16/11 · HDF2 ท่อ
       90031601↔90031602 ผูกแม่คนละพาร์ท ⇒ เดิมเรียก First 2 งานเวลาเดียวกัน) — เลือกตัวแทนที่เรียงน้อยกว่า */
    const canon = (mat: string) => {
      const a = canon1(mat);
      const p = opParent.has(mat) ? pairOf.get(mat) : null;
      if (!p || !opParent.has(p)) return a;
      const b = canon1(p);
      return b < a ? b : a;
    };
    /* MAT ทั้งตระกูลของรุ่น (ใช้หาขนาดล็อต) — ตัวที่ผลิตจริงในกะ + พี่น้องเลขพาร์ทเดียวกัน */
    const familyOf = (mats: string[]) => {
      const out = new Set<string>(mats);
      for (const m of mats) { const c = coreOf(m); for (const x of (c && coreMats.get(c)) || []) out.add(x); }
      return [...out];
    };

    /* ── 3) แตกเป็น "run" ต่อ (กะ × รุ่น) ── */
    type Run = { sess: Sess; mat: string; mats: Set<string>; name: string;
                 firstOpen: string; lastAct: string; allDone: boolean; list: Ord[];
                 /* ใบที่ `firstOpen` มาจาก = งานยกยอดจากกะก่อนไหม + confirm เมื่อไร (null = ยังไม่ปิด) */
                 firstIsCarry: boolean; firstConfirm: string | null };
    const runs = new Map<string, Run>();
    const sessById = new Map(sessions.map(s => [s.id, s]));
    for (const o of orders) {
      const sess = sessById.get(o.session_id);
      if (!sess || !o.mat_no || !o.opened_at) continue;
      if (o.status === 'cancelled') continue;
      const mat = canon(o.mat_no);
      const key = `${sess.id}|${mat}`;
      const r = runs.get(key) ?? {
        sess, mat, mats: new Set<string>(), name: nameOf.get(mat) || o.part_name || '',
        firstOpen: o.opened_at, lastAct: o.opened_at, allDone: true, list: [],
        firstIsCarry: !!o.carry_over_from_session_id, firstConfirm: o.confirmed_at || null,
      };
      r.list.push(o);
      r.mats.add(o.mat_no);
      if (o.opened_at < r.firstOpen) {
        r.firstOpen = o.opened_at;
        r.firstIsCarry = !!o.carry_over_from_session_id;
        r.firstConfirm = o.confirmed_at || null;
      }
      const act = o.confirmed_at || o.opened_at;
      if (act > r.lastAct) r.lastAct = act;
      if (o.status === 'open') r.allDone = false;          // ยังมีใบเปิดค้าง = รุ่นนี้ยังไม่จบ
      runs.set(key, r);
    }

    /* ── 4) obligation ที่ควรมี ── */
    const skipBefore = new Date(now.getTime() - cfg.skip_older_min * 60_000).toISOString();
    type Want = { work_date: string; shift: string; line_name: string; mat_no: string; mat_group: string[];
                  product_name: string; stage: string; trigger_reason: string; session_id: string;
                  triggered_at: string; due_at: string; seq: number; at_qty: number | null };
    const want: Want[] = [];
    // นับสิ่งที่ "ถูกตัดทิ้งเพราะเก่าเกินเกณฑ์" ไว้รายงาน — ไม่งั้น would_create = 0 แล้วอ่านไม่ออกว่าทำไม
    const skippedOld: Record<string, number> = {};
    /* 🔴 ใบยกยอดที่ยังไม่ confirm = ยังไม่สร้างงานตรวจ — **ต้องรายงานออกมา ห้ามเงียบ**
       ไม่งั้น would_create = 0 แล้วอ่านไม่ออกว่า "ไม่มีงาน" หรือ "รออยู่" */
    const waitCarryConfirm = new Set<string>();
    const add = (r: Run, stage: string, reason: string, at: string, dueMin: number,
                 seq = 1, atQty: number | null = null) => {
      if (at < skipBefore) { skippedOld[stage] = (skippedOld[stage] ?? 0) + 1; return; }  // เก่าเกิน (เพิ่งเปิดสวิตช์)
      want.push({
        work_date: r.sess.work_date, shift: r.sess.shift, line_name: r.sess.line_name,
        mat_no: r.mat, mat_group: [...r.mats], product_name: r.name,
        stage, trigger_reason: reason, session_id: r.sess.id,
        triggered_at: at, due_at: new Date(new Date(at).getTime() + dueMin * 60_000).toISOString(),
        seq, at_qty: atQty,
      });
    };

    /* คาบตรวจ Middle ของรุ่นนี้ (ชิ้น) — override รายพาร์ท > lot_size × ratio > ไม่รู้ = null
       ⚠️ null = ข้ามการตรวจ Middle ของพาร์ทนั้น **ห้ามเดาเป็นค่า default**

       ⚠️ ด่านความสมเหตุสมผล (dry-run 2026-08-21): พาร์ท FG หลายตัวตั้ง `lot_size = 1`
          (ค่า placeholder ไม่ใช่ขนาดล็อตจริง) → คาบ = 1 ชิ้น = เรียก QA ทุกชิ้นจนชนเพดาน
          รอบเดียว 12 ครั้ง · เจอจริง 4 พาร์ท = 46 จาก 91 งานตรวจ
          กติกา: คาบที่คำนวณได้ต่ำกว่า `mid_min_pcs` = **ถือว่า master ยังใช้ไม่ได้ → ไม่ตั้ง Middle
          แล้วรายงานออกไปพร้อมค่าที่คำนวณได้** (ห้ามเดาค่าแทน · ห้ามเงียบ) */
    const midMin = Math.max(1, Number(cfg.mid_min_pcs ?? 10));
    const noLot = new Set<string>();
    const tooSmall = new Map<string, number>();   // mat → คาบที่คำนวณได้ (ต่ำเกินจนไม่น่าใช่ค่าจริง)
    const everyByMat = new Map<string, number>(); // mat → คาบที่ใช้จริง (ไว้ตรวจสอบใน dry-run)
    const lotOfRun = new Map<Run, number>();      // ขนาดล็อตที่ใช้ของรุ่นนี้ (ไว้ตัดสิน "ครบล็อต = End")
    const midEveryFor = (r: Run): number | null => {
      for (const m of [r.mat, ...r.mats]) {
        const rule = ruleByMat.get(m);
        if (rule) {
          if (rule.is_active === false) return null;             // ตั้งใจปิดพาร์ทนี้
          // override รายพาร์ทคือค่าที่คนตั้งมาเอง → เชื่อตามนั้น ไม่ต้องผ่านด่าน midMin
          if ((rule.mid_every_pcs ?? 0) > 0) {
            everyByMat.set(r.mat, rule.mid_every_pcs as number);
            return rule.mid_every_pcs as number;
          }
        }
      }
      /* ขนาดล็อตของ "รุ่น" = ล็อตที่ใหญ่สุดในตระกูล (13/11 · user: 60/61 ลอทผลิต 500 → เรียก 1/250/500)
         ตัวเล็ก (เช่น AAT ตั้ง 1 ใบ × 10 = 10 ชิ้น) คือล็อตเบิกของลูกค้ารายนั้น ไม่ใช่ล็อตผลิต
         ⇒ หยิบตัวแรกที่เจอ = Middle ทุก 10 ชิ้น = เรียกทุกออเดอร์ที่สแกน */
      let lot = 0;
      for (const m of familyOf([r.mat, ...r.mats])) lot = Math.max(lot, lotByMat.get(m) ?? 0);
      if (lot) {
        const every = Math.max(1, Math.round(lot * Number(cfg.mid_lot_ratio ?? 1)));
        if (every < midMin) { tooSmall.set(r.mat, every); return null; }
        everyByMat.set(r.mat, every);
        lotOfRun.set(r, lot);
        return every;
      }
      // ค่าไม่ตรงกันระหว่างแถว = "ไม่รู้ว่าอันไหนใช่" ไม่ใช่ "ไม่มี" — แยกให้ขาด (รายงานคนละช่อง)
      if ([r.mat, ...r.mats].some(m => lotConflict.has(m))) return null;
      noLot.add(r.mat);        // ยังไม่ตั้ง lot_size → รายงานออกไป ไม่เงียบ
      return null;
    };
    // ยอดผลิตของ 1 ใบ — สูตรบังคับของโปรเจค (CLAUDE.md): ปิดแล้วใช้ qty_ok ?? qty · ยังเปิดใช้ qty_actual
    const qtyOf = (o: Ord) => o.status === 'confirmed'
      ? (Number(o.qty_ok ?? o.qty) || 0)
      : (Number(o.qty_actual) || 0);

    const lotEndAt = new Map<Run, number>();      // ยอดสะสมตอน End ครบล็อตครั้งล่าสุด
    const runQty = new Map<Run, number>();        // ยอดรวมของรุ่นในกะ
    const bySess = new Map<string, Run[]>();
    for (const r of runs.values()) {
      const arr = bySess.get(r.sess.id) ?? [];
      arr.push(r);
      bySess.set(r.sess.id, arr);
    }

    for (const [, list] of bySess) {
      list.sort((a, b) => a.firstOpen < b.firstOpen ? -1 : 1);
      list.forEach((r, i) => {
        /* first — รุ่นแรกของกะ = "เปลี่ยนกะ" · รุ่นถัดมา = "เปลี่ยนรุ่น"

           📦 2026-12-09 · คำสั่ง user (ย้ำรอบที่ 2 หลังผมเสนอทางอื่นแล้วไม่เอา):
             *"ส่วน fme งานยกยอด ก็จะต้องเรียกตอน คอนเฟิมปิดออเดอร์ใบแรก"*
           ต้นเรื่อง (08/12): *"พวกงานยกยอดจะมาตั้งแต่ 8.00 แต่ผลิตจริงอาจจะ 8.30-9.00
             ทำไห้แจ้งเตือน qa ทั้งที่ยังไม่ผลิตงาน"*

           ⇒ **ใบยกยอดที่เป็นรุ่นแรกของกะ: จุดอ้างอิง = `confirmed_at` ของใบนั้น**
             (= จังหวะปิดงานยกยอดแล้วเริ่มรุ่นใหม่ของกะนี้จริง)
           🔴 **ยังไม่ confirm = ยังไม่สร้างงานตรวจ** — ตัวสแกนรันทุก 5 นาที ⇒ พอ confirm แล้วงานจะโผล่เอง
             (ไม่ใช่การทิ้งงาน · unique key เดิมกันซ้ำให้อยู่แล้ว)
           🔴 เฉพาะ "ใบยกยอด" (`carry_over_from_session_id` ไม่ว่าง) — รุ่น**ใหม่**ที่เปิดต้นกะ
             ยังเรียกทันทีที่ `opened_at` เหมือนเดิม (ของใหม่ = มีชิ้นแรกจริงให้ตรวจ ·
             เลื่อนออกไป = ยอมให้ผลิตก่อนอนุมัติชิ้นแรก) · `model_change` กลางกะไม่แตะ
           🔴 ผลที่ยอมรับแล้ว: ใบยกยอดที่เดินทั้งกะไม่ถูก confirm = **กะนั้นไม่มี First**
             (ยังมี `end/shift_end` ตามเดิม) — user เคาะทางนี้ ไม่ใช่ค่าที่โค้ดเดาเอง */
        const carryFirst = i === 0 && r.firstIsCarry;
        const firstAt = carryFirst ? r.firstConfirm : r.firstOpen;
        if (firstAt) add(r, 'first', i === 0 ? 'shift_start' : 'model_change', firstAt, cfg.first_due_min);
        else if (carryFirst) waitCarryConfirm.add(`${r.sess.line_name}|${r.mat}`);

        /* middle — คาบตาม "ยอดผลิตรายพาร์ท" คำนวณจาก lot_size (คำสั่ง user 2026-08-20)
           ไล่ใบตามเวลา สะสมยอด · ทุกครั้งที่ข้ามหลัก N ชิ้น = ถึงคิวตรวจ 1 ครั้ง
           ⇒ ลอทใหญ่ผลิตทั้งวันได้หลายครั้ง · ลอทสั้นจบก่อนถึงหลักแรก = ไม่มีเลย (ถูกต้อง)
           เวลาที่ใช้ = เวลาของใบที่ทำให้ยอดข้ามหลักนั้น (ไม่ใช่เวลาที่สแกนเจอ) */
        /* 🎛️ โหมด Middle รายพาร์ท (19/11 · user: "ให้ QA ตั้งได้ว่าตัวไหนรอบเวลา ตัวไหนตามจำนวนที่คอนเฟิม")
           qa_fme_part_rules.mid_mode ชนะค่ากลาง · แถวเก่า is_active=false = ปิด Middle เหมือนเดิม · ไม่มีแถว = ค่ากลาง */
        let midMode = String(cfg.mid_mode ?? 'lot');
        let ruleMin = 0;
        for (const m of [r.mat, ...r.mats]) {
          const pr = ruleByMat.get(m);
          if (!pr) continue;
          if (pr.mid_mode) { midMode = String(pr.mid_mode); ruleMin = Number(pr.mid_every_min ?? 0); break; }
          if (pr.is_active === false) { midMode = 'off'; break; }
        }
        if (midMode === 'lot') {
          const every = midEveryFor(r);
          if (every) {
            /* 🔴 ใบที่ยืนยัน "นาทีเดียวกัน" = เหตุการณ์เดียว (16/11 · รันจริงครั้งแรก: คู่ RH/LH ของ LASER-789
               ยืนยันพร้อมกัน 07:48 ⇒ เดิมแยกเป็น End 2 งานห่างกัน 0 นาที) — QA เดินไปครั้งเดียวตรวจทั้งคู่ */
            const byMin = new Map<string, { at: string; q: number }>();
            for (const o of r.list) {
              const at = o.confirmed_at || o.opened_at; const q = qtyOf(o);
              if (!at || q <= 0) continue;
              const k = at.slice(0, 16);
              const cur = byMin.get(k);
              if (cur) { cur.q += q; if (at > cur.at) cur.at = at; } else byMin.set(k, { at, q });
            }
            const evts = [...byMin.values()].sort((a, b) => a.at < b.at ? -1 : 1);
            /* 🎯 ต่อ 1 ล็อต = First (ชิ้นแรก) · Middle (กลางล็อต) · End (ครบล็อต) — 13/11 คำสั่ง user
               "60/61 สแกนใบละ 10 แต่ลอทผลิต 500 → เรียก 1/250/500 ไม่ใช่ทุกใบ"
               ⇒ หลักที่ลงตัวกับขนาดล็อต (500, 1000…) = **End ครบล็อต** · หลักอื่น (250, 750…) = Middle
               seq ของ Middle/End นับแยกกันตามลำดับในรอบ (unique key รวม seq) */
            const cap = Number(cfg.mid_max_per_run ?? 12);
            const lot = lotOfRun.get(r) ?? 0;
            let acc = 0, k = 0, nMid = 0, nEnd = 0;
            /* 🔴 ใบเดียวข้ามหลายหลัก = เรียก **ครั้งเดียว** (16/11 · dry-run จริง: LASER-789 ยืนยันใบเดียว 600 ชิ้น
               ⇒ เดิมเกิด 12 งานในนาทีเดียว ทุก 50 ชิ้นย้อนหลัง — ตรวจย้อนหลังไม่ได้ = เรียกเปล่า)
               ข้ามหลักครบล็อตในใบนั้น = End ที่หลักครบล็อตสูงสุด · ไม่ครบล็อต = Middle ที่หลักสูงสุด */
            for (const e of evts) {
              acc += e.q;
              let lastMark = 0, lastLotEnd = 0;
              while (acc >= (k + 1) * every && k < cap) {
                k += 1;
                const mark = k * every;
                lastMark = mark;
                if (lot && mark % lot === 0) lastLotEnd = mark;
              }
              if (lastLotEnd) {
                nEnd += 1;
                add(r, 'end', 'lot_end', e.at as string, cfg.end_due_min, nEnd, lastLotEnd);
                lotEndAt.set(r, lastLotEnd);
              } else if (lastMark) {
                nMid += 1;
                add(r, 'middle', 'mid_run', e.at as string, cfg.first_due_min, nMid, lastMark);
              }
              if (k >= cap) break;   // เพดานกัน QA ถูกเรียกรัวจนใช้งานไม่ได้
            }
            runQty.set(r, evts.reduce((a, e) => a + e.q, 0));
          }
        } else if (midMode === 'min') {
          /* ตามเวลา — ซ้ำทุก N นาทีนับจากเริ่มรุ่น ตราบที่รุ่นยังวิ่ง (รุ่นจบแล้ว = ถึงเวลาชิ้นสุดท้าย lastAct)
             N = รายพาร์ท (mid_every_min) > ค่ากลาง (mid_after_min) · 0/ว่าง = ไม่เรียก (จอตั้งค่าเตือนแล้ว) */
          const every = ruleMin > 0 ? ruleMin : Number(cfg.mid_after_min ?? 0);
          if (every > 0) {
            const cap = Number(cfg.mid_max_per_run ?? 12);
            const t0 = new Date(r.firstOpen).getTime();
            const until = r.allDone ? new Date(r.lastAct).getTime() : now.getTime();
            for (let k = 1; k <= cap; k++) {
              const at = t0 + k * every * 60_000;
              if (at > until) break;
              add(r, 'middle', 'mid_run', new Date(at).toISOString(), cfg.first_due_min, k);
            }
          }
        }

        /* end — ปิดกะ หรือ รุ่นนี้ปิดใบครบแล้วและมีรุ่นอื่นเริ่มหลังจากนั้น (= กำลังเปลี่ยนรุ่น)
           ⚠️ seq = 0 (คนละคีย์กับ End ครบล็อต seq 1..n) · จบตรงหลักครบล็อตพอดี (เหลือไม่ถึง mid_min_pcs)
              = End ครบล็อตครอบแล้ว **ไม่เรียกซ้ำ** (ลอท 500 ผลิต 500 = เรียก End ครั้งเดียว) */
        const tail = (runQty.get(r) ?? 0) - (lotEndAt.get(r) ?? -1e9);
        const coveredByLotEnd = lotEndAt.has(r) && tail < midMin;
        if (!coveredByLotEnd) {
          if (r.sess.status === 'closed') {
            /* เวลาเรียก = ชิ้นสุดท้ายที่ผลิตจริง (lastAct) ไม่ใช่เวลากดปิดกะ — 16/11 กะเช้าเมื่อวานปิดตอน 08:30 วันนี้
               ⇒ เดิมเรียก End ช้า 15 ชม. (ของถูกส่งไปแล้ว ตรวจไม่ได้) · ใช้ lastAct แล้วด่าน skip_older_min ตัดทิ้งเอง */
            add(r, 'end', 'shift_end', r.lastAct || r.sess.closed_at, cfg.end_due_min, 0);
          } else if (r.allDone) {
            const next = list.find(x => x !== r && x.firstOpen > r.lastAct);
            if (next) add(r, 'end', 'model_change_out', next.firstOpen, cfg.end_due_min, 0);
          }
        }
      });
    }

    /* ── 5) จับคู่พาร์ทฝั่ง QA (mat_no → qa_parts) — ผูกไม่ได้ก็ยังต้องเรียก QA ── */
    const { data: qaParts } = await supabase.from('qa_parts').select('id, part_no, mat_no, line_name').eq('is_active', true);
    const byMat = new Map<string, string>(), byNo = new Map<string, string>();
    for (const p of qaParts ?? []) {
      if (p.mat_no) byMat.set(norm(p.mat_no), p.id);       // คอลัมน์ผูกตรง (แม่นสุด)
      if (p.part_no) byNo.set(norm(p.part_no), p.id);      // ถอยไปเทียบ part_no แบบ normalize
    }
    // ⚠️ เส้นที่เชื่อม QA ↔ ผลิต คือ **เลขพาร์ทลูกค้า (`dr_products.p_no`)** ไม่ใช่เลข SAP
    //    QA ตรวจตามแบบ/เลขลูกค้า → 1 พาร์ท QA ครอบหลายเลข SAP ได้โดยธรรมชาติ
    //    (ข้อมูลจริง: p_no `RB3B-16E061-BA` → mat 10100335 / 10100401 / 10106791 ทั้งหมด Line 61)
    //    ⇒ เทียบ p_no ก่อน แล้วค่อยถอยไปเทียบเลข SAP · `qa_parts.mat_no` เป็นตัวผูกตรงเมื่ออยากล็อกรายเลข
    const resolvePart = (mats: string[], canonMat: string) => {
      const all = [canonMat, ...mats];
      for (const m of all) { const hit = byMat.get(norm(m)); if (hit) return hit; }         // ผูกตรงรายเลข SAP
      for (const m of all) {                                                                // เลขพาร์ทลูกค้า
        const pn = pnoOf.get(m);
        const hit = pn ? byNo.get(norm(pn)) : null;
        if (hit) return hit;
      }
      for (const m of all) { const hit = byNo.get(norm(m)); if (hit) return hit; }          // part_no = เลข SAP
      return null;
    };

    /* ── 6) สร้าง obligation ที่ยังไม่มี (unique key กันซ้ำระดับ DB) ── */
    let created = 0;
    // กันคีย์ซ้ำในก้อนเดียวกัน (ข้อมูลกะซ้ำผิดปกติ) ก่อนส่งเข้า upsert
    const seen = new Set<string>();
    let rows = want
      .filter(w => {
        const k = `${w.line_name}|${w.work_date}|${w.shift}|${w.mat_no}|${w.stage}|${w.seq}`;
        if (seen.has(k)) return false;
        seen.add(k); return true;
      })
      .map(w => ({ ...w, part_id: resolvePart(w.mat_group, w.mat_no) }));
    /* 🎯 linked_only (16/11 · คำสั่ง user "เฉพาะพาร์ทที่ตั้งจุดตรวจไว้แล้วก่อน") — รุ่นที่ไม่มีพาร์ทในระบบตรวจ
       = QA กดเปิดใบตรวจจากคิวไม่ได้ ⇒ ไม่สร้างงาน · นับไว้รายงาน (ห้ามตัดเงียบ) · คอลัมน์ไม่มี = ถือว่า true */
    const linkedOnly = cfg.linked_only !== false;
    const unlinkedSkipped = linkedOnly ? rows.filter(r => !r.part_id) : [];
    if (linkedOnly) rows = rows.filter(r => r.part_id);

    // ── โหมดทดลอง: บอกว่า "จะเรียกอะไรบ้าง" แล้วจบ (ไม่เขียน ไม่ส่ง) ──
    if (dry) {
      const { data: already } = await supabase.from('qa_fme_obligations')
        .select('line_name, work_date, shift, mat_no, stage, seq').gte('work_date', yest);
      const have = new Set((already ?? []).map(o => `${o.line_name}|${o.work_date}|${o.shift}|${o.mat_no}|${o.stage}|${o.seq ?? 1}`));
      const list = rows.filter(r => !have.has(`${r.line_name}|${r.work_date}|${r.shift}|${r.mat_no}|${r.stage}|${r.seq}`));
      return json({
        ok: true, dry: true, enabled: cfg.is_enabled,
        scanned: { sessions: sessions.length, orders: orders.length, runs: runs.size },
        summary: {
          would_create: list.length,
          linked_only: linkedOnly,
          // รุ่นที่ผลิตแต่ไม่มีพาร์ทในระบบตรวจ (ข้ามเพราะ linked_only) — ต้องเห็นว่าข้ามอะไรไป
          skipped_unlinked: unlinkedSkipped.length,
          skipped_unlinked_lines: [...new Set(unlinkedSkipped.map(r => r.line_name))],
          // part_linked = กดปุ่ม "เปิดใบตรวจ" จากคิวได้จริงกี่รายการ (ต้องผูก qa_parts.mat_no ก่อน)
          part_linked: list.filter(r => r.part_id).length,
          op_unlinked: [...new Set(list.flatMap(r => r.mat_group.filter(m => opNoParent.has(m))))],
          // พาร์ทที่ยังไม่ตั้ง lot_size → ไม่มีการตรวจ Middle เลย (First/End ยังทำงาน) — ต้องเห็น ห้ามเงียบ
          middle_no_lot_size: [...noLot],
          // ตั้ง lot_size ไว้ แต่เล็กจนไม่น่าใช่ขนาดล็อตจริง (เช่น 1) → ไม่ตั้ง Middle · ต้องไปแก้ master
          middle_lot_too_small: [...tooSmall].map(([mat, every]) => ({ mat, every, min: midMin })),
          // every มาจากช่องไหน ต้องบอกได้เสมอ — ไม่งั้นวินิจฉัยไม่ออกว่าหยิบผิดตารางอีกหรือเปล่า
          mid_every_by_mat: [...everyByMat].map(([mat, every]) => ({ mat, every, from: lotSource.get(mat) ?? 'rule' })),
          // lot_size ไม่ตรงกันระหว่างแถวของ mat เดียวกัน → ไม่เลือกให้เอง ต้องไปจัดข้อมูล/ตั้ง override
          middle_lot_conflict: [...lotConflict].map(([mat, lots]) => ({ mat, lots })),
          /* ⚠️ would_create = 0 ต้องอธิบายได้เสมอ ห้ามให้เดาเอง
             เหตุที่พบบ่อยคือ "เหตุการณ์เก่ากว่า skip_older_min" ไม่ใช่ระบบไม่ทำงาน */
          skipped_old: skippedOld, skip_older_min: cfg.skip_older_min,
          /* 📦 ใบยกยอดต้นกะที่ยัง "ไม่ confirm" ⇒ First ยังไม่ถูกสร้าง (คำสั่ง user 09/12)
             ต้องเห็นเป็นตัวเลข ไม่งั้นแยกไม่ออกจาก "ไม่มีงานตรวจ" */
          wait_carry_confirm: waitCarryConfirm.size,
          wait_carry_confirm_keys: [...waitCarryConfirm],
          // ค่าดิบจาก kanban_standards ของ **ทุก mat ที่อยู่ในรอบจริง** (ไม่ผูกกับ would_create
          // ไม่งั้นรอบที่ไม่มีอะไรจะสร้าง = ดัมพ์ว่างเปล่า ซึ่งเป็นรอบที่อยากดูข้อมูลที่สุด)
          kanban_rows: [...new Set([...runs.values()].flatMap(r => [r.mat, ...r.mats]))]
            .map(m => ({
              mat: m,
              std: (lotRows.get(m) ?? []).map(k => ({
                lot_size: k.lot_size, qty_per_kanban: k.qty_per_kanban,
                min_qty: k.min_qty, max_qty: k.max_qty,
              })),
              param: paramRows.get(m)
                ? { calc_type: paramRows.get(m)!.calc_type, lot_qty: paramRows.get(m)!.lot_qty,
                    lot_size_cards: paramRows.get(m)!.lot_size, packaging: paramRows.get(m)!.packaging }
                : null,
              used: lotByMat.get(m) ?? null, from: lotSource.get(m) ?? null,
            }))
            .filter(x => x.std.length || x.param),
          mid_mode: cfg.mid_mode ?? 'lot', mid_lot_ratio: Number(cfg.mid_lot_ratio ?? 1),
          mid_min_pcs: midMin, mid_max_per_run: Number(cfg.mid_max_per_run ?? 12),
          // master ชนเพดาน 1000 แถวของ PostgREST = อ่านมาไม่ครบ → ผลด้านบนเชื่อไม่ได้ทั้งก้อน
          master_truncated: truncated,
        },
        would_create: list.map(r => ({
          line: r.line_name, shift: r.shift, work_date: r.work_date,
          mat: r.mat_no, mats: r.mat_group, product: r.product_name,
          stage: STAGE_LABEL[r.stage], reason: REASON_LABEL[r.trigger_reason],
          at: hhmm(r.triggered_at), due: hhmm(r.due_at),
          seq: r.seq, at_qty: r.at_qty,
          part_linked: !!r.part_id,
        })),
        note: 'โหมดทดลอง — ยังไม่เขียนอะไรลงฐานข้อมูลและไม่ส่ง Telegram',
      });
    }

    if (rows.length) {
      const { data: ins, error } = await supabase.from('qa_fme_obligations')
        .upsert(rows, { onConflict: 'line_name,work_date,shift,mat_no,stage,seq', ignoreDuplicates: true })
        .select('id');
      if (error) throw new Error(`สร้างงานตรวจไม่สำเร็จ: ${error.message}`);
      created = ins?.length ?? 0;
    }

    /* ── 7) sync ว่า "ตรวจแล้วหรือยัง" ── */
    // เปิดใบตรวจ = รับงานแล้ว (หยุดเตือน) · ปิดใบ = จบงาน  ⇒ ห้ามเตือนซ้ำหลังคนรับงานแล้ว
    const { data: open } = await supabase.from('qa_fme_obligations')
      .select('*').in('status', ['pending', 'acked', 'expired']).gte('work_date', yest);   // expired: ตรวจทีหลังยังจับคู่ปิดได้
    const obs = open ?? [];
    const { data: sheets } = await supabase.from('qa_inspection_sheets')
      .select('id, part_id, line_name, work_date, shift, stage, status, result, created_at')
      .in('work_date', [today, yest]);

    let closed = 0;
    /* 🔗 จับคู่งานตรวจ ↔ ใบตรวจจริง (16/11 · user: "หน้างานตรวจจากฟอร์มแต่ไม่ได้กดจากไทม์ไลน์ กลายเป็นว่าไม่ได้ตรวจ")
       ใบที่ QA เปิดเองจากฟอร์มตรวจ **ไม่มี stage** (null) — เดิมบังคับ stage ตรง ⇒ ไม่เคยจับคู่ได้ งานค้าง "เกินเวลา" ทั้งที่ตรวจแล้ว
       ⇒ จับด้วย พาร์ท (ไม่ผูกพาร์ท = ไลน์) + วันงาน + กะ · stage ตรง **หรือว่าง** · เปิดใบไม่ก่อนเรียก 30 นาที และไม่เกิน 8 ชม.หลังเรียก
       · 1 ใบใช้ปิดได้งานเดียว (ไล่งานตามเวลาเรียก เลือกใบที่ใกล้สุด — ใบที่ปิดแล้วก่อนใบที่ยังเปิด) · ผูกด้วย sheet_id ไว้ตลอด */
    const PRE_MS = 30 * 60_000, POST_MS = 8 * 3600_000;
    const used = new Set(obs.map(o => o.sheet_id).filter(Boolean));
    const sheetsAll = sheets ?? [];
    const pickSheet = (ob: Record<string, unknown>) => {
      const t0 = new Date(ob.triggered_at as string).getTime();
      const cands = sheetsAll.filter(s =>
        !used.has(s.id) && s.work_date === ob.work_date && s.shift === ob.shift &&
        (!s.stage || s.stage === SHEET_STAGE[ob.stage as string]) &&
        (ob.part_id ? s.part_id === ob.part_id : s.line_name === ob.line_name) &&
        (() => { const t = new Date(s.created_at).getTime(); return t >= t0 - PRE_MS && t <= t0 + POST_MS; })());
      if (!cands.length) return null;
      const dist = (s: { created_at: string }) => Math.abs(new Date(s.created_at).getTime() - t0);
      cands.sort((a, b) => (a.status === 'done' ? 0 : 1) - (b.status === 'done' ? 0 : 1) || dist(a) - dist(b));
      return cands[0];
    };
    for (const ob of [...obs].sort((a, b) => String(a.triggered_at).localeCompare(String(b.triggered_at)))) {
      let sh = ob.sheet_id ? sheetsAll.find(s => s.id === ob.sheet_id) : null;
      // ผูกใบที่ยังเปิดค้าง (เช่น รอบ 1 ไม่ได้ปิด) แต่มีใบที่ตรวจจบแล้วในช่วงเดียวกัน = ใช้ใบที่จบ
      if (!sh || sh.status !== 'done') { const alt = pickSheet(ob); if (alt && (!sh || alt.status === 'done')) sh = alt; }
      if (!sh) continue;
      used.add(sh.id);
      const patch = sh.status === 'done'
        ? { status: sh.result === 'fail' ? 'done_ng' : 'done_ok', done_at: new Date().toISOString(), sheet_id: sh.id }
        : (ob.status === 'pending' ? { status: 'acked', acked_at: new Date().toISOString(), sheet_id: sh.id }
          : (ob.sheet_id !== sh.id ? { sheet_id: sh.id } : null));
      if (!patch) continue;
      await supabase.from('qa_fme_obligations').update(patch).eq('id', ob.id);
      Object.assign(ob, patch);
      if (sh.status === 'done') closed++;
    }

    /* ⌛ หมดเวลา = ข้ามกะแล้วยังไม่ได้ตรวจ (17/11 · user "ทำปิดงานค้างข้ามกะเป็นหมดเวลา") — เดิมค้าง pending แล้วเตือน "เกินเวลา" ทั้งคืน
       กะของงานจบแล้ว (วันงาน/กะ ≠ ตอนนี้) และเลยกำหนดตรวจแล้ว ⇒ status 'expired' + เหตุผล · **ไม่ลบ ไม่นับเป็นตรวจแล้ว**
       (ย้อนดูได้ว่างานไหนไม่ได้ตรวจ) · ถ้า QA ตรวจทีหลังแล้วจับคู่ใบได้ รอบ sync ข้างบนปิดเป็น done ให้เอง · acked (QA เปิดใบแล้ว) ไม่แตะ */
    const curShift = (() => { const h = bangkok(now).getUTCHours(); return h >= 8 && h < 20 ? 'day' : 'night'; })();
    const stale = obs.filter(ob => ob.status === 'pending'
      && (ob.work_date !== today || ob.shift !== curShift) && now > new Date(ob.due_at));
    let expired = 0;
    if (stale.length) {
      const { error: exErr } = await supabase.from('qa_fme_obligations')
        .update({ status: 'expired', cancel_reason: 'ระบบ: หมดเวลา — ข้ามกะแล้วยังไม่ได้ตรวจ' })
        .in('id', stale.map(o => o.id)).eq('status', 'pending');
      if (exErr) console.error('qa-fme-scan: expire', exErr.message);
      else { expired = stale.length; stale.forEach(o => { o.status = 'expired'; }); }
    }

    /* ── 8) แจ้ง Telegram: เรียกครั้งแรก + เตือนซ้ำเมื่อเกินเวลา ── */
    const callChats = chatsFor(routes, 'qa_fme_call');
    const lateChats = chatsFor(routes, 'qa_fme_overdue');
    let calls = 0, escalations = 0;

    /* ⚠️⚠️ กฎเหล็ก — "1 งานตรวจ = 1 ข้อความ" ใช้กับของจริงไม่ได้ (dry-run 2026-09-02)
       รอบสแกนเดียววัดได้ **51 รายการ** (HDF2 19 · SUB APRON 14 · LASER-789 11 …)
       = ยิงรวดเดียว 51 ข้อความ แล้วยัง escalate ซ้ำทุก 30 นาทีอีก
       → เป็นเคสเดียวกับ `shipping_phase_alert` ที่ยิง 592 ครั้งใน 4 วันจนไม่มีใครอ่านทั้งห้อง
       ⇒ **รวมเป็นข้อความเดียวต่อรอบสแกน** (precedent: kanban-round-scan ที่ส่งใบเดียวรวมทุกไลน์)
          รายละเอียดรายรายการอยู่ในหน้า /qa อยู่แล้ว ข้อความมีหน้าที่แค่ "ปลุกให้ไปเปิดดู"
       ⚠️ ห้ามกลับไปวนส่งรายรายการ ไม่ว่าจะดูสะดวกกว่าแค่ไหน */
    const MAX_LINES = 12;                       // เกินนี้ยุบเป็น "…อีก N" — Telegram จำกัด 4096 ตัวอักษร
    const shiftTh = (s: string) => (s === 'night' ? 'กะดึก' : 'กะเช้า');
    const footer = (n: number) =>
      (n ? `\n\n⚠️ <b>${n} รายการยังไม่ได้ผูกกับพาร์ทในระบบตรวจ</b> — กดเปิดใบตรวจจากคิวไม่ได้ (ตั้งเลข MAT ที่ /qa-setup)` : '') +
      '\n📋 รายการเต็ม: หน้า QA → แท็บใบตรวจ (มีมุมมองไทม์ไลน์ว่าต้องไปไลน์ไหนกี่โมง)';

    // ── 8.1 เรียกครั้งแรก (ยังไม่เคยแจ้ง) ──
    const fresh = obs.filter(ob => ob.status === 'pending' && !ob.alert_count);
    /* ⚠️ นับว่า "เรียกแล้ว" เฉพาะเมื่อส่งออกจริง — ยังไม่ตั้งห้อง/ปิด rule ไว้ ต้องไม่กลืนการเรียก
       (ไม่งั้นพอไปเปิด rule ทีหลัง งานตรวจก้อนนั้นจะเงียบไปเลยทั้งที่ไม่มีใครเคยได้รับแจ้ง) */
    // `!== null` = เหตุการณ์ไม่ถูกปิดที่ /notification-config (ไม่ใช่ "มีห้อง Telegram")
    // เดิมเช็ค callChats?.length ⇒ ไม่มีห้อง Telegram = ข้ามทั้งบล็อก กระดิ่งในแอปก็ไม่ได้ยิงด้วย
    if (fresh.length && callChats !== null) {
      const byLine = new Map<string, typeof fresh>();
      for (const ob of fresh) {
        const k = `${ob.line_name}|${ob.shift}`;
        if (!byLine.has(k)) byLine.set(k, []);
        byLine.get(k)!.push(ob);
      }
      const lineBlocks = [...byLine.entries()]
        .sort((a, b) => b[1].length - a[1].length)
        .map(([k, list]) => {
          const [line, shift] = k.split('|');
          const stages = new Map<string, number>();
          list.forEach(o => stages.set(o.stage, (stages.get(o.stage) ?? 0) + 1));
          const detail = [...stages.entries()]
            .map(([s, n]) => `${STAGE_LABEL[s] ?? s} ${n}`).join(' · ');
          const soon = list.reduce((a, o) => (a && a < o.due_at ? a : o.due_at), '');
          const html = `🏭 <b>${line}</b> · ${shiftTh(shift)} — ${list.length} รายการ\n` +
            `   ${detail}${soon ? ` · เร็วสุดภายใน ${hhmm(soon)}` : ''}`;
          return { line, html, count: list.length, unlinked: list.filter(o => !o.part_id).length };
        });
      const blocks = lineBlocks.map(b => b.html);
      const shown = blocks.slice(0, MAX_LINES);
      const more = blocks.length - shown.length;
      const callHeader = (n: number) => `🔔 <b>QA เรียกตรวจ ${n} รายการ</b> (${hhmm(now.toISOString())})`;
      const msg = `${callHeader(fresh.length)}\n\n` +
        shown.join('\n') + (more > 0 ? `\n\n…อีก ${more} ไลน์` : '') +
        footer(fresh.filter(o => !o.part_id).length);
      /* "ส่งสำเร็จ" = ถึงผู้รับ **ช่องทางใดก็ได้** (Telegram หรือกระดิ่งในแอป)
         ⚠️ ถ้านับแต่ Telegram: วันที่ถอด Telegram ออก → sent=false ตลอด → ไม่เคย mark alert_count
            → เตือนซ้ำทุก 5 นาทีไม่จบ และ escalate ไม่เดินหน้า */
      const [tgSent, appSent] = await Promise.all([
        sendTelegram(msg, callChats),
        notifyInAppByLine('qa_fme_call', lineBlocks, callHeader, footer, msg),
      ]);
      const sent = tgSent || appSent;
      if (sent) {
        calls = fresh.length;
        // ข้อความรวมแล้ว แต่ยัง mark รายแถว — ตัวนับ/เพดาน escalate เป็นของรายงานตรวจแต่ละใบ
        await supabase.from('qa_fme_obligations')
          .update({ alert_count: 1, last_alerted_at: now.toISOString() })
          .in('id', fresh.map(o => o.id));
        fresh.forEach(o => { o.alert_count = 1; o.last_alerted_at = now.toISOString(); });
      }
    }

    // ── 8.2 เตือนซ้ำเมื่อเกินเวลา (มีเพดาน max_alerts กัน spam) ──
    const late = obs.filter(ob => {
      if (ob.status !== 'pending' || !ob.alert_count) return false;
      if (now < new Date(ob.due_at) || ob.alert_count >= cfg.max_alerts) return false;
      const since = ob.last_alerted_at ? (now.getTime() - new Date(ob.last_alerted_at).getTime()) / 60000 : 1e9;
      return since >= cfg.escalate_min;
    });
    if (late.length && lateChats !== null) {
      const lateSorted = [...late]
        .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());
      const rowOf = (ob: typeof late[number]) =>
        `🏭 <b>${ob.line_name}</b> · ${ob.mat_no} · ${STAGE_LABEL[ob.stage] ?? ob.stage}` +
        ` — เลย <b>${Math.round((now.getTime() - new Date(ob.due_at).getTime()) / 60000)} นาที</b>`;
      const rows = lateSorted.map(rowOf);
      const shown = rows.slice(0, MAX_LINES);
      const more = rows.length - shown.length;
      const lateHeader = (n: number) => `🚨 <b>QA เกินเวลาตรวจ ${n} รายการ</b> (${hhmm(now.toISOString())})`;
      const msg = `${lateHeader(late.length)}\n\n` +
        shown.join('\n') + (more > 0 ? `\n…อีก ${more} รายการ` : '') +
        footer(late.filter(o => !o.part_id).length);
      // กระดิ่งในแอป: 1 บล็อกต่อไลน์ (รายการของไลน์นั้นเรียงตามกำหนด) — คนได้เฉพาะไลน์ที่ตัวเองดูแล
      const lateByLine = new Map<string, typeof late>();
      for (const ob of lateSorted) {
        if (!lateByLine.has(ob.line_name)) lateByLine.set(ob.line_name, []);
        lateByLine.get(ob.line_name)!.push(ob);
      }
      const lateBlocks = [...lateByLine.entries()].map(([line, list]) => ({
        line, html: list.map(rowOf).join('\n'), count: list.length, unlinked: list.filter(o => !o.part_id).length,
      }));
      const [tgSent, appSent] = await Promise.all([
        sendTelegram(msg, lateChats),
        notifyInAppByLine('qa_fme_overdue', lateBlocks, lateHeader, footer, msg, 'error'),
      ]);
      const sent = tgSent || appSent;
      if (sent) {
        escalations = late.length;
        for (const ob of late) {
          await supabase.from('qa_fme_obligations')
            .update({ alert_count: ob.alert_count + 1, last_alerted_at: now.toISOString() }).eq('id', ob.id);
        }
      }
    }

    // master อ่านมาไม่ครบ = ต้องเห็นใน log ของ cron ด้วย ไม่ใช่เฉพาะ dry-run (ห้ามล้มเหลวเงียบ)
    if (truncated.length) console.error('qa-fme-scan: master ชนเพดาน 1000 แถว →', truncated.join(', '));
    return json({ ok: true, scanned: { sessions: sessions.length, runs: runs.size },
      created, closed, expired, calls, escalations, master_truncated: truncated });
  } catch (e) {
    console.error('qa-fme-scan', e);
    return json({ ok: false, error: String((e as Error)?.message ?? e) }, 500);
  }
}));

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
