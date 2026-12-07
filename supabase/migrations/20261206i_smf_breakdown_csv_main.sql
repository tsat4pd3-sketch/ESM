-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- 📑 Smart Factory → จุด OEE → หน้า Breakdown (ตาม PowerPoint หน้า Edit-Downtime "BREAKDOWN") ปุ่ม Export
--    ขึ้นทะเบียน /doc-forms (กฎ: เอกสาร export ทุกตัวต้อง register · เลขฟอร์มอยู่ที่ชื่อไฟล์) (2026-12-06 · loop smf01)
-- ตรวจผล:
--   select doc_key, title, used_route, is_active from public.doc_forms where doc_key = 'csv_smf_breakdown';   -- 1 แถว
-- ย้อนกลับ (revert โค้ดก่อน):
--   delete from public.doc_forms where doc_key = 'csv_smf_breakdown';

insert into public.doc_forms (doc_key, title, used_route, is_active)
select 'csv_smf_breakdown', 'Smart Factory · Breakdown list รายการ downtime ของไลน์ (CSV)', '/activity-smart', true
 where not exists (select 1 from public.doc_forms d where d.doc_key = 'csv_smf_breakdown');
