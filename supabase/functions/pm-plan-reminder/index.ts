// System 3 — Maintenance Planned PM staged reminders.
// Runs on the Product DB project via pg_cron (once a day). For every active
// pm_plan with a materialized next_due_date, work out how many days remain and,
// when it crosses a stage boundary (30 / 14 / 3 วัน ก่อนถึง, หรือเกินกำหนด), POST a
// 'pm_plan_reminder' to the MAIN send-notification function (which owns the bot
// token + room routing). Deduped via pm_plan_reminders so each stage fires once
// per due cycle; a new cycle (after the PM is done → next_due_date rolls) is fresh.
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

// Today's calendar date in Asia/Bangkok (YYYY-MM-DD).
function bangkokToday(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  return parts; // en-CA → YYYY-MM-DD
}
// Whole-day difference dueDate - today (both 'YYYY-MM-DD'), calendar days.
function daysBetween(today: string, due: string): number {
  const [ty, tm, td] = today.split('-').map(Number);
  const [dy, dm, dd] = due.split('-').map(Number);
  const a = Date.UTC(ty, tm - 1, td);
  const b = Date.UTC(dy, dm - 1, dd);
  return Math.round((b - a) / 86400000);
}
// Map remaining days → the single stage bucket that applies (or null).
//
// ⚠️ กฎเหล็ก (feedback หน้างาน 2026-08-25: "มีเครื่องที่เลยเวลา ... ก็ไม่มีอะไรแจ้งเตือน"):
//    **เกินกำหนดต้องเตือนซ้ำเป็นระยะ ห้ามเตือนครั้งเดียวแล้วเงียบตลอดกาล**
//    ของเดิม stage = 'overdue' ตัวเดียว → dedup (plan|due|stage) ทำให้ยิงครั้งเดียวตอนเลยกำหนดวันแรก
//    แล้วเงียบสนิท แม้จะค้างต่ออีกเป็นเดือน (เจอจริง: แผนครบ 23 ก.ค. ยังไม่ทำถึง 25 ส.ค. = เงียบ 33 วัน)
//    → แตก stage เป็นรายสัปดาห์ `overdue` → `overdue_w1` → `overdue_w2` … = เตือนซ้ำสัปดาห์ละครั้ง
//    (ไม่ใช่รายวัน — จะกลายเป็นสแปมแล้วคนเลิกอ่านทั้งห้อง · กฎ notification fatigue ใน CLAUDE.md)
//    ไม่ต้อง migration: คอลัมน์ `stage` เป็น text อยู่แล้ว
function stageFor(days: number): { stage: string; label: string } | null {
  if (days < 0) {
    const over = Math.abs(days);
    const wk = Math.floor(over / 7);   // 0 = สัปดาห์แรก · 1 = ครบ 1 สัปดาห์ · …
    return {
      stage: wk === 0 ? 'overdue' : `overdue_w${wk}`,
      label: wk === 0
        ? '🔴 เกินกำหนด PM แล้ว'
        : `🔴 ยังไม่ได้ทำ PM — เกินกำหนดมาแล้ว ${over} วัน`,
    };
  }
  if (days <= 3) return { stage: 'd3',  label: '⚠️ PM ใกล้ถึงกำหนด (ไม่เกิน 3 วัน)' };
  if (days <= 14) return { stage: 'd14', label: '⏳ PM อีก 2 สัปดาห์ — เตรียม stock / จัด shutdown' };
  if (days <= 30) return { stage: 'd30', label: '🗓️ PM อีก 1 เดือน — เริ่มวางแผน' };
  return null;
}

// ⚠️ กฎเหล็ก (CLAUDE.md): "mark กันซ้ำ ต้องถอนคืนเมื่อส่งไม่สำเร็จ · ห้ามกลืน error"
//    ของเดิม `await fetch(...)` ทิ้ง response ทั้งก้อน แล้ว insert แถวกันซ้ำต่อทันทีแบบไม่มีเงื่อนไข
//    ⇒ ส่งพลาดครั้งเดียว (Main ล่ม / rule ปิด / ไม่ได้เลือกห้อง) = **stage นั้นเงียบถาวรตลอดวงรอบ**
//      และฟังก์ชันยังตอบ ok:true fired:N เหมือนสำเร็จ = ไม่มีใครรู้ว่ามีอะไรหายไป
//    → คืน ok ออกมาให้ผู้เรียกตัดสิน แล้วค่อย mark เฉพาะที่ส่งสำเร็จจริง
async function notify(pm: unknown): Promise<boolean> {
  try {
    const res = await fetch(NOTIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${NOTIFY_KEY}`, 'apikey': NOTIFY_KEY },
      body: JSON.stringify({ event: 'pm_plan_reminder', pm }),
    });
    if (!res.ok) console.error('pm_plan_reminder notify failed', res.status, await res.text().catch(() => ''));
    return res.ok;
  } catch (e) {
    console.error('pm_plan_reminder notify threw', String(e));
    return false;
  }
}

Deno.serve(grpScan(async () => {
  try {
    const today = bangkokToday();

    // ⚠️ อ่านแผนไม่ได้ ≠ "ไม่มีแผน" — เดิมทิ้ง error แล้วตอบ ok:true plans:0 เหมือนไม่มีอะไรต้องเตือน
    const { data: plans, error: ePlans } = await db.from('pm_plans')
      .select('id, checklist_id, next_due_date, next_due_reason, interval_days, deferred_to, deferred_at, last_done_at')
      .eq('is_active', true).not('next_due_date', 'is', null);
    if (ePlans) throw new Error('อ่าน pm_plans ไม่สำเร็จ: ' + ePlans.message);
    if (!plans || !plans.length) return new Response(JSON.stringify({ ok: true, plans: 0 }), { headers: { 'Content-Type': 'application/json' } });

    const clIds = [...new Set(plans.map(p => p.checklist_id))];
    const { data: cls } = await db.from('checklists').select('id, name, frequency, equipment_id, department').in('id', clIds);
    const clById = Object.fromEntries((cls ?? []).map(c => [c.id, c]));
    /* 🔗 08/10 (audit AM↔PM): ห้องนี้เป็นของ **ช่าง** — แผน AM (ทีม kind='am' · ผลิตตรวจเอง) ไม่เตือนที่นี่
       (AM รายวันมี pm-daily-scan ส้ม/แดง/เขียวของตัวเอง · AM รอบปฏิทินดูที่จอ AM/ผังรวมโรงงาน)
       เดิมไม่ select department เลย ⇒ แผน AM ที่ยังมีวันปฏิทินไปโผล่เป็น "PM ใกล้ถึงกำหนด" ในห้องช่าง */
    const rTeams = await db.from('mtn_teams').select('key, kind');
    const amKeys = new Set((rTeams.data ?? []).filter(t => t.kind === 'am').map(t => t.key));
    if (!amKeys.size) amKeys.add('production');
    const eqIds = [...new Set((cls ?? []).map(c => c.equipment_id).filter(Boolean))];
    const { data: jigs } = eqIds.length ? await db.from('jigs').select('id, name, machine_no, line_name, part_name').in('id', eqIds) : { data: [] };
    const jigById = Object.fromEntries((jigs ?? []).map(j => [j.id, j]));

    // Existing reminders for the current due cycles → dedup set "planId|dueDate|stage".
    // ⚠️ อ่านตัวกันซ้ำไม่ได้ = **ห้ามเดาว่ายังไม่เคยส่ง** — Set ว่างแปลว่า "ยิงใหม่ทุกแผนทุก stage"
    //    (ผิดทิศตรงข้ามกับข้อบน แต่เจ็บพอกัน: ห้องแชทท่วมแล้วคนเลิกอ่านทั้งห้อง)
    const { data: sentRows, error: eSent } = await db.from('pm_plan_reminders')
      .select('plan_id, due_date, stage').in('plan_id', plans.map(p => p.id));
    if (eSent) throw new Error('อ่าน pm_plan_reminders (ตัวกันแจ้งซ้ำ) ไม่สำเร็จ — หยุดไว้ก่อนกันยิงซ้ำ: ' + eSent.message);
    const sent = new Set((sentRows ?? []).map(r => `${r.plan_id}|${r.due_date}|${r.stage}`));

    let fired = 0, failed = 0;
    let skippedAm = 0;
    for (const p of plans) {
      if (amKeys.has(clById[p.checklist_id]?.department)) { skippedAm++; continue; }
      // เลื่อนแผน PM แบบตกลงแล้ว (ยังไม่ถูกทำหลังเลื่อน) → เตือนโดยนับถอยหลังไปวันที่เลื่อน แทนวันเดิม
      const deferActive = p.deferred_to && (!p.last_done_at || (p.deferred_at && new Date(p.last_done_at) < new Date(p.deferred_at)));
      const due = String(deferActive ? p.deferred_to : p.next_due_date);
      const days = daysBetween(today, due);
      const bucket = stageFor(days);
      if (!bucket) continue;
      const key = `${p.id}|${due}|${bucket.stage}`;
      if (sent.has(key)) continue;

      const cl = clById[p.checklist_id];
      const jig = cl ? jigById[cl.equipment_id] : null;
      const sentOk = await notify({
        stage: bucket.stage, stage_label: bucket.label, days,
        due_date: due, reason: p.next_due_reason ?? 'time',
        checklist_name: cl?.name ?? '', frequency: cl?.frequency ?? '',
        jig_name: jig?.name ?? '', machine_no: jig?.machine_no ?? '',
        line_name: jig?.line_name ?? '', part_name: jig?.part_name ?? '',
      });
      // ส่งไม่สำเร็จ = ไม่ mark → รอบพรุ่งนี้ลองใหม่เอง (stage เดิมยังอยู่ในช่วงของมัน)
      if (!sentOk) { failed++; continue; }
      const { error: eMark } = await db.from('pm_plan_reminders')
        .insert({ plan_id: p.id, due_date: due, stage: bucket.stage });
      if (eMark) console.error('pm_plan_reminder mark failed', p.id, bucket.stage, eMark.message);
      fired++;
    }
    // ส่งพลาดต้องดังพอให้เห็นใน log/response — ไม่งั้นเงียบแบบเดิม (cron ขึ้น succeeded ทุกวัน)
    return new Response(JSON.stringify({ ok: failed === 0, plans: plans.length, fired, failed, skippedAm }), {
      status: failed ? 502 : 200, headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
}));
