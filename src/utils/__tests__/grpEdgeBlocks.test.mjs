/* ด่านระบบกรุ๊ป ฝั่ง edge function (10/12) — บล็อก GRP_MODE ที่ฝังซ้ำในหลายไฟล์ (deploy ทีละไฟล์ ⇒ ใช้ไฟล์กลางไม่ได้)
   ① ทุกสำเนาต้องเหมือนกันเป๊ะ ② ชุด on_conflict ตรงทะเบียน PLANT_UNIQUE ③ upsert ใน edge ที่ชี้ unique รายโรงงานต้องอยู่ในไฟล์ที่มีบล็อก
   ④ รันบล็อกงานสแกนจริง (ถอด type ด้วย rolldown) — วนรายโรงงาน · กรองตาราง · view ไม่แยก = ว่าง · ไม่ตั้ง GRP_MODE = ของเดิมเป๊ะ
   ⑤ ห้ามฝัง URL ตัวส่งของ Supabase ตายตัว (บน INET = แจ้งเตือนจากฐานสำเนาเด้งถึงคนใช้ระบบจริง)
   📄 docs/modules/group-platform.md §ขั้น B++ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PLANT_UNIQUE } from '../grpPlantUnique.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FN = join(root, 'supabase', 'functions');
const src = (f) => readFileSync(join(FN, f, 'index.ts'), 'utf8').replace(/\r\n/g, '\n');
const fns = readdirSync(FN, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_')).map((d) => d.name)
  .filter((d) => { try { src(d); return true; } catch { return false; } });

const SCAN_HEAD = '/* 🏭 ระบบกรุ๊ปบน INET — env `GRP_MODE=1` เท่านั้น (Supabase ไม่ตั้ง ⇒ grpScan';
const SEND_HEAD = '/* 🏭 ระบบกรุ๊ปบน INET — env `GRP_MODE=1` ตั้งเฉพาะ esm-functions บน INET';
const cut = (s, head) => {
  const a = s.indexOf(head);
  if (a < 0) return null;
  const end = ' as H;\n}\n';
  const b = s.indexOf(end, a);
  return b < 0 ? null : s.slice(a, b + end.length);
};
const SCANS = ['daily-4m-summary', 'downtime-open-scan', 'downtime-qa-hold-scan', 'kanban-round-scan', 'mtn-daily-summary', 'mtn-pr-weekly',
  'pm-daily-scan', 'pm-plan-reminder', 'qa-fme-scan', 'shipping-phase-scan', 'store-daily-scan'];
const SENDERS = ['send-notification', 'send-mtn-notification', 'send-store-notification', 'send-cqi15-notification', 'send-event-notification'];

test('grp-edge: บล็อกงานสแกนเหมือนกันทุกไฟล์ + handler ถูกครอบ', () => {
  const blocks = SCANS.map((f) => cut(src(f), SCAN_HEAD));
  blocks.forEach((b, i) => assert.ok(b, `${SCANS[i]} ไม่มีบล็อก grpScan`));
  blocks.forEach((b, i) => assert.equal(b, blocks[0], `${SCANS[i]} บล็อกไม่ตรงกับ ${SCANS[0]} — แก้ทุกสำเนาพร้อมกัน`));
  for (const f of SCANS) assert.match(src(f), /\nDeno\.serve\(grpScan\(async \(/, `${f} ต้องครอบ handler ด้วย grpScan`);
});

test('grp-edge: บล็อกตัวส่งแจ้งเตือนเหมือนกันทุกไฟล์ + client/handler ผ่านตัวครอบ', () => {
  const blocks = SENDERS.map((f) => cut(src(f), SEND_HEAD));
  blocks.forEach((b, i) => assert.ok(b, `${SENDERS[i]} ไม่มีบล็อก grpServe`));
  blocks.forEach((b, i) => assert.equal(b, blocks[0], `${SENDERS[i]} บล็อกไม่ตรงกับ ${SENDERS[0]}`));
  for (const f of SENDERS) {
    assert.match(src(f), /\n(Deno\.)?serve\(grpServe\(async \(/, `${f} ต้องครอบ handler ด้วย grpServe`);
    assert.ok(!/=\s*createClient\(\s*(Deno\.env\.get\('SUPABASE_URL'\)|SUPABASE_URL)/.test(src(f).replace(cut(src(f), SEND_HEAD), '')),
      `${f}: client service ต้องสร้างผ่าน grpClient`);
  }
});

test('grp-edge: GRP_PLANT_CONFLICT ⊂ ทะเบียน PLANT_UNIQUE · upsert ใน edge ที่ชี้ unique รายโรงงานต้องถูกเติม', () => {
  const block = cut(src(SCANS[0]), SCAN_HEAD);
  const map = Object.fromEntries([...block.match(/GRP_PLANT_CONFLICT: Record<string, string> = \{([^}]*)\}/)[1]
    .matchAll(/(\w+): '([^']+)'/g)].map((m) => [m[1], m[2]]));
  const reg = new Map(PLANT_UNIQUE.map((r) => { const [, t, , c] = r.split('|'); return [`${t}|${c.split(',').sort().join()}`, true]; }));
  for (const [t, c] of Object.entries(map)) assert.ok(reg.has(`${t}|${c.split(',').sort().join()}`), `${t}(${c}) ไม่อยู่ใน PLANT_UNIQUE`);
  const regTables = new Map(PLANT_UNIQUE.map((r) => { const [, t, , c] = r.split('|'); return [t, c]; }));
  for (const f of fns) {
    const s = src(f);
    for (const m of s.matchAll(/from\('([a-z0-9_]+)'\)[\s\S]{0,400}?\.upsert\([\s\S]{0,400}?onConflict:\s*'([^']+)'/g)) {
      const [, t, oc] = m;
      if (!regTables.has(t)) continue;
      const hit = PLANT_UNIQUE.some((r) => { const [, tt, , c] = r.split('|'); return tt === t && c.split(',').sort().join() === oc.split(',').sort().join(); });
      if (!hit) continue;
      assert.ok(SCANS.includes(f) && map[t], `${f}: upsert ${t} on_conflict=${oc} ชี้ unique ที่แปลงเป็นรายโรงงาน — ต้องอยู่ในงานที่มีบล็อก grpScan + GRP_PLANT_CONFLICT`);
    }
  }
});

test('grp-edge: ห้ามฝัง URL ตัวส่งของ Supabase ตายตัว (ต้องอ่าน MAIN_URL ก่อน)', () => {
  for (const f of fns) {
    const bad = src(f).split('\n').filter((l) => /'https:\/\/[a-z]+\.supabase\.co\/functions\/v1\//.test(l) && !/Deno\.env\.get\('MAIN_URL'\)/.test(l));
    assert.deepEqual(bad, [], `${f}: ใช้ (Deno.env.get('MAIN_URL') || '<url เดิม>') + '/functions/v1/…'`);
  }
});

async function loadScanBlock(env, fetchStub) {
  const { transform } = await import('rolldown/experimental');
  const ts = cut(src(SCANS[0]), SCAN_HEAD) + '\nexport { grpScan, grpAls };\n';
  const r = await transform('blk.ts', ts, { lang: 'ts' });
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  const dir = mkdtempSync(join(tmpdir(), 'grpblk-'));
  const file = join(dir, `b${Math.random().toString(36).slice(2)}.mjs`);
  writeFileSync(file, r.code);
  const prevFetch = globalThis.fetch, prevDeno = globalThis.Deno;
  globalThis.Deno = { env: { get: (k) => env[k] } };
  globalThis.fetch = fetchStub;
  try {
    const mod = await import(pathToFileURL(file).href);
    return { mod, wrapped: globalThis.fetch, restore: () => { globalThis.fetch = prevFetch; globalThis.Deno = prevDeno; } };
  } catch (e) { globalThis.fetch = prevFetch; globalThis.Deno = prevDeno; throw e; }
}

const L = 'a0000000-0000-4000-8000-000000002140', P5 = 'a0000000-0000-4000-8000-000000002150';

test('grp-edge: งานสแกนวนรายโรงงาน · กรองตาราง · view ไม่แยก = ว่างนอกโรงงานเดิม · on_conflict · body ตัวส่ง', async () => {
  const seen = [];
  const stub = async (input, init) => {
    const req = new Request(input, init);
    const body = req.method === 'GET' ? null : await req.text();
    seen.push({ url: req.url, plant: req.headers.get('x-esm-plant'), method: req.method, body });
    if (new URL(req.url).pathname === '/rest/v1/') return new Response(JSON.stringify({ definitions: {
      t1: { properties: { id: {}, plant_node_id: {} } }, shared: { properties: { id: {} } },
      qa_fme_obligations: { properties: { plant_node_id: {} } } } }), { status: 200 });
    return new Response('[{"x":1}]', { status: 200 });
  };
  const { mod, wrapped, restore } = await loadScanBlock({ GRP_MODE: '1', GRP_LEGACY_PLANT: L, GRP_PLANTS: `${L}, ${P5}` }, stub);
  try {
    const got = {};
    const h = mod.grpScan(async () => {
      const p = mod.grpAls.getStore();
      await wrapped('https://db/rest/v1/t1?select=id');
      await wrapped('https://db/rest/v1/shared?select=id');
      got[p] = await (await wrapped('https://db/rest/v1/v_store_abnormal?select=*')).text();
      await wrapped('https://db/rest/v1/qa_fme_obligations?on_conflict=line_name,work_date,shift,mat_no,stage,seq', { method: 'POST', body: '[]' });
      await wrapped('https://m/functions/v1/send-notification', { method: 'POST', body: '{"event":"x"}' });
      await wrapped('https://api.telegram.org/botX/sendMessage', { method: 'POST', body: '{"text":"t"}' });
      return new Response('ok');
    });
    const res = await h(new Request('https://fn/x', { method: 'POST' }));
    const out = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(out.plants.map((p) => p.plant), [L, P5], 'วนครบทุกโรงงานตามลำดับ');
    for (const p of [L, P5]) {
      const mine = seen.filter((s) => s.plant === p);
      assert.ok(mine.find((s) => s.url.startsWith('https://db/rest/v1/t1?') && s.url.includes(`plant_node_id=eq.${p}`)), 'ตารางแยกโรงงาน = กรอง');
      assert.ok(mine.find((s) => s.url === 'https://db/rest/v1/shared?select=id'), 'ทะเบียนกลาง = ไม่แตะ');
      assert.ok(mine.find((s) => s.url.includes('qa_fme_obligations') && s.url.includes('on_conflict=plant_node_id%2Cline_name')), 'on_conflict เติมโรงงาน');
      assert.equal(JSON.parse(mine.find((s) => s.url.includes('/functions/v1/')).body).plant_node_id, p, 'ตัวส่งได้โรงงานใน body');
    }
    const tg = seen.filter((s) => s.url.includes('telegram'));
    assert.ok(tg.length === 2 && tg.every((s) => s.plant === null && s.body === '{"text":"t"}'), 'ปลายทางภายนอก (Telegram) = ไม่แนบ header · ไม่แตะ body');
    assert.equal(got[L], '[{"x":1}]', 'view ไม่แยก: โรงงานเดิมเห็นเหมือนเดิม');
    assert.equal(got[P5], '[]', 'view ไม่แยก: โรงงานอื่น = ว่าง (ไม่รั่ว)');
    assert.equal(seen.filter((s) => new URL(s.url).pathname === '/rest/v1/').length, 1, 'โครงตารางอ่านครั้งเดียวต่อฐาน');

    seen.length = 0;
    const one = await mod.grpScan(async () => { await wrapped('https://db/rest/v1/t1'); return new Response('ok'); })(
      new Request('https://fn/x', { method: 'POST', body: JSON.stringify({ plant_node_id: P5 }) }));
    assert.deepEqual((await one.json()).plants.map((p) => p.plant), [P5], 'body ระบุโรงงาน = รอบเดียว');

    const bad = await mod.grpScan(async () => new Response('x', { status: 500 }))(new Request('https://fn/x'));
    assert.equal(bad.status, 500, 'รอบไหนล้ม = ทั้งงานตอบ 500 (ไม่กลืน)');
    assert.equal(await wrapped('https://db/rest/v1/t1').then((r) => r.status), 200);
    assert.equal(seen.at(-1).plant, null, 'นอกรอบสแกน = ไม่แนบโรงงาน');
  } finally { restore(); }
});

test('grp-edge: ไม่ตั้ง GRP_MODE (Supabase) = handler เดิม · fetch เดิมเป๊ะ', async () => {
  const stub = async () => new Response('');
  const { mod, wrapped, restore } = await loadScanBlock({}, stub);
  try {
    const h = async () => new Response('ok');
    assert.equal(mod.grpScan(h), h);
    assert.equal(wrapped, stub);
    assert.equal(mod.grpAls, null);
  } finally { restore(); }
});
