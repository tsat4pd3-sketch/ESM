-- ══ ③ ที่เก็บไฟล์ (storage) — bucket + policy ของฐาน thai_summit_2 (DR · Product DB) · 2026-12-04 ════════════════════
-- ใครรัน: INET (superuser) · ต่อฐาน **thai_summit_2** เท่านั้น
-- ⏱️ รัน "หลัง" เปิด container storage ของฐานนี้ครั้งแรก (ตัวนั้นสร้างตาราง storage.* เอง) — ก่อนหน้านั้นจะ error
-- bucket + policy ลอกจาก Supabase จริง 04/12 (storage.buckets · pg_policies) — ทำซ้ำได้ไม่พัง
-- ไฟล์จริง (10,951 ไฟล์) ย้ายแยก — ไฟล์นี้แค่เตรียมที่ + กฎสิทธิ์ให้ตรงของเดิม
-- ══════════════════════════════════════════════════════════════════════════════════════════════
do $$
begin
  if current_database() <> 'thai_summit_2' then
    raise exception 'ไฟล์นี้สำหรับฐาน thai_summit_2 — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('storage.objects') is null then
    raise exception 'ยังไม่มี storage.objects — เปิด container storage ของฐานนี้ให้ขึ้นก่อน 1 ครั้ง แล้วรันใหม่';
  end if;
end $$;

-- policy อ้าง has_perm() / profiles แบบไม่ระบุ schema ⇒ ต้องให้หาเจอใน public ตอนสร้าง
set search_path = public, storage, extensions;
alter table storage.objects enable row level security;
alter table storage.buckets enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('product-images','product-images',true,null,null),
  ('jig-images','jig-images',true,41943040,array['image/jpeg','image/png','image/webp','image/gif','model/gltf-binary','application/octet-stream']),
  ('improvement-images','improvement-images',true,5242880,null),
  ('mtn-images','mtn-images',true,5242880,null),
  ('demand-mail','demand-mail',false,20971520,null),
  ('quality-images','quality-images',true,5242880,null)
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- policy 20 ตัว (ทำซ้ำได้: ลบชื่อเดิมก่อนสร้าง) · DR = anon เสมอ (กฎเหล็ก supabaseDR) ⇒ policy เปิดให้ anon ตามของเดิม
do $$ declare p text; begin
  for p in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' loop
    execute format('drop policy %I on storage.objects', p);
  end loop;
end $$;
create policy anon_delete_improvement_images on storage.objects as PERMISSIVE for DELETE to public using ((bucket_id = 'improvement-images'::text));
create policy anon_delete_jig_images on storage.objects as PERMISSIVE for DELETE to anon, authenticated using ((bucket_id = 'jig-images'::text));
create policy anon_delete_product_images on storage.objects as PERMISSIVE for DELETE to anon, authenticated using ((bucket_id = 'product-images'::text));
create policy anon_update_improvement_images on storage.objects as PERMISSIVE for UPDATE to public using ((bucket_id = 'improvement-images'::text));
create policy anon_update_jig_images on storage.objects as PERMISSIVE for UPDATE to anon, authenticated using ((bucket_id = 'jig-images'::text)) with check ((bucket_id = 'jig-images'::text));
create policy anon_upload_improvement_images on storage.objects as PERMISSIVE for INSERT to public with check ((bucket_id = 'improvement-images'::text));
create policy anon_upload_jig_images on storage.objects as PERMISSIVE for INSERT to anon, authenticated with check ((bucket_id = 'jig-images'::text));
create policy anon_upload_product_images on storage.objects as PERMISSIVE for INSERT to anon, authenticated with check ((bucket_id = 'product-images'::text));
create policy demand_mail_read on storage.objects as PERMISSIVE for SELECT to anon, authenticated using (false);
create policy mtn_images_delete on storage.objects as PERMISSIVE for DELETE to anon, authenticated using ((bucket_id = 'mtn-images'::text));
create policy mtn_images_insert on storage.objects as PERMISSIVE for INSERT to anon, authenticated with check ((bucket_id = 'mtn-images'::text));
create policy mtn_images_read on storage.objects as PERMISSIVE for SELECT to anon, authenticated using ((bucket_id = 'mtn-images'::text));
create policy mtn_images_update on storage.objects as PERMISSIVE for UPDATE to anon, authenticated using ((bucket_id = 'mtn-images'::text)) with check ((bucket_id = 'mtn-images'::text));
create policy public_read_improvement_images on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'improvement-images'::text));
create policy public_read_jig_images on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'jig-images'::text));
create policy public_read_product_images on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'product-images'::text));
create policy quality_images_delete on storage.objects as PERMISSIVE for DELETE to anon, authenticated using ((bucket_id = 'quality-images'::text));
create policy quality_images_insert on storage.objects as PERMISSIVE for INSERT to anon, authenticated with check ((bucket_id = 'quality-images'::text));
create policy quality_images_read on storage.objects as PERMISSIVE for SELECT to anon, authenticated using ((bucket_id = 'quality-images'::text));
create policy quality_images_update on storage.objects as PERMISSIVE for UPDATE to anon, authenticated using ((bucket_id = 'quality-images'::text)) with check ((bucket_id = 'quality-images'::text));

reset search_path;
select (select count(*) from storage.buckets) as "bucket (ต้อง 6)",
       (select count(*) from pg_policies where schemaname = 'storage') as "policy (ต้อง 20)";
