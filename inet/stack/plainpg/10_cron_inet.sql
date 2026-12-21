-- ══ เติมงาน cron ฝั่ง HTTP 14 ตัวบน INET — รันที่ฐาน postgres (ฐานที่ติดตั้ง pg_cron) ══
-- (เขียนใหม่ 17/12/2026 หลังตรวจของจริงบน INET ด้วย Job อ่านอย่างเดียว)
--
-- ของจริงบน INET (17/12):
--   · pg_cron อยู่ฐาน `postgres` (cron.database_name = postgres) · pg_net อยู่ `thai_summit_esm` (pg_net.database_name)
--   · INET ตั้งงาน SQL ล้วนไว้แล้ว 15 งาน (esm-* 11 · ts2-* 3 · purge-cron-logs) ตารางเวลา/คำสั่งตรง cloud ·
--     รันสำเร็จทุกรอบตั้งแต่ 10/12 · ปิดไว้ 5 งาน (สแกน LPA 3 · สแกนกะว่าง · สแกนตำแหน่งประจำ)
--   ⇒ ไฟล์นี้ **ไม่ตั้งงาน SQL ซ้ำ** (ตั้งซ้ำ = ฟาร์ม EXP บวก 2 รอบ/วัน) และ **ไม่แตะ 15 งานนั้นเลย** (รวม active)
--   ⇒ เติมแค่งานที่ยิงฟังก์ชันผ่าน HTTP 14 ตัว (cloud มี · INET ยังไม่มี) ตั้งชื่อตามแบบของ INET: esm-* = Main · ts2-* = DR
--
-- วิธี: งานตั้งที่ฐาน postgres แต่สั่งไปรันใน thai_summit_esm (cron.schedule_in_database) เพราะ net.http_post อยู่ฐานนั้น
--   งานของ DR ยิงจาก thai_summit_esm ไปที่ dr_fn (DR ไม่มี pg_net) · รันในนามผู้ใช้ postgres เหมือน 15 งานเดิม
--   (ผู้ใช้อื่นต้องใช้รหัสผ่านตอน pg_cron ต่อเข้าฐาน = ล้มเงียบทุกรอบ)
-- ไม่แนบ JWT: ฟังก์ชันสแกน/สรุปไม่ตรวจ JWT และใช้ service role ข้างในเอง
-- ❌ ไม่เอา `deploy-tick` (DR บน cloud) = ยิง GitHub ให้ deploy Render — ห้ามให้ INET สั่ง
--
-- ใช้: psql -d postgres -v main_fn=https://esm-gateway-<project>.apps…/functions/v1 -v dr_fn=https://esm-gateway-dr-<project>.apps…/functions/v1 -f 10_cron_inet.sql
-- ก่อนไฟล์นี้: 20261210f (ล้าง token Telegram) + 10_cron_inet_check.sql (ฐาน thai_summit_esm) — Job 10 รันให้ตามลำดับ
-- รันซ้ำได้ (ชื่อเดิม = แทนที่) · ย้อน = 10_cron_inet.rollback.sql (ถอดเฉพาะ 14 งานนี้)
-- 🔴 ห้ามรันกับ Supabase · 📄 docs/modules/inet-migration.md §12.2 · tests/test-cron.mjs

\set ON_ERROR_STOP on

select set_config('esm.main_fn', :'main_fn', false), set_config('esm.dr_fn', :'dr_fn', false);

-- ── ด่าน ──
do $$
declare
  m text := current_setting('esm.main_fn');
  d text := current_setting('esm.dr_fn');
  tz text := coalesce(current_setting('cron.timezone', true), 'GMT');
  cron_db text := current_setting('cron.database_name', true);
  net_db text := current_setting('pg_net.database_name', true);
  dup text;
begin
  if cron_db is distinct from current_database() then
    raise exception 'ไฟล์นี้รันที่ฐานที่ติดตั้ง pg_cron (%) — ตอนนี้ต่ออยู่ที่ %', coalesce(cron_db, '?'), current_database();
  end if;
  if net_db is distinct from 'thai_summit_esm' then
    raise exception 'pg_net ทำงานที่ฐาน % ไม่ใช่ thai_summit_esm — งาน HTTP จะเข้าคิวแต่ไม่มีใครยิง', coalesce(net_db, '?');
  end if;
  if m !~ '^https?://[^ ]+/functions/v1$' or d !~ '^https?://[^ ]+/functions/v1$' then
    raise exception 'main_fn / dr_fn ต้องลงท้าย /functions/v1 (ได้ % · %)', m, d;
  end if;
  if m ~* 'supabase\.(co|com)' or d ~* 'supabase\.(co|com)' then
    raise exception 'ที่อยู่ชี้ Supabase ระบบจริง — หยุด';
  end if;
  if m = d then raise exception 'main_fn กับ dr_fn ต้องคนละที่ (ฟังก์ชัน DR อ่าน SUPABASE_URL ของ DR)'; end if;
  if tz not in ('GMT', 'UTC', 'Etc/UTC', 'Etc/GMT') then
    raise exception 'cron.timezone = % — ตารางเวลาเขียนเป็น UTC', tz;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'postgres') then
    raise exception 'ไม่มีผู้ใช้ postgres ให้ pg_cron รันงานในนาม';
  end if;
  -- งานอื่นที่ยิงฟังก์ชันอยู่แล้ว (ชื่อไม่ตรงของเรา) = ตั้งเพิ่มอาจยิงซ้ำ ⇒ หยุดให้คนดูก่อน
  select string_agg(jobname, ', ') into dup
    from cron.job
   where command ~ '/functions/v1/'
     and jobname <> all (array[
       'esm-daily-4m-summary','esm-mtn-daily-summary','esm-qa-fme-scan','esm-sync-station-output',
       'ts2-downtime-open-scan','ts2-downtime-qa-hold-scan','ts2-kanban-round-scan','ts2-mtn-pr-weekly','ts2-pm-daily-scan',
       'ts2-pm-plan-reminder','ts2-shipping-phase-scan','ts2-spc-equip-scan','ts2-store-daily-scan','ts2-store-gap-shift-scan']);
  if dup is not null then
    raise exception 'มีงานอื่นยิงฟังก์ชันอยู่แล้ว: % — ตั้งเพิ่มอาจยิงซ้ำ · ดูก่อนว่าจะใช้ตัวไหน', dup;
  end if;
end $$;

-- ── HTTP 14 งาน (รันใน thai_summit_esm ในนาม postgres) ──
select cron.schedule_in_database(j.name, j.sched, format(
  $f$select net.http_post(url := %L, headers := '{"Content-Type":"application/json"}'::jsonb, body := %L::jsonb);$f$,
  case j.side when 'main' then current_setting('esm.main_fn') else current_setting('esm.dr_fn') end || '/' || j.fn, j.body),
  'thai_summit_esm', 'postgres')
from (values
  -- ฝั่ง Main → main_fn
  ('esm-daily-4m-summary',      '0 1 * * *',    'main', 'daily-4m-summary',      '{"scheduled":true}'),
  ('esm-mtn-daily-summary',     '0 2 * * *',    'main', 'mtn-daily-summary',     '{}'),
  ('esm-qa-fme-scan',           '*/5 * * * *',  'main', 'qa-fme-scan',           '{}'),
  ('esm-sync-station-output',   '10 1 * * *',   'main', 'sync-station-output',   '{"days":3}'),
  -- ฝั่ง DR → dr_fn
  ('ts2-downtime-open-scan',    '*/5 * * * *',  'dr',   'downtime-open-scan',    '{}'),
  ('ts2-downtime-qa-hold-scan', '*/5 * * * *',  'dr',   'downtime-qa-hold-scan', '{}'),
  ('ts2-kanban-round-scan',     '*/10 * * * *', 'dr',   'kanban-round-scan',     '{}'),
  ('ts2-mtn-pr-weekly',         '30 1 * * 1',   'dr',   'mtn-pr-weekly',         '{}'),
  ('ts2-pm-daily-scan',         '*/10 * * * *', 'dr',   'pm-daily-scan',         '{}'),
  ('ts2-pm-plan-reminder',      '0 1 * * *',    'dr',   'pm-plan-reminder',      '{}'),
  ('ts2-shipping-phase-scan',   '*/10 * * * *', 'dr',   'shipping-phase-scan',   '{}'),
  ('ts2-spc-equip-scan',        '35 1 * * *',   'dr',   'spc-equip-scan',        '{}'),
  ('ts2-store-daily-scan',      '50 0 * * *',   'dr',   'store-daily-scan',      '{}'),
  ('ts2-store-gap-shift-scan',  '50 12 * * *',  'dr',   'store-daily-scan',      '{"only":["F"]}')
) as j(name, sched, side, fn, body);

-- ── ผล ──
select count(*) filter (where command ~ 'net\.http_post')                          as "ยิง HTTP (ต้อง 14)",
       count(*) filter (where command ~ 'net\.http_post' and database = 'thai_summit_esm'
                          and username = 'postgres' and active)                    as "HTTP พร้อมรัน (ต้อง 14)",
       count(*) filter (where command ~* 'supabase\.(co|com)|Bearer|eyJ')          as "ชี้ Supabase/JWT (ต้อง 0)",
       count(*) filter (where command !~ 'net\.http_post')                         as "งาน SQL ของ INET (เดิม 15)",
       count(*)                                                                    as "รวม (ปกติ 29)"
  from cron.job;
select jobname, schedule, database, username, active from cron.job order by database, jobname;
