-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- ♻️ 5S Issue ติดตามแก้ไข (2026-12-05 · คำสั่ง user · loop smf01 · จองใน docs/WORK-CLAIMS.md)
--   ใบตรวจให้ข้อ ≤ 3 = Issue (OPEN) → เจ้าของพื้นที่ (ขึ้นไป) แนบรูปหลังแก้ + รายละเอียด → WAIT_VERIFY
--   → ผู้ตรวจรอบถัดไปยืนยัน: ปิด (CLOSED) หรือ ตีกลับ (OPEN + เหตุผล)
--   กำหนดเสร็จ (`due_date`) = วันก่อนสัปดาห์ที่ตรวจรอบถัดไปตามแผนตรวจ — จอคิดตอนสร้าง Issue (`dueByNextPlan` ใน src/pages/activity5s/dash.js)
--
-- ทำไมต้องเป็นฟังก์ชัน (ไม่เปิด RLS เขียนตรง): เจ้าของพื้นที่ส่วนใหญ่ไม่มีสิทธิ์ act_5s:manage และต้องแก้ได้ "เฉพาะช่อง Action ของ Issue พื้นที่ตัวเอง"
--   ⇒ 2 ฟังก์ชัน security definer ตรวจสิทธิ์รายแถวเอง · ตาราง/RLS เดิมไม่แตะ (คนมี act_5s:manage ยังเขียนตรงได้เหมือนเดิม)
--   · เจ้าของพื้นที่ขึ้นไป = owner ของพื้นที่นั้น (ปีของใบตรวจ) · คณะกรรมการ (admin/chairman/vice/advisor) · has_perm('act_5s:manage')
--   · ผู้ยืนยัน = ทีมตรวจ (auditor) ของปีนั้น · คณะกรรมการ · has_perm('act_5s:manage')
--   · ตัวตนผู้ใช้ = profiles.employee_id → employees.employee_id_code จับกับ act02_team.employee_code (ตัดช่องว่าง/ตัวพิมพ์)
--
-- 🐞 แถม: bucket `act-public` เดิมรับแค่ PDF ⇒ รูปปัญหา (webp/jpeg) ของใบตรวจ 5S อัปไม่ได้ — เพิ่มชนิดรูป
--
-- ตรวจผล:
--   select allowed_mime_types from storage.buckets where id='act-public';                     -- มี image/webp, image/jpeg
--   select proname from pg_proc where proname like 'act02\_issue\_%' or proname like 'act02\_my\_%';  -- 4 ตัว
--   select public.act02_issue_rights(2026);                                                     -- {code, admin, owner_areas, auditor, committee}
-- ย้อนกลับ (ไม่มีอะไรอ้าง นอกจากจอ 5S):
--   drop policy if exists act_public_action_write on storage.objects;
--   drop function if exists public.act02_issue_verify(uuid, boolean, text, text, text), public.act02_issue_action(uuid, text, text, text),
--     public.act02_issue_rights(int), public.act02_my_code(), public.act02_can_upload_action();
--   alter table public.act02_issue drop column if exists verify_note, drop column if exists verified_at, drop column if exists verified_by_name;
--   update storage.buckets set allowed_mime_types = array['application/pdf'] where id = 'act-public';

-- 1) คอลัมน์ผลยืนยัน (nullable · ของเดิมไม่กระทบ)
alter table public.act02_issue add column if not exists verify_note text;
alter table public.act02_issue add column if not exists verified_at timestamptz;
alter table public.act02_issue add column if not exists verified_by_name text;

-- 2) bucket รับรูปด้วย
update storage.buckets
   set allowed_mime_types = array['application/pdf', 'image/webp', 'image/jpeg', 'image/png']
 where id = 'act-public';

-- 3) รหัสพนักงานของผู้ใช้ที่ login
create or replace function public.act02_my_code()
returns text language sql stable security definer set search_path = public as $$
  select upper(btrim(e.employee_id_code))
    from public.profiles p join public.employees e on e.id = p.employee_id
   where p.id = auth.uid()
$$;

-- 4) สิทธิ์ของผู้ใช้ในปีหนึ่ง (จอใช้ตัดสินปุ่ม · ฟังก์ชันเขียนตรวจซ้ำเอง)
create or replace function public.act02_issue_rights(p_year int)
returns jsonb language sql stable security definer set search_path = public as $$
  with me as (select public.act02_my_code() as code),
  t as (
    select t.role, t.act_area from public.act02_team t, me
     where me.code is not null and t.year = p_year and t.status = 'Active' and upper(btrim(t.employee_code)) = me.code
  )
  select jsonb_build_object(
    'code', (select code from me),
    'admin', coalesce(public.has_perm('act_5s:manage'), false),
    'owner_areas', coalesce((select jsonb_agg(distinct act_area) from t where role = 'owner' and act_area is not null), '[]'::jsonb),
    'auditor', exists (select 1 from t where role = 'auditor'),
    'committee', exists (select 1 from t where role in ('admin', 'chairman', 'vice', 'advisor'))
  )
$$;

-- 5) เจ้าของพื้นที่ (ขึ้นไป) ส่งผลแก้ไข: รูปหลังแก้ + รายละเอียด → WAIT_VERIFY
create or replace function public.act02_issue_action(p_issue uuid, p_desc text, p_photo text, p_by_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record; y int; rights jsonb;
begin
  select i.*, a.year as audit_year into r
    from public.act02_issue i join public.act02_audit a on a.act_audit = i.act_audit
   where i.act_issue = p_issue for update of i;
  if not found then raise exception 'ไม่พบ Issue' using errcode = 'P0002'; end if;
  y := r.audit_year;
  rights := public.act02_issue_rights(y);
  if not ((rights->>'admin')::boolean or (rights->>'committee')::boolean
          or (rights->'owner_areas') ? r.act_area::text) then
    raise exception 'ไม่มีสิทธิ์แก้ Issue ของพื้นที่นี้ (ต้องเป็นเจ้าของพื้นที่ปี % ขึ้นไป)', y + 543 using errcode = '42501';
  end if;
  if r.status not in ('OPEN', 'OVERDUE', 'WAIT_VERIFY') then
    raise exception 'Issue นี้ปิดแล้ว' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_desc), '') = '' then raise exception 'ต้องพิมพ์รายละเอียดการแก้ไข' using errcode = '23514'; end if;
  if coalesce(p_photo, '') !~ '/act-public/5s/action/' then raise exception 'ต้องแนบรูปหลังแก้ไข' using errcode = '23514'; end if;
  update public.act02_issue
     set action_description = btrim(p_desc), photo_after = array[p_photo],
         action_date = (now() at time zone 'Asia/Bangkok')::date, status = 'WAIT_VERIFY',
         verify_note = null, verified_at = null, verified_by_name = null,
         updated_by = auth.uid(), updated_by_name = coalesce(nullif(btrim(p_by_name), ''), updated_by_name)
   where act_issue = p_issue;
  return jsonb_build_object('act_issue', p_issue, 'status', 'WAIT_VERIFY');
end $$;

-- 6) ผู้ตรวจรอบถัดไปยืนยัน: ปิด หรือ ตีกลับ (ต้องมีเหตุผล)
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

-- 7) อัปรูปหลังแก้ (เฉพาะโฟลเดอร์ 5s/action/) — คนในทีม 5S ที่เป็นเจ้าของพื้นที่/คณะกรรมการ (คนมี act_5s:manage ผ่าน policy เดิมอยู่แล้ว)
create or replace function public.act02_can_upload_action()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.act02_team t
     where t.status = 'Active' and t.role in ('owner', 'admin', 'chairman', 'vice', 'advisor')
       and upper(btrim(t.employee_code)) = public.act02_my_code()
  )
$$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'act_public_action_write') then
    create policy act_public_action_write on storage.objects for insert to authenticated
      with check (bucket_id = 'act-public' and name like '5s/action/%' and (select public.act02_can_upload_action()));
  end if;
end $$;

revoke all on function public.act02_my_code(), public.act02_issue_rights(int), public.act02_can_upload_action(),
  public.act02_issue_action(uuid, text, text, text), public.act02_issue_verify(uuid, boolean, text, text, text) from public, anon;
grant execute on function public.act02_my_code(), public.act02_issue_rights(int), public.act02_can_upload_action(),
  public.act02_issue_action(uuid, text, text, text), public.act02_issue_verify(uuid, boolean, text, text, text) to authenticated;
