-- DR (eyhclzkifitbhbljgoav · ชื่อในจอ Supabase "Product DB") · 2026-12-01 · คำสั่ง user
-- "AM บางหัวข้อต้องเป็นช่างของฝ่ายผลิตเช็ค (โดยเฉพาะเครื่องเลเซอร์) · ตอนนี้พนักงานตรวจแทน
--  เพราะไม่ตรวจข้อนั้นก็เซฟไม่ได้ — เช่น 15 ข้อ พนักงานตรวจ 13 ช่างตรวจ 2"
-- user เลือก 01/12: แยกเป็น 2 ใบ (ใบพนักงาน / ใบช่าง ผูกเครื่องเดียวกัน) · เครื่องครบเมื่อมีทั้ง 2 ใบ ·
--                   ใบช่าง = สแกนบัตร + ต้องเป็น "ช่าง" ในทะเบียนพนักงาน · ใบช่างอยู่แท็บใหม่ข้างใบ AM (ใบตามงาน)
-- กติกาตัดสินอยู่ src/utils/amChecker.js ที่เดียว · 📄 docs/modules/pm-hub-check-setup.md §ข้อช่างตรวจ AM
--
-- 1) jig_checkpoints.am_checker — ข้อนี้ใครตรวจ: operator (ค่าเดิม) / tech
--    am_checker_since — วันทำงานที่ข้อนี้เริ่มเป็นข้อช่าง (trigger ตั้งให้) ⇒ รายงานย้อนหลังไม่ถูกนับ "ขาด" ก่อนวันติดป้าย
-- 2) inspections.am_part — ใบนี้เป็นใบพนักงาน (operator · ค่าเดิม) หรือใบช่าง (tech)
--    🔴 ใบช่างห้ามถูกนับเป็น "พนักงานตรวจเครื่องแล้ว" (บอร์ด/รายเดือน/ตัวเตือน pm-daily-scan กรองออก)
-- backward-compatible: default operator ทั้งคู่ = พฤติกรรมเดิมเป๊ะจนกว่าจะมีคนติดป้ายข้อช่าง
-- ↩️ rollback (ย้อนโค้ด + edge function ก่อน):
--    drop trigger if exists trg_jig_cp_am_checker_since on public.jig_checkpoints;
--    drop function if exists public.jig_cp_am_checker_since();
--    alter table public.jig_checkpoints drop column if exists am_checker_since, drop column if exists am_checker;
--    alter table public.inspections drop column if exists am_part;

alter table public.jig_checkpoints
  add column if not exists am_checker text not null default 'operator',
  add column if not exists am_checker_since date;

alter table public.inspections
  add column if not exists am_part text not null default 'operator';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'jig_checkpoints_am_checker_chk') then
    alter table public.jig_checkpoints add constraint jig_checkpoints_am_checker_chk
      check (am_checker in ('operator', 'tech'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'inspections_am_part_chk') then
    alter table public.inspections add constraint inspections_am_part_chk
      check (am_part in ('operator', 'tech'));
  end if;
end $$;

-- วันเริ่มเป็นข้อช่าง — ตั้งเมื่อเปลี่ยนเป็น tech (หรือ insert เป็น tech) · กลับเป็น operator = ล้าง
create or replace function public.jig_cp_am_checker_since() returns trigger
language plpgsql as $$
begin
  if new.am_checker = 'tech' then
    if tg_op = 'INSERT' or old.am_checker is distinct from 'tech' then
      new.am_checker_since := public.work_date_bangkok();
    end if;
  else
    new.am_checker_since := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_jig_cp_am_checker_since on public.jig_checkpoints;
create trigger trg_jig_cp_am_checker_since
  before insert or update of am_checker on public.jig_checkpoints
  for each row execute function public.jig_cp_am_checker_since();

-- ตรวจผล:
-- select am_checker, count(*), min(am_checker_since) from public.jig_checkpoints group by 1;
-- select am_part, count(*) from public.inspections group by 1;
