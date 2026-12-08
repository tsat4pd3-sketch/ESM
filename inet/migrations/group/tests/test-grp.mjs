// เทสต์ migration ระบบกรุ๊ปขั้น B บน PGlite (Postgres 17 ใน WASM) — รันมือ ไม่อยู่ใน npm test (ไม่เพิ่ม dependency ให้โปรเจค)
// วิธีรัน: ในโฟลเดอร์ว่างนอกโปรเจค  npm i @electric-sql/pglite@0.3  · คัดลอกไฟล์นี้ไปไว้ในโฟลเดอร์นั้น (ESM หา package จากที่อยู่ของสคริปต์)  แล้ว  node test-grp.mjs <path>/inet/migrations/group
// แก้ไฟล์ใน inet/migrations/group/ แล้วต้องรันผ่านก่อน commit · 📄 docs/modules/group-platform.md §ขั้น B
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const load = (f, db) => readFileSync(join(dir, f), 'utf8').replaceAll('current_database()', `'${db}'::text`);
const db = new PGlite();
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fails++; };

const P4 = 'a0000000-0000-4000-8000-000000002140';
const P5 = 'a0000000-0000-4000-8000-000000002150';
const ids = { A: '11111111-0000-4000-8000-000000000001', B: '11111111-0000-4000-8000-000000000002',
  D: '11111111-0000-4000-8000-000000000003', N: '11111111-0000-4000-8000-000000000004',
  M: '11111111-0000-4000-8000-000000000005' };

await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role supabase_auth_admin nologin;
create schema auth;
`);
await db.exec(`
create or replace function auth.uid() returns uuid language sql stable as $f$ select (nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'sub')::uuid $f$;
grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
create table public.org_nodes (id uuid primary key, kind text, name text, parent_id uuid, is_active boolean default true);
create table public.profiles (id uuid primary key, org_node_id uuid, full_name text);
create table public.employees (id serial primary key, org_node_id uuid, name text);
create table public.org_assignments (id serial primary key, profile_id uuid, org_node_id uuid, kind text default 'head', starts_on date, ends_on date);
create table public.four_m_logs (id serial primary key, note text);
create table public.role_permissions (id serial primary key, role text, perm text);
create table public.no_rls_table (id int);
create view public.v_4m as select * from public.four_m_logs;
do $d$ declare t text; begin
  foreach t in array array['org_nodes','profiles','employees','org_assignments','four_m_logs','role_permissions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy allow_all on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('grant all on public.%I to authenticated, service_role', t);
  end loop; end $d$;
grant all on public.v_4m to authenticated; grant usage on all sequences in schema public to authenticated, service_role;
insert into public.org_nodes values
 ('a0000000-0000-4000-8000-000000000001','company_group','TSG',null,true),
 ('a0000000-0000-4000-8000-000000002000','spg','AMF','a0000000-0000-4000-8000-000000000001',true),
 ('a0000000-0000-4000-8000-000000002100','company','TSAT','a0000000-0000-4000-8000-000000002000',true),
 ('${P4}','plant','P4','a0000000-0000-4000-8000-000000002100',true),
 ('${P5}','plant','P5','a0000000-0000-4000-8000-000000002100',true),
 ('b0000000-0000-4000-8000-000000000041','section','QA-P4','${P4}',true),
 ('b0000000-0000-4000-8000-000000000042','team','QA-P4-team','b0000000-0000-4000-8000-000000000041',true),
 ('b0000000-0000-4000-8000-000000000051','section','QA-P5','${P5}',true);
insert into public.profiles values ('${ids.A}','b0000000-0000-4000-8000-000000000042','A P4'),
 ('${ids.B}','b0000000-0000-4000-8000-000000000051','B P5'),
 ('${ids.D}','a0000000-0000-4000-8000-000000002000','D director AMF'),
 ('${ids.N}',null,'N old no node');
insert into public.employees (org_node_id, name) values ('b0000000-0000-4000-8000-000000000041','emp P4'),('b0000000-0000-4000-8000-000000000051','emp P5');
insert into public.four_m_logs (note) values ('old P4 row');
insert into public.role_permissions (role, perm) values ('admin','x');
`);

for (const f of ['20261208a_grp_core_both.sql', '20261208b_grp_claims_main.sql', '20261208c_grp_plant_scope_both.sql']) {
  try { const r = await db.exec(load(f, 'thai_summit_esm')); console.log(`▶ ${f}:`, JSON.stringify(r.at(-1)?.rows)); }
  catch (e) { ok(false, `${f} รันไม่ผ่าน: ${e.message}`); process.exit(1); }
}
// รันซ้ำต้องไม่พัง
for (const f of ['20261208a_grp_core_both.sql', '20261208b_grp_claims_main.sql', '20261208c_grp_plant_scope_both.sql']) {
  try { await db.exec(load(f, 'thai_summit_esm')); ok(true, `รันซ้ำ ${f}`); } catch (e) { ok(false, `รันซ้ำ ${f}: ${e.message}`); }
}
// บัญชีใหม่หลัง backfill ไม่ผูกโหนด
await db.exec(`insert into public.profiles values ('${ids.M}', null, 'M new no node')`);
await db.exec(load('20261208b_grp_claims_main.sql', 'thai_summit_esm'));

const q = async (sql) => (await db.query(sql)).rows;
const comp = {};
for (const k of Object.keys(ids)) comp[k] = (await q(`select grp.compute('${ids[k]}') c`))[0].c;
console.log(JSON.stringify(comp, null, 1));
ok(comp.A.home === P4 && comp.A.see.join() === P4 && comp.A.write.join() === P4, 'A (ทีมใต้ P4) = เห็น/แก้ P4');
ok(comp.B.home === P5 && comp.B.see.join() === P5, 'B (P5) = เห็นแค่ P5');
ok(comp.D.home === null && comp.D.see.length === 2 && comp.D.write.length === 0, 'D (director ผูก SPG) = เห็น 2 โรงงาน แก้ไม่ได้');
ok(comp.N.see.join() === P4 && comp.N.write.join() === P4, 'N (บัญชีเดิมไม่ผูกโหนด) = คน P4');
ok(comp.M.see.length === 0 && comp.M.home === null, 'M (บัญชีใหม่ไม่ผูกโหนด) = ไม่เห็นอะไร');

const hook = (await q(`select grp.access_token_hook('{"user_id":"${ids.B}","claims":{"sub":"${ids.B}","role":"authenticated"}}'::jsonb) e`))[0].e;
ok(hook.claims.grp?.home === P5 && hook.claims.role === 'authenticated', 'hook ใส่ claims.grp และคง claim เดิม');
const hookBad = (await q(`select grp.access_token_hook('{"user_id":"not-a-uuid","claims":{}}'::jsonb) e`))[0].e;
ok(hookBad.claims.grp?.err && hookBad.claims.grp.see.length === 0, 'hook พัง = ใส่ err + see ว่าง (ไม่ทำ login ล่ม)');

async function as(k, fn) {
  const claims = { sub: ids[k], role: 'authenticated', grp: comp[k] };
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); }
}
const err = async (sql) => { try { await db.query(sql); return null; } catch (e) { return e.message; } };

await as('B', () => db.query(`insert into public.four_m_logs (note) values ('B P5 row')`));
const rows = async (k) => as(k, async () => (await q(`select note from public.four_m_logs order by id`)).map((r) => r.note));
ok((await rows('A')).join() === 'old P4 row', 'A เห็นแค่แถว P4');
ok((await rows('B')).join() === 'B P5 row', 'B เห็นแค่แถว P5 (แถวใหม่ได้ P5 เองโดยจอไม่ส่งค่า)');
ok((await rows('D')).length === 2, 'D เห็นทั้ง 2 โรงงาน');
ok((await as('D', () => err(`insert into public.four_m_logs (note) values ('D try')`))) !== null, 'D (ดูอย่างเดียว) เพิ่มแถวไม่ได้');
ok((await as('M', () => q(`select * from public.four_m_logs`))).length === 0, 'M ไม่เห็นอะไร');
const upd = await as('B', () => q(`update public.four_m_logs set note='hacked' where note='old P4 row' returning id`));
ok(upd.length === 0, 'B แก้แถว P4 ไม่ได้ (0 แถว)');
ok((await as('B', () => err(`update public.four_m_logs set plant_node_id='${P4}' where note='B P5 row'`))) !== null, 'B ย้ายแถวตัวเองไป P4 ไม่ได้');
ok((await as('A', () => q(`select * from public.v_4m`))).length === 1, 'วิวผ่านด่านโรงงาน (A เห็น 1)');
ok((await as('B', () => q(`select id from public.profiles order by full_name`))).length === 1, 'B เห็น profile แค่ของ P5 (ตัวเอง)');
ok((await as('D', () => q(`select id from public.profiles where id='${ids.D}'`))).length === 1, 'D เห็น profile ตัวเอง (แม้ไม่ใช่โรงงานไหน)');
ok((await as('B', () => err(`update public.employees set org_node_id='b0000000-0000-4000-8000-000000000041' where name='emp P5'`))) !== null, 'B ย้ายพนักงานไปโหนด P4 ไม่ได้');
ok((await as('B', () => err(`insert into public.org_nodes values (gen_random_uuid(),'section','X','a0000000-0000-4000-8000-000000002000',true)`))) !== null, 'B สร้างโหนดใต้ SPG ไม่ได้');
ok((await as('B', () => err(`insert into public.org_nodes values (gen_random_uuid(),'team','T','b0000000-0000-4000-8000-000000000051',true)`))) === null, 'B สร้างโหนดใต้ P5 ได้');
ok((await as('B', () => err(`insert into public.org_assignments (profile_id, org_node_id) values ('${ids.B}','a0000000-0000-4000-8000-000000002000')`))) !== null, 'B มอบหมายตัวเองที่ SPG ไม่ได้ (กันยกระดับ)');
ok((await as('B', () => q(`update public.role_permissions set perm='y' returning id`))).length === 0, 'B (P5) แก้ทะเบียนกลางไม่ได้');
ok((await as('A', () => q(`update public.role_permissions set perm='y' returning id`))).length === 1, 'A (P4 = แอดมินกลาง) แก้ทะเบียนกลางได้');
ok((await as('B', () => q(`select * from public.role_permissions`))).length === 1, 'B อ่านทะเบียนกลางได้');
await db.exec(`set role service_role; insert into public.four_m_logs (note) values ('cron row'); reset role;`);
ok((await q(`select plant_node_id from public.four_m_logs where note='cron row'`))[0].plant_node_id === P4, 'ไม่มีบัตร (cron/service) = แถวลง P4');

const rb = await db.exec(load('20261208_grp_plant_scope.rollback_both.sql', 'thai_summit_esm'));
ok(rb.at(-1).rows[0]['ด่าน grp ที่เหลือ (ต้อง 0)'] === 0, 'rollback ถอดด่านหมด');
ok((await rows('B')).length === 3, 'หลัง rollback กลับเป็นพฤติกรรมเดิม (เห็นทุกแถว)');
console.log(fails ? `\n⛔ ไม่ผ่าน ${fails} ข้อ` : '\n🎉 ผ่านทุกข้อ');
process.exit(fails ? 1 : 0);
