// 🚨 send-store-notification — แจ้งเตือนฝั่ง Store/Logistic  (Main project)
//
// ⚠️ แยกไฟล์จาก send-notification โดยตั้งใจ (กันไฟล์ 47KB พัง) แต่ **route ผ่าน
//    notification_rules / telegram_channels ชุดเดียวกัน** → เปิด/ปิด/เลือกห้อง/แก้ข้อความ/
//    เลือก role ที่เข้ากระดิ่ง ทำที่ /notification-config เหมือนทุกเรื่อง
//    (precedent เดียวกับ send-mtn-notification · ดู CLAUDE.md ตาราง Edge Functions)
//
// event ที่รับ: `store_abnormal` — สรุปเคสผิดปกติของสโตร์จาก edge `store-daily-scan` (DR)
//   ยิงรวมครั้งเดียวต่อรอบสแกน ไม่ยิงรายรายการ
//   (บทเรียนจาก shipping_phase_alert ที่ยิง 592 ครั้งใน 4 วันจนไม่มีใครอ่าน)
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

/* 🏭 ระบบกรุ๊ปบน INET — env `GRP_MODE=1` ตั้งเฉพาะ esm-functions บน INET · Supabase ไม่ตั้ง ⇒ grpServe/grpClient คืนของเดิมเป๊ะ
   ทุกคำขอเข้าฐานของรอบนี้แนบ header `x-esm-plant` = โรงงานของเรื่อง ⇒ trigger ของ notifications ตัดผู้รับที่อยู่คนละโรงงานทิ้ง
   (inet/migrations/group/20261210b) · โรงงานของเรื่อง = โรงงานของคนกด (ตรวจ token กับ auth จริง) → `body.plant_node_id`
   (งานในฐานแนบให้ · 20261210a) → ไม่รู้ = `GRP_LEGACY_PLANT` (โรงงานเดิม · fail-closed ไม่หลุดไปโรงงานอื่น)
   📄 docs/modules/group-platform.md §ขั้น B++ */
const GRP_MODE = Deno.env.get('GRP_MODE') === '1';
const GRP_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const grpAls = GRP_MODE ? new (await import('node:async_hooks')).AsyncLocalStorage<string | null>() : null;
const grpFetch: typeof fetch = (input, init) => {
  const p = grpAls?.getStore();
  if (!p) return fetch(input, init);
  const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  h.set('x-esm-plant', p);
  return fetch(input, { ...init, headers: h });
};
function grpClient(url: string, key: string) {
  return GRP_MODE ? createClient(url, key, { global: { fetch: grpFetch } }) : createClient(url, key);
}
async function grpPlantOf(req: Request): Promise<string | null> {
  try {
    const tok = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (tok && tok !== Deno.env.get('SUPABASE_ANON_KEY') && tok !== Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) {
      const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      const { data: u } = await admin.auth.getUser(tok);
      if (u?.user?.id) {
        const { data: p } = await admin.from('profiles').select('plant_node_id').eq('id', u.user.id).maybeSingle();
        if (p?.plant_node_id) return String(p.plant_node_id);
      }
    }
    const b = req.method === 'POST' ? await req.clone().json().catch(() => null) : null;
    const s = String(b?.plant_node_id ?? '');
    if (GRP_UUID.test(s)) return s;
  } catch (_) { /* อ่านไม่ได้ = โรงงานเดิม */ }
  const legacy = Deno.env.get('GRP_LEGACY_PLANT') ?? '';
  return GRP_UUID.test(legacy) ? legacy : null;
}
// deno-lint-ignore no-explicit-any
function grpServe<H extends (req: Request, ...rest: any[]) => Response | Promise<Response>>(h: H): H {
  if (!GRP_MODE) return h;
  // deno-lint-ignore no-explicit-any
  return (async (req: Request, ...rest: any[]) => grpAls!.run(await grpPlantOf(req), () => h(req, ...rest))) as H;
}

const supabase = grpClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN');
const TELEGRAM_CHAT_ID = Deno.env.get('TELEGRAM_CHAT_ID');

let BOT_TOKEN: string | undefined = TELEGRAM_BOT_TOKEN;
async function getBotToken(): Promise<string | undefined> {
  try {
    const { data } = await supabase.from('notification_settings').select('bot_token').eq('id', 1).maybeSingle();
    const t = data?.bot_token ? String(data.bot_token).trim() : '';
    return t || TELEGRAM_BOT_TOKEN || undefined;
  } catch { return TELEGRAM_BOT_TOKEN || undefined; }
}

type Route = { enabled: boolean; chats: string[]; template?: string | null; label?: string; inappRoles?: string[] };
async function loadRoutes(): Promise<Record<string, Route>> {
  try {
    const [{ data: rules }, { data: channels }] = await Promise.all([
      supabase.from('notification_rules').select('event_key, is_enabled, channel_ids, channel_id, template, label, inapp_roles'),
      supabase.from('telegram_channels').select('id, chat_id, is_active'),
    ]);
    const chatById = new Map<string, string>();
    for (const c of channels ?? []) if (c.is_active && c.chat_id) chatById.set(String(c.id), String(c.chat_id).trim());
    const map: Record<string, Route> = {};
    for (const r of rules ?? []) {
      const ids: string[] = Array.isArray(r.channel_ids) ? r.channel_ids as string[] : (r.channel_id ? [r.channel_id as string] : []);
      map[r.event_key as string] = {
        enabled: r.is_enabled as boolean,
        chats: [...new Set(ids.map((id) => chatById.get(String(id))).filter((v): v is string => !!v))],
        template: (r as { template?: string | null }).template,
        label: (r as { label?: string }).label,
        inappRoles: Array.isArray((r as { inapp_roles?: string[] }).inapp_roles) ? (r as { inapp_roles: string[] }).inapp_roles : [],
      };
    }
    return map;
  } catch { return {}; }
}
function pick(routes: Record<string, Route>, key: string, vars: Record<string, unknown>, builtin: string): string {
  const t = routes[key]?.template;
  if (!t || !String(t).trim()) return builtin;
  return String(t).replace(/\{(\w+)\}/g, (_m, k) => { const v = vars[k as string]; return v == null ? '' : String(v); });
}
function resolveEvent(routes: Record<string, Route>, key: string): string[] | null {
  const r = routes[key];
  if (r && !r.enabled) return null;               // ปิดไว้ที่ /notification-config = เงียบ
  if (r && r.chats.length) return r.chats;
  return TELEGRAM_CHAT_ID ? [TELEGRAM_CHAT_ID] : [];
}
async function sendTelegram(message: string, chatId?: string[] | null): Promise<boolean> {
  const chats = [...new Set((chatId ?? (TELEGRAM_CHAT_ID ? [TELEGRAM_CHAT_ID] : [])).filter(Boolean))];
  if (!BOT_TOKEN || !chats.length) return false;
  const res = await Promise.all(chats.map((chat) =>
    fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: message, parse_mode: 'HTML' }),
    }).then((r) => r.ok).catch(() => false)));
  return res.some(Boolean);
}
// แจ้งในแอป (กระดิ่ง + เสียง + Web Push ผ่าน trigger trg_notify_push)
// ⚠️ ผู้รับมาจาก RPC `notify_recipients` จุดเดียวของระบบ (role × ส่วนงาน × แผนก)
//    ตั้งที่ /notification-config — **ห้ามกรองด้วย role อย่างเดียวในไฟล์นี้**
async function notifyInApp(routes: Record<string, Route>, event: string, htmlMessage: string) {
  const roles = routes[event]?.inappRoles ?? [];
  if (!roles.length) return;                    // ไม่ตั้ง role = ไม่แจ้งในแอป
  let ids: string[] = [];
  try {
    const { data, error } = await supabase.rpc('notify_recipients', { p_event: event, p_section: null });
    if (error) throw error;
    ids = (data ?? []).map((r: unknown) =>
      typeof r === 'string' ? r : (r as { notify_recipients?: string })?.notify_recipients).filter(Boolean) as string[];
  } catch (e) {
    console.error('notify_recipients', e);      // RPC ล่ม = ถอยไปตาม role ห้ามเงียบ
    const { data } = await supabase.from('profiles').select('id').in('role', roles);
    ids = (data ?? []).map((p) => p.id as string);
  }
  ids = [...new Set(ids)].filter(Boolean);
  if (!ids.length) return;
  const title = routes[event]?.label || event;
  const body = String(htmlMessage).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const { error } = await supabase.from('notifications').insert(ids.map((uid) => ({ user_id: uid, title, body, type: 'info' })));
  if (error) console.error('insertNotifications', error.message);   // supabase-js ไม่ throw — try/catch เดิมไม่มีวันจับ
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

Deno.serve(grpServe(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json();
    const { event } = body;
    BOT_TOKEN = await getBotToken();
    const routes = await loadRoutes();

    if (event === 'store_abnormal') {
      const a = body.alert;
      if (!a) return new Response('missing alert', { status: 400 });
      const chat = resolveEvent(routes, 'store_abnormal');
      if (chat === null) return json({ ok: true, skipped: true });
      type Item = { line?: string; mat?: string; part?: string; detail?: string };
      const groups: { code?: string; title?: string; kind?: string; count?: number; items?: Item[] }[] =
        Array.isArray(a.groups) ? a.groups : [];
      const lines = [
        `🚨 <b>เฝ้าระวังสโตร์ — พบ ${a.total} รายการ</b>`, ``,
        `📅 วันงาน: ${a.work_date}`,
        `🟥 จะขาด ${a.shortage} · 🟧 ล้น ${a.over}`,
      ];
      /* ⚠️ ดึงแถวมาไม่ครบ (ชนเพดานหน้า) = ตัวเลขแยกรายกลุ่มข้างล่างยังไม่ครบ — ต้องบอก ห้ามเงียบ
         หัวข้อ "พบ N รายการ" เป็นของจริงเสมอ (มาจาก head-count) จึงไม่ต้องแก้ */
      if (a.truncated) lines.push(`⚠️ ลิสต์ข้างล่างแสดงได้ ${a.sampled} จาก ${a.total} รายการ (ตัวเลขแยกกลุ่มยังไม่ครบ)`);
      for (const g of groups) {
        lines.push(``, `${g.kind === 'over' ? '🟧' : '🟥'} <b>${g.title}</b> — ${g.count} รายการ:`);
        for (const it of g.items ?? []) {
          lines.push(`  • ${[it.line, it.mat, it.part].filter(Boolean).join(' · ')} — ${it.detail}`);
        }
        const shown = g.items?.length ?? 0;
        if ((g.count ?? 0) > shown) lines.push(`  • …และอีก ${(g.count ?? 0) - shown} รายการ`);
      }
      lines.push(``, `👉 ดูทั้งหมด/กรองรายไลน์ที่ 🚨 เฝ้าระวังสต๊อก & รอบส่ง`, `— Smart Logistic`);
      const itemsText = groups.map((g) => `${g.title}: ${g.count}`).join(' · ');
      const message = pick(routes, 'store_abnormal',
        { work_date: a.work_date, total: a.total, shortage: a.shortage, over: a.over, items: itemsText },
        lines.join('\n'));
      await sendTelegram(message, chat).catch(console.error);
      await notifyInApp(routes, 'store_abnormal', message);
      return json({ ok: true });
    }

    return new Response(`unknown event: ${event}`, { status: 400 });
  } catch (err) {
    console.error(err);
    return json({ error: String(err) }, 500);
  }
}));
