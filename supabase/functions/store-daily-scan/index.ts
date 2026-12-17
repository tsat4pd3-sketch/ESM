// Store abnormality scan — แจ้งเตือนฝั่ง Store/Logistic  (DR project · pg_cron)
//
// ที่มา (audit 2026-08-21): notification_rules ทั้งระบบ 30 event — ซ่อมบำรุง 14 · ผลิต 6
// แต่ logistic มีแค่ 4 และ **ทั้ง 4 เป็นเรื่องส่งลูกค้าล้วน**
// ฝั่ง Store (สต๊อกต่ำกว่า Min / ล้น / ใบสั่งซื้อค้าง / รอบส่งภายในเลยเวลา) **ไม่เคยมีใครถูกแจ้งเลย**
// หน้า /store-monitor ตรวจเจอครบ แต่ต้องเปิดหน้าดูเอง → คนไม่เปิด = ไม่มีใครรู้
//
// ⚠️ เงื่อนไขตรวจอยู่ในวิว `v_store_abnormal` ที่เดียว (หน้า /store-monitor อ่านตัวเดียวกัน)
//    ห้าม copy เงื่อนไขมาเขียนซ้ำในไฟล์นี้ — จะ drift ทันทีที่ใครแก้ฝั่งใดฝั่งหนึ่ง
//
// ส่งเข้า send-notification ฝั่ง Main (เจ้าของ bot token + การเลือกห้อง + สวิตช์เปิด/ปิด)
// เปิด/ปิด/เลือกห้อง/แก้ข้อความ/เลือก role ที่เข้ากระดิ่งในแอป → /notification-config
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

// ⚠️ แยกไฟล์จาก send-notification (กันไฟล์ 47KB พัง) แต่ route ผ่าน notification_rules ชุดเดียวกัน
//    precedent เดียวกับ send-mtn-notification
const NOTIFY_URL = (Deno.env.get('MAIN_URL') || 'https://ewhdfqwfwofivojtsizn.supabase.co') + '/functions/v1/send-store-notification';
const NOTIFY_KEY = Deno.env.get('MAIN_ANON_KEY') || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV3aGRmcXdmd29maXZvanRzaXpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODA5NjYsImV4cCI6MjA5MjQ1Njk2Nn0.mGrLjRFmtNtpyAu3aBduKqixyb3AjQDCid06qpBzrxw';

const pad = (n: number) => String(n).padStart(2, '0');
function workDateBangkok() {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false,
  }).formatToParts(new Date())) p[x.type] = x.value;
  let h = +p.hour; if (h === 24) h = 0;
  const d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day));
  if (h < 8) d.setUTCDate(d.getUTCDate() - 1);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// จัดกลุ่มตามเคส (A..E) แล้วส่งข้อความเดียว — ไม่ยิงทีละรายการ
// (บทเรียนจาก shipping_phase_alert ที่ยิง 592 ครั้งใน 4 วันจนไม่มีใครอ่าน)
// F = ไลน์ใช้ของแต่สโตร์ยังไม่ลงจ่ายเกิน 1 กะ (20/11 · v_line_issue_gaps) — ขึ้นก่อนเพราะต้องกดยืนยันที่สโตร์
const CODE_ORDER = ['F', 'C', 'D', 'A', 'E', 'B'];

Deno.serve(grpScan(async (req) => {
  try {
    const workDate = workDateBangkok();
    /* 20/11 — รอบเตือนกะดึก (cron store-gap-shift-scan 19:50) ส่ง body {"only":["F"]} = ส่งเฉพาะเคสที่ระบุ
       ไม่ส่ง/อ่านไม่ได้ = ทุกเคส (พฤติกรรมเดิมของรอบเช้า 07:50) */
    let only: string[] | null = null;
    try {
      const b = await req.json();
      if (Array.isArray(b?.only) && b.only.length) only = b.only.map(String);
    } catch { /* body ว่าง = ทุกเคส */ }
    const scoped = (q: any) => (only ? q.in('code', only) : q);

    /* 🔴 กับดักเพดาน 1000 แถว (แก้ 2026-08-26 · user เห็นแจ้งเตือน "พบ 1000 รายการ" เป๊ะๆ):
       เดิม `.select('*')` เฉยๆ → PostgREST ตัดที่ 1000 แถว → `rows.length` = 1000 พอดี
       ⇒ **ตัวเลขบนแจ้งเตือนเป็นเลขปลอม** (ของจริงอาจ 1,200 หรือ 5,000 ก็ได้) และแถวที่เกิน
         ถูกตัดทิ้งเงียบ = เคสรุนแรงอาจหลุดออกจากลิสต์ไปเลย
       กติกา: **จำนวนที่โชว์ต้องมาจาก head-count (ไม่ดึงแถว = ไม่ติดเพดาน) เสมอ**
              ส่วนตัวแถวค่อยดึงแบบแบ่งหน้า และถ้าดึงไม่ครบต้องบอกตรงๆ ห้ามเงียบ */
    const { count: exactTotal, error: cntErr } = await scoped(db.from('v_store_abnormal')
      .select('*', { count: 'exact', head: true }));
    if (cntErr) throw cntErr;
    if (!exactTotal) return new Response(JSON.stringify({ ok: true, findings: 0 }), { status: 200 });

    const PAGE = 1000, MAX_PAGES = 12;   // เพดาน 12,000 แถว — พอสำหรับงานรายวัน ไม่ระเบิด egress
    const rows: Record<string, unknown>[] = [];
    let page = 0;
    for (; page < MAX_PAGES; page++) {
      // ⚠️ `.range()` ต้องคู่กับ `.order()` ที่คงที่ — ไม่งั้นแถวหลุด/ซ้ำระหว่างหน้า
      //    เรียงรุนแรงก่อน เผื่อชนเพดาน จะได้ตัดตัวเบาทิ้ง ไม่ใช่ตัดตัวหนัก
      const { data, error } = await scoped(db.from('v_store_abnormal').select('*'))
        .order('sev', { ascending: false }).order('code').order('mat_no')
        .range(page * PAGE, (page + 1) * PAGE - 1);
      if (error) throw error;
      rows.push(...(data ?? []));
      if (!data || data.length < PAGE) break;
    }
    const truncated = rows.length < exactTotal;
    if (!rows.length) return new Response(JSON.stringify({ ok: true, findings: 0 }), { status: 200 });

    const byCode = new Map<string, { code: string; title: string; kind: string; items: Record<string, unknown>[] }>();
    for (const r of rows) {
      const k = String(r.code);
      if (!byCode.has(k)) byCode.set(k, { code: k, title: String(r.title), kind: String(r.kind), items: [] });
      byCode.get(k)!.items.push(r);
    }
    const groups = [...byCode.values()]
      .sort((a, b) => CODE_ORDER.indexOf(a.code) - CODE_ORDER.indexOf(b.code))
      .map((g) => ({
        code: g.code, title: g.title, kind: g.kind, count: g.items.length,
        // เรียงรุนแรงก่อน แล้วตัดที่ 8 รายการ — ตัวเต็มดูที่หน้า /store-monitor
        items: g.items
          .sort((a, b) => Number(b.sev) - Number(a.sev))
          .slice(0, 8)
          .map((r) => ({ line: r.line_name, mat: r.mat_no, part: r.part_name, detail: r.detail })),
      }));

    const shortage = rows.filter((r) => r.kind === 'shortage').length;
    const over = rows.filter((r) => r.kind === 'over').length;

    /* ⚠️ ส่งไม่สำเร็จต้องรายงาน ห้าม `.catch(() => {})` แล้วตอบ ok:true (แก้ 2026-08-26)
       เดิมกลืน error ทิ้ง → Telegram ล่ม / rule ถูกปิด / send-store-notification พัง
       = สรุปสโตร์รายวันหายไปเฉยๆ โดยไม่มีใครรู้ (cron log ก็ขึ้น succeeded)
       ตัวนี้เป็นสรุปรายวัน ไม่มีตาราง dedup ให้ถอน → รอบหน้าพรุ่งนี้แจ้งใหม่เองอยู่แล้ว
       จึงแค่ต้อง "ดังพอให้เห็นใน cron log + response" ไม่ต้อง retry */
    let notifyErr: string | null = null;
    try {
      const res = await fetch(NOTIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${NOTIFY_KEY}`, apikey: NOTIFY_KEY },
        // total = ของจริงจาก head-count · sampled/truncated = บอกว่าลิสต์ข้างล่างครบไหม
        body: JSON.stringify({ event: 'store_abnormal', alert: { work_date: workDate, total: exactTotal, sampled: rows.length, truncated, shortage, over, groups } }),
      });
      if (!res.ok) notifyErr = `HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`;
    } catch (e) {
      notifyErr = String(e);
    }
    if (notifyErr) {
      console.error('[store-daily-scan] notify failed:', notifyErr);
      return new Response(JSON.stringify({
        ok: false, notify_error: notifyErr,
        findings: exactTotal, sampled: rows.length, truncated, shortage, over,
      }), { status: 502 });
    }

    return new Response(JSON.stringify({ ok: true, findings: exactTotal, sampled: rows.length, truncated, shortage, over }), { status: 200 });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
}));
