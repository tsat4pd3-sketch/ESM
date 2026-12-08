-- ══ 🔔 แจ้ง QA ดาวไทม์เกี่ยวคุณภาพ — เฉพาะ QC ที่ดูแลไลน์นั้น ══  2026-12-07
-- Project: MAIN (ชื่อในจอ Supabase = "MAIN" · ewhdfqwfwofivojtsizn)
-- คำสั่ง user 07/12 ("ใช่" ต่อคำถาม "ส่งถึงเฉพาะ QA ที่ดูแลไลน์นั้นไหม")
--
-- กฎ (ใช้กับเรื่องที่ทะเบียนตั้ง `notification_rules.inapp_qa_line = true` เท่านั้น):
--   ① ไลน์นั้นตั้ง "QC ประจำไลน์" ไว้ใน `qa_inspector_scopes` (โหนดของไลน์ · ไลน์แม่/ลูก · บรรพบุรุษในผัง)
--      ⇒ ผู้รับ = ผู้รับตามทะเบียน (role · ปิดเสียงรายคน — ไม่กรองส่วนงาน) ∩ QC ที่ดูแลไลน์นั้น
--   ② ยังไม่ได้ตั้ง / ตัดกันแล้วว่าง ⇒ ถอยไปผู้รับแบบเดิมเป๊ะ (`notify_recipients(event, section, null, line)`)
--      (กฎ qaScope.js: ทะเบียนว่าง = ยังไม่ได้ตั้ง ไม่ใช่ไม่รับผิดชอบ · ห้ามเงียบ)
-- ทำไมไม่ใช้ `qa_fme_recipients` ตรงๆ: ตัวนั้นถอยไป "QA ทุกคนทั้งโรงงาน" (ไม่กรองส่วนงาน) — จำลอง 07/12
--   ไลน์ที่ยังไม่ตั้ง QC จะได้ 25 คน แทน 1/13/6 คนตามส่วนงานของเดิม = แย่ลง
--
-- จำลองก่อนลง 07/12 (เรื่อง downtime_qa_hold · เดิม → ใหม่):
--   ไลน์ที่ตั้ง QC แล้ว: HYDROFORM 13→10 · LASER E50 13→6 · LASER EXPORT 13→7 · GOR/Assy GOR/Laser GOR/Laser LWR/LWR BAR 6→5
--   ไลน์อื่นทั้งหมด (ยังไม่ตั้ง): เท่าเดิม (PD1/PD2/STORE 1 · PD3 13 · PD4 6)
--
-- ตัวช่วยร่วม `qa_line_inspectors(line)` = ก้อน "QC ที่ดูแลไลน์นี้" ที่เดิมอยู่ใน `qa_fme_recipients`
--   ⇒ `qa_fme_recipients` เขียนใหม่ให้เรียกตัวช่วย (ผลเดิมทุกไลน์ — เทียบก่อน/หลังแล้ว) · ห้ามเขียนชุดที่ 3
-- ตัวเรียก: edge `send-event-notification` (อ่าน `inapp_qa_line` จากทะเบียน · RPC ล้ม = ถอยไป notify_recipients)
--
-- ย้อนกลับ (ย้อน edge ก่อน หรือพร้อมกัน — edge เก่าไม่อ่านคอลัมน์นี้):
--   update public.notification_rules set inapp_qa_line = false where event_key in ('downtime_qa_notify','downtime_qa_hold');
--   (ต้องการถอดหมด: drop function public.qa_line_recipients(text,text,text);
--    แล้วรันนิยาม qa_fme_recipients เดิมจาก 20261130d_qa_fme_recipients_main.sql ก่อน
--    drop function public.qa_line_inspectors(text); · alter table public.notification_rules drop column inapp_qa_line;)

alter table public.notification_rules
  add column if not exists inapp_qa_line boolean not null default false;
comment on column public.notification_rules.inapp_qa_line is
  'true = ผู้รับในแอปจำกัดที่ QC ประจำไลน์ (qa_inspector_scopes) ผ่าน qa_line_recipients() · ไลน์ที่ยังไม่ตั้ง = ผู้รับเดิม';

create or replace function public.qa_line_inspectors(p_line text)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  with recursive fam as (
    select unnest(case when p_line is null then array[]::text[] else public.line_family(p_line) end) as nm
  ),
  seed as (
    select n.id, n.parent_id
      from org_nodes n
      join production_lines pl on pl.id = n.ref_line_id
      join fam on fam.nm = pl.name
  ),
  chain as (
    select id, parent_id, 0 as depth from seed
    union all
    select p.id, p.parent_id, c.depth + 1
      from chain c join org_nodes p on p.id = c.parent_id
     where c.depth < 8
  )
  select distinct p.id
    from qa_inspector_scopes s
    join profiles p on p.employee_id = s.employee_id
   where s.org_node_id in (select id from chain)
$$;
revoke all on function public.qa_line_inspectors(text) from public;
grant execute on function public.qa_line_inspectors(text) to service_role;

create or replace function public.qa_fme_recipients(p_event text, p_line text)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select public.notify_recipients(p_event, null, null, null) as id
  ),
  scoped as (
    select b.id from base b where b.id in (select public.qa_line_inspectors(p_line))
  )
  select id from scoped
  union all
  select id from base where not exists (select 1 from scoped)
$$;

create or replace function public.qa_line_recipients(p_event text, p_section text, p_line text)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  with scoped as (
    select r.id
      from public.notify_recipients(p_event, null, null, null) as r(id)
     where r.id in (select public.qa_line_inspectors(p_line))
  )
  select id from scoped
  union all
  select r.id from public.notify_recipients(p_event, p_section, null, p_line) as r(id)
   where not exists (select 1 from scoped)
$$;
revoke all on function public.qa_line_recipients(text, text, text) from public;
grant execute on function public.qa_line_recipients(text, text, text) to service_role;

update public.notification_rules set inapp_qa_line = true
 where event_key in ('downtime_qa_notify', 'downtime_qa_hold');

-- ตรวจผล:
-- select event_key, inapp_qa_line from notification_rules where event_key like 'downtime_qa%';   -- true · true
-- select count(*) from qa_line_recipients('downtime_qa_hold', 'PD4', 'Laser GOR');   -- 5 (QC ที่ตั้งไว้)
-- select count(*) from qa_line_recipients('downtime_qa_hold', 'PD3', 'HDF1');        -- 13 (ยังไม่ตั้ง = เดิม)
