// 📈🔔 spc-equip-scan — สรุป SPC อุปกรณ์หลุดการควบคุม วันละครั้ง (DR · 2026-12-11 · คำสั่ง user "ทำแจ้งเตือน SPC หลุดการควบคุมด้วย")
// user เลือก: สรุปวันละครั้ง · หลุด = เกินเส้น UCL/LCL (X หรือ R/MR) หรือเกาะข้างเดียว ≥7 จุด · ยังไม่ครบ 20 จุด = ไม่เตือน ·
//             ผู้รับ QA + supervisor ของส่วนงานไลน์ (notification_rules `equip_spc_ooc` · ในแอป · ตั้งที่ /notification-config)
// cron `spc-equip-scan` 08:35 ไทย (01:35 UTC) ทุกวัน · สูตร = สำเนาต้นฉบับ src/utils/spcCalc.js + equipSpc.js (spcRun.js · ด่าน equipSpcScanParity)
// 📄 docs/modules/equipment-spc.md §แจ้งเตือนหลุดการควบคุม
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { equipSpc, readingsOf, spcOocOn, spcOocReasons } from './spcRun.js';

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
const EVENT_URL = (Deno.env.get('MAIN_URL') || 'https://ewhdfqwfwofivojtsizn.supabase.co') + '/functions/v1/send-event-notification';
const NOTIFY_KEY = Deno.env.get('MAIN_ANON_KEY') || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV3aGRmcXdmd29maXZvanRzaXpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODA5NjYsImV4cCI6MjA5MjQ1Njk2Nn0.mGrLjRFmtNtpyAu3aBduKqixyb3AjQDCid06qpBzrxw';

/** เวลา (ISO) → ช่อง AM ตามเวลาไทย (สำเนา `amSlotOf` · src/lib/amMonthly.js — กะเช้า 08:00–19:59) */
function amSlotOf(ts: string): { workDate: string; shift: string } | null {
  const ms = Date.parse(ts);
  if (!Number.isFinite(ms)) return null;
  const t = new Date(ms + 7 * 3600000);
  const h = t.getUTCHours();
  const shift = h >= 8 && h < 20 ? 'day' : 'night';
  if (h < 8) t.setUTCDate(t.getUTCDate() - 1);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return { workDate: `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())}`, shift };
}

/* สรุปรายวัน
   user เลือก: สรุปวันละครั้ง · หลุด = เกินเส้น UCL/LCL (X หรือ R/MR) หรือเกาะข้างเดียว ≥7 จุด · ผู้รับ QA + supervisor ส่วนงานไลน์
   · cron 08:35 (ไทย) = สรุปวันทำงาน "เมื่อวาน" (เช้า+ดึก) · ก่อน 08:30 ไม่ทำ (กะดึกของเมื่อวานยังไม่จบ) · ข้อตัวเลขที่เปิด SPC และมีค่าเมื่อวาน
   · ตัดสินด้วยข้อมูลย้อน 180 วัน (ชุดเดียวกับจอ `loadSpcSeries`) · ยังไม่ครบ 20 จุด = ไม่ตัดสิน ไม่เตือน
   · ไลน์ละ 1 แจ้งเตือน (event `equip_spc_ooc` · ในแอป) · กันซ้ำ `pm_daily_alerts` color 'spc' (shift='day' · work_date = เมื่อวาน)
     + แถวปิดรอบ line_name '__spc_scan__' (เรียกซ้ำในวันเดียวกัน = ไม่คิดซ้ำ) · ส่งไม่สำเร็จ = ไม่ปิดรอบ (เรียกซ้ำได้)
   · อ่านไม่ได้ = ไม่เตือน + คืน error 502 (ไม่รู้ ≠ ไม่หลุด) */
const SPC_MARK = '__spc_scan__';
async function pageAll<T>(mk: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await mk(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}
async function spcDailyDigest(): Promise<{ ran: boolean; sent: number; failed: number; ooc: number; error: string | null }> {
  const res = { ran: false, sent: 0, failed: 0, ooc: 0, error: null as string | null };
  const nowTh = new Date(Date.now() + 7 * 3600000);
  const hm = nowTh.getUTCHours() * 60 + nowTh.getUTCMinutes();
  if (hm < 8 * 60 + 30) return res;                                    // 00:00–08:29 ไทย = กะดึกของเมื่อวานยังไม่จบ
  const today = `${nowTh.getUTCFullYear()}-${String(nowTh.getUTCMonth() + 1).padStart(2, '0')}-${String(nowTh.getUTCDate()).padStart(2, '0')}`;
  const yd = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10) - 1));
  const Y = `${yd.getUTCFullYear()}-${String(yd.getUTCMonth() + 1).padStart(2, '0')}-${String(yd.getUTCDate()).padStart(2, '0')}`;
  try {
    const { data: marks, error: eM } = await db.from('pm_daily_alerts').select('line_name')
      .eq('work_date', Y).eq('shift', 'day').eq('color', 'spc');
    if (eM) throw new Error('อ่านประวัติสรุป SPC ไม่สำเร็จ: ' + eM.message);
    const done = new Set((marks ?? []).map(m => m.line_name));
    if (done.has(SPC_MARK)) return res;
    res.ran = true;
    // ① ข้อตัวเลขที่เปิด SPC และมีค่าในวันทำงานเมื่อวาน (08:00 เมื่อวาน → 08:00 วันนี้ · ไทย)
    const dayRows = await pageAll((a, b) => db.from('inspection_results')
      .select('checkpoint_id, jig_checkpoints!inner(type, spc_enabled), inspections!inner(inspected_at)')
      .in('jig_checkpoints.type', ['variable', 'measure']).eq('jig_checkpoints.spc_enabled', true)
      .gte('inspections.inspected_at', `${Y}T08:00:00+07:00`).lt('inspections.inspected_at', `${today}T08:00:00+07:00`)
      .order('id').range(a, b));
    const cpIds = [...new Set(dayRows.map(r => r.checkpoint_id))];
    const hits: Record<string, string[]> = {};                         // line → ข้อความรายข้อ
    if (cpIds.length) {
      const since = new Date(Date.now() - 180 * 86400e3).toISOString();
      const cps: { id: string; name: string; type: string; unit: string | null; lsl: number | null; usl: number | null; jig_id: string }[] = [];
      for (let i = 0; i < cpIds.length; i += 150) {
        const { data, error } = await db.from('jig_checkpoints').select('id, name, type, unit, lsl, usl, jig_id').in('id', cpIds.slice(i, i + 150));
        if (error) throw new Error('อ่านข้อตรวจไม่สำเร็จ: ' + error.message);
        cps.push(...(data ?? []));
      }
      const jigIds = [...new Set(cps.map(c => c.jig_id).filter(Boolean))];
      const jigById: Record<string, { name: string; machine_no: string | null; line_name: string | null }> = {};
      for (let i = 0; i < jigIds.length; i += 150) {
        const { data, error } = await db.from('jigs').select('id, name, machine_no, line_name').in('id', jigIds.slice(i, i + 150));
        if (error) throw new Error('อ่านทะเบียนอุปกรณ์ไม่สำเร็จ: ' + error.message);
        for (const j of data ?? []) jigById[j.id] = j;
      }
      // ค่าย้อน 180 วันของทุกข้อ — ทีละ 100 ข้อ + แบ่งหน้า (ไม่ยิงรายข้อ)
      const rawByCp: Record<string, { value_1: unknown; value_2: unknown; value_3: unknown; value_numeric: unknown; inspections?: { inspected_at?: string } }[]> = {};
      for (let i = 0; i < cpIds.length; i += 100) {
        const part = await pageAll((a, b) => db.from('inspection_results')
          .select('id, checkpoint_id, value_1, value_2, value_3, value_numeric, inspections!inner(inspected_at)')
          .in('checkpoint_id', cpIds.slice(i, i + 100)).gte('inspections.inspected_at', since).order('id').range(a, b));
        for (const x of part) (rawByCp[(x as { checkpoint_id: string }).checkpoint_id] ||= []).push(x);
      }
      for (const cp of cps) {
        const raw = rawByCp[cp.id] ?? [];
        const rows = raw
          .map(x => ({ at: (x as { inspections?: { inspected_at?: string } }).inspections?.inspected_at, readings: readingsOf(cp, x) }))
          .filter(x => x.at && x.readings.length)
          .sort((p, q) => String(p.at).localeCompare(String(q.at)))
          .map(x => ({ ...x, work_date: amSlotOf(x.at as string)?.workDate || String(x.at).slice(0, 10) }));
        const bad = spcOocOn(equipSpc(cp, rows), Y);
        if (!bad.length) continue;
        res.ooc++;
        const j = jigById[cp.jig_id];
        const line = j?.line_name || '—';
        const why = [...new Set(bad.flatMap(p => spcOocReasons(p)))].join(', ');
        (hits[line] ||= []).push(`${j?.machine_no ? `${j.machine_no} · ` : ''}${j?.name ?? ''} — ${cp.name}${cp.unit ? ` (${cp.unit})` : ''}: ${why}`);
      }
    }
    for (const [line, items] of Object.entries(hits)) {
      if (done.has(line)) continue;
      let ok = false;
      try {
        const r = await fetch(EVENT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${NOTIFY_KEY}`, 'apikey': NOTIFY_KEY },
          body: JSON.stringify({ event: 'equip_spc_ooc', line_name: line === '—' ? null : line, type: 'error', link: '/pm?tab=spc',
            lines: [`ไลน์ ${line} · วันทำงาน ${Y} · ${items.length} ข้อหลุดการควบคุม`, ...items.slice(0, 15), ...(items.length > 15 ? [`และอีก ${items.length - 15} ข้อ`] : [])] }),
        });
        ok = r.ok;
        if (!ok) console.error('equip_spc_ooc notify failed', r.status, await r.text().catch(() => ''));
      } catch (e) { console.error('equip_spc_ooc notify threw', String(e)); }
      if (!ok) { res.failed++; continue; }
      const { error: eI } = await db.from('pm_daily_alerts').insert({ line_name: line, work_date: Y, shift: 'day', color: 'spc' });
      if (eI) console.error('equip_spc_ooc mark failed', line, eI.message);
      res.sent++;
    }
    if (!res.failed) {
      const { error: eI } = await db.from('pm_daily_alerts').insert({ line_name: SPC_MARK, work_date: Y, shift: 'day', color: 'spc' });
      if (eI) console.error('equip_spc_ooc close-mark failed', eI.message);
    }
  } catch (e) { res.error = String((e as Error)?.message || e); console.error('equip_spc_ooc', res.error); }
  return res;
}

Deno.serve(grpScan(async () => {
  const spc = await spcDailyDigest();
  return new Response(JSON.stringify({ ok: !spc.error && !spc.failed, ...spc }), {
    status: spc.error || spc.failed ? 502 : 200, headers: { 'Content-Type': 'application/json' },
  });
}));
