-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- 📑 Smart Factory → จุด OEE → หน้า Production-Summary (ตาม PowerPoint "Production - 800Ton - Menu") ปุ่ม Export CSV
--    ขึ้นทะเบียน /doc-forms (กฎ: เอกสาร export ทุกตัวต้อง register · เลขฟอร์มอยู่ที่ชื่อไฟล์) (2026-12-06 · loop smf01)
-- ตรวจผล:
--   select doc_key, title, used_route, is_active from public.doc_forms where doc_key = 'csv_smf_prod_summary';   -- 1 แถว
-- ย้อนกลับ (revert โค้ดก่อน):
--   delete from public.doc_forms where doc_key = 'csv_smf_prod_summary';

insert into public.doc_forms (doc_key, title, used_route, is_active)
select 'csv_smf_prod_summary', 'Smart Factory · Production-Summary รายงานการบันทึกข้อมูลรายวัน (CSV)', '/activity-smart', true
 where not exists (select 1 from public.doc_forms d where d.doc_key = 'csv_smf_prod_summary');
