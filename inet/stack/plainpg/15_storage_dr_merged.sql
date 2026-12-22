-- ══ ที่เก็บไฟล์ฝั่ง DR (6 bucket + 20 policy) เข้าฐานรวม thai_summit_esm — 23/12/2026 ══
-- เหตุ: รวมฐาน (Job 12) ยกมาแค่ schema public/archive ⇒ bucket/policy ของ DR (schema storage) ยังอยู่ thai_summit_2
--   พอประตู DR ชี้ esm-storage (ฐานรวม · esm-stack.yaml) ⇒ อัปโหลดรูป MTN/QA/JIG/Kaizen/สินค้า = "Bucket not found"
-- ต่างจาก 03_storage_dr.sql: **ห้ามลบ policy ทั้งตาราง** (ฐานรวมมี policy ของ Main 55 ตัว + ด่านโรงงานของกรุ๊ป grp_plant_*)
--   ⇒ แตะเฉพาะ 20 ชื่อของ DR (drop if exists → create) · ชื่อ bucket/policy ของ DR ไม่ชนของ Main (ตรวจ 23/12)
--   เนื้อ policy ลอกจาก 03_storage_dr.sql (= Supabase จริง 04/12) · ไฟล์จริงเริ่มจากศูนย์บน S3 (ไม่ย้ายไฟล์)
-- ใครรัน: Job 13 (ต่อฐาน thai_summit_esm) · รันซ้ำได้ · ย้อน = 15_storage_dr_merged.rollback.sql
-- 🔴 ห้ามรันกับ Supabase · 📄 docs/modules/inet-migration.md §16 · tests/test-storage-merged.mjs
\set ON_ERROR_STOP on
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐานรวม thai_summit_esm — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('archive.dr_merge_log') is null then
    raise exception 'ยังไม่ได้รวมฐาน DR (ไม่มี archive.dr_merge_log) — รัน Job 12 ACTION=merge ก่อน';
  end if;
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
    raise exception 'ยังไม่มี storage.objects / storage.buckets — เปิด esm-storage (ฐานรวม) ให้ขึ้นก่อน 1 ครั้ง แล้วรันใหม่';
  end if;
end $$;

-- policy อื่น (Main + กรุ๊ป) ก่อนแตะ — ใช้ยืนยันว่าไม่ถูกแตะ
drop table if exists pg_temp._pol_other;
create temp table _pol_other as
select policyname, cmd, permissive, roles::text r, coalesce(qual, '') q, coalesce(with_check, '') w
  from pg_catalog.pg_policies
 where schemaname = 'storage' and tablename = 'objects'
   and policyname <> all (array[
     'anon_delete_improvement_images','anon_delete_jig_images','anon_delete_product_images','anon_update_improvement_images',
     'anon_update_jig_images','anon_upload_improvement_images','anon_upload_jig_images','anon_upload_product_images',
     'demand_mail_read','mtn_images_delete','mtn_images_insert','mtn_images_read','mtn_images_update',
     'public_read_improvement_images','public_read_jig_images','public_read_product_images',
     'quality_images_delete','quality_images_insert','quality_images_read','quality_images_update']);

set search_path = public, storage, extensions;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('product-images','product-images',true,null,null),
  ('jig-images','jig-images',true,41943040,array['image/jpeg','image/png','image/webp','image/gif','model/gltf-binary','application/octet-stream']),
  ('improvement-images','improvement-images',true,5242880,null),
  ('mtn-images','mtn-images',true,5242880,null),
  ('demand-mail','demand-mail',false,20971520,null),
  ('quality-images','quality-images',true,5242880,null)
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists anon_delete_improvement_images on storage.objects;
create policy anon_delete_improvement_images on storage.objects as PERMISSIVE for DELETE to public using ((bucket_id = 'improvement-images'::text));
drop policy if exists anon_delete_jig_images on storage.objects;
create policy anon_delete_jig_images on storage.objects as PERMISSIVE for DELETE to anon, authenticated using ((bucket_id = 'jig-images'::text));
drop policy if exists anon_delete_product_images on storage.objects;
create policy anon_delete_product_images on storage.objects as PERMISSIVE for DELETE to anon, authenticated using ((bucket_id = 'product-images'::text));
drop policy if exists anon_update_improvement_images on storage.objects;
create policy anon_update_improvement_images on storage.objects as PERMISSIVE for UPDATE to public using ((bucket_id = 'improvement-images'::text));
drop policy if exists anon_update_jig_images on storage.objects;
create policy anon_update_jig_images on storage.objects as PERMISSIVE for UPDATE to anon, authenticated using ((bucket_id = 'jig-images'::text)) with check ((bucket_id = 'jig-images'::text));
drop policy if exists anon_upload_improvement_images on storage.objects;
create policy anon_upload_improvement_images on storage.objects as PERMISSIVE for INSERT to public with check ((bucket_id = 'improvement-images'::text));
drop policy if exists anon_upload_jig_images on storage.objects;
create policy anon_upload_jig_images on storage.objects as PERMISSIVE for INSERT to anon, authenticated with check ((bucket_id = 'jig-images'::text));
drop policy if exists anon_upload_product_images on storage.objects;
create policy anon_upload_product_images on storage.objects as PERMISSIVE for INSERT to anon, authenticated with check ((bucket_id = 'product-images'::text));
drop policy if exists demand_mail_read on storage.objects;
create policy demand_mail_read on storage.objects as PERMISSIVE for SELECT to anon, authenticated using (false);
drop policy if exists mtn_images_delete on storage.objects;
create policy mtn_images_delete on storage.objects as PERMISSIVE for DELETE to anon, authenticated using ((bucket_id = 'mtn-images'::text));
drop policy if exists mtn_images_insert on storage.objects;
create policy mtn_images_insert on storage.objects as PERMISSIVE for INSERT to anon, authenticated with check ((bucket_id = 'mtn-images'::text));
drop policy if exists mtn_images_read on storage.objects;
create policy mtn_images_read on storage.objects as PERMISSIVE for SELECT to anon, authenticated using ((bucket_id = 'mtn-images'::text));
drop policy if exists mtn_images_update on storage.objects;
create policy mtn_images_update on storage.objects as PERMISSIVE for UPDATE to anon, authenticated using ((bucket_id = 'mtn-images'::text)) with check ((bucket_id = 'mtn-images'::text));
drop policy if exists public_read_improvement_images on storage.objects;
create policy public_read_improvement_images on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'improvement-images'::text));
drop policy if exists public_read_jig_images on storage.objects;
create policy public_read_jig_images on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'jig-images'::text));
drop policy if exists public_read_product_images on storage.objects;
create policy public_read_product_images on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'product-images'::text));
drop policy if exists quality_images_delete on storage.objects;
create policy quality_images_delete on storage.objects as PERMISSIVE for DELETE to anon, authenticated using ((bucket_id = 'quality-images'::text));
drop policy if exists quality_images_insert on storage.objects;
create policy quality_images_insert on storage.objects as PERMISSIVE for INSERT to anon, authenticated with check ((bucket_id = 'quality-images'::text));
drop policy if exists quality_images_read on storage.objects;
create policy quality_images_read on storage.objects as PERMISSIVE for SELECT to anon, authenticated using ((bucket_id = 'quality-images'::text));
drop policy if exists quality_images_update on storage.objects;
create policy quality_images_update on storage.objects as PERMISSIVE for UPDATE to anon, authenticated using ((bucket_id = 'quality-images'::text)) with check ((bucket_id = 'quality-images'::text));

reset search_path;

-- ── ผล ──
select (select count(*) from storage.buckets where id in ('product-images','jig-images','improvement-images','mtn-images','demand-mail','quality-images'))
         as "bucket DR (ต้อง 6)",
       (select count(*) from pg_catalog.pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects'
           and not exists (select 1 from _pol_other o where o.policyname = p.policyname))
         as "policy DR (ต้อง 20)",
       (select count(*) from _pol_other) as "policy อื่น (Main+กรุ๊ป)",
       (select count(*) from _pol_other o where not exists (
           select 1 from pg_catalog.pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects'
              and p.policyname = o.policyname and p.cmd = o.cmd and p.permissive = o.permissive and p.roles::text = o.r
              and coalesce(p.qual, '') = o.q and coalesce(p.with_check, '') = o.w))
         as "policy อื่นเปลี่ยน (ต้อง 0)";
