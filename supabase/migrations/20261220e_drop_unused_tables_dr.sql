-- ══ 🧹 ชุด D — ถอดตารางที่ไม่มีใครใช้ · ฝั่ง DR (Supabase "Product DB" · eyhclzkifitbhbljgoav) · 2026-12-20 ══
-- user สั่ง "ส่วนตารางที่ไม่จำเป็นต้องลบด้วย" · ตรวจ 20/12 (อ่านอย่างเดียว) ทุกตารางใน public:
--   ไม่มีฟังก์ชัน/view/FK ขาเข้า/cron อ้าง + ไม่มีโค้ดใน src · supabase/functions · scripts อ่าน/เขียน
--   profiles 3 แถว (23/06 ยุคก่อนแยก DB) — ตัวจริงอยู่ Main · ฝั่งนี้มีแค่ trigger บน auth ของ DR + 3 ฟังก์ชัน + 2 policy ของตัวเอง
--   notifications 0 — ตัวจริงอยู่ Main (utils/realtimeTables.js ชี้ 'main')
--   kanban_scans 0 — ท่อที่ตายแล้ว (docs/modules/demand-flow-tower.md) · โค้ดอ้างแค่แผนที่ชื่อ→uid ใน supabaseClient.js (ถอดคอมมิทเดียวกัน)
--   production_shots 0 — Main ลบไปแล้ว 14/10 · โค้ดอ้างแค่รายการนับก่อนลบไลน์ (utils/lineRefs.js ถอดคอมมิทเดียวกัน)
--   user_signatures 0 · guests 1 (ตารางรายชื่อแขก ไม่ใช่ของระบบโรงงาน)
--   stock_outflow_rules 4 (ปิดทุกกฎตั้งแต่ 21/10 · 20261021_stock_outflow_rules_dr_disabled.sql) + trigger/ฟังก์ชัน no-op
-- สำรองทุกตาราง + นิยามฟังก์ชันลง schema archive ก่อน · drop แบบไม่ cascade (มีอะไรผูกอยู่ = ล้มทั้งก้อน ไม่ลบอะไร)
-- ย้อน: create table public.<t> (like archive.bk_20261220_<t> including all); insert … select * from archive.bk_…
--   ฟังก์ชัน: รัน def จาก archive.bk_20261220_dr_dropped_funcs · สิทธิ์/RLS ตั้งใหม่ตาม migration เดิมของตารางนั้น

begin;

create table archive.bk_20261220_dr_profiles            as select * from public.profiles;
create table archive.bk_20261220_dr_notifications       as select * from public.notifications;
create table archive.bk_20261220_kanban_scans           as select * from public.kanban_scans;
create table archive.bk_20261220_dr_production_shots    as select * from public.production_shots;
create table archive.bk_20261220_user_signatures        as select * from public.user_signatures;
create table archive.bk_20261220_guests                 as select * from public.guests;
create table archive.bk_20261220_stock_outflow_rules    as select * from public.stock_outflow_rules;
create table archive.bk_20261220_dr_dropped_funcs as
  select p.oid::regprocedure::text as func, pg_get_functiondef(p.oid) as def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in ('current_user_is_admin', 'current_user_has_department', 'handle_new_user', 'fn_post_shipment_outflow');

drop trigger if exists on_auth_user_created on auth.users;

drop table public.profiles;
drop table public.notifications;
drop table public.kanban_scans;
drop table public.production_shots;
drop table public.user_signatures;
drop table public.guests;
drop table public.stock_outflow_rules;

drop function public.handle_new_user();
drop function public.current_user_is_admin();
drop function public.current_user_has_department(text);

commit;

-- ── ส่วนที่ 2 (แยกก้อน) — trigger no-op บน customer_shipping_orders ──
-- ตารางนี้มีคนเขียนตลอดวัน · 21/10 drop ผ่าน MCP ค้างจนหมดเวลา 3 ครั้ง ⇒ รอ lock แค่ 5 วินาที
-- ล้ม = ไม่กระทบส่วนที่ 1 (ฟังก์ชันเป็น `return new;` อยู่แล้ว ไม่มีผลอะไร) · รันซ้ำทีหลังได้
begin;
set local lock_timeout = '5s';
drop trigger if exists trg_post_shipment_outflow on public.customer_shipping_orders;
drop function if exists public.fn_post_shipment_outflow();
commit;

-- ── คิวรีเช็คผล (ต้องได้ bk 3 · 0 · 0 · 0 · 0 · 1 · 4 · funcs 4 · ตารางเดิมทั้ง 7 = null · trig 0 · auth_trig 0) ──
-- select (select count(*) from archive.bk_20261220_dr_profiles) bk_profiles,
--   (select count(*) from archive.bk_20261220_dr_notifications) bk_notif,
--   (select count(*) from archive.bk_20261220_kanban_scans) bk_kscan,
--   (select count(*) from archive.bk_20261220_dr_production_shots) bk_shots,
--   (select count(*) from archive.bk_20261220_user_signatures) bk_sig,
--   (select count(*) from archive.bk_20261220_guests) bk_guests,
--   (select count(*) from archive.bk_20261220_stock_outflow_rules) bk_outflow,
--   (select count(*) from archive.bk_20261220_dr_dropped_funcs) bk_funcs,
--   concat_ws(',', to_regclass('public.profiles'), to_regclass('public.notifications'), to_regclass('public.kanban_scans'),
--     to_regclass('public.production_shots'), to_regclass('public.user_signatures'), to_regclass('public.guests'),
--     to_regclass('public.stock_outflow_rules')) left_tables,
--   (select count(*) from pg_trigger where tgname = 'trg_post_shipment_outflow') trig,
--   (select count(*) from pg_trigger where tgname = 'on_auth_user_created') auth_trig;
