-- ⏰ e-Workflow SLA · เตือน 75% · แจ้งหัวหน้าเมื่อเกินกำหนด (MAIN · ชื่อในจอ "MAIN" · ewhdfqwfwofivojtsizn · 2026-12-23)
--
-- user เคาะ: นับ "ชั่วโมงทำงาน 08:00–17:30 ข้ามวันหยุดตามปฏิทินบริษัท" (E-WORKFLOW-DESIGN §14.2 B · 13/11)
--            · เกินกำหนด = แจ้งหัวหน้า ไม่ย้ายงานให้อัตโนมัติ (§14.2 C) · เตือนผู้รับงานที่ 75% ของ SLA (23/12)
--            · แจ้งหัวหน้า "ครั้งเดียว" ต่อใบต่อขั้น (23/12)
--
-- ① wf_tasks + due_at / warn_at / warned_at / escalated_at / escalated_to (additive · nullable · ของเดิม = ไม่มี SLA)
-- ② wf_work_add(from, hours) — บวกชั่วโมงทำงาน · กฎวันทำงานตรงกับ isWorkingDayFrom() (src/utils/workingDay.js):
--      มาร์คในปฏิทิน = 'working' เท่านั้นที่ทำงาน · ไม่มาร์ค = จ–ศ ทำงาน · คู่ฝั่ง JS = addWorkHours() (src/utils/wfSla.js · มีเทส)
-- ③ trigger ตอนสร้างงาน: อ่าน steps[step_index].sla.hours จากเวอร์ชันของใบ → ตั้ง due_at / warn_at
--      ว่าง/ไม่ใช่ตัวเลข/≤0 = ไม่มี SLA (ห้ามเดา) · ไม่แตะ wf_open_step
-- ④ wf_head_of(uid) — หัวหน้า/รักษาการของหน่วยในผังองค์กร ไล่ขึ้นจาก profiles.org_node_id (กติกาเดียวกับ creator_head ใน wf_resolve)
-- ⑤ wf_sla_scan() ทุก 15 นาที — เตือน (wf.sla_warning → ผู้รับงาน) · เกินกำหนด (wf.escalated → หัวหน้าของผู้รับงาน)
--      ยิงผ่าน send-event-notification แบบเดียวกับ fn_lpa_missed_scan · extra_user_ids ไม่เกิน 20 ต่อครั้ง
--      หาหัวหน้าไม่เจอ = ยังตั้ง escalated_at (ไม่ยิงซ้ำ) · escalated_to = '{}' ⇒ จอเขียนว่า "ไม่พบหัวหน้าในผัง"
-- ⑥ wf_can_see: หัวหน้าที่ถูกแจ้ง (escalated_to) เปิดดูใบได้ — ไม่งั้นกดแจ้งเตือนแล้วเจอ "ไม่พบใบ"
-- ⑦ notification_rules 2 แถว (can_mute=false = คิวงานที่รอคนลงมือ)
--
-- ย้อน (ลำดับ): select cron.unschedule('wf-sla-scan');
--   drop trigger if exists trg_wf_tasks_sla on public.wf_tasks; drop function if exists public.wf_tasks_sla(), public.wf_sla_scan(), public.wf_head_of(uuid), public.wf_work_add(timestamptz, numeric);
--   คืน wf_can_see จาก migration ก่อนหน้า (ตัดบรรทัด escalated_to ออก) · delete from notification_rules where event_key in ('wf.sla_warning','wf.escalated');
--   คอลัมน์ใหม่ทิ้งไว้ได้ (nullable · ไม่มีใครอ่านแล้วไม่พัง)

-- ① ─────────────────────────────────────────────────────────────
alter table public.wf_tasks add column if not exists due_at       timestamptz;
alter table public.wf_tasks add column if not exists warn_at      timestamptz;
alter table public.wf_tasks add column if not exists warned_at    timestamptz;
alter table public.wf_tasks add column if not exists escalated_at timestamptz;
alter table public.wf_tasks add column if not exists escalated_to uuid[];
comment on column public.wf_tasks.due_at       is 'กำหนดเสร็จ = สร้างงาน + sla.hours (ชั่วโมงทำงาน 08:00–17:30 ข้ามวันหยุด) · null = ขั้นนี้ไม่มี SLA';
comment on column public.wf_tasks.warn_at      is 'เวลาเตือนผู้รับงาน = 75% ของ SLA';
comment on column public.wf_tasks.escalated_to is 'หัวหน้าที่ถูกแจ้งตอนเกินกำหนด · {} = ไล่ผังแล้วไม่พบหัวหน้า';
create index if not exists wf_tasks_sla_open_idx on public.wf_tasks (due_at) where status = 'open' and due_at is not null;

-- ② ─────────────────────────────────────────────────────────────
create or replace function public.wf_work_add(p_from timestamptz, p_hours numeric)
returns timestamptz
language plpgsql
stable
set search_path = public
as $$
declare
  t      timestamp := p_from at time zone 'Asia/Bangkok';
  remain numeric   := p_hours * 60;            -- นาที
  d      date;
  v_type text;
  ws     timestamp;
  we     timestamp;
  avail  numeric;
  guard  int := 0;
begin
  if p_from is null or p_hours is null or p_hours <= 0 then return null; end if;
  loop
    guard := guard + 1;
    if guard > 800 then return null; end if;   -- ปฏิทินผิดปกติ (หยุดยาวเกิน 2 ปี) = ไม่ตั้งกำหนด ดีกว่าวนไม่จบ
    d := t::date;
    select day_type into v_type from company_calendar where work_date = d;
    if (v_type is not null and v_type = 'working') or (v_type is null and extract(isodow from d) between 1 and 5) then
      ws := d + time '08:00';
      we := d + time '17:30';
      if t < ws then t := ws; end if;
      if t < we then
        avail := extract(epoch from (we - t)) / 60;
        if remain <= avail then
          return (t + make_interval(secs => (remain * 60)::double precision)) at time zone 'Asia/Bangkok';
        end if;
        remain := remain - avail;
      end if;
    end if;
    t := (d + 1) + time '08:00';
  end loop;
end $$;

-- ③ ─────────────────────────────────────────────────────────────
create or replace function public.wf_tasks_sla()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_raw text; v_h numeric; v_from timestamptz := coalesce(new.created_at, now());
begin
  select v.flow_schema->'steps'->new.step_index->'sla'->>'hours' into v_raw
    from wf_instances i join wf_versions v on v.id = i.version_id
   where i.id = new.instance_id;
  if v_raw is null or v_raw !~ '^\s*[0-9]+(\.[0-9]+)?\s*$' then return new; end if;
  v_h := v_raw::numeric;
  if v_h <= 0 then return new; end if;
  new.due_at  := wf_work_add(v_from, v_h);
  new.warn_at := wf_work_add(v_from, v_h * 0.75);
  return new;
end $$;

drop trigger if exists trg_wf_tasks_sla on public.wf_tasks;
create trigger trg_wf_tasks_sla before insert on public.wf_tasks
  for each row execute function public.wf_tasks_sla();

-- ④ ─────────────────────────────────────────────────────────────
create or replace function public.wf_head_of(p_uid uuid)
returns uuid[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_node  uuid;
  v_heads uuid[];
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  guard   int := 0;
begin
  select p.org_node_id into v_node from profiles p where p.id = p_uid;
  while v_node is not null and guard < 20 loop
    guard := guard + 1;
    select array_agg(distinct a.profile_id) into v_heads
      from org_assignments a join profiles p on p.id = a.profile_id
     where a.org_node_id = v_node and a.profile_id <> p_uid
       and coalesce(p.account_kind, '') <> 'shared'
       and a.kind in ('head', 'acting')
       and (a.starts_on is null or a.starts_on <= v_today)
       and (a.ends_on   is null or a.ends_on   >= v_today);
    if v_heads is not null then return v_heads; end if;
    select n.parent_id into v_node from org_nodes n where n.id = v_node;
  end loop;
  return '{}';
end $$;

-- ⑤ ─────────────────────────────────────────────────────────────
create or replace function public.wf_sla_scan()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url  text := 'https://ewhdfqwfwofivojtsizn.supabase.co/functions/v1/send-event-notification';
  v_now  timestamptz := now();
  r      record;
  v_to   uuid[];
  v_k    int;
  n_warn int := 0;
  n_esc  int := 0;
  n_nohead int := 0;
begin
  -- เตือน 75% → ผู้รับงานของขั้นนั้น (1 ข้อความต่อใบต่อขั้น)
  for r in
    select t.instance_id, t.step_index, array_agg(t.id) ids, array_agg(distinct t.assignee_id) uids, min(t.due_at) due,
           i.doc_no, i.title, coalesce(v.flow_schema->'steps'->t.step_index->>'label', t.step_key) step_label
      from wf_tasks t join wf_instances i on i.id = t.instance_id join wf_versions v on v.id = i.version_id
     where t.status = 'open' and i.status = 'in_progress'
       and t.warn_at is not null and t.warn_at <= v_now and t.warned_at is null
       and t.due_at > v_now
     group by t.instance_id, t.step_index, t.step_key, i.doc_no, i.title, v.flow_schema
  loop
    v_k := 1;
    while v_k <= coalesce(array_length(r.uids, 1), 0) loop
      perform net.http_post(
        url := v_url, headers := jsonb_build_object('Content-Type', 'application/json'),
        body := jsonb_build_object(
          'event', 'wf.sla_warning',
          'title', '⏰ ใกล้ครบกำหนด — ' || coalesce(r.doc_no, '') || ' ' || coalesce(r.title, ''),
          'type', 'warning', 'ref_table', 'wf_instances', 'ref_id', r.instance_id,
          'link', '/workflows?tab=inbox',
          'extra_user_ids', to_jsonb(r.uids[v_k:v_k + 19]),
          'lines', to_jsonb(array[
            'ขั้น: ' || coalesce(r.step_label, '-'),
            'ครบกำหนด ' || to_char(r.due at time zone 'Asia/Bangkok', 'DD/MM/YYYY HH24:MI') || ' (นับเฉพาะเวลาทำงาน 08:00–17:30)'
          ])));
      v_k := v_k + 20;
    end loop;
    update wf_tasks set warned_at = v_now where id = any(r.ids);
    n_warn := n_warn + 1;
  end loop;

  -- เกินกำหนด → หัวหน้าของผู้รับงาน (ครั้งเดียว)
  for r in
    select t.instance_id, t.step_index, array_agg(t.id) ids, array_agg(distinct t.assignee_id) uids, min(t.due_at) due,
           i.doc_no, i.title, coalesce(v.flow_schema->'steps'->t.step_index->>'label', t.step_key) step_label,
           (select string_agg(coalesce(p.full_name, '?'), ', ' order by p.full_name) from profiles p
             where p.id in (select distinct t2.assignee_id from wf_tasks t2
                             where t2.instance_id = t.instance_id and t2.step_index = t.step_index and t2.status = 'open')) who
      from wf_tasks t join wf_instances i on i.id = t.instance_id join wf_versions v on v.id = i.version_id
     where t.status = 'open' and i.status = 'in_progress'
       and t.due_at is not null and t.due_at <= v_now and t.escalated_at is null
     group by t.instance_id, t.step_index, t.step_key, i.doc_no, i.title, v.flow_schema
  loop
    select coalesce(array_agg(distinct h), '{}') into v_to
      from unnest(r.uids) a, unnest(wf_head_of(a)) h
     where h <> all(r.uids);
    if coalesce(array_length(v_to, 1), 0) = 0 then
      n_nohead := n_nohead + 1;
    else
      v_k := 1;
      while v_k <= array_length(v_to, 1) loop
        perform net.http_post(
          url := v_url, headers := jsonb_build_object('Content-Type', 'application/json'),
          body := jsonb_build_object(
            'event', 'wf.escalated',
            'title', '🔺 เกินกำหนด — ' || coalesce(r.doc_no, '') || ' ' || coalesce(r.title, ''),
            'type', 'warning', 'ref_table', 'wf_instances', 'ref_id', r.instance_id,
            'link', '/workflows?tab=all',
            'extra_user_ids', to_jsonb(v_to[v_k:v_k + 19]),
            'lines', to_jsonb(array[
              'ขั้น: ' || coalesce(r.step_label, '-') || ' · รอ: ' || coalesce(r.who, '-'),
              'ครบกำหนดเมื่อ ' || to_char(r.due at time zone 'Asia/Bangkok', 'DD/MM/YYYY HH24:MI') || ' (นับเฉพาะเวลาทำงาน)',
              'ระบบแจ้งหัวหน้าเท่านั้น ไม่ได้ย้ายงาน'
            ])));
        v_k := v_k + 20;
      end loop;
      n_esc := n_esc + 1;
    end if;
    update wf_tasks set escalated_at = v_now, escalated_to = v_to,
                        warned_at = coalesce(warned_at, v_now)
     where id = any(r.ids);
  end loop;

  return jsonb_build_object('warned', n_warn, 'escalated', n_esc, 'no_head', n_nohead);
end $$;

revoke all on function public.wf_sla_scan() from public, anon, authenticated;
revoke all on function public.wf_tasks_sla() from public, anon, authenticated;

-- ⑥ ─────────────────────────────────────────────────────────────
create or replace function public.wf_can_see(p_instance uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from wf_instances i join wf_defs d on d.id = i.def_id
    where i.id = p_instance and (
      i.subject_kind is not null
      or i.created_by = auth.uid()
      or exists (select 1 from wf_tasks t where t.instance_id = i.id and t.assignee_id = auth.uid())
      or exists (select 1 from wf_tasks t where t.instance_id = i.id and auth.uid() = any(t.escalated_to))
      or exists (select 1 from wf_actions a where a.instance_id = i.id and a.actor_id = auth.uid())
      or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'::user_role)
      or (has_perm('wf:view_all:' || d.key) and wf_can_own(i.section))
    ));
$$;

-- ⑦ ─────────────────────────────────────────────────────────────
insert into public.notification_rules (event_key, label, category, is_enabled, sort_order, channel_ids, inapp_roles, link, can_mute)
values ('wf.sla_warning', 'e-Workflow: งานใกล้ครบกำหนด (75% ของ SLA)', 'workflow', true, 11, '{}', '{}', '/workflows?tab=inbox', false),
       ('wf.escalated',   'e-Workflow: งานเกินกำหนด → แจ้งหัวหน้า',      'workflow', true, 12, '{}', '{}', '/workflows?tab=all',   false)
on conflict (event_key) do nothing;

-- ⑧ ─────────────────────────────────────────────────────────────
select cron.unschedule('wf-sla-scan') where exists (select 1 from cron.job where jobname = 'wf-sla-scan');
select cron.schedule('wf-sla-scan', '*/15 * * * *', $cron$ select public.wf_sla_scan(); $cron$);
