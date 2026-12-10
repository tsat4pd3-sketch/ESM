-- ✅ apply แล้ว 2026-12-10 (MAIN · ผ่าน MCP · ตรวจกลับ: 1 แถว · form_code ว่าง · ช่องเซ็น 3)
-- ทะเบียนเอกสาร: ใบงานมาตรฐาน (Standardized Work Combination Table) — ปุ่ม 🖨️ ใน กิจกรรม › Lean › VSM › Standard Work
--   (/activity-lean?tab=vsm&sec=stdwork · src/lib/leanStdWorkPrint.js) · ที่มา = ชีท standardwork ใน LEANTOOLS.xlsm
-- ★ MAIN ("MAIN" · ewhdfqwfwofivojtsizn) · additive ล้วน (insert 1 แถว)
-- form_code = null โดยตั้งใจ — ยังไม่มีเลขฟอร์มทางการ · doc_control ตั้งเลข/Rev/ช่องเซ็นที่ /doc-forms เอง (ห้าม hardcode)
-- ช่องเซ็น 3 ช่อง ตามลำดับในใบ Excel (PREPARED · CHECKED · APPROVED) · A4 แนวนอน 1 หน้า = 10 ขั้นตอน (layout ล็อก)
insert into doc_forms (doc_key, title, form_code, paper, used_route, sig_blocks, paper_size, orientation, layout_locked) values
  ('lean_standard_work', 'ใบงานมาตรฐาน (Standardized Work Combination Table)', null, 'A4 แนวนอน',
   '/activity-lean?tab=vsm&sec=stdwork', '["Prepared","Checked","Approved"]'::jsonb, 'A4', 'landscape', true)
on conflict (doc_key) do nothing;
-- ตรวจผล: select doc_key, title, form_code, sig_blocks from doc_forms where doc_key = 'lean_standard_work';
-- Rollback: delete from doc_forms where doc_key = 'lean_standard_work';
