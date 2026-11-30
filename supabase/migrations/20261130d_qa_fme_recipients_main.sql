-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- 🔔 กระดิ่ง FME (qa_fme_call / qa_fme_overdue) ยิงเฉพาะ QC ที่ดูแลไลน์นั้น + ยุบใบรัว (2026-11-30 · คำสั่ง user "ทำข้อ 3")
--
-- ที่มา (วัด 30/11 · 7 วัน): 2 event นี้ = 3,673 ใบ จาก 11,638 ใบทั้งระบบ (32%) · ยิงถึง QA ทั้ง 25 คนทุกรอบสแกน (ทุก 5 นาที
--   ขณะมีงานค้าง) · อ่าน 1% · ปิดเสียงไม่ได้ · ไม่ยุบ ⇒ กระดิ่งตายในทางปฏิบัติ (docs/modules/notify-inapp-audit.md)
-- กฎ 2 ชั้น:
--   ① ผู้รับ = ผู้รับตามกติกาเดิม (`notify_recipients`) ∩ QC ที่ "ตรวจให้ไลน์นี้" ตาม `qa_inspector_scopes`
--      (โหนดของไลน์ · ไลน์แม่/ลูกใน `line_family` · และบรรพบุรุษในผัง) — ทะเบียนว่างสำหรับไลน์นั้น = **ยังไม่ได้ตั้ง**
--      ⇒ ถอยไปส่งทุกคนเหมือนเดิม (กฎ `qaScope.js`: ว่าง ≠ ไม่รับผิดชอบ) · ตัดกันแล้วว่าง = ถอยไปส่งทุกคนเช่นกัน (ห้ามเงียบ)
--   ② ยุบใบรัว: `inapp_rollup_min` 60 นาที (เรียกตรวจ) · 120 นาที (เกินเวลา) — ใบที่ยังไม่อ่านในช่วงนั้นรวมเป็นใบเดียว (fn_notification_rollup)
-- ตัวเรียก: edge `qa-fme-scan` (`notifyInAppByLine`) — ส่ง 1 ใบ/คน/รอบ ที่มีเฉพาะไลน์ของคนนั้น
-- ย้อนกลับ: drop function public.qa_fme_recipients(text, text);
--   update notification_rules set inapp_rollup_min = null where event_key in ('qa_fme_call','qa_fme_overdue');
--   (edge เรียก RPC ไม่เจอ = ถอยไป notify_recipients เองอยู่แล้ว)

create or replace function public.qa_fme_recipients(p_event text, p_line text)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  with recursive base as (
    select public.notify_recipients(p_event, null, null, null) as id
  ),
  fam as (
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
  ),
  insp as (
    select distinct p.id
      from qa_inspector_scopes s
      join profiles p on p.employee_id = s.employee_id
     where s.org_node_id in (select id from chain)
  ),
  scoped as (
    select b.id from base b where b.id in (select id from insp)
  )
  select id from scoped
  union all
  select id from base where not exists (select 1 from scoped)
$$;
revoke all on function public.qa_fme_recipients(text, text) from public;
grant execute on function public.qa_fme_recipients(text, text) to service_role;

update public.notification_rules set inapp_rollup_min = 60  where event_key = 'qa_fme_call';
update public.notification_rules set inapp_rollup_min = 120 where event_key = 'qa_fme_overdue';

-- ตรวจผล:
-- select count(*) from qa_fme_recipients('qa_fme_call', 'Laser GOR');   -- 5 (QC ที่ตั้งขอบเขตไว้) · 'HDF1' → 25 (ยังไม่ตั้ง = ทุกคน)
-- select event_key, inapp_rollup_min from notification_rules where event_key like 'qa_fme%';  -- 60 / 120
