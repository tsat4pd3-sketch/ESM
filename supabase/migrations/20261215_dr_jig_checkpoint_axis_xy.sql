-- 📏 ไกด์พินวัด 2 แกน X,Y → ตัดสินที่ค่าเฉลี่ย (15/12 · คำสั่ง user) · project DR (Product DB · eyhclzkifitbhbljgoav)
-- jig_checkpoints.axis เพิ่มค่า 'XY' = หัวข้อ Variable ข้อเดียวกรอก 2 ช่อง X (value_1) · Y (value_2) · value_3 = null
-- ขยายชุดค่าที่รับได้อย่างเดียว — แถวเดิม (null/X/Y) ผ่านเหมือนเดิม · ตรรกะอยู่ src/utils/cpReadings.js
-- ย้อนกลับ (ต้องไม่มีแถว 'XY' ก่อน):
--   alter table public.jig_checkpoints drop constraint jig_checkpoints_axis_check;
--   alter table public.jig_checkpoints add constraint jig_checkpoints_axis_check check (axis is null or axis = any (array['X','Y']));
alter table public.jig_checkpoints drop constraint if exists jig_checkpoints_axis_check;
alter table public.jig_checkpoints add constraint jig_checkpoints_axis_check
  check (axis is null or axis = any (array['X'::text, 'Y'::text, 'XY'::text]));
