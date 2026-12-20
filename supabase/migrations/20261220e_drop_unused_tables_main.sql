-- ══ 🧹 ชุด D — ถอดตารางที่ไม่มีใครใช้ · ฝั่ง Main (Supabase "MAIN" · ewhdfqwfwofivojtsizn) · 2026-12-20 ══
-- user สั่ง "ส่วนตารางที่ไม่จำเป็นต้องลบด้วย" · ตรวจ 20/12 (อ่านอย่างเดียว):
--   act08_s3_assess 0 แถว — ย้ายมาจากเว็บ CFO เดิมแต่ไม่มีหน้าไหนใช้ · ไม่มีโค้ด/ฟังก์ชัน/view/FK อ้าง
--   employee_photo_purge_log 18 แถว — บันทึกครั้งเดียวของการล้างรูป 11/09 (docs/modules/storage-images.md) · ไม่มีโค้ดอ่าน
--   kpi_items 43 แถว — ถูกแทนด้วย kpi_definitions/kpi_catalog · ไม่มีโค้ดอ้าง · มีแค่ตารางใน archive ที่ผูก FK มา
--     ⇒ ย้ายทั้งตารางเข้า archive (FK ของ archive.kpi_*_unused_20261014 ยังชี้ถูก) แทนการลอกแล้ว drop
-- drop แบบไม่ cascade (มีอะไรผูกอยู่ = ล้มทั้งก้อน ไม่ลบอะไร)
-- ย้อน: create table public.<t> (like archive.bk_20261220_<t> including all); insert … select * from archive.bk_…
--   kpi_items: alter table archive.kpi_items_unused_20261220 set schema public; + rename กลับ · สิทธิ์/RLS ตั้งใหม่ตาม migration เดิม

begin;

create table archive.bk_20261220_act08_s3_assess          as select * from public.act08_s3_assess;
create table archive.bk_20261220_employee_photo_purge_log as select * from public.employee_photo_purge_log;

drop table public.act08_s3_assess;
drop table public.employee_photo_purge_log;

alter table public.kpi_items set schema archive;
alter table archive.kpi_items rename to kpi_items_unused_20261220;

commit;

-- ── คิวรีเช็คผล (ต้องได้ bk 0 · 18 · kpi 43 · ตารางเดิมทั้ง 3 = null) ──
-- select (select count(*) from archive.bk_20261220_act08_s3_assess) bk_s3,
--   (select count(*) from archive.bk_20261220_employee_photo_purge_log) bk_purge,
--   (select count(*) from archive.kpi_items_unused_20261220) kpi_archived,
--   concat_ws(',', to_regclass('public.act08_s3_assess'), to_regclass('public.employee_photo_purge_log'),
--     to_regclass('public.kpi_items')) left_tables;
