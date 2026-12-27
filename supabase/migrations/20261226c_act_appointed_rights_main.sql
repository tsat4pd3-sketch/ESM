-- 👥 MAIN — สิทธิ์กิจกรรมมาจากการแต่งตั้งทีมประจำปี (26/12 · คำสั่ง user "แต่ละกิจกรรมทุกปีจะมีการแต่งตั้ง
--    ถ้าแต่งตั้งระดับของคนนั้น ก็มีสิทธิ์ดำเนินงานตามระดับที่กำหนด" · user เคาะตารางระดับ 21:24)
--    ประธาน/รอง/ผู้ประสานงาน = ทุกอย่างของกิจกรรมนั้น · หัวหน้า/รองทีมย่อย = แผน+บันทึกของทีมตัวเอง
--    ผู้ตรวจ = ตรวจ/ยืนยัน Issue (ไม่ใช่พื้นที่ตัวเอง) · ผู้รับผิดชอบพื้นที่ = แก้ Issue พื้นที่ตัวเอง (ฟังก์ชันเดิม) · ที่ปรึกษา/สมาชิก = ดู
--    🔴 ไม่ตัดสิทธิ์เดิมของใคร: ตำแหน่งงานใน role_permissions ใช้ได้เหมือนเดิม (has_role_perm) · การแต่งตั้ง "เพิ่ม" ให้เท่านั้น
--    🔴 ต้องลงก่อนโค้ดขึ้น (โค้ดใหม่บนฐานเก่า = ไม่มีใครได้สิทธิ์จากการแต่งตั้ง จอไม่พัง) · รันซ้ำได้
-- ย้อนกลับ: ดูท้ายไฟล์

-- 1) สิทธิ์ตามตำแหน่งงาน = ตัว has_perm เดิมทุกตัวอักษร (ใช้กับของที่ใช้ร่วมหลายกิจกรรม)
create or replace function public.has_role_perm(perm_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select
       -- บัญชีกลาง (shared) ห้ามลบ — ต้องเช็คก่อน admin เสมอ
       case when p.account_kind = 'shared' and perm_key like '%:delete' then false
       else
            p.role = 'admin'::user_role
            or exists (
              select 1 from role_permissions rp
              where rp.role = p.role
                and rp.permission_key = perm_key
                and rp.allowed
            )
            or (
              coalesce(p.is_dept_admin, false)
              and perm_key not like 'page:%'
              and exists (
                select 1 from role_permissions rp
                where rp.role = 'dept_admin'::user_role
                  and rp.permission_key = perm_key
                  and rp.allowed
              )
            )
       end
     from profiles p
     where p.id = auth.uid()),
    false
  );
$$;

-- 2) การแต่งตั้งของผู้ใช้คนนี้ (4 ตารางทีม + ทีม KYT) · ปี = ปีปฏิทินไทย
create or replace function public.act_year()
returns int language sql stable set search_path = public as $$
  select extract(year from now() at time zone 'Asia/Bangkok')::int
$$;
create or replace function public.act_all_teams()
returns table(activity text, year int, code text, role text, unit text, act_area uuid)
language sql stable security definer set search_path = public as $$
  select t.activity, t.year, upper(btrim(t.employee_code)), t.role, nullif(btrim(t.unit), ''), t.act_area from public.act_team t where t.status = 'Active'
  union all select 'act02', t.year, upper(btrim(t.employee_code)), t.role, nullif(btrim(t.unit), ''), t.act_area from public.act02_team t where t.status = 'Active'
  union all select 'act03', t.year, upper(btrim(t.employee_code)), t.role, nullif(btrim(t.unit), ''), null::uuid from public.act03_team t where t.status = 'Active'
  union all select 'act08', t.year, upper(btrim(t.employee_code)), t.role, null::text, null::uuid from public.act08_team t where t.status = 'Active'
$$;
/* คณะกรรมการ (ไม่มีชื่อทีมย่อย) ของปีนี้ · ปีนี้ยังไม่ตั้งคณะกรรมการ = ชุดปีก่อนยังทำงานได้ (ไว้ตั้งทีมปีใหม่) */
create or replace function public.act_is_committee(p_activity text)
returns boolean language sql stable security definer set search_path = public as $$
  with c as (select year, code from public.act_all_teams() where activity = p_activity and unit is null and role in ('chairman', 'vice', 'admin'))
  select public.act02_my_code() is not null and exists (
    select 1 from c where c.code = public.act02_my_code()
       and c.year = case when exists (select 1 from c x where x.year = public.act_year()) then public.act_year() else public.act_year() - 1 end)
$$;
/* หัวหน้า/รองหัวหน้าทีมย่อยของปีนี้ */
create or replace function public.act_is_lead(p_activity text, p_unit text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.act02_my_code() is not null and p_unit is not null and exists (
    select 1 from public.act_all_teams() t where t.activity = p_activity and t.year = public.act_year() and t.unit = p_unit
       and t.role in ('chairman', 'vice') and t.code = public.act02_my_code())
$$;

-- 3) has_perm = ตำแหน่งงานเดิม หรือ คณะกรรมการของกิจกรรมที่เป็นเจ้าของคีย์ (เฉพาะ act_*:manage/submit/check/approve
--    คีย์อื่นทั้งระบบไม่เปลี่ยนผล · act_5s:reporter_view (เห็นชื่อผู้แจ้ง) ไม่แจกผ่านการแต่งตั้ง)
create or replace function public.has_perm(perm_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role_perm(perm_key)
      or case when perm_key ~ '^act_[a-z0-9]+:(manage|submit|check|approve)$' then
           case split_part(perm_key, ':', 1)
             when 'act_100p'   then public.act_is_committee('act01')
             when 'act_5s'     then public.act_is_committee('act02')
             when 'act_smf'    then public.act_is_committee('act03')
             when 'act_kyt'    then public.act_is_committee('act11')   -- KYT อยู่ใน Safety (26/12)
             when 'act_kaizen' then public.act_is_committee('act05')
             when 'act_qcc'    then public.act_is_committee('act06')
             when 'act_cfo'    then public.act_is_committee('act08')
             else false end
         else false end
$$;

-- 4) ของที่ใช้ร่วมทุกกิจกรรม: เดิมคุมด้วย act_5s:manage ⇒ ตำแหน่งงานเดิม หรือ คณะกรรมการของกิจกรรมในแถวนั้น
--    (ห้ามใช้ has_perm('act_5s:manage') ตรงนี้ — คณะกรรมการ 5S จะแก้ของกิจกรรมอื่นได้)
drop policy if exists act_activity_write on public.act_activity;
create policy act_activity_write on public.act_activity for all to authenticated
  using ((select public.has_role_perm('act_5s:manage'))) with check ((select public.has_role_perm('act_5s:manage')));
do $$ declare t text; begin
  foreach t in array array['act_task', 'act_strategy', 'act_team'] loop
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for all to authenticated
      using ((select public.has_role_perm(''act_5s:manage'')) or public.act_is_committee(activity))
      with check ((select public.has_role_perm(''act_5s:manage'')) or public.act_is_committee(activity))', t || '_write', t);
  end loop;
end $$;
-- ไฟล์: เดิม act_5s:manage เขียนได้ทั้งถัง act-public ⇒ ตำแหน่งงานเดิม = ทั้งถัง · คณะกรรมการ = โฟลเดอร์ของกิจกรรมตัวเอง
create or replace function public.act_can_file(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p_name like '5s/%' then public.act_is_committee('act02')
    when p_name like 'strategy/%' then public.act_is_committee(split_part(p_name, '/', 2))
    else false end
$$;
drop policy if exists act_public_write on storage.objects;
create policy act_public_write on storage.objects for insert to authenticated
  with check (bucket_id = 'act-public' and ((select public.has_role_perm('act_5s:manage')) or public.act_can_file(name)));
drop policy if exists act_public_update on storage.objects;
create policy act_public_update on storage.objects for update to authenticated
  using (bucket_id = 'act-public' and ((select public.has_role_perm('act_5s:manage')) or public.act_can_file(name)));
drop policy if exists act_public_delete on storage.objects;
create policy act_public_delete on storage.objects for delete to authenticated
  using (bucket_id = 'act-public' and ((select public.has_role_perm('act_5s:manage')) or public.act_can_file(name)));

-- 5) Lean/Safety (ตรวจตามพื้นที่): คณะกรรมการใช้กติกาเดียวกัน — พ้นตำแหน่งแล้วแก้ไม่ได้
create or replace function public.chk_rights(p_activity text, p_year int)
returns jsonb language sql stable security definer set search_path = public as $$
  with me as (select public.act02_my_code() as code),
  t as (
    select t.role, t.unit, t.act_area from public.act_team t, me
     where me.code is not null and t.activity = p_activity and t.status = 'Active' and upper(btrim(t.employee_code)) = me.code and t.year = p_year
  ),
  k as (select coalesce(public.has_perm('chk:manage'), false) as adm, public.act_is_committee(p_activity) as com)
  select jsonb_build_object(
    'code', (select code from me),
    'manage', (select adm or com from k),
    'audit',  (select adm or com from k) or exists (select 1 from t where role = 'auditor' and p_year = public.act_year()),
    'owner_areas', coalesce((select jsonb_agg(distinct act_area) from t where role = 'owner' and act_area is not null), '[]'::jsonb)
  )
$$;

-- 6) หัวหน้า/รองหัวหน้าทีมย่อย — แผนงานของทีม (5S ทีม · Smart Factory โครงการ) · ข้อย่อยดูทีมจากข้อหลัก
create or replace function public.act_can_unit_task(p_activity text, p_year int, p_unit text, p_parent uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_year >= public.act_year() and public.act_is_lead(p_activity, case
    when p_parent is null then p_unit
    when p_activity = 'act02' then (select unit from public.act02_task where act_task = p_parent and year = p_year)
    when p_activity = 'act03' then (select unit from public.act03_task where act_task = p_parent and year = p_year) end)
$$;
drop policy if exists act02_task_lead_write on public.act02_task;
create policy act02_task_lead_write on public.act02_task for all to authenticated
  using (public.act_can_unit_task('act02', year, unit, parent_id)) with check (public.act_can_unit_task('act02', year, unit, parent_id));
drop policy if exists act03_task_lead_write on public.act03_task;
create policy act03_task_lead_write on public.act03_task for all to authenticated
  using (public.act_can_unit_task('act03', year, unit, parent_id)) with check (public.act_can_unit_task('act03', year, unit, parent_id));
-- ผลงานรายเดือนของโครงการตัวเอง (Smart Factory)
create or replace function public.act03_leads_project(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.act03_project p where p.act_project = p_project and p.year = public.act_year() and public.act_is_lead('act03', p.code))
$$;
drop policy if exists act03_project_month_lead_write on public.act03_project_month;
create policy act03_project_month_lead_write on public.act03_project_month for all to authenticated
  using (public.act03_leads_project(act_project)) with check (public.act03_leads_project(act_project));
-- KYT: หัวหน้าทีม KYT บันทึกของทีมตัวเอง
create or replace function public.act04_leads(p_group bigint default null)
returns boolean language sql stable security definer set search_path = public as $$
  select public.act02_my_code() is not null and exists (
    select 1 from public.act04_member m join public.act04_group g on g.id = m.group_id
     where (p_group is null or g.id = p_group) and g.year = public.act_year() and g.status = 'Active'
       and m.role = 'leader' and upper(btrim(m.employee_code)) = public.act02_my_code())
$$;
create or replace function public.act04_can_write_group(p_group bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_perm('act_kyt:manage')
      or public.act04_leads(p_group)
      or (public.has_perm('act_kyt:submit')
          and exists (select 1 from public.act04_group g
                       where g.id = p_group and g.status = 'Active'
                         and (public.app_all_units() or g.section = any (public.app_write_units()))));
$$;
drop policy if exists act_kyt_lead_insert on storage.objects;
create policy act_kyt_lead_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'act-kyt' and (name like 'photo/%' or name like 'video/%') and (select public.act04_leads()));
-- QCC: คณะกรรมการห้ามพิจารณากลุ่มตัวเอง (เดิมใครถือ manage ข้ามได้ — ตอนนี้ข้ามได้เฉพาะ manage จากตำแหน่งงาน)
create or replace function public.act06_can_review(p_year int, p_leader text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role_perm('act_qcc:manage')
      or ((public.has_perm('act_qcc:approve') or public.act06_is_committee(p_year))
          and p_leader is distinct from public.act06_my_code());
$$;

-- QCC: หัวหน้ากลุ่มแก้/ส่งโครงการของกลุ่มตัวเอง (เปลี่ยนหัวหน้า/ส่วนงานไม่ได้ · ส่งแล้วแก้ไม่ได้เหมือนเดิม) — guard เดิม เพิ่มเงื่อนไข v_own บรรทัดเดียว
create or replace function public.act06_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_mgr boolean; v_rev boolean; v_own boolean; v_content boolean;
  c_skip constant text[] := array['status', 'review_note', 'reviewed_by', 'reviewed_by_name', 'reviewed_at', 'submitted_at',
                                  'updated_at', 'updated_by', 'updated_by_name'];
begin
  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'submitted') then raise exception 'โครงการ QCC ใหม่ต้องเป็น "ร่าง" หรือ "ส่งพิจารณา"'; end if;
    new.review_note := null; new.reviewed_by := null; new.reviewed_by_name := null; new.reviewed_at := null;
    new.submitted_at := case when new.status = 'submitted' then now() end;
    return new;
  end if;

  if auth.uid() is null then return new; end if;   -- service_role / SQL Editor (งานผู้ดูแล)
  v_mgr := public.has_perm('act_qcc:manage');
  v_own := public.act06_can_write(old.section) and public.act06_can_write(new.section)
        or (public.act06_my_code() is not null and old.leader_code = public.act06_my_code() and new.leader_code = old.leader_code and new.section = old.section);
  v_rev := public.act06_can_review(old.year, old.leader_code);
  v_content := (to_jsonb(new) - c_skip) is distinct from (to_jsonb(old) - c_skip);

  if v_content and not v_mgr and not (v_own and old.status in ('draft', 'rejected')) then
    raise exception 'โครงการ QCC ที่ส่งแล้วแก้ไม่ได้ (แก้ได้อีกเมื่อ "ไม่ผ่าน") — หรือโครงการอยู่นอกส่วนงานของบัญชีนี้';
  end if;

  if new.status is distinct from old.status then
    if new.status = 'draft' and not v_mgr then raise exception 'โครงการ QCC กลับเป็นร่างไม่ได้'; end if;
    if new.status = 'submitted' then
      if old.status not in ('draft', 'rejected') and not v_mgr then raise exception 'ส่งพิจารณาได้เฉพาะโครงการร่าง / ไม่ผ่าน'; end if;
      if not v_own then raise exception 'ส่งพิจารณาได้เฉพาะเจ้าของโครงการ (act_qcc:submit ของส่วนงานนี้)'; end if;
      new.submitted_at := now();
      new.review_note := null; new.reviewed_by := null; new.reviewed_by_name := null; new.reviewed_at := null;
    elsif new.status in ('approved', 'rejected') then
      if old.status not in ('submitted', 'approved', 'rejected') then raise exception 'พิจารณาได้เฉพาะโครงการที่ส่งแล้ว'; end if;
      if not v_rev then raise exception 'พิจารณาได้เฉพาะคณะกรรมการ QCC ของปีนี้ (ห้ามพิจารณากลุ่มของตัวเอง)'; end if;
    end if;
  elsif (new.review_note is distinct from old.review_note) and not v_rev then
    raise exception 'ความเห็นผู้พิจารณาแก้ได้เฉพาะคณะกรรมการ QCC';
  end if;

  if new.status in ('approved', 'rejected') and (new.status is distinct from old.status or new.review_note is distinct from old.review_note) then
    new.reviewed_by := auth.uid();
    new.reviewed_by_name := coalesce(new.reviewed_by_name, (select full_name from public.profiles where id = auth.uid()));
    new.reviewed_at := now();
  end if;
  return new;
end $$;
drop policy if exists act06_qcc_leader_update on public.act06_qcc;
create policy act06_qcc_leader_update on public.act06_qcc for update to authenticated
  using (leader_code = (select public.act06_my_code())) with check (leader_code = (select public.act06_my_code()));
create or replace function public.act06_is_leader()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.act06_qcc q where q.leader_code = public.act06_my_code() and q.status in ('draft', 'rejected'))
$$;
drop policy if exists act_qcc_leader_insert on storage.objects;
create policy act_qcc_leader_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'act-qcc' and name like 'photo/%' and (select public.act06_is_leader()));

-- 7) ผู้ตรวจ 5S — ลงใบตรวจ Committee ที่มีชื่อตัวเองเป็นผู้ตรวจ (แก้ได้ · ลบใบไม่ได้)
create or replace function public.act02_auditor_row(p_type text, p_year int, p_auditors text[])
returns boolean language sql stable security definer set search_path = public as $$
  select p_type = 'COMMITTEE' and p_year = public.act_year() and public.act02_my_code() = any (p_auditors)
     and exists (select 1 from public.act_all_teams() t where t.activity = 'act02' and t.year = p_year
                    and t.role in ('auditor', 'audit_lead', 'audit_deputy') and t.code = public.act02_my_code())
$$;
create or replace function public.act02_auditor_of(p_audit uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.act02_audit a where a.act_audit = p_audit and public.act02_auditor_row(a.audit_type, a.year, a.auditors))
$$;
drop policy if exists act02_audit_auditor_insert on public.act02_audit;
create policy act02_audit_auditor_insert on public.act02_audit for insert to authenticated
  with check (public.act02_auditor_row(audit_type, year, auditors));
drop policy if exists act02_audit_auditor_update on public.act02_audit;
create policy act02_audit_auditor_update on public.act02_audit for update to authenticated
  using (public.act02_auditor_row(audit_type, year, auditors)) with check (public.act02_auditor_row(audit_type, year, auditors));
drop policy if exists act02_audit_score_auditor_write on public.act02_audit_score;
create policy act02_audit_score_auditor_write on public.act02_audit_score for all to authenticated
  using (public.act02_auditor_of(act_audit)) with check (public.act02_auditor_of(act_audit));
-- Issue: สร้าง/แก้ของใบตัวเองได้ · ปิดตรงๆ ไม่ได้ (ปิดผ่าน act02_issue_verify ที่กันพื้นที่ตัวเอง)
drop policy if exists act02_issue_auditor_write on public.act02_issue;
create policy act02_issue_auditor_write on public.act02_issue for all to authenticated
  using (status in ('OPEN', 'ON_PLAN', 'OVERDUE') and public.act02_auditor_of(act_audit))
  with check (status in ('OPEN', 'ON_PLAN', 'OVERDUE') and public.act02_auditor_of(act_audit));
create or replace function public.act02_is_auditor()
returns boolean language sql stable security definer set search_path = public as $$
  select public.act02_my_code() is not null and exists (select 1 from public.act_all_teams() t where t.activity = 'act02'
     and t.year = public.act_year() and t.role in ('auditor', 'audit_lead', 'audit_deputy') and t.code = public.act02_my_code())
$$;
drop policy if exists act_public_5s_auditor_insert on storage.objects;
create policy act_public_5s_auditor_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'act-public' and name like '5s/issue/%' and (select public.act02_is_auditor()));

-- ผู้ตรวจปิด Issue ของพื้นที่ตัวเองไม่ได้ (กติกาเดียวกับ Lean/Safety) — นอกนั้นเหมือน 20261205_act02_issue_followup_main.sql ทุกบรรทัด
create or replace function public.act02_issue_verify(p_issue uuid, p_ok boolean, p_note text default null, p_audit_no text default null, p_by_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record; rights jsonb; st text;
begin
  select i.*, a.year as audit_year into r
    from public.act02_issue i join public.act02_audit a on a.act_audit = i.act_audit
   where i.act_issue = p_issue for update of i;
  if not found then raise exception 'ไม่พบ Issue' using errcode = 'P0002'; end if;
  rights := public.act02_issue_rights(r.audit_year);
  if not ((rights->>'admin')::boolean or (rights->>'committee')::boolean or (rights->>'auditor')::boolean) then
    raise exception 'ไม่มีสิทธิ์ยืนยัน Issue (ต้องเป็นทีมตรวจปี % ขึ้นไป)', r.audit_year + 543 using errcode = '42501';
  end if;
  if (rights->'owner_areas') ? r.act_area::text and not public.has_role_perm('act_5s:manage') then
    raise exception 'ปิด Issue ของพื้นที่ตัวเองไม่ได้ ให้ผู้ตรวจคนอื่นปิด' using errcode = '42501';
  end if;
  if r.status <> 'WAIT_VERIFY' then raise exception 'Issue นี้ยังไม่ได้ส่งผลแก้ไข' using errcode = 'P0001'; end if;
  if not p_ok and coalesce(btrim(p_note), '') = '' then raise exception 'ตีกลับต้องพิมพ์เหตุผล' using errcode = '23514'; end if;
  st := case when p_ok then 'CLOSED' else 'OPEN' end;
  update public.act02_issue
     set status = st, verify_note = nullif(btrim(coalesce(p_note, '')), ''),
         verify_audit_no = case when p_ok then nullif(btrim(coalesce(p_audit_no, '')), '') else verify_audit_no end,
         verified_at = now(), verified_by_name = nullif(btrim(coalesce(p_by_name, '')), ''),
         updated_by = auth.uid(), updated_by_name = coalesce(nullif(btrim(p_by_name), ''), updated_by_name)
   where act_issue = p_issue;
  return jsonb_build_object('act_issue', p_issue, 'status', st);
end $$;

-- 8) จอถามครั้งเดียวตอนเข้าระบบ: ได้รับแต่งตั้งที่ไหน ระดับอะไร (ใช้เปิดเมนู/ปุ่ม · ด่านจริง = policy ข้างบน)
create or replace function public.act_my_access()
returns jsonb language sql stable security definer set search_path = public as $$
  with me as (select public.act02_my_code() as code),
  t as (select t.* from public.act_all_teams() t, me where me.code is not null and t.code = me.code and t.year = public.act_year()),
  a as (select distinct activity from public.act_all_teams() x, me where me.code is not null and x.code = me.code and x.year in (public.act_year(), public.act_year() - 1)),
  r as (
    select a.activity, public.act_is_committee(a.activity) as committee, exists (select 1 from t where t.activity = a.activity) as member,
           coalesce((select jsonb_agg(distinct t.unit) from t where t.activity = a.activity and t.unit is not null and t.role in ('chairman', 'vice')), '[]'::jsonb) as lead,
           exists (select 1 from t where t.activity = a.activity and t.role in ('auditor', 'audit_lead', 'audit_deputy')) as auditor
      from a),
  g as (select m.group_id, m.role from public.act04_member m join public.act04_group g on g.id = m.group_id, me
         where me.code is not null and upper(btrim(m.employee_code)) = me.code and g.year = public.act_year() and g.status = 'Active')
  select jsonb_build_object('code', (select code from me),
    'acts', coalesce((select jsonb_object_agg(activity, jsonb_build_object('committee', committee, 'lead', lead, 'auditor', auditor)) from r where committee or member), '{}'::jsonb),
    'kyt', exists (select 1 from g),
    'kyt_lead', coalesce((select jsonb_agg(distinct group_id) from g where role = 'leader'), '[]'::jsonb))
$$;

revoke all on function public.has_role_perm(text), public.act_year(), public.act_all_teams(), public.act_is_committee(text), public.act_is_lead(text, text),
  public.act_can_file(text), public.act_can_unit_task(text, int, text, uuid), public.act03_leads_project(uuid), public.act04_leads(bigint),
  public.act02_auditor_row(text, int, text[]), public.act02_auditor_of(uuid), public.act02_is_auditor(), public.act06_is_leader(), public.act_my_access() from public, anon;
-- act_all_teams = ใช้ภายในฟังก์ชันเท่านั้น (ไม่เปิดให้จอเรียก)
grant execute on function public.has_role_perm(text), public.act_year(), public.act_is_committee(text), public.act_is_lead(text, text),
  public.act_can_file(text), public.act_can_unit_task(text, int, text, uuid), public.act03_leads_project(uuid), public.act04_leads(bigint),
  public.act02_auditor_row(text, int, text[]), public.act02_auditor_of(uuid), public.act02_is_auditor(), public.act06_is_leader(), public.act_my_access() to authenticated;

-- ── ย้อนกลับ ────────────────────────────────────────────────────────────────────────────────────────────
-- 1) has_perm = เนื้อของ has_role_perm (ข้อ 1) · 2) policy act_activity/act_task/act_strategy/act_team/act_public_* กลับเป็น has_perm('act_5s:manage')
-- 3) drop policy: act02_task_lead_write, act03_task_lead_write, act03_project_month_lead_write, act_kyt_lead_insert, act06_qcc_leader_update, act_qcc_leader_insert, act02_audit_auditor_insert,
--    act02_audit_auditor_update, act02_audit_score_auditor_write, act02_issue_auditor_write, act_public_5s_auditor_insert
-- 4) chk_rights จาก 20261226_chk_central_audit_main.sql · act04_can_write_group / act06_can_review / act06_guard / act02_issue_verify จากไฟล์ act04 / 20261206e / 20261205_act02_issue_followup
