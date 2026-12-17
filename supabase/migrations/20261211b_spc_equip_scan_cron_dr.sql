-- DR (eyhclzkifitbhbljgoav · ชื่อในจอ Supabase "Product DB") · 2026-12-11 · คำสั่ง user "ทำแจ้งเตือน SPC หลุดการควบคุมด้วย"
-- cron เรียก edge `spc-equip-scan` วันละครั้ง 08:35 ไทย (01:35 UTC) — สรุป SPC อุปกรณ์หลุดการควบคุมของวันทำงานเมื่อวาน
-- กันซ้ำในตัว (pm_daily_alerts color 'spc' + แถวปิดรอบ '__spc_scan__') ⇒ เรียกซ้ำได้ไม่ส่งซ้ำ
-- ↩️ rollback: select cron.unschedule('spc-equip-scan');
select cron.unschedule('spc-equip-scan') where exists (select 1 from cron.job where jobname = 'spc-equip-scan');
select cron.schedule('spc-equip-scan', '35 1 * * *', $$
  select net.http_post(
    url     := 'https://eyhclzkifitbhbljgoav.supabase.co/functions/v1/spc-equip-scan',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body    := '{}'::jsonb
  );
$$);

-- ตรวจผล:
-- select jobname, schedule from cron.job where jobname = 'spc-equip-scan';
