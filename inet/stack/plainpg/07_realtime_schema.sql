-- ══ ⑦ จอสด (realtime) — schema `realtime` ที่ตัว realtime ต้องมีก่อนเปิด · 2026-12-09 ══════════════════════════════
-- อาการ: log ของ esm-*-realtime ขึ้น `schema "realtime" does not exist` (3F000) + MigrationsFailedToRun
--        ⇒ websocket ต่อได้ (101) แต่ตัวเลขไม่ขยับเอง (postgres_changes ไม่เคยวิ่ง)
-- ทำไม: realtime สร้าง "ตาราง" ของมันเอง แต่ไม่สร้าง "schema" — ใน Supabase จริง image postgres สร้างให้ล่วงหน้า
--        ฐานบน INET เป็น Postgres เปล่า ⇒ ต้องสร้างเอง · ที่ 01_roles.sql เคยเขียนว่า "สร้างเอง" = ผิด
-- รันซ้ำได้ · รันทั้ง 2 ฐาน (thai_summit_esm + thai_summit_2) แล้ว Restart rollout esm-realtime + esm-dr-realtime
-- role dashboard_user: migration ของ realtime (restrict_realtime_schema) REVOKE จาก role นี้ ⇒ ไม่มี = 42704 แล้ว migration ค้าง
-- nologin + ไม่ได้สิทธิ์อะไรเลย · มีไว้ให้ชื่อมันอ้างถึงได้เท่านั้น (Supabase จริงมี role นี้ไว้ให้จอ dashboard)
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'dashboard_user') then
    create role dashboard_user nologin noinherit;
  end if;
end $$;
create schema if not exists realtime authorization supabase_admin;
grant usage on schema realtime to anon, authenticated, service_role;

select current_database() as "ฐาน",
       (select nspowner::regrole::text from pg_namespace where nspname = 'realtime') as "เจ้าของ schema realtime (ต้อง supabase_admin)",
       exists (select 1 from pg_roles where rolname = 'dashboard_user') as "มี role dashboard_user",
       (select count(*) from pg_publication_tables where pubname = 'supabase_realtime') as "ตารางในจอสด (ต้อง > 0)";
