-- ══ ตั้ง cron บน INET (ฐานสำเนา 2 ฐาน) — ลอกตารางเวลาจาก Supabase 17/12/2026 · ชี้บริการบน INET ══
-- รันที่ฐาน thai_summit_esm (ฐานที่ติดตั้ง pg_cron + pg_net) ด้วย psql · ส่งที่อยู่ 2 ตัวทาง -v:
--   psql -v main_fn=https://esm-gateway-<project>.apps…/functions/v1 -v dr_fn=https://esm-gateway-dr-<project>.apps…/functions/v1 -f 10_cron_inet.sql
-- 🔴 ห้ามรันกับ Supabase · ห้ามลอก command จาก cloud ตรงๆ (URL *.supabase.co = ยิงฟังก์ชันของระบบจริง)
-- 🔴 ก่อนรัน: ต้องล้าง token Telegram แล้ว (20261210f) — ไม่งั้นงานสรุป/สแกนส่งเข้ากลุ่ม Telegram จริงของโรงงาน
--
-- ที่มา (อ่านอย่างเดียว 17/12 · cron.job ทั้ง 2 project): Main 15 งาน · DR 15 งาน · ตั้งที่นี่ 29 งาน
--   ❌ ไม่ลอก: `deploy-tick` (DR) = ยิง GitHub ให้ deploy เว็บ Render — ห้ามให้ INET สั่ง
--   🔁 `purge-cron-logs` ตัวเดียวพอ (cron.job_run_details อยู่ฐานที่ติดตั้ง pg_cron) · `purge-audit-log` แยกรายฐาน
-- วิธี: pg_net มีแค่ thai_summit_esm ⇒ งาน HTTP ของ DR ยิงจากฐานนี้ไปที่ dr_fn · งาน SQL ของ DR = cron.schedule_in_database
-- ไม่แนบ JWT: ฟังก์ชันสแกน/สรุปทุกตัวไม่ตรวจ JWT (FUNCTIONS_VERIFY_JWT) และใช้ service role ข้างในเอง
--   (JWT ที่ cloud แนบไว้เป็นของ Supabase — บน INET ใช้ไม่ได้อยู่แล้ว)
-- รันซ้ำได้: cron.schedule ชื่อเดิม = แทนที่ของเดิม · ย้อน = 10_cron_inet.rollback.sql
-- 📄 docs/modules/inet-migration.md §12.2 · inet/stack/README.md

\set ON_ERROR_STOP on

-- ── ด่าน ──
select set_config('esm.main_fn', :'main_fn', false), set_config('esm.dr_fn', :'dr_fn', false);

do $$
declare
  m text := current_setting('esm.main_fn');
  d text := current_setting('esm.dr_fn');
  tz text := coalesce(current_setting('cron.timezone', true), 'GMT');
  cron_db text := current_setting('cron.database_name', true);
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้รันที่ thai_summit_esm เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if cron_db is distinct from current_database() then
    raise exception 'pg_cron ติดตั้งที่ฐาน % ไม่ใช่ % — ต้องรันไฟล์นี้ที่ฐานนั้น', cron_db, current_database();
  end if;
  if to_regnamespace('net') is null then raise exception 'ฐานนี้ไม่มี pg_net'; end if;
  if m !~ '^https?://[^ ]+/functions/v1$' or d !~ '^https?://[^ ]+/functions/v1$' then
    raise exception 'main_fn / dr_fn ต้องลงท้าย /functions/v1 (ได้ % · %)', m, d;
  end if;
  if m ~* 'supabase\.(co|com)' or d ~* 'supabase\.(co|com)' then
    raise exception 'ที่อยู่ชี้ Supabase ระบบจริง — หยุด';
  end if;
  if m = d then raise exception 'main_fn กับ dr_fn ต้องคนละที่ (ฟังก์ชัน DR อ่าน SUPABASE_URL ของ DR)'; end if;
  -- ตาราง cron เขียนเป็นเวลา UTC เหมือน cloud
  if tz not in ('GMT', 'UTC', 'Etc/UTC', 'Etc/GMT') then
    raise exception 'cron.timezone = % — ตารางเวลาเขียนเป็น UTC · ต้องตั้ง cron.timezone เป็น GMT/UTC ก่อน', tz;
  end if;
  if to_regclass('public.notification_settings') is not null
     and exists (select 1 from public.notification_settings where coalesce(bot_token, '') <> '') then
    raise exception 'ยังมี token Telegram จริงในฐาน — รัน 20261210f_grp_no_telegram_main.sql ก่อน (ไม่งั้นแจ้งเตือนเข้ากลุ่มจริง)';
  end if;
end $$;

-- ── งานของฐาน Main (thai_summit_esm) ──
-- SQL ล้วน (11 + ล้าง log ของ cron)
select cron.schedule('daily-skill-farm',          '20 1 * * *',   'select public.fn_daily_skill_farm();');
select cron.schedule('home-position-missing-scan','45 0 * * 1',   'select public.fn_home_position_scan();');
select cron.schedule('lpa-mgmt-scan-day',         '0 7 * * *',    $c$select public.fn_lpa_mgmt_scan('day');$c$);
select cron.schedule('lpa-mgmt-scan-night',       '0 22 * * *',   $c$select public.fn_lpa_mgmt_scan('night');$c$);
select cron.schedule('lpa-missed-scan',           '40 1 * * *',   'select public.fn_lpa_missed_scan();');
select cron.schedule('purge-audit-log',           '30 17 * * *',  $c$delete from public.audit_log where changed_at < now() - interval '6 months'$c$);
select cron.schedule('purge-notifications',       '45 17 * * *',  $c$
  with ranked as (
    select id, row_number() over (partition by user_id order by created_at desc) rn, is_read, created_at
      from public.notifications
  )
  delete from public.notifications n
   using ranked r
   where r.id = n.id and r.rn > 30
     and ((r.is_read and r.created_at < now() - interval '7 days')
       or (not r.is_read and r.created_at < now() - interval '14 days'))$c$);
select cron.schedule('shift-schedule-gap-scan',   '30 0 * * *',   'select public.fn_shift_schedule_scan();');
select cron.schedule('skill-exp-rebuild',         '25 1 * * *',   'select public.fn_skill_exp_rebuild(); select public.fn_skill_exp_apply();');
select cron.schedule('weekly-skill-update',       '5 1 * * 1',    'select public.fn_weekly_skill_update();');
select cron.schedule('wf-bound-scan',             '45 1 * * *',   'select public.wf_bound_scan(1);');
select cron.schedule('purge-cron-logs',           '0 18 * * *',   $c$delete from cron.job_run_details where start_time < now() - interval '7 days'$c$);

-- HTTP → ฟังก์ชันฝั่ง Main (4)
select cron.schedule(j.name, j.sched, format(
  $f$select net.http_post(url := %L, headers := '{"Content-Type":"application/json"}'::jsonb, body := %L::jsonb);$f$,
  current_setting('esm.main_fn') || '/' || j.fn, j.body))
from (values
  ('daily-4m-summary',    '0 1 * * *',   'daily-4m-summary',    '{"scheduled":true}'),
  ('mtn-daily-summary',   '0 2 * * *',   'mtn-daily-summary',   '{}'),
  ('qa-fme-scan',         '*/5 * * * *', 'qa-fme-scan',         '{}'),
  ('sync-station-output', '10 1 * * *',  'sync-station-output', '{"days":3}')
) as j(name, sched, fn, body);

-- ── งานของฐาน DR (thai_summit_2) ──
-- SQL ล้วน → รันในฐาน DR
select cron.schedule_in_database('dr-audit-log-sweep',  '0 21 * * *',  'select public.fn_audit_log_sweep(20000);', 'thai_summit_2');
select cron.schedule_in_database('dr-pm-refresh-plans', '5 1 * * *',   'select public.pm_refresh_all_plans();',   'thai_summit_2');
select cron.schedule_in_database('dr-purge-audit-log',  '30 17 * * *', $c$delete from public.audit_log where changed_at < now() - interval '6 months'$c$, 'thai_summit_2');

-- HTTP → ฟังก์ชันฝั่ง DR (10) · ยิงจากฐานนี้ (DR ไม่มี pg_net)
select cron.schedule(j.name, j.sched, format(
  $f$select net.http_post(url := %L, headers := '{"Content-Type":"application/json"}'::jsonb, body := %L::jsonb);$f$,
  current_setting('esm.dr_fn') || '/' || j.fn, j.body))
from (values
  ('dr-downtime-open-scan',    '*/5 * * * *',  'downtime-open-scan',    '{}'),
  ('dr-downtime-qa-hold-scan', '*/5 * * * *',  'downtime-qa-hold-scan', '{}'),
  ('dr-kanban-round-scan',     '*/10 * * * *', 'kanban-round-scan',     '{}'),
  ('dr-mtn-pr-weekly',         '30 1 * * 1',   'mtn-pr-weekly',         '{}'),
  ('dr-pm-daily-scan',         '*/10 * * * *', 'pm-daily-scan',         '{}'),
  ('dr-pm-plan-reminder',      '0 1 * * *',    'pm-plan-reminder',      '{}'),
  ('dr-shipping-phase-scan',   '*/10 * * * *', 'shipping-phase-scan',   '{}'),
  ('dr-spc-equip-scan',        '35 1 * * *',   'spc-equip-scan',        '{}'),
  ('dr-store-daily-scan',      '50 0 * * *',   'store-daily-scan',      '{}'),
  ('dr-store-gap-shift-scan',  '50 12 * * *',  'store-daily-scan',      '{"only":["F"]}')
) as j(name, sched, fn, body);

-- ── ผล ──
select count(*) filter (where database = 'thai_summit_esm') as "รันในฐาน Main (ต้อง 26)",
       count(*) filter (where database = 'thai_summit_2')   as "รันในฐาน DR (ต้อง 3)",
       count(*) filter (where command ~ 'net\.http_post')   as "ยิง HTTP (ต้อง 14)",
       count(*) filter (where command ~* 'supabase\.(co|com)') as "ชี้ Supabase (ต้อง 0)",
       count(*)                                             as "รวม (ต้อง 29)"
  from cron.job;
-- เกิน 29 = มีงานอื่นค้างอยู่ก่อน — ดูรายชื่อ
select jobname, schedule, database, active from cron.job order by database, jobname;

-- ── ทดสอบทาง: เครื่องฐานข้อมูล (pg_net ยิงจาก VM ไม่ใช่จากใน OpenShift) เรียกลิงก์ทั้ง 2 ถึงไหม ──
-- ไม่ถึง = งานยังตั้งอยู่ แต่ HTTP 14 ตัวจะล้มเงียบทุกรอบ ⇒ ต้องให้ INET เปิดทาง VM → route หรือใช้ที่อยู่อื่น
drop table if exists esm_probe;
create temp table esm_probe as
select 'main' as gw, net.http_get(regexp_replace(current_setting('esm.main_fn'), '/functions/v1$', '/gw-health')) as id
union all
select 'dr', net.http_get(regexp_replace(current_setting('esm.dr_fn'), '/functions/v1$', '/gw-health'));
select pg_sleep(15);
select p.gw as "ประตู", r.status_code as "สถานะ (ต้อง 200)", left(coalesce(r.error_msg, ''), 120) as "error"
  from esm_probe p left join net._http_response r on r.id = p.id order by p.gw;
