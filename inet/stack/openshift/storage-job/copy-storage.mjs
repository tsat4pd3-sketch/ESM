#!/usr/bin/env node
// ══ ย้ายไฟล์ storage จาก Supabase cloud → storage ของ INET (ระบบชุดที่ 2 · 2 ฐาน · 04/12/2026) ══
// 📄 docs/modules/inet-migration.md §12 · คู่มือ inet/stack/README.md ขั้น 7
// 22/12/2026 (user "ย้ายรูปด้วย"): ใช้กับฐานรวม — DST_MAIN_URL = DST_DR_URL = http://esm-storage:5000 (storage ตัวเดียว · ชื่อถัง 2 ฝั่งไม่ซ้ำกัน)
//   รันจาก Job storage-job/4-copy-from-git.yaml (ดึงไฟล์นี้จาก GitHub ตรึง REF + sha256 · ไม่ใช้ ConfigMap base64 แล้ว)
//
// ใช้ (ปกติรันเป็น Job บน INET — สร้าง YAML ด้วย gen.mjs ข้างไฟล์นี้):
//   SRC_MAIN_URL=https://<main>.supabase.co SRC_MAIN_KEY=…  SRC_DR_URL=… SRC_DR_KEY=…
//   DST_MAIN_URL=http://esm-storage:5000 DST_DR_URL=http://esm-dr-storage:5000 DST_KEY=<SERVICE_ROLE_KEY ของ INET>
//   node copy-storage.mjs
// ตัวเลือก: ONLY=main|dr · BUCKETS=a,b · DRY_RUN=1 (นับอย่างเดียว ไม่ดาวน์โหลด) · CONCURRENCY=4
//          FORCE_DAYTIME=yes (ข้ามด่านเวลา — ห้ามใช้ถ้าไม่จำเป็น)
//
// 🔴 ต้นทาง = อ่านอย่างเดียว — ตัวยิงต้นทางยอมแค่ GET /bucket · POST /object/list · GET /object/authenticated
//    (คำขออื่นโยน error ก่อนออกจากเครื่อง)
// 🔴 ปลายทางห้ามเป็นของเดิม (เช็คคำ supabase.co / project id) · ห้ามทับไฟล์ที่มีอยู่ (x-upsert: false)
//    ไฟล์ชื่อเดียวกันขนาดไม่เท่า = รายงาน "ชนกัน" ให้คนตัดสิน ไม่เขียนทับ
// 🔴 รันซ้ำได้ — ข้ามไฟล์ที่ปลายทางมีแล้ว (ชื่อ + ขนาดตรง) โดยไม่ดาวน์โหลดซ้ำ (ประหยัด egress)
// 🔴 ห้ามพิมพ์ key ลง log
// · ไม่ย้าย owner: policy storage ทั้ง 2 project ไม่มีตัวไหนอ้าง owner (ตรวจ 04/12)
//   created_at ปลายทาง = วันที่ copy (ไม่มีจอไหนเรียงไฟล์ตามวันที่อัปโหลด)

const LEGACY = ['ewhdfqwfwofivojtsizn', 'eyhclzkifitbhbljgoav', 'supabase.co', 'supabase.com'];
const env = (k, d = '') => (process.env[k] ?? d).trim();
const die = (m) => { console.error(`❌ ${m}`); process.exit(1); };
const CONCURRENCY = Math.max(1, Math.min(16, Number(env('CONCURRENCY', '4')) || 4));
const DRY = env('DRY_RUN') === '1';
const PAGE = 1000;

// ── ด่านเวลา: ต้นทางเป็นเครื่องเล็ก ห้ามดึงช่วงทำงาน (จ–ส 08:00–17:30 ไทย) ──
export function inWorkHours(now = new Date()) {
  const bkk = new Date(now.getTime() + 7 * 3600e3);
  const dow = bkk.getUTCDay(); // 0 = อาทิตย์
  const hm = bkk.getUTCHours() * 100 + bkk.getUTCMinutes();
  return dow !== 0 && hm >= 800 && hm < 1730;
}

export const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');

// key แบบใหม่ของ Supabase (sb_secret_…) ไม่ใช่ JWT — ส่งที่ apikey อย่างเดียว ให้ gateway ของ cloud แปลงเอง
// key แบบเก่า (JWT service_role) / key ของ INET = ส่งทั้ง 2 หัวเหมือน supabase-js
function headers(key, extra = {}) {
  const auth = key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` };
  return { apikey: key, ...auth, ...extra };
}

async function withRetry(label, fn, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      last = e;
      if (e.noRetry) break;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
  throw new Error(`${label}: ${last?.message || last}`);
}

function httpError(res, body) {
  const e = new Error(`HTTP ${res.status} ${String(body).slice(0, 200)}`);
  e.status = res.status;
  e.noRetry = res.status >= 400 && res.status < 500 && res.status !== 429;
  e.body = String(body);
  return e;
}

// ── ตัวยิงต้นทาง: อ่านอย่างเดียว ──
export function sourceClient(base, key) {
  const root = `${base.replace(/\/+$/, '')}/storage/v1`;
  const allowed = (method, path) =>
    (method === 'GET' && (path === '/bucket' || path.startsWith('/object/authenticated/'))) ||
    (method === 'POST' && path.startsWith('/object/list/'));
  async function req(method, path, body) {
    if (!allowed(method, path)) throw new Error(`ต้นทางอ่านอย่างเดียว — ไม่ยอม ${method} ${path}`);
    const res = await fetch(root + path, {
      method,
      headers: headers(key, body ? { 'content-type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw httpError(res, await res.text());
    return res;
  }
  return {
    buckets: async () => (await req('GET', '/bucket')).json(),
    list: async (bucket, body) => (await req('POST', `/object/list/${encodeURIComponent(bucket)}`, body)).json(),
    download: async (bucket, name) => {
      const res = await req('GET', `/object/authenticated/${encodeURIComponent(bucket)}/${encPath(name)}`);
      return Buffer.from(await res.arrayBuffer());
    },
  };
}

// ── ตัวยิงปลายทาง (storage-api ตรง ไม่มี /storage/v1) ──
export function targetClient(base, key) {
  const root = base.replace(/\/+$/, '');
  const low = root.toLowerCase();
  for (const m of LEGACY) if (low.includes(m)) die(`ปลายทาง ${root} ดูเหมือนของเดิม (${m}) — หยุด ไม่เขียนอะไรทั้งสิ้น`);
  async function req(method, path, init = {}) {
    const res = await fetch(root + path, { method, ...init, headers: headers(key, init.headers) });
    if (!res.ok) throw httpError(res, await res.text());
    return res;
  }
  return {
    buckets: async () => (await req('GET', '/bucket')).json(),
    list: async (bucket, body) => (await req('POST', `/object/list/${encodeURIComponent(bucket)}`, {
      headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    })).json(),
    upload: async (bucket, name, buf, { mimetype, cacheControl }) => {
      try {
        await req('POST', `/object/${encodeURIComponent(bucket)}/${encPath(name)}`, {
          headers: {
            'content-type': mimetype || 'application/octet-stream',
            'cache-control': cacheControl || 'max-age=3600',
            'x-upsert': 'false',
          },
          body: buf,
        });
        return 'copied';
      } catch (e) {
        if (/duplicate|already exists/i.test(e.body || '') || e.status === 409) return 'exists';
        throw e;
      }
    },
  };
}

// ── ไล่ทุกไฟล์ในถัง (API คืนทีละชั้น: แถว id = null คือโฟลเดอร์) ──
export async function listAll(client, bucket) {
  const out = [];
  const stack = [''];
  while (stack.length) {
    const prefix = stack.pop();
    for (let offset = 0; ; offset += PAGE) {
      const rows = await withRetry(`list ${bucket}/${prefix}`, () =>
        client.list(bucket, { prefix, limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } }));
      for (const r of rows) {
        const full = prefix ? `${prefix}/${r.name}` : r.name;
        if (r.id === null || r.id === undefined) stack.push(full);
        else out.push({
          name: full,
          size: r.metadata?.size ?? null,
          mimetype: r.metadata?.mimetype,
          cacheControl: r.metadata?.cacheControl,
        });
      }
      if (rows.length < PAGE) break;
    }
  }
  return out;
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const it = items[i++]; await fn(it); }
  }));
}

const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;

export async function copyProject(tag, src, dst, { only = null, dry = false, log = console.log } = {}) {
  const stat = { tag, buckets: [], failed: [], conflict: [] };
  const srcBuckets = await withRetry(`${tag} รายชื่อถังต้นทาง`, () => src.buckets());
  const dstBuckets = new Set((await withRetry(`${tag} รายชื่อถังปลายทาง`, () => dst.buckets())).map((b) => b.id));
  for (const b of srcBuckets) {
    if (only && !only.includes(b.id)) continue;
    const row = { bucket: b.id, src: 0, bytes: 0, copied: 0, skipped: 0, exists: 0 };
    stat.buckets.push(row);
    if (!dstBuckets.has(b.id)) {
      stat.failed.push(`${b.id}: ปลายทางไม่มีถังนี้ — ฐานรวม: รัน Job 13 (15_storage_dr_merged.sql) ก่อน`);
      log(`❌ [${tag}] ${b.id}: ปลายทางไม่มีถัง`);
      continue;
    }
    const files = await listAll(src, b.id);
    row.src = files.length;
    row.bytes = files.reduce((s, f) => s + (f.size || 0), 0);
    const have = new Map((await listAll(dst, b.id)).map((f) => [f.name, f.size]));
    const todo = [];
    for (const f of files) {
      if (!have.has(f.name)) { todo.push(f); continue; }
      if (have.get(f.name) === f.size) row.skipped++;
      else stat.conflict.push(`${b.id}/${f.name} (ต้นทาง ${f.size} · ปลายทาง ${have.get(f.name)} ไบต์)`);
    }
    log(`▶ [${tag}] ${b.id}: ต้นทาง ${files.length} ไฟล์ (${mb(row.bytes)}) · มีแล้ว ${row.skipped} · ต้องย้าย ${todo.length}`);
    if (dry) continue;
    let done = 0;
    await pool(todo, CONCURRENCY, async (f) => {
      try {
        const buf = await withRetry(`ดาวน์โหลด ${b.id}/${f.name}`, () => src.download(b.id, f.name));
        if (f.size != null && buf.length !== f.size) throw new Error(`ขนาดไม่ตรง (คาด ${f.size} ได้ ${buf.length})`);
        const r = await withRetry(`อัปโหลด ${b.id}/${f.name}`, () => dst.upload(b.id, f.name, buf, f));
        if (r === 'exists') row.exists++; else row.copied++;
      } catch (e) {
        stat.failed.push(`${b.id}/${f.name}: ${e.message}`);
      }
      if (++done % 500 === 0) log(`  … [${tag}] ${b.id} ${done}/${todo.length}`);
    });
    log(`  ✓ [${tag}] ${b.id}: ย้ายแล้ว ${row.copied} · มีอยู่ก่อน ${row.exists}`);
  }
  return stat;
}

function report(stats, log = console.log) {
  let bad = 0;
  for (const s of stats) {
    log(`\n══ สรุป ${s.tag} ══`);
    log('ถัง | ต้นทาง | ขนาด | ย้ายรอบนี้ | มีแล้ว');
    for (const r of s.buckets) log(`${r.bucket} | ${r.src} | ${mb(r.bytes)} | ${r.copied} | ${r.skipped + r.exists}`);
    const tot = s.buckets.reduce((a, r) => ({ n: a.n + r.src, b: a.b + r.bytes }), { n: 0, b: 0 });
    log(`รวม ${tot.n} ไฟล์ · ${mb(tot.b)}`);
    if (s.conflict.length) {
      log(`⚠️ ชื่อซ้ำแต่ขนาดไม่เท่า ${s.conflict.length} ไฟล์ (ไม่ได้ทับ — ให้คนตัดสิน):`);
      s.conflict.slice(0, 50).forEach((x) => log(`   · ${x}`));
    }
    if (s.failed.length) {
      log(`❌ ล้ม ${s.failed.length} ไฟล์ (รันซ้ำได้ — จะลองเฉพาะที่ยังไม่มี):`);
      s.failed.slice(0, 50).forEach((x) => log(`   · ${x}`));
      if (s.failed.length > 50) log(`   … อีก ${s.failed.length - 50}`);
    }
    bad += s.failed.length + s.conflict.length;
  }
  return bad;
}

async function main() {
  if (env('FORCE_DAYTIME') !== 'yes' && inWorkHours()) {
    die('ตอนนี้อยู่ในเวลาทำงาน (จ–ส 08:00–17:30) — ไม่ได้แตะต้นทาง · ลบ Job แล้ว Import ใหม่หลัง 17:30');
  }
  const only = env('ONLY');
  const buckets = env('BUCKETS') ? env('BUCKETS').split(',').map((s) => s.trim()).filter(Boolean) : null;
  const projects = ['main', 'dr'].filter((t) => !only || only === t);
  if (!projects.length) die(`ONLY ต้องเป็น main หรือ dr (ได้ "${only}")`);
  const dstKey = env('DST_KEY');
  if (!dstKey || /ใส่ค่า/.test(dstKey)) die('ไม่มี DST_KEY (SERVICE_ROLE_KEY ของ INET)');

  const stats = [];
  for (const tag of projects) {
    const T = tag.toUpperCase();
    const su = env(`SRC_${T}_URL`), sk = env(`SRC_${T}_KEY`), du = env(`DST_${T}_URL`);
    for (const [k, v] of [[`SRC_${T}_URL`, su], [`SRC_${T}_KEY`, sk], [`DST_${T}_URL`, du]]) {
      if (!v || /ใส่ค่า/.test(v)) die(`ยังไม่ได้กรอก ${k}`);
    }
    if (su.replace(/\/+$/, '') === du.replace(/\/+$/, '')) die(`${tag}: ต้นทางกับปลายทางเป็นที่เดียวกัน`);
    console.log(`\n▶ ${tag}: ${new URL(su).host} → ${new URL(du).host}${DRY ? ' (DRY_RUN — นับอย่างเดียว)' : ''}`);
    stats.push(await copyProject(tag, sourceClient(su, sk), targetClient(du, dstKey), { only: buckets, dry: DRY }));
  }
  const bad = report(stats);
  console.log(bad ? `\n⚠️ จบแบบมีรายการค้าง ${bad} — แก้แล้วรันซ้ำได้` : '\n🎉 ครบทุกไฟล์');
  process.exit(bad ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('copy-storage.mjs')) {
  main().catch((e) => die(e.message));
}
