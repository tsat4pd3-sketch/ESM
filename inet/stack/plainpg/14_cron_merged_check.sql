-- ══ ด่านก่อนย้ายงาน cron ฝั่ง DR เข้าฐานรวม — รันที่ฐาน thai_summit_esm (อ่านอย่างเดียว) · 23/12/2026 ══
-- 14_cron_merged.sql รันที่ฐาน postgres (ที่ติดตั้ง pg_cron) มองไม่เห็นของในฐานรวม ⇒ ไฟล์นี้เช็คแทนก่อน:
--   ฐานรวมแล้วจริง + ฟังก์ชัน/ตารางที่งาน 2 ตัวเรียก มีอยู่ในฐานรวม (ไม่มี = งานจะล้มทุกรอบเงียบๆ)
-- Job 13 รันไฟล์นี้ก่อนเสมอ · 🔴 ห้ามรันกับ Supabase · 📄 docs/modules/inet-migration.md §16
\set ON_ERROR_STOP on
do $$
declare miss text;
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้รันที่ฐาน thai_summit_esm — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('archive.dr_merge_log') is null then
    raise exception 'ยังไม่ได้รวมฐาน DR (ไม่มี archive.dr_merge_log) — รัน Job 12 ACTION=merge ก่อน';
  end if;
  select string_agg(x, ', ') into miss from (
    select 'public.fn_audit_log_sweep(integer)' x where to_regprocedure('public.fn_audit_log_sweep(integer)') is null
    union all select 'public.pm_refresh_all_plans()' where to_regprocedure('public.pm_refresh_all_plans()') is null
    union all select 'public.audit_log_retention' where to_regclass('public.audit_log_retention') is null
    union all select 'archive.audit_log_aged' where to_regclass('archive.audit_log_aged') is null
    union all select 'public.pm_plans' where to_regclass('public.pm_plans') is null
  ) s;
  if miss is not null then
    raise exception 'ฐานรวมยังไม่มี: % — งานที่ย้ายมาจะล้มทุกรอบ · ดูผลรวมฐาน (Job 12) ก่อน', miss;
  end if;
end $$;
select 'พร้อม' as "ฐานรวม (thai_summit_esm)",
       (select count(*) from public.pm_plans where is_active) as "แผน PM ที่เปิด",
       (select count(*) from public.audit_log_retention) as "กฎเก็บ audit";
