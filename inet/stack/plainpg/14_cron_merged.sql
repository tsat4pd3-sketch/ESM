-- ══ ย้ายงาน cron SQL ฝั่ง DR (ts2-*) จากฐาน thai_summit_2 เข้าฐานรวม thai_summit_esm — รันที่ฐาน postgres · 23/12/2026 ══
-- เหตุ: รวมฐาน DR เข้า thai_summit_esm แล้ว (22/12) แต่งาน SQL 3 ตัวที่ INET ตั้งไว้ยังสั่งรันใน thai_summit_2
--   (ฐานสำรองที่เก็บไว้เป็นทางถอย) ⇒ ฐานรวมไม่ได้ refresh แผน PM / ไม่ได้ย้าย audit เก่า · ฐานสำรองโดนเขียนต่อเรื่อยๆ
-- ทำ (ด้วย cron.alter_job ตาม jobid — คงชื่อ/ตารางเวลา/คำสั่ง/ประวัติการรันเดิม):
--   · ts2-audit-log-sweep   → รันใน thai_summit_esm (สถานะเปิด/ปิดเดิม)
--   · ts2-pm-refresh-plans  → รันใน thai_summit_esm (สถานะเปิด/ปิดเดิม)
--   · ts2-purge-audit-log   → รันใน thai_summit_esm แต่ **ปิด** ถ้ามีงานลบ audit_log ที่เปิดอยู่แล้วในฐานรวม
--                             (esm-purge-audit-log คำสั่งเดียวกัน · audit_log เป็นตารางเดียวกันแล้ว = ซ้ำ)
-- ไม่แตะ: งาน esm-* · งาน HTTP 14 ตัว (ts2-* ฝั่ง HTTP ยิงประตู DR ซึ่งชี้บริการชุด Main แล้ว — esm-stack.yaml) · purge-cron-logs
-- ก่อนไฟล์นี้: 14_cron_merged_check.sql (ฐาน thai_summit_esm) — Job 13 รันให้ตามลำดับ
-- รันซ้ำได้ · ย้อน = 14_cron_merged.rollback.sql · 🔴 ห้ามรันกับ Supabase · 📄 docs/modules/inet-migration.md §16 · tests/test-cron-merged.mjs
\set ON_ERROR_STOP on

do $$
declare
  cron_db text := current_setting('cron.database_name', true);
  other text; dup text; purge_dup boolean; r record; n int := 0;
begin
  if cron_db is distinct from current_database() then
    raise exception 'ไฟล์นี้รันที่ฐานที่ติดตั้ง pg_cron (%) — ตอนนี้ต่ออยู่ที่ %', coalesce(cron_db, '?'), current_database();
  end if;
  if not exists (select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace s on s.oid = p.pronamespace
                  where s.nspname = 'cron' and p.proname = 'alter_job' and 'database' = any (p.proargnames)) then
    raise exception 'pg_cron รุ่นนี้ไม่มี cron.alter_job(database := …) (ต้อง 1.5 ขึ้นไป) — หยุดก่อนแตะงาน';
  end if;
  -- งานอื่นที่ยังรันใน thai_summit_2 (นอกจาก 3 ตัวที่รู้จัก) = ไม่รู้ว่าทำอะไร ⇒ หยุดให้คนดู
  select string_agg(coalesce(jobname, jobid::text), ', ') into other
    from cron.job
   where database = 'thai_summit_2'
     and coalesce(jobname, '') <> all (array['ts2-audit-log-sweep', 'ts2-pm-refresh-plans', 'ts2-purge-audit-log']);
  if other is not null then
    raise exception 'มีงานอื่นรันใน thai_summit_2: % — ดูก่อนว่าต้องย้ายด้วยไหม', other;
  end if;
  -- งานอื่นในฐานรวมเรียกฟังก์ชันเดียวกันอยู่แล้ว = ย้ายมาจะรันซ้ำ
  select string_agg(jobname, ', ') into dup
    from cron.job
   where database = 'thai_summit_esm' and active
     and jobname <> all (array['ts2-audit-log-sweep', 'ts2-pm-refresh-plans'])
     and command ~ '(fn_audit_log_sweep|pm_refresh_all_plans)\s*\(';
  if dup is not null then
    raise exception 'ฐานรวมมีงานเรียก fn_audit_log_sweep / pm_refresh_all_plans อยู่แล้ว: % — ย้ายมาจะรันซ้ำ', dup;
  end if;
  purge_dup := exists (select 1 from cron.job
                        where database = 'thai_summit_esm' and active and jobname <> 'ts2-purge-audit-log'
                          and command ~* 'delete\s+from\s+public\.audit_log');

  for r in select jobid, jobname from cron.job
            where jobname in ('ts2-audit-log-sweep', 'ts2-pm-refresh-plans', 'ts2-purge-audit-log') loop
    if r.jobname = 'ts2-purge-audit-log' and purge_dup then
      perform cron.alter_job(r.jobid, database := 'thai_summit_esm', active := false);
    else
      perform cron.alter_job(r.jobid, database := 'thai_summit_esm');
    end if;
    n := n + 1;
  end loop;
  raise notice 'ย้ายแล้ว % งาน · งานลบ audit ซ้ำ = %', n, case when purge_dup then 'ปิดแล้ว' else 'ไม่ซ้ำ (เปิดไว้)' end;
end $$;

-- ── ผล ──
select count(*) filter (where database = 'thai_summit_2')                                        as "ยังชี้ thai_summit_2 (ต้อง 0)",
       count(*) filter (where jobname in ('ts2-audit-log-sweep', 'ts2-pm-refresh-plans')
                          and database = 'thai_summit_esm')                                      as "ย้ายแล้ว sweep+pm (ต้อง 2)",
       count(*) filter (where database = 'thai_summit_esm' and active
                          and command ~* 'delete\s+from\s+public\.audit_log')                    as "งานลบ audit ที่เปิด (ต้อง 1)",
       count(*)                                                                                  as "รวม (ไม่เปลี่ยน)"
  from cron.job;
select jobname, schedule, database, username, active from cron.job where jobname like 'ts2-%' and command !~ 'net\.http_post' order by jobname;
