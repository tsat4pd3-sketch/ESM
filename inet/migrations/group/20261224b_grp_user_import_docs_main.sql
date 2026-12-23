-- ══ INET เท่านั้น (ฐาน thai_summit_esm · ระบบกรุ๊ป) — ห้ามลง Supabase ══
-- 📑 ขึ้นทะเบียน /doc-forms ให้ไฟล์ของ "นำเข้าบัญชีผู้ใช้จาก CSV" (/add-user · 24/12 คำสั่ง user)
--    กฎ: เอกสาร export ทุกตัวต้อง register · เลขฟอร์มอยู่ที่ชื่อไฟล์ (docs/modules/doc-forms.md)
-- ตรวจผล:
--   select doc_key, title, used_route, is_active from public.doc_forms where doc_key like 'csv_user_import_%';   -- 2 แถว
-- ย้อน: 20261224_grp_user_import_docs.rollback_main.sql
do $$ begin
  if current_database() <> 'thai_summit_esm' then raise exception 'STOP: ไฟล์นี้สำหรับฐาน INET thai_summit_esm เท่านั้น'; end if;
end $$;

insert into public.doc_forms (doc_key, title, used_route, is_active)
select 'csv_user_import_template', 'จัดการผู้ใช้งาน · ไฟล์ต้นแบบนำเข้าบัญชีผู้ใช้ (CSV · 1 ไฟล์ต่อบริษัท)', '/add-user', true
 where not exists (select 1 from public.doc_forms d where d.doc_key = 'csv_user_import_template');

insert into public.doc_forms (doc_key, title, used_route, is_active)
select 'csv_user_import_result', 'จัดการผู้ใช้งาน · ผลนำเข้าบัญชีผู้ใช้ + รหัสผ่านตั้งต้น (CSV)', '/add-user', true
 where not exists (select 1 from public.doc_forms d where d.doc_key = 'csv_user_import_result');

select doc_key, title from public.doc_forms where doc_key like 'csv_user_import_%' order by doc_key;
