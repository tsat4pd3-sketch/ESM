-- 📝 MAIN — อัพเดทแผนงานเป็นช่วงเวลา: สถานะ/% + รูป + รายละเอียด (26/12 · คำสั่ง user "คลิก อัพเดทข้อมูล ช่วงเวลาที่เราอัพเดทสถานะ แนบรูปภาพ พิมพ์รายละเอียด")
--    ตารางเดียวใช้ทุกกิจกรรม (แผนอยู่ act_task / act02_task / act03_task) · 1 แถว = อัพเดท 1 ครั้ง
--    🔴 ต้องลงหลัง 20261226c_act_appointed_rights_main.sql (ใช้ has_role_perm / act_is_committee / act_can_unit_task)
--    เขียนผ่านฟังก์ชันเท่านั้น (ไม่มี policy เขียนตรง) — บันทึกอัพเดท + % ของข้อในแผน พร้อมกัน · รันซ้ำได้
create table if not exists public.act_task_update (
  act_task_update uuid primary key default gen_random_uuid(),
  activity   text not null references public.act_activity(code),
  act_task   uuid not null,
  year       int  not null,
  on_date    date not null,
  progress   int  not null check (progress between 0 and 100),
  detail     text not null check (char_length(btrim(detail)) between 1 and 2000),
  photos     text[] not null default '{}' check (cardinality(photos) <= 4),
  base_progress int  not null default 0,   -- % และวันเสร็จของข้อก่อนมีอัพเดทครั้งแรก (ลบอัพเดทหมด = คืนค่านี้)
  base_done_on  date,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_by_name text
);
create index if not exists act_task_update_task_idx on public.act_task_update (activity, year, act_task, on_date desc);
create index if not exists act_task_update_by_idx on public.act_task_update (created_by);
alter table public.act_task_update enable row level security;
drop policy if exists act_task_update_select on public.act_task_update;
create policy act_task_update_select on public.act_task_update for select to authenticated using (true);
revoke all on public.act_task_update from anon, authenticated;
grant select on public.act_task_update to authenticated;

create or replace function public.act_task_table(p_activity text)
returns text language sql immutable set search_path = public as $$
  select case p_activity when 'act02' then 'act02_task' when 'act03' then 'act03_task' else 'act_task' end
$$;
/* ใครอัพเดทข้อนี้ได้ = คนที่แก้แผนข้อนี้ได้ (ตำแหน่งงานเดิม · คณะกรรมการ · หัวหน้าทีมเจ้าของข้อ) */
create or replace function public.act_can_report(p_activity text, p_year int, p_unit text, p_parent uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_activity when 'act02' then public.has_perm('act_5s:manage') when 'act03' then public.has_perm('act_smf:manage')
              else public.has_role_perm('act_5s:manage') or public.act_is_committee(p_activity) end
      or (p_activity in ('act02', 'act03') and public.act_can_unit_task(p_activity, p_year, p_unit, p_parent))
$$;
/* ผู้รับผิดชอบของข้อนั้นเอง (26/12 user เลือก "ได้ เฉพาะข้อของตัวเอง") = อัพเดทได้ แต่แก้/ลบแผนไม่ได้ · ลบได้เฉพาะอัพเดทที่ตัวเองลง */
create or replace function public.act_is_task_owner(p_owner text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(upper(btrim(p_owner)) = upper(btrim(public.act02_my_code())), false)
$$;
/* เขียน % และวันเสร็จของข้อในแผน */
create or replace function public.act_task_set(p_activity text, p_task uuid, p_progress int, p_done date, p_by_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  execute format('update public.%I set progress = $1, done_on = $2, updated_at = now(), updated_by = auth.uid(), updated_by_name = coalesce($4, updated_by_name) where act_task = $3', public.act_task_table(p_activity))
    using p_progress, p_done, p_task, p_by_name;
end $$;

create or replace function public.act_task_report(p_activity text, p_task uuid, p_on date, p_progress int, p_detail text, p_photos text[] default '{}', p_by_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; u text; j jsonb; b record; v_name text := nullif(btrim(p_by_name), '');
begin
  execute format('select to_jsonb(x) from public.%I x where act_task = $1 for update', public.act_task_table(p_activity)) into j using p_task;
  if j is null or (public.act_task_table(p_activity) = 'act_task' and j->>'activity' <> p_activity) then raise exception 'ไม่พบข้อนี้ในแผน' using errcode = 'P0002'; end if;
  if not (coalesce(public.act_can_report(p_activity, (j->>'year')::int, j->>'unit', (j->>'parent_id')::uuid), false) or public.act_is_task_owner(j->>'owner_code')) then
    raise exception 'ไม่มีสิทธิ์อัพเดทแผนข้อนี้' using errcode = '42501';
  end if;
  execute format('select exists (select 1 from public.%I where parent_id = $1)::text', public.act_task_table(p_activity)) into u using p_task;
  if u = 'true' then raise exception 'ข้อหลักคิด %% จากข้อย่อย ให้อัพเดทที่ข้อย่อย' using errcode = '23514'; end if;
  if p_on is null or p_on > (now() at time zone 'Asia/Bangkok')::date then raise exception 'วันที่อัพเดทต้องไม่เกินวันนี้' using errcode = '23514'; end if;
  if coalesce(btrim(p_detail), '') = '' then raise exception 'ต้องพิมพ์รายละเอียด' using errcode = '23514'; end if;
  foreach u in array coalesce(p_photos, '{}') loop
    if u !~ ('/act-public/plan/' || p_activity || '/') then raise exception 'รูปไม่ได้อยู่ในโฟลเดอร์ของกิจกรรมนี้' using errcode = '23514'; end if;
  end loop;
  select base_progress, base_done_on into b from public.act_task_update where activity = p_activity and act_task = p_task limit 1;
  if not found then select (j->>'progress')::int as base_progress, (j->>'done_on')::date as base_done_on into b; end if;
  insert into public.act_task_update (activity, act_task, year, on_date, progress, detail, photos, base_progress, base_done_on, created_by_name)
    values (p_activity, p_task, (j->>'year')::int, p_on, p_progress, btrim(p_detail), coalesce(p_photos, '{}'), b.base_progress, b.base_done_on, v_name) returning act_task_update into v_id;
  /* ลงย้อนหลังก่อนอัพเดทล่าสุด = เก็บประวัติอย่างเดียว ไม่ถอย % ของแผน */
  if not exists (select 1 from public.act_task_update where activity = p_activity and act_task = p_task and on_date > p_on) then
    perform public.act_task_set(p_activity, p_task, p_progress, case when p_progress >= 100 then p_on end, v_name);
  end if;
  return v_id;
end $$;

/* ลบอัพเดทที่ลงผิด — คนที่แก้แผนข้อนั้นได้ หรือผู้รับผิดชอบที่ลงเอง · ลบตัวล่าสุด = % กลับไปเป็นของอัพเดทก่อนหน้า (ไม่มีแล้ว = ค่าก่อนเริ่มอัพเดท) */
create or replace function public.act_task_report_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.act_task_update; n public.act_task_update; j jsonb;
begin
  select * into r from public.act_task_update where act_task_update = p_id for update;
  if not found then raise exception 'ไม่พบอัพเดทนี้' using errcode = 'P0002'; end if;
  execute format('select to_jsonb(x) from public.%I x where act_task = $1', public.act_task_table(r.activity)) into j using r.act_task;
  if not (coalesce(public.act_can_report(r.activity, r.year, j->>'unit', (j->>'parent_id')::uuid), false)
          or (public.act_is_task_owner(j->>'owner_code') and r.created_by = auth.uid())) then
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

/* ลบข้อในแผน = อัพเดทของข้อนั้นหายด้วย (ผูกข้าม 3 ตาราง ใช้ foreign key ไม่ได้) */
create or replace function public.act_task_update_cleanup()
returns trigger language plpgsql security definer set search_path = public as $$
begin delete from public.act_task_update where act_task = old.act_task; return old; end $$;
do $$ declare t text; begin
  foreach t in array array['act_task', 'act02_task', 'act03_task'] loop
    execute format('drop trigger if exists act_task_update_cleanup on public.%I', t);
    execute format('create trigger act_task_update_cleanup after delete on public.%I for each row execute function public.act_task_update_cleanup()', t);
  end loop;
end $$;

-- รูป: act-public/plan/<กิจกรรม>/<ปี>/… — คณะกรรมการ/หัวหน้าทีม/ผู้รับผิดชอบข้อในแผนของกิจกรรมนั้น (ตำแหน่งงาน act_5s:manage เขียนได้ทั้งถังอยู่แล้ว)
create or replace function public.act_can_plan_photo(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_name like 'plan/%' and (
    public.act_is_committee(split_part(p_name, '/', 2))
    or (split_part(p_name, '/', 2) = 'act03' and public.has_role_perm('act_smf:manage'))
    or exists (select 1 from public.act_all_teams() t where t.activity = split_part(p_name, '/', 2) and t.year = public.act_year()
                 and t.unit is not null and t.role in ('chairman', 'vice') and t.code = public.act02_my_code())
    or case split_part(p_name, '/', 2)
         when 'act02' then exists (select 1 from public.act02_task k where public.act_is_task_owner(k.owner_code))
         when 'act03' then exists (select 1 from public.act03_task k where public.act_is_task_owner(k.owner_code))
         else exists (select 1 from public.act_task k where k.activity = split_part(p_name, '/', 2) and public.act_is_task_owner(k.owner_code)) end)
$$;
drop policy if exists act_public_plan_insert on storage.objects;
create policy act_public_plan_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'act-public' and public.act_can_plan_photo(name));

revoke all on function public.act_can_report(text, int, text, uuid), public.act_is_task_owner(text), public.act_task_set(text, uuid, int, date, text), public.act_task_update_cleanup(), public.act_can_plan_photo(text),
  public.act_task_report(text, uuid, date, int, text, text[], text), public.act_task_report_delete(uuid) from public, anon;
grant execute on function public.act_can_plan_photo(text), public.act_task_report(text, uuid, date, int, text, text[], text), public.act_task_report_delete(uuid) to authenticated;

-- ย้อนกลับ: drop table public.act_task_update; drop trigger act_task_update_cleanup on act_task/act02_task/act03_task;
--   drop policy act_public_plan_insert on storage.objects; drop function act_task_report, act_task_report_delete, act_task_set, act_can_report, act_is_task_owner, act_task_table, act_can_plan_photo, act_task_update_cleanup
