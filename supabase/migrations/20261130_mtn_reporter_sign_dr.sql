-- ✍️ ลายเซ็นผู้แจ้ง (ผู้ออก M/O) บนใบ MO — DR project "Product DB" (eyhclzkifitbhbljgoav)
--
-- 🔴 ปัญหาที่แก้ (30/11 · user แจ้งจากใบจริง O-MTN.2026/11-8 "ไม่มีลายเซ็นผู้แจ้ง MO"):
--    ช่อง "ผู้ออก M/O" บนใบพิมพ์ FM-MTN-006 ดึงรูปลายเซ็น **จากโปรไฟล์ได้ทางเดียว**
--    (`signUrlOf(reported_by_uid, null, sigByUid)` — ส่งค่าสำรองเป็น null เพราะไม่มีคอลัมน์ให้เก็บ)
--    คนแจ้งที่ยังไม่ได้ตั้งลายเซ็นในโปรไฟล์ ⇒ ช่องว่างถาวร แก้ย้อนหลังไม่ได้
--    (ทุกขั้นอื่นมีคอลัมน์สำรองหมด: dept_manager_sign · mtn_head_sign · approve_sign ·
--     cost_mgr_sign · checker_sign · ho_sign · plant_manager_sign — ขาดแค่ผู้แจ้ง)
--
-- ขอบเขต: คอลัมน์ nullable ตัวเดียว · ไม่มี default · ไม่แตะ RLS/GRANT/trigger
--   ⇒ ย้อนได้ด้วย `alter table public.mtn_orders drop column reporter_sign;` โดยของเดิมไม่พัง
--   ⇒ ใบเก่าที่ไม่มีค่า = พฤติกรรมเดิมเป๊ะ (ถอยไปดึงลายเซ็นจากโปรไฟล์)
--
-- 🔴 เขียนค่าเฉพาะตอนผู้แจ้ง "วาดสด" ในฟอร์มแจ้งซ่อมเท่านั้น
--    ห้ามก๊อป URL ลายเซ็นโปรไฟล์มาแช่ไว้ที่นี่ — โปรไฟล์เปลี่ยนลายเซ็น = ไฟล์เดิมถูกลบ
--    ใบที่แช่ URL ไว้จะกลายเป็นรูปเสียเงียบๆ (เหตุผลเต็มใน src/utils/signResolve.js)

alter table public.mtn_orders
  add column if not exists reporter_sign text;

comment on column public.mtn_orders.reporter_sign is
  'ลายเซ็นผู้แจ้ง (ผู้ออก M/O) ที่วาดสดตอนเปิดใบ — ใช้เป็นค่าสำรองเมื่อโปรไฟล์ผู้แจ้งไม่มีลายเซ็น · ห้ามเก็บ URL ลายเซ็นโปรไฟล์';

-- ── คิวรีตรวจผล ──
-- select column_name, data_type, is_nullable
-- from information_schema.columns
-- where table_schema='public' and table_name='mtn_orders' and column_name='reporter_sign';
