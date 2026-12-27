-- ══ ย้อน 14_cron_merged.sql — คืนงาน SQL ts2-* 3 ตัวไปรันใน thai_summit_2 แบบเปิดทั้ง 3 (รันที่ฐาน postgres) · รันซ้ำได้ ══
-- สถานะเดิมก่อนย้าย (ตรวจบน INET 17/12 + รายงานรวมฐาน 22/12): ทั้ง 3 ตัวรันใน thai_summit_2 และเปิดอยู่
-- ใช้คู่กับถอยการรวมฐาน (Job 12 ACTION=undo) — ถอยการรวมฐานแต่ไม่ย้อนไฟล์นี้ = แผน PM/audit ของ DR ไม่ถูกดูแล
\set ON_ERROR_STOP on
do $$
declare r record; n int := 0;
begin
  if current_setting('cron.database_name', true) is distinct from current_database() then
    raise exception 'รันที่ฐานที่ติดตั้ง pg_cron เท่านั้น — ตอนนี้ %', current_database();
  end if;
  for r in select jobid from cron.job
            where jobname in ('ts2-audit-log-sweep', 'ts2-pm-refresh-plans', 'ts2-purge-audit-log') loop
    perform cron.alter_job(r.jobid, database := 'thai_summit_2', active := true); n := n + 1;
  end loop;
  raise notice 'คืนแล้ว % งาน', n;
end $$;
select jobname, schedule, database, username, active from cron.job where jobname like 'ts2-%' and command !~ 'net\.http_post' order by jobname;
