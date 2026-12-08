-- ════════════════════════════════════════════════════════════════════════════════════════
-- 📸 snapshot ที่ 4 — แช่ "คำตัดสินของทะเบียนประเภท" ลงรายแถว (DR · 2026-12-01 · คำสั่ง user)
--
-- ปัญหา (วัดจริง 01/12): `dr_downtime_types` 92 แถว **แก้ไป 63 แถวใน 90 วัน** ·
--   `dr_defect_types` 32 แถว **แก้ 27 แถว** · แต่ใบ downtime/ของเสีย **ไม่เก็บคำตัดสินของวันนั้น**
--   ⇒ แก้ทะเบียนวันนี้ = %A/%Q ของกะที่ปิดไปแล้วขยับเงียบๆ
--   เคสจริงที่วัดได้: แก้ 15 ชนิด 16-18/11 กระทบ downtime ของกะเก่า **3,604 แถว**
--   (เล่นย้อนด้วยหมวดเดิม +198 กะ · ด้วยเพดานเดิม +64 กะ · 📄 docs/modules/oee.md)
--
-- 🔴 เก็บ "input ที่ใช้คิด" ไม่ใช่ผลลัพธ์ — กฎเดียวกับ ct_snapshot/break_snapshot/close_input_snapshot:
--      ว่าง (null) = ถอยไปอ่านทะเบียนสดเหมือนเดิมเป๊ะ (ห้ามบล็อก · ห้าม backfill กะเก่า)
--      มีค่าแล้ว = **ชนะทะเบียนสดเสมอ** (`src/utils/oee.js` §snapshot ที่ 4)
-- 🔴 additive ล้วน · nullable · ไม่มี default ⇒ โค้ดทำงานได้ทั้งก่อน/หลัง apply
--      rollback = `alter table ... drop column ...` (ไม่กระทบแถวเดิม)
-- ════════════════════════════════════════════════════════════════════════════════════════

alter table public.downtime_logs
  add column if not exists dt_category         text,
  add column if not exists dt_planned_cap_min  numeric;

alter table public.defect_logs
  add column if not exists excl_from_q         boolean;

comment on column public.downtime_logs.dt_category is
  'หมวดของประเภท downtime ที่ตรึงไว้ตอนปิดกะ (planned/unplanned) — null = ยังไม่ตรึง ให้อ่าน dr_downtime_types สด · oee.js §snapshot ที่ 4';
comment on column public.downtime_logs.dt_planned_cap_min is
  'เพดานนาที "หยุดตามแผน" ที่ตรึงไว้ตอนปิดกะ — null = ยังไม่ตรึง ให้อ่าน dr_downtime_types.planned_cap_min สด';
comment on column public.defect_logs.excl_from_q is
  'ธง "ทั้งประเภทเป็นงานทดลอง" ที่ตรึงไว้ตอนปิดกะ — null = ยังไม่ตรึง ให้อ่าน dr_defect_types.excl_from_q สด · คนละตัวกับ is_trial (รายใบ)';
