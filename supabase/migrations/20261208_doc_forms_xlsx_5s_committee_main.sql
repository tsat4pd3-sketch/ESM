-- ทะเบียนเอกสาร: Excel "สรุปผลการตรวจประเมินพื้นที่ 5ส โดยคณะกรรมการ (Committee Audit)" (2026-12-08 · คำสั่ง user · loop smf01)
-- ★ Apply on MAIN ("MAIN" · ewhdfqwfwofivojtsizn) — additive ล้วน · form_code = null = ชื่อไฟล์/หัวกระดาษเดิม จนกว่า doc_control ตั้งเลข
-- ปุ่ม: /activity-5s › Dashboard › Tool Bar "Export" · โค้ด src/lib/fiveSCommitteeExcel.js (ยังไม่ลงแถวนี้ = ใช้ค่าในโค้ด ไม่พัง)
insert into doc_forms (doc_key, title, form_code) values
  ('xlsx_5s_committee_summary', 'สรุปผลการตรวจประเมินพื้นที่ 5ส โดยคณะกรรมการ (Committee Audit)', null)
on conflict (doc_key) do nothing;
-- ตรวจผล: select doc_key, title, form_code from doc_forms where doc_key = 'xlsx_5s_committee_summary';   -- 1 แถว
-- Rollback: delete from doc_forms where doc_key = 'xlsx_5s_committee_summary';
