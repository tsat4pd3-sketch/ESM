-- ════════════════════════════════════════════════════════════════════════════
-- ทีม PM ใหม่ "PD TECH (PM)" — แผน PM ของช่างเทคนิคประจำไลน์ฝ่ายผลิต (2026-12-22 · คำสั่ง user)
-- Project: DR ("Product DB" · eyhclzkifitbhbljgoav)
--
-- ที่มา: PM มีแต่ของช่าง MTN / JIG MTN / DIE MTN · ฝ่ายผลิตเป็น AM (ทีม production)
--        ⇒ ช่างเทคนิคประจำไลน์ที่มีงาน PM ตามรอบเวลาไม่มีที่ลงแผน
-- ตัดสินแล้ว (user):
--   · ทีมใหม่ kind='pm' · ไม่จำกัดชนิดอุปกรณ์ (equip_type null — เครื่องเดียวกับที่ MTN/JIG ดู แต่ PM คนละแบบ)
--   · ไม่รับใบแจ้งซ่อม (MO) — mo_code null · ฝั่งโค้ดตัดทีมนี้ออกจากจอ MO (`isMoTeam` · `utils/pmOnlyTeams.js`)
--   · สมาชิก = ติ๊กรายคนที่ /add-user (profiles.mtn_teams · Main) — ไม่ย้ายใครออกจากทีม production
--
-- ย้อนกลับ (ลบทีมได้เมื่อยังไม่มี checklist ของทีมนี้):
--   delete from public.mtn_teams where key = 'pd_tech';
--   alter table public.checklists drop constraint checklists_department_check;
--   alter table public.checklists add constraint checklists_department_check
--     check (department = any (array['production','maintenance','jig_maintenance','die_maintenance','qa']));
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- 1) ทะเบียนทีม
insert into public.mtn_teams (key, label, dept_name, icon, equip_type, color, sort_order, is_active, kind, mo_code)
values ('pd_tech', 'PD TECH (PM)', 'PD TECH', null, null, null, 5, true, 'pm', null)
on conflict (key) do nothing;

-- 2) checklists.department รับค่า 'pd_tech' (เดิมล็อกไว้ 5 ค่า — ไม่เติม = สร้างใบตรวจของทีมใหม่ไม่ได้)
alter table public.checklists drop constraint if exists checklists_department_check;
alter table public.checklists add constraint checklists_department_check
  check (department = any (array['production','maintenance','jig_maintenance','die_maintenance','qa','pd_tech']));

commit;

-- คิวรีเช็คผล
-- select key, label, dept_name, kind, equip_type, mo_code, sort_order, is_active from public.mtn_teams order by sort_order;
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'checklists_department_check';
