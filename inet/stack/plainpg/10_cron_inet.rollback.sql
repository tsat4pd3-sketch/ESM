-- ══ ย้อน 10_cron_inet.sql — ถอดเฉพาะงาน HTTP 14 ตัวที่ไฟล์นั้นเติม (รันที่ฐาน postgres) · รันซ้ำได้ ══
-- ไม่แตะงาน SQL 15 ตัวที่ INET ตั้งไว้เอง · token Telegram ที่ล้างไปแล้ว ไม่คืน (ตั้งใจ)
-- ถอดด้วย jobid (งานเป็นของผู้ใช้ postgres — ถอดด้วยชื่อจะหาเฉพาะงานของผู้ใช้ที่ต่ออยู่)
\set ON_ERROR_STOP on
do $$
declare r record; k int := 0;
begin
  if current_setting('cron.database_name', true) is distinct from current_database() then
    raise exception 'รันที่ฐานที่ติดตั้ง pg_cron เท่านั้น — ตอนนี้ %', current_database();
  end if;
  for r in
    select jobid from cron.job where jobname = any (array[
      'esm-daily-4m-summary','esm-mtn-daily-summary','esm-qa-fme-scan','esm-sync-station-output',
      'ts2-downtime-open-scan','ts2-downtime-qa-hold-scan','ts2-kanban-round-scan','ts2-mtn-pr-weekly','ts2-pm-daily-scan',
      'ts2-pm-plan-reminder','ts2-shipping-phase-scan','ts2-spc-equip-scan','ts2-store-daily-scan','ts2-store-gap-shift-scan'])
  loop
    perform cron.unschedule(r.jobid); k := k + 1;
  end loop;
  raise notice 'ถอดแล้ว % งาน', k;
end $$;
select count(*) as "งาน cron ที่เหลือ (ปกติ 15)" from cron.job;
