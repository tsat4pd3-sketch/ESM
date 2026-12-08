-- ⏰ cron รายสัปดาห์ของ edge `mtn-pr-weekly` — DR project "Product DB" (eyhclzkifitbhbljgoav)
--    **apply แล้ว 08/12**
--
-- จันทร์ 08:30 ไทย = 01:30 UTC (`30 1 * * 1`) — ต้นสัปดาห์ ก่อนประชุมเช้า
--   เลือกวันจันทร์เพราะเป็น "ของที่ต้องไปตามทั้งสัปดาห์" ไม่ใช่งานเร่งรายวัน
--   (สรุปเช้ารายวันของ MO มีอยู่แล้วที่ `mtn-daily-summary` — คนละเรื่อง ห้ามยัดรวม)
--
-- เรื่องที่ส่ง = `mtn_pr_stuck_weekly` (ทะเบียนฝั่ง Main · migration 20261208_mtn_pr_weekly_main.sql)
-- ไม่มีใบค้าง = edge ตอบ {"stuck":0,"sent":false} และไม่สร้างกระดิ่งเลย
--
-- ย้อนกลับ: select cron.unschedule('mtn-pr-weekly');

select cron.unschedule('mtn-pr-weekly') where exists (select 1 from cron.job where jobname = 'mtn-pr-weekly');
select cron.schedule('mtn-pr-weekly', '30 1 * * 1', $cron$
  select net.http_post(
    url := 'https://eyhclzkifitbhbljgoav.supabase.co/functions/v1/mtn-pr-weekly',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV5aGNsemtpZml0YmhibGpnb2F2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODExMDQsImV4cCI6MjA5MjQ1NzEwNH0.fHTA70fQ8yAvQuwAeM9HQ_UQjMdR3FUkxu_klvXs-h4',
      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV5aGNsemtpZml0YmhibGpnb2F2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODExMDQsImV4cCI6MjA5MjQ1NzEwNH0.fHTA70fQ8yAvQuwAeM9HQ_UQjMdR3FUkxu_klvXs-h4'
    ),
    body := '{}'::jsonb
  );
$cron$);

-- ── คิวรีตรวจผล (รันที่ project Product DB / eyhclzkifitbhbljgoav) ──
-- select jobname, schedule, active from cron.job where jobname = 'mtn-pr-weekly';
