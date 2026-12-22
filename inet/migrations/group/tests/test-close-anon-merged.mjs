// เทสต์ 20261223a_dr_close_anon_merged.sql (+ rollback) บน PGlite — รันมือ วิธีเดียวกับ test-grp.mjs:
//   node test-close-anon-merged.mjs <path>/inet/migrations/group
// ตรวจ: ปิด anon เฉพาะของในทะเบียนการรวม · ของ Main ไม่ถูกแตะ · authenticated ยังใช้ได้ · ย้อนคืนสิทธิ์เดิมตามทาง (anon ตรง / PUBLIC)
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const load = (f, dbn) => readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').replaceAll('current_database()', `'${dbn}'::text`);
const db = new PGlite();
let fails = 0;
const ok = (c, m) => { console.log(`${c ? '✅' : '❌'} ${m}`); if (!c) fails++; };
const one = async (s) => (await db.query(s)).rows[0];
const priv = (sql) => one(`select ${sql} as x`).then((r) => r.x);

await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema archive;
-- ของ Main (ต้องไม่ถูกแตะ)
create table public.m_tab (id int); grant select on public.m_tab to anon, authenticated;
create function public.m_fn() returns int language sql as 'select 1';            -- PUBLIC execute ค่าเริ่มต้น
-- ของ DR (ยกมาตอนรวม)
create table public.d_tab (id serial primary key, v text); grant all on public.d_tab to anon, authenticated, service_role;
grant usage on sequence public.d_tab_id_seq to anon, authenticated;
create view public.d_view as select * from public.d_tab; grant select on public.d_view to anon, authenticated;
create function public.d_fn_pub() returns int language sql as 'select 2';         -- PUBLIC execute ค่าเริ่มต้น
create function public.d_fn_anon(x int) returns int language sql as 'select x';
revoke execute on function public.d_fn_anon(int) from public; grant execute on function public.d_fn_anon(int) to anon;
create function public.fn_audit_dr() returns int language sql as 'select 3';
create table archive.dr_merge_log (kind text not null, ident text not null, info text, merged_at timestamptz not null default now(), primary key (kind, ident));
insert into archive.dr_merge_log (kind, ident, info) values
  ('rel', 'public.d_tab', 'r'), ('rel', 'public.d_tab_id_seq', 'S'), ('rel', 'public.d_view', 'v'), ('rel', 'public.gone_tab', 'r'),
  ('fn', 'public.d_fn_pub()', null), ('fn', 'public.d_fn_anon(x integer)', null), ('fn', 'public.fn_audit_dr()', null), ('type', 'public.d_enum', null);
`);

const F = '20261223a_dr_close_anon_merged.sql', RB = '20261223_dr_close_anon_merged.rollback.sql';
ok(await db.exec(load(F, 'thai_summit_2')).then(() => false, () => true), 'รันที่ฐานเก่า thai_summit_2 = ถูกปฏิเสธ');
ok(await db.exec(load(F, 'postgres')).then(() => false, () => true), 'รันนอกฐาน INET = ถูกปฏิเสธ');

for (let i = 0; i < 2; i++) {
  const r = await db.exec(load(F, 'thai_summit_esm'));
  const v = Object.values(r.at(-1).rows[0]).map(Number);
  ok(v[1] === 3 && v[2] === 3 && v[3] === 0 && v[4] === 0 && v[5] === 0, `รอบ ${i + 1}: ผลตรวจท้ายไฟล์ ${JSON.stringify(v)}`);
}
ok(!(await priv(`has_table_privilege('anon', 'public.d_tab', 'SELECT')`)) && !(await priv(`has_table_privilege('anon', 'public.d_view', 'SELECT')`)),
  'anon อ่านตาราง/วิว DR ไม่ได้');
ok(!(await priv(`has_sequence_privilege('anon', 'public.d_tab_id_seq', 'USAGE')`)), 'anon ใช้ sequence DR ไม่ได้');
ok(!(await priv(`has_function_privilege('anon', 'public.d_fn_pub()', 'EXECUTE')`)) && !(await priv(`has_function_privilege('anon', 'public.d_fn_anon(int)', 'EXECUTE')`))
  && !(await priv(`has_function_privilege('anon', 'public.fn_audit_dr()', 'EXECUTE')`)), 'anon เรียกฟังก์ชัน DR ไม่ได้ (ทั้งทาง PUBLIC และให้ตรง)');
ok(await priv(`has_table_privilege('authenticated', 'public.d_tab', 'INSERT')`) && await priv(`has_function_privilege('authenticated', 'public.d_fn_pub()', 'EXECUTE')`)
  && await priv(`has_function_privilege('service_role', 'public.d_fn_anon(int)', 'EXECUTE')`), 'authenticated/service_role ยังใช้ได้');
ok(await priv(`has_table_privilege('anon', 'public.m_tab', 'SELECT')`) && await priv(`has_function_privilege('anon', 'public.m_fn()', 'EXECUTE')`),
  'ของ Main ไม่ถูกแตะ (anon ยังได้ตามเดิม)');
ok(Number((await one(`select count(*) n from archive.grp_merged_dr_anon_backup`)).n) === 12, 'สำรองครั้งเดียว: ตาราง 7 สิทธิ์ + วิว 1 + sequence 1 + ฟังก์ชัน 3 = 12 (รันซ้ำไม่เพิ่ม)');
ok((await db.query(`select obj_name, privilege from archive.grp_merged_dr_anon_backup where obj_kind = 'function' order by 1`)).rows
  .map((r) => `${r.obj_name}:${r.privilege}`).join() === 'd_fn_anon(integer):EXECUTE,d_fn_pub():EXECUTE_PUBLIC,fn_audit_dr():EXECUTE_PUBLIC',
  'สำรองฟังก์ชันแยกทางที่ได้สิทธิ์ (anon ตรง / PUBLIC)');

await db.exec(load(RB, 'thai_summit_esm'));
ok(await priv(`has_table_privilege('anon', 'public.d_tab', 'DELETE')`) && await priv(`has_table_privilege('anon', 'public.d_view', 'SELECT')`)
  && await priv(`has_sequence_privilege('anon', 'public.d_tab_id_seq', 'USAGE')`), 'ย้อน: anon ได้สิทธิ์ตาราง/วิว/sequence คืน');
ok(await priv(`has_function_privilege('anon', 'public.d_fn_pub()', 'EXECUTE')`) && await priv(`has_function_privilege('anon', 'public.d_fn_anon(int)', 'EXECUTE')`),
  'ย้อน: ฟังก์ชันคืนสิทธิ์ตามทางเดิม');
ok((await one(`select proacl::text a from pg_proc where proname = 'd_fn_pub'`)).a.includes('=X/'), 'ย้อน: d_fn_pub กลับมาเปิดให้ PUBLIC');
await db.exec(load(RB, 'thai_summit_esm'));
ok(true, 'ย้อนซ้ำได้');
await db.exec(`drop table archive.grp_merged_dr_anon_backup`);
ok(await db.exec(load(RB, 'thai_summit_esm')).then(() => false, () => true), 'ไม่มีตารางสำรอง = ย้อนไม่ได้ (บอกเหตุ)');
await db.exec(`drop table archive.dr_merge_log`);
ok(await db.exec(load(F, 'thai_summit_esm')).then(() => false, () => true), 'ยังไม่รวมฐาน (ไม่มีทะเบียน) = ถูกปฏิเสธ');

console.log(fails ? `\n❌ ไม่ผ่าน ${fails} ข้อ` : '\n🎉 ผ่านทุกข้อ');
process.exit(fails ? 1 : 0);
