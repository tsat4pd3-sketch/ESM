-- ══ 🔔 นโยบาย QA ของประเภท downtime ══  2026-12-04
-- Project: DR (ชื่อในจอ Supabase = "Product DB" · eyhclzkifitbhbljgoav)
-- คำสั่ง user: ดาวไทม์ที่เกี่ยวกับคุณภาพต้องแจ้ง QA + มี workflow ให้ QA ปล่อยผลิตต่อ
--   และตอนตั้งประเภทดาวไทม์ในข้อมูลหลักต้องเลือกได้ว่าแบบไหนแจ้ง QA แบบไหนไม่แจ้ง
--
-- เฟส 1 = แค่ช่องในทะเบียน (ยังไม่มีการแจ้งเตือน/ล็อก — เฟส 2-3)
--   'none'   = ไม่เกี่ยว QA
--   'notify' = แจ้ง QA อย่างเดียว
--   'hold'   = แจ้ง QA + ปิดดาวไทม์ไม่ได้จนกว่า QA ปล่อย
--   null     = ยังไม่มีใครตั้ง (≠ none) → พฤติกรรมเดิม
-- 🔴 ไม่มี default · ไม่ seed ค่าเดาจากชื่อประเภท (admin ตั้งเอง)
-- ผลกับของเดิม: คอลัมน์ nullable ใหม่ ⇒ ทุกแถวเดิม = null = พฤติกรรมเดิม · โค้ดเก่าไม่รู้จักก็ไม่พัง
-- RLS/GRANT: ตารางเดิม policy ระดับแถวคุมทั้งแถวอยู่แล้ว ไม่ต้องเพิ่ม
--
-- ย้อนกลับ: alter table public.dr_downtime_types drop column if exists qa_policy;
-- เจ้าของกฎฝั่งจอ: src/utils/dtQaPolicy.js

alter table public.dr_downtime_types
  add column if not exists qa_policy text;

alter table public.dr_downtime_types
  drop constraint if exists dr_downtime_types_qa_policy_chk;
alter table public.dr_downtime_types
  add constraint dr_downtime_types_qa_policy_chk
  check (qa_policy is null or qa_policy in ('none', 'notify', 'hold'));

comment on column public.dr_downtime_types.qa_policy is
  'นโยบาย QA ของประเภทนี้ — none=ไม่เกี่ยว · notify=แจ้ง QA · hold=แจ้ง QA + รอ QA ปล่อยก่อนปิดดาวไทม์ · null=ยังไม่ตั้ง (ห้ามเดาเป็น none) · อ่านผ่าน src/utils/dtQaPolicy.js';
