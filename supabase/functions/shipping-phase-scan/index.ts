// Smart Logistic — scheduled scan for shipping walkback phase misses.
// Runs on the Product DB project via pg_cron (every 10 min). For each delivery
// slot in the current work day (08:00 → 08:00 Bangkok), walk the configured
// shipping_workflow_steps backward from the customer delivery time; if a
// phase deadline has passed and the order hasn't reached that phase's status,
// POST a grouped 'shipping_phase_alert' to the MAIN send-notification function
// (which owns the bot token + room routing). Deduped per (order, step) via
// shipping_phase_alerts so each miss fires exactly once.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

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
const NOTIFY_KEY = Deno.env.get('MAIN_ANON_KEY') || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV3aGRmcXdmd29maXZvanRzaXpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODA5NjYsImV4cCI6MjA5MjQ1Njk2Nn0.mGrLjRFmtNtpyAu3aBduKqixyb3AjQDCid06qpBzrxw';

const STATUS_RANK: Record<string, number> = { pending: 0, confirmed: 1, prepared: 2, loaded: 3, shipped: 4 };
const STATUS_LABEL: Record<string, string> = { pending: 'ยังไม่ยืนยันออเดอร์', confirmed: 'ยืนยันแล้ว·ยังไม่เตรียม', prepared: 'เตรียมแล้ว·ยังไม่โหลด', loaded: 'โหลดแล้ว·ยังไม่ส่ง', shipped: 'ส่งแล้ว' };

// Bangkok wall clock now + work-day frame (before 08:00 → previous day)
function bangkokNow() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const p: Record<string, string> = {};
  for (const x of parts) p[x.type] = x.value;
  let h = +p.hour; if (h === 24) h = 0;
  return { y: +p.year, mo: +p.month, d: +p.day, h, mi: +p.minute };
}
const pad = (n: number) => String(n).padStart(2, '0');
function addDays(y: number, mo: number, d: number, n: number) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return { y: dt.getUTCFullYear(), mo: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}
// Bangkok date+time → UTC ms
const bkkMs = (dateStr: string, timeStr: string) => {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [h, mi] = timeStr.slice(0, 5).split(':').map(Number);
  return Date.UTC(y, mo - 1, d, h - 7, mi);
};

Deno.serve(grpScan(async () => {
  try {
    const now = bangkokNow();
    const work = now.h < 8 ? addDays(now.y, now.mo, now.d, -1) : { y: now.y, mo: now.mo, d: now.d };
    const workDate = `${work.y}-${pad(work.mo)}-${pad(work.d)}`;
    const next = addDays(work.y, work.mo, work.d, 1);
    const nextDate = `${next.y}-${pad(next.mo)}-${pad(next.d)}`;
    const nowMs = Date.now();

    // รอบส่งของวันงานนี้ที่ยังไม่ปิดจบ (ส่งแล้ว = จบทุกเฟส)
    const [{ data: d1 }, { data: d2 }, { data: steps }, { data: plants }] = await Promise.all([
      db.from('customer_shipping_orders').select('*').eq('due_date', workDate).neq('status', 'shipped').not('ship_time', 'is', null),
      db.from('customer_shipping_orders').select('*').eq('due_date', nextDate).neq('status', 'shipped').not('ship_time', 'is', null).lt('ship_time', '08:00'),
      db.from('shipping_workflow_steps').select('*').eq('is_active', true).order('step_no'),
      db.from('ship_to_plants').select('code, customer_name'),
    ]);
    const orders = [
      ...(d1 ?? []).filter((o) => String(o.ship_time).slice(0, 5) >= '08:00'),
      ...(d2 ?? []),
    ];
    if (!orders.length || !steps?.length) return new Response(JSON.stringify({ ok: true, checked: 0 }), { status: 200 });

    const custName = new Map<string, string>();
    for (const p of plants ?? []) custName.set(String(p.code), String(p.customer_name || p.code));
    const stepsFor = (customer: string | null) => {
      const own = (steps ?? []).filter((s) => s.customer === customer);
      return own.length ? own : (steps ?? []).filter((s) => s.customer == null);
    };

    /* ⚠️ เฟสกลาง (ยืนยัน/เตรียม/โหลด) จะเตือนได้ก็ต่อเมื่อ "มีคนใช้จริง"
       ข้อมูลจริง 2026-08-24: customer_shipping_orders มีแค่ pending 434 / shipped 38
       — ไม่มีใบไหนอยู่สถานะกลางเลยสักใบ (ทีมกดจาก pending ไป "ส่งแล้ว" ตรงๆ)
       ⇒ ทุกใบที่ยัง pending ทริกครบทุกเฟส = 66–224 แจ้งเตือน/วัน เข้าห้องเดียวกับเรื่องที่ต้องอ่านจริง
         (และตั้งแต่ 21/8 ที่เปิด inapp_roles ให้หมวด logistic ก็ไปเด้งกระดิ่ง + Web Push ด้วย)
       → ถ้า 30 วันล่าสุด "ไม่มีใบไหนอยู่สถานะกลางเลย" = ยังไม่ได้ใช้ walkback → ข้ามเฟสกลาง
         เตือนเฉพาะเฟสสุดท้าย (ต้องส่งถึงลูกค้า) ซึ่งทีมทำจริง
       ⚠️ self-healing: วันไหนเริ่มกดยืนยัน/เตรียม/โหลด เฟสนั้นกลับมาเตือนเองทันที ไม่ต้องแก้โค้ด
       ⚠️ ห้ามข้ามเงียบ — คืนจำนวนที่ข้ามใน response เสมอ

       🔴 บทเรียน 2026-08-31 — เกณฑ์เดิม `.some()` = "มีสักใบอยู่สถานะกลาง" → ใบเดียวพลิกทั้งโรงงาน
         เกิดจริง: 24/8 (วันเดียวกับที่ deploy ตัวกันสแปมนี้) มีคนกด "โหลดขึ้นรถ" 2 ใบแล้วทิ้งค้าง
         → workflowLive = true ตั้งแต่วันแรก → ใบ pending อีก 736 ใบยิงครบทุกเฟส
         = 325–572 แจ้งเตือน/วัน (เด้งทุก ~30 นาที ทั้งวันทั้งคืน) ตัวกันสแปมตายสนิทโดยไม่มีใครรู้
       → เกณฑ์ใหม่ 2 ชั้น กัน "คลิกหลุด" ไม่ให้พลิกทั้งระบบ:
         ① นับ **รายเฟส** ไม่เหมาเป็นก้อนเดียว — ใบที่ไปถึงสถานะ S เป็นหลักฐานของเฟสที่ rank ≤ S เท่านั้น
         ② ต้องเป็น **ความเคลื่อนไหวล่าสุด** (≤ LIVE_WINDOW_DAYS) และ **≥ MIN_LIVE_ORDERS ใบ**
            → ใบค้างเก่าหมดอายุเอง ตัวกันสแปมกลับมาทำงานโดยไม่ต้องแก้อะไร
       ⚠️ ตั้งใจให้ under-alert ดีกว่า spam: ถ้าทีมเพิ่งเริ่มใช้แต่ยังไม่ถึงเกณฑ์ จะเตือนเฉพาะเฟสสุดท้าย
          ซึ่งยังจับ "ยังไม่ได้ส่ง" ได้ครบเหมือนเดิม — ไม่มีงานหลุดจากการข้ามเฟสกลาง */
    const MIN_LIVE_ORDERS = 3;   // 1–2 ใบ = คลิกหลุด/ลองกด ไม่ใช่การใช้งานจริง
    const LIVE_WINDOW_DAYS = 7;  // ต้องเป็นของใหม่ ใบค้างเก่าไม่นับเป็นหลักฐานว่า "ยังใช้อยู่"
    const since = addDays(work.y, work.mo, work.d, -30);
    const liveFrom = addDays(work.y, work.mo, work.d, -LIVE_WINDOW_DAYS);
    const liveFromStr = `${liveFrom.y}-${pad(liveFrom.mo)}-${pad(liveFrom.d)}`;
    const { data: recent } = await db.from('customer_shipping_orders')
      .select('status, due_date').gte('due_date', `${since.y}-${pad(since.mo)}-${pad(since.d)}`);
    // ระดับสถานะของ "ใบที่ยังอยู่กลางทางและยังใหม่พอ"
    const midRanks: number[] = [];
    for (const r of recent ?? []) {
      const s = String(r.status);
      if (s === 'pending' || s === 'shipped') continue;
      if (String(r.due_date ?? '') < liveFromStr) continue; // ใบค้างเก่า = ไม่ใช่หลักฐาน
      midRanks.push(STATUS_RANK[s] ?? 0);
    }
    const liveFor = (s: string) =>
      s === 'shipped' || midRanks.filter((r) => r >= (STATUS_RANK[s] ?? 99)).length >= MIN_LIVE_ORDERS;
    const workflowLive = midRanks.length >= MIN_LIVE_ORDERS; // ใช้รายงานใน response เท่านั้น
    let skippedUnused = 0;
    /* รายงานให้เห็นว่า "เฟสไหนถือว่าใช้จริง" — บั๊ก 24/8 ซ่อนอยู่ 7 วันเพราะ response
       บอกแค่ workflow_live: true/false ก้อนเดียว มองไม่ออกว่ามาจากใบ 2 ใบที่ค้าง */
    const diag = {
      mid_orders_recent: midRanks.length,
      min_live_orders: MIN_LIVE_ORDERS,
      live_window_days: LIVE_WINDOW_DAYS,
      live_phases: [...new Set((steps ?? []).map((s) => String(s.requires_status)))].filter(liveFor),
    };

    // เฟสที่หลุด deadline และยังไม่เคยแจ้ง
    const { data: seen } = await db.from('shipping_phase_alerts').select('order_id, step_id').in('order_id', orders.map((o) => o.id));
    const seenKeys = new Set((seen ?? []).map((a) => `${a.order_id}|${a.step_id}`));

    type Miss = { order: Record<string, unknown>; step: Record<string, unknown>; deadlineMs: number };
    const misses: Miss[] = [];
    for (const o of orders) {
      const shipMs = bkkMs(String(o.due_date), String(o.ship_time));
      for (const st of stepsFor(o.customer as string | null)) {
        const deadlineMs = shipMs - Number(st.offset_min) * 60000;
        if (nowMs < deadlineMs) continue;
        if (STATUS_RANK[String(o.status)] >= STATUS_RANK[String(st.requires_status)]) continue;
        if (seenKeys.has(`${o.id}|${st.id}`)) continue;
        if (!liveFor(String(st.requires_status))) { skippedUnused++; continue; }
        misses.push({ order: o, step: st, deadlineMs });
      }
    }
    if (!misses.length) return new Response(JSON.stringify({ ok: true, checked: orders.length, missed: 0, workflow_live: workflowLive, skipped_unused_phases: skippedUnused, ...diag }), { status: 200 });

    /* mark ก่อนส่ง — ยิงครั้งเดียวต่อ (รอบ, เฟส) แม้ scan ซ้อน
       ⚠️⚠️ แต่ mark ก่อนส่ง + กลืน error ตอนส่ง = **เงียบถาวร** (แก้ 2026-08-26)
       PK คือ (order_id, step_id) → ถ้า Telegram/send-notification ล่มตอนนั้น แถว mark ยังอยู่
       ⇒ รอบส่งนั้นจะไม่มีวันถูกแจ้งอีกเลย และ response ยังตอบ ok:true = ไม่มีใครรู้
       (บั๊ก class เดียวกับ pm-plan-reminder ที่ dedup ด้วยธงที่ตั้งเฉพาะตอน POST สำเร็จ)
       กติกา: mark ก่อน (กัน scan ซ้อนยิงซ้ำ) แต่ **ส่งพลาดต้องถอน mark คืน** ให้รอบหน้าลองใหม่
       ถอนแบบเจาะจงด้วย `notified_at = runStamp` — แถวที่เคย mark ไว้รอบก่อนมี stamp คนละค่า
       จึงไม่โดนลบไปด้วย (PK ไม่มี surrogate id ให้ลบทีละคู่ในคำสั่งเดียว) */
    const runStamp = new Date().toISOString();
    const { error: insErr } = await db.from('shipping_phase_alerts').upsert(
      misses.map((m) => ({ order_id: m.order.id, step_id: m.step.id, notified_at: runStamp })),
      { onConflict: 'order_id,step_id', ignoreDuplicates: true },
    );
    if (insErr) throw insErr;

    // จัดกลุ่มตามเฟส แล้วส่งข้อความเดียว
    const byStep = new Map<string, { step: Record<string, unknown>; items: Miss[] }>();
    for (const m of misses) {
      const k = String(m.step.id);
      if (!byStep.has(k)) byStep.set(k, { step: m.step, items: [] });
      byStep.get(k)!.items.push(m);
    }
    const bkkTime = (ms: number) => {
      const d = new Date(ms + 7 * 3600000);
      return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    };
    const groups = [...byStep.values()]
      .sort((a, b) => Number(a.step.step_no) - Number(b.step.step_no))
      .map((g) => ({
        step_name: g.step.name,
        offset_min: g.step.offset_min,
        count: g.items.length,
        items: g.items.map((m) => ({
          ship_time: String(m.order.ship_time).slice(0, 5),
          deadline: bkkTime(m.deadlineMs),
          customer: custName.get(String(m.order.customer)) || m.order.customer || '-',
          mat_no: m.order.mat_no,
          qty: m.order.qty,
          status_label: STATUS_LABEL[String(m.order.status)] || m.order.status,
        })),
      }));

    let notifyErr: string | null = null;
    try {
      const res = await fetch(NOTIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${NOTIFY_KEY}`, apikey: NOTIFY_KEY },
        body: JSON.stringify({ event: 'shipping_phase_alert', alert: { work_date: workDate, total: misses.length, groups } }),
      });
      if (!res.ok) notifyErr = `HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`;
    } catch (e) {
      notifyErr = String(e);
    }

    // ส่งไม่สำเร็จ → ถอน mark ของรอบนี้ ให้ scan รอบถัดไปแจ้งซ้ำได้ (ห้ามเงียบถาวร)
    if (notifyErr) {
      console.error('[shipping-phase-scan] notify failed, rolling back marks:', notifyErr);
      const { error: rbErr } = await db.from('shipping_phase_alerts').delete().eq('notified_at', runStamp);
      if (rbErr) console.error('[shipping-phase-scan] rollback failed — เฟสเหล่านี้จะไม่ถูกแจ้งอีก:', rbErr);
      return new Response(JSON.stringify({
        ok: false, notify_error: notifyErr, rolled_back: !rbErr,
        checked: orders.length, missed: misses.length, workflow_live: workflowLive, skipped_unused_phases: skippedUnused, ...diag,
      }), { status: 502 });
    }

    return new Response(JSON.stringify({ ok: true, checked: orders.length, missed: misses.length, workflow_live: workflowLive, skipped_unused_phases: skippedUnused, ...diag }), { status: 200 });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
}));
