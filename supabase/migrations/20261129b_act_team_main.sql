-- ══ 👥 ทีมกิจกรรม (โครงเดียวกันทุกกิจกรรม) · 2026-11-29 · loop smf01 ══════════════════════════════════════════════
-- project: MAIN (ewhdfqwfwofivojtsizn) · คำสั่ง user 29/11 "ส่วนทีม ต้องการแบบผังหน่วยงาน Core · ส่วน 1 ประธาน · รองประธาน · ผู้ประสานงาน · ที่ปรึกษา
--   ส่วน 2 หัวหน้าทีม · รองหัวหน้าทีม · สมาชิก · ขยายไปกิจกรรมอื่น · เพิ่ม แก้ไข ลบ และ dashboard"
--   1) act02_team (5S): เพิ่มบทบาท advisor (ที่ปรึกษา) ในคณะกรรมการ
--   2) act_team ใหม่ = ทีมของกิจกรรมที่ยังไม่มีตารางทีมของตัวเอง (100P · KYT · Kaizen · QCC · Lean · CFP) แยกด้วย `activity`
--      unit ว่าง = คณะกรรมการ · unit = ชื่อทีมย่อย · role: chairman/vice/admin/advisor (คณะกรรมการ) · chairman/vice/member (ทีมย่อย = หัวหน้า/รอง/สมาชิก)
--      เขียน = has_perm('act_5s:manage') ชั่วคราว (ชุดเดียวกับ act_task / act_strategy)
-- ย้อนกลับ: drop table public.act_team;
--   alter table public.act02_team drop constraint act02_team_role_check, drop constraint act02_team_check; แล้วสร้างกลับแบบไม่มี advisor (ต้องไม่มีแถว advisor ค้าง)

alter table public.act02_team drop constraint if exists act02_team_role_check;
alter table public.act02_team add constraint act02_team_role_check
  check (role in ('admin', 'chairman', 'vice', 'advisor', 'standard', 'academic', 'auditor', 'pr', 'owner'));
alter table public.act02_team drop constraint if exists act02_team_check;
alter table public.act02_team add constraint act02_team_check check (
  (role = 'owner' and act_area is not null and team is null)
  or (role = 'auditor' and team ~ '^[A-I]$' and act_area is null)
  or (role in ('admin', 'chairman', 'vice', 'advisor', 'standard', 'academic', 'pr') and team is null and act_area is null)
);

create table if not exists public.act_team (
  act_team        uuid primary key default gen_random_uuid(),
  activity        text not null references public.act_activity (code) on update cascade,
  year            int  not null check (year between 2000 and 2100),
  employee_code   text not null check (employee_code ~ '^[0-9]{7}$'),
  employee_name   text,
  role            text not null check (role in ('chairman', 'vice', 'admin', 'advisor', 'member')),
  unit            text check (unit is null or char_length(unit) between 1 and 60),
  department      text,
  status          text not null default 'Active' check (status in ('Active', 'Inactive')),
  team_key        text not null unique,                  -- รหัสกิจกรรม|ปี|รหัส|บทบาท|ทีม (กันซ้ำ)
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  updated_by_name text,
  constraint act_team_roles check (case when unit is null then role in ('chairman', 'vice', 'admin', 'advisor') else role in ('chairman', 'vice', 'member') end)
);
create index if not exists act_team_activity_year_idx on public.act_team (activity, year);

alter table public.act_team enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'act_team' and policyname = 'act_team_select') then
    create policy act_team_select on public.act_team for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'act_team' and policyname = 'act_team_write') then
    create policy act_team_write on public.act_team for all to authenticated using ((select public.has_perm('act_5s:manage'))) with check ((select public.has_perm('act_5s:manage')));
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.act_team'::regclass and tgname = 'trg_audit') then
    create trigger trg_audit after insert or update or delete on public.act_team for each row execute function public.fn_audit();
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.act_team'::regclass and tgname = 'trg_set_updated_at') then
    create trigger trg_set_updated_at before update on public.act_team for each row execute function public.fn_set_updated_at();
  end if;
end $$;
grant select, insert, update, delete on public.act_team to authenticated;
grant all on public.act_team to service_role;

notify pgrst, 'reload schema';
