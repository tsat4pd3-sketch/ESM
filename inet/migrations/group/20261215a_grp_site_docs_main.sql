-- ══ ระบบกรุ๊ป ขั้น E5 — ทะเบียนเอกสาร + โลโก้ต่อไซต์ · ฐาน Main INET (thai_summit_esm) · 2026-12-15 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261214a (ฐาน Main) · รันซ้ำได้ไม่พัง
-- 📄 docs/GROUP-ADMIN-DESIGN.md §5 · docs/modules/group-platform.md §ขั้น E · docs/modules/doc-forms.md
--
-- กติกา (ตาม §5 · user เคาะ D5 = ทับทั้งแถว 12/12):
--   · doc_forms แถวที่ scope_node_id = null = "แม่แบบกรุ๊ป" (102 ใบเดิมทั้งหมด · ไม่แยกให้ P4 — ทุกไซต์เริ่มจากแม่แบบชุดเดียวกัน)
--   · ไซต์ (company/plant) ทับรายใบได้ทั้งแถว (เลขฟอร์ม · Rev · วันที่มีผล · ช่องเซ็น · footer · โลโก้เฉพาะใบ)
--   · ทุกคนเห็นแถวเดียวต่อ doc_key: ของไซต์ตัวเองถ้ามี ไม่มี = แม่แบบ ⇒ คิวรีเดิม (`select('*')` / `.eq('doc_key',…)`) ใช้ต่อได้
--   · เขียน = RPC grp_cfg_save ของ E4 (ทะเบียน grp.config_tables แถว custom) · แถวไซต์สร้างจากแม่แบบตอนแก้ครั้งแรก
--     โลโก้ไม่ตามแม่แบบ (copy_null) ⇒ ลำดับโลโก้ = ใบที่ไซต์ทับ → ไซต์ (grp.site_profile) → แม่แบบ — ตัดสินใน src/utils/docForms.js
--   · ก่อน E5: ด่านโรงงาน (08c) ติดที่ doc_forms ⇒ โรงงานอื่นมองไม่เห็นทะเบียนเลย (ใบพิมพ์ใช้ค่าในโค้ด) · ไฟล์นี้ถอดด่านนั้นแทนด้วยด่านไซต์
--   · ไม่แตะ: doc_form_scopes (ชุดช่องเซ็นต่อส่วนงาน) · doc_form_revisions (ประวัติ Rev) — แยกรายโรงงานด้วยด่าน 08c อยู่แล้ว
--   · ทะเบียนไซต์ grp.site_profile (ชื่อ/ที่อยู่/เลขภาษี/โลโก้) 1 แถวต่อไซต์ · บริษัทกับโรงงานกรอกแยก ไม่ตกทอด (user 11/12)
-- ⚠️ ถอด FK doc_form_scopes → doc_forms(doc_key) (doc_key ไม่ unique แล้ว · เดิมไม่เคยลบแถวทะเบียน มีแต่ปิด is_active) — ย้อนแล้วใส่คืน
-- ย้อน = 20261215_grp_site_docs.rollback_main.sql (ต้องย้อนก่อน 20261214)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.cfg_copy_null(text)') is null or to_regprocedure('public.grp_cfg_save(text,text,jsonb)') is null then
    raise exception 'ยังไม่ได้รัน 20261214a (รุ่นที่มี grp.cfg_copy_null)';
  end if;
  if to_regclass('public.doc_forms') is null or to_regclass('public.doc_form_scopes') is null then
    raise exception 'ไม่พบตาราง doc_forms / doc_form_scopes';
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

-- ── 1. ทะเบียนไซต์ (หัวกระดาษ/โลโก้) · client แตะตรงไม่ได้ ผ่าน RPC ข้อ 3 เท่านั้น ──
create table if not exists grp.site_profile (
  node_id       uuid primary key references public.org_nodes(id) on delete cascade,
  name_th       text,
  name_en       text,
  short_name    text,
  address       text,
  tax_id        text,
  logo_url      text,
  logo_mono_url text,
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);
revoke all on grp.site_profile from public, anon, authenticated;

create or replace function grp.site_profile_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.org_nodes n where n.id = new.node_id and n.kind in ('plant', 'company')) then
    raise exception 'ข้อมูลไซต์ต้องผูกที่โหนดบริษัทหรือโรงงานเท่านั้น (%)', new.node_id;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists site_profile_check on grp.site_profile;
create trigger site_profile_check before insert or update on grp.site_profile
  for each row execute function grp.site_profile_check();

-- ── 2. doc_forms: แม่แบบกรุ๊ป + แถวไซต์ ──
alter table public.doc_forms add column if not exists scope_node_id uuid;
alter table public.doc_forms add column if not exists scope_key uuid not null default '00000000-0000-0000-0000-000000000000';
comment on column public.doc_forms.scope_node_id is
  'ระบบกรุ๊ป (INET · E5): null = แม่แบบกรุ๊ป · โหนด company/plant = ใบที่ไซต์นั้นทับ (ทั้งแถว)';
drop trigger if exists grp_cfg_scope_key on public.doc_forms;
create trigger grp_cfg_scope_key before insert or update of scope_node_id on public.doc_forms
  for each row execute function grp.cfg_scope_key();

do $$
declare v_def text;
begin
  -- FK ของชุดช่องเซ็นชี้ doc_key ที่ unique ⇒ ต้องถอดก่อน (จดไว้ให้ตัวย้อนใส่คืน)
  select pg_get_constraintdef(co.oid) into v_def from pg_constraint co
   where co.conrelid = 'public.doc_form_scopes'::regclass and co.conname = 'doc_form_scopes_doc_key_fkey';
  if v_def is not null then
    insert into grp.settings (key, value, note)
    values ('docs_fk:doc_form_scopes', v_def, 'E5: FK เดิมของ doc_form_scopes (ตัวย้อนใส่คืน)')
    on conflict (key) do nothing;
    alter table public.doc_form_scopes drop constraint doc_form_scopes_doc_key_fkey;
  end if;
  if exists (select 1 from pg_constraint where conrelid = 'public.doc_forms'::regclass and conname = 'doc_forms_doc_key_key') then
    alter table public.doc_forms drop constraint doc_forms_doc_key_key;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.doc_forms'::regclass and conname = 'doc_forms_site_doc_key') then
    alter table public.doc_forms add constraint doc_forms_site_doc_key unique (scope_key, doc_key);
  end if;
end $$;

-- ทะเบียนค่าตั้งต่อไซต์ของ E4 (custom = ลูปของ 14a ไม่แตะ · id = คัดลอกไม่ได้ · โลโก้เริ่มว่าง)
insert into grp.config_tables (db_name, table_name, id_col, perm_key, why, custom, copy_skip, copy_null) values
  ('thai_summit_esm', 'doc_forms', 'doc_key', 'doc_forms:manage', 'ทะเบียนเอกสาร: เลขฟอร์ม/Rev/ช่องเซ็น/โลโก้ ต่อไซต์', true, '{id}', '{logo_url}')
on conflict (db_name, table_name) do update
  set id_col = excluded.id_col, perm_key = excluded.perm_key, why = excluded.why,
      custom = excluded.custom, copy_skip = excluded.copy_skip, copy_null = excluded.copy_null;

-- ด่าน: ถอดด่านโรงงาน (08c) → ด่านไซต์ (ชุดเดียวกับ E4) · สิทธิ์เดิมของตาราง (doc_forms_all: doc_forms:manage / four_m:manage_docs) ยังเป็นตัวเปิด
-- ⚠️ รัน 08c ซ้ำ = ด่านโรงงานกลับมา (fail-closed) — รัน Job 8 ทั้งชุดเสมอ (ไฟล์นี้อยู่หลัง 08c)
drop policy if exists grp_plant_sel on public.doc_forms;
drop policy if exists grp_plant_ins on public.doc_forms;
drop policy if exists grp_plant_upd on public.doc_forms;
drop policy if exists grp_plant_del on public.doc_forms;
drop policy if exists grp_cfg_sel on public.doc_forms;
drop policy if exists grp_cfg_ins on public.doc_forms;
drop policy if exists grp_cfg_upd on public.doc_forms;
drop policy if exists grp_cfg_del on public.doc_forms;
create policy grp_cfg_sel on public.doc_forms as restrictive for select to public using (
  (select grp.is_system())
  or scope_node_id = (select grp.my_site())
  or (scope_node_id is null and not grp.cfg_site_has('doc_forms', doc_key, (select grp.my_site()))));
create policy grp_cfg_ins on public.doc_forms as restrictive for insert to public with check (
  (select grp.is_system()) or (scope_node_id is null and (select grp.is_central()))
  or (scope_node_id is not null and (scope_node_id = (select grp.my_site()) or grp.can_admin(scope_node_id))));
create policy grp_cfg_upd on public.doc_forms as restrictive for update to public using (
  (select grp.is_system()) or (scope_node_id is null and (select grp.is_central()))
  or (scope_node_id is not null and (scope_node_id = (select grp.my_site()) or grp.can_admin(scope_node_id))))
  with check (
  (select grp.is_system()) or (scope_node_id is null and (select grp.is_central()))
  or (scope_node_id is not null and (scope_node_id = (select grp.my_site()) or grp.can_admin(scope_node_id))));
create policy grp_cfg_del on public.doc_forms as restrictive for delete to public using (
  (select grp.is_system()) or (scope_node_id is null and (select grp.is_central()))
  or (scope_node_id is not null and (scope_node_id = (select grp.my_site()) or grp.can_admin(scope_node_id))));

-- ── 3. RPC ทะเบียนไซต์ (ตัวจริงอยู่ grp · ตัวห่อ public = INVOKER) ──
-- อ่าน: ใครก็อ่านได้ (หัวกระดาษไม่ใช่ความลับ) · ไม่ส่ง = ไซต์ของบัตร
create or replace function grp.rpc_site_profile(p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := coalesce(p_site, grp.my_site()); n record;
begin
  if auth.uid() is null and not grp.is_system() then raise exception 'ต้องเข้าสู่ระบบ'; end if;
  if v is null then return null; end if;
  select o.id, o.name, o.code, o.kind into n from public.org_nodes o where o.id = v and o.kind in ('plant', 'company');
  if n.id is null then return null; end if;
  return jsonb_build_object('site', n.id, 'site_name', n.name, 'site_code', n.code, 'kind', n.kind,
           'can_edit', grp.live_can_admin(auth.uid(), n.id))
         || coalesce((select to_jsonb(p) - 'node_id' from grp.site_profile p where p.node_id = n.id), '{}'::jsonb);
end $$;

-- บันทึก: super user / admin ไซต์นั้น (ทะเบียนสด) · ส่งเฉพาะช่องที่แก้ · '' = ล้างช่อง
create or replace function grp.rpc_site_profile_save(p_site uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  f text[] := array['name_th', 'name_en', 'short_name', 'address', 'tax_id', 'logo_url', 'logo_mono_url'];
  k text; bad text;
begin
  if not grp.live_can_admin(me, p_site) then raise exception 'ไม่ได้เป็นผู้ดูแลไซต์นี้' using errcode = '42501'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'ค่าที่บันทึกต้องเป็น object'; end if;
  select string_agg(x, ', ') into bad from jsonb_object_keys(p_patch) x where x <> all (f);
  if bad is not null then raise exception 'ช่องที่ไม่รู้จัก: %', bad; end if;
  insert into grp.site_profile (node_id, updated_by) values (p_site, me) on conflict (node_id) do nothing;
  foreach k in array f loop
    if p_patch ? k then
      execute format('update grp.site_profile set %I = $1, updated_by = $2 where node_id = $3', k)
        using nullif(trim(p_patch ->> k), ''), me, p_site;
    end if;
  end loop;
  insert into grp.admin_log (actor, action, site_node_id, detail) values (me, 'site_profile_set', p_site, p_patch);
  return grp.rpc_site_profile(p_site);
end $$;

revoke all on function grp.rpc_site_profile(uuid), grp.rpc_site_profile_save(uuid, jsonb) from public, anon;
grant execute on function grp.rpc_site_profile(uuid), grp.rpc_site_profile_save(uuid, jsonb) to authenticated, service_role;
create or replace function public.grp_site_profile(p_site uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select grp.rpc_site_profile(p_site) $$;
create or replace function public.grp_site_profile_save(p_site uuid, p_patch jsonb) returns jsonb
language sql security invoker set search_path = '' as $$ select grp.rpc_site_profile_save(p_site, p_patch) $$;
revoke all on function public.grp_site_profile(uuid), public.grp_site_profile_save(uuid, jsonb) from public, anon;
grant execute on function public.grp_site_profile(uuid), public.grp_site_profile_save(uuid, jsonb) to authenticated;

-- ── ผล ──
select
  (select count(*) from public.doc_forms where scope_node_id is null) as "แม่แบบกรุ๊ป (ใบ)",
  (select count(*) from public.doc_forms where scope_node_id is not null) as "ใบที่ไซต์ทับ",
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'doc_forms' and policyname like 'grp\_cfg\_%') as "ด่านทะเบียนเอกสาร (ต้อง 4)",
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'doc_forms' and policyname like 'grp\_plant\_%') as "ด่านโรงงานเดิมที่ doc_forms (ต้อง 0)",

  (select count(*) from grp.site_profile) as "ไซต์ที่กรอกข้อมูลแล้ว";
