// เทสต์ 10_blank_plant.sql บน PGlite — รันมือ ไม่อยู่ใน npm test (แบบเดียวกับ test-cron.mjs)
// วิธีรัน: โฟลเดอร์ว่างนอกโปรเจค  npm i @electric-sql/pglite@0.3  · คัดลอกไฟล์นี้ไปไว้ในนั้น  แล้ว  node test-blank-plant.mjs <path>/inet/stack/plainpg
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const raw = readFileSync(join(process.argv[2], '10_blank_plant.sql'), 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? '✅' : '❌'} ${m}`); if (!c) fails++; };

// แทนคำสั่ง psql ที่ PGlite ไม่รู้จัก — ท้ายไฟล์ต้องมี \if :blank_apply จริง ไม่งั้นเทสล้ม
const tail = /\\if :blank_apply\ncommit;\n[^\n]*\n\\else\nrollback;\n[^\n]*\n\\endif\n/;
ok(tail.test(raw), 'ท้ายไฟล์: commit เฉพาะ mode=apply · นอกนั้น rollback');
ok(/\\set mode check/.test(raw) && /\(:'mode' = 'apply'\) as blank_apply/.test(raw), 'ไม่ส่ง mode = ซ้อม · ต้องเป็นคำว่า apply เป๊ะถึงจะล้างจริง');
const sql = (dbname, confirm, mode) => raw.replace(tail, mode === 'apply' ? 'commit;' : 'rollback;')
  .replaceAll(":'confirm'", `'${confirm}'`).replace(/^\s*\\.*$/gm, '').replace(/^select \(:'mode'.*$/m, '')
  .replaceAll('current_database()', `'${dbname}'::text`);
const run = async (db, ...a) => { try { await db.exec(sql(...a)); return null; } catch (e) { await db.exec('rollback'); return e.message; } };
const n = async (db, t, w = 'true') => Number((await db.query(`select count(*) n from ${t} where ${w}`)).rows[0].n);

const TSG = 'a0000000-0000-4000-8000-000000000001', P4 = 'a0000000-0000-4000-8000-000000002140', P5 = 'a0000000-0000-4000-8000-000000002150';
const SEC = 'b0000000-0000-4000-8000-000000000041';
const S = '11111111-0000-4000-8000-000000000001', U = '11111111-0000-4000-8000-000000000002';
const IN = 'CLEAR_TSAT4_ON_INET', NEW = 'CLEAR_PLANT_DATA';

const grpBase = (name, shared, cfg) => `
create schema grp; create schema archive;
create table grp.shared_tables (db_name text, table_name text, why text, primary key (db_name, table_name));
create table grp.config_tables (db_name text, table_name text, primary key (db_name, table_name));
insert into grp.shared_tables values ${shared.map((t) => `('${name}','${t}','x')`).join(',')};
insert into grp.config_tables values ${cfg.map((t) => `('${name}','${t}')`).join(',')};
create function grp.legacy_plant() returns uuid language sql immutable as $f$ select '${P4}'::uuid $f$;
create table archive.grp_backup (id int); insert into archive.grp_backup values (1);
create table archive.old_rows (id int); insert into archive.old_rows values (1);`;

async function main() {
  const db = new PGlite();
  await db.exec(`create schema auth; create schema storage;
create table auth.users (id uuid primary key, email text, encrypted_password text, confirmed_at timestamptz generated always as (null::timestamptz) stored);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, identity_data jsonb, email text generated always as (lower(identity_data->>'email')) stored);
create table auth.sessions (id serial primary key, user_id uuid references auth.users(id));
create table auth.schema_migrations (version text); insert into auth.schema_migrations values ('1');
create table storage.objects (id serial primary key, name text); insert into storage.objects (name) values ('x');
create table storage.buckets (id text); insert into storage.buckets values ('b');
create table org_divisions (name text primary key); insert into org_divisions values ('ฝ่ายผลิต');
create table production_lines (id serial primary key, name text); insert into production_lines (name) values ('060');
create table org_nodes (id uuid primary key, kind text, name text, parent_id uuid references org_nodes(id), ref_line_id int references production_lines(id), division text references org_divisions(name));
insert into org_nodes values ('${TSG}','company_group','TSG',null,null,null), ('${P4}','plant','P4','${TSG}',1,'ฝ่ายผลิต'), ('${P5}','plant','P5','${TSG}',null,null), ('${SEC}','section','PD1','${P4}',1,null);
create table employees (id uuid primary key default gen_random_uuid(), name text, org_node_id uuid references org_nodes(id));
insert into employees (name, org_node_id) values ('e', '${SEC}');
create table profiles (id uuid primary key references auth.users(id), full_name text, role text, employee_id uuid references employees(id), line_id int references production_lines(id),
  org_node_id uuid references org_nodes(id), section text, sections text[], resp_cost_centers text[] not null default '{}', avatar_url text, all_units boolean not null default false, plant_node_id uuid default '${P4}');
insert into auth.users (id, email, encrypted_password) values ('${S}','super@x','HASH'), ('${U}','user@x','H2');
insert into auth.identities (user_id, identity_data) values ('${S}','{"email":"super@x"}'), ('${U}','{"email":"user@x"}');
insert into auth.sessions (user_id) values ('${S}');
insert into profiles select '${S}'::uuid,'Super','manager', e.id, 1, '${SEC}'::uuid, 'PD1', '{PD1}'::text[], '{2140}'::text[], 'http://a' from employees e;
insert into profiles (id, full_name, role) values ('${U}','User','leader');
create table role_permissions (id serial primary key, role text, updated_by uuid references auth.users(id)); insert into role_permissions (role, updated_by) values ('admin','${U}');
create table permission_catalog (k text); insert into permission_catalog values ('a');
create table wf_defs (id int primary key, created_by uuid references profiles(id)); insert into wf_defs values (1,'${U}');
create table notification_settings (id int, vapid_public_key text); insert into notification_settings values (1,'KEY');
create table cost_centers (code text primary key); insert into cost_centers values ('2140'),('2110');
create table companies (code text primary key); insert into companies values ('2100');
create table notification_rules (id int, updated_by uuid references profiles(id)); insert into notification_rules values (1,'${U}');
create table doc_forms (doc_key text, scope_node_id uuid references org_nodes(id), logo_url text); insert into doc_forms values ('FM1',null,'http://logo'),('FM1','${P4}',null);
create table doc_form_revisions (doc_key text, rev text); insert into doc_form_revisions values ('FM1','01');
create table kpi_catalog (k text); insert into kpi_catalog values ('oee');
create table org_assignments (id serial primary key, profile_id uuid references profiles(id)); insert into org_assignments (profile_id) values ('${U}');
create table qa_fme_config (id int, scope_node_id uuid, updated_by uuid references profiles(id)); insert into qa_fme_config values (1,'${P4}','${U}'), (1,null,'${U}');
create table audit_log (id serial primary key, note text); insert into audit_log (note) values ('old');
create table four_m_logs (id serial primary key, by_id uuid references profiles(id)); insert into four_m_logs (by_id) values ('${U}');
create function f_audit() returns trigger language plpgsql as $f$ begin insert into audit_log (note) values ('t'); return coalesce(new, old); end $f$;
create trigger t1 after update or delete on role_permissions for each row execute function f_audit();
create trigger t2 after update or delete on profiles for each row execute function f_audit();
-- ตารางที่ยกมาจากฐาน DR ตอนรวม (22/12) — อยู่ฐานเดียวกันแล้ว
create table energy_utilities (k text primary key); insert into energy_utilities values ('elec');
create table energy_emission_factors (id int, utility_key text not null references energy_utilities(k)); insert into energy_emission_factors values (1,'elec');
create table uom_units (u text); insert into uom_units values ('PCS');
create table machines (id serial primary key); insert into machines default values;
create table downtime_logs (id serial, m int references machines(id)); insert into downtime_logs (m) values (1);
create table dt_alert_config (id int, scope_node_id uuid); insert into dt_alert_config values (1,'${P4}'),(1,null);`);

  ok((await run(db, 'postgres', IN, 'apply'))?.includes('Supabase'), 'ฐานชื่อ postgres (Supabase) = หยุด แม้คำยืนยันถูก');
  ok((await run(db, 'postgres', NEW, 'apply'))?.includes('Supabase'), 'ฐาน postgres + คำยืนยันทาง ก = หยุด');
  ok((await run(db, 'thai_summit_esm', IN, 'apply'))?.includes('Job 8'), 'ฐาน INET ที่ยังไม่ลงชุดกรุ๊ป = หยุด');
  await db.exec(grpBase('thai_summit_esm', ['cost_centers', 'companies', 'kpi_catalog', 'org_divisions', 'role_permissions', 'org_nodes', 'org_assignments', 'uom_units', 'energy_emission_factors'], ['qa_fme_config', 'dt_alert_config']));
  await db.exec(`create table grp.super_users (profile_id uuid primary key references profiles(id), note text);
create table grp.site_admins (id serial primary key, site_node_id uuid not null references org_nodes(id), profile_id uuid not null references profiles(id)); insert into grp.site_admins (site_node_id, profile_id) values ('${P5}','${U}');
create table grp.profile_home (profile_id uuid primary key, plant_node_id uuid not null, note text, created_at timestamptz default now());
create table grp.settings (key text); insert into grp.settings values ('profile_home_backfilled');`);
  ok((await run(db, 'thai_summit_esm', NEW, 'apply'))?.includes(IN), 'ฐาน INET + คำยืนยันของฐานใหม่ = หยุด');
  ok((await run(db, 'thai_summit_esm', '', 'apply'))?.includes(IN), 'ไม่ส่งคำยืนยัน = หยุด');
  ok((await run(db, 'esm_new', IN, 'apply'))?.includes(NEW), 'ฐานใหม่ + คำยืนยันของฐาน INET = หยุด');
  ok((await run(db, 'thai_summit_esm', IN, 'apply'))?.includes('super'), 'ยังไม่มี super user = หยุด');
  ok(await n(db, 'four_m_logs') === 1 && await n(db, 'profiles') === 2, 'ถูกหยุดทุกแบบ = ข้อมูลอยู่ครบ');

  await db.exec(`insert into grp.super_users values ('${S}','first')`);
  let e = await run(db, 'thai_summit_esm', IN, 'check');
  ok(e === null, `ซ้อม (check) ผ่าน ${e ?? ''}`);
  ok(await n(db, 'four_m_logs') === 1 && await n(db, 'profiles') === 2 && await n(db, 'audit_log') === 1 && await n(db, 'org_nodes') === 4
    && await n(db, 'grp.profile_home') === 0, 'ซ้อมแล้วข้อมูลกลับมาครบ');

  for (const round of [1, 2]) {
    e = await run(db, 'thai_summit_esm', IN, 'apply');
    ok(e === null, `ล้างจริงรอบ ${round} ผ่าน ${e ?? ''}`);
    const zero = ['four_m_logs', 'employees', 'production_lines', 'org_assignments', 'audit_log', 'auth.sessions', 'storage.objects', 'grp.site_admins', 'archive.old_rows', 'machines', 'downtime_logs'];
    const left = [];
    for (const t of zero) if (await n(db, t)) left.push(t);
    ok(left.length === 0, `ข้อมูลโรงงาน/ประวัติ/audit ว่างหมด ${left}`);
    const p = (await db.query(`select p.*, u.email, u.encrypted_password h, i.email ie from profiles p join auth.users u using (id) join auth.identities i on i.user_id = p.id`)).rows;
    ok(p.length === 1 && p[0].id === S && p[0].role === 'admin' && p[0].all_units === true && p[0].h === 'HASH' && p[0].ie === 'super@x' && await n(db, 'auth.users') === 1, 'เหลือบัญชี super คนเดียว · รหัสผ่านเดิม · ปรับเป็น admin + ข้ามหน่วยได้');
    ok(p.length === 1 && p[0].employee_id === null && p[0].line_id === null && p[0].org_node_id === null && p[0].section === null && p[0].sections === null
      && p[0].resp_cost_centers.length === 0 && p[0].avatar_url === null, 'super ไม่เหลือค่าที่ชี้ของ TSAT4');
    ok(await n(db, 'grp.super_users') === 1 && await n(db, 'grp.profile_home', `plant_node_id = '${P4}'`) === 1, 'ยังเป็น super + มีโรงงานบ้าน');
    ok(await n(db, 'org_nodes') === 3 && await n(db, 'org_nodes', "kind = 'section'") === 0 && await n(db, 'org_nodes', 'ref_line_id is not null') === 0
      && await n(db, 'org_nodes', 'division is not null') === 0, 'ผังเหลือชั้นบน (ทะเบียนฝ่ายถูกล้าง = ช่องฝ่ายว่าง)');
    ok(await n(db, 'cost_centers') === 2 && await n(db, 'companies') === 1 && await n(db, 'notification_settings') === 1 && await n(db, 'permission_catalog') === 1 && await n(db, 'role_permissions') === 1, 'เก็บ: ชุดสิทธิ์ + ผังกลุ่ม (บริษัท · CC) + กุญแจ push');
    ok(await n(db, 'org_divisions') === 0 && await n(db, 'kpi_catalog') === 0 && await n(db, 'wf_defs') === 0, '22/12: ทะเบียนกลางอื่น (ฝ่าย · KPI · แม่แบบ workflow) ถูกล้าง');
    ok(await n(db, 'notification_rules', 'updated_by is null') === 1 && await n(db, 'doc_forms') === 2 && await n(db, 'doc_forms', 'logo_url is not null') === 0 && await n(db, 'doc_form_revisions') === 1, '22/12 รอบ 2: เก็บกฎแจ้งเตือน + ทะเบียนฟอร์ม (โลโก้ = ค่าเริ่มต้น)');
    ok(await n(db, 'qa_fme_config') === 0, '22/12: ค่าตั้งต่อไซต์ล้างทั้งตาราง (รวมค่ากรุ๊ป)');
    ok(await n(db, 'role_permissions', 'updated_by is null') === 1 && await n(db, 'role_permissions') === 1, 'ตารางที่เก็บไม่ชี้คนที่ถูกลบ');
    ok(await n(db, 'uom_units') === 0 && await n(db, 'energy_emission_factors') === 0 && await n(db, 'energy_utilities') === 0
      && await n(db, 'dt_alert_config') === 0, 'ตารางที่มาจาก DR: ทะเบียน + ค่าตั้งถูกล้างหมด (ล้างในฐานรวมครั้งเดียว)');
    ok(await n(db, 'archive.grp_backup') === 1 && await n(db, 'grp.settings') === 1 && await n(db, 'auth.schema_migrations') === 1 && await n(db, 'storage.buckets') === 1, 'ของระบบอยู่ครบ');
  }
  await db.exec(`insert into four_m_logs (by_id) values ('${S}'); update role_permissions set role = 'x'`);
  ok(await n(db, 'audit_log') === 1, 'หลังล้าง trigger/FK กลับมาทำงาน');
}

async function dr() {
  // 22/12: ฐาน DR รวมเข้า thai_summit_esm แล้ว · thai_summit_2 = สำเนาเก่าเก็บไว้เป็นทางถอย ⇒ ห้ามล้าง (แม้คำยืนยันถูก)
  const db = new PGlite();
  await db.exec(`create schema auth; create schema storage; create table storage.objects (id int);
create table machines (id serial primary key); insert into machines default values;`);
  await db.exec(grpBase('thai_summit_2', ['machines'], ['machines']));
  for (const c of [IN, NEW]) ok((await run(db, 'thai_summit_2', c, 'apply'))?.includes('ทางถอย'), `ฐานเก่า thai_summit_2 = หยุด (คำยืนยัน ${c})`);
  ok(await n(db, 'machines') === 1, 'ฐานเก่า: ข้อมูลอยู่ครบ');
}
async function plain() {
  const db = new PGlite();
  await db.exec(`create schema auth; create schema storage; create table storage.objects (id int);
create table machines (id serial primary key); insert into machines default values;
create table doc_forms (id int); insert into doc_forms values (1);`);
  const e = await run(db, 'esm_new', NEW, 'apply');
  ok(e === null && await n(db, 'machines') === 0 && await n(db, 'doc_forms') === 1, `ฐานใหม่ไม่มี grp: ทำแบบเดิม ${e ?? ''}`);
}

await main(); await dr(); await plain();
console.log(fails ? `\n⛔ ไม่ผ่าน ${fails} ข้อ` : '\n🎉 ผ่านทุกข้อ');
process.exit(fails ? 1 : 0);
