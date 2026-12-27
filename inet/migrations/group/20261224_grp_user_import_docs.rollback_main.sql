-- ══ INET เท่านั้น — ย้อน 20261224b (revert โค้ดก่อน) ══
do $$ begin
  if current_database() <> 'thai_summit_esm' then raise exception 'STOP: ไฟล์นี้สำหรับฐาน INET thai_summit_esm เท่านั้น'; end if;
end $$;
delete from public.doc_forms where doc_key in ('csv_user_import_template', 'csv_user_import_result');
