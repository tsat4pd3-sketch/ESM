// เทสต์ migration ระบบกรุ๊ปขั้น B บน PGlite (Postgres 17 ใน WASM) — รันมือ ไม่อยู่ใน npm test (ไม่เพิ่ม dependency ให้โปรเจค)
// วิธีรัน: ในโฟลเดอร์ว่างนอกโปรเจค  npm i @electric-sql/pglite@0.3  · คัดลอกไฟล์นี้ไปไว้ในโฟลเดอร์นั้น (ESM หา package จากที่อยู่ของสคริปต์)  แล้ว  node test-grp.mjs <path>/inet/migrations/group
// แก้ไฟล์ใน inet/migrations/group/ แล้วต้องรันผ่านก่อน commit · 📄 docs/modules/group-platform.md §ขั้น B
import { PGlite } from '@electric-sql/pglite';
import { readFileSync as readRaw } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
// Windows checkout = CRLF · ของจริงที่ Job ดึงจาก GitHub = LF ⇒ เทสกับ LF เสมอ
const readFileSync = (p, e) => readRaw(p, e).replace(/\r\n/g, '\n');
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
create table public.org_nodes (id uuid primary key, kind text, name text, parent_id uuid, is_active boolean default true, code text, sort_order int);
create table public.profiles (id uuid primary key, org_node_id uuid, full_name text, role text, account_kind text default 'person', is_dept_admin boolean default false);
create table public.employees (id serial primary key, org_node_id uuid, name text);
create table public.org_assignments (id serial primary key, profile_id uuid, org_node_id uuid, kind text default 'head', starts_on date, ends_on date);
create table public.four_m_logs (id serial primary key, note text);
create table public.role_permissions (id serial primary key, role text, perm text, permission_key text, allowed boolean not null default false,
  updated_at timestamptz default now(), updated_by uuid, constraint role_permissions_role_permission_key_key unique (role, permission_key));
create table public.no_rls_table (id int);
create table public.notifications (id serial primary key, user_id uuid, title text);
create table public.production_lines (id serial primary key, name text constraint production_lines_name_key unique);
create table public.su_items (id serial primary key, mat_no text, name text);
create unique index su_items_mat_no_key on public.su_items (mat_no);
create table public.wip_replenish_requests (id serial primary key, line_name text, mat_no text, status text);
create unique index wip_replenish_open_per_part_uniq on public.wip_replenish_requests (line_name, mat_no) where status = 'open';
create table public.kpi_base_inputs (id serial primary key, year int, month int, scope_kind text, var_key text, scope_value text);
create unique index kpi_base_inputs_uniq on public.kpi_base_inputs (year, month, scope_kind, var_key, coalesce(scope_value, ''));
create view public.v_4m as select * from public.four_m_logs;
do $d$ declare t text; begin
  foreach t in array array['org_nodes','profiles','employees','org_assignments','four_m_logs','role_permissions','notifications','production_lines','su_items','wip_replenish_requests','kpi_base_inputs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy allow_all on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('grant all on public.%I to authenticated, service_role', t);
  end loop; end $d$;
grant all on public.v_4m to authenticated; grant usage on all sequences in schema public to authenticated, service_role;
create schema storage; grant usage on schema storage to authenticated, anon, service_role;
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create policy objects_all on storage.objects for all to authenticated using (true) with check (true);
grant all on storage.objects to authenticated, service_role;
insert into storage.objects (bucket_id, name) values ('pm-images', 'old/legacy.jpg');
create table public.notification_settings (id int primary key, bot_token text, vapid_public_key text);
insert into public.notification_settings values (1, '123:REAL', 'pub');
create table public.telegram_channels (id serial primary key, chat_id text, is_active boolean not null default true);
insert into public.telegram_channels (chat_id, is_active) values ('-1001', true), ('-1002', false);
create table public.station_output_rollup (work_date date not null, line_name text not null, shift text not null, qty_ok int default 0, primary key (work_date, line_name, shift));
insert into public.station_output_rollup values ('2026-12-01', '060', 'day', 5);
alter table public.station_output_rollup enable row level security;
create policy allow_all on public.station_output_rollup for all to authenticated using (true) with check (true);
grant all on public.station_output_rollup to authenticated, service_role;
create function public.fn_put_rollup(p_line text, p_qty int) returns void language sql security definer set search_path = '' as $f$
  insert into public.station_output_rollup (work_date, line_name, shift, qty_ok) values ('2026-12-01', p_line, 'day', p_qty)
  on conflict (work_date, line_name, shift) do update set qty_ok = excluded.qty_ok $f$;
grant execute on function public.fn_put_rollup(text, int) to authenticated;
create function public.set_bot_token(p_token text) returns void language sql security definer as 'update public.notification_settings set bot_token = p_token';
grant execute on function public.set_bot_token(text) to anon, authenticated;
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
-- ฟังก์ชัน DEFINER แบบที่มีในฐานจริง (ขั้น B+ · 20261209a)
create table auth.users (id uuid primary key, email text, created_at timestamptz default now(), last_sign_in_at timestamptz);
insert into auth.users (id, email) values ('${ids.A}','a@x'),('${ids.B}','b@x'),('${ids.D}','d@x'),('99999999-0000-4000-8000-000000000009','orphan@x');
create table public.audit_log (id serial primary key, note text);
alter table public.audit_log enable row level security;
create policy read_own on public.audit_log for select to authenticated using (true);
grant select on public.audit_log to authenticated;
create function public.count_4m() returns table(n bigint) language sql stable security definer set search_path = '' as
  $f$ select count(*) from public.four_m_logs $f$;
create function public.rename_4m(p_note text, p_new text) returns jsonb language plpgsql security definer set search_path = '' as
  $f$ declare k int; begin update public.four_m_logs set note = p_new where note = p_note; get diagnostics k = row_count; return jsonb_build_object('n', k); end $f$;
create function public.can_x() returns boolean language sql stable security definer set search_path = '' as
  $f$ select exists (select 1 from public.role_permissions) $f$;
create function public.get_auth_users() returns table(id uuid, email text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone)
  language plpgsql security definer set search_path = '' as
  $f$ begin
    if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') then raise exception 'forbidden: admin only'; end if;
    return query select u.id, u.email::text, u.created_at, u.last_sign_in_at from auth.users u order by u.created_at;
  end $f$;
-- ขั้น B++ (20261210a): pg_net จำลอง + ตัวสแกนแจ้งเตือน + ตัวโอนประวัติ
create schema net;
create table net.calls (id serial primary key, url text, body jsonb);
create function net.http_post(url text, headers jsonb default '{}'::jsonb, body jsonb default '{}'::jsonb) returns bigint
  language sql security definer as $f$ insert into net.calls (url, body) values (url, body) returning id::bigint $f$;
create function public.fn_scan() returns jsonb language plpgsql security definer set search_path = '' as
  $f$ declare k int; begin
    select count(*) into k from public.four_m_logs;
    perform net.http_post(url := 'http://127.0.0.1:9/x', headers := '{}'::jsonb, body := jsonb_build_object('event', 'scan', 'n', k));
    return jsonb_build_object('n', k);
  end $f$;
create function public.fn_lpa_mgmt_scan(p_shift text, p_force boolean, p_dry boolean) returns jsonb language sql security definer set search_path = '' as
  $f$ select '{}'::jsonb $f$;
grant execute on function public.fn_lpa_mgmt_scan(text,boolean,boolean) to anon, authenticated;
create table public.doc_by (id serial primary key, made_by uuid references public.profiles(id));
insert into public.doc_by (made_by) values ('${ids.B}');
create function public.fn_profile_reassign_refs(p_from uuid, p_to uuid) returns table(tbl text, col text, n bigint)
  language plpgsql security definer set search_path = '' as $f$ begin return; end $f$;
revoke execute on function public.fn_profile_reassign_refs(uuid,uuid) from public;
create function public.su_import_x(p_mat text, p_name text) returns int language plpgsql security definer set search_path = '' as
  $f$ begin insert into public.su_items (mat_no, name) values (p_mat, p_name)
      ON CONFLICT ( mat_no ) do update set name = excluded.name; return 1; end $f$;
grant execute on function public.su_import_x(text, text) to authenticated;
create function public.notify_recipients(p_event text, p_section text default null, p_team text default null, p_line text default null)
  returns setof uuid language sql stable security definer set search_path = '' as $f$ select id from public.profiles $f$;
create function public.fn_audit() returns trigger language plpgsql security definer set search_path = '' as
  $f$ begin insert into public.audit_log (note) values ('audit ' || new.note); return new; end $f$;
create trigger t_audit after insert on public.four_m_logs for each row execute function public.fn_audit();
grant execute on function public.count_4m(), public.rename_4m(text, text), public.can_x(), public.get_auth_users() to authenticated, service_role;
-- has_perm / wf_profile_has_perm เนื้อเดียวกับฐานจริง (Main 11/12 · ตัด ::user_role เพราะเทสใช้ text)
create function public.has_perm(perm_key text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select case when p.account_kind = 'shared' and perm_key like '%:delete' then false
    else p.role = 'admin' or exists (select 1 from role_permissions rp where rp.role = p.role and rp.permission_key = perm_key and rp.allowed)
      or (coalesce(p.is_dept_admin, false) and perm_key not like 'page:%'
          and exists (select 1 from role_permissions rp where rp.role = 'dept_admin' and rp.permission_key = perm_key and rp.allowed))
    end from profiles p where p.id = auth.uid()), false) $f$;
create function public.wf_profile_has_perm(p_uid uuid, p_key text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select case when p.account_kind = 'shared' and p_key like '%:delete' then false
    else p.role = 'admin' or exists (select 1 from role_permissions rp where rp.role = p.role and rp.permission_key = p_key and rp.allowed)
      or (coalesce(p.is_dept_admin, false) and p_key not like 'page:%'
          and exists (select 1 from role_permissions rp where rp.role = 'dept_admin' and rp.permission_key = p_key and rp.allowed))
    end from profiles p where p.id = p_uid), false) $f$;
grant execute on function public.has_perm(text), public.wf_profile_has_perm(uuid, text) to authenticated;
-- E4: ตารางค่าตั้งแถวเดียว (policy เหมือนฐานจริง Main qa_fme_config · DR dt_alert_config)
create table public.qa_fme_config (id int primary key default 1, is_enabled boolean not null default false,
  first_due_min int not null default 15, updated_by text);
insert into public.qa_fme_config (id, is_enabled, first_due_min) values (1, true, 20);
alter table public.qa_fme_config enable row level security;
create policy qa_fme_cfg_select on public.qa_fme_config for select to authenticated using (true);
create policy qa_fme_cfg_update on public.qa_fme_config for update to authenticated
  using ((select public.has_perm('qa:manage'))) with check ((select public.has_perm('qa:manage')));
grant select, update on public.qa_fme_config to authenticated; grant all on public.qa_fme_config to service_role;
create table public.dt_alert_config (id int primary key default 1, open_alert_min int not null default 15, updated_at timestamptz not null default now());
insert into public.dt_alert_config (id, open_alert_min) values (1, 30);
alter table public.dt_alert_config enable row level security;
create policy dt_alert_config_all on public.dt_alert_config for all to anon, authenticated using (true) with check (true);
grant all on public.dt_alert_config to anon, authenticated, service_role;
-- E5: ทะเบียนเอกสาร (policy/constraint ชื่อเดียวกับฐานจริง Main) · 08c ติดด่านโรงงานให้เหมือนของจริง
create table public.doc_forms (id uuid primary key default gen_random_uuid(), doc_key text not null unique, form_code text, rev text,
  logo_url text, is_active boolean not null default true, updated_at timestamptz not null default now());
insert into public.doc_forms (doc_key, form_code, rev) values ('lpa', 'FM-LPA-01', 'Rev.01'), ('mo', 'FM-MO-01', 'Rev.02');
create table public.doc_form_scopes (id uuid primary key default gen_random_uuid(),
  doc_key text not null references public.doc_forms(doc_key) on delete cascade, section text not null, unique (doc_key, section));
insert into public.doc_form_scopes (doc_key, section) values ('lpa', 'QA-P4');
do $d$ declare t text; begin
  foreach t in array array['doc_forms', 'doc_form_scopes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_read', t);
    execute format($p$create policy %I on public.%I for all to authenticated using (has_perm('doc_forms:manage') or has_perm('four_m:manage_docs'))
                      with check (has_perm('doc_forms:manage') or has_perm('four_m:manage_docs'))$p$, t || '_all', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop; end $d$;
-- D4: ปฏิทินบริษัท (pk work_date + policy has_perm เหมือนฐานจริง Main) · 08c ติดด่านโรงงาน · 10g เปลี่ยน pk เป็นรายโรงงาน
create table public.company_calendar (work_date date not null constraint company_calendar_pkey primary key,
  day_type text not null default 'working', note text, updated_at timestamptz not null default now());
insert into public.company_calendar (work_date, day_type, note) values ('2026-12-05', 'ot2', 'วันพ่อ'), ('2026-12-31', 'ot2', 'สิ้นปี');
alter table public.company_calendar enable row level security;
create policy company_calendar_select on public.company_calendar for select to authenticated using (true);
create policy company_calendar_write on public.company_calendar for all to authenticated
  using ((select has_perm('company_calendar:edit'))) with check ((select has_perm('company_calendar:edit')));
grant select, insert, update, delete on public.company_calendar to authenticated; grant all on public.company_calendar to service_role;
`);

// E1: แอดมินเดิมของ P4 (ถูก backfill เป็น admin ไซต์ P4 ตอนรัน 12b)
await db.exec(`update public.profiles set role = 'admin' where id = '${ids.A}'`);
const FILES = ['20261208a_grp_core_both.sql', '20261208b_grp_claims_main.sql', '20261208c_grp_plant_scope_both.sql', '20261209a_grp_definer_both.sql', '20261210a_grp_system_jobs_both.sql', '20261210b_grp_notify_main.sql', '20261210c_grp_plant_unique_both.sql', '20261210d_grp_service_plant_both.sql', '20261210e_grp_storage_plant_both.sql', '20261210f_grp_no_telegram_main.sql', '20261210g_grp_plant_pkey_both.sql', '20261211a_grp_org_tree_scope_main.sql', '20261212a_grp_site_admin_both.sql', '20261212b_grp_site_admin_main.sql', '20261213a_grp_site_perms_main.sql', '20261214a_grp_site_config_both.sql', '20261215a_grp_site_docs_main.sql'];
for (const f of FILES) {
  try { const r = await db.exec(load(f, 'thai_summit_esm')); console.log(`▶ ${f}:`, JSON.stringify(r.at(-1)?.rows)); }
  catch (e) { ok(false, `${f} รันไม่ผ่าน: ${e.message}`); process.exit(1); }
}
// รันซ้ำต้องไม่พัง
for (const f of FILES) {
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
// บัตรชั่วคราวของงานสแกน (edge grpScan · ไม่มี sub · เห็นโรงงานเดียว · แก้ไม่ได้) อ่าน view ที่ไม่มีคอลัมน์โรงงาน
const scanTok = async (sql) => { await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ role: 'authenticated', grp: { v: 1, see: [P5], write: [], home: P5 } })}', false);`);
  try { return await db.query(sql); } finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); } };
ok((await scanTok(`select note from public.v_4m`)).rows.map((r) => r.note).join() === 'B P5 row', 'บัตรงานสแกน P5 อ่าน view = แถว P5 เท่านั้น');
ok(await scanTok(`insert into public.four_m_logs (note) values ('scan try')`).then(() => false, () => true), 'บัตรงานสแกน (write ว่าง) เขียนไม่ได้');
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

// ── ขั้น B+ : ฟังก์ชัน DEFINER ผ่านด่านโรงงาน ──
const owner = async (fn) => (await q(`select o.rolname r from pg_proc p join pg_roles o on o.oid=p.proowner where p.oid='${fn}'::regprocedure`))[0].r;
ok(await owner('public.count_4m()') === 'grp_definer', 'ตัวคืนยอดรวม → ย้ายเจ้าของไป grp_definer');
ok(await owner('public.rename_4m(text,text)') === 'grp_definer', 'ตัวเขียนรับค่าจาก client → ย้าย');
ok(await owner('public.fn_audit()') === 'grp_definer', 'trigger DEFINER → ย้าย');
ok(await owner('public.can_x()') !== 'grp_definer', 'ตัวช่วยสิทธิ์ boolean → คงเดิม (กัน policy วน)');
ok(await owner('public.get_auth_users()') !== 'grp_definer', 'แตะ auth.users → คงเดิม');
const keepList = (await q(`select string_agg(fn, ',') s from grp.definer_owners where not moved and why <> 'ตัวช่วยสิทธิ์ค่าเดี่ยว'`))[0].s;
ok(keepList.includes('get_auth_users'), 'ตัวที่คงเดิมและคืนแถว ขึ้นรายการ "ต้องไล่มือ"');
const total = Number((await q(`select count(*) n from public.four_m_logs`))[0].n);
const seen = async (k) => Number((await as(k, () => q(`select count(*) n from public.four_m_logs`)))[0].n);
const via = async (k) => Number((await as(k, () => q(`select n from public.count_4m()`)))[0].n);
ok(await via('A') === await seen('A') && await via('A') < total, 'A เรียกยอดรวม = เท่าที่ A เห็นเอง (P4) ไม่ใช่ทั้งฐาน');
ok(await via('B') === 1, 'B เรียกยอดรวม = เห็นแค่ P5');
ok(await via('D') === total, 'D (director) เรียกยอดรวม = 2 โรงงาน');
ok(Number((await q(`select n from public.count_4m()`))[0].n) === total, 'ระบบเรียก (ไม่มีผู้ใช้) = เห็นทุกแถวเหมือนเดิม');
await db.exec(`set role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', false);`);
ok(Number((await q(`select n from public.count_4m()`))[0].n) === total, 'service_role เรียก = เห็นทุกแถว');
await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
// policy เดิมที่เรียกฟังก์ชันซ้อน (เสี่ยงวน) ต้องไม่ถูกประเมินเมื่อ grp_definer อ่าน — permissive (true) พับทั้ง OR ทิ้ง
await db.exec(`create function public.boom() returns boolean language plpgsql as $b$ begin raise exception 'policy เดิมถูกประเมิน'; end $b$;
  create policy zz_boom on public.four_m_logs for select to public using (public.boom());`);
ok((await as('A', () => err(`select n from public.count_4m()`))) === null, 'grp_definer ไม่ประเมิน policy เดิม (กัน policy เรียกฟังก์ชันวนไม่จบ)');
await db.exec(`drop policy zz_boom on public.four_m_logs; drop function public.boom();`);
const hack = await as('B', () => q(`select public.rename_4m('old P4 row', 'hacked by B') r`));
ok(hack[0].r.n === 0, 'B ใช้ฟังก์ชันเขียนแก้แถว P4 ไม่ได้ (0 แถว)');
const own = await as('B', () => q(`select public.rename_4m('B P5 row', 'B P5 row') r`));
ok(own[0].r.n === 1, 'B ใช้ฟังก์ชันเขียนแก้แถวตัวเองได้ (หน้าที่เดิมไม่พัง)');
await as('B', () => db.query(`insert into public.four_m_logs (note) values ('B second')`));
const au = (await q(`select plant_node_id p from public.audit_log where note='audit B second'`))[0];
ok(au?.p === P5, 'trigger DEFINER เขียน audit ได้ + แถวลงโรงงานของคนกด (P5)');
ok((await as('A', () => q(`select note from public.audit_log where note='audit B second'`))).length === 0, 'A ไม่เห็น audit ของ P5');
ok((await as('B', () => q(`select public.can_x() v`)))[0].v === true, 'ตัวช่วยสิทธิ์ยังตอบได้เหมือนเดิม');
await db.exec(`insert into public.four_m_logs (note) values ('system insert')`);
ok((await q(`select count(*) n from public.audit_log where note='audit system insert'`))[0].n == 1, 'ระบบ insert (ไม่มีผู้ใช้) → trigger DEFINER ยังเขียน audit ได้');
ok((await as('M', () => err(`select public.rename_4m('x','y')`))) === null, 'บัญชีไม่ผูกโหนดเรียกได้ แต่ไม่เห็นอะไร (ไม่ error)');
// ── ขั้น B++ : ไล่มือ + งานระบบวนรายโรงงาน + แจ้งเตือนติดรหัสโรงงาน ──
await db.exec(`update public.profiles set role = 'admin' where id in ('${ids.A}', '${ids.B}', '${ids.D}')`);
const emails = async (k) => (await as(k, () => q(`select email from public.get_auth_users() order by email`))).map((r) => r.email).join();
ok(await emails('B') === 'b@x', 'get_auth_users: แอดมิน P5 เห็นอีเมลแค่คน P5 ' + await emails('B'));
ok(await emails('A') === 'a@x,d@x,orphan@x', 'get_auth_users: แอดมิน P4 เห็นคน P4 (profile ของ director ผูกเหนือโรงงานอยู่แถว P4) + บัญชีค้างไม่มี profile ' + await emails('A'));
ok(await emails('D') === 'a@x,b@x,d@x,orphan@x', 'get_auth_users: director เห็นทั้ง 2 โรงงาน + ตัวเอง ' + await emails('D'));
await db.exec(`update public.profiles set role = 'viewer' where id = '${ids.B}'`);
ok((await as('B', () => err(`select * from public.get_auth_users()`)))?.includes('admin only'), 'get_auth_users: ไม่ใช่แอดมิน = ยังโดนปฏิเสธเหมือนเดิม');
ok(await owner('public.fn_scan()') === 'grp_definer', 'ตัวสแกนที่ติดแค่ net → ย้ายไป grp_definer');
ok(await owner('public.get_auth_users()') !== 'grp_definer', 'get_auth_users ยังเป็นเจ้าของเดิม (แตะ auth.users)');
ok((await q(`select has_function_privilege('anon', 'public.fn_lpa_mgmt_scan(text,boolean,boolean)', 'execute') x`))[0].x === false, 'fn_lpa_mgmt_scan: anon เรียกไม่ได้แล้ว');
const rx = await err(`select public.fn_profile_reassign_refs('${ids.B}', '${ids.A}')`);
ok(rx?.includes('คนละโรงงาน'), 'reassign: โอนประวัติคน P5 ไปบัญชี P4 ไม่ได้ ' + rx);
ok((await err(`select public.fn_profile_reassign_refs('${ids.B}', '${ids.D}')`))?.includes('คนละโรงงาน'), 'reassign: โอนไป director (ไม่มีโรงงาน) ไม่ได้');
await db.exec(`delete from net.calls`);
const per = (await q(`select grp.run_per_plant('public.fn_scan()') r`))[0].r;
const p4n = Number((await as('A', () => q(`select count(*) n from public.four_m_logs`)))[0].n);
ok(per[P4]?.n === p4n && per[P5]?.n === 2, 'run_per_plant: แต่ละรอบเห็นแค่ข้อมูลโรงงานนั้น ' + JSON.stringify(per));
const calls = (await q(`select body from net.calls order by id`)).map((r) => r.body);
ok(calls.length === 2 && calls.some((b) => b.plant_node_id === P4 && b.n === p4n) && calls.some((b) => b.plant_node_id === P5 && b.n === 2),
  'แจ้งเตือนแต่ละรอบติดรหัสโรงงานของรอบนั้น ' + JSON.stringify(calls));
ok((await q(`select current_setting('request.jwt.claims', true) c`))[0].c === '', 'run_per_plant คืนบัตรเดิม (ว่าง) หลังจบ');
ok((await as('A', () => err(`select grp.run_per_plant('public.fn_scan()')`))) !== null, 'run_per_plant: ผู้ใช้เรียกไม่ได้');
await db.exec(`delete from net.calls`);
await as('B', () => db.query(`select public.fn_scan()`));
ok((await q(`select body from net.calls`))[0]?.body.plant_node_id === P5, 'คน P5 เป็นต้นเรื่อง = แจ้งเตือนติด P5');
await db.exec(`delete from net.calls; select public.fn_scan()`);
ok((await q(`select body from net.calls`))[0]?.body.plant_node_id === null, 'ระบบเรียกตรง (ไม่มีบัตร) = plant_node_id null = ทุกโรงงานเหมือนเดิม');
for (let i = 0; i < 2; i++) await db.exec(load('20261210a_grp_system_jobs_both.sql', 'thai_summit_esm'));
ok(((await q(`select prosrc from pg_proc where proname = 'fn_scan'`))[0].prosrc.match(/plant_node_id/g) || []).length === 1, 'รัน 10a ซ้ำ ไม่ติดรหัสซ้ำ');
const rb10 = await db.exec(load('20261210_grp_system_jobs.rollback_both.sql', 'thai_summit_esm'));
ok(Number(Object.values(rb10.at(-1).rows[0])[0]) === 0, 'rollback B++ คืนเนื้อฟังก์ชันเดิมหมด ' + JSON.stringify((await q(`select proname, prosrc from pg_proc where prosrc like '%grp.home()%' and pronamespace='public'::regnamespace`))));
ok(await owner('public.fn_scan()') !== 'grp_definer', 'rollback B++ คืนเจ้าของตัวสแกน');
ok((await q(`select has_function_privilege('anon', 'public.fn_lpa_mgmt_scan(text,boolean,boolean)', 'execute') x`))[0].x === true, 'rollback B++ คืนสิทธิ์เรียก');
await db.exec(`update public.profiles set role = 'admin' where id = '${ids.B}'`);
ok(await emails('B') === 'a@x,b@x,d@x,orphan@x', 'rollback B++ get_auth_users กลับเป็นแบบเดิม (ทั้งฐาน)');
await db.exec(load('20261210a_grp_system_jobs_both.sql', 'thai_summit_esm'));
ok(await emails('B') === 'b@x', 'รัน B++ ซ้ำหลัง rollback ได้');
await db.exec(load('20261210_grp_system_jobs.rollback_both.sql', 'thai_summit_esm'));
// ── แจ้งเตือนไม่ข้ามโรงงาน (20261210b) ──
const rcp = async (plant) => (await q(`select count(*) n from public.notify_recipients('x', null, null, null${plant ? `, '${plant}'::uuid` : ''})`))[0].n;
ok(Number(await rcp(P5)) === 1, 'notify_recipients ระบุ P5 = ได้แค่คน P5');
ok(Number(await rcp(null)) === Number((await q(`select count(*) n from public.profiles`))[0].n), 'notify_recipients 4 ช่องเดิม = ผู้รับเหมือนเดิม (ทุกคน)');
ok((await q(`select has_function_privilege('authenticated', 'public.notify_recipients(text,text,text,text,uuid)', 'execute') x`))[0].x === false, 'ตัวระบุโรงงานเรียกได้เฉพาะ service_role');
await db.exec(`set role service_role; insert into public.notifications (user_id, title) values ('${ids.B}', 'ถึง B'), ('${ids.A}', 'ถึง A'); reset role;`);
ok((await q(`select plant_node_id p from public.notifications where title='ถึง B'`))[0].p === P5, 'service_role เขียนแจ้งเตือนให้คน P5 = แถวลง P5');
ok((await as('B', () => q(`select title from public.notifications`))).map((r) => r.title).join() === 'ถึง B', 'B เห็นกระดิ่งของตัวเอง ไม่เห็นของ P4');
ok((await as('A', () => err(`insert into public.notifications (user_id, title) values ('${ids.B}', 'A แอบส่ง')`))) !== null, 'คน P4 เขียนแจ้งเตือนให้คน P5 ไม่ได้');
// ③ ตัวส่งฝั่ง edge (service_role) — header x-esm-plant = โรงงานของเรื่อง · ผู้รับคนละโรงงาน = ไม่เขียน · ไม่มี header = โรงงานเดิม
const svc = async (hdr, tag) => {
  await db.exec(`set role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', false);
    select set_config('request.headers', '${hdr ? JSON.stringify({ 'x-esm-plant': hdr }) : ''}', false);
    insert into public.notifications (user_id, title) values ('${ids.B}', '${tag}B'), ('${ids.A}', '${tag}A');
    reset role; select set_config('request.jwt.claims', '', false); select set_config('request.headers', '', false);`);
  return (await q(`select string_agg(title, ',' order by title) t from public.notifications where title like '${tag}%'`))[0].t;
};
ok(await svc(P5, 'h5-') === 'h5-B', 'edge ระบุเรื่องโรงงาน P5 = ส่งถึงแค่คน P5');
ok(await svc(null, 'h0-') === 'h0-A', 'edge ไม่ระบุโรงงาน = ส่งถึงแค่โรงงานเดิม (ไม่หลุดไป P5)');
ok(await svc('not-a-uuid', 'hx-') === 'hx-A', 'header เพี้ยน = ถือเป็นโรงงานเดิม');
await as('A', () => db.exec(`select set_config('request.headers', '{"x-esm-plant":"${P5}"}', false)`));
ok((await as('A', () => err(`insert into public.notifications (user_id, title) values ('${ids.A}', 'hA-self')`))) === null
  && (await q(`select count(*) n from public.notifications where title='hA-self'`))[0].n == 1, 'คน login ส่ง header เองไม่มีผล (เฉพาะ service_role)');
await db.exec(`select set_config('request.headers', '', false)`);
for (let i = 0; i < 2; i++) await db.exec(load('20261210b_grp_notify_main.sql', 'thai_summit_esm'));
ok(true, 'รัน 10b ซ้ำได้');
const rbN = await db.exec(load('20261210_grp_notify.rollback_main.sql', 'thai_summit_esm'));
ok(Number(Object.values(rbN.at(-1).rows[0])[0]) === 0 && !(await q(`select 1 from pg_trigger where tgname='grp_stamp_recipient'`)).length, 'rollback 10b ถอดหมด');
ok(await err(`select * from public.notify_recipients('x')`) === null, 'หลัง rollback 10b ตัวเดิมยังเรียกได้');
// ── ห้ามซ้ำภายในโรงงาน (20261210c) ──
const idef = async (n) => (await q(`select pg_get_indexdef(oid) d from pg_class where relname='${n}'`))[0]?.d || '';
ok((await idef('production_lines_name_key')).includes('(plant_node_id, name)'), 'constraint ชื่อไลน์ → (plant_node_id, name) ' + await idef('production_lines_name_key'));
ok((await idef('wip_replenish_open_per_part_uniq')).match(/\(plant_node_id, line_name, mat_no\) WHERE/), 'partial index คง WHERE เดิม');
ok((await idef('kpi_base_inputs_uniq')).includes('(plant_node_id, year, month'), 'expression index แปลงได้');
ok((await q(`select count(*) n from pg_constraint where conname='production_lines_name_key' and contype='u'`))[0].n == 1, 'ยังเป็น constraint ชื่อเดิม');
await as('A', () => db.query(`insert into public.production_lines (name) values ('QA')`));
ok((await as('B', () => err(`insert into public.production_lines (name) values ('QA')`))) === null, 'โรงงาน P5 ตั้งไลน์ชื่อ QA ซ้ำกับ P4 ได้');
ok((await as('B', () => err(`insert into public.production_lines (name) values ('QA')`))) !== null, 'ในโรงงานเดียวกันยังห้ามซ้ำ');
ok((await as('B', () => err(`insert into public.su_items (mat_no, name) values ('M1', 'b1') on conflict (plant_node_id, mat_no) do update set name = excluded.name`))) === null, 'upsert ที่เว็บ INET ส่ง (on_conflict มี plant_node_id) ใช้ได้');
ok((await as('B', () => err(`insert into public.su_items (mat_no, name) values ('M1', 'b2') on conflict (mat_no) do update set name = excluded.name`))) !== null, 'upsert คีย์เดิม (ไม่มี plant_node_id) = 42P10 — เหตุที่เว็บต้องเติม');
const src = (await q(`select prosrc from pg_proc where proname='su_import_x'`))[0].prosrc;
ok(/on conflict \(plant_node_id, /i.test(src), 'ฟังก์ชันที่ on conflict ชี้ index ที่แปลง ถูกแก้ให้');
await as('A', () => db.query(`select public.su_import_x('M1', 'a1')`));
await as('B', () => db.query(`select public.su_import_x('M1', 'b3')`));
ok((await q(`select string_agg(name, ',' order by name) s from public.su_items where mat_no='M1'`))[0].s === 'a1,b3', 'MAT เดียวกันแยกแถวรายโรงงาน · ฟังก์ชันอัปเดตแถวของโรงงานตัวเอง');
ok((await q(`select count(*) n from grp.conflict_targets()`))[0].n == 0, 'ไม่มีฟังก์ชันค้าง on conflict คีย์เดิม');
for (let i = 0; i < 2; i++) await db.exec(load('20261210c_grp_plant_unique_both.sql', 'thai_summit_esm'));
ok((await idef('production_lines_name_key')).match(/plant_node_id/g).length === 1, 'รัน 10c ซ้ำ ไม่เติมซ้ำ');
// ── 10d: แถวที่ service_role เขียน ลงโรงงานตาม header x-esm-plant ──
const svcIns = async (claims, hdr, note) => {
  await db.exec(`set role ${claims.role === 'service_role' ? 'service_role' : 'authenticated'};
    select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);
    select set_config('request.headers', '${hdr ? JSON.stringify({ 'x-esm-plant': hdr }) : ''}', false);
    insert into public.four_m_logs (note) values ('${note}');
    reset role; select set_config('request.jwt.claims', '', false); select set_config('request.headers', '', false);`);
  return (await q(`select plant_node_id p from public.four_m_logs where note = '${note}'`))[0]?.p;
};
ok(await svcIns({ role: 'service_role' }, P5, 'svc-p5') === P5, '10d: service_role + header P5 = แถวลง P5');
ok(await svcIns({ role: 'service_role' }, null, 'svc-none') === P4, '10d: service_role ไม่มี header = โรงงานเดิม (เหมือนเดิม)');
ok(await svcIns({ role: 'service_role' }, 'zzz', 'svc-bad') === P4, '10d: header เพี้ยน = โรงงานเดิม');
const tokA = (await q(`select grp.compute('${ids.A}') c`))[0].c;
ok(await svcIns({ role: 'authenticated', sub: ids.A, grp: tokA }, P5, 'usr-hdr') === P4, '10d: คน login ส่ง header เอง = ไม่มีผล (ใช้ home ของบัตร)');
for (let i = 0; i < 2; i++) await db.exec(load('20261210d_grp_service_plant_both.sql', 'thai_summit_esm'));
ok((await q(`select count(*) n from grp.fn_backup where fn = 'grp.default_plant()'`))[0].n == 1, '10d รันซ้ำ = ของเดิมที่เก็บไว้ไม่ถูกทับ');
const rbD = await db.exec(load('20261210_grp_service_plant.rollback_both.sql', 'thai_summit_esm'));
ok(Number(Object.values(rbD.at(-1).rows[0])[0]) === 0 && await svcIns({ role: 'service_role' }, P5, 'svc-after-rb') === P4, 'rollback 10d: header ไม่มีผลแล้ว (default เดิม)');
ok(!/service_header_plant/.test((await q(`select prosrc from pg_proc where proname = 'default_plant'`))[0].prosrc), 'rollback 10d: เนื้อ default_plant กลับเป็นของ 08a');
await db.exec(load('20261210d_grp_service_plant_both.sql', 'thai_summit_esm'));
ok(await svcIns({ role: 'service_role' }, P5, 'svc-again') === P5, 'รัน 10d ซ้ำหลัง rollback ได้');
await db.exec(load('20261210_grp_service_plant.rollback_both.sql', 'thai_summit_esm'));

// ── 10f: บน INET ไม่ใช้ Telegram ──
ok((await q(`select bot_token, vapid_public_key from public.notification_settings`))[0].bot_token === null
  && (await q(`select vapid_public_key from public.notification_settings`))[0].vapid_public_key === 'pub', '10f: ล้าง bot token · ช่องอื่นไม่แตะ');
ok((await q(`select count(*) n from public.telegram_channels where is_active`))[0].n == 0
  && (await q(`select count(*) n from public.telegram_channels`))[0].n == 2, '10f: ปิดห้อง Telegram ทุกห้อง (แถวยังอยู่)');
ok((await q(`select has_function_privilege('authenticated', 'public.set_bot_token(text)', 'execute') x`))[0].x === false, '10f: ผู้ใช้ใส่ token กลับไม่ได้ (set_bot_token ถอดสิทธิ์)');
ok(await db.exec(load('20261210f_grp_no_telegram_main.sql', 'thai_summit_2')).then(() => false, () => true), '10f: รันกับฐาน DR = ถูกปฏิเสธ');

// ── 10g: pk ธุรกิจเป็นรายโรงงาน ──
const pkdef = async () => (await q(`select pg_get_constraintdef(oid) d from pg_constraint where conname = 'station_output_rollup_pkey'`))[0].d;
const rollup = async () => (await q(`select plant_node_id p, qty_ok from public.station_output_rollup where line_name = '060' order by qty_ok`))
  .map((r) => `${r.p === P4 ? 'P4' : 'P5'}:${r.qty_ok}`).join();
ok((await pkdef()) === 'PRIMARY KEY (plant_node_id, work_date, line_name, shift)', '10g: pk เติม plant_node_id นำหน้า');
ok((await q(`select count(*) n from grp.fn_backup where kind = 'conflict_pk' and fn like '%fn_put_rollup%'`))[0].n == 1, '10g: on conflict ในฟังก์ชันถูกแก้ + เก็บของเดิม');
ok((await as('B', () => err(`select public.fn_put_rollup('060', 9)`))) === null && (await rollup()) === 'P4:5,P5:9', '10g: P5 ลงไลน์ชื่อซ้ำโรงงานเดิมได้ · แถวโรงงานเดิมไม่ถูกทับ');
ok((await as('B', () => err(`select public.fn_put_rollup('060', 11)`))) === null && (await rollup()) === 'P4:5,P5:11', '10g: upsert ซ้ำ = อัปเดตแถวโรงงานตัวเอง');
const rbP1 = await db.exec(load('20261210_grp_plant_pkey.rollback_both.sql', 'thai_summit_esm'));
ok(Number(Object.values(rbP1.at(-1).rows[0])[0]) === 1 && (await q(`select count(*) n from grp.plant_unique where index_name = 'station_output_rollup_pkey'`))[0].n == 1,
  'rollback 10g: ข้อมูลซ้ำข้ามโรงงาน = คง pk รายโรงงาน + ทะเบียนไว้ (ไม่ล้มทั้งก้อน)');
await db.exec(`delete from public.station_output_rollup where plant_node_id = '${P5}'`);
const rbP2 = await db.exec(load('20261210_grp_plant_pkey.rollback_both.sql', 'thai_summit_esm'));
ok(Number(Object.values(rbP2.at(-1).rows[0])[0]) === 0 && (await pkdef()) === 'PRIMARY KEY (work_date, line_name, shift)'
  && (await q(`select count(*) n from grp.plant_unique where index_name = 'station_output_rollup_pkey'`))[0].n == 0, 'rollback 10g: คืน pk เดิม + ถอดจากทะเบียน');
ok((await err(`select public.fn_put_rollup('061', 1)`)) === null, 'rollback 10g: ฟังก์ชันกลับเป็นของเดิม ใช้ได้');
await db.exec(load('20261210g_grp_plant_pkey_both.sql', 'thai_summit_esm'));
await as('B', () => q(`select public.fn_put_rollup('060', 9)`));   // ค้าง pk ที่คืนไม่ได้ไว้ ⇒ ย้อน 10c ต้องข้ามได้ไม่ล้ม

// ── 10e: ไฟล์ storage แยกโรงงาน ──
ok((await as('B', () => err(`insert into storage.objects (bucket_id, name) values ('pm-images', 'p5/b.jpg') returning *`))) === null, '10e: คน P5 อัปโหลดได้ (insert … returning แบบ storage-api)');
ok((await q(`select grp.object_plant(id) p from storage.objects where name = 'p5/b.jpg'`))[0].p === P5, '10e: ไฟล์ใหม่ลงโรงงานคนอัปโหลด');
ok((await q(`select grp.object_plant(id) p from storage.objects where name = 'old/legacy.jpg'`))[0].p === P4, '10e: ไฟล์เดิม (ไม่มีในทะเบียน) = โรงงานเดิม');
ok((await as('A', () => q(`select name from storage.objects order by name`))).map((r) => r.name).join() === 'old/legacy.jpg', '10e: A (P4) ลิสต์เห็นแค่ไฟล์ P4');
ok((await as('B', () => q(`select name from storage.objects order by name`))).map((r) => r.name).join() === 'p5/b.jpg', '10e: B (P5) ลิสต์เห็นแค่ไฟล์ P5');
ok((await as('B', () => q(`delete from storage.objects where name = 'old/legacy.jpg' returning id`))).length === 0, '10e: B ลบไฟล์โรงงานเดิมไม่ได้ (0 แถว)');
ok((await as('B', () => q(`update storage.objects set name = 'old/legacy.jpg' where name = 'old/legacy.jpg' returning id`))).length === 0, '10e: B ทับไฟล์โรงงานเดิมไม่ได้');
ok((await as('A', () => q(`delete from storage.objects where name = 'p5/b.jpg' returning id`))).length === 0, '10e: A ลบไฟล์ P5 ไม่ได้');
ok((await as('B', () => q(`delete from storage.objects where name = 'p5/b.jpg' returning id`))).length === 1
  && (await q(`select count(*) n from grp.storage_object_plant`))[0].n == 0, '10e: B ลบไฟล์ตัวเองได้ · ทะเบียนหายตาม');
for (let i = 0; i < 2; i++) await db.exec(load('20261210e_grp_storage_plant_both.sql', 'thai_summit_esm'));
ok((await q(`select count(*) n from pg_policies where schemaname = 'storage' and policyname like 'grp_plant_%'`))[0].n == 3, '10e รันซ้ำได้ (ด่าน 3 ตัว)');
// ── ขั้น C (20261211a): ผังเห็นเฉพาะกิ่งโรงงานของตัวเอง + สายหัว ──
await db.exec(`insert into public.org_nodes values
 ('c0000000-0000-4000-8000-000000009000','spg','SPG-X','a0000000-0000-4000-8000-000000000001',true),
 ('c0000000-0000-4000-8000-000000009100','company','CX','c0000000-0000-4000-8000-000000009000',true),
 ('c0000000-0000-4000-8000-000000009140','plant','P9','c0000000-0000-4000-8000-000000009100',true),
 ('c0000000-0000-4000-8000-000000009141','section','QA','c0000000-0000-4000-8000-000000009140',true),
 ('b0000000-0000-4000-8000-000000000043','section','QA','${P4}',true),
 ('b0000000-0000-4000-8000-000000000053','section','QA','${P5}',true)`);
{
  const names = async (k) => (await as(k, () => q(`select name from public.org_nodes order by name`))).map((r) => r.name);
  const secQA = async (k) => (await as(k, () => q(`select id from public.org_nodes where kind='section' and name='QA'`))).map((r) => r.id);
  const nA = await names('A'), nB = await names('B'), nD = await names('D');
  ok(['TSG', 'AMF', 'TSAT', 'P4', 'QA-P4', 'QA-P4-team'].every((x) => nA.includes(x)) && !nA.includes('P5') && !nA.includes('QA-P5') && !nA.includes('P9') && !nA.includes('SPG-X'),
    'C: A (P4) เห็นกิ่ง P4 + สายหัว TSG/AMF/TSAT · ไม่เห็น P5/P9 ' + JSON.stringify(nA));
  ok(nB.includes('P5') && nB.includes('QA-P5') && nB.includes('TSAT') && !nB.includes('P4') && !nB.includes('QA-P4'), 'C: B (P5) เห็นกิ่ง P5 + สายหัว · ไม่เห็น P4');
  ok(nD.includes('P4') && nD.includes('P5') && nD.includes('QA-P4') && nD.includes('QA-P5') && !nD.includes('P9') && !nD.includes('CX'),
    'C: D (director AMF) เห็นทุกโรงงานใต้ AMF · ไม่เห็นบริษัทใต้ SPG อื่น');
  ok((await names('M')).length === 0, 'C: M (ไม่ผูกโหนด) ไม่เห็นผัง');
  ok((await secQA('A')).join() === 'b0000000-0000-4000-8000-000000000043', 'C: ชื่อ "QA" ซ้ำ 3 โรงงาน → A หาเจอตัวเดียว (ของ P4)');
  ok((await secQA('B')).join() === 'b0000000-0000-4000-8000-000000000053', 'C: B หา "QA" เจอตัวของ P5 เท่านั้น');
  ok((await secQA('D')).length === 2, 'C: D (ดูหลายโรงงาน) เห็น QA ทุกโรงงานใต้กิ่ง (P4+P5) = ตั้งใจ');
  ok((await q(`select name from public.org_nodes`)).map((r) => r.name).filter((x) => ['P4', 'P5', 'P9', 'CX'].includes(x)).length === 4, 'C: เจ้าของฐาน/งานระบบเห็นทั้งผัง');
  await db.exec(`insert into public.org_assignments (profile_id, org_node_id) values ('${ids.B}','b0000000-0000-4000-8000-000000000053')`);
  ok((await as('A', () => q(`select id from public.org_assignments where profile_id='${ids.B}'`))).length === 0, 'C: A ไม่เห็นมอบหมายของคน P5');
  ok((await as('B', () => q(`select id from public.org_assignments where profile_id='${ids.B}'`))).length === 1, 'C: B เห็นมอบหมายของตัวเอง');
  ok((await as('A', () => err(`insert into public.org_nodes values (gen_random_uuid(),'team','T-A','b0000000-0000-4000-8000-000000000043',true)`))) === null,
    'C: A ยังสร้างทีมใต้ QA ของ P4 ได้ตามเดิม');
  const rbC = await db.exec(load('20261211_grp_org_tree_scope.rollback_main.sql', 'thai_summit_esm'));
  ok(Number(Object.values(rbC.at(-1).rows[0])[0]) === 0 && (await names('A')).includes('P9'), 'C rollback: ถอดด่านอ่าน · A กลับมาเห็นทั้งผัง');
  for (let i = 0; i < 2; i++) await db.exec(load('20261211a_grp_org_tree_scope_main.sql', 'thai_summit_esm'));
  ok(!(await names('A')).includes('P9'), 'C รันซ้ำหลัง rollback ได้');
  await db.exec(`delete from public.org_assignments where profile_id='${ids.B}'`);
}

// ── ขั้น E1 (20261212a/b): super user + admin ไซต์ (บริษัท = โรงงาน ศักดิ์เท่ากัน) ──
{
  const TSAT = 'a0000000-0000-4000-8000-000000002100';
  const AMF = 'a0000000-0000-4000-8000-000000002000';
  const card = async (k) => (await q(`select grp.access_token_hook('{"user_id":"${ids[k]}","claims":{"sub":"${ids[k]}","role":"authenticated"}}'::jsonb) e`))[0].e.claims.grp;
  const asG = async (k, fn) => {
    const claims = { sub: ids[k], role: 'authenticated', grp: await card(k) };
    await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); }
  };
  const one = async (k, sql) => asG(k, async () => (await q(sql))[0]);
  // ข้างบนรัน 08b ซ้ำ (เทสบัญชีใหม่) = hook กลับเป็น v1 — ลำดับจริงใน Job 8 รัน 12b หลัง 08b เสมอ
  ok((await card('A')).v === 1, 'E1: รัน 08b ทับ = hook v1 (ไม่มีช่องผู้ดูแล = ไม่มีใครเป็นผู้ดูแล · fail-closed)');
  await db.exec(load('20261212b_grp_site_admin_main.sql', 'thai_summit_esm'));
  let cA = await card('A'), cB = await card('B');
  ok(cA.v === 2 && cA.home === P4 && cA.see.join() === P4, 'E1: บัตร v2 ยังมี home/see/write ของเดิมครบ');
  ok(cA.su === false && cA.adm.join() === P4, 'E1: role admin ของ P4 ถูกย้ายเป็น admin ไซต์ P4 (backfill)');
  ok(cA.central === true && cB.central === false, 'E1: ทะเบียน super user ว่าง = กติกานำร่องเดิม (คนแก้ P4 ได้แก้ทะเบียนกลางได้)');
  ok((await asG('A', () => q(`update public.role_permissions set perm='e1a' returning id`))).length === 1
    && (await asG('B', () => q(`update public.role_permissions set perm='e1b' returning id`))).length === 0, 'E1: ช่วงยังไม่มี super user พฤติกรรมเดิมเป๊ะ');
  ok((await q(`select grp.site_of('b0000000-0000-4000-8000-000000000042') s`))[0].s === P4, 'E1: ไซต์ของทีมใต้ P4 = P4');
  ok((await q(`select grp.site_of('${TSAT}') s`))[0].s === TSAT && (await q(`select grp.site_of('${AMF}') s`))[0].s === null,
    'E1: บริษัท = ไซต์ของตัวเอง · SPG ไม่ใช่ไซต์');
  ok((await q(`select grp.site_of_profile('${ids.N}') s`))[0].s === P4, 'E1: บัญชีเดิมไม่ผูกโหนด = ไซต์ P4');

  // admin ไซต์ P4 (A · ยังไม่ใช่ super)
  const ovA = (await one('A', `select public.grp_admin_overview() o`)).o;
  ok(ovA.sites.map((s) => s.name).join() === 'P4' && ovA.supers === null, 'E1: admin P4 เห็นแค่ไซต์ P4 · ไม่เห็นทะเบียน super user');
  const pplA = (await one('A', `select public.grp_site_people('${P4}', null) p`)).p.map((r) => r.full_name);
  ok(pplA.includes('A P4') && pplA.includes('N old no node') && !pplA.includes('B P5'), 'E1: รายชื่อที่มอบได้ = คนในไซต์ P4 เท่านั้น ' + JSON.stringify(pplA));
  ok((await asG('A', () => err(`select public.grp_site_admin_add('${P4}', '${ids.N}')`))) === null, 'E1: admin P4 มอบ admin ให้คนใน P4 ได้ (D3)');
  ok((await asG('A', () => err(`select public.grp_site_admin_add('${P4}', '${ids.B}')`)))?.includes('เฉพาะคนในไซต์'), 'E1: admin P4 มอบให้คน P5 ไม่ได้');
  ok((await asG('A', () => err(`select public.grp_site_admin_add('${P5}', '${ids.A}')`)))?.includes('ไม่ได้เป็นผู้ดูแล'), 'E1: admin P4 ตั้งตัวเองเป็น admin P5 ไม่ได้');
  ok((await asG('A', () => err(`select public.grp_site_admin_add('${TSAT}', '${ids.A}')`)))?.includes('ไม่ได้เป็นผู้ดูแล'), 'E1: admin P4 ยกตัวเองขึ้นเป็น admin บริษัท TSAT ไม่ได้');
  ok((await asG('A', () => err(`select * from grp.site_admins`))) !== null, 'E1: client อ่านทะเบียนตรงไม่ได้ (ผ่าน RPC เท่านั้น)');
  ok((await asG('A', () => err(`insert into grp.super_users (profile_id) values ('${ids.A}')`))) !== null, 'E1: client ตั้งตัวเองเป็น super user ตรงๆ ไม่ได้');
  ok((await asG('A', () => err(`select grp.super_seed('a@x')`))) !== null, 'E1: ผู้ใช้เรียก super_seed ไม่ได้');
  ok((await q(`select has_function_privilege('anon', 'public.grp_admin_overview()', 'execute') x`))[0].x === false, 'E1: anon เรียก RPC ผู้ดูแลไม่ได้');

  // ลงชื่อ super user คนแรก = B (คน P5)
  await db.exec(`select grp.super_seed('b@x', 'เทส')`);
  cA = await card('A'); cB = await card('B');
  ok(cB.su === true && cB.central === true && cB.home === P5 && cB.write.join() === P5, 'E1: super user = แก้ทะเบียนกลางได้ · แต่ข้อมูลงานยังแค่โรงงานบ้าน (P5)');
  ok(cA.central === false && cA.adm.join() === P4, 'E1: มี super user แล้ว ⇒ admin P4 แก้ทะเบียนกลางไม่ได้ (ยังเป็น admin ไซต์ P4)');
  ok((await asG('A', () => q(`update public.role_permissions set perm='e1c' returning id`))).length === 0
    && (await asG('B', () => q(`update public.role_permissions set perm='e1d' returning id`))).length === 1, 'E1: ทะเบียนกลางแก้ได้เฉพาะ super user');
  ok((await as('A', () => q(`update public.role_permissions set perm='e1e' returning id`))).length === 1, 'E1: บัตรเก่าก่อน E1 (ไม่มีช่อง central) = กติกาเดิมจนหมดอายุ');
  ok((await asG('B', () => q(`select count(*) n from public.four_m_logs where plant_node_id = '${P4}'`)))[0].n == 0, 'E1: super user ไม่ได้เห็นข้อมูลงานโรงงานอื่นเพิ่ม');
  const ovB = (await one('B', `select public.grp_admin_overview() o`)).o;
  ok(['TSAT', 'P4', 'P5', 'CX', 'P9'].every((n) => ovB.sites.some((s) => s.name === n)) && ovB.supers.length === 1, 'E1: super user เห็นทุกไซต์ (บริษัท+โรงงาน) + ทะเบียน super user');
  ok((await asG('B', () => err(`select public.grp_site_admin_add('${TSAT}', '${ids.D}')`))) === null, 'E1: super user มอบ admin บริษัท TSAT ให้คนนอกไซต์ได้');
  ok((await asG('B', () => err(`select public.grp_site_admin_add('${AMF}', '${ids.D}')`)))?.includes('บริษัทหรือโรงงาน'), 'E1: มอบที่ SPG ไม่ได้ (ไม่ใช่ไซต์)');
  const cD = await card('D');
  ok(cD.adm.join() === TSAT, 'E1: D เป็น admin TSAT');
  ok((await asG('D', () => q(`select grp.can_admin('${TSAT}') t, grp.can_admin('${P4}') p`))).map((r) => `${r.t},${r.p}`).join() === 'true,false',
    'E1: admin บริษัท TSAT ≠ admin โรงงาน P4 (ศักดิ์เท่ากัน ไม่ไล่ลงลูก)');
  ok((await asG('B', () => q(`select grp.can_admin('c0000000-0000-4000-8000-000000009140') x`)))[0].x === true, 'E1: super user ตั้งค่าได้ทุกไซต์');
  const tsatRow = (await q(`select id from grp.site_admins where site_node_id = '${TSAT}'`))[0].id;
  ok((await asG('A', () => err(`select public.grp_site_admin_remove('${tsatRow}')`)))?.includes('ไม่ได้เป็นผู้ดูแล'), 'E1: admin P4 ถอด admin ของ TSAT ไม่ได้');
  ok((await asG('B', () => err(`select public.grp_super_remove('${ids.B}')`)))?.includes('คนสุดท้าย'), 'E1: ถอด super user คนสุดท้ายไม่ได้');
  ok((await asG('A', () => err(`select public.grp_super_add('${ids.A}')`)))?.includes('เฉพาะ super'), 'E1: admin ไซต์เพิ่ม super user ไม่ได้');
  await db.exec(`update grp.site_admins set ends_on = '2020-01-01', starts_on = '2019-01-01' where site_node_id = '${TSAT}'`);
  ok((await card('D')).adm.length === 0, 'E1: มอบหมายหมดอายุ = ไม่อยู่ในบัตร');
  ok((await q(`select count(*) n from grp.admin_log where action in ('site_admin_set', 'super_seed')`))[0].n >= 3, 'E1: ทุกการมอบลงประวัติ');

  // 09a รันซ้ำต้องไม่ย้ายตัวห่อ RPC (INVOKER) ไป grp_definer
  await db.exec(load('20261209a_grp_definer_both.sql', 'thai_summit_esm'));
  ok(await owner('public.grp_admin_overview()') !== 'grp_definer', 'E1: รัน 09a ซ้ำ ไม่ย้ายตัวห่อ RPC');
  ok((await one('B', `select public.grp_admin_overview() o`)).o.sites.length === ovB.sites.length, 'E1: RPC ยังเห็นทุกไซต์หลังรัน 09a ซ้ำ');
  for (let i = 0; i < 2; i++) await db.exec(load('20261212a_grp_site_admin_both.sql', 'thai_summit_esm') + load('20261212b_grp_site_admin_main.sql', 'thai_summit_esm'));
  ok((await q(`select count(*) n from grp.site_admins where site_node_id = '${P4}'`))[0].n == 2, 'E1: รันซ้ำไม่ backfill ซ้ำ (P4 = A + N)');

  ok(await db.exec(load('20261212_grp_site_admin.rollback_both.sql', 'thai_summit_esm')).then(() => null, (e) => e.message).then((m) => m?.includes('E2')),
    'E1 rollback ปฏิเสธถ้ายังติดตั้ง E2 อยู่ (ต้องย้อน 13 ก่อน)');
  await db.exec(load('20261213_grp_site_perms.rollback_main.sql', 'thai_summit_esm'));
  ok(await db.exec(load('20261212_grp_site_admin.rollback_both.sql', 'thai_summit_esm')).then(() => null, (e) => e.message).then((m) => m?.includes('E4')),
    'E1 rollback ปฏิเสธถ้ายังติดตั้ง E4 อยู่ (ต้องย้อน 14 ก่อน)');
  ok(await db.exec(load('20261214_grp_site_config.rollback_both.sql', 'thai_summit_esm')).then(() => null, (e) => e.message).then((m) => m?.includes('E5')),
    'E4 rollback ปฏิเสธถ้ายังติดตั้ง E5 อยู่ (ต้องย้อน 15 ก่อน)');
  await db.exec(load('20261215_grp_site_docs.rollback_main.sql', 'thai_summit_esm'));
  await db.exec(load('20261214_grp_site_config.rollback_both.sql', 'thai_summit_esm'));
  const rbE = await db.exec(load('20261212_grp_site_admin.rollback_both.sql', 'thai_summit_esm'));
  ok(Number(Object.values(rbE.at(-1).rows[0])[0]) === 0, 'E1 rollback: ถอดฟังก์ชันหมด');
  const cAr = await card('A');
  ok(cAr.su === undefined && cAr.v === 1 && cAr.home === P4, 'E1 rollback: hook กลับเป็นบัตร v1 ของ 08b');
  ok((await as('A', () => q(`update public.role_permissions set perm='e1f' returning id`))).length === 1, 'E1 rollback: ทะเบียนกลางกลับเป็นกติกาเดิม');
  for (const f of ['20261212a_grp_site_admin_both.sql', '20261212b_grp_site_admin_main.sql', '20261213a_grp_site_perms_main.sql', '20261214a_grp_site_config_both.sql', '20261215a_grp_site_docs_main.sql']) await db.exec(load(f, 'thai_summit_esm'));
  ok((await card('B')).su === true, 'E1: รันซ้ำหลัง rollback = ทะเบียนเดิมกลับมาใช้ต่อ');
  ok(await db.exec(load('20261212b_grp_site_admin_main.sql', 'thai_summit_2')).then(() => false, () => true), 'E1: 12b รันกับฐาน DR = ถูกปฏิเสธ');
}

// ── ขั้น E6 (20261220a): super user แก้ได้ทุกโรงงาน + ผู้บริหารผูกดูภาพรวมจากชั้นบน (ดูอย่างเดียว) + ด่านสร้างบัญชีให้ไซต์ ──
// สถานะต่อจาก E1: B = super user (P5) · A + N = admin ไซต์ P4 · D ผูก AMF
{
  const TSG = 'a0000000-0000-4000-8000-000000000001';
  const TSAT = 'a0000000-0000-4000-8000-000000002100';
  const P9 = 'c0000000-0000-4000-8000-000000009140';
  const QA4 = 'b0000000-0000-4000-8000-000000000041';
  const TEAM4 = 'b0000000-0000-4000-8000-000000000042';
  const card = async (k) => (await q(`select grp.access_token_hook('{"user_id":"${ids[k]}","claims":{"sub":"${ids[k]}","role":"authenticated"}}'::jsonb) e`))[0].e.claims.grp;
  const asG = async (k, fn) => {
    const claims = { sub: ids[k], role: 'authenticated', grp: await card(k) };
    await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); }
  };
  const one = async (k, sql) => asG(k, async () => (await q(sql))[0]);
  const before = { A: await card('A'), B: await card('B'), D: await card('D'), N: await card('N') };
  for (let i = 0; i < 2; i++) await db.exec(load('20261220a_grp_overview_main.sql', 'thai_summit_esm'));
  ok((await q(`select to_regclass('grp.overview_nodes') t`))[0].t !== null, 'E6: ติดตั้ง (รัน 2 รอบ) ไม่พัง');
  for (const k of ['A', 'D', 'N']) {
    const c = await card(k);
    ok(c.see.join() === before[k].see.join() && c.write.join() === before[k].write.join() && c.home === before[k].home,
      `E6: ไม่ใช่ super + ยังไม่ผูกภาพรวม = บัตร ${k} เหมือนเดิมเป๊ะ`);
  }
  // super user (B) = แก้ได้ทุกโรงงาน (user 17/12 "super adminทำได้หมด")
  const allPlants = (await q(`select id from public.org_nodes where kind = 'plant' and is_active order by id`)).map((r) => r.id);
  const cB = await card('B');
  ok(allPlants.length >= 3 && cB.see.join() === allPlants.join() && cB.write.join() === allPlants.join() && cB.home === P5,
    'E6: super B เห็นและแก้ได้ทุกโรงงาน · home เดิม P5 ' + JSON.stringify(cB));
  ok((await asG('B', () => q(`select count(*) n from public.four_m_logs where plant_node_id = '${P4}'`)))[0].n > 0, 'E6: super อ่านข้อมูลงาน P4 ได้');
  ok((await asG('B', () => q(`update public.four_m_logs set note = note where plant_node_id = '${P4}' returning id`))).length > 0, 'E6: super แก้ข้อมูลงาน P4 ได้');
  ok((await asG('B', () => err(`insert into public.four_m_logs (note, plant_node_id) values ('e6', '${P4}')`))) === null, 'E6: super เพิ่มแถวลง P4 ได้');
  ok((await asG('B', () => err(`insert into public.org_nodes (id, kind, name, parent_id) values ('e6000000-0000-4000-8000-000000000001', 'company', 'X', '${TSG}')`))) !== null,
    'E6: super แก้ข้อมูลงานได้ แต่สร้างโหนดชั้นบนจาก client ไม่ได้ (เหมือนเดิม)');
  ok((await asG('A', () => q(`update public.four_m_logs set note = 'e6a' where plant_node_id = '${P5}' returning id`))).length === 0, 'E6: admin P4 ยังแก้ข้อมูล P5 ไม่ได้');

  // ผู้บริหาร (D · ไม่ใช่ super) ผูกดูภาพรวมที่ TSG = ดูอย่างเดียว
  // แถวงานที่ P9 (นอกสาย AMF ของ D) ไว้ทดสอบว่าผูกแล้วเห็นเพิ่ม
  await db.exec(`insert into public.four_m_logs (note, plant_node_id) values ('e6', '${P9}')`);
  const p9n = (await q(`select count(*) n from public.four_m_logs where plant_node_id = '${P9}'`))[0].n;
  ok(!before.D.see.includes(P9), 'E6: ก่อนผูก D ไม่เห็น P9');
  const dBefore = await asG('D', async () => (await q(`select count(*) n from public.four_m_logs where plant_node_id = '${P9}'`))[0].n);
  ok((await asG('B', () => err(`select public.grp_overview_set('${ids.D}', '${TSG}', true, 'EVP ดูทั้งเครือ')`))) === null, 'E6: super ผูกผู้บริหาร (ไม่ใช่ super) ดูภาพรวมที่ TSG ได้');
  const cD = await card('D');
  ok([P4, P5, P9].every((x) => cD.see.includes(x)) && cD.write.join() === before.D.write.join() && cD.home === before.D.home,
    'E6: บัตร D เห็นทุกโรงงานใต้ TSG · write/home เดิม ' + JSON.stringify(cD));
  const dAfter = (await asG('D', () => q(`select count(*) n from public.four_m_logs where plant_node_id = '${P9}'`)))[0].n;
  ok(dAfter == p9n && p9n > 0 && dBefore == 0, `E6: D อ่านข้อมูลงาน P9 ได้หลังผูก (ก่อน ${dBefore} · หลัง ${dAfter} · ทั้งหมด ${p9n})`);
  ok((await asG('D', () => q(`update public.four_m_logs set note = note where plant_node_id = '${P9}' returning id`))).length === 0, 'E6: D แก้ข้อมูลงาน P9 ไม่ได้ (ดูอย่างเดียว)');
  ok((await asG('D', () => q(`update public.four_m_logs set note = 'e6d' where plant_node_id = '${P5}' returning id`))).length === 0, 'E6: D แก้ข้อมูลงาน P5 ไม่ได้ (ดูอย่างเดียว)');
  ok((await asG('D', () => err(`insert into public.four_m_logs (note, plant_node_id) values ('e6d', '${P5}')`))) !== null, 'E6: D เพิ่มแถวลง P5 ไม่ได้');
  const lst = (await one('B', `select public.grp_overview_list() o`)).o;
  ok(lst.bindings.length === 1 && lst.bindings[0].node_id === TSG && lst.bindings[0].profile_id === ids.D && 'full_name' in lst.bindings[0]
     && lst.nodes.map((n) => n.kind).join().startsWith('company_group'),
    'E6: รายการผูก (มีชื่อคน) + โหนดชั้นบนให้เลือก (เรียงกลุ่ม → SPG → บริษัท → โรงงาน)');
  ok(!lst.nodes.some((n) => n.id === QA4), 'E6: ตัวเลือกไม่มีส่วนงาน');

  // ด่าน
  ok((await asG('A', () => err(`select public.grp_overview_set('${ids.A}', '${TSG}', true)`)))?.includes('เฉพาะ super'), 'E6: admin ไซต์ผูกภาพรวมไม่ได้');
  ok((await asG('A', () => err(`select public.grp_overview_list()`)))?.includes('เฉพาะ super'), 'E6: admin ไซต์อ่านรายการผูกไม่ได้');
  ok((await asG('D', () => err(`select public.grp_overview_set('${ids.D}', '${P4}', true)`)))?.includes('เฉพาะ super'), 'E6: ผู้บริหารผูกเพิ่มให้ตัวเองไม่ได้');
  ok((await asG('B', () => err(`select public.grp_overview_set('${ids.D}', '${QA4}', true)`)))?.includes('ชั้นบน'), 'E6: ผูกที่ส่วนงานไม่ได้');
  ok((await asG('B', () => err(`insert into grp.overview_nodes (profile_id, node_id) values ('${ids.B}', '${TSAT}')`))) !== null, 'E6: client เขียนทะเบียนตรงไม่ได้');
  ok((await q(`select has_function_privilege('anon', 'public.grp_overview_set(uuid,uuid,boolean,text)', 'execute') x`))[0].x === false, 'E6: anon เรียก RPC ไม่ได้');
  ok((await q(`select count(*) n from grp.admin_log where action = 'overview_on'`))[0].n == 1, 'E6: การผูกลงประวัติ');

  // ถอด super = กลับเป็นโรงงานบ้าน
  await db.exec(`delete from grp.super_users where profile_id = '${ids.B}'`);
  const cB2 = await card('B');
  ok(cB2.see.join() === P5 && cB2.write.join() === P5 && cB2.su === false, 'E6: ไม่เป็น super แล้ว = กลับเป็นโรงงานบ้าน ' + JSON.stringify(cB2));
  await db.exec(`insert into grp.super_users (profile_id, note) values ('${ids.B}', 'เทส')`);
  ok((await card('B')).write.length === allPlants.length, 'E6: กลับเป็น super = แก้ได้ทุกโรงงานอีกครั้ง');

  // ด่าน delete-user / reset-user-password (service_role เท่านั้น)
  const su = async (k) => (await q(`select public.grp_live_is_super('${ids[k]}') x`))[0].x;
  ok((await su('B')) === true && (await su('A')) === false && (await su('D')) === false, 'E6: ตัวเช็ค super ของ edge ตอบถูก');
  ok((await q(`select has_function_privilege('authenticated', 'public.grp_live_is_super(uuid)', 'execute') a,
                      has_function_privilege('service_role', 'public.grp_live_is_super(uuid)', 'execute') s`))
       .map((r) => `${r.a},${r.s}`).join() === 'false,true', 'E6: ตัวเช็ค super ของ edge เรียกได้เฉพาะ service_role');

  // ด่านสร้างบัญชี (create-user ใช้ service_role)
  const ut = async (k, node) => { try { return (await q(`select public.grp_user_target('${ids[k]}', '${node}') t`))[0].t; } catch (e) { return e.message; } };
  ok((await ut('A', TEAM4))?.plant === P4 && (await ut('A', TEAM4))?.site === P4, 'E6: admin P4 สร้างบัญชีที่ทีมใต้ P4 ได้ (plant = P4)');
  ok(String(await ut('A', P5)).includes('ไม่ได้เป็นผู้ดูแล'), 'E6: admin P4 สร้างบัญชีให้ P5 ไม่ได้');
  ok((await ut('B', P9))?.plant === P9, 'E6: super สร้างบัญชีให้โรงงาน P9 ได้');
  ok(String(await ut('B', TSAT)).includes('ต้องอยู่ในโรงงาน'), 'E6: โหนดเหนือโรงงาน (บริษัท) = ยังไม่รับ');
  ok(String(await ut('D', P4)).includes('ไม่ได้เป็นผู้ดูแล'), 'E6: คนทั่วไป (ไม่ใช่ admin) = ไม่ผ่าน');
  ok(String(await ut('B', 'e6000000-0000-4000-8000-0000000000ff')).includes('ไม่พบโหนด'), 'E6: โหนดไม่มีในผัง = ไม่ผ่าน');
  ok((await q(`select has_function_privilege('authenticated', 'public.grp_user_target(uuid,uuid)', 'execute') a,
                      has_function_privilege('service_role', 'public.grp_user_target(uuid,uuid)', 'execute') s`))
       .map((r) => `${r.a},${r.s}`).join() === 'false,true', 'E6: ด่านสร้างบัญชีเรียกได้เฉพาะ service_role');

  ok(await db.exec(load('20261220a_grp_overview_main.sql', 'thai_summit_2')).then(() => false, () => true), 'E6: รันกับฐาน DR = ถูกปฏิเสธ');
  ok(await db.exec(load('20261220a_grp_overview_main.sql', 'postgres')).then(() => false, () => true), 'E6: รันนอกฐาน INET = ถูกปฏิเสธ');

  // ย้อน
  await db.exec(load('20261220_grp_overview.rollback_main.sql', 'thai_summit_esm'));
  const cB3 = await card('B');
  const cD3 = await card('D');
  ok(cB3.see.join() === P5 && cB3.write.join() === P5 && cD3.see.join() === before.D.see.join(), 'E6 rollback: compute กลับเป็นของ 08b (super ไม่ได้ทุกโรงงาน · ภาพรวมไม่มีผลแม้ทะเบียนยังอยู่)');
  ok((await q(`select to_regprocedure('public.grp_user_target(uuid,uuid)') a, to_regprocedure('grp.rpc_overview_set(uuid,uuid,boolean,text)') b,
                      to_regprocedure('public.grp_live_is_super(uuid)') c, to_regprocedure('grp.svc_is_super(uuid)') d`))
       .every((r) => r.a === null && r.b === null && r.c === null && r.d === null), 'E6 rollback: ถอด RPC + ด่านสร้างบัญชี + ตัวเช็ค super');
  await db.exec(load('20261220a_grp_overview_main.sql', 'thai_summit_esm'));
  ok((await card('D')).see.includes(P9), 'E6: รันซ้ำหลังย้อน = ทะเบียนเดิมใช้ต่อ');
  // คืนสภาพให้ขั้นถัดไป: ถอดผูก + ย้อน + คืนแถวที่ super แก้/เพิ่ม
  await asG('B', () => q(`select public.grp_overview_set('${ids.D}', '${TSG}', false)`));
  await db.exec(load('20261220_grp_overview.rollback_main.sql', 'thai_summit_esm'));
  await db.exec(`delete from public.four_m_logs where note = 'e6'`);
  ok(JSON.stringify((await card('B')).see) === JSON.stringify(before.B.see) && JSON.stringify((await card('D')).see) === JSON.stringify(before.D.see),
    'E6: คืนสภาพบัตร B/D ก่อนขั้นถัดไป');
}

// ── 4 แกน (20261224a): Authorization รวมที่ grp.user_access (view ⊂ edit ⊂ admin) แทน site_admins + overview_nodes ──
// สถานะต่อจาก E6: B = super (P5) · A + N = admin ไซต์ P4 · D admin TSAT (หมดอายุ) · E6 ถูกย้อนแล้ว
{
  const TSG = 'a0000000-0000-4000-8000-000000000001';
  const AMF = 'a0000000-0000-4000-8000-000000002000';
  const P9 = 'c0000000-0000-4000-8000-000000009140';
  const card = async (k) => (await q(`select grp.access_token_hook('{"user_id":"${ids[k]}","claims":{"sub":"${ids[k]}","role":"authenticated"}}'::jsonb) e`))[0].e.claims.grp;
  const asG = async (k, fn) => {
    const claims = { sub: ids[k], role: 'authenticated', grp: await card(k) };
    await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); }
  };
  const one = async (k, sql) => asG(k, async () => (await q(sql))[0]);
  const same = (a, b) => JSON.stringify([a.see, a.write, a.home, a.adm, a.su]) === JSON.stringify([b.see, b.write, b.home, b.adm, b.su]);
  await db.exec(load('20261220a_grp_overview_main.sql', 'thai_summit_esm'));
  await asG('B', () => q(`select public.grp_overview_set('${ids.D}', '${TSG}', true, 'EVP')`));
  const before = { A: await card('A'), B: await card('B'), D: await card('D'), N: await card('N') };
  const sa0 = Number((await q(`select count(*) n from grp.site_admins`))[0].n);
  for (let i = 0; i < 2; i++) await db.exec(load('20261224a_grp_user_access_main.sql', 'thai_summit_esm'));
  ok((await q(`select to_regclass('grp.user_access') t`))[0].t !== null, '4แกน: ติดตั้ง (รัน 2 รอบ) ไม่พัง');
  ok(Number((await q(`select count(*) n from grp.user_access where level = 'admin'`))[0].n) === sa0 && sa0 >= 2,
    `4แกน: ย้ายผู้ดูแลไซต์เข้าตารางเดียวครบ (${sa0} แถว)`);
  ok(Number((await q(`select count(*) n from grp.user_access where level = 'view' and profile_id = '${ids.D}' and node_id = '${TSG}'`))[0].n) === 1,
    '4แกน: ย้ายผูกดูภาพรวมเข้าตารางเดียว (level view)');
  for (const k of ['A', 'B', 'D', 'N']) ok(same(await card(k), before[k]), `4แกน: บัตร ${k} เหมือนก่อนย้ายเป๊ะ`);

  // ระดับ edit (ใหม่) · ใครตั้งได้
  ok((await asG('B', () => err(`select public.grp_user_access_set('${ids.A}', '${P9}', 'edit')`))) === null, '4แกน: super ให้ A แก้ P9 ได้');
  let cA = await card('A');
  ok(cA.see.includes(P9) && cA.write.includes(P9) && cA.home === P4 && cA.adm.join() === before.A.adm.join(), '4แกน: edit = เห็น+แก้ P9 · บ้าน/ผู้ดูแลเดิม ' + JSON.stringify(cA));
  ok((await asG('A', () => q(`update public.four_m_logs set note = note where plant_node_id = '${P9}' returning id`).then(() => null, (e) => e.message))) === null,
    '4แกน: A แก้ข้อมูลงาน P9 ได้ (ไม่ error)');
  ok((await asG('A', () => err(`select public.grp_user_access_set('${ids.N}', '${P5}', 'edit')`)))?.includes('ไม่ได้เป็นผู้ดูแลไซต์นี้'), '4แกน: admin P4 ให้สิทธิ์ที่ P5 ไม่ได้');
  ok((await asG('A', () => err(`select public.grp_user_access_set('${ids.B}', '${P4}', 'edit')`))) === null, '4แกน: admin P4 ให้คนนอกไซต์ "แก้" P4 ได้');
  ok((await asG('A', () => err(`select public.grp_user_access_set('${ids.B}', '${P4}', 'admin')`)))?.includes('เฉพาะคนในไซต์'), '4แกน: admin P4 ให้คนนอกไซต์เป็นผู้ดูแลไม่ได้');
  ok((await asG('A', () => err(`select public.grp_user_access_set('${ids.A}', '${P4}', 'view')`)))?.includes('ตัวเอง'), '4แกน: ตั้งสิทธิ์ให้ตัวเองไม่ได้');
  ok((await asG('B', () => err(`select public.grp_user_access_set('${ids.N}', '${AMF}', 'edit')`)))?.includes('บริษัทหรือโรงงาน'), '4แกน: edit ที่ SPG ไม่ได้');
  ok((await asG('B', () => err(`select public.grp_user_access_set('${ids.N}', 'b0000000-0000-4000-8000-000000000041', 'view')`)))?.includes('ชั้นบน'), '4แกน: ผูกที่ส่วนงานไม่ได้');
  ok((await asG('B', () => err(`select public.grp_user_access_set('${ids.N}', '${AMF}', 'view')`))) === null && (await card('N')).see.includes(P5),
    '4แกน: view ที่ SPG = เห็นทุกโรงงานใต้ (ไม่ได้แก้)');
  ok(!(await card('N')).write.includes(P5), '4แกน: view ไม่ได้ write');
  ok((await asG('B', () => err(`select public.grp_user_access_set('${ids.N}', '${P9}', 'boss')`)))?.includes('view / edit / admin'), '4แกน: ระดับนอกชุด = ปฏิเสธ');

  // RPC เดิมของ /group-admin ใช้ตารางใหม่
  ok((await asG('B', () => err(`select public.grp_site_admin_add('${P9}', '${ids.D}')`))) === null, '4แกน: grp_site_admin_add เดิมยังใช้ได้');
  const cD = await card('D');
  ok(cD.adm.includes(P9) && cD.write.includes(P9), '4แกน: ผู้ดูแล (admin) ⊃ แก้ — D แก้ข้อมูล P9 ได้');
  const ov = (await one('B', `select public.grp_admin_overview() o`)).o;
  const p9 = ov.sites.find((s) => s.id === P9);
  ok(p9?.admins.some((a) => a.profile_id === ids.D), '4แกน: overview เห็นผู้ดูแล P9 จากตารางใหม่');
  ok((await one('B', `select public.grp_overview_list() o`)).o.bindings.some((b) => b.profile_id === ids.D && b.node_id === TSG), '4แกน: รายการผูกภาพรวมอ่านจากตารางใหม่');

  // แผงจอ /add-user
  const uA = (await one('A', `select public.grp_user_access('${ids.A}') u`)).u;
  ok(uA.can_edit === false && uA.home?.id === P4 && uA.rows.some((r) => r.node_id === P9 && r.level === 'edit') && Array.isArray(uA.responsible),
    '4แกน: อ่านของตัวเองได้ (แก้ไม่ได้) · มีบ้าน + แถว + Responsible');
  ok((await asG('N', () => err(`select public.grp_user_access('${ids.B}')`)))?.includes('ไม่ได้เป็นผู้ดูแลไซต์'), '4แกน: admin P4 อ่านของคน P5 ไม่ได้');
  const uN = (await one('A', `select public.grp_user_access('${ids.N}') u`)).u;
  ok(uN.can_edit === true && uN.options.every((o) => o.id === P4), '4แกน: admin P4 แก้คนใน P4 ได้ · ตัวเลือก = ไซต์ที่ตัวเองดูแล');

  // ถอด · หมดอายุ · ด่าน
  const rowP9 = (await q(`select id from grp.user_access where profile_id = '${ids.A}' and node_id = '${P9}'`))[0].id;
  ok((await asG('N', () => err(`select public.grp_user_access_remove('${rowP9}')`)))?.includes('ไม่ได้เป็นผู้ดูแล'), '4แกน: admin P4 ถอดสิทธิ์ที่ P9 ไม่ได้');
  await db.exec(`update grp.user_access set starts_on = '2019-01-01', ends_on = '2020-01-01' where id = '${rowP9}'`);
  ok(!(await card('A')).write.includes(P9), '4แกน: หมดอายุ = ไม่อยู่ในบัตร');
  ok((await asG('B', () => err(`select public.grp_user_access_remove('${rowP9}')`))) === null && !(await card('A')).see.includes(P9), '4แกน: super ถอดได้');
  ok((await asG('A', () => err(`select * from grp.user_access`))) !== null, '4แกน: client อ่านตารางตรงไม่ได้');
  ok((await q(`select has_function_privilege('anon', 'public.grp_user_access_set(uuid,uuid,text,date,date,text)', 'execute') x`))[0].x === false, '4แกน: anon เรียกไม่ได้');
  ok((await q(`select count(*) n from grp.admin_log where action in ('access_set', 'access_remove')`))[0].n >= 4, '4แกน: ทุกการตั้ง/ถอดลงประวัติ');
  ok(await db.exec(load('20261224a_grp_user_access_main.sql', 'thai_summit_2')).then(() => false, () => true), '4แกน: รันกับฐานอื่น = ถูกปฏิเสธ');

  // ย้อน
  const rb = await db.exec(load('20261224_grp_user_access.rollback_main.sql', 'thai_summit_esm'));
  ok(Number(Object.values(rb.at(-1).rows[0])[3]) === 0, '4แกน rollback: ถอดฟังก์ชันใหม่หมด ' + JSON.stringify(rb.at(-1).rows));
  ok(Number((await q(`select count(*) n from grp.site_admins where site_node_id = '${P9}' and profile_id = '${ids.D}'`))[0].n) === 1
    && (await card('D')).adm.includes(P9), '4แกน rollback: ผู้ดูแลที่ตั้งหลังย้ายถูกคัดกลับตารางเดิม · บัตรใช้ของเดิม');
  ok(!(await card('D')).write.includes(P9), '4แกน rollback: กติกาเดิม (ผู้ดูแลไม่ได้ write อัตโนมัติ)');
  ok((await card('N')).see.includes(P5) && !(await card('N')).write.includes(P5), '4แกน rollback: แถว view ที่ตั้งหลังย้าย คัดกลับ overview_nodes = ยังดูได้ (ไม่ได้แก้)');
  await db.exec(load('20261224_grp_user_access.rollback_main.sql', 'thai_summit_esm'));
  ok(true, '4แกน rollback: รันย้อนซ้ำได้');
  await db.exec(load('20261224a_grp_user_access_main.sql', 'thai_summit_esm'));
  ok((await card('D')).write.includes(P9), '4แกน: รันซ้ำหลังย้อน = ตารางใหม่ใช้ต่อ');

  // คืนสภาพให้ขั้นถัดไป
  await asG('B', () => q(`select public.grp_site_admin_remove(id) from grp.user_access where node_id = '${P9}' and profile_id = '${ids.D}'`).catch(() => null));
  await db.exec(`delete from grp.user_access where (profile_id = '${ids.D}' and node_id = '${P9}') or (profile_id = '${ids.N}' and node_id = '${AMF}') or (profile_id = '${ids.B}' and node_id = '${P4}')`);
  await asG('B', () => q(`select public.grp_overview_set('${ids.D}', '${TSG}', false)`));
  await db.exec(load('20261224_grp_user_access.rollback_main.sql', 'thai_summit_esm'));
  await db.exec(load('20261220_grp_overview.rollback_main.sql', 'thai_summit_esm'));
  await db.exec(`delete from grp.user_access; delete from grp.overview_nodes`);   // ตารางคงไว้หลังย้อน — ล้างให้ขั้นถัดไปเห็นสภาพก่อนติดตั้ง
  ok(same(await card('A'), before.A) && (await card('B')).see.join() === P5 && (await card('B')).su === true, '4แกน: คืนสภาพบัตร A/B ก่อนขั้นถัดไป (สภาพหลังย้อน E6)');
}

// ── ขั้น E7 (20261221a): ลงผังชั้นบนทุกบริษัทในเครือ (SPG → บริษัท/โรงงาน ชั้นเดียว · แก้ 17/12) จากทะเบียน Com Code + ไฟล์บัญชีในรีโป ──
{
  const TSG = 'a0000000-0000-4000-8000-000000000001';
  const AMF = 'a0000000-0000-4000-8000-000000002000';
  const TSAT = 'a0000000-0000-4000-8000-000000002100';
  const sid = (k, code) => `a0000000-0000-4000-8${k}00-${code.padStart(12, '0')}`;
  const E7 = '20261221a_grp_org_upper_seed_main.sql';
  const E7RB = '20261221_grp_org_upper_seed.rollback_main.sql';
  const fail = (sql) => db.exec(sql).then(() => null, async (e) => { await db.exec('rollback'); return e.message; });
  // ฐานจริงมี code ของ 4 โหนดเดิม (20261120) — fixture ไม่มี ⇒ เติมให้เหมือนจริง
  await db.exec(`update public.org_nodes set code = 'TSG' where id = '${TSG}'; update public.org_nodes set code = '2000' where id = '${AMF}';
    update public.org_nodes set code = '2100' where id = '${TSAT}'; update public.org_nodes set code = '2140' where id = '${P4}';`);
  const before = (await q(`select count(*) n from public.org_nodes`))[0].n;
  const card = async (k) => (await q(`select grp.access_token_hook('{"user_id":"${ids[k]}","claims":{"sub":"${ids[k]}","role":"authenticated"}}'::jsonb) e`))[0].e.claims.grp;
  const seeA = JSON.stringify((await card('A')).see);
  const cnt = async (kind) => (await q(`select count(*) n from public.org_nodes where kind = '${kind}' and code is not null and is_active`))[0].n;
  // fixture: TSAT มีโรงงาน P5 อีกตัว + ประวัติ admin ไซต์ TSAT ⇒ ปิดโหนด TSAT ไม่ได้ = หยุดทั้งก้อน ไม่แตะอะไร
  const e1 = await fail(load(E7, 'thai_summit_esm'));
  ok(String(e1).includes('ปิดโหนดบริษัท TSAT (2100) ไม่ได้') && String(e1).includes('ลูกในผัง=1') && String(e1).includes('grp.site_admins'),
     'E7: บริษัท TSAT ยังมีลูกอื่น/แถวชี้อยู่ = หยุดทั้งก้อน ' + e1);
  ok((await q(`select count(*) n from public.org_nodes`))[0].n == before && (await q(`select parent_id p from public.org_nodes where id = '${P4}'`))[0].p === TSAT
     && (await q(`select to_regclass('grp.org_flatten_log') t`))[0].t === null, 'E7: หยุดแล้วไม่มีอะไรเปลี่ยน');
  // ทำให้เหมือนฐานจริง (TSAT มีลูกแค่ TSAT-P4 · ไม่มีแถวชี้ · เช็คแล้ว 17/12 บน Supabase แบบอ่านอย่างเดียว) — เก็บไว้คืนหลังจบบล็อก
  await db.exec(`create table e7_sa as select * from grp.site_admins where site_node_id = '${TSAT}';
    delete from grp.site_admins where site_node_id = '${TSAT}';
    update public.org_nodes set parent_id = '${AMF}' where id = '${P5}';`);
  for (let i = 0; i < 2; i++) await db.exec(load(E7, 'thai_summit_esm'));
  ok(await cnt('spg') == 8 && await cnt('company') == 15 && await cnt('plant') == 18, `E7: ลงครบ SPG 8 · บริษัทที่ยังไม่มีโรงงาน 15 · โรงงาน 18 (รัน 2 รอบ)`);
  ok((await q(`select count(*) n from public.org_nodes`))[0].n - before == 7 + 15 + 17, 'E7: เพิ่มเฉพาะโหนดใหม่ (ไม่ซ้ำ AMF/TSAT-P4 เดิม · ไม่สร้างโหนดบริษัทของบริษัทที่มีโรงงาน)');
  ok((await q(`select count(*) n from (select kind, code from public.org_nodes where code is not null group by 1, 2 having count(*) > 1) x`))[0].n == 0, 'E7: ไม่มี kind+code ซ้ำ');
  ok((await q(`select parent_id p from public.org_nodes where id = '${P4}'`))[0].p === AMF, 'E7: TSAT-P4 เดิม (id เดิม) ย้ายขึ้นไปอยู่ใต้ AMF ตรง');
  ok((await q(`select is_active a from public.org_nodes where id = '${TSAT}'`))[0].a === false, 'E7: โหนดบริษัท TSAT เดิม = ปิด (ไม่ลบ)');
  ok((await q(`select string_agg(p.name || '<' || s.code, ',' order by p.code) x from public.org_nodes p join public.org_nodes s on s.id = p.parent_id
       where p.kind = 'plant' and p.code in ('2110', '2130', '2140')`))[0].x === 'TSAT-P1<2000,TSAT-P3<2000,P4<2000', 'E7: TSAT-P1 / P3 / P4 = 3 โหนดแยก อยู่ใต้ AMF ชั้นเดียวกัน');
  ok((await q(`select count(*) n from public.org_nodes where kind = 'company' and is_active and code in ('1200','2100','2200','2300','2900','1400','1500','1600','1800','3100','3200')`))[0].n == 0,
     'E7: บริษัทที่มีโรงงาน 11 แห่ง ไม่มีโหนดบริษัทคั่น');
  ok((await q(`select s.code from public.org_nodes p join public.org_nodes s on s.id = p.parent_id where p.id = '${sid(3, '1410')}'`))[0].code === '4000', 'E7: TSGP-P1 อยู่ใต้ SPG Mocy 4000 ตรง');
  ok((await q(`select parent_id p from public.org_nodes where id = '${sid(3, '1210')}'`))[0].p === AMF, 'E7: TSLA (โรงงาน 1210) อยู่ใต้ AMF เดิม');
  ok((await q(`select count(*) n from public.org_nodes where id = '${sid(2, '2900')}'`))[0].n == 0 && (await q(`select name from public.org_nodes where id = '${sid(3, '2900')}'`))[0].name === 'TSAP',
     'E7: TSAP = โรงงาน 2900 ตัวเดียว (ไม่มีโหนดบริษัท 2900 แล้ว)');
  ok((await q(`select p.code from public.org_nodes c join public.org_nodes p on p.id = c.parent_id where c.kind = 'company' and c.name = 'ITSA'`))
       .map((r) => r.code).join() === '2000' && (await q(`select code from public.org_nodes where kind = 'company' and name = 'ITSA'`))[0].code === '600',
     'E7: บริษัทที่ยังไม่มีโรงงาน (ITSA · รหัส B1 600) อยู่ใต้ AMF');
  ok((await q(`select grp.site_of('${sid(3, '1210')}') s`))[0].s === sid(3, '1210'), 'E7: โรงงานใหม่เป็นไซต์ของตัวเอง');
  ok((await q(`select grp.site_of(id) s from public.org_nodes where id = 'b0000000-0000-4000-8000-000000000041'`))[0].s === P4, 'E7: ส่วนงานใต้ P4 ยังเป็นไซต์ P4');
  ok((await q(`select '${sid(3, '3140')}' = any(grp.plants_under('${TSG}')) and '${P4}' = any(grp.plants_under('${AMF}')) x`))[0].x === true, 'E7: TSG/AMF ไล่ลงถึงโรงงาน (TSPT-P4 · P4)');
  ok(JSON.stringify((await card('A')).see) === seeA, 'E7: บัตรคนเดิมไม่เปลี่ยน');
  // ── ขั้น E9 (20261225a): super user เห็น/จัดการชั้นบนจากจอ · เพิ่มหน่วยแล้วอ่านแถวกลับได้ ──
  {
    const E9 = '20261225a_grp_org_upper_manage_main.sql';
    const E9RB = '20261225_grp_org_upper_manage.rollback_main.sql';
    const asG = async (k, fn) => {
      const claims = { sub: ids[k], role: 'authenticated', grp: await card(k) };
      await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);`);
      try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); }
    };
    const NEW = 'e9000000-0000-4000-8000-000000000001';
    const vis = async (k) => (await asG(k, () => q(`select id from public.org_nodes order by id`))).map((r) => r.id).join();
    const addNode = (k, kind, parent, id = NEW) => asG(k, () => err(`insert into public.org_nodes (id, kind, name, code, parent_id) values ('${id}', '${kind}', 'X', '9999', ${parent ? `'${parent}'` : 'null'}) returning id`));
    const wipe = () => db.exec(`delete from public.org_nodes where id::text like 'e9000000%'`);
    const touch = (k, id) => asG(k, async () => { try { return (await q(`update public.org_nodes set name = name where id = '${id}' returning id`)).length; } catch { return -1; } });
    const pols = async () => JSON.stringify(await q(`select policyname, cmd, permissive, qual, with_check from pg_policies where tablename = 'org_nodes' order by 1`));
    const fnDef = async () => (await q(`select pg_get_functiondef('grp.visible_nodes()'::regprocedure) d`))[0].d;
    const all = (await q(`select id from public.org_nodes order by id`)).map((r) => r.id).join();
    const v0 = { A: await vis('A'), D: await vis('D'), N: await vis('N') };
    const [p0, f0] = [await pols(), await fnDef()];
    ok((await vis('B')) !== all && (await addNode('A', 'section', P4)) !== null, 'E9 ก่อนแก้: super เห็นผังไม่ครบ + เพิ่มส่วนงานแบบหน้าจอถูกตีกลับ (ยืนยันปัญหา)');
    for (let i = 0; i < 2; i++) await db.exec(load(E9, 'thai_summit_esm'));
    ok((await vis('B')) === all, 'E9: super เห็นผังครบทุกโหนด รวม SPG/บริษัทที่ยังไม่มีโรงงาน (รัน 2 รอบ)');
    for (const k of ['A', 'D', 'N']) ok((await vis(k)) === v0[k], `E9: ${k} (ไม่ใช่ super) เห็นผังเท่าเดิมทุกโหนด`);
    ok((await addNode('A', 'section', P4)) === null, 'E9: admin P4 เพิ่มส่วนงานใต้ P4 แล้วอ่านแถวกลับได้'); await wipe();
    ok((await addNode('A', 'section', sid(3, '2110'))) !== null, 'E9: admin P4 เพิ่มส่วนงานใต้ TSAT-P1 ไม่ได้');
    for (const [kind, parent] of [['spg', TSG], ['company', AMF], ['plant', AMF], ['plant', sid(2, '1100')]]) {
      ok((await addNode('B', kind, parent)) === null, `E9: super เพิ่ม ${kind} ได้`); await wipe();
      for (const k of ['A', 'D', 'N']) ok((await addNode(k, kind, parent)) !== null, `E9: ${k} เพิ่ม ${kind} ไม่ได้`);
    }
    for (const [kind, parent] of [['spg', AMF], ['company', TSG], ['plant', TSG], ['plant', P4], ['spg', null], ['company_group', TSG]])
      ok((await addNode('B', kind, parent)) !== null, `E9: super วาง ${kind} ผิดชั้น = ถูกปฏิเสธ`);
    ok((await touch('B', AMF)) === 1 && (await touch('B', TSG)) === 1 && (await touch('B', sid(3, '2110'))) === 1, 'E9: super แก้ชื่อ กลุ่ม/SPG/โรงงานได้');
    for (const k of ['A', 'D', 'N']) ok((await touch(k, AMF)) < 1 && (await touch(k, P4)) < 1 && (await touch(k, sid(3, '2110'))) < 1, `E9: ${k} แก้ชั้นบนไม่ได้`);
    // ย้ายโรงงาน + ปิด/เปิด + โรงงานใหม่ใช้ได้ทันทีโดยบัตรเดิม
    ok((await asG('B', () => q(`update public.org_nodes set is_active = false where id = '${sid(3, '3210')}' returning id`))).length === 1
      && (await asG('B', () => q(`update public.org_nodes set is_active = true where id = '${sid(3, '3210')}' returning id`))).length === 1, 'E9: super ปิดโรงงานแล้วเปิดกลับได้');
    ok((await asG('B', async () => { const a = await err(`insert into public.org_nodes (id, kind, name, code, parent_id) values ('${NEW}', 'plant', 'X', '9999', '${AMF}') returning id`);
      const b = await err(`insert into public.org_nodes (id, kind, name, parent_id) values ('e9000000-0000-4000-8000-000000000002', 'section', 'S', '${NEW}') returning id`);
      const c = (await q(`delete from public.org_nodes where id::text like 'e9000000%' returning id`)).length; return a === null && b === null && c === 2; })),
      'E9: super เพิ่มโรงงานใหม่ → เพิ่มส่วนงานใต้โรงงานนั้น → ลบ ได้ในบัตรใบเดิม');
    ok((await asG('A', async () => (await q(`delete from public.org_nodes where id = '${P4}' returning id`)).length)) === 0, 'E9: admin P4 ลบโหนดโรงงานตัวเองไม่ได้');
    ok((await asG('A', () => err(`update public.org_nodes set kind = 'spg', parent_id = '${TSG}' where id = 'b0000000-0000-4000-8000-000000000041'`))) !== null, 'E9: admin P4 เปลี่ยนส่วนงานเป็น SPG ไม่ได้');
    await db.exec(`delete from grp.super_users where profile_id = '${ids.B}'`);
    ok((await addNode('B', 'spg', TSG)) !== null && (await touch('B', AMF)) < 1, 'E9: ถอด super แล้วแก้ชั้นบนไม่ได้ทันที'); await wipe();
    await db.exec(`insert into grp.super_users (profile_id, note) values ('${ids.B}', 'เทส')`);
    ok((await fail(load(E9, 'thai_summit_2'))) !== null && (await fail(load(E9, 'postgres'))) !== null, 'E9: รันนอกฐาน INET = ถูกปฏิเสธ');
    await db.exec(load(E9RB, 'thai_summit_esm'));
    ok((await pols()) === p0 && (await fnDef()) === f0, 'E9 rollback: policy + ฟังก์ชันกลับเป็นของเดิมเป๊ะ');
    ok((await vis('A')) === v0.A && (await q(`select to_regprocedure('grp.me_is_super()') x`))[0].x === null, 'E9 rollback: ฟังก์ชันใหม่ถูกถอดหมด');
    ok((await q(`select id from public.org_nodes order by id`)).map((r) => r.id).join() === all, 'E9: จบแล้วผังเท่าเดิม');
  }
  // ใช้ร่วมกับ E6
  await db.exec(load('20261220a_grp_overview_main.sql', 'thai_summit_esm'));
  const ut = async (k, node) => { try { return (await q(`select public.grp_user_target('${ids[k]}', '${node}') t`))[0].t; } catch (e) { return e.message; } };
  ok((await ut('B', sid(3, '1210')))?.plant === sid(3, '1210'), 'E7+E6: super สร้างบัญชีให้โรงงาน TSLA ได้');
  ok(String(await ut('B', sid(2, '1100'))).includes('ต้องอยู่ในโรงงาน'), 'E7+E6: บริษัทที่ยังไม่มีโรงงาน (TSA) = สร้างบัญชียังไม่ได้');
  ok(String(await ut('A', sid(3, '1210'))).includes('ไม่ได้เป็นผู้ดูแล'), 'E7+E6: admin P4 สร้างบัญชีให้ TSLA ไม่ได้');
  ok((await ut('A', 'b0000000-0000-4000-8000-000000000042'))?.plant === P4, 'E7+E6: admin P4 ยังสร้างบัญชีที่ทีมใต้ P4 ได้หลังย้าย');
  await db.exec(load('20261220_grp_overview.rollback_main.sql', 'thai_summit_esm'));
  ok((await fail(load(E7, 'thai_summit_2'))) !== null, 'E7: รันกับฐาน DR = ถูกปฏิเสธ');
  ok((await fail(load(E7, 'postgres'))) !== null, 'E7: รันนอกฐาน INET = ถูกปฏิเสธ');
  ok((await q(`select has_table_privilege('authenticated', 'grp.org_flatten_log', 'select') x`))[0].x === false, 'E7: client อ่านทะเบียนการย้ายไม่ได้');
  // ย้อน: มีลูกชี้อยู่ = ปฏิเสธ (ไม่คืนอะไรเลย) · ไม่มี = คืนการย้าย/ปิด แล้วลบเฉพาะชุดนี้
  await db.exec(`insert into public.org_nodes (id, kind, name, parent_id, is_active) values ('e7000000-0000-4000-8000-000000000001', 'section', 'ส่วน TSLA', '${sid(3, '1210')}', true)`);
  ok(await db.exec(load(E7RB, 'thai_summit_esm')).then(() => false, (e) => e.message.includes('ยังมีแถวชี้')),
     'E7 rollback: มีส่วนงานใต้โรงงานใหม่ = ปฏิเสธทั้งก้อน');
  ok(await cnt('plant') == 18 && (await q(`select parent_id p from public.org_nodes where id = '${P4}'`))[0].p === AMF, 'E7 rollback: ปฏิเสธแล้วไม่ลบ ไม่คืนอะไรครึ่งทาง');
  await db.exec(`delete from public.org_nodes where id = 'e7000000-0000-4000-8000-000000000001'`);
  await db.exec(load(E7RB, 'thai_summit_esm'));
  ok((await q(`select count(*) n from public.org_nodes`))[0].n == before, 'E7 rollback: ผังกลับเท่าเดิม');
  ok((await q(`select parent_id p from public.org_nodes where id = '${P4}'`))[0].p === TSAT && (await q(`select is_active a from public.org_nodes where id = '${TSAT}'`))[0].a === true
     && (await q(`select to_regclass('grp.org_flatten_log') t`))[0].t === null, 'E7 rollback: TSAT-P4 กลับใต้ TSAT · TSAT เปิดกลับ · ทะเบียนการย้ายถูกลบ');
  ok((await q(`select count(*) n from public.org_nodes where id in ('${TSG}', '${AMF}', '${TSAT}', '${P4}')`))[0].n == 4, 'E7 rollback: 4 โหนดเดิมสาย P4 ไม่ถูกลบ');
  await db.exec(load(E7, 'thai_summit_esm'));
  ok(await cnt('plant') == 18 && (await q(`select parent_id p from public.org_nodes where id = '${P4}'`))[0].p === AMF, 'E7: รันซ้ำหลังย้อนได้');
  await db.exec(load(E7RB, 'thai_summit_esm'));
  await db.exec(`update public.org_nodes set parent_id = '${TSAT}' where id = '${P5}';
    insert into grp.site_admins select * from e7_sa; drop table e7_sa;
    update public.org_nodes set code = null where id in ('${TSG}', '${AMF}', '${TSAT}', '${P4}')`);
  ok(JSON.stringify((await card('A')).see) === seeA, 'E7: คืน fixture เดิมให้ขั้นถัดไป');
}

// ── ขั้น E8 (20261222a): ลง Cost Center ใต้ 18 โรงงาน (ทะเบียน cost_centers) จากไฟล์บัญชีในรีโป ──
{
  const TSG = 'a0000000-0000-4000-8000-000000000001';
  const AMF = 'a0000000-0000-4000-8000-000000002000';
  const TSAT = 'a0000000-0000-4000-8000-000000002100';
  const E8 = '20261222a_grp_cost_centers_seed_main.sql';
  const E8RB = '20261222_grp_cost_centers_seed.rollback_main.sql';
  const block = (s) => s.match(/\$cc\$\n([\s\S]*?)\n\$cc\$/)[1];
  ok(block(readFileSync(join(dir, E8), 'utf8')) === block(readFileSync(join(dir, '../../../supabase/migrations/20261103_cost_centers_sap_2027_main.sql'), 'utf8')),
     'E8: รายการรหัสตรงกับไฟล์บัญชี 20261103 ทุกบรรทัด');
  await db.exec(`update public.org_nodes set code = 'TSG' where id = '${TSG}'; update public.org_nodes set code = '2000' where id = '${AMF}';
    update public.org_nodes set code = '2100' where id = '${TSAT}'; update public.org_nodes set code = '2140' where id = '${P4}';
    create table e8_sa as select * from grp.site_admins where site_node_id = '${TSAT}';
    delete from grp.site_admins where site_node_id = '${TSAT}'; update public.org_nodes set parent_id = '${AMF}' where id = '${P5}';
    create table if not exists public.cost_centers (code text primary key, name text not null default '', section text, note text,
      sort_order integer not null default 100, is_active boolean not null default true, company text, plant_code text, level smallint);
    create table public.e8_lines (id serial primary key, cost_center text);
    create table public.e8_kpi (id serial primary key, scope_kind text, scope_value text);
    create table public.e8_resp (id serial primary key, resp_cost_centers text[]);
    insert into public.cost_centers (code, name, company, plant_code) values ('2140661101', 'ชื่อที่แอดมินแก้', 'TSAT', '2140');`);
  // ไฟล์ล้มกลางทรานแซกชัน → psql จริงตัดการเชื่อมต่อ · PGlite ใช้ session เดิม ⇒ ต้อง rollback เอง
  const fail = (sql) => db.exec(sql).then(() => null, async (e) => { await db.exec('rollback'); return e.message; });
  const cc = async (w = 'true') => Number((await q(`select count(*) n from public.cost_centers where ${w}`))[0].n);
  ok(String(await fail(load(E8, 'thai_summit_esm'))).includes('ยังไม่มีโหนดโรงงาน') && await cc() === 1,
     'E8: ยังไม่ลงผังชั้นบน (E7) = ปฏิเสธทั้งก้อน ไม่ลงอะไร');
  await db.exec(load('20261221a_grp_org_upper_seed_main.sql', 'thai_summit_esm'));
  for (let i = 0; i < 2; i++) await db.exec(load(E8, 'thai_summit_esm'));
  ok(await cc() === 707, 'E8: ทะเบียนมี 707 รหัส (รัน 2 รอบ)');
  ok(Number((await q(`select count(distinct c.plant_code) n from public.cost_centers c join public.org_nodes p on p.kind = 'plant' and p.code = c.plant_code`))[0].n) === 18,
     'E8: ทุกรหัสผูกโหนดโรงงานในผัง ครบ 18 โรงงาน');
  ok((await q(`select name from public.cost_centers where code = '2140661101'`))[0].name === 'ชื่อที่แอดมินแก้'
     && Number((await q(`select count(*) n from grp.cost_center_seed`))[0].n) === 706, 'E8: รหัสที่มีอยู่แล้วไม่ทับ และไม่นับเป็นของไฟล์นี้');
  ok(await cc(`code like '2910%' and plant_code = '2900'`) === 59, 'E8: TSAP รหัส 2910… อยู่ใต้โรงงาน 2900 (ไม่แกะจากรหัส)');
  ok(await cc(`company <> 'TSAT' and level is not null`) === 0 && await cc(`company = 'TSAT' and substr(code, 5, 1) in ('4', '5', '6') and level is distinct from substr(code, 5, 1)::smallint`) === 1,
     'E8: level เติมเฉพาะ TSAT ตามหลักที่ 5 (เว้นแถวเดิมที่มีอยู่แล้ว)');
  ok(await cc(`company = 'TCT' and name = ''`) === 78 && await cc(`not is_active`) === 21, 'E8: TCT ชื่อว่าง 78 · ปิด Dummy + ไลน์เก่า P4 รวม 21');
  ok(JSON.stringify((await q(`select grp.access_token_hook('{"user_id":"${ids.A}","claims":{"sub":"${ids.A}","role":"authenticated"}}'::jsonb) e`))[0].e.claims.grp.see) === JSON.stringify([P4]),
     'E8: บัตรคนเดิมไม่เปลี่ยน');
  ok((await fail(load(E8, 'thai_summit_2'))) !== null, 'E8: รันกับฐาน DR = ถูกปฏิเสธ');
  ok(String(await fail(load('20261221_grp_org_upper_seed.rollback_main.sql', 'thai_summit_esm'))).includes('20261222'),
     'E7 rollback: ยังมี Cost Center ของ E8 = ปฏิเสธ ให้ย้อน E8 ก่อน');
  for (const [sql, label] of [[`insert into public.e8_lines (cost_center) values ('1210662001')`, 'ไลน์'],
                              [`insert into public.e8_kpi (scope_kind, scope_value) values ('cost_center', '1210662002')`, 'ขอบเขต KPI'],
                              [`insert into public.e8_resp (resp_cost_centers) values ('{1210662003}')`, 'ผู้รับผิดชอบ CC']]) {
    await db.exec(sql);
    ok(String(await fail(load(E8RB, 'thai_summit_esm'))).includes('ยังมีแถวใช้รหัส') && await cc() === 707,
       `E8 rollback: มี${label}ใช้รหัสชุดนี้ = ปฏิเสธ ไม่ลบอะไร`);
    await db.exec(`delete from public.e8_lines; delete from public.e8_kpi; delete from public.e8_resp;`);
  }
  await db.exec(load(E8RB, 'thai_summit_esm'));
  ok(await cc() === 1 && (await q(`select to_regclass('grp.cost_center_seed') t`))[0].t === null, 'E8 rollback: ลบเฉพาะ 706 รหัสของไฟล์นี้ รหัสเดิมยังอยู่');
  await db.exec(load(E8RB, 'thai_summit_esm'));
  ok(true, 'E8 rollback: รันซ้ำได้');
  await db.exec(load(E8, 'thai_summit_esm'));
  ok(await cc() === 707, 'E8: ลงซ้ำหลังย้อนได้');
  await db.exec(load(E8RB, 'thai_summit_esm'));
  await db.exec(load('20261221_grp_org_upper_seed.rollback_main.sql', 'thai_summit_esm'));
  await db.exec(`drop table public.e8_lines, public.e8_kpi, public.e8_resp; delete from public.cost_centers;
    update public.org_nodes set parent_id = '${TSAT}' where id = '${P5}'; insert into grp.site_admins select * from e8_sa; drop table e8_sa;
    update public.org_nodes set code = null where id in ('${TSG}', '${AMF}', '${TSAT}', '${P4}')`);
  ok((await q(`select parent_id p from public.org_nodes where id = '${P4}'`))[0].p === TSAT, 'E8: คืน fixture เดิม (P4 ใต้ TSAT) ให้ขั้นถัดไป');
}
// ── ขั้น E2 (20261213a): สิทธิ์ของ role ต่อไซต์ (แม่แบบกรุ๊ป → ไซต์ทับรายคีย์) ──
// สถานะต่อจาก E1: B = super user (P5) · A (role admin) + N = admin ไซต์ P4
{
  const QA4 = 'b0000000-0000-4000-8000-000000000041';
  const card = async (k) => (await q(`select grp.access_token_hook('{"user_id":"${ids[k]}","claims":{"sub":"${ids[k]}","role":"authenticated"}}'::jsonb) e`))[0].e.claims.grp;
  const asG = async (k, fn) => {
    const claims = { sub: ids[k], role: 'authenticated', grp: await card(k) };
    await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); }
  };
  const one = async (k, sql) => asG(k, async () => (await q(sql))[0]);
  const hp = async (k, key) => (await one(k, `select public.has_perm('${key}') x`)).x;
  const ins = (scope, key, allowed, role = 'leader') =>
    `insert into public.role_permissions (role, permission_key, allowed, scope_node_id) values ('${role}', '${key}', ${allowed}, ${scope ? `'${scope}'` : 'null'})`;
  await db.exec(`update public.profiles set role = 'leader' where id in ('${ids.N}', '${ids.B}');
    insert into public.role_permissions (role, permission_key, allowed) values
      ('leader', 'k:view', true), ('leader', 'k:edit', false), ('leader', 'notification:set_token', true), ('dept_admin', 'k:dept', false);`);

  ok(await hp('N', 'k:view') === true && await hp('N', 'k:edit') === false && await hp('N', 'k:none') === false, 'E2: ยังไม่มีแถวไซต์ = ผลเท่าแม่แบบเป๊ะ');
  ok((await asG('N', () => err(ins(P4, 'k:edit', true)))) === null, 'E2: admin ไซต์ P4 (role leader · ไม่ถือ permissions:manage) ทับคีย์ของ P4 ได้');
  ok(await hp('N', 'k:edit') === true && await hp('B', 'k:edit') === false, 'E2: คน P4 ได้ค่าที่ทับ · คน P5 ยังได้แม่แบบ');
  ok((await asG('N', () => err(ins(P5, 'k:edit', true)))) !== null, 'E2: admin P4 ทับสิทธิ์ของไซต์ P5 ไม่ได้');
  ok((await asG('N', () => err(ins('a0000000-0000-4000-8000-000000002100', 'k:edit', true)))) !== null, 'E2: admin โรงงาน P4 ทับสิทธิ์ของบริษัท TSAT ไม่ได้');
  ok((await asG('N', () => q(`update public.role_permissions set allowed = true where scope_node_id is null and permission_key = 'k:edit' returning id`))).length === 0
    && (await asG('A', () => q(`update public.role_permissions set allowed = true where scope_node_id is null and permission_key = 'k:edit' returning id`))).length === 0,
    'E2: admin ไซต์ (รวม role admin) แก้แม่แบบกรุ๊ปไม่ได้');
  ok((await asG('N', () => q(`update public.role_permissions set scope_node_id = '${P5}' where scope_node_id = '${P4}' returning id`).then((r) => r.length, () => 0))) === 0,
    'E2: ย้ายแถวไซต์ตัวเองไปไซต์อื่นไม่ได้ (เช็คทั้งต้นทาง+ปลายทาง)');
  ok((await asG('B', () => q(`insert into public.role_permissions (role, permission_key, allowed) values ('leader', 'k:view', true)
      on conflict (scope_key, role, permission_key) do update set allowed = excluded.allowed returning id`))).length === 1,
    'E2: super user upsert แม่แบบด้วยคีย์ใหม่ (scope_key, role, permission_key) ได้');
  ok((await asG('B', () => err(ins(P4, 'k:other', true)))) === null, 'E2: super user ตั้งสิทธิ์ให้ไซต์ไหนก็ได้');
  ok((await asG('N', () => err(ins(P4, 'notification:set_token', false))))?.includes('ระดับกรุ๊ป'), 'E2: คีย์ระดับกรุ๊ป ไซต์ทับไม่ได้');
  ok((await asG('N', () => err(ins(QA4, 'k:edit', true))))?.includes('บริษัทหรือโรงงาน'), 'E2: ผูกสิทธิ์ที่แผนกไม่ได้ (ต้องเป็นไซต์)');
  await asG('N', () => q(ins(P4, 'k:view', false)));
  ok(await hp('N', 'k:view') === false && await hp('B', 'k:view') === true, 'E2: ไซต์ปิดคีย์ที่แม่แบบเปิดได้ (แม่แบบ = ค่าตั้งต้น ไม่ใช่เพดาน)');

  const pick = (m, key, role = 'leader') => m.rows.filter((r) => r.role === role && r.permission_key === key);
  const myN = (await one('N', `select public.grp_my_permissions() m`)).m;
  ok(myN.site === P4 && pick(myN, 'k:edit').length === 1 && pick(myN, 'k:edit')[0].allowed === true && pick(myN, 'k:view')[0].allowed === false,
    'E2: ชุดสิทธิ์ของจอ = ตัดสินแล้ว (ไซต์ทับแม่แบบ · คีย์ละแถวเดียว)');
  const myB = (await one('B', `select public.grp_my_permissions() m`)).m;
  ok(myB.site === P5 && pick(myB, 'k:edit')[0].allowed === false && pick(myB, 'k:view')[0].allowed === true && pick(myB, 'k:other').length === 0,
    'E2: คน P5 ได้ชุดแม่แบบ (ไม่เห็นค่าที่ P4 ทับ)');
  ok((await q(`select has_function_privilege('anon', 'public.grp_my_permissions()', 'execute') x`))[0].x === false, 'E2: anon เรียกชุดสิทธิ์ไม่ได้');

  ok((await asG('N', () => q(`delete from public.role_permissions where scope_node_id = '${P4}' and permission_key = 'k:view' returning id`))).length === 1
    && await hp('N', 'k:view') === true, 'E2: ลบแถวไซต์ = คืนตามแม่แบบ');
  ok((await asG('B', () => q(`delete from public.role_permissions where scope_node_id = '${P4}' and permission_key = 'k:edit' returning id`).then((r) => r.length))) === 1,
    'E2: super user คืนค่าของไซต์ได้');
  await asG('N', () => q(ins(P4, 'k:edit', true)));
  const wf = (await q(`select public.wf_profile_has_perm('${ids.N}', 'k:edit') n, public.wf_profile_has_perm('${ids.B}', 'k:edit') b`))[0];
  ok(wf.n === true && wf.b === false, 'E2: wf_profile_has_perm (ตัวเช็คสิทธิ์คนอื่นของ e-Workflow) ไล่ไซต์เหมือนกัน');
  await db.exec(`update public.profiles set is_dept_admin = true where id = '${ids.N}'; ${ins(P4, 'k:dept', true, 'dept_admin')}`);
  ok(await hp('N', 'k:dept') === true && await hp('N', 'page:/x') === false, 'E2: bucket แอดมินหน่วยงานไล่ไซต์ด้วย (ยังแจก page:* ไม่ได้)');
  ok(await hp('A', 'k:anything') === true, 'E2: role admin ผ่านทุกคีย์เหมือนเดิม');
  await db.exec(`update public.profiles set account_kind = 'shared' where id = '${ids.A}'`);
  ok(await hp('A', 'k:delete') === false, 'E2: บัญชีกลางห้าม :delete (ก่อน admin) เหมือนเดิม');
  await db.exec(`update public.profiles set account_kind = 'person' where id = '${ids.A}'`);

  const nSite = async () => Number((await q(`select count(*) n from public.role_permissions where scope_node_id is not null`))[0].n);
  const before = await nSite();
  for (let i = 0; i < 2; i++) await db.exec(load('20261213a_grp_site_perms_main.sql', 'thai_summit_esm'));
  ok(await nSite() === before && await hp('N', 'k:edit') === true, 'E2: รันซ้ำไม่แตะแถวที่ไซต์ทับไว้');
  ok(await db.exec(load('20261213a_grp_site_perms_main.sql', 'thai_summit_2')).then(() => false, () => true), 'E2: รันกับฐาน DR = ถูกปฏิเสธ');

  const rb2 = await db.exec(load('20261213_grp_site_perms.rollback_main.sql', 'thai_summit_esm'));
  const r2 = Object.values(rb2.at(-1).rows[0]).map(Number);
  ok(r2[0] === 0 && r2[1] === 0 && r2[2] === before, 'E2 rollback: ถอดฟังก์ชัน/คอลัมน์หมด · แถวไซต์ย้ายไป archive ครบ ' + JSON.stringify(r2));
  ok(await hp('N', 'k:edit') === false && await hp('N', 'k:view') === true, 'E2 rollback: has_perm เนื้อเดิม = ผลตามแม่แบบ');
  ok((await asG('B', () => q(`update public.role_permissions set allowed = true where permission_key = 'k:edit' returning id`))).length === 1, 'E2 rollback: ด่านทะเบียนกลางเดิมกลับมา (super แก้ได้)');
  ok((await q(`select count(*) n from pg_constraint where conname = 'role_permissions_role_permission_key_key'`))[0].n == 1, 'E2 rollback: unique (role, permission_key) กลับมา');
  for (let i = 0; i < 2; i++) await db.exec(load('20261213a_grp_site_perms_main.sql', 'thai_summit_esm'));
  ok(await hp('N', 'k:edit') === true && await nSite() === 0, 'E2: รันใหม่หลังย้อนได้ (แถวไซต์อยู่ใน archive ไม่กลับมาเอง)');

  // ── ขั้น E3 (20261216a): เปิด/ปิดโมดูลต่อไซต์ · สถานะ: B = super (P5 · leader) · A = role admin P4 · N = admin ไซต์ P4 (leader) ──
  {
    const set = (site, mod, lic, en) => `select public.grp_module_set('${site}', '${mod}', ${lic === null ? 'null' : lic}, ${en === null ? 'null' : en}) r`;
    const offOf = async (k) => (await one(k, `select public.grp_my_modules() m`)).m.off.join();
    const nSw = async () => Number((await q(`select count(*) n from grp.module_switches`))[0].n);
    await db.exec(`insert into public.role_permissions (role, permission_key, allowed) values
      ('leader', 'tpm:assess', true), ('leader', 'npi:edit', true), ('leader', 'qa:bin_decide', true)`);
    for (let i = 0; i < 2; i++) await db.exec(load('20261216a_grp_site_modules_main.sql', 'thai_summit_esm'));
    ok((await q(`select count(*) n from grp.modules`))[0].n == 7, 'E3: ทะเบียนโมดูล 7 กลุ่มตาม business flow ลงครบ (รันซ้ำไม่ซ้ำ)');
    ok(await hp('N', 'tpm:assess') === true && await hp('A', 'page:/tpm') === true && await offOf('N') === '', 'E3: ยังไม่มีสวิตช์ = ทุกอย่างเปิด (พฤติกรรมเดิม)');
    const mk = (await q(`select grp.module_of_key('event_log:create') a, grp.module_of_key('qa:bin_decide') b, grp.module_of_key('page:/tpm') c,
      grp.module_of_key('page:/tpm/?x=1') d, grp.module_of_key('tpm_x:y') e, grp.module_of_key('page:/daily-report') f`))[0];
    ok(mk.a === 'quality' && mk.b === null && mk.c === 'maintenance' && mk.d === 'maintenance' && mk.e === null && mk.f === null,
      'E3: คีย์ → โมดูล (ส่วนหน้าตรงตัว · page: ตัด query/ทับท้าย · qa:* และหน้าแกนไม่ผูก) ' + JSON.stringify(mk));

    ok((await asG('N', () => err(set(P4, 'maintenance', null, false)))) === null, 'E3: admin ไซต์ P4 ปิดกลุ่มซ่อมบำรุง & TPM ของ P4 ได้');
    ok(await hp('N', 'tpm:assess') === false && await hp('B', 'tpm:assess') === true, 'E3: ปิดแล้วคน P4 ไม่ได้คีย์ TPM · คน P5 ยังได้');
    ok(await hp('A', 'tpm:assess') === false && await hp('A', 'page:/tpm') === false && await hp('A', 'k:anything') === true,
      'E3: role admin ก็ข้ามไม่ได้ (เฉพาะคีย์ของโมดูลที่ปิด)');
    ok((await q(`select public.wf_profile_has_perm('${ids.N}', 'tpm:assess') x`))[0].x === false, 'E3: wf_profile_has_perm ผ่านด่านโมดูลด้วย');
    ok(await offOf('N') === 'maintenance' && await offOf('B') === '', 'E3: grp_my_modules = โมดูลที่ปิดของไซต์บัตรนี้');
    ok((await asG('N', () => err(set(P4, 'maintenance', false, null))))?.includes('super user'), 'E3: admin ไซต์ตั้ง license ไม่ได้');
    ok((await asG('N', () => err(set(P5, 'maintenance', null, false))))?.includes('ไม่ได้เป็นผู้ดูแล'), 'E3: admin P4 ปิดโมดูลของ P5 ไม่ได้');
    ok((await asG('N', () => err(set(P4, 'nope', null, false))))?.includes('ไม่รู้จักโมดูล'), 'E3: โมดูลที่ไม่มีในทะเบียน = ปฏิเสธ');
    ok((await asG('N', () => err(`select public.grp_module_matrix('${P5}')`)))?.includes('ไม่ได้เป็นผู้ดูแล'), 'E3: admin P4 ดูตารางโมดูลของ P5 ไม่ได้');
    ok((await asG('N', () => err(`select * from grp.module_switches`))) !== null
      && (await asG('N', () => err(`insert into grp.module_switches (site_node_id, module_key, enabled) values ('${P4}', 'npi', false)`))) !== null,
      'E3: client แตะทะเบียนสวิตช์ตรงไม่ได้ (ผ่าน RPC เท่านั้น)');
    ok((await q(`select has_function_privilege('anon', 'public.grp_module_set(uuid,text,boolean,boolean,text)', 'execute') x`))[0].x === false, 'E3: anon ตั้งสวิตช์ไม่ได้');

    ok((await asG('B', () => err(set(P5, 'npi', false, null)))) === null && await hp('B', 'npi:edit') === false && await hp('N', 'npi:edit') === true,
      'E3: super user ถอน license NPI ของ P5 ได้');
    await asG('B', () => q(set(P4, 'maintenance', false, null)));
    ok((await asG('N', () => err(set(P4, 'maintenance', null, true)))) === null && await hp('N', 'tpm:assess') === false,
      'E3: license ถูกถอน = admin ไซต์เปิด enabled แล้วก็ยังปิด (ต้องครบ 2 ชั้น)');
    const mx = (await one('N', `select public.grp_module_matrix('${P4}') m`)).m;
    const tpm = mx.modules.find((m) => m.key === 'maintenance');
    ok(mx.can_license === false && mx.modules.length === 7 && tpm.licensed === false && tpm.enabled === true, 'E3: ตารางโมดูลของ admin ไซต์ (ไม่ใช่ super = ตั้ง license ไม่ได้)');
    await asG('B', () => q(set(P4, 'maintenance', true, null)));
    ok(await hp('N', 'tpm:assess') === true && (await q(`select count(*) n from grp.module_switches where site_node_id = '${P4}'`))[0].n == 0,
      'E3: เปิดครบทั้ง 2 ชั้น = ลบแถวทิ้ง (ทะเบียนเก็บแค่ข้อยกเว้น)');
    await asG('N', () => q(set(P4, 'quality', null, false)));
    ok(await hp('N', 'qa:bin_decide') === true, 'E3: ปิดโมดูลคุณภาพ ไม่กระทบ qa:bin_decide (ใช้ในใบปัญหา/Daily Report)');
    ok((await q(`select count(*) n from grp.admin_log where action = 'module_set'`))[0].n >= 6, 'E3: ทุกการตั้งสวิตช์ลงประวัติ');

    // ถอดโมดูลจากทะเบียน: ไม่มีสวิตช์ = ลบได้ · มีสวิตช์ = หยุด (ห้ามเปิดโมดูลที่ไซต์ปิดไว้เงียบๆ)
    await db.exec(`insert into grp.modules (module_key, label, sort) values ('old_x', 'เก่า', 99)`);
    await db.exec(load('20261216a_grp_site_modules_main.sql', 'thai_summit_esm'));
    ok((await q(`select count(*) n from grp.modules where module_key = 'old_x'`))[0].n == 0, 'E3: รันซ้ำลบโมดูลที่ถอดจากทะเบียน (ไม่มีสวิตช์)');
    await db.exec(`insert into grp.modules (module_key, label, sort) values ('old_x', 'เก่า', 99);
      insert into grp.module_switches (site_node_id, module_key, enabled) values ('${P4}', 'old_x', false)`);
    ok((await db.exec(load('20261216a_grp_site_modules_main.sql', 'thai_summit_esm')).then(() => null, (e) => e.message))?.includes('old_x'), 'E3: โมดูลที่ถอดแต่ไซต์ยังตั้งสวิตช์ = หยุด ไม่ลบเงียบ');
    await db.exec(`delete from grp.module_switches where module_key = 'old_x'; delete from grp.modules where module_key = 'old_x'`);
    const sw = await nSw();
    for (let i = 0; i < 2; i++) await db.exec(load('20261216a_grp_site_modules_main.sql', 'thai_summit_esm'));
    ok(await nSw() === sw && await hp('B', 'npi:edit') === false, 'E3: รันซ้ำไม่แตะสวิตช์ที่ตั้งไว้');
    ok(await db.exec(load('20261216a_grp_site_modules_main.sql', 'thai_summit_2')).then(() => false, () => true), 'E3: รันกับฐาน DR = ถูกปฏิเสธ');
    ok(await db.exec(load('20261213_grp_site_perms.rollback_main.sql', 'thai_summit_esm')).then(() => null, (e) => e.message).then((m) => m?.includes('E3')),
      'E2 rollback ปฏิเสธถ้ายังติดตั้ง E3 อยู่ (ต้องย้อน 16 ก่อน)');
    const rb3 = Object.values((await db.exec(load('20261216_grp_site_modules.rollback_main.sql', 'thai_summit_esm'))).at(-1).rows[0]).map(Number);
    ok(rb3[0] === 0 && rb3[1] === sw, 'E3 rollback: ถอดฟังก์ชันหมด · สวิตช์ย้ายไป archive ครบ ' + JSON.stringify(rb3));
    ok(await hp('B', 'npi:edit') === true && await hp('N', 'k:edit') === true, 'E3 rollback: has_perm กลับเป็นรูป E2 (ไซต์ทับแม่แบบยังทำงาน)');
    await db.exec(load('20261216a_grp_site_modules_main.sql', 'thai_summit_esm'));
    ok(await nSw() === 0 && await hp('B', 'npi:edit') === true, 'E3: รันใหม่หลังย้อนได้ (สวิตช์อยู่ใน archive ไม่กลับมาเอง)');
    await db.exec(load('20261216_grp_site_modules.rollback_main.sql', 'thai_summit_esm'));
  }

  // ── D4 (20261217a): ไซต์ที่ยังไม่มีปฏิทินของตัวเอง ใช้ปฏิทินกรุ๊ป · สถานะ: A/N = P4 (เจ้าของปฏิทินเดิม) · B = P5 (ยังไม่มีปฏิทิน) ──
  {
    const cal = async (k) => (await asG(k, () => q(`select work_date::text d, plant_node_id p from public.company_calendar order by work_date, plant_node_id`)));
    const src = async (k) => (await one(k, `select public.grp_calendar_source() s`)).s;
    ok((await cal('B')).length === 0, 'D4 ก่อน: โรงงานใหม่ (P5) ไม่เห็นวันหยุดเลย — ปัญหาที่ต้องแก้');
    for (let i = 0; i < 2; i++) await db.exec(load('20261217a_grp_calendar_fallback_main.sql', 'thai_summit_esm'));
    const b0 = await cal('B');
    ok(b0.length === 2 && b0.every((r) => r.p === P4), 'D4: P5 ยังไม่มีปฏิทิน = เห็นปฏิทินกรุ๊ป (แม่แบบ P4) ' + JSON.stringify(b0));
    const sB = await src('B'), sA = await src('A');
    ok(sB.own === false && sB.template === P4 && sB.template_name === 'P4' && sA.own === true && sA.is_template === true, 'D4: ป้ายแหล่งปฏิทิน (ของไซต์/กรุ๊ป)');
    ok((await cal('A')).length === 2, 'D4: P4 เห็นปฏิทินตัวเองเท่าเดิม');
    ok((await asG('B', () => q(`update public.company_calendar set day_type = 'working' returning work_date`))).length === 0, 'D4: P5 แก้ปฏิทินกรุ๊ปไม่ได้ (อ่านอย่างเดียว)');
    ok((await asG('B', () => err(`select public.grp_calendar_adopt()`)))?.includes('company_calendar:edit'), 'D4: ไม่มีสิทธิ์แก้ปฏิทิน = คัดลอกไม่ได้');
    await db.exec(`insert into public.role_permissions (role, permission_key, allowed) values ('leader', 'company_calendar:edit', true)`);
    const ad = (await one('B', `select public.grp_calendar_adopt() s`)).s;
    const b1 = await cal('B');
    ok(ad.copied === 2 && ad.own === true && b1.length === 2 && b1.every((r) => r.p === P5), 'D4: เริ่มปฏิทินไซต์ = คัดลอกแม่แบบทั้งชุด · แล้วเห็นแค่ของตัวเอง (ไม่ซ้ำ 2 ชุด)');
    ok((await one('B', `select public.grp_calendar_adopt() s`)).s.copied === 0, 'D4: คัดลอกซ้ำ = ไม่ทำอะไร');
    await asG('B', () => q(`update public.company_calendar set day_type = 'working' where work_date = '2026-12-31' returning work_date`));
    ok((await q(`select day_type from public.company_calendar where plant_node_id = '${P4}' and work_date = '2026-12-31'`))[0].day_type === 'ot2',
      'D4: P5 แก้ปฏิทินตัวเอง ไม่กระทบปฏิทินกรุ๊ป');
    ok((await q(`select count(*) n from grp.admin_log where action = 'calendar_adopt'`))[0].n == 1, 'D4: การคัดลอกลงประวัติ');

    // ── จอแม่แบบกรุ๊ป (20261218a · Main): super user = B (P5) · admin ไซต์ = A/N (P4) ──
    {
      for (let i = 0; i < 2; i++) await db.exec(load('20261218a_grp_template_admin_both.sql', 'thai_summit_esm'));
      ok((await asG('A', () => err(`select public.grp_cfg_template_list()`)))?.includes('super user'), 'T: admin ไซต์ (role admin) ดูแม่แบบกรุ๊ปไม่ได้');
      ok((await q(`select has_function_privilege('anon', 'public.grp_cfg_template_save(text,text,jsonb)', 'execute') x`))[0].x === false, 'T: anon เรียก RPC แม่แบบไม่ได้');
      // P5 ทับค่าไว้ = แถวกรุ๊ปถูกซ่อนจากการอ่านปกติ — จอแม่แบบต้องยังเห็น
      await db.exec(`insert into public.role_permissions (role, permission_key, allowed) values ('leader', 'qa:manage', true) on conflict do nothing`);
      await asG('B', () => q(`select public.grp_cfg_save('qa_fme_config', '1', '{"first_due_min":7}'::jsonb)`));
      const tl = (await one('B', `select public.grp_cfg_template_list() l`)).l;
      const qa = tl.tables.find((t) => t.table === 'qa_fme_config');
      ok(tl.db === 'thai_summit_esm' && qa && qa.rows.length === 1 && qa.rows[0].scope_node_id === null && qa.rows[0].first_due_min !== 7,
        'T: super user เห็นค่ากรุ๊ปจริง แม้ไซต์ตัวเองทับไว้ ' + JSON.stringify(qa?.rows));
      ok(qa.cols.some((c) => c.name === 'first_due_min' && /int/.test(c.type)) && !qa.cols.some((c) => ['id', 'scope_node_id', 'scope_key', 'plant_node_id'].includes(c.name)),
        'T: รายการช่องแก้ได้ + ชนิด (ไม่รวมคีย์/ชั้นไซต์/โรงงาน)');
      ok(qa.overrides.some((o) => o.id === '1' && o.sites.includes(P5) && o.sites.includes(P4)), 'T: บอกได้ว่าไซต์ไหนทับค่านี้ไว้');
      ok(!tl.tables.some((t) => t.table === 'doc_forms'), 'T: ตาราง custom (doc_forms) ไม่อยู่ในจอนี้ (แก้ที่ /doc-forms)');
      ok(tl.tables.some((t) => t.table === 'dt_alert_config'), 'T ฐานรวม: จอแม่แบบเห็นตารางค่าตั้งฝั่ง DR ด้วย');
      const sv = (await one('B', `select public.grp_cfg_template_save('qa_fme_config', '1', '{"first_due_min":44}'::jsonb) r`)).r;
      ok(sv.first_due_min === 44 && sv.scope_node_id === null, 'T: super user บันทึกค่ากรุ๊ปได้');
      ok((await asG('B', () => q(`select first_due_min f from public.qa_fme_config where id = 1`)))[0].f === 7, 'T: ค่าที่ไซต์ทับไว้ไม่ถูกแตะ');
      ok((await asG('A', () => err(`select public.grp_cfg_template_save('qa_fme_config', '1', '{"first_due_min":1}'::jsonb)`)))?.includes('super user'), 'T: admin ไซต์บันทึกแม่แบบไม่ได้');
      ok((await asG('B', () => err(`select public.grp_cfg_template_save('qa_fme_config', '1', '{"nope":1}'::jsonb)`)))?.includes('ไม่มีช่อง'), 'T: ช่องที่ไม่มี = ปฏิเสธ (ด่านเดิม)');
      const lg = (await one('B', `select public.grp_cfg_template_log(10) l`)).l;
      ok(lg.length === 1 && lg[0].table_name === 'qa_fme_config' && lg[0].after.first_due_min === 44 && lg[0].before.first_due_min !== 44 && lg[0].actor === ids.B,
        'T: บันทึกแม่แบบลงประวัติ (ก่อน/หลัง เฉพาะช่องที่แก้ + คนแก้)');
      ok((await one('A', `select public.grp_cfg_template_log(10) l`)).l === null, 'T: admin ไซต์อ่านประวัติแม่แบบไม่ได้');
      await asG('B', () => q(`select public.grp_cfg_reset('qa_fme_config', '1')`));
      await db.exec(`update public.qa_fme_config set first_due_min = ${qa.rows[0].first_due_min} where scope_node_id is null;
        delete from public.role_permissions where role = 'leader' and permission_key = 'qa:manage'`);   // คืนสภาพให้บล็อก E4 ข้างล่าง

      // ปฏิทินแม่แบบ
      const ci = (await one('B', `select public.grp_calendar_template_info() i`)).i;
      ok(ci.template === P4 && ci.plants.some((p) => p.id === P4 && p.days === 2) && ci.plants.some((p) => p.id === P5 && p.days === 2), 'T: รายชื่อโรงงาน + จำนวนวันในปฏิทิน ' + JSON.stringify(ci));
      ok((await asG('A', () => err(`select public.grp_calendar_template_set('${P5}')`)))?.includes('super user'), 'T: admin ไซต์เปลี่ยนปฏิทินแม่แบบไม่ได้');
      ok((await asG('B', () => err(`select public.grp_calendar_template_set('a0000000-0000-4000-8000-000000002100')`)))?.includes('โรงงาน'), 'T: แม่แบบต้องเป็นโรงงาน (บริษัทไม่ได้)');
      await db.exec(`delete from public.company_calendar where plant_node_id = '${P5}'`);
      ok((await asG('B', () => err(`select public.grp_calendar_template_set('${P5}')`)))?.includes('ยังไม่มีปฏิทิน'), 'T: โรงงานที่ยังไม่มีปฏิทิน ใช้เป็นแม่แบบไม่ได้');
      await asG('B', () => q(`select public.grp_calendar_adopt()`));
      ok((await one('B', `select public.grp_calendar_template_set('${P5}') i`)).i.template === P5, 'T: super user เปลี่ยนปฏิทินแม่แบบเป็น P5 ได้');
      ok((await q(`select count(*) n from grp.admin_log where action = 'calendar_template'`))[0].n == 1, 'T: เปลี่ยนแม่แบบลงประวัติ');
      await asG('B', () => q(`select public.grp_calendar_template_set('${P5}')`));
      ok((await q(`select count(*) n from grp.admin_log where action = 'calendar_template'`))[0].n == 1, 'T: ตั้งค่าเดิมซ้ำ = ไม่ลงประวัติซ้ำ');
      await asG('B', () => q(`select public.grp_calendar_template_set('${P4}')`));
      ok(await db.exec(load('20261217_grp_calendar_fallback.rollback_main.sql', 'thai_summit_esm')).then(() => null, (e) => e.message).then((m) => m?.includes('18a')),
        'T: ย้อน 17 ปฏิเสธถ้ายังติดตั้ง 18a');
      ok(await db.exec(load('20261214_grp_site_config.rollback_both.sql', 'thai_summit_esm')).then(() => null, (e) => e.message).then((m) => m?.includes('18a')),
        'T: ย้อน 14 ปฏิเสธถ้ายังติดตั้ง 18a');
      const rbT = Object.values((await db.exec(load('20261218_grp_template_admin.rollback_both.sql', 'thai_summit_esm'))).at(-1).rows[0]).map(Number);
      ok(rbT[0] === 0 && rbT[1] === 1, 'T rollback: ถอด RPC หมด · ประวัติคงไว้ ' + JSON.stringify(rbT));
      await db.exec(load('20261218_grp_template_admin.rollback_both.sql', 'thai_summit_esm'));
      ok(await db.exec(load('20261218a_grp_template_admin_both.sql', 'postgres')).then(() => false, () => true), 'T: รันนอกฐาน INET = ถูกปฏิเสธ');
    }
    ok(await db.exec(load('20261217a_grp_calendar_fallback_main.sql', 'thai_summit_2')).then(() => false, () => true), 'D4: รันกับฐาน DR = ถูกปฏิเสธ');
    const rbC = Object.values((await db.exec(load('20261217_grp_calendar_fallback.rollback_main.sql', 'thai_summit_esm'))).at(-1).rows[0]).map(Number);
    ok(rbC[0] === 0 && rbC[1] === 0 && (await cal('B')).length === 2, 'D4 rollback: ถอดด่านถอย/ฟังก์ชันหมด · ปฏิทินที่ไซต์คัดลอกแล้วยังอยู่');
    await db.exec(`delete from public.company_calendar where plant_node_id = '${P5}'`);
    ok((await cal('B')).length === 0, 'D4 rollback: กลับเป็นพฤติกรรม 08c (ไม่มีปฏิทิน = ไม่เห็น)');
    await db.exec(load('20261217a_grp_calendar_fallback_main.sql', 'thai_summit_esm'));
    ok((await cal('B')).length === 2, 'D4: รันใหม่หลังย้อนได้');
    await db.exec(load('20261217_grp_calendar_fallback.rollback_main.sql', 'thai_summit_esm'));
  }
  await db.exec(load('20261213_grp_site_perms.rollback_main.sql', 'thai_summit_esm'));   // ให้ด่านย้อนขั้น B ข้างล่างเจอสภาพก่อน E2
}

// ── ขั้น E5 (20261215a): ทะเบียนเอกสาร + โลโก้ต่อไซต์ ──
// สถานะต่อจาก E2: B = super user (P5 · leader) · A = role admin (P4 · admin ไซต์) · N = leader P4 · 15a ติดตั้งแล้ว
{
  const SEC4 = 'b0000000-0000-4000-8000-000000000041';
  const card = async (k) => (await q(`select grp.access_token_hook('{"user_id":"${ids[k]}","claims":{"sub":"${ids[k]}","role":"authenticated"}}'::jsonb) e`))[0].e.claims.grp;
  const asC = async (claims, fn) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); }
  };
  const asG = async (k, fn) => asC({ sub: ids[k], role: 'authenticated', grp: await card(k) }, fn);
  const docs = (k) => asG(k, () => q(`select doc_key, rev, logo_url, scope_node_id s from public.doc_forms order by doc_key`));
  const all = async () => Number((await q(`select count(*) n from public.doc_forms`))[0].n);
  const save = (key, patch) => `select public.grp_cfg_save('doc_forms', '${key}', '${JSON.stringify(patch)}'::jsonb) r`;
  const prof = (site, patch) => `select public.grp_site_profile_save('${site}', '${JSON.stringify(patch)}'::jsonb) r`;

  ok((await q(`select count(*) n from pg_policies where tablename = 'doc_forms' and policyname like 'grp_plant_%'`))[0].n == 0,
    'E5: ถอดด่านโรงงาน (08c) ที่ doc_forms แล้ว');
  const b0 = await docs('B');
  ok(b0.length === 2 && b0.every((r) => r.s === null) && (await docs('A')).length === 2,
    'E5: โรงงานอื่น (P5) เห็นแม่แบบทั้ง 2 ใบ (ก่อน E5 = มองไม่เห็นเลย) · P4 เห็นเท่าเดิม');
  ok((await asG('N', () => err(save('lpa', { rev: 'x' })))) !== null && await all() === 2, 'E5: ไม่มีสิทธิ์ doc_forms:manage = ทับใบไม่ได้');
  ok((await asG('A', () => err(`update public.doc_forms set rev = 'hack' where scope_node_id is null`))) === null
    && (await q(`select count(*) n from public.doc_forms where rev = 'hack'`))[0].n == 0, 'E5: admin ไซต์แก้แม่แบบตรงๆ ไม่ได้ (0 แถว)');
  ok((await asG('A', () => err(`select public.grp_cfg_save_group('doc_forms', 'lpa', '{"rev":"x"}'::jsonb)`)))?.includes('super'), 'E5: admin ไซต์แก้แม่แบบผ่าน RPC ไม่ได้');
  ok((await asG('B', () => q(`select public.grp_cfg_save_group('doc_forms', 'lpa', '{"logo_url":"tmpl.png"}'::jsonb) r`)))[0].r.logo_url === 'tmpl.png',
    'E5: super user ตั้งโลโก้แม่แบบได้');
  const r1 = (await asG('A', () => q(save('lpa', { rev: 'Rev.05' }))))[0].r;
  ok(r1.scope_node_id === P4 && r1.rev === 'Rev.05' && r1.form_code === 'FM-LPA-01' && r1.logo_url === null && await all() === 3,
    'E5: P4 ทับใบแรก = สร้างจากแม่แบบ (เลขฟอร์มตาม) · โลโก้เริ่มว่าง (ถอยไปโลโก้ไซต์) ' + JSON.stringify(r1));
  const a1 = await docs('A'), b1 = await docs('B');
  ok(a1.length === 2 && a1[0].rev === 'Rev.05' && a1[0].s === P4 && b1[0].rev === 'Rev.01' && b1[0].logo_url === 'tmpl.png',
    'E5: แถวเดียวต่อ doc_key — P4 เห็นใบของตัวเอง · P5 ยังได้แม่แบบ');
  ok((await asG('A', () => q(save('lpa', { logo_url: 'p4.png' }))))[0].r.logo_url === 'p4.png' && await all() === 3, 'E5: บันทึกซ้ำ = แก้แถวไซต์เดิม');
  ok((await asG('A', () => err(`insert into public.doc_forms (doc_key, scope_node_id) values ('lpa', '${P4}')`))) !== null, 'E5: ใบซ้ำในไซต์เดียวกันไม่ได้ (unique ไซต์+doc_key)');
  ok((await asG('A', () => q(`select public.grp_cfg_state('doc_forms', 'lpa') s`)))[0].s.from === 'site'
    && (await asG('A', () => q(`select public.grp_cfg_state('doc_forms', 'mo') s`)))[0].s.from === 'group', 'E5: สถานะ ทับแล้ว / ตามแม่แบบ');
  ok((await asG('B', () => err(save('mo', { rev: 'P5' })))) !== null, 'E5: super user ที่ไม่มีสิทธิ์ทะเบียนเอกสาร ทับใบไซต์ตัวเองไม่ได้ (สิทธิ์เดิมของตาราง)');
  await db.exec(`insert into public.role_permissions (role, permission_key, allowed) values ('leader', 'doc_forms:manage', true) on conflict do nothing`);
  ok((await asG('B', () => q(save('mo', { rev: 'P5' }))))[0].r.scope_node_id === P5 && (await docs('A'))[1].rev === 'Rev.02', 'E5: P5 ทับใบของตัวเอง · P4 ไม่กระทบ');
  ok((await asG('A', () => q(`update public.doc_forms set rev = 'x' where scope_node_id = '${P5}' returning id`))).length === 0, 'E5: P4 แก้ใบของ P5 ไม่ได้');
  ok((await asG('B', () => q(`select public.grp_cfg_reset('doc_forms', 'mo') n`)))[0].n === 1 && (await docs('B'))[1].rev === 'Rev.02', 'E5: คืนตามแม่แบบ');
  // ชุดช่องเซ็นต่อส่วนงาน: ยังแยกรายโรงงาน (08c) · FK ถูกถอด (doc_key ไม่ unique แล้ว)
  ok((await asG('B', () => q(`select id from public.doc_form_scopes`))).length === 0 && (await asG('A', () => q(`select id from public.doc_form_scopes`))).length === 1,
    'E5: ชุดช่องเซ็นยังแยกรายโรงงาน (ไม่แตะ)');
  ok((await q(`select count(*) n from pg_constraint where conname = 'doc_form_scopes_doc_key_fkey'`))[0].n == 0, 'E5: ถอด FK ชุดช่องเซ็น → doc_key');

  // ทะเบียนไซต์
  ok((await asG('A', () => q(`select public.grp_site_profile() p`)))[0].p.site === P4 && (await asG('A', () => q(`select public.grp_site_profile() p`)))[0].p.can_edit === true,
    'E5: ข้อมูลไซต์ของบัตร (P4) · admin ไซต์แก้ได้');
  const p4 = (await asG('A', () => q(prof(P4, { name_th: 'โรงงาน 4', logo_url: 'site4.png', tax_id: '' }))))[0].r;
  ok(p4.logo_url === 'site4.png' && p4.name_th === 'โรงงาน 4' && p4.tax_id == null, 'E5: admin ไซต์บันทึกข้อมูลไซต์ตัวเอง · ค่าว่าง = ไม่เก็บ');
  ok((await asG('A', () => err(prof(P5, { name_th: 'x' }))))?.includes('ผู้ดูแล'), 'E5: admin P4 แก้ข้อมูลไซต์ P5 ไม่ได้');
  ok((await asG('A', () => err(prof(P4, { color: 'x' }))))?.includes('ไม่รู้จัก'), 'E5: ช่องที่ไม่รู้จัก = ปฏิเสธ');
  ok((await asG('B', () => err(prof(SEC4, { name_th: 'x' }))))?.includes('บริษัทหรือโรงงาน'), 'E5: ข้อมูลไซต์ผูกได้เฉพาะบริษัท/โรงงาน');
  const n4 = (await asG('D', () => q(`select public.grp_site_profile('${P4}') p`)))[0].p;
  ok(n4.logo_url === 'site4.png' && n4.can_edit === false, 'E5: คนทั่วไปอ่านข้อมูลไซต์ได้ แก้ไม่ได้ ' + JSON.stringify(n4));
  ok((await asG('B', () => q(prof(P4, { logo_url: '' }))))[0].r.logo_url == null, 'E5: super user แก้ได้ทุกไซต์ · "" = ล้างช่อง');
  ok((await q(`select has_function_privilege('anon', 'public.grp_site_profile(uuid)', 'execute') x`))[0].x === false, 'E5: anon เรียกข้อมูลไซต์ไม่ได้');
  await db.exec(load('20261209a_grp_definer_both.sql', 'thai_summit_esm'));
  ok(await owner('public.grp_site_profile_save(uuid,jsonb)') !== 'grp_definer', 'E5: รัน 09a ซ้ำไม่ย้ายตัวห่อ (INVOKER)');

  // ── 19a: รหัสเอกสารต่อไซต์ (แทน TSAT4 ที่ฝังในโค้ด) ──
  ok((await asG('A', () => err(prof(P4, { doc_code: 'X1' }))))?.includes('ไม่รู้จัก'), '19a: ก่อนติดตั้ง ช่อง doc_code = ไม่รู้จัก');
  await db.exec(load('20261219a_grp_site_doc_code_main.sql', 'thai_summit_esm'));
  const dc = async (s) => (await q(`select doc_code d from grp.site_profile where node_id = '${s}'`))[0]?.d ?? null;
  ok(await dc(P4) === 'TSAT4', '19a: โรงงานเดิมได้ TSAT4 (เลขที่ใบต่อเนื่อง)');
  ok((await asG('A', () => q(prof(P4, { doc_code: ' tsat4b ' }))))[0].r.doc_code === 'TSAT4B', '19a: admin ไซต์ตั้งรหัสได้ · ตัดช่องว่าง + ตัวใหญ่');
  ok((await asG('A', () => err(prof(P4, { doc_code: 'TS AT' }))))?.includes('2–12') && await dc(P4) === 'TSAT4B', '19a: รูปแบบผิด = ปฏิเสธ ค่าเดิมคงอยู่');
  ok((await asG('A', () => err(prof(P4, { doc_code: 'X' }))))?.includes('2–12'), '19a: สั้นกว่า 2 ตัว = ปฏิเสธ');
  ok((await asG('B', () => err(prof(P5, { doc_code: 'tsat4b' }))))?.includes('ถูกใช้แล้ว') && await dc(P5) === null, '19a: รหัสซ้ำไซต์อื่น = ปฏิเสธ (เลขที่ใบจะชน)');
  ok((await asG('B', () => q(prof(P5, { doc_code: 'TSAT5' }))))[0].r.doc_code === 'TSAT5', '19a: super user ตั้งรหัสไซต์อื่นได้');
  ok((await asG('A', () => err(prof(P5, { doc_code: 'P5X' }))))?.includes('ผู้ดูแล'), '19a: admin P4 ตั้งรหัสของ P5 ไม่ได้');
  ok((await asG('A', () => q(prof(P4, { doc_code: 'TSAT4B' }))))[0].r.doc_code === 'TSAT4B', '19a: บันทึกรหัสเดิมของตัวเองซ้ำได้ (ไม่นับว่าชน)');
  ok((await asG('A', () => err(prof(P4, { color: 'x' }))))?.includes('ไม่รู้จัก'), '19a: ช่องที่ไม่รู้จักยังปฏิเสธ');
  ok(await err(`update grp.site_profile set doc_code = 'tsat' where node_id = '${P5}'`) !== null, '19a: ตัวเล็กเขียนตรงไม่ได้ (check constraint)');
  ok(await err(`update grp.site_profile set doc_code = 'TSAT5' where node_id = '${P4}'`) !== null, '19a: ซ้ำเขียนตรงไม่ได้ (unique)');
  ok((await asG('A', () => q(prof(P4, { doc_code: '' }))))[0].r.doc_code == null, '19a: "" = ล้างรหัส');
  await asG('A', () => q(prof(P4, { doc_code: 'TSAT4B' })));
  await db.exec(load('20261219a_grp_site_doc_code_main.sql', 'thai_summit_esm'));
  ok(await dc(P4) === 'TSAT4B' && (await q(`select count(*) n from grp.fn_backup where kind = 'site_doc_code'`))[0].n == 1,
    '19a: รันซ้ำไม่ทับรหัสที่ตั้งไว้ · สำรองเนื้อเดิมแถวเดียว');
  ok((await q(`select count(*) n from grp.admin_log where action = 'site_profile_set' and detail ? 'doc_code'`))[0].n >= 4, '19a: บันทึกลง admin_log');
  ok(await db.exec(load('20261219a_grp_site_doc_code_main.sql', 'thai_summit_2')).then(() => false, () => true), '19a: รันที่ฐาน DR = ถูกปฏิเสธ');
  ok(await db.exec(load('20261215_grp_site_docs.rollback_main.sql', 'thai_summit_esm')).then(() => false, (e) => /19/.test(e.message)),
    '19a: ย้อน 15 ไม่ได้ถ้ายังติดตั้ง 19a');
  await db.exec(load('20261219_grp_site_doc_code.rollback_main.sql', 'thai_summit_esm'));
  ok((await asG('A', () => err(prof(P4, { doc_code: 'ZZ' }))))?.includes('ไม่รู้จัก')
    && (await q(`select count(*) n from archive.grp_site_doc_code where doc_code in ('TSAT4B', 'TSAT5')`))[0].n == 2
    && (await q(`select count(*) n from pg_indexes where indexname = 'site_profile_doc_code_uq'`))[0].n == 0,
    '19 rollback: RPC กลับเป็นของ 15a · รหัสสำเนาไป archive · ถอดด่านห้ามซ้ำ');
  await db.exec(load('20261219_grp_site_doc_code.rollback_main.sql', 'thai_summit_esm'));
  await db.exec(load('20261219a_grp_site_doc_code_main.sql', 'thai_summit_esm'));
  ok(await dc(P4) === 'TSAT4B' && (await asG('A', () => q(prof(P4, { doc_code: 'TSAT4' }))))[0].r.doc_code === 'TSAT4', '19: ย้อนซ้ำ + รันใหม่ได้ · รหัสคงไว้');
  await db.exec(load('20261219_grp_site_doc_code.rollback_main.sql', 'thai_summit_esm'));   // ให้ชุด 15 ข้างล่างย้อนได้

  // รันชุดเต็มซ้ำ (08c ติดด่านโรงงานกลับ → 15a ถอดอีกรอบ)
  for (let i = 0; i < 2; i++) await db.exec(['20261208c_grp_plant_scope_both.sql', '20261214a_grp_site_config_both.sql', '20261215a_grp_site_docs_main.sql'].map((f) => load(f, 'thai_summit_esm')).join('\n'));
  ok(await all() === 3 && (await docs('A'))[0].logo_url === 'p4.png' && (await docs('B')).length === 2
    && (await q(`select count(*) n from pg_policies where tablename = 'doc_forms' and policyname like 'grp_plant_%'`))[0].n == 0,
    'E5: รัน 08c+14a+15a ซ้ำ · ใบที่ทับไว้คงเดิม · ด่านโรงงานไม่กลับมา');

  // ย้อน — ใบที่ P4 ทับไว้ชนะแม่แบบ · ที่เหลือไป archive · ด่านโรงงานเดิมกลับมา
  await asG('B', () => q(save('mo', { rev: 'P5b' })));
  const rb = await db.exec(load('20261215_grp_site_docs.rollback_main.sql', 'thai_summit_esm'));
  const rr = Object.values(rb.at(-1).rows[0]).map(Number);
  ok(rr[0] === 0 && rr[1] === 0 && rr[2] === 0 && rr[3] === 2 && rr[4] === 2, 'E5 rollback: ถอดหมด · constraint เดิมกลับ · แม่แบบ lpa + ใบ P5 ไป archive ' + JSON.stringify(rr));
  const left = await q(`select doc_key, rev from public.doc_forms order by doc_key`);
  ok(left.length === 2 && left[0].rev === 'Rev.05' && left[1].rev === 'Rev.02', 'E5 rollback: เหลือแถวเดียวต่อใบ = ของโรงงานเดิม');
  ok((await asG('B', () => q(`select id from public.doc_forms`))).length === 0 && (await asG('A', () => q(`select id from public.doc_forms`))).length === 2,
    'E5 rollback: ด่านโรงงานเดิมกลับมา (P5 มองไม่เห็นเหมือนก่อน E5)');
  ok((await q(`select count(*) n from grp.config_tables where table_name = 'doc_forms'`))[0].n == 0, 'E5 rollback: ถอดจากทะเบียนค่าตั้ง');
  await db.exec(load('20261215_grp_site_docs.rollback_main.sql', 'thai_summit_esm'));
  await db.exec(load('20261215a_grp_site_docs_main.sql', 'thai_summit_esm'));
  ok((await docs('B')).length === 2 && (await asG('A', () => q(`select public.grp_site_profile() p`)))[0].p.name_th === 'โรงงาน 4',
    'E5: ย้อนซ้ำ + รันใหม่ได้ · ข้อมูลไซต์คงไว้');
  ok(await db.exec(load('20261215a_grp_site_docs_main.sql', 'thai_summit_2')).then(() => false, () => true), 'E5: รันที่ฐาน DR = ถูกปฏิเสธ');
  await db.exec(load('20261215_grp_site_docs.rollback_main.sql', 'thai_summit_esm'));   // ให้ E4 ข้างล่างย้อนได้
}

// ── ขั้น E4 (20261214a): ค่าตั้งต่อไซต์ (ค่ากรุ๊ป → ไซต์ทับทั้งแถว) ──
// สถานะต่อจาก E2: B = super user (P5 · leader) · A = role admin (P4 · admin ไซต์) · N = leader P4 · 14a ติดตั้งแล้ว (FILES + E1)
{
  const TSAT = 'a0000000-0000-4000-8000-000000002100';
  const card = async (k) => (await q(`select grp.access_token_hook('{"user_id":"${ids[k]}","claims":{"sub":"${ids[k]}","role":"authenticated"}}'::jsonb) e`))[0].e.claims.grp;
  const asC = async (claims, fn) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); }
  };
  const asG = async (k, fn) => asC({ sub: ids[k], role: 'authenticated', grp: await card(k) }, fn);
  const scanC = (plant) => ({ role: 'authenticated', grp: { v: 1, see: [plant], write: [], home: plant } });
  const cfgOf = (fn) => fn(() => q(`select first_due_min f, is_enabled e, scope_node_id s from public.qa_fme_config where id = 1`));
  const all = async () => Number((await q(`select count(*) n from public.qa_fme_config`))[0].n);
  const save = (patch) => `select public.grp_cfg_save('qa_fme_config', '1', '${JSON.stringify(patch)}'::jsonb) r`;

  ok(await all() === 2, 'E4: แถวเดิมแยกเป็น ค่าโรงงานเดิม + ค่ากรุ๊ป (2 แถว)');
  ok((await card('A')).site === P4 && (await card('B')).site === P5, 'E4: บัตรมีช่อง site (ไซต์ของบัญชี)');
  const a0 = await cfgOf((f) => asG('A', f)), b0 = await cfgOf((f) => asG('B', f));
  ok(a0.length === 1 && a0[0].s === P4 && a0[0].f === 20 && b0.length === 1 && b0[0].s === null && b0[0].f === 20,
    'E4: คิวรีเดิม .eq(id,1) ได้แถวเดียว — P4 = ค่าของตัวเอง · P5 = ค่ากรุ๊ป (ค่าเท่าเดิม)');
  const s4 = await asC(scanC(P4), () => q(`select scope_node_id s from public.qa_fme_config where id = 1`));
  const s5 = await asC(scanC(P5), () => q(`select scope_node_id s from public.qa_fme_config where id = 1`));
  ok(s4.length === 1 && s4[0].s === P4 && s5.length === 1 && s5[0].s === null, 'E4: บัตรงานสแกนรายโรงงาน (ไม่มี sub/site) ได้แถวเดียวของโรงงานนั้น');

  ok((await asG('N', () => err(save({ first_due_min: 1 }))))?.includes('ไม่มีสิทธิ์'), 'E4: ไม่มี qa:manage แก้ค่าไซต์ตัวเองไม่ได้ (ไม่ไหลไปสร้างแถวซ้ำ)');
  const r1 = (await asG('A', () => q(save({ first_due_min: 25 }))))[0].r;
  ok(r1.scope_node_id === P4 && r1.first_due_min === 25 && (await cfgOf((f) => asG('B', f)))[0].f === 20, 'E4: P4 แก้ค่าตัวเอง · P5 ยังได้ค่ากรุ๊ป');
  ok((await asG('B', () => err(save({ is_enabled: false })))) !== null, 'E4: P5 ไม่มีสิทธิ์ของตาราง = สร้างแถวไซต์ไม่ได้');
  await db.exec(`insert into public.role_permissions (role, permission_key, allowed) values ('leader', 'qa:manage', true)`);
  const r2 = (await asG('B', () => q(save({ is_enabled: false }))))[0].r;
  ok(r2.scope_node_id === P5 && r2.is_enabled === false && r2.first_due_min === 20 && await all() === 3,
    'E4: ไซต์ที่ยังไม่มีแถว แก้ครั้งแรก = สร้างจากค่ากรุ๊ป + ช่องที่แก้ (copy-on-write)');
  ok((await asG('B', () => q(`select public.grp_cfg_state('qa_fme_config', '1') s`)))[0].s.from === 'site', 'E4: สถานะ = ค่าของไซต์');
  ok((await asG('B', () => q(save({ first_due_min: 33 }))))[0].r.first_due_min === 33 && await all() === 3, 'E4: บันทึกซ้ำ = แก้แถวเดิม (ไม่เพิ่มแถว)');
  ok((await asG('B', () => err(save({ nope: 1 }))))?.includes('ไม่มีช่อง'), 'E4: ช่องที่ไม่มีในตาราง = ปฏิเสธ');
  ok((await asG('B', () => err(`select public.grp_cfg_save('profiles', '${ids.B}', '{"full_name":"x"}'::jsonb)`)))?.includes('ไม่อยู่ในทะเบียน'),
    'E4: RPC ใช้ได้เฉพาะตารางในทะเบียน');

  // ข้ามไซต์ / ค่ากรุ๊ป
  ok((await asG('A', () => q(`update public.qa_fme_config set first_due_min = 1 where scope_node_id = '${P5}' returning id`))).length === 0, 'E4: P4 แก้แถวของ P5 ตรงๆ ไม่ได้');
  ok((await asG('A', () => err(`insert into public.qa_fme_config (id, first_due_min, scope_node_id) values (2, 5, '${P5}')`))) !== null, 'E4: P4 สร้างแถวให้ P5 ไม่ได้');
  ok((await asG('A', () => q(`update public.qa_fme_config set scope_node_id = '${P5}' where scope_node_id = '${P4}' returning id`).then((r) => r.length, () => 0))) === 0,
    'E4: ย้ายแถวไซต์ตัวเองไปไซต์อื่นไม่ได้');
  ok((await asG('A', () => err(`select public.grp_cfg_save_group('qa_fme_config', '1', '{"first_due_min":2}'::jsonb)`)))?.includes('super'), 'E4: admin ไซต์แก้ค่ากรุ๊ปไม่ได้');
  ok((await asG('B', () => q(`select public.grp_cfg_save_group('qa_fme_config', '1', '{"first_due_min":40}'::jsonb) r`)))[0].r.first_due_min === 40,
    'E4: super user แก้ค่ากรุ๊ปได้ (แม้ไซต์ตัวเองทับไว้ = แถวกรุ๊ปถูกซ่อน)');
  ok((await asG('B', () => q(`select public.grp_cfg_reset('qa_fme_config', '1') n`)))[0].n === 1, 'E4: คืนตามค่ากรุ๊ป = ลบแถวไซต์ตัวเอง');
  const b1 = await cfgOf((f) => asG('B', f));
  ok(b1.length === 1 && b1[0].s === null && b1[0].f === 40 && (await cfgOf((f) => asG('A', f)))[0].f === 25,
    'E4: P5 กลับไปใช้ค่ากรุ๊ปล่าสุด · P4 ที่ทับไว้ไม่ถูกแตะ');
  ok((await asG('B', () => q(`select public.grp_cfg_state('qa_fme_config', '1') s`)))[0].s.from === 'group', 'E4: สถานะ = ค่ากรุ๊ป');
  ok((await asC({ sub: ids.D, role: 'authenticated', grp: { ...(await card('D')), site: TSAT } }, () => q(`select scope_node_id s from public.qa_fme_config`))).map((r) => r.s).join() === '',
    'E4: ไซต์บริษัท (TSAT) ที่ยังไม่ตั้ง = ค่ากรุ๊ป (ไม่รับค่าโรงงานลูก · ศักดิ์เท่ากัน)');
  ok((await q(`select has_function_privilege('anon', 'public.grp_cfg_save(text,text,jsonb)', 'execute') x`))[0].x === false, 'E4: anon เรียก RPC ค่าตั้งไม่ได้');
  await db.exec(load('20261209a_grp_definer_both.sql', 'thai_summit_esm'));
  ok(await owner('public.grp_cfg_save(text,text,jsonb)') !== 'grp_definer', 'E4: รัน 09a ซ้ำไม่ย้าย RPC (INVOKER) ไป grp_definer');

  // รันซ้ำ / 08c ซ้ำ (Job 8 ทั้งชุด)
  for (let i = 0; i < 2; i++) await db.exec(load('20261208c_grp_plant_scope_both.sql', 'thai_summit_esm') + load('20261214a_grp_site_config_both.sql', 'thai_summit_esm'));
  ok(await all() === 2 && (await cfgOf((f) => asG('A', f)))[0].f === 25 && (await cfgOf((f) => asG('B', f)))[0].f === 40,
    'E4: รัน 08c+14a ซ้ำ ไม่แยกซ้ำ · ค่าที่ตั้งไว้คงเดิม');
  ok((await q(`select count(*) n from pg_policies where tablename = 'qa_fme_config' and policyname like 'grp_plant_%'`))[0].n == 0, 'E4: ด่านโรงงานเดิมไม่กลับมาหลังรันชุดเต็ม');

  // ตาราง DR ในฐานรวม (22/12 รวม thai_summit_2 เข้า thai_summit_esm) — ทะเบียนเดียวกับ Main · ไซต์จากบัตร/ผัง · perm_key ว่าง = เปิดตามเดิม
  {
    const dt = (k) => asG(k, () => q(`select open_alert_min m, scope_node_id s from public.dt_alert_config where id = 1`));
    ok((await q(`select string_agg(db_name, ',') d from grp.config_tables where table_name in ('dt_alert_config', 'kanban_calc_settings', 'transport_settings')`))[0].d
      === 'thai_summit_esm,thai_summit_esm,thai_summit_esm', 'ฐานรวม: ตารางค่าตั้งฝั่ง DR ลงทะเบียนในฐานรวม');
    const a = await dt('A'), b = await dt('B');
    ok(a.length === 1 && a[0].s === P4 && a[0].m === 30 && b.length === 1 && b[0].s === null && b[0].m === 30, 'E4 DR ฐานรวม: P4 = ค่าของตัวเอง · P5 = ค่ากรุ๊ป');
    ok((await asG('B', () => q(`select public.grp_cfg_save('dt_alert_config', '1', '{"open_alert_min":45}'::jsonb) r`)))[0].r.scope_node_id === P5
      && (await dt('B'))[0].m === 45 && (await dt('A'))[0].m === 30, 'E4 DR ฐานรวม: P5 ตั้งค่าตัวเองได้ (ตาราง DR เปิดตามเดิม) · P4 ไม่กระทบ');
    ok((await asG('A', () => q(`update public.dt_alert_config set open_alert_min = 1 where scope_node_id = '${P5}' returning id`))).length === 0, 'E4 DR ฐานรวม: P4 แก้ค่าของ P5 ไม่ได้');
    await db.exec(`set role anon`);
    try {
      const an = await q(`select scope_node_id s from public.dt_alert_config`);
      ok(an.length === 1 && an[0].s === null, 'E4 DR: anon (ไม่มีบัตร) เห็นค่ากรุ๊ปแถวเดียว');
      await err(`update public.dt_alert_config set open_alert_min = 1`);
      ok((await q(`select 1 from public.dt_alert_config where open_alert_min = 1`)).length === 0, 'E4 DR: anon แก้ค่ากรุ๊ปไม่ได้');
    } finally { await db.exec(`reset role`); }
    await asG('B', () => q(`select public.grp_cfg_reset('dt_alert_config', '1')`));
  }
  ok(await db.exec(load('20261214a_grp_site_config_both.sql', 'thai_summit_2')).then(() => false, () => true), 'ฐานรวม: รันที่ thai_summit_2 (ฐานเก่า) = ถูกปฏิเสธ');

  // ย้อน — ค่าของ P4 คงไว้เป็นแถวเดียว (ทั้งตาราง Main และ DR)
  await asG('B', () => q(save({ first_due_min: 50 })));
  const arc0 = Number((await q(`select count(*) n from archive.grp_site_config_rows`))[0].n);
  const rb =await db.exec(load('20261214_grp_site_config.rollback_both.sql', 'thai_summit_esm'));
  const rr = Object.values(rb.at(-1).rows[0]).map(Number);
  ok(rr[0] === 0 && rr[1] === 0 && rr[2] === 0 && rr[3] === arc0 + 3, 'E4 rollback: ถอดด่าน/คอลัมน์/ฟังก์ชันหมด · ค่ากรุ๊ป+ไซต์อื่นไป archive (qa 2 + dt ค่ากรุ๊ป 1) ' + JSON.stringify(rr));
  ok(await all() === 1 && (await q(`select first_due_min f from public.qa_fme_config`))[0].f === 25, 'E4 rollback: เหลือแถวเดียว = ค่าของโรงงานเดิม');
  ok((await q(`select pg_get_constraintdef(oid) d from pg_constraint where conrelid = 'public.qa_fme_config'::regclass and contype = 'p'`))[0].d === 'PRIMARY KEY (id)',
    'E4 rollback: pk กลับเป็น (id)');
  ok((await card('A')).site === undefined, 'E4 rollback: บัตรไม่มีช่อง site (compute_admin ของ 12b)');
  ok((await asG('B', () => q(`select id from public.qa_fme_config`))).length === 0, 'E4 rollback: ด่านโรงงานเดิมกลับมา (P5 ไม่เห็นแถว P4)');
  ok((await q(`select open_alert_min m from public.dt_alert_config`)).map((r) => r.m).join() === '30', 'E4 DR rollback: กลับเป็นแถวเดียว = ค่าของโรงงานเดิม');
  ok((await q(`select to_regclass('grp.config_tables') t`))[0].t === null, 'E4 rollback: ทะเบียนว่าง = ทิ้งตาราง');
  await db.exec(load('20261214_grp_site_config.rollback_both.sql', 'thai_summit_esm'));
  ok(true, 'E4 rollback: รันย้อนซ้ำได้');  ok(await db.exec(load('20261214a_grp_site_config_both.sql', 'postgres')).then(() => false, () => true), 'E4: รันนอกฐาน INET = ถูกปฏิเสธ');
}

const rbS = await db.exec(load('20261210_grp_storage_plant.rollback_both.sql', 'thai_summit_esm'));
ok(Number(Object.values(rbS.at(-1).rows[0])[0]) === 0 && (await as('B', () => q(`select name from storage.objects`))).length === 1, 'rollback 10e: ถอดด่าน · B เห็นไฟล์เดิมเหมือนก่อน');

const rbU = await db.exec(load('20261210_grp_plant_unique.rollback_both.sql', 'thai_summit_esm'));
ok((await idef('production_lines_name_key')).includes('plant_node_id') && (await idef('su_items_mat_no_key')).includes('plant_node_id'),
  'rollback: ข้อมูลซ้ำข้ามโรงงานแล้ว = คืนไม่ได้ ข้ามตัวนั้น (ไม่ล้มทั้งก้อน)');
ok(!(await idef('kpi_base_inputs_uniq')).includes('plant_node_id'), 'rollback: ตัวที่ไม่มีข้อมูลซ้ำ คืนเป็น unique ทั้งฐาน');
{ const p = (await q(`select prosrc from pg_proc where proname='su_import_x'`))[0].prosrc; ok(!/plant_node_id/.test(p), 'rollback: คืนเนื้อฟังก์ชันเดิม'); }
await db.exec(`delete from public.production_lines where plant_node_id = '${P5}'; delete from public.su_items where plant_node_id = '${P5}'`);
ok(Number(Object.values(rbU.at(-1).rows[0])[0]) >= 1, 'ย้อน 10c ข้าม pk ของ 10g ที่ค้างได้ (ไม่ล้ม)');
await db.exec(`delete from public.station_output_rollup where plant_node_id = '${P5}'`);
await db.exec(load('20261210_grp_plant_pkey.rollback_both.sql', 'thai_summit_esm'));   // ลำดับจริง: ย้อน 10g ก่อน 10c
const rbU2 = await db.exec(load('20261210_grp_plant_unique.rollback_both.sql', 'thai_summit_esm'));
ok(Number(Object.values(rbU2.at(-1).rows[0])[0]) === 0 && (await idef('production_lines_name_key')) === 'CREATE UNIQUE INDEX production_lines_name_key ON public.production_lines USING btree (name)',
  'rollback รอบ 2 (หลังล้างของซ้ำ) คืนครบ ' + await idef('production_lines_name_key'));
const rbDef = await db.exec(load('20261209_grp_definer.rollback_both.sql', 'thai_summit_esm'));
ok(Number(Object.values(rbDef.at(-1).rows[0])[0]) === 0, 'rollback B+ คืนเจ้าของเดิมหมด ' + JSON.stringify(rbDef.at(-1).rows));
ok(await owner('public.count_4m()') === 'postgres', 'count_4m กลับเป็นของ postgres');
await db.exec(load('20261209a_grp_definer_both.sql', 'thai_summit_esm'));
ok(await owner('public.count_4m()') === 'grp_definer', 'รัน B+ ซ้ำหลัง rollback ได้');

const rb = await db.exec(load('20261208_grp_plant_scope.rollback_both.sql', 'thai_summit_esm'));
ok(await owner('public.count_4m()') === 'postgres', 'rollback ขั้น B คืนเจ้าของฟังก์ชันให้ด้วย (ไม่ทิ้งฟังก์ชันเห็นตารางว่าง)');
ok(rb.at(-1).rows[0]['ด่าน grp ที่เหลือ (ต้อง 0)'] === 0, 'rollback ถอดด่านหมด');
ok((await rows('B')).length === Number((await q(`select count(*) n from public.four_m_logs`))[0].n), 'หลัง rollback กลับเป็นพฤติกรรมเดิม (เห็นทุกแถว)');
console.log(fails ? `\n⛔ ไม่ผ่าน ${fails} ข้อ` : '\n🎉 ผ่านทุกข้อ');
process.exit(fails ? 1 : 0);
