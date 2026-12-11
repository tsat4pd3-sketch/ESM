-- 🏭 ธง "ประเภทนี้เป็นเครื่องจักรจริงไหม" ที่ทะเบียนประเภท (2026-12-11 · คำสั่ง user)
-- project: DR "Product DB" (eyhclzkifitbhbljgoav) · apply แล้วผ่าน MCP 11/12
--
-- เดิมแยกได้แค่ "รายเครื่อง" (machines.equipment_kind = machine/die/jig/facility)
-- ⇒ ตั้งชนิดผิดทีเดียว อุปกรณ์ทั่วไปหลุดเข้าสูตร MTTR/MTBF/MTTA/TPM breakdown ทันที
--   โดยทะเบียนประเภทไม่ได้ช่วยกันอะไรเลย (41 แถว มี "QA ตรวจชิ้นงาน" · "Gripper" · "PAN" ปนอยู่)
--
-- 🔴 default = true โดยตั้งใจ: ของเดิมทุกแถวยัง "นับ" เหมือนเดิม ⇒ พฤติกรรมวันนี้ไม่เปลี่ยนเลย
--    การตัดออกเป็น opt-in ที่ทีมซ่อมบำรุงกดเอง ไม่ใช่ระบบเดาให้
-- 🔴 ตัวกรองหลักยังเป็น machines.equipment_kind เหมือนเดิม — ธงนี้เป็น "ตาข่ายชั้นที่ 2"
--
-- ย้อนกลับ: alter table public.machine_types drop column counts_as_machine;
--   (โค้ดฝั่งจออ่านแบบ tolerant — ไม่มีคอลัมน์ = ไม่โชว์ช่อง + ไม่กรอง = พฤติกรรมเดิม)
alter table public.machine_types
  add column if not exists counts_as_machine boolean not null default true;

comment on column public.machine_types.counts_as_machine is
  'ประเภทนี้นับเป็น "เครื่องจักรจริง" ไหม — false = อุปกรณ์ทั่วไป ไม่เข้าสูตร MTTR/MTBF/MTTA/TPM breakdown (ตัวกรองหลักยังเป็น machines.equipment_kind · ธงนี้เป็นตาข่ายชั้น 2 กันตั้งชนิดผิด)';

-- เช็คผล:
--   select label, counts_as_machine from public.machine_types order by sort_order, label;
--   select count(*) filter (where counts_as_machine) as นับ,
--          count(*) filter (where not counts_as_machine) as ไม่นับ from public.machine_types;
