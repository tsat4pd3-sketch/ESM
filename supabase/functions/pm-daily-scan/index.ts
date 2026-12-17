// System 1 — scheduled scan for the Daily PM "orange" alarm (didn't finish the
// check in time). Runs on the Product DB project via pg_cron. Green/red are
// event-driven from the app; only orange needs a timer, so only orange lives here.
//
// For the current line×shift: if the first order was OPENED more than
// WINDOW_MIN ago and the line still hasn't checked every registered item, POST
// an 'orange' pm_daily to the MAIN send-notification function (which owns the
// bot token + room routing). Deduped via pm_daily_alerts so it fires once.
//
// 🔗 08/10 (audit AM↔PM) — กติกาต้องตรงกับบอร์ด `src/lib/dailyAmBoard.js` + `computeDailyPmStatus` ทุกข้อ:
//   · ทีม AM = mtn_teams.kind='am' (ไม่ hardcode 'production') · ใบตรวจ status 'pending' = ยังไม่ตรวจ
//   · กะ void ไม่ใช่กะจริง (ไม่เริ่มนาฬิกา) · ครอบครัวไลน์ = ทุกชั้นบน-ล่าง · อ่าน sessions/orders ล้ม = หยุด
//   · ⚙️ B1 (05/11): เครื่องไหนต้องตรวจ = เครื่องที่มีใบผลิตสแกนกะนี้ (`prod_orders.machine_no`) · นาฬิกาเริ่มที่ใบแรกของเครื่องนั้น
//     ใบไม่ลงเลขเครื่อง = ถอยไปตัดสินทั้งไลน์ (ตรงกับ amTargetsByRun ฝั่งจอ)
//   แก้ที่นี่แล้วต้องแก้ฝั่งบอร์ดด้วย (และกลับกัน) — ไม่งั้นส้มยิงทั้งที่บอร์ดเขียว
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
// ⚙️ B1 (05/11) — ตัดสินรายเครื่องจากใบผลิตที่สแกน · สำเนากติกาของจอ (ด่าน pmDailyScanParity)
import { runOfOrders, amTargetsByRun, stationMateKeysFn, techAlertSplit, lookbackStart, amSlotOf } from './amRun.js';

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

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const NOTIFY_URL = (Deno.env.get('MAIN_URL') || 'https://ewhdfqwfwofivojtsizn.supabase.co') + '/functions/v1/send-notification';
// 🔔 ข้อช่าง AM ค้าง (02/12) — ตัวส่งทั่วไป (ในแอปอย่างเดียว · ผู้รับ/เปิดปิดอยู่ notification_rules.am_tech_pending)
const EVENT_URL = (Deno.env.get('MAIN_URL') || 'https://ewhdfqwfwofivojtsizn.supabase.co') + '/functions/v1/send-event-notification';
const NOTIFY_KEY = Deno.env.get('MAIN_ANON_KEY') || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV3aGRmcXdmd29maXZvanRzaXpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODA5NjYsImV4cCI6MjA5MjQ1Njk2Nn0.mGrLjRFmtNtpyAu3aBduKqixyb3AjQDCid06qpBzrxw';
const WINDOW_MIN = 60;

// Current shift + the exact UTC instant it began (Asia/Bangkok wall clock).
function shiftInfo() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const p: Record<string, string> = {};
  for (const x of parts) p[x.type] = x.value;
  let y = +p.year, mo = +p.month, d = +p.day, h = +p.hour;
  const mi = +p.minute;
  if (h === 24) h = 0;
  const totalMin = h * 60 + mi;
  const isDay = totalMin >= 480 && totalMin < 1200;   // 08:00–19:59
  let wy = y, wm = mo, wd = d;
  if (h < 8) { const prev = new Date(Date.UTC(y, mo - 1, d)); prev.setUTCDate(prev.getUTCDate() - 1); wy = prev.getUTCFullYear(); wm = prev.getUTCMonth() + 1; wd = prev.getUTCDate(); }
  const pad = (n: number) => String(n).padStart(2, '0');
  const shiftHour = isDay ? 8 : 20;
  return {
    shift: isDay ? 'day' : 'night',
    workDateStr: `${wy}-${pad(wm)}-${pad(wd)}`,
    shiftStartUtc: new Date(Date.UTC(wy, wm - 1, wd, shiftHour - 7, 0, 0)),   // Bangkok → UTC
    label: isDay ? '☀️ กะเช้า' : '🌙 กะดึก',
  };
}

// ⚠️ กฎเหล็ก (CLAUDE.md): "mark กันซ้ำ ต้องถอนคืนเมื่อส่งไม่สำเร็จ · ห้ามกลืน error"
//    เดิมทิ้ง response แล้ว insert pm_daily_alerts ต่อทันที ⇒ ส่งพลาดครั้งเดียว = ไลน์นั้นเงียบทั้งกะ
//    (สแกนทุก 10 นาที แต่ dedup เห็นแถว mark แล้วข้ามตลอด) และ response ยังตอบ ok:true sent:N
async function notify(pm: unknown): Promise<boolean> {
  try {
    const res = await fetch(NOTIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${NOTIFY_KEY}`, 'apikey': NOTIFY_KEY },
      body: JSON.stringify({ event: 'pm_daily', pm }),
    });
    if (!res.ok) console.error('pm_daily notify failed', res.status, await res.text().catch(() => ''));
    return res.ok;
  } catch (e) {
    console.error('pm_daily notify threw', String(e));
    return false;
  }
}

Deno.serve(grpScan(async () => {
  try {
    const si = shiftInfo();
    const startISO = si.shiftStartUtc.toISOString();

    const { data: targets } = await db.from('pm_daily_line_targets').select('line_name, jig_id, shift').eq('is_active', true);
    const active = (targets ?? []).filter(t => !t.shift || t.shift === si.shift);
    if (!active.length) return new Response(JSON.stringify({ ok: true, lines: 0 }), { headers: { 'Content-Type': 'application/json' } });

    const byLine: Record<string, string[]> = {};
    for (const t of active) (byLine[t.line_name] ||= []).push(t.jig_id);
    const allJigIds = [...new Set(active.map(t => t.jig_id))];

    // ทีม AM จากทะเบียนทีม (kind='am') — อ่านไม่ได้ถอยไป 'production' (ค่าเดิมก่อนมี mtn_teams)
    const rTeams = await db.from('mtn_teams').select('key, kind');
    const amKeys = new Set((rTeams.data ?? []).filter(t => t.kind === 'am').map(t => t.key));
    if (!amKeys.size) amKeys.add('production');
    const [rJigs, rProdCls, rAlerts] = await Promise.all([
      db.from('jigs').select('id, name, machine_no').in('id', allJigIds),
      db.from('checklists').select('id, department').eq('module', 'mtn'),
      db.from('pm_daily_alerts').select('line_name').eq('work_date', si.workDateStr).eq('shift', si.shift).eq('color', 'orange'),
    ]);
    // ⚠️ 3 คิวรีนี้พลาดแล้ว "เตือนเกิน" ทั้งหมด — ต้องหยุด ห้ามเดินต่อด้วยค่าว่าง:
    //    · alerts พลาด → alerted ว่าง → ยิงซ้ำทุกไลน์ทุก 10 นาทีทั้งกะ
    //    · checklists(production) พลาด → prodIds ว่าง → checked ว่าง → ทุกไลน์ดูเหมือน "ยังไม่ตรวจ"
    //      = เตือนทั้งโรงงานทั้งที่ operator ตรวจครบแล้ว (สแปมที่ทำให้คนเลิกเชื่อระบบ)
    const eLoad = rJigs.error || rProdCls.error || rAlerts.error;
    if (eLoad) throw new Error('โหลดข้อมูลตั้งต้นไม่สำเร็จ — หยุดไว้ก่อนกันเตือนเกิน: ' + eLoad.message);
    const jigById: Record<string, { name?: string; machine_no?: string }> = Object.fromEntries((rJigs.data ?? []).map(j => [j.id, j]));
    const prodIds = new Set((rProdCls.data ?? []).filter(c => amKeys.has(c.department)).map(c => c.id));
    const alerted = new Set((rAlerts.data ?? []).map(a => a.line_name));

    const { data: insp, error: eInsp } = await db.from('inspections').select('jig_id, checklist_id, status, inspected_at, am_part').in('jig_id', allJigIds).gte('inspected_at', startISO).order('inspected_at', { ascending: false });
    // อ่านประวัติการตรวจไม่ได้ = ไม่รู้ว่าใครตรวจแล้ว → เตือนไปก็ผิด (กฎ "ไม่รู้ ≠ ยังไม่ทำ")
    if (eInsp) throw new Error('อ่านประวัติการตรวจ AM ไม่สำเร็จ — หยุดไว้ก่อนกันเตือนคนที่ตรวจแล้ว: ' + eInsp.message);
    // ล่าสุดชนะ (เรียง desc) · 'pending' = ตรวจไม่ครบ ยังไม่นับ — กติกาเดียวกับ computeDailyPmStatus
    const latest: Record<string, string> = {};
    // 🔧 ใบช่าง (am_part='tech' · 01/12 · src/utils/amChecker.js) ≠ "พนักงานตรวจเครื่องแล้ว" — ตัวเตือนนี้เตือนเฉพาะใบพนักงาน
    //    (ข้อช่างค้าง = บอร์ด/รายงานรายเดือนขึ้น "รอช่าง" · ไม่ยิงเตือนพนักงาน)
    for (const i of insp ?? []) { if (!prodIds.has(i.checklist_id) || i.am_part === 'tech') continue; if (!(i.jig_id in latest)) latest[i.jig_id] = i.status; }
    const checked = new Set<string>(Object.entries(latest).filter(([, st]) => st && st !== 'pending').map(([id]) => id));

    const lines = Object.keys(byLine);
    /* ⚠️ ห้ามกรอง `.in('line_name', lines)` — อุปกรณ์ลงทะเบียน AM ไว้ที่ **ไลน์แม่** (HYDROFORM)
       แต่กะเปิดที่ **ไลน์ลูก** (HDF1/HDF2) → กรองด้วยชื่อไลน์ที่ลงทะเบียน = ตัดกะจริงทิ้งหมด
       ดึงกะของกะนี้ทั้งหมด (หลักสิบแถว) แล้วค่อยจับคู่ตามครอบครัวไลน์ด้านล่าง */
    // กะจริงเท่านั้น (open/pending_close/closed) — ใบ void = เปิดผิดแล้วปิดทิ้ง ห้ามเริ่มนาฬิกา (ชุดเดียวกับ SESSION_STATUSES_REAL)
    const { data: sessions, error: eSess } = await db.from('production_sessions').select('id, line_name').eq('work_date', si.workDateStr).eq('shift', si.shift).in('status', ['open', 'pending_close', 'closed']);
    if (eSess) throw new Error('อ่านกะการผลิตไม่สำเร็จ — ไม่รู้ว่าไลน์ไหนเริ่มผลิต หยุดไว้ก่อน: ' + eSess.message);
    const sessLine: Record<string, string> = {};
    (sessions ?? []).forEach(s => { sessLine[s.id] = s.line_name; });
    const firstOrder: Record<string, string> = {};
    const ordersByLine: Record<string, { machine_no: string | null; at: string | null }[]> = {};
    if (sessions && sessions.length) {
      /* ⚠️ "เริ่มผลิต" = `opened_at` (เปิดใบ) ไม่ใช่ `confirmed_at` (ปิดใบ = ผลิตเสร็จ)
         ต้องตรงกับหน้า /daily-checker?tab=pm ไม่งั้นจอกับตัวเตือนตัดสินคนละเวลา
         (แก้ 2026-08-24 — เดิมนาฬิกาเริ่มนับตอนใบแรกจบ ใบที่กินหลายชั่วโมงเลยไม่เคยถูกเตือน) */
      const { data: orders, error: eOrd } = await db.from('prod_orders').select('session_id, opened_at, confirmed_at, machine_no').in('session_id', sessions.map(s => s.id));
      if (eOrd) throw new Error('อ่านใบผลิตไม่สำเร็จ — ไม่รู้เวลาเริ่มผลิต หยุดไว้ก่อน: ' + eOrd.message);
      for (const o of orders ?? []) {
        const ln = sessLine[o.session_id];
        const at = o.opened_at || o.confirmed_at;
        if (!ln || !at) continue;
        if (!firstOrder[ln] || at < firstOrder[ln]) firstOrder[ln] = at;
      }
      for (const o of orders ?? []) {
        const ln = sessLine[o.session_id];
        if (ln) (ordersByLine[ln] ||= []).push({ machine_no: o.machine_no ?? null, at: o.opened_at || o.confirmed_at || null });
      }
    }

    /* ครอบครัวไลน์ (ตัวเอง + แม่ + ลูก) — `production_lines` อยู่ Main คนละ project กับ scan ตัวนี้
       🔴🔴 กฎเหล็ก (CLAUDE.md 2026-08-27): **ต้องอ่านผ่าน RPC `line_parent_map()` ห้าม select ตารางตรง**
       RLS ของ production_lines เปิดให้ `authenticated` เท่านั้น แต่ scan ตัวนี้ถือได้แค่ **anon key**
       ⇒ `/rest/v1/production_lines?select=...` คืน **[] โดยไม่มี error** (200 ว่างเปล่า) → hierarchy
         ค้าง 'unavailable' ตลอดกาล → ไลน์แม่ที่กะเปิดที่ไลน์ลูกไม่มีวันถูกเตือน
       พิสูจน์จากข้อมูลจริง 2026-09-02: **HYDROFORM ลงทะเบียน AM ไว้ 11 จุด (มากสุดในระบบ)
       แต่ `pm_daily_alerts` ไม่มีแถวของ HYDROFORM เลยสักแถวเดียว** ขณะที่อีก 6 ไลน์มี 7-20 ครั้ง
       — บั๊กตัวเดียวกับที่แก้ให้ `kanban-round-scan` ไปแล้ว แต่ไม่มีใครกวาดมาถึงตัวนี้
       ⚠️ ยังคง fallback เทียบชื่อตรงตัวไว้ (RPC ล่มจริงๆ = 6 ไลน์ที่เหลือต้องเตือนต่อได้) */
    let hierarchy: 'ok' | 'unavailable' = 'unavailable';
    const famOf: Record<string, string[]> = {};
    try {
      const res = await fetch(`${NOTIFY_URL.replace('/functions/v1/send-notification', '')}/rest/v1/rpc/line_parent_map`,
        { method: 'POST', headers: { apikey: NOTIFY_KEY, Authorization: `Bearer ${NOTIFY_KEY}`, 'Content-Type': 'application/json' }, body: '{}' });
      if (!res.ok) console.error('line_parent_map failed', res.status, await res.text().catch(() => ''));
      if (res.ok) {
        const rows = await res.json() as { name: string; parent_line_name: string | null }[];
        if (Array.isArray(rows) && rows.length) {
          hierarchy = 'ok';
          const childrenOf: Record<string, string[]> = {};
          const parentOf: Record<string, string | null> = {};
          for (const r of rows) {
            parentOf[r.name] = r.parent_line_name;
            if (r.parent_line_name) (childrenOf[r.parent_line_name] ||= []).push(r.name);
          }
          // ครอบครัว = ตัวเอง + บรรพบุรุษทุกชั้น + ลูกหลานทุกชั้น (ชุดเดียวกับ getLineFamilyNames ฝั่งจอ — เดิมเอาแค่ 1 ชั้น)
          for (const l of lines) {
            const fam = new Set<string>([l]);
            let up: string | null | undefined = parentOf[l]; let guard = 0;
            while (up && !fam.has(up) && guard++ < 20) { fam.add(up); up = parentOf[up]; }
            const stack = [...(childrenOf[l] ?? [])];
            while (stack.length) { const c = stack.pop() as string; if (fam.has(c)) continue; fam.add(c); stack.push(...(childrenOf[c] ?? [])); }
            famOf[l] = [...fam];
          }
        }
      }
    } catch { /* เครือข่ายสะดุด → ถอยไปเทียบชื่อตรงตัว (รายงานผ่าน hierarchy) */ }

    // เวลาเริ่มผลิตของไลน์ที่ลงทะเบียน = เวลาเร็วสุดในครอบครัวไลน์นั้น
    const startedFor = (line: string): string | undefined => {
      let best: string | undefined;
      for (const n of (famOf[line] ?? [line])) {
        const at = firstOrder[n];
        if (at && (!best || at < best)) best = at;
      }
      return best;
    };

    // ใบผลิตทั้งครอบครัวไลน์ (ชุดเดียวกับ runningMachinesByLine ฝั่งจอ)
    const familyOrders = (line: string) => (famOf[line] ?? [line]).flatMap(n => ordersByLine[n] ?? []);

    /* 🧩 สถานี AM (23/11) — เพื่อนร่วมสถานีมีใบผลิต = ต้องตรวจด้วย (ตรงกับจอ `stationMateKeysFn`)
       อ่านไม่ได้ = ไม่มีกฎสถานี (พฤติกรรมเดิม: เครื่องที่ไม่อยู่บนใบผลิต = ไม่เดิน) + log */
    let mateKeysOf: ((id: string) => string[]) | null = null;
    {
      const [st, mb] = await Promise.all([
        db.from('am_stations').select('id, is_active').eq('is_active', true),
        db.from('am_station_members').select('station_id, jig_id'),
      ]);
      if (st.error || mb.error) console.error('am_stations read failed', (st.error || mb.error)?.message);
      else {
        const ids = [...new Set((mb.data ?? []).map(m => m.jig_id))].filter(id => !jigById[id]);
        const extra: Record<string, string | null> = {};
        if (ids.length) {
          const { data: ej, error: eJ } = await db.from('jigs').select('id, machine_no').in('id', ids);
          if (eJ) console.error('am_station jigs read failed', eJ.message);
          (ej ?? []).forEach(j => { extra[j.id] = j.machine_no; });
        }
        mateKeysOf = stationMateKeysFn({ stations: st.data ?? [], members: mb.data ?? [] },
          (id: string) => jigById[id]?.machine_no ?? extra[id] ?? null);
      }
    }

    const now = Date.now();
    let sent = 0, failed = 0, skippedNotRunning = 0;
    for (const line of lines) {
      if (alerted.has(line)) continue;
      const fo = startedFor(line);
      if (!fo) continue;                                            // not producing yet
      if (now - new Date(fo).getTime() <= WINDOW_MIN * 60000) continue;  // still in the grace window
      /* ⚙️ B1 — เครื่องที่ไม่มีใบผลิตสแกนกะนี้ = ไม่ต้องตรวจ (ไม่ใช่ขาดตรวจ) · นาฬิกาของแต่ละเครื่อง = ใบแรกของเครื่องนั้น */
      const tgAll = byLine[line].map(id => ({ jig_id: id, machine_no: jigById[id]?.machine_no ?? null }));
      const split = amTargetsByRun(tgAll, runOfOrders(familyOrders(line)), { mateKeysOf });
      const required = split.required as { jig_id: string; startAt?: string }[];
      if (!required.length) { skippedNotRunning++; continue; }       // ไม่มีเครื่องในทะเบียนเดินกะนี้
      const missing = required.filter(t => !checked.has(t.jig_id));
      const late = missing.filter(t => now - new Date(t.startAt ?? fo).getTime() > WINDOW_MIN * 60000);
      if (late.length === 0) continue;                              // complete หรือเครื่องที่ยังไม่ตรวจยังอยู่ในช่วงผ่อนผัน
      const sentOk = await notify({
        color: 'orange', line_name: line, shift_label: si.label, work_date: si.workDateStr,
        checked: required.length - missing.length, total: required.length,
        missing: late.map(t => { const j = jigById[t.jig_id]; return j?.machine_no ? `${j.machine_no}·${j.name}` : (j?.name ?? t.jig_id); }),
        am_mode: split.mode, not_running: split.notRunning.length,
      });
      // ส่งไม่สำเร็จ = ไม่ mark → รอบสแกนถัดไป (อีก 10 นาที) ลองใหม่เอง ยังอยู่ในกะเดิม
      if (!sentOk) { failed++; continue; }
      const { error: eMark } = await db.from('pm_daily_alerts')
        .insert({ line_name: line, work_date: si.workDateStr, shift: si.shift, color: 'orange' });
      if (eMark) console.error('pm_daily mark failed', line, eMark.message);
      sent++;
    }
    /* 🔔 ข้อช่าง AM ค้าง (02/12 · คำสั่ง user · กติกา src/utils/amChecker.js `techAlertSplit` · สำเนาใน amRun.js)
       · ทุกกะ/รายวัน = เครื่องที่ต้องตรวจกะนี้ + เกิน 60 นาทีหลังเครื่องเริ่มผลิต (นาฬิกาเดียวกับส้มของพนักงาน)
       · รายสัปดาห์/รายเดือน = วันสุดท้ายของรอบ (อาทิตย์ / สิ้นเดือน) ไม่ต้องรอเครื่องเดิน
       · ไลน์ละ 1 ครั้งต่อกะ (pm_daily_alerts color 'tech') · ส่งไม่สำเร็จ = ไม่ mark (รอบหน้าลองใหม่)
       · อ่านข้อช่าง/ประวัติใบช่างไม่ได้ = ไม่เตือน + log (ไม่รู้ ≠ ยังไม่ทำ) · ไม่ทำให้ส้มของพนักงานล้ม */
    let techSent = 0, techFailed = 0, techError: string | null = null;
    try {
      const slot = { workDate: si.workDateStr, shift: si.shift };
      const jigSet = new Set(allJigIds);
      const clIds = [...prodIds];
      const techCps: { id: string; name: string; jig_id: string; am_check_freq: string; am_checker: string; am_checker_since: string | null }[] = [];
      for (let i = 0; i < clIds.length; i += 150) {
        const { data, error } = await db.from('jig_checkpoints')
          .select('id, name, jig_id, am_check_freq, am_checker, am_checker_since, sort_order')
          .in('checklist_id', clIds.slice(i, i + 150)).eq('am_checker', 'tech');
        if (error) throw new Error('อ่านข้อช่างไม่สำเร็จ: ' + error.message);
        for (const c of data ?? []) if (jigSet.has(c.jig_id)) techCps.push(c);
      }
      if (techCps.length) {
        const from = lookbackStart(slot.workDate);
        if (!from) throw new Error('คำนวณช่วงรอบไม่ได้');
        const doneByCp = new Map<string, { workDate: string; shift: string }[]>();
        const ids = techCps.map(c => c.id);
        for (let i = 0; i < ids.length; i += 150) {
          const { data, error } = await db.from('inspection_results')
            .select('checkpoint_id, inspections!inner(inspected_at, am_part)')
            .in('checkpoint_id', ids.slice(i, i + 150)).eq('inspections.am_part', 'tech')
            .gte('inspections.inspected_at', `${from}T08:00:00+07:00`);
          if (error) throw new Error('อ่านประวัติใบช่างไม่สำเร็จ: ' + error.message);
          for (const r of data ?? []) {
            const at = (r as { inspections?: { inspected_at?: string } }).inspections?.inspected_at;
            const sl = at ? amSlotOf(at) : null;
            if (!sl) continue;
            if (!doneByCp.has(r.checkpoint_id)) doneByCp.set(r.checkpoint_id, []);
            doneByCp.get(r.checkpoint_id)!.push(sl);
          }
        }
        const cpsByJig: Record<string, typeof techCps> = {};
        for (const c of techCps) (cpsByJig[c.jig_id] ||= []).push(c);
        for (const k of Object.keys(cpsByJig)) cpsByJig[k].sort((a, b) => ((a as { sort_order?: number }).sort_order ?? 0) - ((b as { sort_order?: number }).sort_order ?? 0));
        const { data: tAl, error: eTAl } = await db.from('pm_daily_alerts').select('line_name')
          .eq('work_date', si.workDateStr).eq('shift', si.shift).eq('color', 'tech');
        if (eTAl) throw new Error('อ่านประวัติการเตือนข้อช่างไม่สำเร็จ: ' + eTAl.message);
        const techAlerted = new Set((tAl ?? []).map(a => a.line_name));
        for (const line of lines) {
          if (techAlerted.has(line)) continue;
          const fo = startedFor(line);
          const tgAll = byLine[line].map(id => ({ jig_id: id, machine_no: jigById[id]?.machine_no ?? null }));
          const split = fo ? amTargetsByRun(tgAll, runOfOrders(familyOrders(line)), { mateKeysOf }) : null;
          const lateIds = new Set((split?.required as { jig_id: string; startAt?: string }[] ?? [])
            .filter(t => now - new Date(t.startAt ?? fo!).getTime() > WINDOW_MIN * 60000).map(t => t.jig_id));
          const out: string[] = [];
          for (const jid of new Set(byLine[line])) {
            const cps = cpsByJig[jid];
            if (!cps?.length) continue;
            const sp = techAlertSplit(cps, slot, doneByCp);
            if (!sp) continue;
            const items = [...(lateIds.has(jid) ? sp.inShift : []), ...sp.endOfPeriod];
            if (!items.length) continue;
            const j = jigById[jid];
            out.push(`${j?.machine_no ? `${j.machine_no} · ` : ''}${j?.name ?? jid}: ${items.map(c => c.name).join(', ')}`);
          }
          if (!out.length) continue;
          let ok = false;
          try {
            const res = await fetch(EVENT_URL, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${NOTIFY_KEY}`, 'apikey': NOTIFY_KEY },
              body: JSON.stringify({ event: 'am_tech_pending', line_name: line, type: 'info', link: '/daily-checker?tab=amtech',
                lines: [`ไลน์ ${line} · ${si.label} · ${si.workDateStr}`, ...out] }),
            });
            ok = res.ok;
            if (!ok) console.error('am_tech_pending notify failed', res.status, await res.text().catch(() => ''));
          } catch (e) { console.error('am_tech_pending notify threw', String(e)); }
          if (!ok) { techFailed++; continue; }
          const { error: eM } = await db.from('pm_daily_alerts').insert({ line_name: line, work_date: si.workDateStr, shift: si.shift, color: 'tech' });
          if (eM) console.error('am_tech_pending mark failed', line, eM.message);
          techSent++;
        }
      }
    } catch (e) { techError = String((e as Error)?.message || e); console.error('am_tech_pending', techError); }

    // hierarchy = 'unavailable' → ไลน์แม่ที่กะเปิดอยู่ที่ไลน์ลูก จะไม่ถูกเตือน (ต้องเห็น ห้ามเงียบ)
    // ส่งพลาดต้องดังพอให้เห็น — cron ขึ้น succeeded ทุกรอบอยู่แล้ว ถ้าไม่บอกก็ไม่มีใครรู้
    return new Response(JSON.stringify({ ok: failed === 0 && techFailed === 0, lines: lines.length, sent, failed, skippedNotRunning, hierarchy, shift: si.shift, work_date: si.workDateStr, techSent, techFailed, techError }), {
      status: failed || techFailed ? 502 : 200, headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
}));
