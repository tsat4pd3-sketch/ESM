// ⏰ downtime-qa-hold-scan — แจ้ง QA ซ้ำเมื่อดาวไทม์ "รอ QA ปล่อย" ค้างนาน  (DR project · 2026-12-07 เฟส 4)
//
// คำตัดสิน user 07/12: **ทุก 30 นาที สูงสุด 3 ครั้ง** (ครบ 30 / 60 / 90 นาทีนับจาก started_at)
// cron DR `downtime-qa-hold-scan` ทุก 5 นาที (migration 20261207d_dt_qa_renotify_dr.sql)
// เกณฑ์ "รอปล่อย" ตรงกับ qaHoldState()='waiting' ใน src/utils/dtQaPolicy.js (เทสตรวจค่าคงที่ 2 ตัวข้างล่าง)
//   qa_policy_snap='hold' · ยังไม่ปล่อย · ยังเปิดค้าง (ended_at/duration_min ว่าง)
// ส่งผ่าน edge กลาง Main `send-event-notification` เรื่อง `downtime_qa_hold` (ผู้รับ = ทะเบียน · can_mute=false)
// กันยิงซ้ำ: claim แบบ compare-and-swap บน qa_renotify_count ก่อนส่ง (cron ซ้อนกันก็ได้ใบเดียว)
// ⚠️ ส่งล้ม = ไม่คืน count (ไม่ยิงถี่ใส่ระบบที่ล่ม) แต่คืน error ใน response ให้เห็นใน cron log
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
// Main anon key (สาธารณะ · ตัวเดียวกับ downtime-open-scan)
const NOTIFY_KEY = Deno.env.get('MAIN_ANON_KEY') || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV3aGRmcXdmd29maXZvanRzaXpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODA5NjYsImV4cCI6MjA5MjQ1Njk2Nn0.mGrLjRFmtNtpyAu3aBduKqixyb3AjQDCid06qpBzrxw';

const EVERY_MIN = 30;
const MAX_RENOTIFY = 3;

const fmtHM = (iso: string | null) => {
  if (!iso) return '';
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
  return p === '24:00' ? '00:00' : p;
};

Deno.serve(grpScan(async () => {
  try {
    const now = Date.now();
    const { data: rows, error } = await db.from('downtime_logs')
      .select('id, machine_no, mat_no, description, started_at, qa_renotify_count, qa_renotified_at, ' +
        'dr_downtime_types(name_th), production_sessions(line_name, shift, work_date)')
      .eq('qa_policy_snap', 'hold').is('qa_release_at', null)
      .is('ended_at', null).is('duration_min', null)
      .lt('qa_renotify_count', MAX_RENOTIFY)
      .lte('started_at', new Date(now - EVERY_MIN * 60000).toISOString())
      .limit(200);
    if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

    let sent = 0; const errs: string[] = [];
    for (const r of rows ?? []) {
      const n = Number(r.qa_renotify_count) || 0;
      const elapsed = Math.floor((now - new Date(r.started_at).getTime()) / 60000);
      if (elapsed < (n + 1) * EVERY_MIN) continue;                 // ยังไม่ครบรอบถัดไป
      // ห่างจากครั้งก่อนต้อง ≥ 30 นาทีด้วย (scan หลุดไปนานแล้วกลับมา ห้ามยิง 3 ครั้งติดกัน)
      if (r.qa_renotified_at && now - new Date(r.qa_renotified_at).getTime() < EVERY_MIN * 60000) continue;
      // claim (CAS) — ใครเปลี่ยน count ไปก่อน = ข้าม
      const { data: claimed, error: cErr } = await db.from('downtime_logs')
        .update({ qa_renotify_count: n + 1, qa_renotified_at: new Date(now).toISOString() })
        .eq('id', r.id).eq('qa_renotify_count', n).is('qa_release_at', null).select('id');
      if (cErr) { errs.push(cErr.message); continue; }
      if (!claimed?.length) continue;

      const s = (r as any).production_sessions || {};
      const t = (r as any).dr_downtime_types || {};
      const shiftLabel = s.shift === 'night' ? 'กะดึก' : 'กะเช้า';
      const res = await fetch(NOTIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: NOTIFY_KEY, Authorization: `Bearer ${NOTIFY_KEY}` },
        body: JSON.stringify({
          event: 'downtime_qa_hold',
          title: `⏰ ยังรอ QA ปล่อย ${elapsed} นาที (เตือนครั้งที่ ${n + 1}/${MAX_RENOTIFY}) — ${s.line_name || '-'}`,
          line_name: s.line_name || null,
          type: 'error',
          ref_table: 'downtime_logs', ref_id: r.id, link: '/qa?tab=dtrelease',
          lines: [
            `🛑 ประเภท: ${t.name_th || '-'}`,
            `🏭 ไลน์: ${s.line_name || '-'} · ${shiftLabel} · 📅 ${s.work_date || ''}`,
            r.machine_no ? `⚙️ เครื่องจักร: ${r.machine_no}` : '',
            r.mat_no ? `🔩 ชิ้นงาน: ${r.mat_no}` : '',
            `🕐 เริ่มหยุด ${fmtHM(r.started_at)} · ค้างมาแล้ว ${elapsed} นาที`,
            r.description ? `📝 ${r.description}` : '',
            '🔒 ไลน์ยังหยุดรอ QA ปล่อย — กดปล่อยที่ Quality Control › ดาวไทม์รอ QA ปล่อย',
          ].filter(Boolean),
          vars: { line_name: s.line_name || '', type_name: t.name_th || '', elapsed_min: String(elapsed), round: String(n + 1) },
        }),
      }).catch((e) => ({ ok: false, statusText: String(e) } as Response));
      if (res.ok) sent++; else errs.push(`notify ${r.id}: ${res.status ?? ''} ${res.statusText ?? ''}`);
    }
    return new Response(JSON.stringify({ checked: rows?.length ?? 0, sent, errors: errs }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500 });
  }
}));
