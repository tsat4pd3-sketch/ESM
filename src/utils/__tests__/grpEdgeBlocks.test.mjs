/* ด่านระบบกรุ๊ป ฝั่ง edge function (10/12) — บล็อก GRP_MODE ที่ฝังซ้ำในหลายไฟล์ (deploy ทีละไฟล์ ⇒ ใช้ไฟล์กลางไม่ได้)
   ① ทุกสำเนาต้องเหมือนกันเป๊ะ ② ชุด on_conflict ตรงทะเบียน PLANT_UNIQUE ③ upsert ใน edge ที่ชี้ unique รายโรงงานต้องอยู่ในไฟล์ที่มีบล็อก
   ④ รันบล็อกงานสแกนจริง (ถอด type ด้วย rolldown) — วนรายโรงงาน · กรองตาราง · view อ่านด้วยบัตรรายโรงงาน · ไม่ตั้ง GRP_MODE = ของเดิมเป๊ะ
   ⑤ ห้ามฝัง URL ตัวส่งของ Supabase ตายตัว (บน INET = แจ้งเตือนจากฐานสำเนาเด้งถึงคนใช้ระบบจริง)
   📄 docs/modules/group-platform.md §ขั้น B++ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHmac } from 'node:crypto';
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
  'pm-daily-scan', 'pm-plan-reminder', 'qa-fme-scan', 'shipping-phase-scan', 'store-daily-scan', 'sync-station-output', 'spc-equip-scan'];
// ตัวรับข้อมูลเข้า: บล็อกเดียวกัน แต่ไม่วนทุกโรงงาน — รันใต้ "โรงงานของต้นทาง" (grpAls.run) · เทสข้างล่าง
const INGESTS = ['ingest-energy', 'ingest-demand-mail'];
const SCAN_BLOCK_FILES = [...SCANS, ...INGESTS];
const SENDERS = ['send-notification', 'send-mtn-notification', 'send-store-notification', 'send-cqi15-notification', 'send-event-notification'];

test('grp-edge: บล็อกงานสแกนเหมือนกันทุกไฟล์ + handler ถูกครอบ', () => {
  const blocks = SCAN_BLOCK_FILES.map((f) => cut(src(f), SCAN_HEAD));
  blocks.forEach((b, i) => assert.ok(b, `${SCAN_BLOCK_FILES[i]} ไม่มีบล็อก grpScan`));
  blocks.forEach((b, i) => assert.equal(b, blocks[0], `${SCAN_BLOCK_FILES[i]} บล็อกไม่ตรงกับ ${SCANS[0]} — แก้ทุกสำเนาพร้อมกัน`));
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
      assert.ok(SCAN_BLOCK_FILES.includes(f) && map[t], `${f}: upsert ${t} on_conflict=${oc} ชี้ unique ที่แปลงเป็นรายโรงงาน — ต้องอยู่ในงานที่มีบล็อก grpScan + GRP_PLANT_CONFLICT`);
    }
  }
});

test('grp-edge: view ที่งานสแกนอ่านต้องอยู่ใน GRP_RLS_VIEWS (ไม่งั้น service key อ่านทั้งก้อนข้ามโรงงาน)', () => {
  const block = cut(src(SCANS[0]), SCAN_HEAD);
  const listed = new Set([...block.match(/GRP_RLS_VIEWS = new Set\(\[([^\]]*)\]\)/)[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]));
  assert.ok(listed.size > 0, 'อ่านรายการ GRP_RLS_VIEWS ไม่ได้');
  for (const f of SCANS) {
    const body = src(f).replace(block, '');
    const refs = [...body.matchAll(/(?:from\(|rest\/v1\/|dr(?:<[^>]*>)?\()['`]?(v_[a-z0-9_]+)/g)];
    if (f === 'store-daily-scan') assert.ok(refs.some((m) => m[1] === 'v_store_abnormal'), 'ตัวจับชื่อ view ต้องเจอ v_store_abnormal');
    for (const m of refs)
      assert.ok(listed.has(m[1]), `${f} อ่าน ${m[1]} — เติมใน GRP_RLS_VIEWS ทุกสำเนา (หรือเติมคอลัมน์ plant_node_id ใน view)`);
  }
});

/* E4 (14/12): ตารางค่าตั้งต่อไซต์มี "ค่ากรุ๊ป" อีกแถว (plant_node_id = โรงงานเดิม) ⇒ service key + กรอง plant_node_id ได้ 2 แถว (maybeSingle ล้ม)
   หรือไม่ได้ค่ากรุ๊ปเลย (โรงงานใหม่) — ต้องอ่านด้วยบัตรรายโรงงานให้ RLS เลือก (GRP_RLS_VIEWS) */
test('grp-edge: ตารางค่าตั้งต่อไซต์ (ทะเบียน 14a) ต้องอยู่ใน GRP_RLS_VIEWS ทุกตัว', () => {
  const mig = readFileSync(join(root, 'inet', 'migrations', 'group', '20261214a_grp_site_config_both.sql'), 'utf8');
  const sec = mig.slice(mig.indexOf('insert into grp.config_tables'), mig.indexOf('on conflict (db_name, table_name)'));
  const cfg = [...sec.matchAll(/\('thai_summit_(?:esm|2)',\s*'([a-z0-9_]+)'/g)].map((m) => m[1]);
  assert.ok(cfg.length >= 5, `อ่านทะเบียนตารางค่าตั้งได้ ${cfg.length} ตัว — ด่านนับผิด?`);
  const block = cut(src(SCANS[0]), SCAN_HEAD);
  const listed = new Set([...block.match(/GRP_RLS_VIEWS = new Set\(\[([^\]]*)\]\)/)[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]));
  for (const t of cfg) assert.ok(listed.has(t), `${t} อยู่ในทะเบียนค่าตั้งต่อไซต์ แต่ไม่อยู่ใน GRP_RLS_VIEWS — เติมทุกสำเนา`);
});

test('grp-edge: ห้ามฝัง URL ตัวส่งของ Supabase ตายตัว (ต้องอ่าน MAIN_URL ก่อน)', () => {
  for (const f of fns) {
    const bad = src(f).split('\n').filter((l) => /'https:\/\/[a-z]+\.supabase\.co\/functions\/v1\//.test(l) && !/Deno\.env\.get\('MAIN_URL'\)/.test(l));
    assert.deepEqual(bad, [], `${f}: ใช้ (Deno.env.get('MAIN_URL') || '<url เดิม>') + '/functions/v1/…'`);
  }
});

/* ⑤ ส่วนขยาย (15/12): URL โคนของ Supabase (/auth/v1 · /rest/v1 ของ Main ที่ฟังก์ชัน DR ใช้ตรวจ login/สิทธิ์) ก็ห้ามฝังตายตัว
   เคส: demand-mail-file · energy-meter-admin · integration-admin เคยเขียน MAIN_URL ตายตัว ⇒ บน INET token ของ INET ตอบ 401
   (แก้ 09/12 `bdefdbcbd`) · ด่านเดิมจับแค่ '/functions/v1/' จึงไม่เห็นถ้าฝังกลับมา
   กติกา: ทุกบรรทัดโค้ด (ไม่นับคอมเมนต์) ที่มี 'https://<ref>.supabase.co' ต้องอยู่หลัง Deno.env.get( บรรทัดเดียวกัน */
test('grp-edge: URL Supabase ใดๆ ในโค้ด edge ต้องมี env ครอบ (ไม่ใช่แค่ /functions/v1)', () => {
  const bad = [];
  for (const f of fns) {
    src(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (/^(\/\/|\*|\/\*)/.test(t)) return;
      const code = t.replace(/\/\/.*$/, '');
      if (!/https:\/\/[a-z0-9]+\.supabase\.co/.test(code)) return;
      if (/Deno\.env\.get\('[A-Z_]+'\)\s*\|\|\s*\(?\s*'https:\/\/[a-z0-9]+\.supabase\.co/.test(code)) return;
      bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, [], `ใช้ Deno.env.get('MAIN_URL') || '<url เดิม>' (Supabase ไม่ตั้ง = ค่าเดิมเป๊ะ · INET ตั้งใน esm-stack.yaml):\n${bad.join('\n')}`);
});

test('grp-edge: ฟังก์ชัน DR ที่ตรวจ login กับ Main อ่าน MAIN_URL + esm-dr-functions ตั้ง MAIN_URL ไว้', () => {
  for (const f of ['demand-mail-file', 'energy-meter-admin', 'integration-admin']) {
    assert.match(src(f), /const MAIN_URL = Deno\.env\.get\('MAIN_URL'\) \|\| 'https:\/\/ewhdfqwfwofivojtsizn\.supabase\.co';/, `${f}: ค่าเดิมต้องเป๊ะ`);
    assert.match(src(f), /\$\{MAIN_URL\}\/auth\/v1\/user/, `${f}: ตรวจ login ผ่าน MAIN_URL`);
  }
  const stack = readFileSync(join(root, 'inet', 'stack', 'openshift', 'esm-stack.yaml'), 'utf8').replace(/\r\n/g, '\n');
  const at = stack.indexOf('name: esm-dr-functions');
  const dr = stack.slice(at, stack.indexOf('\n---', at));
  assert.ok(at > 0 && dr.includes('SUPABASE_URL, value: "http://esm-gateway:8081"'), 'หา Deployment esm-dr-functions ไม่เจอ');
  assert.match(dr, /\n\s*- \{ name: MAIN_URL, value: "http:\/\/esm-gateway:8080" \}/, 'esm-dr-functions ต้องตั้ง MAIN_URL = ประตู Main (ไม่ตั้ง = ถอยไป Supabase จริง)');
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

const SECRET = 'test-secret-ไม่ใช่ของจริง';
const L = 'a0000000-0000-4000-8000-000000002140', P5 = 'a0000000-0000-4000-8000-000000002150';

test('grp-edge: งานสแกนวนรายโรงงาน · กรองตาราง · view อ่านด้วยบัตรรายโรงงาน · on_conflict · body ตัวส่ง', async () => {
  const seen = [];
  const stub = async (input, init) => {
    const req = new Request(input, init);
    const body = req.method === 'GET' ? null : await req.text();
    seen.push({ url: req.url, plant: req.headers.get('x-esm-plant'), auth: req.headers.get('authorization'), method: req.method, body });
    if (new URL(req.url).pathname === '/rest/v1/') return new Response(JSON.stringify({ definitions: {
      t1: { properties: { id: {}, plant_node_id: {} } }, shared: { properties: { id: {} } },
      qa_fme_obligations: { properties: { plant_node_id: {} } } } }), { status: 200 });
    return new Response('[{"x":1}]', { status: 200 });
  };
  const { mod, wrapped, restore } = await loadScanBlock({ GRP_MODE: '1', GRP_LEGACY_PLANT: L, GRP_PLANTS: `${L}, ${P5}`, JWT_SECRET: SECRET }, stub);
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
    for (const p of [L, P5]) {
      const v = seen.find((s) => s.plant === p && s.url.includes('v_store_abnormal'));
      assert.equal(v.url, 'https://db/rest/v1/v_store_abnormal?select=*', 'view: URL ไม่แตะ (ด่านในฐานกรองแทน)');
      const [h, b, sig] = v.auth.replace(/^Bearer /, '').split('.');
      assert.equal(createHmac('sha256', SECRET).update(`${h}.${b}`).digest('base64url'), sig, 'บัตรเซ็นด้วย JWT_SECRET');
      const c = JSON.parse(Buffer.from(b, 'base64url').toString());
      assert.deepEqual([c.role, c.grp.see, c.grp.write, c.grp.home], ['authenticated', [p], [], p], 'บัตร = เห็นโรงงานนี้ อย่างเดียว แก้ไม่ได้');
      assert.ok(c.exp - c.iat <= 300 && !c.sub, 'บัตรอายุสั้น · ไม่มีตัวตนคน');
      assert.ok(seen.filter((s) => s.plant === p && !s.url.includes('v_store_abnormal')).every((s) => s.auth !== v.auth), 'บัตรใช้กับ view เท่านั้น');
    }
    assert.equal(seen.filter((s) => new URL(s.url).pathname === '/rest/v1/').length, 1, 'โครงตารางอ่านครั้งเดียวต่อฐาน');

    seen.length = 0;
    const noKey = await loadScanBlock({ GRP_MODE: '1', GRP_LEGACY_PLANT: L }, stub);
    try {
      const r0 = await noKey.mod.grpScan(async () => { await noKey.wrapped('https://db/rest/v1/v_kanban_round_due'); return new Response('ok'); })(new Request('https://fn/x'));
      assert.equal(r0.status, 500, 'ไม่มี JWT_SECRET = ล้มรอบ (ไม่ปล่อยอ่าน view ทั้งก้อน)');
    } finally { noKey.restore(); globalThis.fetch = wrapped; globalThis.Deno = { env: { get: (k) => ({ GRP_MODE: '1', GRP_LEGACY_PLANT: L, GRP_PLANTS: `${L}, ${P5}`, JWT_SECRET: SECRET })[k] } }; }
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

/* ⑥ บน INET ไม่ใช้ Telegram (user 10/12) — ทุกไฟล์ที่ยิง api.telegram.org ต้องมีบล็อกตัดเดียวกัน · webhook ปิดทั้งตัว */
const TG_HEAD = '/* 🏭 ระบบกรุ๊ปบน INET ไม่ใช้ Telegram (user 10/12)';
const cutTg = (s) => {
  const a = s.indexOf(TG_HEAD);
  if (a < 0) return null;
  const end = ' as typeof fetch;\n}\n';
  const b = s.indexOf(end, a);
  return b < 0 ? null : s.slice(a, b + end.length);
};
test('grp-edge: ทุกไฟล์ที่ยิง Telegram มีบล็อกตัด (เหมือนกันทุกสำเนา) · webhook ปิดเมื่อ GRP_MODE', () => {
  const users = fns.filter((f) => src(f).includes('api.telegram.org/'));
  assert.ok(users.length >= 9, `เจอแค่ ${users.length} ไฟล์ — ด่านนับผิด?`);
  const blocks = users.map((f) => cutTg(src(f)));
  blocks.forEach((b, i) => assert.ok(b, `${users[i]} ยิง Telegram แต่ไม่มีบล็อกตัดของระบบกรุ๊ป`));
  blocks.forEach((b, i) => assert.equal(b, blocks[0], `${users[i]} บล็อกตัด Telegram ไม่ตรงกับ ${users[0]}`));
  for (const f of users) {
    const s = src(f);
    assert.ok(s.indexOf(TG_HEAD) < s.indexOf('api.telegram.org/bot'), `${f}: บล็อกตัดต้องอยู่ก่อนโค้ดที่ยิง Telegram`);
  }
  assert.match(src('telegram-webhook'), /Deno\.serve\(async \(req\) => \{\n[^\n]*\n  if \(Deno\.env\.get\('GRP_MODE'\) === '1'\) return new Response\('gone', \{ status: 410 \}\);/);
});

async function loadTgBlock(env, fetchStub) {
  const { transform } = await import('rolldown/experimental');
  const r = await transform('tg.ts', cutTg(src('send-notification')) + '\nexport {};\n', { lang: 'ts' });
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  const dir = mkdtempSync(join(tmpdir(), 'grptg-'));
  const file = join(dir, `t${Math.random().toString(36).slice(2)}.mjs`);
  writeFileSync(file, r.code);
  const prevFetch = globalThis.fetch, prevDeno = globalThis.Deno;
  globalThis.Deno = { env: { get: (k) => env[k] } };
  globalThis.fetch = fetchStub;
  try {
    await import(pathToFileURL(file).href);
    return { wrapped: globalThis.fetch, restore: () => { globalThis.fetch = prevFetch; globalThis.Deno = prevDeno; } };
  } catch (e) { globalThis.fetch = prevFetch; globalThis.Deno = prevDeno; throw e; }
}
test('grp-edge: GRP_MODE ตัด api.telegram.org ไม่ออกเน็ต (ตอบ 403 แบบ Telegram) · ที่อื่นผ่าน · ไม่ตั้ง = fetch เดิมเป๊ะ', async () => {
  const seen = [];
  const stub = async (i) => { seen.push(typeof i === 'string' ? i : i.url ?? String(i)); return new Response('net'); };
  const on = await loadTgBlock({ GRP_MODE: '1' }, stub);
  try {
    for (const u of ['https://api.telegram.org/botX/sendMessage', new URL('https://api.telegram.org/botX/sendPhoto'), new Request('https://api.telegram.org/botX/sendMediaGroup', { method: 'POST' })]) {
      const r = await on.wrapped(u, { method: 'POST' });
      assert.equal(r.status, 403);
      const j = await r.json();
      assert.equal(j.ok, false);
    }
    assert.equal(seen.length, 0, 'ห้ามออกเน็ตไป Telegram');
    assert.equal(await (await on.wrapped('http://esm-gateway:8080/rest/v1/x')).text(), 'net');
    assert.deepEqual(seen, ['http://esm-gateway:8080/rest/v1/x']);
  } finally { on.restore(); }
  const off = await loadTgBlock({}, stub);
  try { assert.equal(off.wrapped, stub); } finally { off.restore(); }
});

test('grp-edge: ingest-energy รันใต้โรงงานของต้นทาง · secret กลางผูกโรงงานเดิม · Supabase ไม่ขอคอลัมน์ plant_node_id', () => {
  const s = src('ingest-energy');
  assert.ok(s.includes('    return grpAls!.run(src.plant, () => receive(sb, req, src));\n  }\n  return receive(sb, req, src);'),
    'ต้องรันส่วนที่เหลือใต้ grpAls.run(src.plant) เมื่อ GRP_MODE');
  assert.ok(s.includes("select(GRP_MODE ? 'id, is_paused, plant_node_id' : 'id, is_paused')"), 'Supabase (ไม่ตั้ง GRP_MODE) ต้องขอคอลัมน์ชุดเดิม');
  assert.ok(s.includes("if (GRP_MODE) q = q.eq('plant_node_id', GRP_LEGACY);"), 'secret กลางต้องผูกโรงงานเดิม');
  const head = s.slice(s.indexOf('Deno.serve('), s.indexOf('const src = await identify'));
  assert.ok(!head.includes('grpAls!.run('), 'หาต้นทางต้องทำก่อนเข้าโรงงาน (ค้นทุกโรงงาน)');
});

test('grp-edge: ingest-demand-mail รันใต้โรงงานของ token · demand-mail-file หาแถวด้วยบัตรผู้ใช้ (GRP_MODE) · Supabase ทางเดิม', () => {
  const m = src('ingest-demand-mail');
  assert.ok(m.includes("select(GRP_MODE ? 'id, plant_node_id' : 'id')"), 'Supabase ต้องขอคอลัมน์ชุดเดิม');
  assert.ok(m.includes('    return grpAls!.run(tok.plant_node_id, () => receive(sb, req));\n  }\n  return receive(sb, req);'), 'ต้องรันใต้โรงงานของ token');
  const f = src('demand-mail-file');
  assert.ok(f.includes("const rowDb = Deno.env.get('GRP_MODE') === '1'") && f.includes("await rowDb.from('demand_mail_inbox')"),
    'GRP_MODE ต้องหาแถวด้วยบัตรผู้ใช้ (ไม่งั้นเปิดไฟล์โรงงานอื่นได้ด้วย id)');
  assert.ok(f.includes(': sb;'), 'ไม่ตั้ง GRP_MODE = service key ตามเดิม');
});
