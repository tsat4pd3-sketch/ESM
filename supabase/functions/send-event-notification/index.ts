// 🔔 send-event-notification — ตัวส่งแจ้งเตือน "ทั่วไป" ตัวเดียวของทั้งระบบ  (Main project)
//
// ทำไมต้องมีตัวนี้ (2026-08-25 · คำสั่ง user "upgrade ทั้งระบบ telegram กับ ใน app ต้องสอดคล้องตรงกัน"):
//   เดิมทุกเรื่องต้องเขียน branch ของตัวเองใน send-notification (ไฟล์ 47KB) → คนเลยเลี่ยงไม่เขียน
//   ผลคือ **16 เรื่องที่พนักงานกรอกแล้วเงียบสนิท** ไม่มีทั้ง Telegram และในแอป
//   ตัวนี้รับ payload ทรงเดียวกันหมด → **เพิ่มเรื่องใหม่ = เพิ่มแถวใน notification_rules + เรียก
//   notifyEvent() จากหน้าเว็บ ไม่ต้องแก้ edge อีก**
//
// ⚠️ กฎเหล็ก: Telegram กับในแอปต้องมาจาก "กติกาแถวเดียวกัน" เสมอ
//   - เปิด/ปิด · ห้อง Telegram · ข้อความ · role/ส่วนงาน/แผนก ผู้รับในแอป
//     ทั้งหมดอยู่ที่ notification_rules → ตั้งที่ /notification-config
//   - ผู้รับในแอปเรียกผ่าน RPC `notify_recipients()` **ห้ามเขียนเงื่อนไขกรองผู้รับในไฟล์นี้**
//
// ⚠️ verify_jwt = false โดยตั้งใจ — ผู้เรียกฝั่งเว็บ (`notifyEvent`) ยิง fetch โดยส่งแค่ apikey
//    เปิด verify_jwt เมื่อไหร่ = ทุกเรื่องที่ผ่านตัวนี้เงียบหมด 401 (ค่า default ของเครื่องมือ deploy คือ true)
//
// payload:
//   { event, lines: string[], title?, section?, line_name?, ref_table?, ref_id?, link?, type?, actor?, actor_id?, vars?, team?, extra_user_ids? }
//   - `actor_id` = uuid ของ "คนที่กดเอง" — ตัดออกจากผู้รับฝั่งทะเบียนเสมอ (ดูบล็อก 🔕 ข้างล่าง)
//   - `lines`      = เนื้อความ (บรรทัดละรายการ) — ใช้ทั้ง Telegram และ body ในแอป
//   - `section`    = ส่วนงานของเหตุการณ์ (ใช้กับ inapp_match_section) · ไม่ส่งมาแต่ส่ง line_name = หาให้เอง
//   - `line_name`  = ไลน์ที่เกิดเหตุ — ส่งต่อเป็น p_line ให้ RPC (ใช้กับ `inapp_match_line`)
//     ⇒ เรื่องที่เปิดแกนนี้จะแจ้งเฉพาะคนที่ผูกกับ**ครอบครัวไลน์**นั้น (ไลน์แม่-ลูกนับเป็นครอบครัวเดียวกัน)
//     คนที่ไม่ได้ผูกไลน์ (QA/ช่าง/ผจก.) ไม่ถูกแกนนี้กรอง — ดู migration 20260923_notify_recipients_line_axis_main
//   - `vars`       = ตัวแปรสำหรับ template ที่ admin เขียนเองที่ /notification-config
//   - `team`       = **ทีมช่างของเหตุการณ์นี้** (mtn_teams.key) — ส่งต่อเป็น p_team ให้ RPC
//     ⇒ ช่างที่สังกัดทีมอื่นไม่ถูกเด้ง (คนที่ไม่มี mtn_teams เช่นหัวหน้าไลน์ ไม่ถูกกรอง)
//     ไม่ส่ง = ไม่กรองด้วยทีม (พฤติกรรมเดิมของทุกเรื่องที่มีอยู่)
//     ที่มาของแกนนี้: docs/IDENTITY-NOTIFY-DESIGN.md §6.1 + migration 20260921_notify_recipients_mtn_team.sql
//   - `extra_user_ids` = **เจ้าของงานของรายการนี้** — คนที่ต้องได้รับเสมอ ไม่ว่าทะเบียนจะตั้ง role อะไร (uuid ไม่เกิน 20)
//     ⭐ ตั้ง `inapp_cast = 'fallback'` ในทะเบียนแล้ว เรื่องนั้นจะ **ยิงตาม role เฉพาะตอนที่ไม่มีเจ้าของงาน**
//     ⇒ ส่งฟิลด์นี้มาให้ครบคือวิธีแก้ "ยิงมั่ว" ที่ต้นเหตุ (ดู docs/modules/notifications-flood.md §6)
//     เช่น "ผู้เปิดใบแจ้งซ่อม" ที่อาจไม่เข้าเกณฑ์ role ใดเลย แต่เป็นเจ้าของเรื่องตัวจริง
//     ⚠️ รวมเข้า Set เดียวกับผู้รับตามทะเบียน ⇒ ไม่มีทางได้ 2 ใบ · ไม่ใช่ช่องให้ข้ามทะเบียน
//        (ยังจำกัดที่ "คนที่เกี่ยวกับรายการนั้นจริง" เท่านั้น ห้ามยัดรายชื่อทั้งแผนกมาทางนี้)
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
const FALLBACK_CHAT = Deno.env.get('TELEGRAM_CHAT_ID');

async function getBotToken(): Promise<string | undefined> {
  try {
    const { data } = await supabase.from('notification_settings').select('bot_token').eq('id', 1).maybeSingle();
    const t = data?.bot_token ? String(data.bot_token).trim() : '';
    return t || Deno.env.get('TELEGRAM_BOT_TOKEN') || undefined;
  } catch { return Deno.env.get('TELEGRAM_BOT_TOKEN') || undefined; }
}

type Rule = {
  enabled: boolean; chats: string[]; template?: string | null; label?: string; cast?: string; qaLine?: boolean;
};
async function loadRule(event: string): Promise<Rule | null> {
  const { data: r } = await supabase.from('notification_rules')
    .select('is_enabled, channel_ids, channel_id, template, label, inapp_cast, inapp_qa_line')
    .eq('event_key', event).maybeSingle();
  if (!r) return null;                                  // ไม่มีในทะเบียน = ไม่รู้จัก
  const ids: string[] = Array.isArray(r.channel_ids) ? r.channel_ids as string[]
    : (r.channel_id ? [r.channel_id as string] : []);
  let chats: string[] = [];
  if (ids.length) {
    const { data: chans } = await supabase.from('telegram_channels').select('id, chat_id, is_active').in('id', ids);
    chats = [...new Set((chans ?? []).filter((c) => c.is_active && c.chat_id).map((c) => String(c.chat_id).trim()))];
  }
  return { enabled: r.is_enabled as boolean, chats, template: r.template as string | null, label: r.label as string,
    cast: (r as { inapp_cast?: string }).inapp_cast || 'always',
    qaLine: (r as { inapp_qa_line?: boolean }).inapp_qa_line === true };
}

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function sendTelegram(token: string | undefined, message: string, chats: string[]) {
  const list = [...new Set(chats.filter(Boolean))];
  if (!token || !list.length) return false;
  const res = await Promise.all(list.map((chat) =>
    fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: message, parse_mode: 'HTML' }),
    }).then((r) => r.ok).catch(() => false)));
  return res.some(Boolean);
}

/* path ปลายทางที่กระดิ่ง/Web Push จะพาไป — ต้องเป็น path ภายในเท่านั้น (กติกาเดียวกับ src/utils/notifLink.js)
   ⚠️ ค่านี้มาจาก client ⇒ ห้ามปล่อย URL ภายนอก/scheme แปลกปลอมลงฐาน */
function safeInternalPath(link?: string | null): string | null {
  const t = String(link ?? '').trim();
  if (!t || t[0] !== '/' || t[1] === '/' || t.includes('\\')) return null;
  return t.split(/[?#]/)[0].includes(':') ? null : t;
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* 🏭 โรงงานของเรื่อง = ค่าที่ grpServe ตั้งให้รอบนี้ (ดูบล็อกหัวไฟล์) · ส่งต่อให้ `notify_recipients`/`qa_line_recipients`
   (ตัวกรองอยู่ใน DB ที่เดียว · 20261210b) · ไม่ใช่ GRP_MODE = null = ทุกโรงงาน (เหมือนเดิม) */
function eventPlant(): string | null { return grpAls?.getStore() ?? null; }

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

Deno.serve(grpServe(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json();
    const event: string = body?.event;
    if (!event) return json({ error: 'missing event' }, 400);

    const rule = await loadRule(event);
    if (!rule) return json({ error: `unknown event: ${event} — ยังไม่ได้ลงทะเบียนใน notification_rules` }, 400);
    if (!rule.enabled) return json({ ok: true, skipped: 'ปิดไว้ที่ /notification-config' });
    const plant = eventPlant();           // GRP_MODE เท่านั้น · ไม่ตั้ง = null เสมอ

    // ── ส่วนงานของเหตุการณ์ (ใช้กับ inapp_match_section) ──
    let section: string | null = body.section ?? null;
    if (!section && body.line_name) {
      try {
        let lq = supabase.from('production_lines').select('section, parent_line_name').eq('name', body.line_name);
        if (plant) lq = lq.eq('plant_node_id', plant);      // ชื่อไลน์ซ้ำได้ข้ามโรงงาน
        const { data } = await lq.maybeSingle();
        section = (data?.section as string) ?? null;
        if (!section && data?.parent_line_name) {         // ไลน์ลูกไม่ได้ตั้ง section → ตกทอดจากไลน์แม่
          let pq = supabase.from('production_lines').select('section').eq('name', data.parent_line_name);
          if (plant) pq = pq.eq('plant_node_id', plant);
          const { data: p } = await pq.maybeSingle();
          section = (p?.section as string) ?? null;
        }
      } catch { /* หาไม่เจอ = ไม่กรอง ดีกว่าเงียบ */ }
    }

    const title: string = body.title || rule.label || event;
    const lines: string[] = Array.isArray(body.lines) ? body.lines.filter(Boolean).map(String) : [];
    const actor: string | null = body.actor ?? null;

    // ── ข้อความ Telegram ──
    // admin เขียน template เองได้ที่ /notification-config (ตัวแปรจาก body.vars + ตัวมาตรฐาน)
    let message: string;
    const tpl = rule.template && String(rule.template).trim();
    if (tpl) {
      const vars: Record<string, unknown> = {
        title, actor: actor ?? '', section: section ?? '',
        line_name: body.line_name ?? '', body: lines.join('\n'),
        ...(body.vars && typeof body.vars === 'object' ? body.vars : {}),
      };
      message = String(tpl).replace(/\{(\w+)\}/g, (_m, k) => { const v = vars[k]; return v == null ? '' : String(v); });
    } else {
      const out = [`<b>${esc(title)}</b>`];
      for (const l of lines) out.push(esc(l));
      if (actor) out.push(`👤 ${esc(actor)}`);
      message = out.join('\n');
    }

    const token = await getBotToken();
    const tg = await sendTelegram(token, message, rule.chats.length ? rule.chats : (FALLBACK_CHAT ? [FALLBACK_CHAT] : []))
      .catch((e) => { console.error('telegram', e); return false; });

    // ── ในแอป (กระดิ่ง + เสียง + Web Push ผ่าน trigger trg_notify_push) ──
    // ผู้รับมาจาก RPC เดียวของระบบ — role × ส่วนงาน × แผนก ที่ตั้งไว้ในทะเบียน
    let inapp = 0;
    try {
      // ⚠️ p_team / p_line: ส่ง null เมื่อไม่ระบุ — ห้ามส่ง '' (สตริงว่าง ≠ null ใน SQL ⇒ กรองจนไม่เหลือใคร)
      const team = typeof body.team === 'string' && body.team.trim() ? body.team.trim() : null;
      /* แกนไลน์ (migration 20260923_notify_recipients_line_axis_main) — เรื่องที่ตั้ง `inapp_match_line`
         จะแจ้งเฉพาะคนที่ผูกกับครอบครัวไลน์ที่เกิดเหตุ · คนที่ไม่ได้ผูกไลน์ไม่ถูกกรอง
         ⚠️ '-' คือค่าที่หน้าเว็บใช้แทน "ไม่ระบุไลน์" ต้องแปลงเป็น null ไม่งั้นกรองจนไม่เหลือใคร */
      const lineRaw = typeof body.line_name === 'string' ? body.line_name.trim() : '';
      const line = lineRaw && lineRaw !== '-' ? lineRaw : null;
      /* 🎯 เจ้าของงานของรายการนี้ (`extra_user_ids`) มาก่อนเสมอ
         `inapp_cast` ในทะเบียนตัดสินว่ายัง "ยิงตาม role" อีกไหม:
           always   = ยิงเสมอ (พฤติกรรมเดิมของทุกเรื่อง)
           fallback = ยิงต่อเมื่อรายการบอกตัวคนไม่ได้ (extra_user_ids ว่าง)
         🔴 รูทคอสของ "ยิงมั่ว": ทะเบียนถามว่า "คนประเภทไหนควรรู้" แทนที่จะถาม
            "ใครต้องลงมือกับรายการนี้" ⇒ ผู้รับ = |คนใน role| × |ทุกเหตุการณ์| ไม่มีเพดาน
            (วัด 30 วัน: 64% ของแถวทั้งระบบส่งให้คนที่ไม่เคยเปิดอ่านเลยสักใบ)
         ⚠️ ห้ามล้มเหลวเงียบ — fallback ที่ไม่มีเจ้าของงาน ต้องถอยไปยิงตามทะเบียนเสมอ */
      const owners = (Array.isArray(body.extra_user_ids) ? body.extra_user_ids : [])
        .filter((v: unknown) => typeof v === 'string' && UUID_RE.test(v)).slice(0, 20) as string[];
      const castAlways = (rule.cast || 'always') !== 'fallback';
      let ids: unknown[] = [];
      if (castAlways || !owners.length) {
        /* 🔬 QC ประจำไลน์ (`inapp_qa_line` · migration 20261207e_dt_qa_line_recipients_main)
           เรื่องที่ทะเบียนเปิดไว้ = ผู้รับจำกัดที่ QC ที่ดูแลไลน์นั้น (`qa_inspector_scopes`) — ตัดสินใน DB ที่เดียว
           ไลน์ที่ยังไม่ตั้ง QC = ผู้รับเดิม · RPC ล้ม = ถอยไป notify_recipients (ห้ามเงียบ) */
        let done = false;
        if (rule.qaLine && line) {
          const q = await supabase.rpc('qa_line_recipients',
            { p_event: event, p_section: section, p_line: line, ...(plant ? { p_plant: plant } : {}) });
          if (q.error) console.error('qa_line_recipients', q.error.message);
          else {
            ids = (q.data ?? []).map((r: unknown) =>
              typeof r === 'string' ? r : (r as { qa_line_recipients?: string })?.qa_line_recipients);
            done = true;
          }
        }
        if (!done) {
          const res = await supabase.rpc('notify_recipients',
            { p_event: event, p_section: section, p_team: team, p_line: line, ...(plant ? { p_plant: plant } : {}) });
          if (res.error) throw res.error;
          ids = res.data ?? [];
        }
      }
      /* 🔕 **คนที่กดเอง ไม่ต้องได้ alarm ของตัวเอง** (09/11 · feedback หน้างาน:
            "เรียกช่างแผนกอื่น แต่ตัวเองก็เห็น alarm")
         วัดจริงก่อนแก้: ทุกเคสที่คนกดอยู่ส่วนงานเดียวกับไลน์ ได้รับใบของตัวเอง 1 ใบทุกครั้ง
         (เดิมมีแต่ `actor` = "ชื่อ" ซึ่งใช้พิมพ์ลงข้อความอย่างเดียว ตัดผู้รับไม่ได้)

         🔴 **ตัดเฉพาะฝั่งทะเบียน (`ids`) ห้ามตัด `owners`** — `extra_user_ids` แปลว่า
            "คนที่ต้องลงมือกับรายการนี้" ซึ่งเป็นการเจาะจงตัวคนไว้แล้ว · ตัดออก = งานที่มอบ
            ให้ตัวเอง (หรือใบที่ตัวเองเป็นคนเซ็นขั้นถัดไป) หายจากคิวเงียบๆ
         ⚠️ ไม่ส่ง actor_id มา = ไม่ตัดใคร = พฤติกรรมเดิมเป๊ะ (client เก่ายังใช้ได้) */
      const actorId = typeof body.actor_id === 'string' && UUID_RE.test(body.actor_id) ? body.actor_id : null;
      const fromRules = ids.map((r: unknown) =>
        typeof r === 'string' ? r : (r as { notify_recipients?: string })?.notify_recipients)
        .filter((uid) => !!uid && uid !== actorId);
      const users = [...new Set([...owners, ...fromRules])].filter(Boolean) as string[];
      if (users.length) {
        const plain = [title, ...lines, actor ? `โดย ${actor}` : '']
          .filter(Boolean).join(' · ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);
        const { error: insErr } = await supabase.from('notifications').insert(users.map((uid) => ({
          user_id: uid, title, body: plain,
          type: ['success', 'error', 'info'].includes(body.type) ? body.type : 'info',
          ref_table: body.ref_table ?? null,
          /* ⚠️ `notifications.ref_id` เป็น **uuid** — ส่งเลข/ข้อความอื่นเข้าไป = insert ทั้งก้อนล้ม 22P02
             ⇒ ทุกคนไม่ได้แจ้งเตือนใบนั้นเลย (ล้มเงียบ ไม่มีใครรู้) · ตารางที่ pk เป็น bigint มีจริงในระบบ
             ⇒ ไม่ใช่ uuid ก็ปล่อยว่าง แล้วให้ `link` เป็นตัวพาไปแทน (ดู notifications.link 2026-09-16) */
          ref_id: UUID_RE.test(String(body.ref_id ?? '')) ? String(body.ref_id) : null,
          link: safeInternalPath(body.link),
        })));
        if (insErr) throw insErr;
        inapp = users.length;
      }
    } catch (e) { console.error('notify in-app', e); }

    return json({ ok: true, telegram: tg, inapp, section });
  } catch (err) {
    console.error(err);
    return json({ error: String(err) }, 500);
  }
}));
