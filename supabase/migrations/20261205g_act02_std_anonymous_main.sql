-- ══ 🔒 5S แจ้งปัญหามาตรฐาน — ไม่เปิดเผยผู้แจ้งต่อทีม (2026-12-05 · คำสั่ง user · loop smf01) ══
-- "แจ้งปัญหามาตรฐาน ฉันต้องการข้อมูลผู้แจ้ง แต่ไม่แสดงข้อมูลให้ทีมทราบว่าใครคือคนแจ้ง แต่ผู้พัฒนามองเห็น"
-- project: MAIN "MAIN" (ewhdfqwfwofivojtsizn)
--   · ยังเก็บผู้แจ้งเหมือนเดิม (reported_code / reported_name / reported_by · act02_std_open ไม่เปลี่ยน)
--   · ซ่อนที่ฐาน ไม่ใช่แค่ซ่อนบนจอ: authenticated อ่านได้เฉพาะคอลัมน์ที่ไม่บอกตัวผู้แจ้ง (สิทธิ์อ่านรายคอลัมน์)
--     updated_by ซ่อนด้วย — ตอนเปิดเรื่องคือ uuid ผู้แจ้ง · anon ถอดสิทธิ์ทั้งหมด (ไม่เคยใช้)
--   · ผู้พัฒนา (คีย์ใหม่ `act_5s:reporter_view` · role admin ผ่านเสมอใน has_perm · role อื่นไม่ seed) อ่านผ่าน rpc act02_std_reporters(ปี)
--   · ผู้แจ้งยังกรอง "เฉพาะที่ฉันแจ้ง" ได้ผ่าน rpc act02_std_mine(ปี) (คืนแค่ id ของตัวเอง)
--   · ไม่มีแถวในตาราง ณ วันลง (05/12) — ไม่กระทบข้อมูลเดิม
-- ตรวจผล:
--   select column_name from information_schema.column_privileges where table_schema='public' and table_name='act02_std_issue' and grantee='authenticated' and privilege_type='SELECT' order by 1;
--     -- ต้องไม่มี reported_code / reported_name / reported_by / updated_by
--   select proname from pg_proc where proname in ('act02_std_mine', 'act02_std_reporters');   -- 2 แถว
--   select * from public.permission_catalog where resource = 'act_5s' and action = 'reporter_view';   -- 1 แถว
-- ย้อนกลับ:
--   grant select on public.act02_std_issue to authenticated;
--   drop function if exists public.act02_std_mine(int), public.act02_std_reporters(int);
--   delete from public.permission_catalog where resource = 'act_5s' and action = 'reporter_view';

-- 1) สิทธิ์อ่านรายคอลัมน์
revoke all on public.act02_std_issue from anon;
revoke select on public.act02_std_issue from authenticated;
grant select (act_std_issue, issue_no, year, title, description, photo, act_area, status, reported_at,
  progress_note, progress_at, fix_note, fix_photo, closed_at, handled_code, handled_name, updated_at)
  on public.act02_std_issue to authenticated;

-- 2) เรื่องที่ฉันแจ้ง (id อย่างเดียว)
create or replace function public.act02_std_mine(p_year int)
returns setof uuid language sql stable security definer set search_path = public as $$
  select s.act_std_issue from public.act02_std_issue s
   where s.year = p_year
     and (s.reported_by = auth.uid() or (s.reported_code is not null and upper(btrim(s.reported_code)) = public.act02_my_code()))
$$;

-- 3) ผู้แจ้งรายเรื่อง — เฉพาะผู้พัฒนา (ไม่มีสิทธิ์ = 42501)
create or replace function public.act02_std_reporters(p_year int)
returns table (act_std_issue uuid, reported_code text, reported_name text, reported_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.has_perm('act_5s:reporter_view'), false) then
    raise exception 'ไม่มีสิทธิ์ดูผู้แจ้ง (act_5s:reporter_view)' using errcode = '42501';
  end if;
  return query select s.act_std_issue, s.reported_code, s.reported_name, s.reported_at
    from public.act02_std_issue s where s.year = p_year;
end $$;

revoke all on function public.act02_std_mine(int), public.act02_std_reporters(int) from public, anon;
grant execute on function public.act02_std_mine(int), public.act02_std_reporters(int) to authenticated;

-- 4) คีย์สิทธิ์ใหม่ (ไม่ seed role_permissions — admin ผ่านเองใน has_perm · เปิดให้ role อื่นที่หน้า /permissions)
insert into public.permission_catalog (resource, action, label, group_name, sort)
select 'act_5s', 'reporter_view', '5S: ดูชื่อผู้แจ้งปัญหามาตรฐาน (ผู้พัฒนา · ทีมไม่เห็น)', 'คุณภาพ & วิศวกรรม', 791
where not exists (select 1 from public.permission_catalog where resource = 'act_5s' and action = 'reporter_view');
