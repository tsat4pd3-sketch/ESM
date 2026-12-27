// เทส 14_cron_merged.sql + _check + rollback บนฐานจำลอง PGlite (23/12/2026)
// ใช้: copy ไฟล์นี้ไปโฟลเดอร์ที่มี @electric-sql/pglite แล้ว node test-cron-merged.mjs <repo>/inet/stack/plainpg
// จำลอง: cron.job ตามของจริงบน INET (15 งาน SQL + HTTP 14) · cron.alter_job แบบ pg_cron 1.6 (พารามิเตอร์ชื่อ)
//   current_database() แทนด้วยชื่อฐาน · ไฟล์ check จำลองฐานรวมด้วย schema archive/public
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const SQL = readFileSync(join(dir, '14_cron_merged.sql'), 'utf8');
const CHK = readFileSync(join(dir, '14_cron_merged_check.sql'), 'utf8');
const RB = readFileSync(join(dir, '14_cron_merged.rollback.sql'), 'utf8');
const ok = (c, m) => { console.log((c ? '✅ ' : '❌ ') + m); if (!c) process.exitCode = 1; };
const strip = (s) => s.replace(/^\\set .*$/m, '');
const load = (s, dbn = 'postgres') => strip(s).replaceAll('current_database()', `'${dbn}'`);

const SQLJOBS = [
  ['esm-daily-skill-farm', '20 1 * * *', 'select public.fn_daily_skill_farm();', 'thai_summit_esm', true],
  ['esm-lpa-missed-scan', '40 1 * * *', 'select public.fn_lpa_missed_scan();', 'thai_summit_esm', false],
  ['esm-purge-audit-log', '30 17 * * *', "delete from public.audit_log where changed_at < now() - interval '6 months'", 'thai_summit_esm', true],
  ['purge-cron-logs', '0 18 * * *', "delete from cron.job_run_details where start_time < now() - interval '7 days'", 'postgres', true],
  ['ts2-audit-log-sweep', '0 21 * * *', 'select public.fn_audit_log_sweep(20000);', 'thai_summit_2', true],
  ['ts2-pm-refresh-plans', '5 1 * * *', 'select public.pm_refresh_all_plans();', 'thai_summit_2', true],
  ['ts2-purge-audit-log', '30 17 * * *', "delete from public.audit_log where changed_at < now() - interval '6 months'", 'thai_summit_2', true],
  ['ts2-pm-daily-scan', '*/10 * * * *', "select net.http_post(url := 'https://esm-gateway-dr-x/functions/v1/pm-daily-scan');", 'thai_summit_esm', true],
  ['esm-qa-fme-scan', '*/5 * * * *', "select net.http_post(url := 'https://esm-gateway-x/functions/v1/qa-fme-scan');", 'thai_summit_esm', true],
];

async function fresh() {
  const db = new PGlite();
  await db.exec(`
    create schema cron;
    create table cron.job (jobid serial primary key, jobname text, schedule text, command text, database text,
      username text default 'postgres', active bool default true, unique (jobname, username));
    create function cron.alter_job(job_id bigint, schedule text default null, command text default null,
      database text default null, username text default null, active boolean default null) returns void language sql as $$
      update cron.job set schedule = coalesce(alter_job.schedule, job.schedule), command = coalesce(alter_job.command, job.command),
        database = coalesce(alter_job.database, job.database), username = coalesce(alter_job.username, job.username),
        active = coalesce(alter_job.active, job.active) where jobid = job_id $$;
    select set_config('cron.database_name', 'postgres', false);
  `);
  for (const [n, s, c, d, a] of SQLJOBS) {
    await db.query(`insert into cron.job (jobname, schedule, command, database, active) values ($1,$2,$3,$4,$5)`, [n, s, c, d, a]);
  }
  return db;
}
const jobs = async (db) => (await db.query('select jobid, jobname, schedule, command, database, username, active from cron.job order by jobname')).rows;
const fails = (db, p) => p.then(() => false, async () => { await db.exec('rollback').catch(() => {}); return true; });
const by = (J, n) => J.find(j => j.jobname === n);

// ── ไฟล์ check (ฐานรวม) ──
{
  const db = new PGlite();
  ok(await fails(db, db.exec(load(CHK, 'thai_summit_esm'))), 'check: ยังไม่รวมฐาน (ไม่มี dr_merge_log) = ปฏิเสธ');
  await db.exec(`create schema archive; create table archive.dr_merge_log (kind text, ident text, info text);`);
  ok(await fails(db, db.exec(load(CHK, 'thai_summit_esm'))), 'check: ฐานรวมไม่มีฟังก์ชัน/ตารางที่งานเรียก = ปฏิเสธ');
  await db.exec(`
    create table public.pm_plans (checklist_id int, is_active bool); insert into public.pm_plans values (1,true),(2,false);
    create table public.audit_log_retention (table_name text); insert into public.audit_log_retention values ('x');
    create table archive.audit_log_aged (id bigint);
    create function public.fn_audit_log_sweep(p_batch integer default 10000) returns int language sql as 'select 0';
  `);
  ok(await fails(db, db.exec(load(CHK, 'thai_summit_esm'))), 'check: ขาด pm_refresh_all_plans() ตัวเดียว = ปฏิเสธ');
  await db.exec(`create function public.pm_refresh_all_plans() returns void language sql as 'select'`);
  ok(await fails(db, db.exec(load(CHK, 'thai_summit_2'))), 'check: รันที่ thai_summit_2 = ปฏิเสธ');
  const r = (await db.exec(load(CHK, 'thai_summit_esm'))).at(-1).rows[0];
  ok(r['แผน PM ที่เปิด'] === 1 || r['แผน PM ที่เปิด'] === 1n, 'check: ครบ = ผ่าน ' + JSON.stringify(r, (k, v) => typeof v === 'bigint' ? Number(v) : v));
}

// ── ไฟล์หลัก (ฐาน postgres) ──
{
  const db = await fresh();
  const before = await jobs(db);
  ok(await fails(db, db.exec(load(SQL, 'thai_summit_esm'))), 'รันที่ฐานที่ไม่มี pg_cron = ปฏิเสธ');
  await db.exec(`insert into cron.job (jobname, schedule, command, database) values ('mystery', '* * * * *', 'select 1', 'thai_summit_2')`);
  ok(await fails(db, db.exec(load(SQL))), 'มีงานอื่น (ไม่รู้จัก) รันใน thai_summit_2 = ปฏิเสธ');
  await db.exec(`delete from cron.job where jobname = 'mystery'`);
  await db.exec(`insert into cron.job (jobname, schedule, command, database) values ('dup', '0 3 * * *', 'select public.pm_refresh_all_plans();', 'thai_summit_esm')`);
  ok(await fails(db, db.exec(load(SQL))), 'ฐานรวมมีงาน pm_refresh_all_plans อยู่แล้ว = ปฏิเสธ (กันรันซ้ำ)');
  await db.exec(`delete from cron.job where jobname = 'dup'`);
  ok(JSON.stringify(await jobs(db)) === JSON.stringify(before), 'ด่านทุกตัวหยุดก่อนแตะ cron.job');

  const res = await db.exec(load(SQL));
  const J = await jobs(db);
  const sum = res.find(x => x.fields?.[0]?.name?.startsWith('ยังชี้')).rows[0];
  ok(Object.values(sum).map(Number).join(',') === `0,2,1,${before.length}`, 'ตารางผลตรงหัวคอลัมน์ ' + JSON.stringify(sum, (k, v) => typeof v === 'bigint' ? Number(v) : v));
  ok(by(J, 'ts2-audit-log-sweep').database === 'thai_summit_esm' && by(J, 'ts2-audit-log-sweep').active, 'sweep ย้ายเข้าฐานรวม เปิดอยู่');
  ok(by(J, 'ts2-pm-refresh-plans').database === 'thai_summit_esm' && by(J, 'ts2-pm-refresh-plans').active, 'pm-refresh ย้ายเข้าฐานรวม เปิดอยู่');
  ok(by(J, 'ts2-purge-audit-log').database === 'thai_summit_esm' && !by(J, 'ts2-purge-audit-log').active, 'ลบ audit ของ DR ซ้ำกับ esm-purge-audit-log ⇒ ปิด');
  const same = (n) => JSON.stringify(by(J, n)) === JSON.stringify(by(before, n));
  ok(['esm-daily-skill-farm', 'esm-lpa-missed-scan', 'esm-purge-audit-log', 'purge-cron-logs', 'ts2-pm-daily-scan', 'esm-qa-fme-scan'].every(same),
    'งานอื่น (esm-* · HTTP · purge-cron-logs รวมที่ปิดไว้) ไม่ถูกแตะ');
  const keep = (j) => [j.jobid, j.jobname, j.schedule, j.command, j.username].join('|');
  ok(['ts2-audit-log-sweep', 'ts2-pm-refresh-plans', 'ts2-purge-audit-log'].every(n => keep(by(J, n)) === keep(by(before, n))),
    'คง jobid/ชื่อ/ตารางเวลา/คำสั่ง/ผู้ใช้เดิม (แก้แค่ฐาน)');

  await db.exec(load(SQL));
  ok(JSON.stringify(await jobs(db)) === JSON.stringify(J), 'รันซ้ำ = ผลเดิม');

  await db.exec(load(RB));
  const B = await jobs(db);
  ok(JSON.stringify(B) === JSON.stringify(before), 'rollback = กลับสภาพเดิมเป๊ะ (3 งานกลับ thai_summit_2 เปิดอยู่)');
  await db.exec(load(RB));
  ok(JSON.stringify(await jobs(db)) === JSON.stringify(before), 'rollback รันซ้ำได้');
  ok(await fails(db, db.exec(load(RB, 'thai_summit_esm'))), 'rollback ที่ฐานที่ไม่มี pg_cron = ปฏิเสธ');
}

// ── ไม่มีงานลบ audit ฝั่ง Main ⇒ ของ DR ต้องเปิดไว้ (ไม่งั้นไม่มีใครลบ) ──
{
  const db = await fresh();
  await db.exec(`update cron.job set active = false where jobname = 'esm-purge-audit-log'`);
  await db.exec(load(SQL));
  const J = await jobs(db);
  ok(by(J, 'ts2-purge-audit-log').database === 'thai_summit_esm' && by(J, 'ts2-purge-audit-log').active, 'ฐานรวมไม่มีงานลบ audit ที่เปิด ⇒ ของ DR ย้ายมาแล้วเปิดไว้');
}

// ── pg_cron รุ่นเก่า (alter_job ไม่มี database) ──
{
  const db = await fresh();
  await db.exec(`drop function cron.alter_job(bigint, text, text, text, text, boolean);
    create function cron.alter_job(job_id bigint, schedule text default null, command text default null) returns void language sql as 'select'`);
  const before = await jobs(db);
  ok(await fails(db, db.exec(load(SQL))), 'pg_cron ไม่มี alter_job(database) = ปฏิเสธ');
  ok(JSON.stringify(await jobs(db)) === JSON.stringify(before), '…และไม่แตะงาน');
}
