-- ══ ✅ ตารางตรวจประเมินที่ทุกกิจกรรมใช้ร่วม (ใบตรวจแสดงในหน้าของกิจกรรมนั้น) + ทีมกิจกรรมมีผู้ตรวจ/ผู้รับผิดชอบพื้นที่ · 2026-12-26 ══════════════════
-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- คำสั่ง user 26/12: "มีกิจกรรมอื่นๆ อยากนำไปใช้ เช่น Lean อยากไปตรวจตามพื้นที่ Safety … ออกแบบตารางกลาง และเลือกกิจกรรม หัวข้อย่อย"
--   + "กิจกรรมในทุกๆ ปีเขาจะตั้งทีมใหม่เพื่อรับผิดชอบตามโครงสร้าง 1 คน หลายกิจกรรมได้"
--   · 3 ชั้น: กิจกรรม → หัวข้อย่อย (chk_topic) → ข้อตรวจ (chk_item) แต่ละปี · จำนวนข้อเท่าไรก็ได้ · คะแนน 1–5 แบบ 5ส
--   · ใบตรวจ chk_audit + chk_score (เก็บข้อความข้อตรวจ ณ วันตรวจ) + chk_issue · เขียนผ่านฟังก์ชันเท่านั้น (คะแนนรวม/ผล คิดในฐาน)
--   · 5S ยังใช้ตาราง act02_* เดิม · พื้นที่ใช้ act02_area ร่วมกัน
--   · สิทธิ์ตามทีมของปี: คณะกรรมการ (ประธาน/รอง/ผู้ประสานงาน) = แก้แบบตรวจ + ทีมของกิจกรรมตัวเอง · ผู้ตรวจ = ตรวจ + ปิด Issue ·
--     ผู้รับผิดชอบพื้นที่ = ส่งผลแก้ · ปิด Issue ของพื้นที่ตัวเองหรือที่ตัวเองแก้ไม่ได้ · chk:manage (/permissions) = ทำได้ทุกกิจกรรม
-- ตรวจ: select count(*) from pg_tables where schemaname='public' and tablename like 'chk\_%';   -- 6
-- ย้อนกลับ: (ต้องไม่มีแถวทีม role auditor/owner ค้าง)
--   drop policy if exists act_team_committee_write on public.act_team; drop policy if exists act_public_chk_write on storage.objects;
--   drop view public.chk_audit_topic; drop function public.chk_copy_year(text, int), public.chk_issue_verify(uuid, boolean, text, text),
--     public.chk_issue_fix(uuid, text, text, text), public.chk_delete_audit(uuid), public.chk_save_audit(jsonb);
--   drop table public.chk_issue, public.chk_score, public.chk_audit, public.chk_item, public.chk_topic, public.chk_config;
--   drop function public.chk_can_upload(), public.chk_can_manage(text, int), public.chk_rights(text, int);
--   alter table public.act_team drop constraint act_team_roles, drop constraint act_team_role_check, drop column act_area; แล้วสร้าง 2 constraint เดิมกลับ (20261129b)
--   delete from public.permission_catalog where resource = 'chk'; delete from public.act_activity where code = 'act11';

-- 1) กิจกรรม Safety (ยังไม่มีในทะเบียน)
insert into public.act_activity (code, menu_key, name, sort_order) values ('act11', 'safety', 'Safety', 11)
on conflict (code) do nothing;

-- 2) ทีมกิจกรรม: เพิ่มบทบาท auditor (ผู้ตรวจ) + owner (ผู้รับผิดชอบพื้นที่ · ต้องระบุพื้นที่) — อยู่ในทีมย่อยเสมอ
alter table public.act_team add column if not exists act_area uuid references public.act02_area (act_area) on update cascade;
alter table public.act_team drop constraint if exists act_team_role_check;
alter table public.act_team add constraint act_team_role_check
  check (role in ('chairman', 'vice', 'admin', 'advisor', 'member', 'auditor', 'owner'));
alter table public.act_team drop constraint if exists act_team_roles;
alter table public.act_team add constraint act_team_roles check (
  (role = 'owner') = (act_area is not null)
  and case when unit is null then role in ('chairman', 'vice', 'admin', 'advisor') else role in ('chairman', 'vice', 'member', 'auditor', 'owner') end
);

-- 3) ตารางกลาง
create table if not exists public.chk_config (
  activity        text not null references public.act_activity (code) on update cascade,
  year            int  not null check (year between 2000 and 2100),
  pass_percent    numeric(5,2) not null check (pass_percent between 0 and 100),
  issue_score     int  not null default 3 check (issue_score between 0 and 5),   -- คะแนน ≤ ค่านี้ = ต้องมีรูป + คำอธิบาย และเปิด Issue
  due_days        int  not null check (due_days between 1 and 365),
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  updated_by_name text,
  primary key (activity, year)
);

create table if not exists public.chk_topic (
  chk_topic       uuid primary key default gen_random_uuid(),
  activity        text not null references public.act_activity (code) on update cascade,
  year            int  not null check (year between 2000 and 2100),
  topic_no        int  not null check (topic_no between 1 and 99),
  topic_name      text not null check (char_length(btrim(topic_name)) between 1 and 120),
  is_open         boolean not null default true,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  updated_by_name text,
  unique (activity, year, topic_no)
);

create table if not exists public.chk_item (
  chk_item        uuid primary key default gen_random_uuid(),
  chk_topic       uuid not null references public.chk_topic (chk_topic) on delete restrict,
  item_no         int  not null check (item_no between 1 and 99),
  item_name       text not null check (char_length(btrim(item_name)) between 1 and 300),
  score_max       int  not null default 5 check (score_max between 1 and 5),
  is_open         boolean not null default true,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  updated_by_name text,
  unique (chk_topic, item_no)
);

create table if not exists public.chk_audit (
  chk_audit       uuid primary key default gen_random_uuid(),
  audit_no        text not null unique,
  activity        text not null references public.act_activity (code) on update cascade,
  year            int  not null check (year between 2000 and 2100),
  act_area        uuid not null references public.act02_area (act_area) on update cascade,
  topics          uuid[] not null check (cardinality(topics) > 0),
  audited_on      date not null,
  auditors        jsonb not null default '[]'::jsonb check (jsonb_typeof(auditors) = 'array'),   -- [{code, name}] ณ วันตรวจ
  total_score     int  not null,
  max_score       int  not null check (max_score > 0),
  percent_score   numeric(5,2) not null,
  pass_percent    numeric(5,2) not null,                                                      -- เกณฑ์ ณ วันบันทึก
  issue_score     int  not null,
  result          text not null check (result in ('PASS', 'NEED_IMPROVE')),
  created_at      timestamptz not null default now(),
  created_by      uuid,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  updated_by_name text
);
create index if not exists chk_audit_activity_date_idx on public.chk_audit (activity, year, audited_on);
create index if not exists chk_audit_area_idx on public.chk_audit (act_area);

create table if not exists public.chk_score (
  chk_audit       uuid not null references public.chk_audit (chk_audit) on delete cascade,
  chk_item        uuid not null references public.chk_item (chk_item) on delete restrict,     -- ข้อที่ใช้แล้วลบไม่ได้ ให้ปิดแทน
  chk_topic       uuid not null references public.chk_topic (chk_topic) on delete restrict,
  topic_name      text not null,
  item_no         int  not null,
  item_name       text not null,                                                              -- ข้อความ ณ วันตรวจ
  score_max       int  not null,
  score           int  not null check (score between 1 and 5 and score <= score_max),
  primary key (chk_audit, chk_item)
);
create index if not exists chk_score_item_idx on public.chk_score (chk_item);
create index if not exists chk_score_topic_idx on public.chk_score (chk_topic);

create table if not exists public.chk_issue (
  chk_issue          uuid primary key default gen_random_uuid(),
  issue_no           text not null unique,
  chk_audit          uuid not null references public.chk_audit (chk_audit) on delete cascade,
  chk_item           uuid not null references public.chk_item (chk_item) on delete restrict,
  activity           text not null references public.act_activity (code) on update cascade,
  year               int  not null,
  act_area           uuid not null references public.act02_area (act_area) on update cascade,
  item_name          text not null,
  score              int  not null,
  description        text not null check (btrim(description) <> ''),
  photo_before       text not null check (photo_before <> ''),
  owners             jsonb not null default '[]'::jsonb,                                       -- ผู้รับผิดชอบพื้นที่ ณ วันเปิด
  due_date           date not null,
  status             text not null default 'OPEN' check (status in ('OPEN', 'WAIT_VERIFY', 'CLOSED')),
  action_description text,
  photo_after        text,
  action_date        date,
  action_by          uuid,
  action_by_name     text,
  verify_note        text,
  verified_at        timestamptz,
  verified_by_name   text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  updated_by         uuid,
  updated_by_name    text,
  unique (chk_audit, chk_item)
);
create index if not exists chk_issue_activity_idx on public.chk_issue (activity, year, status);
create index if not exists chk_issue_area_idx on public.chk_issue (act_area);

-- 4) สิทธิ์: คีย์กลาง + ฟังก์ชันสิทธิ์ตามทีม
insert into public.permission_catalog (resource, action, label, group_name, sort)
select 'chk', 'manage', 'ตรวจประเมินกลาง: ตรวจ · แก้แบบตรวจ · ปิด Issue ได้ทุกกิจกรรม (คนในทีมได้สิทธิ์จากทีมอยู่แล้ว)', 'คุณภาพ & วิศวกรรม', 799
where not exists (select 1 from public.permission_catalog where resource = 'chk' and action = 'manage');

create or replace function public.chk_rights(p_activity text, p_year int)
returns jsonb language sql stable security definer set search_path = public as $$
  with me as (select public.act02_my_code() as code),
  t as (
    select t.role, t.unit, t.act_area, t.year from public.act_team t, me
     where me.code is not null and t.activity = p_activity and t.status = 'Active' and upper(btrim(t.employee_code)) = me.code
       and t.year in (p_year, p_year - 1)
  ),
  k as (select coalesce(public.has_perm('chk:manage'), false) as adm)
  select jsonb_build_object(
    'code', (select code from me),
    -- คณะกรรมการปีก่อนตั้งแบบตรวจ/ทีมของปีใหม่ได้ (ปีใหม่ยังไม่มีทีม)
    'manage', (select adm from k) or exists (select 1 from t where unit is null and role in ('chairman', 'vice', 'admin')),
    'audit',  (select adm from k) or exists (select 1 from t where year = p_year and (role = 'auditor' or (unit is null and role in ('chairman', 'vice', 'admin')))),
    'owner_areas', coalesce((select jsonb_agg(distinct act_area) from t where year = p_year and role = 'owner'), '[]'::jsonb)
  )
$$;
create or replace function public.chk_can_manage(p_activity text, p_year int)
returns boolean language sql stable security definer set search_path = public as $$
  select (public.chk_rights(p_activity, p_year)->>'manage')::boolean
$$;
create or replace function public.chk_can_upload()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_perm('chk:manage') or exists (
    select 1 from public.act_team t where t.status = 'Active' and upper(btrim(t.employee_code)) = public.act02_my_code()
       and (t.role in ('auditor', 'owner') or (t.unit is null and t.role in ('chairman', 'vice', 'admin'))))
$$;

-- 5) บันทึกใบตรวจ (ใบ + คะแนน + Issue ในครั้งเดียว · ผิดข้อเดียว = ไม่บันทึกอะไรเลย)
--    p = { chk_audit?, activity, act_area, audited_on, topics:[uuid], auditors:[{code,name}], by_name, scores:[{item, score, description?, photo?}] }
create or replace function public.chk_save_audit(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := nullif(p->>'chk_audit', '')::uuid;
  v_act text := p->>'activity';
  v_area uuid := (p->>'act_area')::uuid;
  v_on date := (p->>'audited_on')::date;
  v_year int := extract(year from v_on)::int;
  v_by text := nullif(btrim(p->>'by_name'), '');
  v_topics uuid[]; v_old public.chk_audit; v_cfg public.chk_config; v_r jsonb;
  v_need int; v_got int; v_total int; v_max int; v_pct numeric(5,2); v_no text; v_owners jsonb; v_low record; v_iss public.chk_issue;
begin
  select array_agg(distinct x::uuid) into v_topics from jsonb_array_elements_text(p->'topics') x;
  if v_topics is null then raise exception 'เลือกหัวข้อย่อยอย่างน้อย 1 หัวข้อ' using errcode = '23514'; end if;
  if v_on > (now() at time zone 'Asia/Bangkok')::date then raise exception 'วันที่ตรวจเป็นวันในอนาคต' using errcode = '23514'; end if;
  if jsonb_array_length(coalesce(p->'auditors', '[]'::jsonb)) = 0 then raise exception 'เลือกผู้ตรวจอย่างน้อย 1 คน' using errcode = '23514'; end if;
  if v_id is not null then
    select * into v_old from public.chk_audit where chk_audit = v_id for update;
    if not found then raise exception 'ไม่พบใบตรวจ' using errcode = 'P0002'; end if;
    if v_old.activity <> v_act or v_old.act_area <> v_area or v_old.year <> v_year then
      raise exception 'ใบเดิมเปลี่ยนกิจกรรม พื้นที่ หรือปีไม่ได้' using errcode = '23514';
    end if;
  end if;
  v_r := public.chk_rights(v_act, v_year);
  if not (v_r->>'audit')::boolean then raise exception 'ไม่มีสิทธิ์ตรวจกิจกรรมนี้ (ต้องเป็นผู้ตรวจหรือคณะกรรมการปี %)', v_year + 543 using errcode = '42501'; end if;
  select * into v_cfg from public.chk_config where activity = v_act and year = v_year;
  if not found then raise exception 'ยังไม่ได้ตั้งเกณฑ์ของกิจกรรมนี้' using errcode = '23514'; end if;
  if exists (select 1 from unnest(v_topics) x left join public.chk_topic t on t.chk_topic = x and t.activity = v_act and t.year = v_year where t.chk_topic is null) then
    raise exception 'หัวข้อย่อยไม่ตรงกับกิจกรรมหรือปี' using errcode = '23514';
  end if;

  drop table if exists _need; drop table if exists _in;
  -- ข้อที่ต้องตรวจ = ข้อเดิมของใบ + ข้อที่เปิดอยู่ของหัวข้อที่เพิ่งเลือก (ใบเก่าไม่โดนบังคับตรวจข้อที่เพิ่มทีหลัง)
  create temp table _need on commit drop as
    select i.chk_item, i.chk_topic, coalesce(s.topic_name, t.topic_name) topic_name, coalesce(s.item_no, i.item_no) item_no, t.topic_no,
           coalesce(s.item_name, i.item_name) item_name, coalesce(s.score_max, i.score_max) score_max
      from public.chk_item i join public.chk_topic t on t.chk_topic = i.chk_topic
      left join public.chk_score s on s.chk_item = i.chk_item and s.chk_audit = v_id
     where i.chk_topic = any (v_topics)
       and (s.chk_item is not null or (i.is_open and (v_id is null or not (i.chk_topic = any (v_old.topics)))));
  create temp table _in on commit drop as
    select (x->>'item')::uuid item, (x->>'score')::int score, nullif(btrim(x->>'description'), '') description, nullif(x->>'photo', '') photo
      from jsonb_array_elements(p->'scores') x;
  select count(*) into v_need from _need;
  select count(*) into v_got from _need n join _in s on s.item = n.chk_item and s.score between 1 and n.score_max;
  if v_need = 0 then raise exception 'หัวข้อที่เลือกยังไม่มีข้อตรวจ' using errcode = '23514'; end if;
  if v_got <> v_need or (select count(*) from _in) <> v_need then raise exception 'ให้คะแนนยังไม่ครบหรือไม่ตรงข้อ (%/%)', v_got, v_need using errcode = '23514'; end if;
  if exists (select 1 from _in where score <= v_cfg.issue_score and (description is null or photo is null or photo !~ '/act-public/chk/')) then
    raise exception 'ข้อที่ได้ไม่เกิน % คะแนน ต้องมีรูปและคำอธิบาย', v_cfg.issue_score using errcode = '23514';
  end if;

  select sum(s.score), sum(n.score_max) into v_total, v_max from _need n join _in s on s.item = n.chk_item;
  v_pct := round(v_total * 100.0 / v_max, 2);
  if v_id is null then
    perform pg_advisory_xact_lock(hashtext('chk_audit_no|' || v_act));
    v_no := upper((select menu_key from public.act_activity where code = v_act)) || '-' || to_char(v_on, 'YYMM') || '-';
    v_no := v_no || lpad((coalesce((select max(substring(audit_no from '([0-9]+)$')::int) from public.chk_audit where audit_no like v_no || '%'), 0) + 1)::text, 3, '0');
    insert into public.chk_audit (audit_no, activity, year, act_area, topics, audited_on, auditors, total_score, max_score, percent_score, pass_percent, issue_score, result, created_by, updated_by, updated_by_name)
    values (v_no, v_act, v_year, v_area, v_topics, v_on, p->'auditors', v_total, v_max, v_pct, v_cfg.pass_percent, v_cfg.issue_score,
            case when v_pct >= v_cfg.pass_percent then 'PASS' else 'NEED_IMPROVE' end, auth.uid(), auth.uid(), v_by)
    returning chk_audit into v_id;
  else
    v_no := v_old.audit_no;
    update public.chk_audit set topics = v_topics, audited_on = v_on, auditors = p->'auditors', total_score = v_total, max_score = v_max, percent_score = v_pct,
           pass_percent = v_cfg.pass_percent, issue_score = v_cfg.issue_score, result = case when v_pct >= v_cfg.pass_percent then 'PASS' else 'NEED_IMPROVE' end,
           updated_by = auth.uid(), updated_by_name = v_by
     where chk_audit = v_id;
  end if;
  delete from public.chk_score where chk_audit = v_id;
  insert into public.chk_score (chk_audit, chk_item, chk_topic, topic_name, item_no, item_name, score_max, score)
  select v_id, n.chk_item, n.chk_topic, n.topic_name, n.item_no, n.item_name, n.score_max, s.score from _need n join _in s on s.item = n.chk_item;

  -- Issue: ข้อที่คะแนนไม่ต่ำแล้ว (หรือถอดหัวข้อออก) = ลบเฉพาะที่ยังไม่มีใครแก้ · ที่เดินต่อแล้วเก็บไว้
  delete from public.chk_issue i where i.chk_audit = v_id and i.status = 'OPEN' and i.action_date is null
     and not exists (select 1 from _in s where s.item = i.chk_item and s.score <= v_cfg.issue_score);
  select coalesce(jsonb_agg(jsonb_build_object('code', employee_code, 'name', employee_name) order by employee_code), '[]'::jsonb) into v_owners
    from public.act_team where activity = v_act and year = v_year and role = 'owner' and act_area = v_area and status = 'Active';
  for v_low in select n.*, s.score, s.description, s.photo from _need n join _in s on s.item = n.chk_item where s.score <= v_cfg.issue_score loop
    select * into v_iss from public.chk_issue where chk_audit = v_id and chk_item = v_low.chk_item;
    if found then
      if v_iss.status = 'OPEN' then
        update public.chk_issue set score = v_low.score, description = v_low.description, photo_before = v_low.photo, updated_by = auth.uid(), updated_by_name = v_by
         where chk_issue = v_iss.chk_issue;
      end if;
    else
      insert into public.chk_issue (issue_no, chk_audit, chk_item, activity, year, act_area, item_name, score, description, photo_before, owners, due_date, updated_by, updated_by_name)
      values (v_no || '-' || v_low.topic_no || '.' || v_low.item_no, v_id, v_low.chk_item, v_act, v_year, v_area, v_low.item_name, v_low.score, v_low.description, v_low.photo,
              v_owners, v_on + v_cfg.due_days, auth.uid(), v_by);
    end if;
  end loop;
  return jsonb_build_object('chk_audit', v_id, 'audit_no', v_no, 'percent', v_pct);
end $$;

create or replace function public.chk_delete_audit(p_audit uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.chk_audit; r jsonb;
begin
  select * into a from public.chk_audit where chk_audit = p_audit for update;
  if not found then raise exception 'ไม่พบใบตรวจ' using errcode = 'P0002'; end if;
  r := public.chk_rights(a.activity, a.year);
  if not ((r->>'manage')::boolean or ((r->>'audit')::boolean and a.created_by = auth.uid())) then
    raise exception 'ลบได้เฉพาะคนที่บันทึกใบนี้หรือคณะกรรมการ' using errcode = '42501';
  end if;
  if exists (select 1 from public.chk_issue where chk_audit = p_audit and (status <> 'OPEN' or action_date is not null)) then
    raise exception 'ใบนี้มี Issue ที่แก้ไปแล้ว ลบไม่ได้' using errcode = '23503';
  end if;
  delete from public.chk_audit where chk_audit = p_audit;
  return jsonb_build_object('chk_audit', p_audit);
end $$;

-- 6) Issue: ผู้รับผิดชอบพื้นที่ (หรือคณะกรรมการ) ส่งผลแก้ → ผู้ตรวจปิดหรือตีกลับ
create or replace function public.chk_issue_fix(p_issue uuid, p_desc text, p_photo text, p_by_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare i public.chk_issue; r jsonb;
begin
  select * into i from public.chk_issue where chk_issue = p_issue for update;
  if not found then raise exception 'ไม่พบ Issue' using errcode = 'P0002'; end if;
  r := public.chk_rights(i.activity, i.year);
  if not ((r->>'manage')::boolean or (r->'owner_areas') ? i.act_area::text) then
    raise exception 'ส่งผลแก้ได้เฉพาะผู้รับผิดชอบพื้นที่นี้หรือคณะกรรมการ' using errcode = '42501';
  end if;
  if i.status = 'CLOSED' then raise exception 'Issue นี้ปิดแล้ว' using errcode = 'P0001'; end if;
  if coalesce(btrim(p_desc), '') = '' then raise exception 'ต้องพิมพ์รายละเอียดการแก้ไข' using errcode = '23514'; end if;
  if coalesce(p_photo, '') !~ '/act-public/chk/' then raise exception 'ต้องแนบรูปหลังแก้ไข' using errcode = '23514'; end if;
  update public.chk_issue set action_description = btrim(p_desc), photo_after = p_photo, action_date = (now() at time zone 'Asia/Bangkok')::date,
         action_by = auth.uid(), action_by_name = nullif(btrim(p_by_name), ''), status = 'WAIT_VERIFY', verify_note = null, verified_at = null, verified_by_name = null,
         updated_by = auth.uid(), updated_by_name = nullif(btrim(p_by_name), '')
   where chk_issue = p_issue;
  return jsonb_build_object('chk_issue', p_issue, 'status', 'WAIT_VERIFY');
end $$;

create or replace function public.chk_issue_verify(p_issue uuid, p_ok boolean, p_note text default null, p_by_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare i public.chk_issue; r jsonb; st text := case when p_ok then 'CLOSED' else 'OPEN' end;
begin
  select * into i from public.chk_issue where chk_issue = p_issue for update;
  if not found then raise exception 'ไม่พบ Issue' using errcode = 'P0002'; end if;
  r := public.chk_rights(i.activity, i.year);
  if not (r->>'audit')::boolean then raise exception 'ปิด Issue ได้เฉพาะผู้ตรวจหรือคณะกรรมการ' using errcode = '42501'; end if;
  if (r->'owner_areas') ? i.act_area::text or i.action_by = auth.uid() then
    raise exception 'ปิด Issue ของพื้นที่ตัวเองหรือที่ตัวเองแก้ไม่ได้ ให้ผู้ตรวจคนอื่นปิด' using errcode = '42501';
  end if;
  if i.status <> 'WAIT_VERIFY' then raise exception 'Issue นี้ยังไม่ได้ส่งผลแก้ไข' using errcode = 'P0001'; end if;
  if not p_ok and coalesce(btrim(p_note), '') = '' then raise exception 'ตีกลับต้องพิมพ์เหตุผล' using errcode = '23514'; end if;
  update public.chk_issue set status = st, verify_note = nullif(btrim(p_note), ''), verified_at = now(), verified_by_name = nullif(btrim(p_by_name), ''),
         updated_by = auth.uid(), updated_by_name = nullif(btrim(p_by_name), '')
   where chk_issue = p_issue;
  return jsonb_build_object('chk_issue', p_issue, 'status', st);
end $$;

-- 7) ตั้งปีใหม่: คัดลอกเกณฑ์ + หัวข้อย่อย + ข้อตรวจที่เปิดอยู่จากปีก่อน (ปีปลายทางต้องยังไม่มีหัวข้อ)
create or replace function public.chk_copy_year(p_activity text, p_year int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; n uuid; nt int := 0; ni int := 0; c int;
begin
  if not public.chk_can_manage(p_activity, p_year) then raise exception 'ไม่มีสิทธิ์แก้แบบตรวจของกิจกรรมนี้' using errcode = '42501'; end if;
  if exists (select 1 from public.chk_topic where activity = p_activity and year = p_year) then raise exception 'ปีนี้มีหัวข้อย่อยแล้ว' using errcode = '23505'; end if;
  insert into public.chk_config (activity, year, pass_percent, issue_score, due_days, updated_by)
  select activity, p_year, pass_percent, issue_score, due_days, auth.uid() from public.chk_config where activity = p_activity and year = p_year - 1
  on conflict do nothing;
  for t in select * from public.chk_topic where activity = p_activity and year = p_year - 1 and is_open order by topic_no loop
    insert into public.chk_topic (activity, year, topic_no, topic_name, updated_by) values (p_activity, p_year, t.topic_no, t.topic_name, auth.uid()) returning chk_topic into n;
    insert into public.chk_item (chk_topic, item_no, item_name, score_max, updated_by)
    select n, item_no, item_name, score_max, auth.uid() from public.chk_item where chk_topic = t.chk_topic and is_open;
    get diagnostics c = row_count;
    nt := nt + 1; ni := ni + c;
  end loop;
  return jsonb_build_object('topics', nt, 'items', ni);
end $$;

-- 8) คะแนนรายหัวข้อย่อยของแต่ละใบ (แท็บผลตรวจ)
create or replace view public.chk_audit_topic with (security_invoker = true) as
select a.activity, a.year, a.audited_on, a.act_area, s.chk_audit, s.chk_topic, max(s.topic_name) as topic_name,
       sum(s.score)::int as score, sum(s.score_max)::int as score_max
  from public.chk_score s join public.chk_audit a on a.chk_audit = s.chk_audit
 group by a.activity, a.year, a.audited_on, a.act_area, s.chk_audit, s.chk_topic;

-- 9) RLS: อ่าน = login · แบบตรวจ = คณะกรรมการของกิจกรรม · ใบตรวจ/คะแนน/Issue = ฟังก์ชันข้อ 5–6 เท่านั้น
alter table public.chk_config enable row level security;
alter table public.chk_topic enable row level security;
alter table public.chk_item enable row level security;
alter table public.chk_audit enable row level security;
alter table public.chk_score enable row level security;
alter table public.chk_issue enable row level security;
do $$
declare t text;
begin
  foreach t in array array['chk_config', 'chk_topic', 'chk_item', 'chk_audit', 'chk_score', 'chk_issue'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_select') then
      execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_select', t);
    end if;
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    if not exists (select 1 from pg_trigger where tgrelid = ('public.' || t)::regclass and tgname = 'trg_audit') then
      execute format('create trigger trg_audit after insert or update or delete on public.%I for each row execute function public.fn_audit()', t);
    end if;
    if t <> 'chk_score' and not exists (select 1 from pg_trigger where tgrelid = ('public.' || t)::regclass and tgname = 'trg_set_updated_at') then
      execute format('create trigger trg_set_updated_at before update on public.%I for each row execute function public.fn_set_updated_at()', t);
    end if;
  end loop;
  foreach t in array array['chk_config', 'chk_topic'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_write') then
      execute format('create policy %I on public.%I for all to authenticated using (public.chk_can_manage(activity, year)) with check (public.chk_can_manage(activity, year))', t || '_write', t);
    end if;
  end loop;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'chk_item' and policyname = 'chk_item_write') then
    create policy chk_item_write on public.chk_item for all to authenticated
      using (exists (select 1 from public.chk_topic t where t.chk_topic = chk_item.chk_topic and public.chk_can_manage(t.activity, t.year)))
      with check (exists (select 1 from public.chk_topic t where t.chk_topic = chk_item.chk_topic and public.chk_can_manage(t.activity, t.year)));
  end if;
  -- คณะกรรมการแก้ทีมของกิจกรรมตัวเองได้ (เดิมต้องมี act_5s:manage)
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'act_team' and policyname = 'act_team_committee_write') then
    create policy act_team_committee_write on public.act_team for all to authenticated
      using (public.chk_can_manage(activity, year)) with check (public.chk_can_manage(activity, year));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'act_public_chk_write') then
    create policy act_public_chk_write on storage.objects for insert to authenticated
      with check (bucket_id = 'act-public' and name like 'chk/%' and (select public.chk_can_upload()));
  end if;
end $$;
grant insert, update, delete on public.chk_config, public.chk_topic, public.chk_item to authenticated;
grant select on public.chk_audit_topic to authenticated;

revoke all on function public.chk_rights(text, int), public.chk_can_manage(text, int), public.chk_can_upload(), public.chk_save_audit(jsonb), public.chk_delete_audit(uuid),
  public.chk_issue_fix(uuid, text, text, text), public.chk_issue_verify(uuid, boolean, text, text), public.chk_copy_year(text, int) from public, anon;
grant execute on function public.chk_rights(text, int), public.chk_can_manage(text, int), public.chk_can_upload(), public.chk_save_audit(jsonb), public.chk_delete_audit(uuid),
  public.chk_issue_fix(uuid, text, text, text), public.chk_issue_verify(uuid, boolean, text, text), public.chk_copy_year(text, int) to authenticated;

notify pgrst, 'reload schema';
-- ✅ ลงฐานจริงแล้ว 2026-12-26 17:30 (user กด "ขึ้นระบบเลย")
