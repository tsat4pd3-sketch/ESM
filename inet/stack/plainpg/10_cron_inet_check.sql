-- ══ ด่าน + ทดสอบทาง ก่อนเติมงาน cron HTTP — รันที่ฐาน thai_summit_esm (ฐานที่ pg_net ทำงาน) · อ่าน/ยิงทดสอบเท่านั้น ══
-- (17/12/2026) คู่กับ 10_cron_inet.sql ที่รันที่ฐาน postgres — แยกไฟล์เพราะ pg_cron กับ pg_net อยู่คนละฐานบน INET
-- ใช้: psql -d thai_summit_esm -v main_fn=… -v dr_fn=… -f 10_cron_inet_check.sql
-- ① token Telegram ต้องว่าง (ไม่งั้นงานสรุป/สแกนส่งเข้ากลุ่มจริงของโรงงาน) ② pg_net ต้องมี
-- ③ เครื่องฐานข้อมูลเรียกลิงก์ทั้ง 2 ถึงไหม (pg_net ยิงจาก VM ไม่ใช่จากใน OpenShift) — ไม่ถึง = ยังไปต่อได้
--    แต่งาน HTTP 14 ตัวจะล้มทุกรอบ ⇒ ส่ง error ให้ INET เปิดทาง VM → route
-- ไม่สร้างตารางถาวร ไม่แก้ข้อมูล (แถวใน net._http_response ของ pg_net ลบตัวเองตาม ttl)

\set ON_ERROR_STOP on

select set_config('esm.main_fn', :'main_fn', false), set_config('esm.dr_fn', :'dr_fn', false);

do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้รันที่ thai_summit_esm เท่านั้น — ตอนนี้ %', current_database();
  end if;
  if to_regnamespace('net') is null then raise exception 'ฐานนี้ไม่มี pg_net'; end if;
  if to_regclass('public.notification_settings') is not null
     and exists (select 1 from public.notification_settings where coalesce(bot_token, '') <> '') then
    raise exception 'ยังมี token Telegram จริงในฐาน — รัน 20261210f_grp_no_telegram_main.sql ก่อน';
  end if;
  if current_setting('esm.main_fn') ~* 'supabase\.(co|com)' or current_setting('esm.dr_fn') ~* 'supabase\.(co|com)' then
    raise exception 'ที่อยู่ชี้ Supabase ระบบจริง — หยุด';
  end if;
end $$;

drop table if exists esm_probe;
create temp table esm_probe as
select 'main' as gw, net.http_get(regexp_replace(current_setting('esm.main_fn'), '/functions/v1$', '/gw-health')) as id
union all
select 'dr', net.http_get(regexp_replace(current_setting('esm.dr_fn'), '/functions/v1$', '/gw-health'));
select pg_sleep(15);
select p.gw as "ประตู", r.status_code as "สถานะ (ต้อง 200)", left(coalesce(r.error_msg, ''), 120) as "error"
  from esm_probe p left join net._http_response r on r.id = p.id order by p.gw;
