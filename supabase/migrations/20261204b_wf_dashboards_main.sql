-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 📊 e-Workflow ชิ้น ③: dashboard ใบงานแบบลากวาง — Main project `ewhdfqwfwofivojtsizn` (จอ Supabase "MAIN")
-- 2026-12-04 · user: "ทำชิ้น ③ dashboard ต่อเลย" → เคาะ: การ์ดใบงาน e-Workflow ก่อน · สร้างแล้วแชร์ให้ role/ส่วนงาน ·
--   จัดหน้าบนคอม ดูบนมือถือได้ · อยู่แท็บใหม่ใน /workflows
--
-- ตารางใหม่ 1 ตาราง `wf_dashboards` (เก็บ "ผังการ์ด" เท่านั้น — ตัวเลขคิดสดจาก wf_instances ที่ผู้ดูเห็นตาม RLS เดิม)
--   cards = [{ id, type, def, field, w, title }] · ชนิดการ์ด/สูตร = src/utils/wfDash.js
--   ใครเห็น: ผู้สร้าง · admin · คนที่มีสิทธิ์ออกแบบ (wf:dash_design) · role อยู่ใน share_roles · ส่วนงานบ้าน (profiles.section) อยู่ใน share_sections
--   ใครแก้/ลบ: ผู้สร้างที่ยังมีสิทธิ์ wf:dash_design · admin  (สร้าง = ต้องมี wf:dash_design)
--   🔴 แชร์ให้ใครเห็น "ผังการ์ด" ไม่ได้แปลว่าเห็นใบเพิ่ม — เลขในการ์ดนับเฉพาะใบที่คนดูเห็นอยู่แล้ว (wf_can_see)
-- สิทธิ์ใหม่ `wf:dash_design` (catalog + seed admin, dept_admin เหมือน wf:design)
--
-- ROLLBACK (ย้อนโค้ดก่อน แล้วค่อยรัน):
--   drop table if exists public.wf_dashboards;
--   delete from public.role_permissions where permission_key = 'wf:dash_design';
--   delete from public.permission_catalog where resource = 'wf' and action = 'dash_design';
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

create table if not exists public.wf_dashboards (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (btrim(name) <> ''),
  description     text,
  cards           jsonb not null default '[]'::jsonb check (jsonb_typeof(cards) = 'array'),
  share_roles     text[] not null default '{}',
  share_sections  text[] not null default '{}',
  created_by      uuid not null default auth.uid(),
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ใครเห็นผังนี้ (ใช้ใน policy · security definer เพื่ออ่าน profiles ของผู้ดูเอง)
create or replace function public.wf_dash_can_see(p_roles text[], p_sections text[], p_owner uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select p_owner = auth.uid()
      or has_perm('wf:dash_design')
      or exists (select 1 from profiles p where p.id = auth.uid() and (
           p.role = 'admin'::user_role
           or p.role::text = any(coalesce(p_roles, '{}'))
           or (nullif(btrim(p.section), '') is not null and btrim(p.section) = any(coalesce(p_sections, '{}')))));
$$;

alter table public.wf_dashboards enable row level security;
drop policy if exists wf_dashboards_select on public.wf_dashboards;
drop policy if exists wf_dashboards_insert on public.wf_dashboards;
drop policy if exists wf_dashboards_update on public.wf_dashboards;
drop policy if exists wf_dashboards_delete on public.wf_dashboards;
create policy wf_dashboards_select on public.wf_dashboards for select to authenticated
  using ((select public.wf_dash_can_see(share_roles, share_sections, created_by)));
create policy wf_dashboards_insert on public.wf_dashboards for insert to authenticated
  with check (created_by = (select auth.uid()) and (select has_perm('wf:dash_design')));
create policy wf_dashboards_update on public.wf_dashboards for update to authenticated
  using ((created_by = (select auth.uid()) and (select has_perm('wf:dash_design')))
         or exists (select 1 from profiles p where p.id = (select auth.uid()) and p.role = 'admin'::user_role))
  with check (created_by is not null);
create policy wf_dashboards_delete on public.wf_dashboards for delete to authenticated
  using ((created_by = (select auth.uid()) and (select has_perm('wf:dash_design')))
         or exists (select 1 from profiles p where p.id = (select auth.uid()) and p.role = 'admin'::user_role));

-- default privileges ของ schema public แจก TRUNCATE/TRIGGER/REFERENCES ให้ anon/authenticated ด้วย (TRUNCATE ข้าม RLS)
-- ⇒ ถอนทั้งหมดก่อนแล้วให้แค่ 4 cmd ที่ client ใช้ (ลงจริง 04/12 เจอตอนตรวจกลับ · migration ชื่อ wf_dashboards_tighten_grants)
revoke all on public.wf_dashboards from anon, authenticated;
grant select, insert, update, delete on public.wf_dashboards to authenticated;
revoke all on function public.wf_dash_can_see(text[], text[], uuid) from public, anon;
grant execute on function public.wf_dash_can_see(text[], text[], uuid) to authenticated;

-- 🔒 ผู้สร้างเปลี่ยนไม่ได้ (กันโอนผังไปเป็นของคนอื่น/หลุดจากการตรวจสิทธิ์แก้)
create or replace function public.wf_dashboards_keep_owner()
returns trigger language plpgsql as $$
begin
  if new.created_by is distinct from old.created_by then raise exception 'เปลี่ยนผู้สร้าง dashboard ไม่ได้'; end if;
  return new;
end $$;
drop trigger if exists trg_wf_dashboards_keep_owner on public.wf_dashboards;
create trigger trg_wf_dashboards_keep_owner before update on public.wf_dashboards for each row execute function public.wf_dashboards_keep_owner();

-- updated_at + audit (กฎ traceability)
do $$
begin
  if exists (select 1 from pg_proc where proname = 'fn_set_updated_at') then
    drop trigger if exists trg_set_updated_at on public.wf_dashboards;
    create trigger trg_set_updated_at before update on public.wf_dashboards for each row execute function public.fn_set_updated_at();
  end if;
  if exists (select 1 from pg_proc where proname = 'fn_audit') then
    drop trigger if exists trg_audit on public.wf_dashboards;
    create trigger trg_audit after insert or update or delete on public.wf_dashboards for each row execute function public.fn_audit();
  end if;
end $$;

-- สิทธิ์ (role ระบุชัด ห้าม enum_range)
insert into public.permission_catalog (resource, action, label, group_name, sort) values
  ('wf', 'dash_design', 'e-Workflow: สร้าง/จัดหน้า dashboard ใบงาน และแชร์ให้ role/ส่วนงาน', 'ตั้งค่าโปรแกรม,ฐานข้อมูล', 949)
on conflict (resource, action) do nothing;
insert into public.role_permissions (role, permission_key, allowed)
select r.role, 'wf:dash_design', true
from (values ('admin'::user_role), ('dept_admin'::user_role)) as r(role)
where not exists (select 1 from public.role_permissions rp where rp.role = r.role and rp.permission_key = 'wf:dash_design');

-- ตรวจหลังลง:
-- select count(*) from pg_policies where tablename = 'wf_dashboards';                                   -- 4
-- select grantee, privilege_type from information_schema.role_table_grants where table_name = 'wf_dashboards' and grantee in ('anon','authenticated');  -- authenticated: SELECT INSERT UPDATE DELETE เท่านั้น · anon ไม่มี
-- select role, allowed from role_permissions where permission_key = 'wf:dash_design';                   -- admin, dept_admin
