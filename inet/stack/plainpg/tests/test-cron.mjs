// เทส 10_cron_inet.sql + rollback บนฐานจำลอง PGlite (17/12/2026) — pg_cron/pg_net จำลอง (ไม่มีใน PGlite)
// ใช้: copy ไฟล์นี้ไปโฟลเดอร์ที่มี @electric-sql/pglite แล้ว node test-cron.mjs <repo>/inet/stack/plainpg
// จำลอง: cron.schedule ชื่อซ้ำ = แทนที่ (เหมือน pg_cron ≥1.3) · ตัวแปร psql (:'main_fn') แทนด้วยข้อความ · current_database() แทนด้วยชื่อฐาน
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const SQL = readFileSync(join(dir, '10_cron_inet.sql'), 'utf8');
const RB = readFileSync(join(dir, '10_cron_inet.rollback.sql'), 'utf8');
const db = new PGlite();
const ok = (c, m) => { console.log((c ? '✅ ' : '❌ ') + m); if (!c) process.exitCode = 1; };
const MAIN = 'https://esm-gateway-x.apps.example/functions/v1';
const DR = 'https://esm-gateway-dr-x.apps.example/functions/v1';
const strip = (s) => s.replace(/^\\set .*$/m, '');
const load = (s, { dbn = 'thai_summit_esm', m = MAIN, d = DR } = {}) =>
  strip(s).replace('select pg_sleep(15);', 'select 1;').replaceAll(":'main_fn'", `'${m}'`).replaceAll(":'dr_fn'", `'${d}'`).replaceAll('current_database()', `'${dbn}'`);
const fails = (p) => p.then(() => false, async () => { await db.exec('rollback').catch(() => {}); return true; });
const jobs = async () => (await db.query('select jobname, command, database from cron.job order by jobname')).rows;

await db.exec(`
  create schema cron; create schema net;
  create table cron.job (jobid serial primary key, jobname text unique, schedule text, command text, database text, active bool default true);
  create table cron.job_run_details (start_time timestamptz);
  create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
    insert into cron.job (jobname, schedule, command, database) values (n, s, c, 'thai_summit_esm')
    on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
  create function cron.schedule_in_database(n text, s text, c text, d text) returns bigint language sql as $$
    insert into cron.job (jobname, schedule, command, database) values (n, s, c, d)
    on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command, database = excluded.database returning jobid $$;
  create table net._http_response (id bigint, status_code int, error_msg text);
  create sequence net.s;
  create function net.http_get(u text) returns bigint language sql as $$ insert into net._http_response values (nextval('net.s'), case when u like '%/gw-health' then 200 end, null) returning id $$;
  create function cron.unschedule(n text) returns bool language sql as $$ delete from cron.job where jobname = n returning true $$;
  create table public.notification_settings (id int primary key, bot_token text);
  insert into public.notification_settings values (1, '123:REALTOKEN');
  select set_config('cron.database_name', 'thai_summit_esm', false);
  select set_config('cron.timezone', 'GMT', false);
`);

ok(await fails(db.exec(load(SQL))) && (await jobs()).length === 0, 'ยังมี token Telegram = ปฏิเสธ ไม่ตั้งงานเลย');
await db.exec(`update public.notification_settings set bot_token = null`);
ok(await fails(db.exec(load(SQL, { dbn: 'thai_summit_2' }))), 'รันที่ฐาน DR = ปฏิเสธ');
ok(await fails(db.exec(load(SQL, { m: 'https://ewhdfqwfwofivojtsizn.supabase.co/functions/v1' }))), 'main_fn ชี้ Supabase = ปฏิเสธ');
ok(await fails(db.exec(load(SQL, { d: 'https://eyhclzkifitbhbljgoav.supabase.co/functions/v1' }))), 'dr_fn ชี้ Supabase = ปฏิเสธ');
ok(await fails(db.exec(load(SQL, { m: 'https://esm-gateway-x.apps.example' }))), 'ที่อยู่ไม่ลงท้าย /functions/v1 = ปฏิเสธ');
ok(await fails(db.exec(load(SQL, { d: MAIN }))), 'main_fn = dr_fn = ปฏิเสธ');
await db.exec(`select set_config('cron.timezone', 'Asia/Bangkok', false)`);
ok(await fails(db.exec(load(SQL))), 'cron.timezone ไม่ใช่ UTC = ปฏิเสธ (ตารางเขียนเป็น UTC)');
await db.exec(`select set_config('cron.timezone', 'GMT', false)`);
await db.exec(`select set_config('cron.database_name', 'postgres', false)`);
ok(await fails(db.exec(load(SQL))), 'pg_cron อยู่คนละฐาน = ปฏิเสธ');
await db.exec(`select set_config('cron.database_name', 'thai_summit_esm', false)`);
ok((await jobs()).length === 0, 'ด่านทุกตัวหยุดก่อนตั้งงาน (ยังว่าง)');

const res = await db.exec(load(SQL));
let J = await jobs();
const summary = res.find(x => x.fields?.[0]?.name?.startsWith('รันในฐาน Main')).rows[0];
const probe = res.at(-1).rows;
ok(probe.length === 2 && probe.every(p => p['สถานะ (ต้อง 200)'] === 200), 'ทดสอบทาง gw-health ทั้ง 2 ประตู ' + JSON.stringify(probe));
ok(J.length === 29, `ตั้ง 29 งาน (${J.length}) · ${JSON.stringify(summary)}`);
ok(Object.values(summary).join(',') === '26,3,14,0,29', 'ตารางผลตรงตัวเลขที่หัวคอลัมน์บอก');
ok(!J.some(j => j.jobname === 'deploy-tick'), 'ไม่มี deploy-tick (ห้าม INET สั่ง deploy Render)');
ok(!J.some(j => /supabase\.(co|com)|Bearer|eyJ/.test(j.command)), 'ไม่มี URL Supabase / JWT ติดมา');
const http = J.filter(j => /net\.http_post/.test(j.command));
ok(http.filter(j => j.command.includes(MAIN + '/')).length === 4 && http.filter(j => j.command.includes(DR + '/')).length === 10,
  'HTTP: Main 4 ตัวชี้ main_fn · DR 10 ตัวชี้ dr_fn');
ok(J.filter(j => j.database === 'thai_summit_2').every(j => !/net\./.test(j.command)), 'งานที่รันในฐาน DR ไม่เรียก pg_net (DR ไม่มี)');
ok(J.find(j => j.jobname === 'dr-store-gap-shift-scan').command.includes(`'{"only":["F"]}'`), 'body ของงานพิเศษคงเดิม');

await db.exec(load(SQL));
ok((await jobs()).length === 29, 'รันซ้ำ = ยัง 29 (แทนที่ ไม่ซ้อน)');

await db.exec(`select cron.schedule('other-job', '* * * * *', 'select 1')`);
await db.exec(load(RB));
J = await jobs();
ok(J.length === 1 && J[0].jobname === 'other-job', 'rollback ถอด 29 งาน · ไม่แตะงานอื่น');
await db.exec(load(RB));
ok((await jobs()).length === 1, 'rollback รันซ้ำได้');
ok(await fails(db.exec(load(RB, { dbn: 'thai_summit_2' }))), 'rollback ที่ฐาน DR = ปฏิเสธ');
