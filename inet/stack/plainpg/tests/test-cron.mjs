// เทส 10_cron_inet.sql + _check + rollback บนฐานจำลอง PGlite (17/12/2026 · เขียนใหม่ตามของจริงบน INET)
// ใช้: copy ไฟล์นี้ไปโฟลเดอร์ที่มี @electric-sql/pglite แล้ว node test-cron.mjs <repo>/inet/stack/plainpg
// จำลอง: pg_cron อยู่ฐาน postgres (ตาราง cron.job ร่วม) + มีงาน SQL 15 ตัวที่ INET ตั้งไว้ก่อน (ต้องไม่ถูกแตะ)
//   schedule_in_database ชื่อ+ผู้ใช้ซ้ำ = แทนที่ (เหมือน pg_cron 1.6) · ตัวแปร psql แทนด้วยข้อความ · current_database() แทนด้วยชื่อฐาน
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const SQL = readFileSync(join(dir, '10_cron_inet.sql'), 'utf8');
const CHK = readFileSync(join(dir, '10_cron_inet_check.sql'), 'utf8');
const RB = readFileSync(join(dir, '10_cron_inet.rollback.sql'), 'utf8');
const db = new PGlite();
const ok = (c, m) => { console.log((c ? '✅ ' : '❌ ') + m); if (!c) process.exitCode = 1; };
const MAIN = 'https://esm-gateway-x.apps.example/functions/v1';
const DR = 'https://esm-gateway-dr-x.apps.example/functions/v1';
const strip = (s) => s.replace(/^\\set .*$/m, '');
const load = (s, { dbn = 'postgres', m = MAIN, d = DR } = {}) =>
  strip(s).replace('select pg_sleep(15);', 'select 1;').replaceAll(":'main_fn'", `'${m}'`).replaceAll(":'dr_fn'", `'${d}'`).replaceAll('current_database()', `'${dbn}'`);
const fails = (p) => p.then(() => false, async () => { await db.exec('rollback').catch(() => {}); return true; });
const jobs = async () => (await db.query('select jobid, jobname, schedule, command, database, username, active from cron.job order by jobname')).rows;

// งาน 15 ตัวที่ INET ตั้งไว้แล้ว (ตรงผลตรวจ 17/12 · ปิดไว้ 5)
const INET = [
  ['esm-daily-skill-farm', '20 1 * * *', 'select public.fn_daily_skill_farm();', 'thai_summit_esm', true],
  ['esm-home-position-missing-scan', '45 0 * * 1', 'select public.fn_home_position_scan();', 'thai_summit_esm', false],
  ['esm-lpa-mgmt-scan-day', '0 7 * * *', "select public.fn_lpa_mgmt_scan('day');", 'thai_summit_esm', false],
  ['esm-lpa-mgmt-scan-night', '0 22 * * *', "select public.fn_lpa_mgmt_scan('night');", 'thai_summit_esm', false],
  ['esm-lpa-missed-scan', '40 1 * * *', 'select public.fn_lpa_missed_scan();', 'thai_summit_esm', false],
  ['esm-purge-audit-log', '30 17 * * *', "delete from public.audit_log where changed_at < now() - interval '6 months'", 'thai_summit_esm', true],
  ['esm-purge-notifications', '45 17 * * *', 'with ranked as (select 1) delete from public.notifications', 'thai_summit_esm', true],
  ['esm-shift-schedule-gap-scan', '30 0 * * *', 'select public.fn_shift_schedule_scan();', 'thai_summit_esm', false],
  ['esm-skill-exp-rebuild', '25 1 * * *', 'select public.fn_skill_exp_rebuild(); select public.fn_skill_exp_apply();', 'thai_summit_esm', true],
  ['esm-weekly-skill-update', '5 1 * * 1', 'select public.fn_weekly_skill_update();', 'thai_summit_esm', true],
  ['esm-wf-bound-scan', '45 1 * * *', 'select public.wf_bound_scan(1);', 'thai_summit_esm', true],
  ['purge-cron-logs', '0 18 * * *', "delete from cron.job_run_details where start_time < now() - interval '7 days'", 'postgres', true],
  ['ts2-audit-log-sweep', '0 21 * * *', 'select public.fn_audit_log_sweep(20000);', 'thai_summit_2', true],
  ['ts2-pm-refresh-plans', '5 1 * * *', 'select public.pm_refresh_all_plans();', 'thai_summit_2', true],
  ['ts2-purge-audit-log', '30 17 * * *', "delete from public.audit_log where changed_at < now() - interval '6 months'", 'thai_summit_2', true],
];

await db.exec(`
  create schema cron; create schema net;
  create table cron.job (jobid serial primary key, jobname text, schedule text, command text, database text,
    username text default 'thaisummit_admin', active bool default true, unique (jobname, username));
  create table cron.job_run_details (start_time timestamptz);
  create function cron.schedule_in_database(n text, s text, c text, d text, u text default null, a bool default true) returns bigint language sql as $$
    insert into cron.job (jobname, schedule, command, database, username, active) values (n, s, c, d, coalesce(u, 'thaisummit_admin'), a)
    on conflict (jobname, username) do update set schedule = excluded.schedule, command = excluded.command, database = excluded.database returning jobid $$;
  create function cron.unschedule(i bigint) returns bool language sql as $$ delete from cron.job where jobid = i returning true $$;
  create table net._http_response (id bigint, status_code int, error_msg text);
  create sequence net.s;
  create function net.http_get(u text) returns bigint language sql as $$ insert into net._http_response values (nextval('net.s'), case when u like '%/gw-health' then 200 end, null) returning id $$;
  create table public.notification_settings (id int primary key, bot_token text);
  insert into public.notification_settings values (1, '123:REALTOKEN');
  select set_config('cron.database_name', 'postgres', false);
  select set_config('pg_net.database_name', 'thai_summit_esm', false);
  select set_config('cron.timezone', 'GMT', false);
`);
for (const [n, s, c, d, a] of INET) {
  await db.query(`insert into cron.job (jobname, schedule, command, database, username, active) values ($1,$2,$3,$4,'postgres',$5)`, [n, s, c, d, a]);
}
const before = JSON.stringify(await jobs());

// ── ไฟล์ check (ฐาน thai_summit_esm) ──
ok(await fails(db.exec(load(CHK, { dbn: 'thai_summit_esm' }))), 'check: ยังมี token Telegram = ปฏิเสธ');
await db.exec(`update public.notification_settings set bot_token = null`);
ok(await fails(db.exec(load(CHK, { dbn: 'postgres' }))), 'check: รันผิดฐาน = ปฏิเสธ');
ok(await fails(db.exec(load(CHK, { dbn: 'thai_summit_esm', m: 'https://ewhdfqwfwofivojtsizn.supabase.co/functions/v1' }))), 'check: ชี้ Supabase = ปฏิเสธ');
const pr = (await db.exec(load(CHK, { dbn: 'thai_summit_esm' }))).at(-1).rows;
ok(pr.length === 2 && pr.every(p => p['สถานะ (ต้อง 200)'] === 200), 'check: ทดสอบทาง gw-health ทั้ง 2 ประตู ' + JSON.stringify(pr));

// ── ด่านของไฟล์หลัก (ฐาน postgres) ──
ok(await fails(db.exec(load(SQL, { dbn: 'thai_summit_esm' }))), 'รันที่ฐานที่ไม่มี pg_cron = ปฏิเสธ (บั๊กรอบแรก 17/12)');
ok(await fails(db.exec(load(SQL, { m: 'https://ewhdfqwfwofivojtsizn.supabase.co/functions/v1' }))), 'main_fn ชี้ Supabase = ปฏิเสธ');
ok(await fails(db.exec(load(SQL, { d: 'https://eyhclzkifitbhbljgoav.supabase.co/functions/v1' }))), 'dr_fn ชี้ Supabase = ปฏิเสธ');
ok(await fails(db.exec(load(SQL, { m: 'https://esm-gateway-x.apps.example' }))), 'ที่อยู่ไม่ลงท้าย /functions/v1 = ปฏิเสธ');
ok(await fails(db.exec(load(SQL, { d: MAIN }))), 'main_fn = dr_fn = ปฏิเสธ');
await db.exec(`select set_config('pg_net.database_name', 'postgres', false)`);
ok(await fails(db.exec(load(SQL))), 'pg_net ทำงานคนละฐาน = ปฏิเสธ (งานจะเข้าคิวแต่ไม่มีใครยิง)');
await db.exec(`select set_config('pg_net.database_name', 'thai_summit_esm', false)`);
await db.exec(`select set_config('cron.timezone', 'Asia/Bangkok', false)`);
ok(await fails(db.exec(load(SQL))), 'cron.timezone ไม่ใช่ UTC = ปฏิเสธ');
await db.exec(`select set_config('cron.timezone', 'GMT', false)`);
ok(JSON.stringify(await jobs()) === before, 'ด่านทุกตัวหยุดก่อนแตะ cron.job');

// ── รันจริง ──
const res = await db.exec(load(SQL));
let J = await jobs();
const summary = res.find(x => x.fields?.[0]?.name?.startsWith('ยิง HTTP')).rows[0];
ok(J.length === 29, `รวม 29 งาน (${J.length}) · ${JSON.stringify(summary)}`);
ok(Object.values(summary).join(',') === '14,14,0,15,29', 'ตารางผลตรงตัวเลขที่หัวคอลัมน์บอก');
ok(JSON.stringify(J.filter(j => INET.some(i => i[0] === j.jobname))) === before, '15 งานของ INET ไม่ถูกแตะเลย (รวมที่ปิดไว้ 5)');
const http = J.filter(j => /net\.http_post/.test(j.command));
ok(http.every(j => j.database === 'thai_summit_esm' && j.username === 'postgres' && j.active), 'HTTP 14 ตัวรันใน thai_summit_esm ในนาม postgres');
ok(http.filter(j => j.command.includes(MAIN + '/')).length === 4 && http.filter(j => j.command.includes(DR + '/')).length === 10,
  'HTTP: Main 4 ตัวชี้ main_fn · DR 10 ตัวชี้ dr_fn');
ok(http.every(j => /^(esm|ts2)-/.test(j.jobname)) && http.filter(j => j.command.includes(DR)).every(j => j.jobname.startsWith('ts2-')), 'ชื่อตามแบบ INET: esm-* Main · ts2-* DR');
ok(!J.some(j => /deploy-tick/.test(j.jobname)), 'ไม่มี deploy-tick');
ok(!J.some(j => /supabase\.(co|com)|Bearer|eyJ/.test(j.command)), 'ไม่มี URL Supabase / JWT ติดมา');
ok(J.find(j => j.jobname === 'ts2-store-gap-shift-scan').command.includes(`'{"only":["F"]}'`), 'body ของงานพิเศษคงเดิม');
ok(J.filter(j => /skill_farm/.test(j.command)).length === 1, 'ฟาร์ม EXP มีงานเดียว (ไม่ตั้งซ้ำ)');

await db.exec(load(SQL));
ok((await jobs()).length === 29, 'รันซ้ำ = ยัง 29 (แทนที่ ไม่ซ้อน)');

await db.exec(`insert into cron.job (jobname, schedule, command, database) values ('someone-else', '* * * * *', 'select net.http_post(url := ''https://x/functions/v1/qa-fme-scan'')', 'thai_summit_esm')`);
ok(await fails(db.exec(load(SQL))), 'มีงานอื่นยิงฟังก์ชันอยู่แล้ว = ปฏิเสธ (กันยิงซ้ำ)');
await db.exec(`delete from cron.job where jobname = 'someone-else'`);

// ── ย้อน ──
await db.exec(load(RB));
ok(JSON.stringify(await jobs()) === before, 'rollback ถอด 14 งาน · 15 งานของ INET เหมือนก่อนเป๊ะ');
await db.exec(load(RB));
ok(JSON.stringify(await jobs()) === before, 'rollback รันซ้ำได้');
ok(await fails(db.exec(load(RB, { dbn: 'thai_summit_esm' }))), 'rollback ที่ฐานที่ไม่มี pg_cron = ปฏิเสธ');
