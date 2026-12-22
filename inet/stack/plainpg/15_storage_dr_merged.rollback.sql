-- ══ ย้อน 15_storage_dr_merged.sql — ถอด policy DR 20 ตัว + bucket DR 6 ตัวออกจากฐานรวม · รันซ้ำได้ ══
-- bucket ที่มีไฟล์แล้ว = ไม่ลบ (ลบแถว bucket ทิ้งไฟล์ค้าง) — แจ้งชื่อไว้ให้คนตัดสิน · ไม่แตะ policy/bucket ของ Main และกรุ๊ป
\set ON_ERROR_STOP on
do $$
declare p text; kept text;
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐานรวม thai_summit_esm — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('storage.objects') is null then raise notice 'ไม่มี storage.objects — ไม่มีอะไรต้องถอย'; return; end if;
  foreach p in array array[
     'anon_delete_improvement_images','anon_delete_jig_images','anon_delete_product_images','anon_update_improvement_images',
     'anon_update_jig_images','anon_upload_improvement_images','anon_upload_jig_images','anon_upload_product_images',
     'demand_mail_read','mtn_images_delete','mtn_images_insert','mtn_images_read','mtn_images_update',
     'public_read_improvement_images','public_read_jig_images','public_read_product_images',
     'quality_images_delete','quality_images_insert','quality_images_read','quality_images_update'] loop
    execute format('drop policy if exists %I on storage.objects', p);
  end loop;
  select string_agg(distinct bucket_id, ', ') into kept from storage.objects
   where bucket_id in ('product-images','jig-images','improvement-images','mtn-images','demand-mail','quality-images');
  delete from storage.buckets b
   where b.id in ('product-images','jig-images','improvement-images','mtn-images','demand-mail','quality-images')
     and not exists (select 1 from storage.objects o where o.bucket_id = b.id);
  if kept is not null then raise notice 'bucket ที่มีไฟล์แล้ว ไม่ลบ: %', kept; end if;
end $$;
select (select count(*) from storage.buckets where id in ('product-images','jig-images','improvement-images','mtn-images','demand-mail','quality-images'))
         as "bucket DR ที่เหลือ (ปกติ 0)";
