-- ทะเบียนเอกสาร: ส่งออกจาก "แดชบอร์ดลากวาง" (เฟส A แบบ Power BI · 2026-12-15 · คำสั่ง user "เริ่มเฟส A")
--   ① Excel ข้อมูลของการ์ด (ปุ่ม ⬇ Excel ใต้การ์ดสร้างเอง) · ② หน้าพิมพ์ทั้งแดชบอร์ด/PDF (ปุ่ม 🖨 PDF)
--   หน้า: /workflows?tab=dash · /workflow-designer?tab=dash · โค้ด src/lib/wfDashExport.js
-- ★ Apply on MAIN ("MAIN" · ewhdfqwfwofivojtsizn) — additive ล้วน (insert 2 แถว) · ยังไม่ลงแถว = ใช้ชื่อไฟล์/หัวเดิมในโค้ด ไม่พัง
-- form_code = null โดยตั้งใจ — ยังไม่มีเลขฟอร์มทางการ · doc_control ตั้งเลข/Rev ที่ /doc-forms เอง (ห้าม hardcode)
insert into doc_forms (doc_key, title, form_code) values
  ('xlsx_wf_dash_card', 'ข้อมูลการ์ดแดชบอร์ด (Excel)', null),
  ('wf_dash_print', 'แดชบอร์ด (พิมพ์ / PDF)', null)
on conflict (doc_key) do nothing;
-- ตรวจผล: select doc_key, title, form_code from doc_forms where doc_key in ('xlsx_wf_dash_card', 'wf_dash_print');   -- 2 แถว
-- Rollback: delete from doc_forms where doc_key in ('xlsx_wf_dash_card', 'wf_dash_print');
