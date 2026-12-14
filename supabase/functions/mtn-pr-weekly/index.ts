// 🛒 mtn-pr-weekly — สรุป "ใบ MO ที่ลูปจัดซื้อ (PR) ยังไม่จบ" รายสัปดาห์  (DR project · 2026-12-08)
//
// คำสั่ง user 08/12 (หลังเจอใบ O-MTN.2026/11-84 ที่กระดิ่งบอกให้อนุมัติแต่กดไม่ได้):
//   *"ตรวจใบอื่นด้วยว่ามีใบไหนติด loop pr แบบนี้อีก"* → วัดได้ 11 ใบ เก่าสุดค้าง 45 วัน
//   แล้ว user เลือกทางที่ 1 = **สรุปรายสัปดาห์ส่งหาหัวหน้าช่าง + จัดซื้อ**
//
// ทำไมต้องเป็น "สรุป" ไม่ใช่กระดิ่งรายใบ (วัดจริง 08/12):
//   กระดิ่งรายใบของ 11 ใบนี้ยิงไปแล้วทุกใบตั้งแต่ ต.ค. — **อ่าน 0 ทุกใบ ทุกเรื่อง**
//   ⇒ เพิ่มกระดิ่งรายใบอีกไม่ช่วย · สิ่งที่ยังไม่มีใครเห็นคือ **"ค้างมากี่วันแล้ว และกองอยู่ที่ใคร"**
//
// 🔴 เกณฑ์ "ลูป PR ยังไม่จบ" = เหตุบล็อก 2 แบบของ `moCloseGate()` (src/utils/moChase.js) เป๊ะ:
//     (ก) pr_open — มีใบขอซื้อที่ยังไม่รับของและยังไม่ยกเลิก
//     (ข) no_pr   — เส้นทางบังคับเปิด PR แต่ไม่มีใบที่ยังไม่ถูกยกเลิกเลย (ลูปที่ไม่เคยเริ่ม)
//   ⚠️ ค่าคงที่ 3 ชุดข้างล่างเป็น **สำเนาของกฎฝั่ง JS** (edge import จาก src/ ไม่ได้)
//      ⇒ ด่าน `mtn-pr-weekly-mirrors-js` (regressionGuards) เทียบ 3 ชุดนี้กับต้นฉบับทุกครั้งที่ build
//      แก้ฝั่งใดฝั่งหนึ่งแล้วไม่แก้อีกฝั่ง = build ไม่ผ่าน (กันกฎ 2 ชุด drift เงียบ)
//
// 🔴 ต่างจากด่านปิดใบตรงเดียว: **ที่นี่ไม่สนว่าใบถึงขั้นปิดหรือยัง** — ใบที่ยังซ่อมอยู่แต่ PR ค้าง
//    38 วันก็คือของที่ต้องไปตามเหมือนกัน (ด่านปิดใบสนเฉพาะตอนจะเซ็นปิด)
//
// ส่งผ่าน edge กลาง Main `send-event-notification` เรื่อง `mtn_pr_stuck_weekly`
//   ผู้รับตั้งที่ /notification-config (ห้าม hardcode) · ไม่มีใบค้าง = **ไม่ส่งอะไรเลย**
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

const NOTIFY_URL = (Deno.env.get('MAIN_URL') || 'https://ewhdfqwfwofivojtsizn.supabase.co') + '/functions/v1/send-event-notification';
const NOTIFY_KEY = Deno.env.get('MAIN_ANON_KEY') || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV3aGRmcXdmd29maXZvanRzaXpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODA5NjYsImV4cCI6MjA5MjQ1Njk2Nn0.mGrLjRFmtNtpyAu3aBduKqixyb3AjQDCid06qpBzrxw';

/* ── สำเนากฎฝั่ง JS (มีด่านเทียบ) ─────────────────────────────────────────── */
const MO_DONE = ['closed', 'rejected', 'transferred', 'cancelled'];      // mtnStepPerm.MO_DONE_STATUSES
const PR_CLOSED = ['received', 'cancelled'];                             // moChase.openPrRows (ตัดออก)
const NEEDS_PR_PATHS = ['inhouse_pr', 'outsource', 'blocked'];           // mtnPurchase.REPAIR_PATHS[].needsPr
/* 🔩 ฝั่ง "อะไหล่ติด Min" (09/12) — สำเนากฎ `mtnPurchase.isBelowMin` + `PR_OPEN_STATUSES`
   isBelowMin: `min_qty` ว่าง/≤0 = **ไม่ได้ตั้ง ⇒ ไม่นับว่าติด** (ไม่รู้ ≠ ขาด) · ตั้งแล้ว = `stock <= min`
   🔴 ฝั่งอะไหล่ใช้ **allowlist** `PR_OPEN` ให้ตรงกับ `openPrQtyByPart` (ซึ่งเรียก `isPrOpen`)
      ต่างจากฝั่ง MO ข้างบนที่ใช้ denylist `PR_CLOSED` โดยเจตนา — สถานะใหม่ที่ไม่รู้จักจะถูกนับว่า
      "ยังไม่มีใบ" = ขึ้นสรุปให้คนเห็น (fail-open ทางที่คนได้เห็น) ไม่ใช่หายเงียบ */
const PR_OPEN = ['requested', 'ordered'];                                // mtnPurchase.PR_OPEN_STATUSES

const DAY = 86400000;
const days = (iso: string | null, now: number) =>
  (iso ? Math.floor((now - new Date(iso).getTime()) / DAY) : null);

/* 4 ถัง = "ไปตามใคร" (เรียงตามคนที่ลงมือได้ก่อน) — ชื่อถังต้องบอกการกระทำ ไม่ใช่สถานะเฉยๆ */
const BUCKETS = [
  { key: 'no_pr',      icon: '⚠️', title: 'ยังไม่เปิดใบขอซื้อเลย',        who: 'ช่างเจ้าของใบ / แอดมินช่าง — เปิด PR หรือเปลี่ยนเส้นทางเป็น "ซ่อมเองได้"' },
  { key: 'wait_prno',  icon: '⏳', title: 'เปิดแล้ว แต่ยังไม่มีเลข PR',    who: 'แอดมินช่าง — คีย์เลข PR จาก SAP' },
  { key: 'wait_po',    icon: '🧾', title: 'มีเลข PR แล้ว แต่ยังไม่ได้สั่งซื้อ', who: 'จัดซื้อ — ออก PO' },
  { key: 'wait_goods', icon: '🚚', title: 'สั่งแล้ว รอของเข้า',            who: 'จัดซื้อ / ผู้ขาย — ตามของ' },
];

Deno.serve(grpScan(async () => {
  try {
    const now = Date.now();
    const [moRes, prRes, spRes, spPrRes] = await Promise.all([
      db.from('mtn_orders')
        .select('id, mo_no, status, line_name, machine_no, repair_path, report_at, mtn_dept')
        .not('status', 'in', `(${MO_DONE.join(',')})`).limit(2000),
      db.from('mtn_purchase_requests')
        .select('order_id, pr_no, po_no, status, requested_at').not('order_id', 'is', null).limit(5000),
      /* 🔩 ฝั่งอะไหล่: ของที่ตั้ง Min ไว้ + ใบขอซื้อที่ผูกอะไหล่ (คนละแกนกับใบที่ผูก MO) */
      db.from('mtn_spare_parts')
        .select('id, name, code, team, min_qty, stock_qty, is_active').limit(5000),
      db.from('mtn_purchase_requests')
        .select('part_id, status').not('part_id', 'is', null).limit(5000),
    ]);
    if (moRes.error) return new Response(JSON.stringify({ error: moRes.error.message }), { status: 500 });
    if (prRes.error) return new Response(JSON.stringify({ error: prRes.error.message }), { status: 500 });
    /* 🔴 อ่านฝั่งอะไหล่ไม่ได้ = **ห้ามเงียบและห้ามล้มทั้งสรุป** — ฝั่ง MO ยังมีค่า
       ⇒ ส่งสรุปฝั่ง MO ต่อ แล้วเขียนในข้อความว่าฝั่งอะไหล่ตรวจไม่ได้ */
    const spareErr = spRes.error?.message || spPrRes.error?.message || null;

    const prBy = new Map<string, any[]>();
    for (const p of prRes.data ?? []) {
      if (!prBy.has(p.order_id)) prBy.set(p.order_id, []);
      prBy.get(p.order_id)!.push(p);
    }

    const rows: any[] = [];
    for (const o of moRes.data ?? []) {
      const prs = prBy.get(o.id) ?? [];
      const open = prs.filter(p => !PR_CLOSED.includes(String(p.status)));
      const live = prs.filter(p => String(p.status) !== 'cancelled');
      let bucket: string | null = null;
      if (open.length) {
        /* มี PR ค้าง — แยกว่าค้างที่ "ขั้นไหนของลูป" ตามของที่กรอกจริง
           🔴 ขั้น ② จบที่ "เลข PO" ไม่ใช่เลข PR (กฎ prQueueStateOf · หน้างานยืนยัน 04/11) */
        const noNo = open.filter(p => !String(p.pr_no ?? '').trim()).length;
        const noPo = open.filter(p => String(p.pr_no ?? '').trim() && !String(p.po_no ?? '').trim()).length;
        bucket = noNo ? 'wait_prno' : (noPo ? 'wait_po' : 'wait_goods');
      } else if (NEEDS_PR_PATHS.includes(String(o.repair_path ?? '')) && !live.length) {
        bucket = 'no_pr';
      }
      if (!bucket) continue;
      /* ค้างกี่วัน = นับจากใบขอซื้อที่เก่าสุดถ้ามี · ไม่มีใบเลยก็นับจากวันแจ้งซ่อม */
      const since = open.length
        ? open.map(p => p.requested_at).filter(Boolean).sort()[0] ?? o.report_at
        : o.report_at;
      rows.push({
        bucket, mo_no: o.mo_no || '(ยังไม่ออกเลข)', line: o.line_name || '-',
        machine: o.machine_no || '', age: days(since, now),
        nos: [...new Set(open.map(p => String(p.pr_no ?? '').trim()).filter(Boolean))],
      });
    }

    /* ── 🔩 อะไหล่ที่ติด Min แต่ยังไม่มีใบขอซื้อเลย ───────────────────────────────
       นี่คือ "ลูปที่ไม่เคยเริ่ม" ของฝั่งอะไหล่ — คนละเรื่องกับใบ MO ข้างบน
       วัด 09/12: ติด Min 72 ตัว · มีใบขอซื้อค้างคลุมอยู่ 8 ตัว · **ยังไม่มีใบเลย 64 ตัว**
         (ในนั้น **ของหมดสต็อกแล้ว 14 ตัว**) · ใบที่ `source='spare_min'` = 0 ใบตลอดกาล
       🔴 นับเป็น "ตัว" ไม่ใช่ "ใบ" — ป้ายในข้อความต้องไม่เขียนว่า "ใบ" ปนกับฝั่ง MO */
    const openByPart = new Set<string>();
    for (const p of spPrRes.data ?? []) {
      if (PR_OPEN.includes(String(p.status))) openByPart.add(String(p.part_id));
    }
    const spare: any[] = [];
    for (const sp of spRes.data ?? []) {
      if (sp.is_active === false) continue;
      const min = Number(sp.min_qty);
      if (!Number.isFinite(min) || min <= 0) continue;          // ไม่ได้ตั้ง Min = ไม่นับ (ไม่รู้ ≠ ขาด)
      const stock = Number(sp.stock_qty) || 0;
      if (stock > min) continue;                                 // ยังไม่ติด Min
      if (openByPart.has(String(sp.id))) continue;               // มีใบขอซื้อค้างคลุมอยู่แล้ว
      spare.push({ name: sp.name || '(ไม่มีชื่อ)', code: sp.code || '', team: sp.team || '-', stock, min });
    }
    const spareOut = spare.filter(r => r.stock <= 0).length;     // หมดสต็อกแล้ว = ด่วนกว่า

    if (!rows.length && !spare.length && !spareErr) {
      return new Response(JSON.stringify({ stuck: 0, spare: 0, sent: false }), { headers: { 'Content-Type': 'application/json' } });
    }

    /* 🔴 ไม่รู้ว่าค้างกี่วัน (ไม่มีวันที่ให้นับ) = ยังต้องเห็น ห้ามตกหาย ⇒ ไปท้ายลิสต์ */
    const byAge = (a: any, b: any) => (b.age ?? -1) - (a.age ?? -1);
    const lines: string[] = [];
    let oldest = 0;
    for (const b of BUCKETS) {
      const list = rows.filter(r => r.bucket === b.key).sort(byAge);
      if (!list.length) continue;
      const top = list[0].age ?? 0;
      if (top > oldest) oldest = top;
      lines.push(`${b.icon} ${b.title} — ${list.length} ใบ`);
      lines.push(`   👉 ${b.who}`);
      for (const r of list.slice(0, 5)) {
        const age = r.age == null ? 'ไม่รู้ว่าค้างกี่วัน' : `ค้าง ${r.age} วัน`;
        lines.push(`   • ${r.mo_no} · ${r.line}${r.machine ? ` · ${r.machine}` : ''} — ${age}${r.nos.length ? ` · PR ${r.nos.join(', ')}` : ''}`);
      }
      if (list.length > 5) lines.push(`   • …อีก ${list.length - 5} ใบ (ดูทั้งหมดที่หน้าใบขอซื้อ)`);
    }
    if (rows.length) {
      lines.push('📋 รายการเต็ม: ซ่อมบำรุง › ใบแจ้งซ่อม (MO) — ใบที่ติดลูป PR จะขึ้นป้าย "🛒 รอลูปจัดซื้อ (PR)"');
    }

    /* 🔩 บล็อกอะไหล่ — แยกหัวข้อให้ชัดว่าเป็น "ตัว" ไม่ใช่ "ใบ" และบอกว่าใครลงมือ */
    if (spareErr) {
      lines.push('⚠️ ตรวจฝั่งอะไหล่ติด Min ไม่ได้รอบนี้ — ' + spareErr);
    } else if (spare.length) {
      lines.push('');
      lines.push(`🔩 อะไหล่ที่ต่ำกว่า Min แต่ยังไม่มีใบขอซื้อเลย — ${spare.length} รายการ${spareOut ? ` (หมดสต็อกแล้ว ${spareOut})` : ''}`);
      lines.push('   👉 แอดมินช่าง / หัวหน้าทีม — เปิด PR ที่ ทะเบียนอุปกรณ์ › คลังอะไหล่ (การ์ด "ใบขอซื้ออะไหล่ (PR)")');
      /* เรียง: ของหมดก่อน แล้วค่อยขาดมากที่สุด */
      const top = [...spare].sort((a, b) => (a.stock - b.stock) || (b.min - a.min)).slice(0, 5);
      for (const r of top) {
        lines.push(`   • ${r.name}${r.code ? ` · ${r.code}` : ''} · ทีม ${r.team} — คงเหลือ ${r.stock} / Min ${r.min}`);
      }
      if (spare.length > 5) lines.push(`   • …อีก ${spare.length - 5} รายการ`);
    }

    const res = await fetch(NOTIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: NOTIFY_KEY, Authorization: `Bearer ${NOTIFY_KEY}` },
      body: JSON.stringify({
        event: 'mtn_pr_stuck_weekly',
        /* 🔴 หัวเรื่องต้องตรงกับสิ่งที่มีจริง — มีแต่ฝั่งอะไหล่ ห้ามขึ้นว่า "ใบ MO 0 ใบ" */
        title: rows.length
          ? `🛒 ใบ MO ที่ลูปจัดซื้อยังไม่จบ ${rows.length} ใบ — เก่าสุดค้าง ${oldest} วัน${spare.length ? ` · อะไหล่ติด Min ไม่มีใบขอซื้อ ${spare.length} รายการ` : ''}`
          : `🔩 อะไหล่ติด Min แต่ยังไม่มีใบขอซื้อ ${spare.length} รายการ${spareOut ? ` (หมดสต็อกแล้ว ${spareOut})` : ''}`,
        type: (oldest >= 30 || spareOut > 0) ? 'error' : 'info',
        link: '/mtn-repair?pr=waiting',
        lines,
        vars: { stuck: String(rows.length), oldest_days: String(oldest),
                spare_below_min: String(spare.length), spare_out_of_stock: String(spareOut) },
      }),
    }).catch((e) => ({ ok: false, statusText: String(e) } as Response));

    return new Response(JSON.stringify({
      stuck: rows.length, oldest, spare: spare.length, spare_out: spareOut, spare_error: spareErr,
      sent: !!(res as Response).ok,
      error: (res as Response).ok ? null : `${(res as any).status ?? ''} ${(res as any).statusText ?? ''}`,
    }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500 });
  }
}));
