/* 📡 ingest-energy — รับค่ามิเตอร์ที่ MQTT bridge สรุปมาแล้ว → เขียนลง energy_live
   Project: DR · verify_jwt = false (bridge ไม่มี JWT — ใช้ shared secret แทน)

   ✅ deploy แล้ว 2026-11-09 (verify_jwt=false) · ⚠️ ต้องตั้ง secret INGEST_SECRET ก่อนถึงจะมีข้อมูลเข้าระบบ
      (ยังไม่ตั้ง = header ไม่มีทางตรง = ตอบ 401 ทุก request · ปิดประตูไว้ ไม่เขียน DB)
      deploy: supabase functions deploy ingest-energy --no-verify-jwt
      secrets: INGEST_SECRET (ต้องตรงกับฝั่ง bridge) · SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY

   สายงาน: MQTT → bridge (สรุป 15 นาที) → ที่นี่ → energy_live / energy_topic_unmapped
   v13 (2026-12-07 · คำสั่ง user "ทำให้เลือกได้ในหน้า topic"): topic ที่ผูก field='sensor' (energy_meter_topics.sensor_kind/sensor_point)
     → sensor_readings ทางเดียวกับ body.sensors (writeSensors) · ไม่เข้า energy_live/energy_readings · ไม่เป็น "พี่น้อง" ของค่ารายเฟส
   v12 (2026-11-27 · คำสั่ง user "เพิ่มชนิดไม่ควร hardcode"): + body.sensors [{ kind, point, value, at }] → sensor_readings
     ชนิดที่เพิ่มเองในหน้า /integrations (integration_kinds · is_builtin=false) · เก็บรายนาที 7 วัน (สรุปรายวัน sensor_daily = trigger)
     ชนิดไม่รู้จัก/เป็นชนิดในตัว = ข้าม + นับบอกผู้ส่ง (sensors_skipped) ห้ามทิ้งเงียบ · ค่าอ่านไม่ออก = ข้าม ห้ามบีบเป็น 0
   v11 (2026-11-27 · คำสั่ง user "ทำทุกข้อ"): แรงดันรายเฟส v1-v3 เข้าประวัติรายนาทีด้วย (energy_readings.v1-v3 · กราฟแยก 3 เฟส)
     · กระแสรายเฟส a1-a3 ยังเก็บแค่ค่าล่าสุด (ยังไม่มีจอใช้ — ห้ามเก็บเผื่อ)
   v10 (2026-11-23 · คำสั่ง user "ล่าสุด + เก็บค่าสูงสุดแยก"): kW/A ที่โชว์ = **ค่าล่าสุด** (`last` · ตรงจอ Node-RED)
     · `max` ของรอบ (โหลดกระชาก) → energy_readings.kw_max / a_max (peak รายวันใช้ coalesce(kw_max, kw) — trigger)
     · ไม่ส่ง `last` มา = ใช้ `max` แทนเหมือนเดิม · ไม่ส่ง `max` = kw_max ว่าง = พฤติกรรมเดิม
   v9 (2026-11-20): + ค่ารายเฟส v1-v3 / a1-a3 (แผง 3 เฟสหน้ารายตู้) — **ไม่ต้องผูก topic ใหม่**: topic `<src>/<ตู้>/v1`
     ที่ยังไม่ได้ผูก แต่ "พี่น้อง" `<src>/<ตู้>/*` ผูกแล้ว ⇒ ใช้ตู้เดียวกันอัตโนมัติ · เก็บค่าล่าสุดใน energy_live เท่านั้น
     (ไม่เข้า energy_readings = ตารางไม่โต) · ไม่มีพี่น้องผูก = ยังเข้า energy_topic_unmapped เหมือนเดิม
   v8 (2026-11-13): + body.live (สถานะสดต่อเครื่อง → machine_live_state) · STATE_MAP + UNPLANNED
   v6 (2026-11-11): + body.states (ช่วงหยุดของเครื่อง → machine_state_events) + body.pieces (ชิ้นต่อนาที → machine_counters)
     ข้อมูลจากเครื่อง "เฟสเดินคู่" — ยังไม่เข้าสูตร OEE · ต้องระบุต้นทางได้ (source id) ไม่งั้นข้าม · เก็บ 90 วัน
   v5 (2026-11-11): ศูนย์เชื่อมต่อ — รู้ว่า "ใครส่ง" (integration_sources · 📄 docs/modules/integration-hub.md)
     · header `x-source-key` = รหัสลับของต้นทางนั้น (เทียบ sha256 กับ key_hash)
     · header `x-ingest-secret` = secret กลางเดิม ⇒ ผูกกับต้นทาง legacy (`x-source` = code · ไม่ส่ง = 'dieshop')
       ⇒ Node-RED ตัวเดิมไม่ต้องแก้อะไร
     · ต้นทางถูกพัก = 423 ไม่เขียน · ทุกครั้งนับลง integration_hourly ผ่าน fn_integration_tick (นับล้ม = ไม่ทำให้การรับล้ม)
   v4 (2026-11-10): + body.limits — ลิมิตจากโหนด SMART ENERGY HUB (MACHINES[].kwLimit/aLimit) ⇒ energy_live_meters
     Node-RED = เจ้าของลิมิต · เขียนเฉพาะแถวที่มีอยู่แล้ว + ค่าต่างจริง (ไม่สร้างมิเตอร์ใหม่ · ไม่เขียนทุกนาที)
   v3 (2026-11-10): + body.events (energy_event → energy_events · เก็บ 30 วัน) + body.daily (energy_day → เติม energy_daily วันที่ของเราไม่ครบ)
   v2 (2026-11-09): + ประวัติรายนาที energy_readings (trigger สรุปลง energy_daily) + field v/a
     ตัวส่งจริงตัวแรก = Node-RED Die Shop ยิงทุก 1 นาที
     ⚠️ ทุก field ของเครื่องเดียวกันต้องมาใน POST เดียวกัน — แถวรายนาทีตัวแรกชนะ (ซ้ำ = ข้าม)
        แยกส่ง kw กับ kwh คนละ POST ในนาทีเดียวกัน = ตัวหลังหายจากประวัติ (ค่าล่าสุดยังเข้า)
   แบบเต็ม: docs/ENERGY_MONITORING_DESIGN.md §14 · ตัวอย่าง bridge: docs/mqtt-bridge-example.js */
import { createClient } from 'jsr:@supabase/supabase-js@2';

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

const UNIT: Record<string, string> = { kw: 'kW', kwh_total: 'kWh', v: 'V', a: 'A' };
/** ค่าที่เก็บเป็นประวัติรายนาที (energy_readings) — ต้องตรงกับคอลัมน์ของตาราง */
const HIST_FIELDS = ['kw', 'kwh_total', 'v', 'a', 'v1', 'v2', 'v3'];   // v11: + แรงดันรายเฟส (กราฟ 3 เฟสหน้าประวัติ)
/** ค่ารายเฟส (ค่าล่าสุดอย่างเดียว ไม่เก็บประวัติ) — ตู้ตามพี่น้องที่ผูก topic แล้ว */
const PHASE_FIELDS = ['v1', 'v2', 'v3', 'a1', 'a2', 'a3'];
/** เก็บประวัติรายนาทีไว้กี่วัน (ยอดระยะยาวอยู่ energy_daily ที่ trigger สรุปไว้แล้ว) */
const READINGS_KEEP_DAYS = 7;
/** เก็บเหตุการณ์ไว้กี่วัน (ต้นทางเกิดหลายพันแถว/วัน) */
const EVENTS_KEEP_DAYS = 30;
const num = (v: unknown): number | null => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
/** เวลาไทยไม่มีโซนจาก MySQL ('YYYY-MM-DD HH:MM:SS') → ISO · มีโซนอยู่แล้ว = ใช้ตามนั้น · อ่านไม่ออก = null */
function bkk(v: unknown): string | null {
  if (v == null || v === '') return null;
  const s = String(v).trim().replace(' ', 'T');
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}+07:00`);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
/** 'YYYY-MM-DD' วันตามปฏิทินไทย */
const bkkToday = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** แกะค่าจาก payload JSON ตาม json_path แบบง่าย ('$.data.activePower') — รองรับ index array ด้วย */
function pick(obj: unknown, jsonPath: string | null): unknown {
  if (!jsonPath) return obj;
  let cur: any = obj;
  for (const seg of jsonPath.replace(/^\$\.?/, '').split('.')) {
    if (cur == null || seg === '') break;
    const m = seg.match(/^(.+?)\[(\d+)\]$/);
    cur = m ? cur?.[m[1]]?.[Number(m[2])] : cur?.[seg];
  }
  return cur;
}

async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** ระบุต้นทางจาก header — null = ไม่ผ่าน (401) · { id: null } = secret กลางถูกแต่ยังไม่มีแถว legacy (รับแบบเดิม ไม่นับ) */
async function identify(sb: any, req: Request): Promise<{ id: string | null; paused: boolean; plant?: string } | null> {
  const key = (req.headers.get('x-source-key') || '').trim();
  if (key) {
    // 🏭 GRP_MODE: ต้นทางรู้โรงงานของตัวเอง (คอลัมน์ plant_node_id มีเฉพาะฐาน INET — Supabase ไม่ขอ)
    const { data } = await sb.from('integration_sources').select(GRP_MODE ? 'id, is_paused, plant_node_id' : 'id, is_paused')
      .eq('key_hash', await sha256Hex(key)).maybeSingle();
    return data ? { id: data.id, paused: !!data.is_paused, plant: data.plant_node_id } : null;
  }
  const secret = Deno.env.get('INGEST_SECRET');
  if (!secret || req.headers.get('x-ingest-secret') !== secret) return null;
  const code = (req.headers.get('x-source') || 'dieshop').trim();
  let q = sb.from('integration_sources').select('id, is_paused').eq('code', code).eq('legacy_secret', true);
  if (GRP_MODE) q = q.eq('plant_node_id', GRP_LEGACY);   // 🏭 secret กลาง = Node-RED ของโรงงานเดิม
  const { data } = await q.maybeSingle();
  return data ? { id: data.id, paused: !!data.is_paused, plant: GRP_LEGACY } : { id: null, paused: false, plant: GRP_LEGACY };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const src = await identify(sb, req);
  if (!src) return json({ error: 'unauthorized' }, 401);
  // 🏭 GRP_MODE: ทุกคำขอที่เหลือของรอบนี้ = โรงงานของต้นทาง (อ่านกรอง · เขียนลงโรงงานนั้น · on_conflict รายโรงงาน — บล็อกหัวไฟล์)
  if (GRP_MODE) {
    if (!src.plant || !GRP_UUID.test(src.plant)) return json({ error: 'GRP_MODE: ไม่รู้โรงงานของต้นทาง (ตั้ง GRP_LEGACY_PLANT?)' }, 500);
    return grpAls!.run(src.plant, () => receive(sb, req, src));
  }
  return receive(sb, req, src);
});

// deno-lint-ignore no-explicit-any
async function receive(sb: any, req: Request, src: { id: string | null; paused: boolean }): Promise<Response> {
  const tick = async (ok: boolean, saved: number, error: string | null, result: unknown) => {
    if (!src.id) return;
    const { error: e } = await sb.rpc('fn_integration_tick',
      { p_source: src.id, p_ok: ok, p_saved: saved, p_error: error, p_result: result });
    if (e) console.error('[ingest-energy] tick', e.message);   // นับไม่ได้ ≠ รับไม่ได้ — ห้ามทำให้การรับล้ม
  };
  if (src.paused) { await tick(false, 0, 'ต้นทางถูกพักการรับ', null); return json({ error: 'source paused' }, 423); }

  let res: Response;
  try { res = await handle(sb, req, src.id); } catch (e) { res = json({ ok: false, error: String((e as Error)?.message || e) }, 500); }
  let out: any = null;
  try { out = await res.clone().json(); } catch { /* ไม่ใช่ json */ }
  const saved = ['saved', 'history', 'events', 'daily', 'states', 'pieces', 'live', 'sensors'].reduce((s, k) => s + (Number(out?.[k]) || 0), 0)
    + (Number(out?.limits?.updated) || 0);
  await tick(res.status < 300, saved, out?.error ?? (res.status < 300 ? null : `HTTP ${res.status}`),
    out ? { status: res.status, ...out } : { status: res.status });
  return res;
}

/** สถานะดิบของต้นทาง → ชุดค่าของ ESM (ไม่รู้จัก = 'other' เก็บค่าดิบไว้ใน source_state ไม่ทิ้ง) */
const STATE_MAP: Record<string, string> = { FAULT: 'fault', UNPLANNED: 'unplanned', IDLE: 'idle', PLANNED_STOP: 'planned_stop', NO_PLAN: 'no_plan', COMM_LOSS: 'comm_loss' };
const FACTS_KEEP_DAYS = 90;
/** v12: ค่าเซนเซอร์รายนาที (ชนิดที่เพิ่มเอง) เก็บกี่วัน — สรุปรายวันอยู่ sensor_daily ยาว (คำสั่ง user 27/11) */
const SENSOR_KEEP_DAYS = 7;

/** v13: เขียนค่าเซนเซอร์ (ชนิดที่เพิ่มเอง) ลง sensor_readings — ใช้ร่วม body.sensors กับ topic ที่ผูกชนิดเซนเซอร์
    ชนิดไม่รู้จัก/เป็นชนิดในตัว · จุดวัดว่าง · ค่า/เวลาอ่านไม่ออก = ข้าม + นับ (ห้ามบีบเป็น 0) · นาทีเดิมซ้ำ = ข้าม */
async function writeSensors(sb: any, sourceId: string, items: { kind: string; point: string; value: number | null; at: string | null }[],
  fallbackAt: string): Promise<{ saved: number; skipped: number; error?: string }> {
  const { data: kinds, error: kErr } = await sb.from('integration_kinds').select('key').eq('is_builtin', false);
  if (kErr) return { saved: 0, skipped: 0, error: `sensors: อ่านทะเบียนชนิดไม่ได้ ${kErr.message}` };
  const ok = new Set((kinds || []).map((k: any) => k.key));
  const now0 = new Date().toISOString();
  const by = new Map<string, any>();
  let skipped = 0;
  for (const x of items) {
    const kind = String(x.kind ?? '').trim(), point = String(x.point ?? '').trim().slice(0, 80);
    const t = Date.parse(x.at || fallbackAt || now0);
    if (!ok.has(kind) || !point || x.value == null || !Number.isFinite(x.value) || !Number.isFinite(t)) { skipped++; continue; }
    const at = new Date(t); at.setUTCSeconds(0, 0);
    const row = { source_id: sourceId, kind_key: kind, point, bucket_at: at.toISOString(), value: x.value, received_at: now0 };
    by.set(`${kind}|${point}|${row.bucket_at}`, row);   // นาทีเดียวกันในก้อนเดียว = ตัวหลังชนะ
  }
  if (!by.size) return { saved: 0, skipped };
  // ซ้ำนาทีเดิม = ข้าม (สรุปรายวันไม่บวกซ้ำ เมื่อต้นทางยิงซ้ำ)
  const { error } = await sb.from('sensor_readings').upsert([...by.values()], { onConflict: 'source_id,kind_key,point,bucket_at', ignoreDuplicates: true });
  if (error) return { saved: 0, skipped, error: `sensors: ${error.message}` };
  await sb.from('sensor_readings').delete().lt('bucket_at', new Date(Date.now() - SENSOR_KEEP_DAYS * 86400000).toISOString());
  return { saved: by.size, skipped };
}

async function handle(sb: any, req: Request, sourceId: string | null): Promise<Response> {
  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const readings: any[] = Array.isArray(body?.readings) ? body.readings : [];
  const events: any[] = Array.isArray(body?.events) ? body.events : [];
  const daily: any[] = Array.isArray(body?.daily) ? body.daily : [];
  const limits: any[] = Array.isArray(body?.limits) ? body.limits : [];
  const states: any[] = Array.isArray(body?.states) ? body.states : [];
  const pieces: any[] = Array.isArray(body?.pieces) ? body.pieces : [];
  const liveIn: any[] = Array.isArray(body?.live) ? body.live : [];
  const sensorsIn: any[] = Array.isArray(body?.sensors) ? body.sensors : [];
  if (!readings.length && !events.length && !daily.length && !limits.length && !states.length && !pieces.length && !liveIn.length && !sensorsIn.length) return json({ ok: true, saved: 0 });

  /* 🌡️ เซนเซอร์ชนิดที่เพิ่มเอง (v12) — ต้องรู้ต้นทาง · ชนิดต้องอยู่ในทะเบียนและไม่ใช่ชนิดในตัว */
  let snSaved = 0, snSkipped = 0;
  if (sensorsIn.length) {
    if (!sourceId) return json({ ok: false, error: 'sensors ต้องส่งจากต้นทางที่ลงทะเบียน (x-source-key หรือ x-source)' }, 400);
    const w = await writeSensors(sb, sourceId,
      sensorsIn.map((x: any) => ({ kind: x?.kind, point: x?.point, value: num(x?.value), at: bkk(x?.at) })), body.bucket_at);
    if (w.error) return json({ ok: false, error: w.error }, 500);
    snSaved = w.saved; snSkipped = w.skipped;
  }
  if (!readings.length && !events.length && !daily.length && !limits.length && !states.length && !pieces.length && !liveIn.length) {
    return json({ ok: true, saved: 0, sensors: snSaved, sensors_skipped: snSkipped });
  }

  /* 🏭 ข้อมูลจากเครื่อง (v6) — ต้องรู้ต้นทาง (ผูก tag ↔ เครื่องต่อต้นทาง) · เวลาต้นทาง = เวลาไทยไม่มีโซน ⇒ bkk() */
  let stSaved = 0, pcSaved = 0, lvSaved = 0;
  if ((states.length || pieces.length || liveIn.length) && !sourceId) {
    return json({ ok: false, error: 'states/pieces/live ต้องส่งจากต้นทางที่ลงทะเบียน (x-source-key หรือ x-source)' }, 400);
  }
  /* 🟢 สถานะสด (v8 · 13/11) — 1 แถว/เครื่อง ทับทุกครั้ง · เก็บข้อความต้นทางตามจริง (ESM ไม่แปลรหัสสถานะเอง) */
  if (liveIn.length) {
    const txt = (v: unknown) => (v == null || v === '' ? null : String(v).slice(0, 200));
    const rows = liveIn.map((x: any) => ({
      source_id: sourceId, machine_tag: String(x.machine ?? '').trim(),
      state_code: num(x.state_code), state_text: txt(x.state_text), since: bkk(x.since),
      alarm_text: txt(x.alarm_text), onplan_text: txt(x.onplan_text), unplan_text: txt(x.unplan_text),
      production_enable: x.production_enable == null ? null : !!Number(x.production_enable),
      total_product: num(x.total_product), source_updated_at: bkk(x.last_update), received_at: new Date().toISOString(),
    })).filter((r: any) => r.machine_tag);
    if (rows.length) {
      const { error } = await sb.from('machine_live_state').upsert(rows, { onConflict: 'source_id,machine_tag' });
      if (error) return json({ ok: false, error: `live: ${error.message}` }, 500);
      lvSaved = rows.length;
    }
  }
  if (states.length) {
    const rows = states.map((x: any) => {
      const raw = String(x.state ?? '').trim().toUpperCase();
      return {
        source_id: sourceId, machine_tag: String(x.machine ?? '').trim(), started_at: bkk(x.start), ended_at: bkk(x.end),
        duration_sec: num(x.duration_sec), state: STATE_MAP[raw] || 'other', source_state: raw || null,
        reason_code: num(x.reason_code), reason_text: x.reason_text ? String(x.reason_text).slice(0, 200) : null,
        is_minor: !!Number(x.is_minor), received_at: new Date().toISOString(),
      };
    }).filter((r: any) => r.machine_tag && r.started_at);
    if (rows.length) {
      const { error } = await sb.from('machine_state_events').upsert(rows, { onConflict: 'source_id,machine_tag,started_at' });
      if (error) return json({ ok: false, error: `states: ${error.message}` }, 500);
      stSaved = rows.length;
      await sb.from('machine_state_events').delete().lt('started_at', new Date(Date.now() - FACTS_KEEP_DAYS * 86400000).toISOString());
    }
  }
  if (pieces.length) {
    // แถวที่ไม่มียอด (qty อ่านไม่ออก) = ทิ้ง ห้ามบีบเป็น 0 (0 = "เครื่องไม่ได้ทำชิ้น" ซึ่งเป็นข้อเท็จจริงคนละเรื่อง)
    const rows = pieces.filter((x: any) => num(x?.qty) != null).map((x: any) => ({
      source_id: sourceId, machine_tag: String(x.machine ?? '').trim(), counted_at: bkk(x.minute),
      delta: Math.max(0, Math.trunc(num(x.qty) as number)), ng_delta: Math.max(0, Math.trunc(num(x.ng) ?? 0)),
      received_at: new Date().toISOString(),
    })).filter((r: any) => r.machine_tag && r.counted_at);
    if (rows.length) {
      // ทับยอดของนาทีเดิม — ต้นทางส่งยอด "ทั้งนาที" (หน้าต่างเริ่มที่ต้นนาที) ⇒ ค่าใหม่ครบกว่าเสมอ
      const { error } = await sb.from('machine_counters').upsert(rows, { onConflict: 'source_id,machine_tag,counted_at' });
      if (error) return json({ ok: false, error: `pieces: ${error.message}` }, 500);
      pcSaved = rows.length;
      await sb.from('machine_counters').delete().lt('counted_at', new Date(Date.now() - FACTS_KEEP_DAYS * 86400000).toISOString());
    }
  }
  if (!readings.length && !events.length && !daily.length && !limits.length) {
    return json({ ok: true, saved: 0, states: stSaved, pieces: pcSaved, live: lvSaved, sensors: snSaved, sensors_skipped: snSkipped });
  }

  // ทะเบียน topic → จุดวัด (ตั้งจากหน้า /energy แท็บ 📡)
  const { data: cfg, error: cfgErr } = await sb
    .from('energy_meter_topics').select('*').eq('is_active', true);
  if (cfgErr) return json({ error: cfgErr.message }, 500);

  const byTopic = new Map<string, any[]>();
  for (const c of cfg || []) {
    if (!byTopic.has(c.topic)) byTopic.set(c.topic, []);
    byTopic.get(c.topic)!.push(c);
  }

  const now = new Date().toISOString();
  const live: any[] = [];
  const unknown: any[] = [];
  /** v10: ค่าสูงสุดของรอบ ต่อ ตู้×ค่า (kw/a) → energy_readings.kw_max / a_max */
  const maxOf = new Map<string, number>();
  /** v13: ค่าจาก topic ที่ผูกชนิดเซนเซอร์ → writeSensors (ไม่เข้า energy_live) */
  const sensorItems: { kind: string; point: string; value: number | null; at: string | null }[] = [];
  // 🔌 ตู้ของ prefix `<src>/<ตู้>` จาก topic ที่ผูกแล้ว (ใช้กับค่ารายเฟส v9)
  const prefixScope = new Map<string, { scope_kind: string; scope_name: string }>();
  for (const c of cfg || []) {
    if (c.field === 'sensor') continue;   // v13: topic เซนเซอร์ไม่ใช่ตู้ไฟ ห้ามเป็นพี่น้องให้ค่ารายเฟส
    const i = String(c.topic || '').lastIndexOf('/');
    if (i > 0) prefixScope.set(c.topic.slice(0, i), { scope_kind: c.scope_kind, scope_name: c.scope_name });
  }

  for (const r of readings) {
    const specs = byTopic.get(r?.topic);
    // ⚠️ topic ที่ยังไม่มีใครผูก **ห้ามทิ้งเงียบ** — เก็บไว้ให้โผล่ในหน้าจอเพื่อกดผูก
    if (!specs?.length) {
      const tp = String(r?.topic || '');
      const i = tp.lastIndexOf('/');
      const f = i > 0 ? tp.slice(i + 1) : '';
      const sib = PHASE_FIELDS.includes(f) ? prefixScope.get(tp.slice(0, i)) : null;
      const pv = Number(r?.last);
      if (sib && r?.last != null && Number.isFinite(pv)) {
        live.push({ ...sib, field: f, value: pv, unit: f[0] === 'v' ? 'V' : 'A', read_at: r.at || body.bucket_at || now, received_at: now, topic: tp });
        continue;
      }
      if (r?.topic) unknown.push({ topic: r.topic, sample: String(r.sample ?? '').slice(0, 200), last_seen: now });
      continue;
    }
    for (const s of specs) {
      if (s.field === 'sensor') {
        let sv: unknown = r?.last;
        if (s.json_path && r.json) { try { sv = pick(JSON.parse(r.json), s.json_path); } catch { sv = null; } }
        // ห้ามเรียก num() ตรงนี้ — บล็อกนี้มี `const num` ข้างล่าง (TDZ)
        const n0 = sv == null || sv === '' || !Number.isFinite(Number(sv)) ? null : Number(sv);
        sensorItems.push({ kind: s.sensor_kind, point: s.sensor_point, value: n0 == null ? null : n0 * Number(s.scale ?? 1), at: bkk(r?.at) });
        continue;
      }
      // payload ตัวเลขล้วน → ใช้ค่าที่ bridge สรุปมา · payload JSON → แกะตาม json_path
      let v: unknown = null;
      if (s.json_path && r.json) {
        try { v = pick(JSON.parse(r.json), s.json_path); } catch { v = null; }
      } else {
        // v10: ทุกค่าเอา "ค่าล่าสุด" (ตรงจอ Node-RED) · ค่าสูงสุดของรอบเก็บแยก (MAX_OF ข้างล่าง → kw_max/a_max)
        v = r.last ?? (s.field === 'kw' || s.field === 'a' ? r.max : null);
        const mx = Number(r.max);
        if ((s.field === 'kw' || s.field === 'a') && r.max != null && Number.isFinite(mx)) {
          maxOf.set(`${s.scope_kind}|${s.scope_name}|${s.field}`, mx * Number(s.scale ?? 1));
        }
      }
      const num = Number(v);
      if (!Number.isFinite(num)) continue;      // แกะไม่ได้ = ข้าม ไม่เขียนค่ามั่ว
      live.push({
        scope_kind: s.scope_kind, scope_name: s.scope_name, field: s.field,
        value: num * Number(s.scale ?? 1),
        unit: UNIT[s.field] ?? null,
        read_at: r.at || body.bucket_at || now, received_at: now, topic: s.topic,
      });
    }
  }

  // UPDATE ทับเสมอ (1 แถวต่อ จุดวัด×ค่า) — ตารางไม่โต ไม่ผูก audit
  if (live.length) {
    const { error } = await sb.from('energy_live').upsert(live, { onConflict: 'scope_kind,scope_name,field' });
    if (error) return json({ error: error.message }, 500);
  }

  /* 📈 ประวัติรายนาที (บอร์ดค่าไฟสด · 2026-11-09) — 1 แถวต่อเครื่องต่อนาที
     ⚠️ ซ้ำนาทีเดิม = ข้าม (ignoreDuplicates) ⇒ trigger สรุปรายวันไม่บวกซ้ำเมื่อ Node-RED ยิงซ้ำ */
  const hist = new Map<string, any>();
  for (const l of live) {
    if (!HIST_FIELDS.includes(l.field)) continue;
    const t = new Date(l.read_at);
    if (!Number.isFinite(t.getTime())) continue;
    t.setUTCSeconds(0, 0);
    const bucket = t.toISOString();
    const k = `${l.scope_kind}|${l.scope_name}|${bucket}`;
    if (!hist.has(k)) hist.set(k, { scope_kind: l.scope_kind, scope_name: l.scope_name, bucket_at: bucket, received_at: now });
    hist.get(k)[l.field] = l.value;
    if (l.field === 'kw' || l.field === 'a') {
      const mx = maxOf.get(`${l.scope_kind}|${l.scope_name}|${l.field}`);
      if (mx != null) hist.get(k)[`${l.field}_max`] = mx;
    }
  }
  let histSaved = 0;
  if (hist.size) {
    const { error } = await sb.from('energy_readings')
      .upsert([...hist.values()], { onConflict: 'scope_kind,scope_name,bucket_at', ignoreDuplicates: true });
    // ค่าล่าสุดเข้าแล้ว แต่ประวัติล้ม = ต้องบอกผู้ส่ง ห้ามตอบ ok เงียบๆ
    if (error) return json({ ok: false, saved: live.length, error: `history: ${error.message}` }, 500);
    histSaved = hist.size;
    const cutoff = new Date(Date.now() - READINGS_KEEP_DAYS * 86400000).toISOString();
    await sb.from('energy_readings').delete().lt('bucket_at', cutoff);   // ล้มไม่เป็นไร รอบหน้าลบใหม่
  }

  if (sensorItems.length) {
    // ต้องรู้ต้นทาง (sensor_readings.source_id) — ไม่รู้ = นับข้ามทั้งหมด บอกผู้ส่ง ไม่ทิ้งเงียบ
    if (!sourceId) snSkipped += sensorItems.length;
    else {
      const w = await writeSensors(sb, sourceId, sensorItems, body.bucket_at || now);
      if (w.error) return json({ ok: false, saved: live.length, error: w.error }, 500);
      snSaved += w.saved; snSkipped += w.skipped;
    }
  }

  if (unknown.length) {
    // เก็บ topic แปลกไว้ให้คนมาผูก (hits ไม่ต้องแม่น — แค่บอกว่าเจอบ่อยไหม)
    await sb.from('energy_topic_unmapped').upsert(unknown, { onConflict: 'topic' });
  }
  /* 🔔 เหตุการณ์จาก Node-RED (energy_event · v3 2026-11-10) — Node-RED ตัดสินเกินลิมิตเอง ESM แค่เก็บ
     เวลาฝั่ง MySQL = เวลาไทยไม่มีโซน ('YYYY-MM-DD HH:MM:SS') ⇒ ต่อ +07:00 · ซ้ำ (source_id เดิม) = ข้าม */
  let evSaved = 0;
  if (events.length) {
    const rows = events.map((e: any) => ({
      source_id: Number(e.id), scope_kind: 'zone', scope_name: String(e.machine ?? '').trim(),
      ev_time: bkk(e.ev_time), level: e.level ?? null, code: e.code ?? null, kind: e.kind ?? null,
      message: e.message ?? null, value: num(e.value), duration_s: num(e.duration_s), received_at: now,
    })).filter((x: any) => Number.isFinite(x.source_id) && x.scope_name && x.ev_time);
    if (rows.length) {
      const { error } = await sb.from('energy_events').upsert(rows, { onConflict: 'source_id', ignoreDuplicates: true });
      if (error) return json({ ok: false, saved: live.length, error: `events: ${error.message}` }, 500);
      evSaved = rows.length;
      const cutoff = new Date(Date.now() - EVENTS_KEEP_DAYS * 86400000).toISOString();
      await sb.from('energy_events').delete().lt('ev_time', cutoff);   // ล้มไม่เป็นไร รอบหน้าลบใหม่
    }
  }

  /* 📅 ยอดรายวันย้อนหลังจาก Node-RED (energy_day) — เติมวันที่ ESM ยังไม่มี/มีไม่ครบ
     กติกา: เฉพาะ "วันที่ผ่านไปแล้ว" (วันนี้ trigger ของเราคิดสดอยู่) · ทับเฉพาะเมื่อของเรามีจุดน้อยกว่าต้นทาง
     kWh = emax − emin (เลขสะสมต้น-ท้ายวัน) · pmax หน่วย W ⇒ ÷1000 */
  let daySaved = 0;
  if (daily.length) {
    const today = bkkToday();
    const cand = daily.map((d: any) => {
      const emin = num(d.emin), emax = num(d.emax);
      return {
        scope_kind: 'zone', scope_name: String(d.machine ?? '').trim(), day: String(d.day ?? '').slice(0, 10),
        kwh: emin != null && emax != null && emax >= emin ? emax - emin : null,
        peak_kw: num(d.pmax) != null ? num(d.pmax)! / 1000 : null, peak_at: bkk(d.pmax_at),
        last_kwh_total: emax, samples: Math.trunc(num(d.n) ?? 0), resets: 0, updated_at: now,
      };
    }).filter((x: any) => x.scope_name && /^\d{4}-\d{2}-\d{2}$/.test(x.day) && x.day < today && x.kwh != null);
    if (cand.length) {
      const days = [...new Set(cand.map((c: any) => c.day))];
      const { data: have, error: hErr } = await sb.from('energy_daily')
        .select('scope_kind, scope_name, day, samples').in('day', days);
      if (hErr) return json({ ok: false, error: `daily read: ${hErr.message}` }, 500);
      const haveBy = new Map((have || []).map((h: any) => [`${h.scope_kind}|${h.scope_name}|${h.day}`, h.samples ?? 0]));
      const rows = cand.filter((c: any) => {
        const k = `${c.scope_kind}|${c.scope_name}|${c.day}`;
        return !haveBy.has(k) || Number(haveBy.get(k)) < c.samples;
      });
      if (rows.length) {
        const { error } = await sb.from('energy_daily').upsert(rows, { onConflict: 'scope_kind,scope_name,day' });
        if (error) return json({ ok: false, error: `daily: ${error.message}` }, 500);
      }
      daySaved = rows.length;
    }
  }

  /* 🎚️ ลิมิตจาก Node-RED (v4) — { name, kw, a } · null = HUB ไม่ตรวจ (ตามความหมายต้นทาง)
     คีย์ไม่ส่งมา/ไม่ใช่ตัวเลข = ไม่แตะช่องนั้น (ห้ามล้างลิมิตเพราะ payload พัง) */
  let limUpdated = 0;
  const limUnknown: string[] = [];
  if (limits.length) {
    const want = new Map<string, { kw?: number | null; a?: number | null }>();
    for (const l of limits) {
      const name = String(l?.name ?? '').trim();
      if (!name) continue;
      const v: { kw?: number | null; a?: number | null } = {};
      if (l.kw === null) v.kw = null; else if (num(l.kw) != null) v.kw = num(l.kw);
      if (l.a === null) v.a = null; else if (num(l.a) != null) v.a = num(l.a);
      if ('kw' in v || 'a' in v) want.set(name, v);
    }
    if (want.size) {
      const { data: have, error: mErr } = await sb.from('energy_live_meters')
        .select('scope_name, limit_kw, limit_a').eq('scope_kind', 'zone').in('scope_name', [...want.keys()]);
      if (mErr) return json({ ok: false, error: `limits read: ${mErr.message}` }, 500);
      const haveBy = new Map((have || []).map((h: any) => [h.scope_name, h]));
      const same = (x: unknown, y: number | null | undefined) => (x == null ? null : Number(x)) === (y ?? null);
      for (const [name, v] of want) {
        const h = haveBy.get(name);
        if (!h) { limUnknown.push(name); continue; }     // มิเตอร์ที่ยังไม่ได้ลงทะเบียน = บอกกลับ ไม่สร้างเอง
        const patch: Record<string, unknown> = {};
        if ('kw' in v && !same(h.limit_kw, v.kw)) patch.limit_kw = v.kw;
        if ('a' in v && !same(h.limit_a, v.a)) patch.limit_a = v.a;
        if (!Object.keys(patch).length) continue;
        patch.updated_at = now;
        const { error } = await sb.from('energy_live_meters').update(patch).eq('scope_kind', 'zone').eq('scope_name', name);
        if (error) return json({ ok: false, error: `limits: ${error.message}` }, 500);
        limUpdated++;
      }
    }
  }

  return json({ ok: true, saved: live.length, history: histSaved, unmapped: unknown.length, events: evSaved, daily: daySaved,
    limits: { updated: limUpdated, unknown: limUnknown }, states: stSaved, pieces: pcSaved, live: lvSaved, sensors: snSaved, sensors_skipped: snSkipped });
}
