-- ══ ③ ที่เก็บไฟล์ (storage) — bucket + policy ของฐาน thai_summit_esm (Main · MAIN) · 2026-12-04 ════════════════════
-- ใครรัน: INET (superuser) · ต่อฐาน **thai_summit_esm** เท่านั้น
-- ⏱️ รัน "หลัง" เปิด container storage ของฐานนี้ครั้งแรก (ตัวนั้นสร้างตาราง storage.* เอง) — ก่อนหน้านั้นจะ error
-- bucket + policy ลอกจาก Supabase จริง 04/12 (storage.buckets · pg_policies) — ทำซ้ำได้ไม่พัง
-- ไฟล์จริง (1,048 ไฟล์) ย้ายแยก — ไฟล์นี้แค่เตรียมที่ + กฎสิทธิ์ให้ตรงของเดิม
-- ══════════════════════════════════════════════════════════════════════════════════════════════
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน thai_summit_esm — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('storage.objects') is null then
    raise exception 'ยังไม่มี storage.objects — เปิด container storage ของฐานนี้ให้ขึ้นก่อน 1 ครั้ง แล้วรันใหม่';
  end if;
  -- 23/12: ไฟล์นี้ลบ policy ทั้งตาราง ⇒ บนฐานรวมจะล้าง policy ของ DR (15_storage_dr_merged.sql) + ด่านโรงงานกรุ๊ป (grp_plant_*)
  if to_regclass('archive.dr_merge_log') is not null then
    raise exception 'ฐานนี้รวม DR แล้ว — ไฟล์นี้ลบ policy ทั้งตาราง ห้ามรันซ้ำ · ฝั่ง DR ใช้ 15_storage_dr_merged.sql (docs/modules/inet-migration.md §16)';
  end if;
end $$;

-- policy อ้าง has_perm() / profiles แบบไม่ระบุ schema ⇒ ต้องให้หาเจอใน public ตอนสร้าง
set search_path = public, storage, extensions;
alter table storage.objects enable row level security;
alter table storage.buckets enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('part-images','part-images',true,5242880,array['image/jpeg','image/png','image/webp','image/gif']),
  ('employee-photos','employee-photos',true,5242880,null),
  ('signatures','signatures',true,null,null),
  ('four-m-images','four-m-images',true,5242880,array['image/jpeg','image/png','image/webp','image/heic']),
  ('pm-images','pm-images',false,5242880,array['image/jpeg','image/png','image/webp']),
  ('qa-drawings','qa-drawings',true,null,null),
  ('avatars','avatars',true,2097152,array['image/jpeg','image/png','image/webp']),
  ('pe-images','pe-images',true,5242880,array['image/jpeg','image/png','image/webp','image/gif']),
  ('npi-files','npi-files',true,20971520,array['application/pdf','image/jpeg','image/png','image/webp','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.presentationml.presentation']),
  ('feedback-images','feedback-images',true,5242880,array['image/jpeg','image/png','image/webp']),
  ('action-images','action-images',true,5242880,array['image/jpeg','image/png','image/webp','image/gif']),
  ('ojt-files','ojt-files',true,20971520,array['application/pdf','image/jpeg','image/png','image/webp','image/gif','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.presentationml.presentation']),
  ('mkt-files','mkt-files',true,52428800,null),
  ('act-public','act-public',true,20971520,array['application/pdf']),
  ('wi-images','wi-images',true,null,null)
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- policy 55 ตัว (ทำซ้ำได้: ลบชื่อเดิมก่อนสร้าง)
do $$ declare p text; begin
  for p in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' loop
    execute format('drop policy %I on storage.objects', p);
  end loop;
end $$;
create policy "Allow authenticated uploads" on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'employee-photos'::text));
create policy "Allow public viewing" on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'employee-photos'::text));
create policy "Public Access" on storage.objects as PERMISSIVE for ALL to authenticated using ((bucket_id = 'employee-photos'::text));
create policy "Signatures publicly readable" on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'signatures'::text));
create policy "Users can manage own signature" on storage.objects as PERMISSIVE for ALL to public using (((bucket_id = 'signatures'::text) AND ((auth.uid())::text = (storage.foldername(name))[1]))) with check (((bucket_id = 'signatures'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));
create policy act_public_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'act-public'::text) AND ( SELECT has_perm('act_5s:manage'::text) AS has_perm)));
create policy act_public_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'act-public'::text));
create policy act_public_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'act-public'::text) AND ( SELECT has_perm('act_5s:manage'::text) AS has_perm)));
create policy act_public_write on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'act-public'::text) AND ( SELECT has_perm('act_5s:manage'::text) AS has_perm)));
create policy action_images_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'action-images'::text));
create policy action_images_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'action-images'::text));
create policy action_images_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'action-images'::text)) with check ((bucket_id = 'action-images'::text));
create policy action_images_write on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'action-images'::text));
create policy "auth delete part-images" on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'part-images'::text));
create policy "auth upload part-images" on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'part-images'::text));
create policy avatars_own_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy avatars_own_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy avatars_own_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text))) with check (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy avatars_public_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'avatars'::text));
create policy emp_signature_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'signatures'::text) AND ((storage.foldername(name))[1] = 'emp'::text) AND ( SELECT has_perm('employees:edit'::text) AS has_perm)));
create policy emp_signature_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'signatures'::text) AND ((storage.foldername(name))[1] = 'emp'::text) AND ( SELECT has_perm('employees:edit'::text) AS has_perm)));
create policy emp_signature_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'signatures'::text) AND ((storage.foldername(name))[1] = 'emp'::text) AND ( SELECT has_perm('employees:edit'::text) AS has_perm)));
create policy feedback_images_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'feedback-images'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['admin'::user_role, 'manager'::user_role]))))))));
create policy feedback_images_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'feedback-images'::text));
create policy feedback_images_write on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'feedback-images'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy four_m_images_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'four-m-images'::text));
create policy four_m_images_select on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'four-m-images'::text));
create policy mkt_files_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'mkt-files'::text));
create policy mkt_files_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'mkt-files'::text));
create policy mkt_files_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'mkt-files'::text));
create policy mkt_files_write on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'mkt-files'::text));
create policy npi_files_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'npi-files'::text));
create policy npi_files_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'npi-files'::text));
create policy npi_files_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'npi-files'::text));
create policy npi_files_write on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'npi-files'::text));
create policy ojt_files_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'ojt-files'::text));
create policy ojt_files_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'ojt-files'::text));
create policy ojt_files_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'ojt-files'::text));
create policy ojt_files_write on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'ojt-files'::text));
create policy pe_images_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'pe-images'::text));
create policy pe_images_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'pe-images'::text));
create policy pe_images_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'pe-images'::text));
create policy pe_images_write on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'pe-images'::text));
create policy pm_images_authenticated_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'pm-images'::text));
create policy pm_images_authenticated_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'pm-images'::text));
create policy pm_images_authenticated_select on storage.objects as PERMISSIVE for SELECT to authenticated using ((bucket_id = 'pm-images'::text));
create policy pm_images_authenticated_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'pm-images'::text));
create policy "public read storage" on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'part-images'::text));
create policy qa_drawings_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'qa-drawings'::text) AND ( SELECT has_perm('qa:manage'::text) AS has_perm)));
create policy qa_drawings_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'qa-drawings'::text) AND ( SELECT has_perm('qa:manage'::text) AS has_perm)));
create policy qa_drawings_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'qa-drawings'::text));
create policy qa_drawings_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'qa-drawings'::text) AND ( SELECT has_perm('qa:manage'::text) AS has_perm)));
create policy wi_images_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'wi-images'::text));
create policy wi_images_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'wi-images'::text) AND has_perm('wi:edit'::text)));
create policy wi_images_write on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'wi-images'::text) AND has_perm('wi:edit'::text)));

reset search_path;
select (select count(*) from storage.buckets) as "bucket (ต้อง 15)",
       (select count(*) from pg_policies where schemaname = 'storage') as "policy (ต้อง 55)";
