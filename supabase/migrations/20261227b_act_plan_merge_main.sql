-- 📅 MAIN — รวมตารางแผน 4 ตารางเป็น `act_task` ตารางเดียว (27/12 · user เคาะ "รวม 4 ตาราง เว้นแผนตรวจ 5ส")
--    act02_task (5S) · act03_task (Smart Factory) · chk_plan (สัปดาห์ที่ตรวจ Lean/Safety) → act_task แยกด้วย `activity`
--    `act02_audit_plan` (แผนตรวจ 5S) อยู่ที่เดิม · id เดิมทุกแถว ⇒ อัพเดทแผน (act_task_update) ยังผูกครบ
--    🔴 ลงก่อนโค้ด: ชื่อเดิม 3 ชื่อกลายเป็น view ของแถวใน act_task ⇒ จอเก่าอ่าน/เขียนต่อได้จนกว่าโค้ดใหม่จะขึ้น
--    ตารางเดิมไม่ลบ ย้ายไป archive.*_20261227 · นับแถวและเทียบทุกคอลัมน์ก่อนจบ (ไม่ตรง = ยกเลิกทั้งไฟล์)
-- ย้อนกลับ: ดูท้ายไฟล์
begin;
lock table public.act_task, public.act02_task, public.act03_task, public.chk_plan, public.act_task_update in access exclusive mode;

-- 1) ช่องที่ act_task ยังไม่มี · แถวแผนตรวจ = มี chk_topic + week_start (ชื่อหัวข้ออ่านจาก chk_topic จึงไม่เก็บ title ซ้ำ)
alter table public.act_task
  add column if not exists unit text,
  add column if not exists color text,
  add column if not exists chk_topic uuid references public.chk_topic(chk_topic) on delete cascade,
  add column if not exists week_start date,
  alter column title drop not null;
alter table public.act_task drop constraint if exists act_task_kind;
alter table public.act_task add constraint act_task_kind check (
  (chk_topic is null and week_start is null and title is not null)
  or (chk_topic is not null and week_start is not null and title is null and parent_id is null and start_date is null
      and extract(isodow from week_start) = 1
      and year in (extract(year from week_start)::int, extract(year from week_start + 6)::int)));
-- 1 สัปดาห์ = 1 หัวข้อ (แถวแผนงาน week_start ว่าง ไม่ชนกัน) · ใช้เป็นเป้าของ upsert
create unique index if not exists act_task_week_key on public.act_task (activity, year, week_start);
create index if not exists act_task_topic_idx on public.act_task (chk_topic) where chk_topic is not null;
create index if not exists act_task_parent_idx on public.act_task (parent_id) where parent_id is not null;

-- 2) ย้ายแถว (ปิดตัวบันทึกประวัติชั่วคราว — การย้ายไม่ใช่การแก้ของใคร)
alter table public.act_task disable trigger user;
insert into public.act_task (act_task, activity, year, parent_id, sort_no, title, start_date, end_date, progress, owner_code, owner_name, unit, note, done_on, updated_at, updated_by, updated_by_name)
  select act_task, 'act02', year, parent_id, sort_no, title, start_date, end_date, progress, owner_code, owner_name, unit, note, done_on, updated_at, updated_by, updated_by_name from public.act02_task;
insert into public.act_task (act_task, activity, year, parent_id, sort_no, title, start_date, end_date, progress, owner_code, owner_name, unit, color, note, done_on, updated_at, updated_by, updated_by_name)
  select act_task, 'act03', year, parent_id, sort_no, title, start_date, end_date, progress, owner_code, owner_name, unit, color, note, done_on, updated_at, updated_by, updated_by_name from public.act03_task;
insert into public.act_task (activity, year, week_start, chk_topic, updated_at, updated_by, updated_by_name)
  select activity, year, week_start, chk_topic, updated_at, updated_by, updated_by_name from public.chk_plan;
alter table public.act_task enable trigger user;

do $$ declare n int; begin
  select count(*) into n from (
    (select to_jsonb(o) from public.act02_task o except select to_jsonb(t) - '{activity,color,chk_topic,week_start}'::text[] from public.act_task t where activity = 'act02')
    union all
    (select to_jsonb(o) from public.act03_task o except select to_jsonb(t) - '{activity,chk_topic,week_start}'::text[] from public.act_task t where activity = 'act03')
    union all
    (select to_jsonb(o) from public.chk_plan o except
      select jsonb_build_object('activity', activity, 'year', year, 'week_start', week_start, 'chk_topic', chk_topic, 'updated_at', updated_at, 'updated_by', updated_by, 'updated_by_name', updated_by_name)
        from public.act_task where chk_topic is not null)) x;
  if n > 0 then raise exception 'ย้ายแผนไม่ครบ/ไม่ตรง % แถว', n; end if;
end $$;

-- ข้อย่อยอยู่ใต้ข้อหลักของกิจกรรมเดียวกันเท่านั้น (เดิมแยกตารางจึงข้ามกันไม่ได้)
alter table public.act_task add constraint act_task_id_activity_key unique (act_task, activity);
alter table public.act_task drop constraint act_task_parent_id_fkey;
alter table public.act_task add constraint act_task_parent_fkey foreign key (parent_id, activity) references public.act_task (act_task, activity) on update cascade on delete cascade;

-- 3) สิทธิ์ (เท่าเดิมทุกกิจกรรม): 5S = act_5s:manage · Smart Factory = act_smf:manage · อื่น = ตำแหน่งงานเดิม/คณะกรรมการ · หัวหน้าทีมย่อย = ข้อของทีมตัวเอง · แผนตรวจ = chk_can_manage
create or replace function public.act_can_plan(p_activity text)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_activity when 'act02' then public.has_perm('act_5s:manage') when 'act03' then public.has_perm('act_smf:manage')
              else public.has_role_perm('act_5s:manage') or public.act_is_committee(p_activity) end
$$;
create or replace function public.act_can_unit_task(p_activity text, p_year int, p_unit text, p_parent uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_year >= public.act_year() and public.act_is_lead(p_activity, case when p_parent is null then p_unit
    else (select unit from public.act_task where act_task = p_parent and activity = p_activity and year = p_year) end)
$$;
create or replace function public.act_can_report(p_activity text, p_year int, p_unit text, p_parent uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.act_can_plan(p_activity) or public.act_can_unit_task(p_activity, p_year, p_unit, p_parent)
$$;
drop policy if exists act_task_write on public.act_task;
create policy act_task_write on public.act_task for all to authenticated
  using (chk_topic is null and public.act_can_plan(activity)) with check (chk_topic is null and public.act_can_plan(activity));
drop policy if exists act_task_lead_write on public.act_task;
create policy act_task_lead_write on public.act_task for all to authenticated
  using (chk_topic is null and public.act_can_unit_task(activity, year, unit, parent_id))
  with check (chk_topic is null and public.act_can_unit_task(activity, year, unit, parent_id));
drop policy if exists act_task_week_write on public.act_task;
create policy act_task_week_write on public.act_task for all to authenticated
  using (chk_topic is not null and public.chk_can_manage(activity, year))
  with check (chk_topic is not null and public.chk_can_manage(activity, year)
    and exists (select 1 from public.chk_topic t where t.chk_topic = act_task.chk_topic and t.activity = act_task.activity and t.year = act_task.year));
revoke all on public.act_task from anon;

-- 4) อัพเดทแผน: ตารางเดียวแล้ว ⇒ ไม่ต้องเลือกตารางตามกิจกรรม · ผูก foreign key จริง (ลบข้อ = อัพเดทหาย)
create or replace function public.act_task_set(p_activity text, p_task uuid, p_progress int, p_done date, p_by_name text)
returns void language sql security definer set search_path = public as $$
  update public.act_task set progress = p_progress, done_on = p_done, updated_at = now(), updated_by = auth.uid(), updated_by_name = coalesce(p_by_name, updated_by_name)
   where act_task = p_task and activity = p_activity
$$;
create or replace function public.act_task_report(p_activity text, p_task uuid, p_on date, p_progress int, p_detail text, p_photos text[] default '{}', p_by_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; u text; j public.act_task; b record; v_name text := nullif(btrim(p_by_name), '');
begin
  select * into j from public.act_task where act_task = p_task and activity = p_activity and chk_topic is null for update;
  if not found then raise exception 'ไม่พบข้อนี้ในแผน' using errcode = 'P0002'; end if;
  if not (coalesce(public.act_can_report(p_activity, j.year, j.unit, j.parent_id), false) or public.act_is_task_owner(j.owner_code)) then
    raise exception 'ไม่มีสิทธิ์อัพเดทแผนข้อนี้' using errcode = '42501';
  end if;
  if exists (select 1 from public.act_task where parent_id = p_task) then raise exception 'ข้อหลักคิด %% จากข้อย่อย ให้อัพเดทที่ข้อย่อย' using errcode = '23514'; end if;
  if p_on is null or p_on > (now() at time zone 'Asia/Bangkok')::date then raise exception 'วันที่อัพเดทต้องไม่เกินวันนี้' using errcode = '23514'; end if;
  if coalesce(btrim(p_detail), '') = '' then raise exception 'ต้องพิมพ์รายละเอียด' using errcode = '23514'; end if;
  foreach u in array coalesce(p_photos, '{}') loop
    if u !~ ('/act-public/plan/' || p_activity || '/') then raise exception 'รูปไม่ได้อยู่ในโฟลเดอร์ของกิจกรรมนี้' using errcode = '23514'; end if;
  end loop;
  select base_progress, base_done_on into b from public.act_task_update where activity = p_activity and act_task = p_task limit 1;
  if not found then select j.progress as base_progress, j.done_on as base_done_on into b; end if;
  insert into public.act_task_update (activity, act_task, year, on_date, progress, detail, photos, base_progress, base_done_on, created_by_name)
    values (p_activity, p_task, j.year, p_on, p_progress, btrim(p_detail), coalesce(p_photos, '{}'), b.base_progress, b.base_done_on, v_name) returning act_task_update into v_id;
  /* ลงย้อนหลังก่อนอัพเดทล่าสุด = เก็บประวัติอย่างเดียว ไม่ถอย % ของแผน */
  if not exists (select 1 from public.act_task_update where activity = p_activity and act_task = p_task and on_date > p_on) then
    perform public.act_task_set(p_activity, p_task, p_progress, case when p_progress >= 100 then p_on end, v_name);
  end if;
  return v_id;
end $$;
create or replace function public.act_task_report_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.act_task_update; n public.act_task_update; j public.act_task;
begin
  select * into r from public.act_task_update where act_task_update = p_id for update;
  if not found then raise exception 'ไม่พบอัพเดทนี้' using errcode = 'P0002'; end if;
  select * into j from public.act_task where act_task = r.act_task and activity = r.activity;
  if not (coalesce(public.act_can_report(r.activity, r.year, j.unit, j.parent_id), false)
          or (public.act_is_task_owner(j.owner_code) and r.created_by = auth.uid())) then
    raise exception 'ไม่มีสิทธิ์ลบอัพเดทนี้' using errcode = '42501';
  end if;
  delete from public.act_task_update where act_task_update = p_id;
  select * into n from public.act_task_update where activity = r.activity and act_task = r.act_task order by on_date desc, created_at desc limit 1;
  if not found then
    perform public.act_task_set(r.activity, r.act_task, r.base_progress, r.base_done_on, null);
  elsif (n.on_date, n.created_at) < (r.on_date, r.created_at) then
    perform public.act_task_set(r.activity, r.act_task, n.progress, case when n.progress >= 100 then n.on_date end, null);
  end if;
end $$;
create or replace function public.act_can_plan_photo(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_name like 'plan/%' and (
    public.act_is_committee(split_part(p_name, '/', 2))
    or (split_part(p_name, '/', 2) = 'act03' and public.has_role_perm('act_smf:manage'))
    or exists (select 1 from public.act_all_teams() t where t.activity = split_part(p_name, '/', 2) and t.year = public.act_year()
                 and t.unit is not null and t.role in ('chairman', 'vice') and t.code = public.act02_my_code())
    or exists (select 1 from public.act_task k where k.activity = split_part(p_name, '/', 2) and public.act_is_task_owner(k.owner_code)))
$$;
drop trigger if exists act_task_update_cleanup on public.act_task;
drop trigger if exists act_task_update_cleanup on public.act02_task;
drop trigger if exists act_task_update_cleanup on public.act03_task;
drop function if exists public.act_task_update_cleanup();
drop function if exists public.act_task_table(text);
alter table public.act_task_update drop constraint if exists act_task_update_task_fkey;
alter table public.act_task_update add constraint act_task_update_task_fkey foreign key (act_task) references public.act_task (act_task) on delete cascade;
create index if not exists act_task_update_fk_idx on public.act_task_update (act_task);
revoke all on function public.act_can_plan(text), public.act_can_unit_task(text, int, text, uuid) from public, anon;
grant execute on function public.act_can_plan(text), public.act_can_unit_task(text, int, text, uuid) to authenticated;   -- policy เรียกด้วยสิทธิ์ผู้ใช้

-- 5) ตารางเดิม → archive (ไม่ลบ) · ชื่อเดิม = view ให้จอเก่าใช้ต่อ (สิทธิ์ของผู้เรียก · เขียนผ่าน RLS ของ act_task)
do $$ declare t text; begin
  foreach t in array array['act02_task', 'act03_task', 'chk_plan'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('alter table public.%I rename to %I', t, t || '_20261227');
    execute format('alter table public.%I set schema archive', t || '_20261227');
  end loop;
end $$;
create view public.act02_task with (security_invoker = true) as
  select act_task, activity, year, parent_id, sort_no, title, start_date, end_date, progress, owner_code, note, done_on, unit, updated_at, updated_by, updated_by_name, owner_name
    from public.act_task where activity = 'act02' and chk_topic is null with check option;
alter view public.act02_task alter column activity set default 'act02';
create view public.act03_task with (security_invoker = true) as
  select act_task, activity, year, parent_id, sort_no, title, start_date, end_date, progress, owner_code, owner_name, unit, color, note, done_on, updated_at, updated_by, updated_by_name
    from public.act_task where activity = 'act03' and chk_topic is null with check option;
alter view public.act03_task alter column activity set default 'act03';
create view public.chk_plan with (security_invoker = true) as
  select activity, year, week_start, chk_topic, updated_at, updated_by, updated_by_name
    from public.act_task where chk_topic is not null with check option;
do $$ declare t text; begin
  foreach t in array array['act02_task', 'act03_task', 'chk_plan'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('comment on view public.%I is %L', t, 'ชั่วคราว 27/12: ชื่อเดิมของแผนที่รวมเข้า act_task แล้ว · โค้ดใหม่ห้ามใช้ · ลบได้เมื่อไม่มีหน้าเว็บเก่าเปิดค้าง');
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;

-- ── ย้อนกลับ (ถอยโค้ดก่อน แล้วรันทั้งก้อน · ข้อมูลที่แก้หลังรวมไม่หาย เพราะเขียนจาก act_task กลับลงตารางเดิม) ─────────────────────
-- begin;
-- drop view public.act02_task, public.act03_task, public.chk_plan;
-- alter table archive.act02_task_20261227 set schema public;  alter table public.act02_task_20261227 rename to act02_task;
-- alter table archive.act03_task_20261227 set schema public;  alter table public.act03_task_20261227 rename to act03_task;
-- alter table archive.chk_plan_20261227  set schema public;  alter table public.chk_plan_20261227  rename to chk_plan;
-- grant select, insert, update, delete on public.act02_task, public.act03_task, public.chk_plan to authenticated;
-- alter table public.act02_task disable trigger user; alter table public.act03_task disable trigger user; alter table public.chk_plan disable trigger user;
-- delete from public.act02_task; delete from public.act03_task; delete from public.chk_plan;
-- insert into public.act02_task (act_task, year, parent_id, sort_no, title, start_date, end_date, progress, owner_code, note, done_on, unit, updated_at, updated_by, updated_by_name, owner_name)
--   select act_task, year, parent_id, sort_no, title, start_date, end_date, progress, owner_code, note, done_on, unit, updated_at, updated_by, updated_by_name, owner_name from public.act_task where activity = 'act02' and chk_topic is null;
-- insert into public.act03_task (act_task, year, parent_id, sort_no, title, start_date, end_date, progress, owner_code, owner_name, unit, color, note, done_on, updated_at, updated_by, updated_by_name)
--   select act_task, year, parent_id, sort_no, title, start_date, end_date, progress, owner_code, owner_name, unit, color, note, done_on, updated_at, updated_by, updated_by_name from public.act_task where activity = 'act03' and chk_topic is null;
-- insert into public.chk_plan (activity, year, week_start, chk_topic, updated_at, updated_by, updated_by_name)
--   select activity, year, week_start, chk_topic, updated_at, updated_by, updated_by_name from public.act_task where chk_topic is not null;
-- alter table public.act02_task enable trigger user; alter table public.act03_task enable trigger user; alter table public.chk_plan enable trigger user;
-- alter table public.act_task_update drop constraint act_task_update_task_fkey;
-- alter table public.act_task disable trigger user;
-- delete from public.act_task where activity in ('act02', 'act03') or chk_topic is not null;
-- alter table public.act_task enable trigger user;
-- drop policy act_task_lead_write on public.act_task; drop policy act_task_week_write on public.act_task;
-- alter table public.act_task drop constraint act_task_kind, alter column title set not null;
-- commit;
-- แล้วรัน 20261226d_act_task_update_main.sql ซ้ำทั้งไฟล์ + คืน act_can_unit_task และ policy act_task_write จาก 20261226c (ข้อ 4)
--   + 20261227_act_internal_fn_revoke_main.sql (ช่องที่เพิ่ม unit/color/chk_topic/week_start ค้างไว้ได้ ไม่กระทบโค้ดเดิม)
