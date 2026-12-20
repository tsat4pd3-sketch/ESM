-- ══ 🧹 ชุด C — ถอดตารางค้าง · ฝั่ง DR (Supabase "Product DB" · eyhclzkifitbhbljgoav) · 2026-12-20 ══
-- ตรวจ 20/12 (อ่านอย่างเดียว):
--   mtn_mo_counter 3 แถว — ถูกแทนด้วย mtn_mo_seq (utils/moNumber.js) · ไม่มีโค้ด/ฟังก์ชัน/view/FK/publication อ้าง
--   pm_org_nodes 0 แถว — โค้ดอ้างแค่รายการนับก่อนลบไลน์ (utils/lineRefs.js · ถอดชื่อในคอมมิทเดียวกัน)
--   product_packaging 2 แถว (RACK001 · 30/06) ชี้ dr_products ที่ถูกลบไปแล้ว ⇒ ลบ 2 แถว + FK cascade (ลบสินค้า = การผูกบรรจุภัณฑ์หายตาม)
-- สำรองทุกอย่างลง schema archive ก่อน · drop แบบไม่ cascade (มีอะไรผูกอยู่ = ล้มทั้งก้อน ไม่ลบอะไร)
-- ย้อน: create table public.<t> (like archive.bk_20261220_<t> including all); insert into public.<t> select * from archive.bk_…
--   (สิทธิ์/RLS ต้องตั้งใหม่ตาม migration เดิมของตารางนั้น)

begin;

create table archive.bk_20261220_mtn_mo_counter as select * from public.mtn_mo_counter;
create table archive.bk_20261220_pm_org_nodes   as select * from public.pm_org_nodes;
create table archive.bk_20261220_product_packaging_orphan as
  select p.* from public.product_packaging p
  where p.product_id is not null and not exists (select 1 from public.dr_products d where d.id = p.product_id);

delete from public.product_packaging p
  where p.product_id is not null and not exists (select 1 from public.dr_products d where d.id = p.product_id);

create index if not exists ix_setc_packaging_product on public.product_packaging (product_id);
alter table public.product_packaging add constraint fk_setc_packaging_product
  foreign key (product_id) references public.dr_products(id) on delete cascade;

drop table public.mtn_mo_counter;
drop table public.pm_org_nodes;

commit;

-- ── คิวรีเช็คผล (ต้องได้ bk 3 · 0 · 2 · ตารางเดิม null null · fk 1) ──
-- select (select count(*) from archive.bk_20261220_mtn_mo_counter) bk_counter,
--   (select count(*) from archive.bk_20261220_pm_org_nodes) bk_pm_org,
--   (select count(*) from archive.bk_20261220_product_packaging_orphan) bk_pkg,
--   to_regclass('public.mtn_mo_counter') counter, to_regclass('public.pm_org_nodes') pm_org,
--   (select count(*) from pg_constraint where conname='fk_setc_packaging_product') fk;
