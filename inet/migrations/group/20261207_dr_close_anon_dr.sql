-- ⛔ 22/12/2026 เลิกใช้ — ฐาน DR รวมเข้า thai_summit_esm แล้ว · ใช้ 20261223a_dr_close_anon_merged.sql (+ .rollback) แทน · ห้ามรัน
-- ══ ระบบกรุ๊ป ขั้น "ปิด DR anon" — ฐาน DR ของ INET (thai_summit_2) เท่านั้น · 2026-12-07 ══════════════
-- 🔴 ห้ามรันกับ Supabase (Product DB) — Render ยังใช้ anon กับ DR อยู่ · ไฟล์นี้อยู่ inet/migrations/group/ ด้วยเหตุนี้
-- 📄 docs/modules/group-platform.md §ขั้น A
--
-- ทำไมแค่ถอนสิทธิ์ anon ก็พอ (วัดจาก Supabase DR 07/12 · INET copy มาตรงกัน):
--   · ตาราง public 197/197 เปิด RLS · role authenticated มีสิทธิ์ตารางเท่า anon ทุกชนิด (SELECT 204 · INSERT 198 ฯลฯ)
--   · policy 152 ตัว `TO public` + 74 ตัว `TO anon,authenticated` ⇒ authenticated ผ่านทุกตัวเหมือนเดิม
--   ⇒ จอกรุ๊ปส่ง JWT ของคนที่ login ฝั่ง Main (secret เดียวกันบน INET) = ได้ role authenticated = ทำงานเหมือนเดิม
--   ⇒ ใครไม่มี JWT (anon key ล้วน) = ไม่มีสิทธิ์อะไรเลยในตาราง/วิว/ฟังก์ชันของ public
-- ไม่แก้ policy สักตัว · ไม่แตะ service_role (edge function) / postgres (cron) / supabase_admin (realtime)
--
-- รันซ้ำได้ไม่พัง · ย้อนกลับ = 20261207_dr_close_anon_dr.rollback.sql (คืนสิทธิ์จากตารางสำรอง)
do $$
begin
  if current_database() <> 'thai_summit_2' then
    raise exception 'ไฟล์นี้สำหรับฐาน DR ของ INET (thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

-- ── 1. สำรองสิทธิ์ของ anon ก่อนถอน (ครั้งแรกเท่านั้น — รันซ้ำไม่ทับของเดิม) ──
create schema if not exists archive;
create table if not exists archive.grp_dr_anon_grants_backup (
  obj_kind text not null,            -- table / sequence / function
  obj_name text not null,            -- ชื่อเต็มแบบ regclass / regprocedure
  privilege text not null,
  taken_at timestamptz not null default now(),
  primary key (obj_kind, obj_name, privilege)
);
revoke all on archive.grp_dr_anon_grants_backup from anon, authenticated;

insert into archive.grp_dr_anon_grants_backup (obj_kind, obj_name, privilege)
select 'table', format('%I.%I', table_schema, table_name), privilege_type
from information_schema.role_table_grants
where grantee = 'anon' and table_schema = 'public'
on conflict do nothing;

insert into archive.grp_dr_anon_grants_backup (obj_kind, obj_name, privilege)
select 'sequence', c.oid::regclass::text, 'USAGE'
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'S' and has_sequence_privilege('anon', c.oid, 'USAGE')
on conflict do nothing;

insert into archive.grp_dr_anon_grants_backup (obj_kind, obj_name, privilege)
select 'function', p.oid::regprocedure::text, 'EXECUTE'
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind in ('f','p') and has_function_privilege('anon', p.oid, 'EXECUTE')
on conflict do nothing;

-- ── 2. ฟังก์ชัน: ค่าเริ่มต้นของ Postgres ให้ EXECUTE กับ PUBLIC (= anon ด้วย) ──
--    ให้ authenticated/service_role ตรงๆ ก่อน แล้วค่อยถอน PUBLIC + anon — คนที่ login ต้องเรียกได้เหมือนเดิม
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema public from public;
revoke execute on all functions in schema public from anon;

-- ── 3. ตาราง / วิว / sequence ──
revoke all on all tables in schema public from anon;      -- รวมวิว 8 ตัว (วิวไม่ผ่าน RLS ของผู้เรียก)
revoke all on all sequences in schema public from anon;

-- ── 4. ของที่จะสร้างในอนาคต (migration ฝั่ง DR ที่ลงตามมา) ไม่ให้ anon อีก ──
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

-- ── 5. ผล ──
select
  (select count(*) from archive.grp_dr_anon_grants_backup) as "สิทธิ์ anon ที่สำรองไว้",
  (select count(*) from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public') as "anon เหลือสิทธิ์ตาราง (ต้อง 0)",
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind in ('f','p') and has_function_privilege('anon', p.oid, 'EXECUTE')) as "anon เรียกฟังก์ชันได้ (ต้อง 0)",
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind in ('f','p') and not has_function_privilege('authenticated', p.oid, 'EXECUTE')) as "authenticated เรียกไม่ได้ (ต้อง 0)";
