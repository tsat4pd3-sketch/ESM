-- ⚡ ยอดนับเหตุการณ์ไฟรายวัน (สรุปเก็บถาวร) — energy_event_daily
-- Project: DR ("Product DB" · eyhclzkifitbhbljgoav) · 2026-12-11 · คำสั่ง user "ทำสรุปรายวันเก็บไว้"
--
-- ทำไม: edge `ingest-energy` ลบ energy_events ที่เก่ากว่า 30 วันทุกรอบ (EVENTS_KEEP_DAYS · ต้นทางหลายพันแถว/วัน)
--   ⇒ จอ /energy?tab=history เลือกช่วงยาวกว่า 30 วัน = ตัวนับ "ทั้งหมด/เตือน/ปกติแล้ว" ครอบช่วงสั้นกว่ากราฟ kWh
--   (กฎ "ตัวกรองเดียวกัน ข้อมูลชุดเดียวกัน") ⇒ เก็บ "ยอดนับรายวัน" ถาวร · รายการข้อความยังเก็บ 30 วันเหมือนเดิม
--
-- กติกา:
--   · วัน = "วันทำงาน" ตัด 08:00 เวลาไทย (ตรงกับจอ: ช่วง from 08:00 → to+1 08:00)
--   · "ปกติแล้ว" = kind='CLEAR' หรือ level='ok' — 🔴 ต้องตรงกับ EnergyHistory.jsx (isOkEvent) ทุกตัวอักษร
--   · เติมด้วย trigger ระดับ statement (transition table) ตอน INSERT ⇒ แถวซ้ำที่ upsert ignoreDuplicates ข้าม
--     ไม่อยู่ใน new_rows = ไม่นับซ้ำ · การลบแถวเก่าของ edge ไม่แตะตารางนี้ (ตั้งใจ — นี่คือที่เก็บถาวร)
--   · ไม่ต้องแก้/deploy edge function
-- additive ล้วน · ย้อนได้ (ดู Rollback ท้ายไฟล์)

create table if not exists public.energy_event_daily (
  scope_kind  text not null,
  scope_name  text not null,
  day         date not null,                 -- วันทำงาน (ตัด 08:00 ไทย)
  n_all       int  not null default 0,
  n_warn      int  not null default 0,
  n_ok        int  not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (scope_kind, scope_name, day)
);
create index if not exists energy_event_daily_day_idx on public.energy_event_daily (day);

alter table public.energy_event_daily enable row level security;
-- 🔴 DR: client = anon เสมอ (CLAUDE.md กฎเหล็ก supabaseDR) · อ่านอย่างเดียว · เขียนผ่าน trigger เท่านั้น
drop policy if exists energy_event_daily_read on public.energy_event_daily;
create policy energy_event_daily_read on public.energy_event_daily for select to anon, authenticated using (true);
grant select on public.energy_event_daily to anon, authenticated;

create or replace function public.fn_energy_event_daily_roll()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.energy_event_daily as t (scope_kind, scope_name, day, n_all, n_warn, n_ok, updated_at)
  select n.scope_kind, n.scope_name,
         ((n.ev_time at time zone 'Asia/Bangkok') - interval '8 hours')::date,
         count(*),
         count(*) filter (where not (coalesce(n.kind, '') = 'CLEAR' or coalesce(n.level, '') = 'ok')),
         count(*) filter (where coalesce(n.kind, '') = 'CLEAR' or coalesce(n.level, '') = 'ok'),
         now()
    from new_rows n
   group by 1, 2, 3
  on conflict (scope_kind, scope_name, day) do update
     set n_all  = t.n_all  + excluded.n_all,
         n_warn = t.n_warn + excluded.n_warn,
         n_ok   = t.n_ok   + excluded.n_ok,
         updated_at = now();
  return null;
end $$;

-- เติมย้อน + ติด trigger ใน transaction เดียว และล็อกกัน INSERT ระหว่างนั้น
--   ⇒ ไม่มีเหตุการณ์หลุดช่องว่างระหว่าง "เติมย้อน" กับ "trigger เริ่มนับ" (edge ส่งทุก 1 นาที · รอแค่ไม่กี่วินาที)
begin;
lock table public.energy_events in share row exclusive mode;

-- เติมย้อนจากแถวที่ยังเหลือ (≈30 วัน) · 🔴 เฉพาะวันที่ยังไม่มียอด (do nothing) — รันซ้ำได้ ไม่ทับยอดเต็ม
--   ของวันเก่าด้วยยอดที่ edge ลบไปแล้วบางส่วน
-- (วันแรกสุดอาจไม่ครบวัน เพราะ edge ตัดที่ "ตอนนี้ − 30 วัน" ไม่ใช่ 08:00 · จอถือว่าวันแรกของตาราง = ไม่ครบ)
insert into public.energy_event_daily as t (scope_kind, scope_name, day, n_all, n_warn, n_ok, updated_at)
select e.scope_kind, e.scope_name,
       ((e.ev_time at time zone 'Asia/Bangkok') - interval '8 hours')::date,
       count(*),
       count(*) filter (where not (coalesce(e.kind, '') = 'CLEAR' or coalesce(e.level, '') = 'ok')),
       count(*) filter (where coalesce(e.kind, '') = 'CLEAR' or coalesce(e.level, '') = 'ok'),
       now()
  from public.energy_events e
 group by 1, 2, 3
on conflict (scope_kind, scope_name, day) do nothing;

drop trigger if exists trg_energy_event_daily_roll on public.energy_events;
create trigger trg_energy_event_daily_roll
  after insert on public.energy_events
  referencing new table as new_rows
  for each statement execute function public.fn_energy_event_daily_roll();

commit;

comment on table public.energy_event_daily is
  'ยอดนับเหตุการณ์ไฟรายวัน (วันทำงาน ตัด 08:00) · เติมโดย trigger trg_energy_event_daily_roll บน energy_events · เก็บถาวร (energy_events เก็บ 30 วัน)';

-- Rollback (ลำดับ: revert โค้ดหน้า /energy ก่อน แล้วค่อยรัน):
--   drop trigger if exists trg_energy_event_daily_roll on public.energy_events;
--   drop function if exists public.fn_energy_event_daily_roll();
--   drop table if exists public.energy_event_daily;
