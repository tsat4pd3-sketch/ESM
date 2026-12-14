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

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN');
const TELEGRAM_CHAT_ID   = Deno.env.get('TELEGRAM_CHAT_ID');
const CRON_SECRET        = Deno.env.get('CRON_SECRET') ?? '';

/* ── Bangkok date helpers ────────────────────────── */
// work date ตามกฎระบบ (CLAUDE.md Date/Time): ก่อน 08:00 Bangkok นับเป็นวันก่อนหน้า (กะดึกข้ามวัน)
// four_m_logs.work_date ถูกเขียนด้วยกฎเดียวกันจาก getWorkDate() ฝั่งแอป — สรุป "เมื่อวาน" ต้องใช้กฎนี้
// ไม่ใช่วันปฏิทิน ไม่งั้น cron ที่รันช่วง 00:00-07:59 จะไปสรุป work date ที่กะดึกยังไม่จบ
function bangkokWorkDateStr(offsetDays = 0): string {
  const bkk = new Date(Date.now() + 7 * 60 * 60 * 1000);
  if (bkk.getUTCHours() < 8) bkk.setUTCDate(bkk.getUTCDate() - 1);
  bkk.setUTCDate(bkk.getUTCDate() + offsetDays);
  return bkk.toISOString().split('T')[0];
}

function thaiDateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const months = ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  return `${d} ${months[m]} ${y + 543}`;
}

/* ── Telegram sender ─────────────────────────────── */
async function sendTelegram(text: string) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
    console.log('Telegram not configured — message:\n', text);
    return;
  }
  const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text, parse_mode: 'HTML' }),
  });
  const json = await res.json();
  if (!json.ok) console.error('Telegram error:', JSON.stringify(json));
}

/* ── Profile name cache ──────────────────────────── */
const nameCache = new Map<string, string>();
async function getNames(ids: string[]): Promise<Map<string, string>> {
  const missing = ids.filter(id => id && !nameCache.has(id));
  if (missing.length) {
    const { data } = await supabase.from('profiles').select('id, full_name').in('id', missing);
    for (const p of data ?? []) nameCache.set(p.id, p.full_name || '?');
  }
  return nameCache;
}

/* ── Category icon ───────────────────────────────── */
function catIcon(cat: string) {
  return { Man: '👷', Machine: '⚙️', Material: '📦', Method: '📋' }[cat] ?? '🔹';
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
  if (ruleErr) { console.error('daily-4m-summary: load rule', ruleErr.message); return false; }
  const roles = Array.isArray(rule?.inapp_roles) ? (rule!.inapp_roles as string[]) : [];
  if (!roles.length) return false;                    // ยังไม่ตั้งผู้รับ = เงียบตามเดิม
  let users: string[] = [];
  const { data, error } = await supabase.rpc('notify_recipients', { p_event: eventKey, p_section: null });
  if (error) {                                        // RPC ล่ม = ถอยไปตาม role ห้ามเงียบ
    console.error('daily-4m-summary: notify_recipients', error.message);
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
  if (insErr) { console.error('daily-4m-summary: insert notifications', insErr.message); return false; }
  return true;
}

/* ── Main ────────────────────────────────────────── */
Deno.serve(grpScan(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' } });

  /* Auth: accept pg_cron calls (via Authorization service_role) or CRON_SECRET header */
  const authHeader = req.headers.get('Authorization') ?? '';
  const secretHeader = req.headers.get('x-cron-secret') ?? '';
  const isScheduled = secretHeader === CRON_SECRET && CRON_SECRET !== '';
  const isServiceRole = authHeader.startsWith('Bearer ') && authHeader.length > 20;
  if (!isScheduled && !isServiceRole) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    /* Allow override date for testing: { "date": "2026-05-28" } */
    const targetDate: string = body.date ?? bangkokWorkDateStr(-1);
    const dateLabel = thaiDateLabel(targetDate);

    /* Query all 4M logs for target date */
    const { data: logs, error } = await supabase
      .from('four_m_logs')
      .select('id, line_name, category, description, status, created_by, sv_approved_by, approved_by, reject_reason, change_subtype, requires_qa')
      .eq('work_date', targetDate)
      .order('created_at');

    if (error) throw error;
    if (!logs || logs.length === 0) {
      await sendTelegram(
        `📊 <b>สรุป 4M Changes</b> — ${dateLabel}\n\n` +
        `ไม่มีรายการเปลี่ยนแปลง 4M วันนี้ ✅\n\n— 4M Management System`
      );
      return new Response(JSON.stringify({ ok: true, date: targetDate, total: 0 }), { headers: { 'Content-Type': 'application/json' } });
    }

    /* Count by status */
    const counts = { approved: 0, pending_qa: 0, pending: 0, rejected: 0 };
    for (const l of logs) {
      if (l.status in counts) counts[l.status as keyof typeof counts]++;
    }

    /* Collect user IDs for name lookup */
    const allIds = [...new Set(logs.flatMap(l => [l.created_by, l.sv_approved_by, l.approved_by].filter(Boolean)))] as string[];
    const names = await getNames(allIds);

    /* Build summary header */
    const lines: string[] = [
      `📊 <b>สรุป 4M Changes</b> — ${dateLabel}`,
      ``,
      `📈 รวมทั้งหมด: <b>${logs.length} รายการ</b>`,
      `✅ Approved: <b>${counts.approved}</b>`,
      counts.pending_qa  > 0 ? `🔍 รอ QA Approve: <b>${counts.pending_qa}</b>` : '',
      counts.pending     > 0 ? `⏳ รอ SV Approve: <b>${counts.pending}</b>` : '',
      counts.rejected    > 0 ? `❌ Rejected: <b>${counts.rejected}</b>` : '',
    ].filter(Boolean);

    /* Pending items — ต้องติดตาม */
    const pendingItems = logs.filter(l => l.status === 'pending' || l.status === 'pending_qa');
    if (pendingItems.length > 0) {
      lines.push(``, `⏰ <b>รายการที่รอดำเนินการ (${pendingItems.length})</b>`, `─────────────────`);
      for (const l of pendingItems) {
        const icon = l.status === 'pending_qa' ? '🔍' : '⏳';
        const waitLabel = l.status === 'pending_qa' ? 'รอ QA Approve' : 'รอ SV Approve';
        const creator = names.get(l.created_by) ?? '?';
        lines.push(
          `${icon} ${catIcon(l.category)} <b>${l.category}</b> · ${l.line_name}`,
          `   📝 ${l.description}`,
          `   👤 แจ้งโดย: ${creator}  |  🔖 ${waitLabel}`,
        );
      }
    }

    /* Rejected items — ต้องตรวจสอบ */
    const rejectedItems = logs.filter(l => l.status === 'rejected');
    if (rejectedItems.length > 0) {
      lines.push(``, `❌ <b>รายการที่ถูก Reject (${rejectedItems.length})</b>`, `─────────────────`);
      for (const l of rejectedItems) {
        const creator = names.get(l.created_by) ?? '?';
        lines.push(
          `❌ ${catIcon(l.category)} <b>${l.category}</b> · ${l.line_name}`,
          `   📝 ${l.description}`,
          `   👤 แจ้งโดย: ${creator}`,
          l.reject_reason ? `   💬 เหตุผล: ${l.reject_reason}` : '',
        );
      }
    }

    lines.push(``, `— 4M Management System`);
    const message = lines.filter(l => l !== '').join('\n');

    await sendTelegram(message);

    /* กระดิ่งในแอป — เด้งเฉพาะเมื่อ "มีงานต้องทำ" (ค้างอนุมัติ / ถูก reject)
       วันที่ทุกใบผ่านแล้วไม่ต้องรบกวน 87 บัญชี (บทเรียนคิว 4M ค้าง 323 ใบ: แจ้งทุกวันจนคนเลิกอ่าน = เท่ากับไม่แจ้ง) */
    const actionable = counts.pending + counts.pending_qa + counts.rejected;
    if (actionable > 0) {
      await notifyInApp(
        'four_m_daily_summary',
        `สรุป 4M ${dateLabel} — ค้างอนุมัติ ${counts.pending + counts.pending_qa} ใบ`
        + ` · ถูก reject ${counts.rejected} ใบ · ทั้งหมด ${logs.length} ใบ`,
        counts.rejected > 0 ? 'error' : 'info',
      );
    }

    return new Response(
      JSON.stringify({ ok: true, date: targetDate, total: logs.length, counts }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
}));
