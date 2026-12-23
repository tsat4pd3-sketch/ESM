-- ══ ที่เก็บไฟล์ฝั่ง Main (20 bucket + 77 policy) ให้ตรง Supabase ปัจจุบัน — ฐานรวม thai_summit_esm · 23/12/2026 ══
-- เหตุ: Job 16 ดึงใหม่แค่ public/archive/auth ⇒ bucket/policy ของ Main (schema storage) บน INET ยังเป็นชุด 03/12
--   (policy 55 · ไม่มีถัง act-cfo/act-kyt/act-kaizen/act-qcc/su-public ที่ Supabase สร้าง 05–06/12)
--   ⇒ ย้ายรูป (storage-job/4-copy-from-git.yaml) ล้ม "ปลายทางไม่มีถัง" 5 ถัง · หน้า กิจกรรม/SU อัปโหลดไม่ได้
-- ทำ: bucket Main 20 ใบ = upsert ตาม Supabase · policy Main 77 ตัว = drop if exists → create (เนื้อลอกจาก Supabase 23/12 อ่านอย่างเดียว)
--   · policy เก่าที่ Supabase เลิกแล้ว = ลบ (ไม่ใช่ของ DR 20 ตัว · ไม่ใช่ grp_*) — ให้สิทธิ์ตรง Render ไม่มีประตูค้าง
--   · ไม่แตะ policy DR 20 ตัว (15_storage_dr_merged.sql) และด่านโรงงานกรุ๊ป grp_* · ไม่ลบ bucket · ไม่แตะไฟล์
-- ใครรัน: Job 18 (18_storage_main_run.sh · ห่อ begin/rollback|commit) · รันซ้ำได้
-- 🔴 ห้ามรันกับ Supabase · วันย้ายจริงให้ลอก policy จาก Supabase ใหม่อีกรอบถ้ามีการเพิ่ม · 📄 docs/modules/inet-migration.md §18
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
    raise exception 'ยังไม่มี storage.objects / storage.buckets — เปิด esm-storage ให้ขึ้นก่อน 1 ครั้ง';
  end if;
  if to_regprocedure('public.has_perm(text)') is null or to_regprocedure('public.act02_is_member()') is null
     or to_regprocedure('public.act02_can_upload_action()') is null then
    raise exception 'ฐานยังไม่มีฟังก์ชันที่ policy อ้าง (has_perm/act02_*) — รัน Job 16 restore ก่อน';
  end if;
end $$;

drop table if exists pg_temp._dr_pol;
create temp table _dr_pol (n text primary key);
insert into _dr_pol values
  ('anon_delete_improvement_images'),('anon_delete_jig_images'),('anon_delete_product_images'),('anon_update_improvement_images'),
  ('anon_update_jig_images'),('anon_upload_improvement_images'),('anon_upload_jig_images'),('anon_upload_product_images'),
  ('demand_mail_read'),('mtn_images_delete'),('mtn_images_insert'),('mtn_images_read'),('mtn_images_update'),
  ('public_read_improvement_images'),('public_read_jig_images'),('public_read_product_images'),
  ('quality_images_delete'),('quality_images_insert'),('quality_images_read'),('quality_images_update');

drop table if exists pg_temp._main_pol;
create temp table _main_pol (n text primary key);
insert into _main_pol (n) select unnest(array['Allow authenticated uploads','Allow public viewing','Public Access','Signatures publicly readable','Users can manage own signature','act_cfo_delete','act_cfo_insert','act_cfo_read','act_cfo_update','act_kaizen_delete','act_kaizen_insert','act_kaizen_read','act_kyt_delete','act_kyt_insert','act_kyt_read','act_public_action_write','act_public_delete','act_public_read','act_public_smf_delete','act_public_smf_update','act_public_smf_write','act_public_std_write','act_public_update','act_public_write','act_qcc_delete','act_qcc_insert','act_qcc_read','action_images_delete','action_images_read','action_images_update','action_images_write','auth delete part-images','auth upload part-images','avatars_own_delete','avatars_own_insert','avatars_own_update','avatars_public_read','emp_signature_delete','emp_signature_insert','emp_signature_update','feedback_images_delete','feedback_images_read','feedback_images_write','four_m_images_insert','four_m_images_select','mkt_files_delete','mkt_files_read','mkt_files_update','mkt_files_write','npi_files_delete','npi_files_read','npi_files_update','npi_files_write','ojt_files_delete','ojt_files_read','ojt_files_update','ojt_files_write','pe_images_delete','pe_images_read','pe_images_update','pe_images_write','pm_images_authenticated_delete','pm_images_authenticated_insert','pm_images_authenticated_select','pm_images_authenticated_update','public read storage','qa_drawings_delete','qa_drawings_insert','qa_drawings_read','qa_drawings_update','su_public_delete','su_public_read','su_public_update','su_public_write','wi_images_read','wi_images_update','wi_images_write']);

-- policy DR + กรุ๊ป ก่อนแตะ — ใช้ยืนยันว่าไม่ถูกแตะ
drop table if exists pg_temp._pol_keep;
create temp table _pol_keep as
select policyname, cmd, permissive, roles::text r, coalesce(qual, '') q, coalesce(with_check, '') w
  from pg_catalog.pg_policies
 where schemaname = 'storage' and tablename = 'objects'
   and (policyname in (select n from _dr_pol) or policyname like 'grp\_%');

-- ลบ policy Main เก่าที่ Supabase เลิกใช้แล้ว
do $$
declare r record; k int := 0;
begin
  for r in select policyname from pg_catalog.pg_policies
            where schemaname = 'storage' and tablename = 'objects'
              and policyname not in (select n from _main_pol) and policyname not in (select n from _dr_pol)
              and policyname not like 'grp\_%'
            order by policyname loop
    execute format('drop policy %I on storage.objects', r.policyname);
    k := k + 1;
    raise notice 'ลบ policy เก่า (Supabase ไม่มีแล้ว): %', r.policyname;
  end loop;
  raise notice 'ลบ policy เก่า % ตัว', k;
end $$;

set search_path = public, storage, extensions;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('employee-photos','employee-photos',true,5242880,null),
  ('part-images','part-images',true,5242880,'{image/jpeg,image/png,image/webp,image/gif}'::text[]),
  ('signatures','signatures',true,null,null),
  ('four-m-images','four-m-images',true,5242880,'{image/jpeg,image/png,image/webp,image/heic}'::text[]),
  ('pm-images','pm-images',false,5242880,'{image/jpeg,image/png,image/webp}'::text[]),
  ('qa-drawings','qa-drawings',true,null,null),
  ('avatars','avatars',true,2097152,'{image/jpeg,image/png,image/webp}'::text[]),
  ('pe-images','pe-images',true,5242880,'{image/jpeg,image/png,image/webp,image/gif}'::text[]),
  ('npi-files','npi-files',true,20971520,'{application/pdf,image/jpeg,image/png,image/webp,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation}'::text[]),
  ('feedback-images','feedback-images',true,5242880,'{image/jpeg,image/png,image/webp}'::text[]),
  ('action-images','action-images',true,5242880,'{image/jpeg,image/png,image/webp,image/gif}'::text[]),
  ('ojt-files','ojt-files',true,20971520,'{application/pdf,image/jpeg,image/png,image/webp,image/gif,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation}'::text[]),
  ('mkt-files','mkt-files',true,52428800,null),
  ('act-public','act-public',true,20971520,'{application/pdf,image/webp,image/jpeg,image/png}'::text[]),
  ('wi-images','wi-images',true,null,null),
  ('act-cfo','act-cfo',false,5242880,'{image/webp,image/jpeg,image/png}'::text[]),
  ('act-kyt','act-kyt',false,10485760,'{image/webp,image/jpeg,image/png,video/mp4,video/quicktime,video/webm,video/3gpp}'::text[]),
  ('act-kaizen','act-kaizen',false,5242880,'{image/webp,image/jpeg,image/png}'::text[]),
  ('act-qcc','act-qcc',false,5242880,'{image/webp,image/jpeg,image/png}'::text[]),
  ('su-public','su-public',true,2097152,'{image/webp,image/jpeg,image/png}'::text[])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Allow authenticated uploads" on storage.objects;
create policy "Allow authenticated uploads" on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'employee-photos'::text));
drop policy if exists "Allow public viewing" on storage.objects;
create policy "Allow public viewing" on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'employee-photos'::text));
drop policy if exists "Public Access" on storage.objects;
create policy "Public Access" on storage.objects as PERMISSIVE for ALL to authenticated using ((bucket_id = 'employee-photos'::text));
drop policy if exists "Signatures publicly readable" on storage.objects;
create policy "Signatures publicly readable" on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'signatures'::text));
drop policy if exists "Users can manage own signature" on storage.objects;
create policy "Users can manage own signature" on storage.objects as PERMISSIVE for ALL to public using (((bucket_id = 'signatures'::text) AND ((auth.uid())::text = (storage.foldername(name))[1]))) with check (((bucket_id = 'signatures'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));
drop policy if exists act_cfo_delete on storage.objects;
create policy act_cfo_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'act-cfo'::text) AND ( SELECT has_perm('act_cfo:manage'::text) AS has_perm)));
drop policy if exists act_cfo_insert on storage.objects;
create policy act_cfo_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'act-cfo'::text) AND (name ~~ 'bill/%'::text) AND ( SELECT has_perm('act_cfo:manage'::text) AS has_perm)));
drop policy if exists act_cfo_read on storage.objects;
create policy act_cfo_read on storage.objects as PERMISSIVE for SELECT to authenticated using ((bucket_id = 'act-cfo'::text));
drop policy if exists act_cfo_update on storage.objects;
create policy act_cfo_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'act-cfo'::text) AND ( SELECT has_perm('act_cfo:manage'::text) AS has_perm)));
drop policy if exists act_kaizen_delete on storage.objects;
create policy act_kaizen_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'act-kaizen'::text) AND ((owner = auth.uid()) OR ( SELECT has_perm('act_kaizen:manage'::text) AS has_perm))));
drop policy if exists act_kaizen_insert on storage.objects;
create policy act_kaizen_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'act-kaizen'::text) AND (name ~~ 'photo/%'::text) AND ( SELECT (has_perm('act_kaizen:manage'::text) OR has_perm('act_kaizen:submit'::text) OR has_perm('act_kaizen:approve'::text)))));
drop policy if exists act_kaizen_read on storage.objects;
create policy act_kaizen_read on storage.objects as PERMISSIVE for SELECT to authenticated using ((bucket_id = 'act-kaizen'::text));
drop policy if exists act_kyt_delete on storage.objects;
create policy act_kyt_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'act-kyt'::text) AND ((owner = auth.uid()) OR ( SELECT has_perm('act_kyt:manage'::text) AS has_perm))));
drop policy if exists act_kyt_insert on storage.objects;
create policy act_kyt_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'act-kyt'::text) AND ((name ~~ 'photo/%'::text) OR (name ~~ 'video/%'::text)) AND ( SELECT (has_perm('act_kyt:manage'::text) OR has_perm('act_kyt:submit'::text)))));
drop policy if exists act_kyt_read on storage.objects;
create policy act_kyt_read on storage.objects as PERMISSIVE for SELECT to authenticated using ((bucket_id = 'act-kyt'::text));
drop policy if exists act_public_action_write on storage.objects;
create policy act_public_action_write on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'act-public'::text) AND (name ~~ '5s/action/%'::text) AND ( SELECT act02_can_upload_action() AS act02_can_upload_action)));
drop policy if exists act_public_delete on storage.objects;
create policy act_public_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'act-public'::text) AND ( SELECT has_perm('act_5s:manage'::text) AS has_perm)));
drop policy if exists act_public_read on storage.objects;
create policy act_public_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'act-public'::text));
drop policy if exists act_public_smf_delete on storage.objects;
create policy act_public_smf_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'act-public'::text) AND (name ~~ 'smf/%'::text) AND ( SELECT has_perm('act_smf:manage'::text) AS has_perm)));
drop policy if exists act_public_smf_update on storage.objects;
create policy act_public_smf_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'act-public'::text) AND (name ~~ 'smf/%'::text) AND ( SELECT has_perm('act_smf:manage'::text) AS has_perm)));
drop policy if exists act_public_smf_write on storage.objects;
create policy act_public_smf_write on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'act-public'::text) AND (name ~~ 'smf/%'::text) AND ( SELECT has_perm('act_smf:manage'::text) AS has_perm)));
drop policy if exists act_public_std_write on storage.objects;
create policy act_public_std_write on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'act-public'::text) AND (name ~~ '5s/std/%'::text) AND ( SELECT act02_is_member() AS act02_is_member)));
drop policy if exists act_public_update on storage.objects;
create policy act_public_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'act-public'::text) AND ( SELECT has_perm('act_5s:manage'::text) AS has_perm)));
drop policy if exists act_public_write on storage.objects;
create policy act_public_write on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'act-public'::text) AND ( SELECT has_perm('act_5s:manage'::text) AS has_perm)));
drop policy if exists act_qcc_delete on storage.objects;
create policy act_qcc_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'act-qcc'::text) AND ((owner = auth.uid()) OR ( SELECT has_perm('act_qcc:manage'::text) AS has_perm))));
drop policy if exists act_qcc_insert on storage.objects;
create policy act_qcc_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'act-qcc'::text) AND (name ~~ 'photo/%'::text) AND ( SELECT (has_perm('act_qcc:manage'::text) OR has_perm('act_qcc:submit'::text)))));
drop policy if exists act_qcc_read on storage.objects;
create policy act_qcc_read on storage.objects as PERMISSIVE for SELECT to authenticated using ((bucket_id = 'act-qcc'::text));
drop policy if exists action_images_delete on storage.objects;
create policy action_images_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'action-images'::text));
drop policy if exists action_images_read on storage.objects;
create policy action_images_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'action-images'::text));
drop policy if exists action_images_update on storage.objects;
create policy action_images_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'action-images'::text)) with check ((bucket_id = 'action-images'::text));
drop policy if exists action_images_write on storage.objects;
create policy action_images_write on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'action-images'::text));
drop policy if exists "auth delete part-images" on storage.objects;
create policy "auth delete part-images" on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'part-images'::text));
drop policy if exists "auth upload part-images" on storage.objects;
create policy "auth upload part-images" on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'part-images'::text));
drop policy if exists avatars_own_delete on storage.objects;
create policy avatars_own_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
drop policy if exists avatars_own_insert on storage.objects;
create policy avatars_own_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
drop policy if exists avatars_own_update on storage.objects;
create policy avatars_own_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text))) with check (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
drop policy if exists avatars_public_read on storage.objects;
create policy avatars_public_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'avatars'::text));
drop policy if exists emp_signature_delete on storage.objects;
create policy emp_signature_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'signatures'::text) AND ((storage.foldername(name))[1] = 'emp'::text) AND ( SELECT has_perm('employees:edit'::text) AS has_perm)));
drop policy if exists emp_signature_insert on storage.objects;
create policy emp_signature_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'signatures'::text) AND ((storage.foldername(name))[1] = 'emp'::text) AND ( SELECT has_perm('employees:edit'::text) AS has_perm)));
drop policy if exists emp_signature_update on storage.objects;
create policy emp_signature_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'signatures'::text) AND ((storage.foldername(name))[1] = 'emp'::text) AND ( SELECT has_perm('employees:edit'::text) AS has_perm)));
drop policy if exists feedback_images_delete on storage.objects;
create policy feedback_images_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'feedback-images'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['admin'::user_role, 'manager'::user_role]))))))));
drop policy if exists feedback_images_read on storage.objects;
create policy feedback_images_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'feedback-images'::text));
drop policy if exists feedback_images_write on storage.objects;
create policy feedback_images_write on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'feedback-images'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
drop policy if exists four_m_images_insert on storage.objects;
create policy four_m_images_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'four-m-images'::text));
drop policy if exists four_m_images_select on storage.objects;
create policy four_m_images_select on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'four-m-images'::text));
drop policy if exists mkt_files_delete on storage.objects;
create policy mkt_files_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'mkt-files'::text));
drop policy if exists mkt_files_read on storage.objects;
create policy mkt_files_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'mkt-files'::text));
drop policy if exists mkt_files_update on storage.objects;
create policy mkt_files_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'mkt-files'::text));
drop policy if exists mkt_files_write on storage.objects;
create policy mkt_files_write on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'mkt-files'::text));
drop policy if exists npi_files_delete on storage.objects;
create policy npi_files_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'npi-files'::text));
drop policy if exists npi_files_read on storage.objects;
create policy npi_files_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'npi-files'::text));
drop policy if exists npi_files_update on storage.objects;
create policy npi_files_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'npi-files'::text));
drop policy if exists npi_files_write on storage.objects;
create policy npi_files_write on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'npi-files'::text));
drop policy if exists ojt_files_delete on storage.objects;
create policy ojt_files_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'ojt-files'::text));
drop policy if exists ojt_files_read on storage.objects;
create policy ojt_files_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'ojt-files'::text));
drop policy if exists ojt_files_update on storage.objects;
create policy ojt_files_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'ojt-files'::text));
drop policy if exists ojt_files_write on storage.objects;
create policy ojt_files_write on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'ojt-files'::text));
drop policy if exists pe_images_delete on storage.objects;
create policy pe_images_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'pe-images'::text));
drop policy if exists pe_images_read on storage.objects;
create policy pe_images_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'pe-images'::text));
drop policy if exists pe_images_update on storage.objects;
create policy pe_images_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'pe-images'::text));
drop policy if exists pe_images_write on storage.objects;
create policy pe_images_write on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'pe-images'::text));
drop policy if exists pm_images_authenticated_delete on storage.objects;
create policy pm_images_authenticated_delete on storage.objects as PERMISSIVE for DELETE to authenticated using ((bucket_id = 'pm-images'::text));
drop policy if exists pm_images_authenticated_insert on storage.objects;
create policy pm_images_authenticated_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'pm-images'::text));
drop policy if exists pm_images_authenticated_select on storage.objects;
create policy pm_images_authenticated_select on storage.objects as PERMISSIVE for SELECT to authenticated using ((bucket_id = 'pm-images'::text));
drop policy if exists pm_images_authenticated_update on storage.objects;
create policy pm_images_authenticated_update on storage.objects as PERMISSIVE for UPDATE to authenticated using ((bucket_id = 'pm-images'::text));
drop policy if exists "public read storage" on storage.objects;
create policy "public read storage" on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'part-images'::text));
drop policy if exists qa_drawings_delete on storage.objects;
create policy qa_drawings_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'qa-drawings'::text) AND ( SELECT has_perm('qa:manage'::text) AS has_perm)));
drop policy if exists qa_drawings_insert on storage.objects;
create policy qa_drawings_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'qa-drawings'::text) AND ( SELECT has_perm('qa:manage'::text) AS has_perm)));
drop policy if exists qa_drawings_read on storage.objects;
create policy qa_drawings_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'qa-drawings'::text));
drop policy if exists qa_drawings_update on storage.objects;
create policy qa_drawings_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'qa-drawings'::text) AND ( SELECT has_perm('qa:manage'::text) AS has_perm)));
drop policy if exists su_public_delete on storage.objects;
create policy su_public_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'su-public'::text) AND ( SELECT has_perm('su:store'::text) AS has_perm)));
drop policy if exists su_public_read on storage.objects;
create policy su_public_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'su-public'::text));
drop policy if exists su_public_update on storage.objects;
create policy su_public_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'su-public'::text) AND ( SELECT has_perm('su:store'::text) AS has_perm)));
drop policy if exists su_public_write on storage.objects;
create policy su_public_write on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'su-public'::text) AND ( SELECT has_perm('su:store'::text) AS has_perm)));
drop policy if exists wi_images_read on storage.objects;
create policy wi_images_read on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'wi-images'::text));
drop policy if exists wi_images_update on storage.objects;
create policy wi_images_update on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'wi-images'::text) AND has_perm('wi:edit'::text)));
drop policy if exists wi_images_write on storage.objects;
create policy wi_images_write on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'wi-images'::text) AND has_perm('wi:edit'::text)));

reset search_path;

-- ── ผล (ไม่ตรง = ล้มทั้งก้อน) ──
do $$
declare nb int; nm int; nx int; nk int; nchg int;
begin
  select count(*) into nb from storage.buckets where id in ('employee-photos','part-images','signatures','four-m-images','pm-images',
    'qa-drawings','avatars','pe-images','npi-files','feedback-images','action-images','ojt-files','mkt-files','act-public','wi-images',
    'act-cfo','act-kyt','act-kaizen','act-qcc','su-public');
  select count(*) into nm from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects'
     and policyname in (select n from _main_pol);
  select count(*) into nx from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects'
     and policyname not in (select n from _main_pol) and policyname not in (select n from _dr_pol) and policyname not like 'grp\_%';
  select count(*) into nk from _pol_keep;
  select count(*) into nchg from _pol_keep o where not exists (
     select 1 from pg_catalog.pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects'
        and p.policyname = o.policyname and p.cmd = o.cmd and p.permissive = o.permissive and p.roles::text = o.r
        and coalesce(p.qual, '') = o.q and coalesce(p.with_check, '') = o.w);
  raise notice 'bucket Main % / 20 · policy Main % / 77 · policy นอกรายชื่อ % (ต้อง 0) · policy DR+กรุ๊ป % ตัว เปลี่ยน % (ต้อง 0)',
    nb, nm, nx, nk, nchg;
  if nb <> 20 or nm <> 77 or nx <> 0 or nchg <> 0 then
    raise exception 'ผลไม่ตรง — ไม่บันทึก';
  end if;
end $$;
