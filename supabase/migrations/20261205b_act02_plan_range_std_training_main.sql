-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- ♻️ 5S รอบ 2 (2026-12-05 · คำสั่ง user · loop smf01 · จองใน docs/WORK-CLAIMS.md)
--   A) แผนตรวจ = ช่วงวันที่ (start_date–end_date) ต่อพื้นที่ต่อรอบ · month/week เดิมยังอยู่ (trigger เติมให้ตรงกันเสมอ — จอเก่า/Dashboard อ่านได้เหมือนเดิม)
--      ใครวางแผนได้: act_5s:manage · คณะกรรมการ (chairman/vice/admin unit ว่าง) · หัวหน้า/รองหัวหน้าทีมตรวจประเมิน (unit audit) = ทุกทีม
--      · หัวหน้า/รองหัวหน้าทีมตรวจ A–I (role audit_lead / audit_deputy) = เฉพาะทีมตัวเอง (policy เพิ่ม ตรวจทั้งแถวเดิม + แถวใหม่ — ย้ายทีมออกนอกสิทธิ์ไม่ได้)
--   B) แจ้งปัญหามาตรฐาน (act02_std_issue): สมาชิกทีม 5S ทุกคนเปิดได้ (รูป 16:9 + รายละเอียด) → ทีมมาตรฐาน รับเรื่อง (กำลังแก้) → ปิด (รูปหลังแก้ + รายละเอียด)
--   C) รายชื่ออบรม 5ส พนักงานใหม่ (act02_training): ทีมวิชาการลง "อบรมแล้ว" + วันที่ · วันเริ่มนับ = act02_setting 'training_since' (ไม่มี = 1 ม.ค. ปีนี้ · จอคิด)
--   เขียน B/C ผ่านฟังก์ชัน security definer (ตรวจสิทธิ์จากทีม 5S ของปี · คนส่วนใหญ่ไม่มี act_5s:manage) · ตาราง RLS: อ่าน = authenticated · เขียนตรง = act_5s:manage
--
-- ตรวจผล:
--   select count(*) filter (where start_date is null) from public.act02_audit_plan;                 -- 0
--   select public.act02_issue_rights(2026);                                                         -- มี roles, plan_all, plan_teams
--   select proname from pg_proc where proname like 'act02\_std\_%' or proname like 'act02\_training\_%';
-- ย้อนกลับ (จอใหม่ต้อง revert ก่อน):
--   drop policy if exists act02_audit_plan_team_write on public.act02_audit_plan;
--   drop policy if exists act_public_std_write on storage.objects;
--   drop trigger if exists act02_audit_plan_dates on public.act02_audit_plan; drop function if exists public.act02_audit_plan_dates();
--   drop function if exists public.act02_can_plan(int, text), public.act02_std_open(int, text, text, text, uuid, text),
--     public.act02_std_progress(uuid, text, text), public.act02_std_close(uuid, text, text, text), public.act02_is_member(),
--     public.act02_training_mark(uuid, date, text, text), public.act02_training_unmark(uuid);
--   drop table if exists public.act02_std_issue, public.act02_training;
--   alter table public.act02_audit_plan drop column if exists start_date, drop column if exists end_date;
--   (act02_issue_rights: รันเวอร์ชันในไฟล์ 20261205_act02_issue_followup_main.sql ซ้ำ)

-- ── A) แผนตรวจ: ช่วงวันที่ ─────────────────────────────────────────────────────────────
alter table public.act02_audit_plan add column if not exists start_date date;
alter table public.act02_audit_plan add column if not exists end_date date;

create or replace function public.act02_audit_plan_dates()
returns trigger language plpgsql set search_path = public as $$
begin
  -- จอเก่าแก้เดือน/สัปดาห์ (start_date ไม่เปลี่ยน) = คิดช่วงใหม่จากเดือน/สัปดาห์
  if tg_op = 'UPDATE' and new.start_date is not distinct from old.start_date
     and (new.month is distinct from old.month or new.week is distinct from old.week) then
    new.start_date := null; new.end_date := null;
  end if;
  if new.start_date is null then
    new.start_date := make_date(new.year, new.month, 1 + 7 * (least(4, greatest(1, new.week)) - 1));
  end if;
  if new.end_date is null then new.end_date := new.start_date + 6; end if;
  if new.end_date < new.start_date then
    raise exception 'วันสิ้นสุดต้องไม่ก่อนวันเริ่ม' using errcode = '23514';
  end if;
  new.year := extract(year from new.start_date)::int;
  new.month := extract(month from new.start_date)::int;
  new.week := least(4, ((extract(day from new.start_date)::int - 1) / 7) + 1);
  return new;
end $$;
drop trigger if exists act02_audit_plan_dates on public.act02_audit_plan;
create trigger act02_audit_plan_dates before insert or update on public.act02_audit_plan
  for each row execute function public.act02_audit_plan_dates();

update public.act02_audit_plan
   set start_date = make_date(year, month, 1 + 7 * (least(4, greatest(1, week)) - 1)),
       end_date = make_date(year, month, 1 + 7 * (least(4, greatest(1, week)) - 1)) + 6
 where start_date is null;
alter table public.act02_audit_plan alter column start_date set not null;
alter table public.act02_audit_plan alter column end_date set not null;

-- สิทธิ์ของผู้ใช้ในปีหนึ่ง (ขยายจากรอบ Issue: + roles · plan_all · plan_teams · std · academic · member)
create or replace function public.act02_issue_rights(p_year int)
returns jsonb language sql stable security definer set search_path = public as $$
  with me as (select public.act02_my_code() as code),
  t as (
    select t.role, t.unit, t.team, t.act_area from public.act02_team t, me
     where me.code is not null and t.year = p_year and t.status = 'Active' and upper(btrim(t.employee_code)) = me.code
  ),
  adm as (select coalesce(public.has_perm('act_5s:manage'), false) as v)
  select jsonb_build_object(
    'code', (select code from me),
    'admin', (select v from adm),
    'roles', coalesce((select jsonb_agg(distinct role) from t), '[]'::jsonb),
    'owner_areas', coalesce((select jsonb_agg(distinct act_area) from t where role = 'owner' and act_area is not null), '[]'::jsonb),
    'auditor', exists (select 1 from t where role in ('auditor', 'audit_lead', 'audit_deputy')),
    'committee', exists (select 1 from t where role in ('admin', 'chairman', 'vice', 'advisor')),   -- เหมือนรอบ Issue (ไม่บีบให้แคบลง)
    'coordinator', exists (select 1 from t where role = 'admin' and unit is null),
    'plan_all', (select v from adm) or exists (select 1 from t where (unit is null and role in ('chairman', 'vice', 'admin'))
                                                   or (unit = 'audit' and role in ('chairman', 'vice'))),
    'plan_teams', coalesce((select jsonb_agg(distinct team) from t where role in ('audit_lead', 'audit_deputy') and team is not null), '[]'::jsonb),
    'std', (select v from adm) or exists (select 1 from t where role = 'standard' or unit = 'standard'
                                              or (unit is null and role in ('chairman', 'vice', 'admin'))),
    'academic', (select v from adm) or exists (select 1 from t where role = 'academic' or unit = 'academic'
                                                   or (unit is null and role in ('chairman', 'vice', 'admin'))),
    'member', (select v from adm) or exists (select 1 from t)
  )
$$;

create or replace function public.act02_can_plan(p_year int, p_team text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((r->>'plan_all')::boolean, false) or coalesce((r->'plan_teams') ? p_team, false)
    from (select public.act02_issue_rights(p_year) as r) x
$$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'act02_audit_plan' and policyname = 'act02_audit_plan_team_write') then
    create policy act02_audit_plan_team_write on public.act02_audit_plan for all to authenticated
      using ((select public.act02_can_plan(year, team))) with check ((select public.act02_can_plan(year, team)));
  end if;
end $$;

-- ผู้ตรวจในฟังก์ชันยืนยัน Issue: หัวหน้า/รองทีมตรวจ A–I = ผู้ตรวจด้วย (ใช้ 'auditor' จาก rights ที่ขยายแล้ว — ฟังก์ชันเดิมอ่านค่านี้อยู่แล้ว)

-- สมาชิกทีม 5S (ปีใดก็ได้ที่ Active) — ใช้ตอนอัปรูปแจ้งปัญหามาตรฐาน
create or replace function public.act02_is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.act02_team t where t.status = 'Active' and upper(btrim(t.employee_code)) = public.act02_my_code())
$$;

-- ── B) แจ้งปัญหามาตรฐาน ─────────────────────────────────────────────────────────────────
create table if not exists public.act02_std_issue (
  act_std_issue uuid primary key default gen_random_uuid(),
  issue_no text not null unique,
  year int not null,
  title text not null,
  description text not null,
  photo text not null,
  act_area uuid references public.act02_area(act_area),
  status text not null default 'OPEN' check (status in ('OPEN', 'IN_PROGRESS', 'CLOSED')),
  reported_code text,
  reported_name text,
  reported_by uuid,
  reported_at timestamptz not null default now(),
  progress_note text,
  progress_at timestamptz,
  fix_note text,
  fix_photo text,
  closed_at timestamptz,
  handled_code text,
  handled_name text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index if not exists act02_std_issue_year_idx on public.act02_std_issue (year, status);
alter table public.act02_std_issue enable row level security;
drop policy if exists act02_std_issue_select on public.act02_std_issue;
create policy act02_std_issue_select on public.act02_std_issue for select to authenticated using (true);
drop policy if exists act02_std_issue_write on public.act02_std_issue;
create policy act02_std_issue_write on public.act02_std_issue for all to authenticated
  using ((select has_perm('act_5s:manage'))) with check ((select has_perm('act_5s:manage')));
grant select, insert, update, delete on public.act02_std_issue to authenticated;

create or replace function public.act02_std_open(p_year int, p_title text, p_desc text, p_photo text, p_area uuid default null, p_by_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rights jsonb; n int; no text; id uuid;
begin
  rights := public.act02_issue_rights(p_year);
  if not coalesce((rights->>'member')::boolean, false) then
    raise exception 'เปิดได้เฉพาะสมาชิกทีม 5ส ปี %', p_year + 543 using errcode = '42501';
  end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'ต้องพิมพ์เรื่อง/รายการเอกสาร' using errcode = '23514'; end if;
  if coalesce(btrim(p_desc), '') = '' then raise exception 'ต้องพิมพ์รายละเอียด' using errcode = '23514'; end if;
  if coalesce(p_photo, '') !~ '/act-public/5s/std/' then raise exception 'ต้องแนบรูป 16:9' using errcode = '23514'; end if;
  perform pg_advisory_xact_lock(hashtext('act02_std_issue_no'), p_year);
  select coalesce(max(nullif(regexp_replace(issue_no, '^.*-', ''), '')::int), 0) + 1 into n
    from public.act02_std_issue where year = p_year and issue_no ~ '-[0-9]+$';
  no := 'STD-' || (p_year + 543) || '-' || lpad(n::text, 3, '0');
  insert into public.act02_std_issue (issue_no, year, title, description, photo, act_area, reported_code, reported_name, reported_by, updated_by)
  values (no, p_year, btrim(p_title), btrim(p_desc), p_photo, p_area, rights->>'code', nullif(btrim(coalesce(p_by_name, '')), ''), auth.uid(), auth.uid())
  returning act_std_issue into id;
  return jsonb_build_object('act_std_issue', id, 'issue_no', no);
end $$;

create or replace function public.act02_std_progress(p_id uuid, p_note text default null, p_by_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; rights jsonb;
begin
  select * into r from public.act02_std_issue where act_std_issue = p_id for update;
  if not found then raise exception 'ไม่พบเรื่องที่แจ้ง' using errcode = 'P0002'; end if;
  rights := public.act02_issue_rights(r.year);
  if not coalesce((rights->>'std')::boolean, false) then
    raise exception 'รับเรื่องได้เฉพาะทีมมาตรฐาน ปี %', r.year + 543 using errcode = '42501';
  end if;
  if r.status <> 'OPEN' then raise exception 'เรื่องนี้ไม่ได้อยู่สถานะเปิด' using errcode = 'P0001'; end if;
  update public.act02_std_issue
     set status = 'IN_PROGRESS', progress_note = nullif(btrim(coalesce(p_note, '')), ''), progress_at = now(),
         handled_code = rights->>'code', handled_name = nullif(btrim(coalesce(p_by_name, '')), ''), updated_at = now(), updated_by = auth.uid()
   where act_std_issue = p_id;
  return jsonb_build_object('act_std_issue', p_id, 'status', 'IN_PROGRESS');
end $$;

create or replace function public.act02_std_close(p_id uuid, p_note text, p_photo text, p_by_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; rights jsonb;
begin
  select * into r from public.act02_std_issue where act_std_issue = p_id for update;
  if not found then raise exception 'ไม่พบเรื่องที่แจ้ง' using errcode = 'P0002'; end if;
  rights := public.act02_issue_rights(r.year);
  if not coalesce((rights->>'std')::boolean, false) then
    raise exception 'ปิดเรื่องได้เฉพาะทีมมาตรฐาน ปี %', r.year + 543 using errcode = '42501';
  end if;
  if r.status = 'CLOSED' then raise exception 'เรื่องนี้ปิดแล้ว' using errcode = 'P0001'; end if;
  if coalesce(btrim(p_note), '') = '' then raise exception 'ต้องพิมพ์รายละเอียดการแก้ไข' using errcode = '23514'; end if;
  if coalesce(p_photo, '') !~ '/act-public/5s/std/' then raise exception 'ต้องแนบรูปหลังแก้ 16:9' using errcode = '23514'; end if;
  update public.act02_std_issue
     set status = 'CLOSED', fix_note = btrim(p_note), fix_photo = p_photo, closed_at = now(),
         progress_at = coalesce(progress_at, now()),
         handled_code = rights->>'code', handled_name = coalesce(nullif(btrim(coalesce(p_by_name, '')), ''), handled_name),
         updated_at = now(), updated_by = auth.uid()
   where act_std_issue = p_id;
  return jsonb_build_object('act_std_issue', p_id, 'status', 'CLOSED');
end $$;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'act_public_std_write') then
    create policy act_public_std_write on storage.objects for insert to authenticated
      with check (bucket_id = 'act-public' and name like '5s/std/%' and (select public.act02_is_member()));
  end if;
end $$;

-- ── C) รายชื่ออบรม 5ส พนักงานใหม่ ───────────────────────────────────────────────────────────
create table if not exists public.act02_training (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  employee_code text,
  trained_on date not null,
  note text,
  recorded_by uuid,
  recorded_by_name text,
  recorded_at timestamptz not null default now()
);
alter table public.act02_training enable row level security;
drop policy if exists act02_training_select on public.act02_training;
create policy act02_training_select on public.act02_training for select to authenticated using (true);
drop policy if exists act02_training_write on public.act02_training;
create policy act02_training_write on public.act02_training for all to authenticated
  using ((select has_perm('act_5s:manage'))) with check ((select has_perm('act_5s:manage')));
grant select, insert, update, delete on public.act02_training to authenticated;

create or replace function public.act02_training_mark(p_emp uuid, p_date date, p_note text default null, p_by_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rights jsonb; code text; y int := extract(year from (now() at time zone 'Asia/Bangkok'))::int;
begin
  rights := public.act02_issue_rights(y);
  if not coalesce((rights->>'academic')::boolean, false) then
    raise exception 'บันทึกการอบรมได้เฉพาะทีมวิชาการ ปี %', y + 543 using errcode = '42501';
  end if;
  if p_date is null then raise exception 'ต้องใส่วันที่อบรม' using errcode = '23514'; end if;
  if p_date > (now() at time zone 'Asia/Bangkok')::date then raise exception 'วันที่อบรมเป็นวันในอนาคตไม่ได้' using errcode = '23514'; end if;
  select employee_id_code into code from public.employees where id = p_emp;
  if not found then raise exception 'ไม่พบพนักงาน' using errcode = 'P0002'; end if;
  insert into public.act02_training (employee_id, employee_code, trained_on, note, recorded_by, recorded_by_name)
  values (p_emp, code, p_date, nullif(btrim(coalesce(p_note, '')), ''), auth.uid(), nullif(btrim(coalesce(p_by_name, '')), ''))
  on conflict (employee_id) do update set trained_on = excluded.trained_on, note = excluded.note,
    recorded_by = excluded.recorded_by, recorded_by_name = excluded.recorded_by_name, recorded_at = now();
  return jsonb_build_object('employee_id', p_emp, 'trained_on', p_date);
end $$;

create or replace function public.act02_training_unmark(p_emp uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rights jsonb; y int := extract(year from (now() at time zone 'Asia/Bangkok'))::int; n int;
begin
  rights := public.act02_issue_rights(y);
  if not coalesce((rights->>'academic')::boolean, false) then
    raise exception 'แก้การอบรมได้เฉพาะทีมวิชาการ ปี %', y + 543 using errcode = '42501';
  end if;
  delete from public.act02_training where employee_id = p_emp;
  get diagnostics n = row_count;
  return jsonb_build_object('employee_id', p_emp, 'deleted', n);
end $$;

revoke all on function public.act02_issue_rights(int), public.act02_can_plan(int, text), public.act02_is_member(),
  public.act02_std_open(int, text, text, text, uuid, text), public.act02_std_progress(uuid, text, text), public.act02_std_close(uuid, text, text, text),
  public.act02_training_mark(uuid, date, text, text), public.act02_training_unmark(uuid) from public, anon;
grant execute on function public.act02_issue_rights(int), public.act02_can_plan(int, text), public.act02_is_member(),
  public.act02_std_open(int, text, text, text, uuid, text), public.act02_std_progress(uuid, text, text), public.act02_std_close(uuid, text, text, text),
  public.act02_training_mark(uuid, date, text, text), public.act02_training_unmark(uuid) to authenticated;
