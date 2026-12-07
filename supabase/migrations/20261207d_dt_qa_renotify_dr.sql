-- ══ ⏰ แจ้ง QA ซ้ำเมื่อดาวไทม์ "รอ QA ปล่อย" ค้างนาน — เฟส 4 ══  2026-12-07
-- Project: DR (ชื่อในจอ Supabase = "Product DB" · eyhclzkifitbhbljgoav)
-- คำตัดสิน user 07/12: ทุก 30 นาที สูงสุด 3 ครั้ง (ครบ 30/60/90 นาทีนับจาก started_at)
-- ตัวส่ง = edge `downtime-qa-hold-scan` (ไฟล์ supabase/functions/downtime-qa-hold-scan/index.ts · deploy แล้ว)
--   → Main `send-event-notification` เรื่อง `downtime_qa_hold` (ผู้รับตามทะเบียน · ปิดเองไม่ได้)
-- คอลัมน์ใหม่: qa_renotify_count (นับครั้งที่แจ้งซ้ำ · default 0) · qa_renotified_at (ครั้งล่าสุด)
--   แถวเดิมทั้งหมด = 0 · ไม่มีแถวไหนเป็น hold (ยังไม่มีประเภทตั้ง hold) ⇒ ลงแล้วยังไม่มีอะไรถูกส่ง
-- trigger trg_dt_qa_hold ไม่แตะ 2 คอลัมน์นี้ · แถวต่อเนื่อง (ส่งต่อกะ) เริ่มนับใหม่จาก 0 ตาม started_at ของกะใหม่
--
-- ย้อนกลับ:
--   select cron.unschedule('downtime-qa-hold-scan');
--   alter table public.downtime_logs drop column if exists qa_renotify_count, drop column if exists qa_renotified_at;
--   (แล้วลบ edge function downtime-qa-hold-scan ที่หน้า Supabase › Edge Functions ได้ถ้าต้องการ)

alter table public.downtime_logs
  add column if not exists qa_renotify_count smallint not null default 0,
  add column if not exists qa_renotified_at  timestamptz;

select cron.unschedule('downtime-qa-hold-scan') where exists (select 1 from cron.job where jobname = 'downtime-qa-hold-scan');
select cron.schedule('downtime-qa-hold-scan', '*/5 * * * *', $cron$
  select net.http_post(
    url := 'https://eyhclzkifitbhbljgoav.supabase.co/functions/v1/downtime-qa-hold-scan',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV5aGNsemtpZml0YmhibGpnb2F2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODExMDQsImV4cCI6MjA5MjQ1NzEwNH0.fHTA70fQ8yAvQuwAeM9HQ_UQjMdR3FUkxu_klvXs-h4',
      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV5aGNsemtpZml0YmhibGpnb2F2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODExMDQsImV4cCI6MjA5MjQ1NzEwNH0.fHTA70fQ8yAvQuwAeM9HQ_UQjMdR3FUkxu_klvXs-h4'
    ),
    body := '{}'::jsonb
  );
$cron$);

-- ตรวจหลังรัน:
--   select jobname, schedule, active from cron.job where jobname = 'downtime-qa-hold-scan';
--   select count(*) from public.downtime_logs where qa_renotify_count <> 0;   -- ต้อง = 0
