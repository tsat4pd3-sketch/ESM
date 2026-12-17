-- ══ ย้อน 10_cron_inet.sql — ถอดงาน cron ทั้ง 29 ตัวที่ไฟล์นั้นตั้ง (ฐาน thai_summit_esm) · รันซ้ำได้ ══
-- ไม่แตะงาน cron อื่นที่ไม่ได้มาจากไฟล์นั้น · token Telegram ที่ล้างไปแล้ว ไม่คืน (ตั้งใจ)
\set ON_ERROR_STOP on
do $$
declare n text; k int := 0;
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'รันที่ thai_summit_esm เท่านั้น — ตอนนี้ %', current_database();
  end if;
  foreach n in array array[
    'daily-skill-farm','home-position-missing-scan','lpa-mgmt-scan-day','lpa-mgmt-scan-night','lpa-missed-scan',
    'purge-audit-log','purge-notifications','shift-schedule-gap-scan','skill-exp-rebuild','weekly-skill-update',
    'wf-bound-scan','purge-cron-logs','daily-4m-summary','mtn-daily-summary','qa-fme-scan','sync-station-output',
    'dr-audit-log-sweep','dr-pm-refresh-plans','dr-purge-audit-log',
    'dr-downtime-open-scan','dr-downtime-qa-hold-scan','dr-kanban-round-scan','dr-mtn-pr-weekly','dr-pm-daily-scan',
    'dr-pm-plan-reminder','dr-shipping-phase-scan','dr-spc-equip-scan','dr-store-daily-scan','dr-store-gap-shift-scan'
  ] loop
    if exists (select 1 from cron.job where jobname = n) then perform cron.unschedule(n); k := k + 1; end if;
  end loop;
  raise notice 'ถอดแล้ว % งาน', k;
end $$;
select count(*) as "งาน cron ที่เหลือ" from cron.job;
