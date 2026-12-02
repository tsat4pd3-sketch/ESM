-- ════════════════════════════════════════════════════════════════════════════════════════
-- 📸 snapshot ที่ 5 — แช่ "สังกัด ณ วันนั้น" ลงใบเช็คชื่อ (MAIN · 2026-12-02 · คำสั่ง user "ทำข้อ 2")
--
-- ปัญหา (วัดจาก audit_log 90 วัน): พนักงาน **387 คนจาก 421 ถูกย้ายสังกัด** รวม 757 ครั้ง
--   (เปลี่ยนไลน์ 257 · โหนดผัง 469 · ทีม 110 · ส่วนงาน 56)
--   แต่ `daily_production_logs` เก็บแค่ `employee_id` ⇒ ทุกจอที่สรุป "ย้อนหลังรายหน่วย"
--   (คนมา/ขาด/OT/PPE) join ทะเบียนวันนี้ ⇒ **ย้ายคน 1 คน = ยอดของเดือนก่อนย้ายตามไปทั้งก้อน**
--   ใบเช็คชื่อยังถูกทุกใบ แต่ "ใครอยู่หน่วยไหนตอนนั้น" หายไป ⇒ ไม่มีใครเห็นว่าเลขเปลี่ยน
--
-- 🔴 เก็บ "สังกัดที่ใช้ตอนนั้น" ไม่ใช่ผลลัพธ์ — กฎเดียวกับ snapshot 1-4:
--      ว่าง (null) = ถอยไป join ทะเบียนสดเหมือนเดิมเป๊ะ (ห้ามบล็อก · ห้าม backfill ใบเก่า)
--      มีค่าแล้ว = **ชนะทะเบียนสดเสมอ** (`src/utils/checkinUnit.js`)
-- 🔴 additive ล้วน · nullable · ไม่มี default ⇒ โค้ดทำงานได้ทั้งก่อน/หลัง apply
--      rollback = `alter table ... drop column ...` (ไม่กระทบแถวเดิม)
-- ⚠️ `assigned_line` (= id จุดงาน) ตรึงอยู่แล้วตั้งแต่เดิม — คนละแกนกับสังกัดองค์กร ห้ามปน
-- ════════════════════════════════════════════════════════════════════════════════════════

alter table public.daily_production_logs
  add column if not exists emp_section     text,
  add column if not exists emp_team        text,
  add column if not exists emp_line_id     integer,
  add column if not exists emp_org_node_id uuid;

comment on column public.daily_production_logs.emp_section is
  'ส่วนงานของพนักงาน ณ วันที่เช็คชื่อ — null = ยังไม่ตรึง ให้ join employees.section สด · utils/checkinUnit.js';
comment on column public.daily_production_logs.emp_team is
  'ทีม (A/B/C) ณ วันที่เช็คชื่อ — null = ยังไม่ตรึง ให้ join employees.team สด';
comment on column public.daily_production_logs.emp_line_id is
  'ไลน์ที่สังกัด ณ วันที่เช็คชื่อ — null = ยังไม่ตรึง ให้ join employees.line_id สด · คนละตัวกับ assigned_line (id จุดงาน)';
comment on column public.daily_production_logs.emp_org_node_id is
  'โหนดผังองค์กร ณ วันที่เช็คชื่อ — null = ยังไม่ตรึง ให้ join employees.org_node_id สด';
