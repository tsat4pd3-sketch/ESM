// ══ sync-station-output — สรุปยอดผลิต/เหตุการณ์ราย ไลน์×วัน×กะ จาก DR มาเก็บฝั่ง Main ══
//
// ทำไมต้อง copy: attendance (ใครอยู่สถานีไหน) อยู่ Main · ยอดผลิต/ของเสีย/เครื่องหยุด อยู่ DR
// join ข้าม project ใน SQL ไม่ได้ ⇒ job EXP farm จะรันเป็น SQL เดียวจบไม่ได้ถ้าไม่ sync มาก่อน
// เก็บเฉพาะ "สรุปรายกะ" ไม่ใช่แถวดิบ (ไลน์ ~40 × 2 กะ × 365 วัน ≈ 29k แถว/ปี — เล็กมาก)
//
// ⚠️ deploy ด้วย verify_jwt=false (เหมือน qa-fme-scan / pm-daily-scan) — cron เรียกผ่าน pg_net
//    ที่ไม่มี Authorization header · MCP deploy tool default verify_jwt=true ต้องส่ง false ทุกครั้ง
// ⚠️ ต้องมี secret DR_URL / DR_ANON_KEY ที่ Main project (Edge Functions → Secrets) — ตัวเดียวกับ qa-fme-scan
// cron: migration 20260924_skill_exp_v2_engine_main.sql (ทุกวัน 08:10 ไทย = 01:10 UTC ก่อน farm 08:20)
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

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

// clean(): ตัดอักขระที่ใส่ใน HTTP header ไม่ได้ — เคยเกิดจริง 2026-08-19 คนก๊อป "ค่าที่ถูกปิดบัง"
// จากหน้าเว็บมาวาง ได้ตัว • (U+2022) มาทั้งพวง แล้ว fetch โยน "not a valid ByteString" ที่อ่านไม่ออก
const clean = (s: string) => s.replace(/[^\x20-\x7E]/g, '').trim();
const DR_URL = clean(Deno.env.get('DR_URL') || '').replace(/\/$/, '');
// 🔐 2026-12-17 แผนปิด anon บน DR: ตั้ง secret DR_SERVICE_ROLE_KEY แล้วใช้ตัวนั้นก่อน · ไม่ตั้ง = ใช้ DR_ANON_KEY ตามเดิม
const DR_KEY = clean(Deno.env.get('DR_SERVICE_ROLE_KEY') || Deno.env.get('DR_ANON_KEY') || '');

/* วันงานไทย (ตัด 08:00) — กฎเดียวกับ getWorkDate ทั้งระบบ ห้ามใช้ toISOString ตรงๆ */
function bangkok(d: Date) { return new Date(d.getTime() + 7 * 3600_000); }
function workDateOf(d: Date): string {
  const b = bangkok(d);
  if (b.getUTCHours() < 8) b.setUTCDate(b.getUTCDate() - 1);
  return b.toISOString().slice(0, 10);
}
function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// 🔴 ต้องแบ่งหน้าอ่านเสมอ — PostgREST มีเพดาน max-rows 1000 แถวที่ `limit=` ใน query string
//    **ชนะไม่ได้** และมัน "สำเร็จ" เงียบๆ (200 OK พร้อมข้อมูลไม่ครบ) · เจอจริงตอน backfill รอบแรก
//    2026-09-24: ได้ sessions = 1000 เป๊ะ ทั้งที่ช่วง 140 วันมีมากกว่านั้น → rollup ขาดหายแบบไม่มี error
const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

const PAGE = 1000;
async function dr(path: string): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const res = await fetch(`${DR_URL}/rest/v1/${path}`, {
      headers: {
        apikey: DR_KEY,
        Authorization: `Bearer ${DR_KEY}`,
        Range: `${from}-${from + PAGE - 1}`,
        'Range-Unit': 'items',
      },
    });
    if (!res.ok) throw new Error(`DR ${path} → ${res.status} ${await res.text()}`);
    const page = await res.json();
    out.push(...page);
    if (page.length < PAGE) return out;
    if (out.length > 500_000) throw new Error(`DR ${path}: เกิน 500k แถว — คิวรีกว้างเกินไป`);
  }
}

Deno.serve(grpScan(async (req) => {
  try {
    if (!DR_URL || !DR_KEY) {
      return new Response(JSON.stringify({ ok: false, error: 'missing DR_URL / DR_ANON_KEY secret' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } });
    }

    const url = new URL(req.url);
    let body: any = {};
    try { body = await req.json(); } catch { /* cron ส่ง {} — ไม่มี body ก็ได้ */ }

    // ย้อนหลังกี่วัน (default 3 — เผื่อกะที่ปิดใบย้อนหลัง/แก้ยอดทีหลัง · sync ทับได้ idempotent)
    const days = Math.max(1, Math.min(400, Number(body.days ?? url.searchParams.get('days') ?? 3)));
    const to = body.to ?? url.searchParams.get('to') ?? workDateOf(new Date());
    const from = addDays(to, -(days - 1));

    // 1) กะทั้งหมดในช่วง
    const sessions = await dr(
      `production_sessions?select=id,work_date,line_name,shift,qty_ok,qty_ng,ng_qty` +
      `&work_date=gte.${from}&work_date=lte.${to}`);

    if (!sessions.length) {
      return new Response(JSON.stringify({ ok: true, from, to, sessions: 0, rows: 0 }),
        { headers: { 'Content-Type': 'application/json' } });
    }

    // 2) รุ่นที่ผลิตในกะ + เหตุการณ์ผิดปกติ (เครื่องหยุด / ใบของเสีย) — ผูกด้วย session_id
    // 🔴 รุ่นต้องดึงจาก prod_orders.mat_no **ห้ามใช้ production_sessions.product_id**
    //    คอลัมน์นั้นเป็นคอลัมน์ร้าง = null ทั้งตาราง (วัด 2026-09-24: 0 จาก 1,318 แถว)
    //    ใบผลิตต่างหากที่ถือ mat — 1 กะมีได้หลายใบ/หลายรุ่น
    // 🔴 ทะเบียนสินค้า: CT = เวลาต่อ **1 จังหวะ (shot)** · `pair_mat_no` = งานคู่ ปั๊มทีเดียวได้ 2 ชิ้น
    //    ⇒ "จำนวนรอบที่มือทำ" (shots) ของงานคู่ = ชิ้น ÷ 2 — กฎเหล็ก "ชิ้น ≠ shot" ใน CLAUDE.md
    //    ถ้านับชิ้นเป็นรอบ สายปั๊มงานคู่จะสะสมประสบการณ์เร็วเป็น 2 เท่าของจริง
    type Prod = { ct: number | null; paired: boolean };
    const prodByMat = new Map<string, Prod>();
    for (const p of await dr('dr_products?select=mat_no,cycle_time_sec,pair_mat_no,is_active')) {
      if (!p.mat_no) continue;
      prodByMat.set(String(p.mat_no), {
        ct: Number(p.cycle_time_sec) > 0 ? Number(p.cycle_time_sec) : null,
        paired: !!p.pair_mat_no,
      });
    }

    const sessIds = sessions.map((s) => s.id);
    const dtBySess = new Map<string, number>();
    const dfBySess = new Map<string, number>();
    const matsBySess = new Map<string, Set<string>>();
    const ordersBySess = new Map<string, { mat: string; qty: number }[]>();
    for (let i = 0; i < sessIds.length; i += 100) {
      const chunk = sessIds.slice(i, i + 100);
      const [dts, dfs, ords] = await Promise.all([
        dr(`downtime_logs?select=session_id&session_id=in.(${chunk.join(',')})`),
        dr(`defect_logs?select=session_id&session_id=in.(${chunk.join(',')})`),
        dr(`prod_orders?select=session_id,mat_no,qty_ok&session_id=in.(${chunk.join(',')})`),
      ]);
      for (const d of dts) dtBySess.set(String(d.session_id), (dtBySess.get(String(d.session_id)) || 0) + 1);
      for (const d of dfs) dfBySess.set(String(d.session_id), (dfBySess.get(String(d.session_id)) || 0) + 1);
      for (const o of ords) {
        if (!o.mat_no) continue;
        const k = String(o.session_id);
        if (!matsBySess.has(k)) matsBySess.set(k, new Set());
        matsBySess.get(k)!.add(String(o.mat_no));
        if (!ordersBySess.has(k)) ordersBySess.set(k, []);
        ordersBySess.get(k)!.push({ mat: String(o.mat_no), qty: Number(o.qty_ok || 0) });
      }
    }

    // 3) ยุบเป็น ไลน์ × วัน × กะ
    type Agg = {
      work_date: string; line_name: string; shift: string;
      qty_ok: number; qty_ng: number; shots: number; cts: number[];
      n_downtime: number; n_defect_ev: number; parts: Set<string>;
    };
    const agg = new Map<string, Agg>();
    for (const s of sessions) {
      if (!s.line_name || !s.work_date) continue;
      const shift = String(s.shift || 'day');
      const key = `${s.work_date}|${s.line_name}|${shift}`;
      let a = agg.get(key);
      if (!a) {
        a = { work_date: s.work_date, line_name: String(s.line_name), shift,
              qty_ok: 0, qty_ng: 0, shots: 0, cts: [],
              n_downtime: 0, n_defect_ev: 0, parts: new Set() };
        agg.set(key, a);
      }
      a.qty_ok      += Number(s.qty_ok || 0);
      a.qty_ng      += Number(s.qty_ng ?? s.ng_qty ?? 0);
      a.n_downtime  += dtBySess.get(String(s.id)) || 0;
      a.n_defect_ev += dfBySess.get(String(s.id)) || 0;
      for (const mat of matsBySess.get(String(s.id)) ?? []) a.parts.add(mat);

      // shots = จำนวนจังหวะที่มือทำจริง (งานคู่ = ชิ้น ÷ 2) · CT ของรุ่นที่รันในกะนี้
      const ords = ordersBySess.get(String(s.id)) ?? [];
      for (const o of ords) {
        const pr = prodByMat.get(o.mat);
        a.shots += pr?.paired ? o.qty / 2 : o.qty;
        if (pr?.ct) a.cts.push(pr.ct);
      }
      // ⚠️ กะที่ไม่มีใบผลิตเลย (วัด 08/10: 82 จาก 1,424 กะ) — ไม่รู้ mat ⇒ ใช้ชิ้นเป็นรอบตรงๆ
      //    เป็นค่าประมาณแบบ "ไม่เกินจริงสำหรับงานเดี่ยว" (งานคู่จะเกิน 2 เท่า แต่ไม่มีทางรู้)
      if (!ords.length) a.shots += Number(s.qty_ok || 0);
    }

    const rows = [...agg.values()].map((a) => {
      const parts = [...a.parts].slice(0, 50);               // cap — กันแถวบวมถ้ากะนึงรันหลายสิบรุ่น
      return {
        work_date: a.work_date, line_name: a.line_name, shift: a.shift,
        qty_ok: a.qty_ok, qty_ng: a.qty_ng,
        shots: Math.round(a.shots),
        ct_sec: median(a.cts),
        n_parts: parts.length,
        n_changeover: Math.max(0, parts.length - 1),
        n_downtime: a.n_downtime, n_defect_ev: a.n_defect_ev,
        parts_seen: parts, synced_at: new Date().toISOString(),
      };
    });

    // upsert ทับได้ — ทับด้วยยอดล่าสุดเสมอ (กะที่แก้ยอดย้อนหลังจึงตามทัน)
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from('station_output_rollup')
        .upsert(rows.slice(i, i + 500), { onConflict: 'work_date,line_name,shift' });
      if (error) throw new Error(`upsert rollup: ${error.message}`);
    }

    return new Response(JSON.stringify({ ok: true, from, to, sessions: sessions.length, rows: rows.length }),
      { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('sync-station-output', e);
    return new Response(JSON.stringify({ ok: false, error: String(e?.message ?? e) }),
      { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
}));
