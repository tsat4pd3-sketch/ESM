-- ══ ระบบกรุ๊ป ขั้น E4 ข้อ D4 — ไซต์ที่ยังไม่มีปฏิทินของตัวเอง ใช้ปฏิทินกรุ๊ป · ฐาน Main INET (thai_summit_esm) · 2026-12-17 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261208c + 20261210g (company_calendar ติดด่านโรงงาน + pk (plant_node_id, work_date)) · รันซ้ำได้
-- 📄 docs/GROUP-ADMIN-DESIGN.md §4.5 · docs/modules/group-platform.md §ขั้น E
--
-- ปัญหา: company_calendar เป็นรายโรงงาน (08c) ⇒ โรงงานใหม่ที่ยังไม่กรอก = ไม่เห็นวันหยุดเลย → ทุกจอ (OT · วันทำงาน · แผน · KPI)
--         ถือว่าทุกวัน จ-ศ เป็นวันทำงานเงียบๆ
-- กติกา (D4 · user เคาะ 12/12):
--   · "ปฏิทินกรุ๊ป" = ปฏิทินของโรงงานแม่แบบ (grp.settings 'calendar_template' · ตั้งต้น = โรงงานเดิม legacy_plant)
--   · โรงงานที่ยังไม่มีแถวของตัวเองเลย = เห็นแถวของแม่แบบ (อ่านอย่างเดียว) · มีแถวของตัวเองแม้แถวเดียว = ใช้ของตัวเองทั้งชุด (D5)
--   · ทำที่ด่าน RLS ⇒ ทุกคิวรี/ฟังก์ชัน INVOKER ที่อ่านปฏิทินได้ผลเดียวกัน ไม่ต้องไล่แก้ทีละจอ
--   · เริ่มปฏิทินของไซต์ = RPC grp_calendar_adopt() คัดลอกแม่แบบมาทั้งชุด (กันแก้วันแรกแล้ววันหยุดกรุ๊ปหายหมด)
-- ⚠️ รัน 08c ซ้ำ = ด่านอ่านกลับเป็นของ 08c (ไม่ถอย · fail-closed) ⇒ Job 8 รันไฟล์นี้หลัง 08c เสมอ
-- ย้อน = 20261217_grp_calendar_fallback.rollback_main.sql
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('public.company_calendar') is null then
    raise exception 'ไม่พบ company_calendar — ฐานนี้ไม่ใช่สำเนา Main';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'company_calendar' and column_name = 'plant_node_id') then
    raise exception 'company_calendar ยังไม่ติดด่านโรงงาน — รัน 20261208c ก่อน';
  end if;
  if to_regprocedure('grp.legacy_plant()') is null or to_regprocedure('grp.home()') is null then
    raise exception 'ยังไม่ได้รัน 20261208a';
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

-- ── 1. แม่แบบ (เปลี่ยนได้ด้วย SQL ของคนรันฐาน: update grp.settings set value = '<plant id>' where key = 'calendar_template') ──
insert into grp.settings (key, value, note)
select 'calendar_template', grp.legacy_plant()::text, 'D4: โรงงานที่ปฏิทินใช้เป็นปฏิทินกรุ๊ป (ไซต์ที่ยังไม่มีปฏิทินของตัวเองเห็นชุดนี้)'
where grp.legacy_plant() is not null
on conflict (key) do nothing;

create or replace function grp.calendar_template() returns uuid
language sql stable security definer set search_path = '' as $$
  select nullif(value, '')::uuid from grp.settings where key = 'calendar_template'
$$;

-- ไม่ผ่าน RLS (ด่านอ่านเรียกตัวนี้ · ห้ามวนเข้าด่านตัวเอง)
create or replace function grp.plant_has_calendar(p_plant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_plant is not null and exists (select 1 from public.company_calendar where plant_node_id = p_plant)
$$;
revoke all on function grp.calendar_template(), grp.plant_has_calendar(uuid) from public, anon;
grant execute on function grp.calendar_template(), grp.plant_has_calendar(uuid) to authenticated, service_role;

-- ── 2. ด่านอ่าน: ของโรงงานที่เห็น + (โรงงานบ้านยังไม่มีปฏิทิน ⇒ แม่แบบ) · ด่านเขียนของ 08c ไม่แตะ ──
drop policy if exists grp_plant_sel on public.company_calendar;
create policy grp_plant_sel on public.company_calendar as restrictive for select to public using (
  (select grp.is_system())
  or plant_node_id = any ((select grp.see())::uuid[])
  or (plant_node_id = (select grp.calendar_template()) and not (select grp.plant_has_calendar(grp.home()))));

-- ── 3. RPC ──
-- ปฏิทินที่บัตรนี้เห็นมาจากไหน (ป้ายบนจอ /company-calendar)
create or replace function grp.rpc_calendar_source() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'home', grp.home(),
    'own', grp.plant_has_calendar(grp.home()),
    'template', grp.calendar_template(),
    'template_name', (select n.name from public.org_nodes n where n.id = grp.calendar_template()),
    'is_template', grp.home() is not null and grp.home() = grp.calendar_template())
$$;

-- เริ่มปฏิทินของโรงงานบ้าน = คัดลอกแม่แบบมาทั้งชุด · ต้องถือ company_calendar:edit + เขียนโรงงานบ้านได้ · มีของตัวเองแล้ว = ไม่ทำอะไร
create or replace function grp.rpc_calendar_adopt() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h uuid := grp.home(); t uuid := grp.calendar_template(); n int := 0;
begin
  if auth.uid() is null then raise exception 'ต้องเข้าสู่ระบบ'; end if;
  if not public.has_perm('company_calendar:edit') then raise exception 'ไม่มีสิทธิ์แก้ปฏิทิน (company_calendar:edit)' using errcode = '42501'; end if;
  if h is null or not (h = any (grp.write())) then raise exception 'บัตรนี้เขียนโรงงานบ้านไม่ได้' using errcode = '42501'; end if;
  if t is null then raise exception 'ยังไม่ได้ตั้งปฏิทินกรุ๊ป (grp.settings calendar_template)'; end if;
  if grp.plant_has_calendar(h) then return grp.rpc_calendar_source() || jsonb_build_object('copied', 0); end if;
  insert into public.company_calendar (plant_node_id, work_date, day_type, note, updated_at)
  select h, c.work_date, c.day_type, c.note, now() from public.company_calendar c where c.plant_node_id = t
  on conflict do nothing;
  get diagnostics n = row_count;
  insert into grp.admin_log (actor, action, site_node_id, detail)
  values (auth.uid(), 'calendar_adopt', h, jsonb_build_object('from', t, 'rows', n));
  return grp.rpc_calendar_source() || jsonb_build_object('copied', n);
end $$;

revoke all on function grp.rpc_calendar_source(), grp.rpc_calendar_adopt() from public, anon;
grant execute on function grp.rpc_calendar_source(), grp.rpc_calendar_adopt() to authenticated, service_role;
create or replace function public.grp_calendar_source() returns jsonb
language sql stable security invoker set search_path = '' as $$ select grp.rpc_calendar_source() $$;
create or replace function public.grp_calendar_adopt() returns jsonb
language sql security invoker set search_path = '' as $$ select grp.rpc_calendar_adopt() $$;
revoke all on function public.grp_calendar_source(), public.grp_calendar_adopt() from public, anon;
grant execute on function public.grp_calendar_source(), public.grp_calendar_adopt() to authenticated;

-- ── ผล ──
select
  (select value from grp.settings where key = 'calendar_template') as "ปฏิทินกรุ๊ป (โรงงานแม่แบบ)",
  (select count(*) from public.company_calendar where plant_node_id = grp.calendar_template()) as "วันในปฏิทินกรุ๊ป",
  (select count(distinct plant_node_id) from public.company_calendar) as "โรงงานที่มีปฏิทินของตัวเอง",
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'company_calendar'
     and policyname = 'grp_plant_sel' and qual like '%calendar_template%') as "ด่านอ่านถอยใช้ปฏิทินกรุ๊ป (ต้อง 1)";
