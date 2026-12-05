-- ══ 🏭 Smart Factory Layout — จุดโปรเจคบนผังโรงงาน + Action + KPI รายเดือน (2026-12-05 · loop smf01) ══════════════
-- project: MAIN "MAIN" (ewhdfqwfwofivojtsizn) · คำสั่ง user "smart factory จะต้องมี Layout โรงงาน จะมีโปรเจค OEE, TPM, VISION
--   พอกดเข้าไปจะเป็น Dashboard ย่อยที่ Monitor และ Edit Action" · user เลือก "ต่อยอดผังโรงงานเดิม"
--   · act03_site      = จุดติดตั้งของโครงการ (รายปี เหมือน act03_project) · project_code = act03_project.code ของปีนั้น (จับคู่ด้วยข้อความ)
--                       ตำแหน่ง x/y = % ของรูปผังรวมโรงงาน (factory_map · ระบบพิกัดเดียวกับ factory_line_regions) · ว่าง = ยังไม่วางบนผัง
--   · act03_site_kpi  = ค่า KPI รายเดือนของจุด (Monitor) · 1 แถวต่อจุดต่อเดือน
--   · act03_action    = รายการ Action ของจุด (Edit Action) · เจ้าของงานเก็บรหัส+ชื่อ (ไม่ผูก FK employees แบบเดียวกับ act03_task)
--   · อ่าน = login · เขียน = has_perm('act_smf:manage') (คีย์เดียวกับปุ่มบนจอ · มีใน permission_catalog แล้ว)
-- ตรวจผล:
--   select count(*) from pg_policies where tablename in ('act03_site','act03_site_kpi','act03_action');   -- 6
--   select table_name, string_agg(privilege_type, ',') from information_schema.role_table_grants
--    where grantee = 'authenticated' and table_name in ('act03_site','act03_site_kpi','act03_action') group by 1;  -- ครบ SELECT/INSERT/UPDATE/DELETE
-- ย้อนกลับ (จอใหม่ต้อง revert ก่อน · ยังไม่มีข้อมูลจริง):
--   drop table if exists public.act03_action, public.act03_site_kpi, public.act03_site;

create table if not exists public.act03_site (
  act_site        uuid primary key default gen_random_uuid(),
  year            int  not null check (year between 2000 and 2100),
  project_code    text not null check (project_code ~ '^[a-z0-9_-]{1,20}$'),
  name            text not null check (char_length(btrim(name)) between 1 and 120),
  line_name       text,
  x               numeric(6,3) check (x is null or (x >= 0 and x <= 100)),
  y               numeric(6,3) check (y is null or (y >= 0 and y <= 100)),
  status          text not null default 'Plan' check (status in ('Plan', 'Install', 'Running', 'Hold')),
  kpi_name        text,
  kpi_unit        text,
  kpi_target      numeric,
  kpi_better      text not null default 'up' check (kpi_better in ('up', 'down')),
  owner_code      text,
  owner_name      text,
  note            text,
  sort_no         int  not null default 1,
  updated_at      timestamptz not null default now(),
  updated_by      uuid default auth.uid(),
  updated_by_name text,
  check ((x is null) = (y is null))
);
create index if not exists act03_site_year_idx on public.act03_site (year, project_code);

create table if not exists public.act03_site_kpi (
  act_site        uuid not null references public.act03_site(act_site) on delete cascade,
  month           date not null check (extract(day from month) = 1),
  value           numeric not null,
  note            text,
  updated_at      timestamptz not null default now(),
  updated_by      uuid default auth.uid(),
  updated_by_name text,
  primary key (act_site, month)
);

create table if not exists public.act03_action (
  act_action      uuid primary key default gen_random_uuid(),
  act_site        uuid not null references public.act03_site(act_site) on delete restrict,
  title           text not null check (char_length(btrim(title)) between 1 and 200),
  detail          text,
  owner_code      text,
  owner_name      text,
  due_date        date,
  status          text not null default 'Open' check (status in ('Open', 'Doing', 'Done', 'Cancel')),
  done_on         date,
  result          text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid default auth.uid(),
  updated_by_name text,
  check (status <> 'Done' or done_on is not null)
);
create index if not exists act03_action_site_idx on public.act03_action (act_site, status);

do $$
declare t text;
begin
  foreach t in array array['act03_site', 'act03_site_kpi', 'act03_action'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_select') then
      execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_select', t);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_write') then
      execute format('create policy %I on public.%I for all to authenticated using ((select public.has_perm(''act_smf:manage''))) with check ((select public.has_perm(''act_smf:manage'')))', t || '_write', t);
    end if;
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    if not exists (select 1 from pg_trigger where tgrelid = ('public.' || t)::regclass and tgname = 'trg_audit') then
      execute format('create trigger trg_audit after insert or update or delete on public.%I for each row execute function public.fn_audit()', t);
    end if;
    if not exists (select 1 from pg_trigger where tgrelid = ('public.' || t)::regclass and tgname = 'trg_set_updated_at') then
      execute format('create trigger trg_set_updated_at before update on public.%I for each row execute function public.fn_set_updated_at()', t);
    end if;
  end loop;
end $$;
