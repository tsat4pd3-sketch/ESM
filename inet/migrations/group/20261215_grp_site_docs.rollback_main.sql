-- ══ ย้อนขั้น E5 (ทะเบียนเอกสาร + โลโก้ต่อไซต์) · ฐาน Main INET (thai_summit_esm) · 2026-12-15 ══
-- คืน: doc_forms แถวเดียวต่อ doc_key (unique doc_key + FK ของ doc_form_scopes) · ด่านโรงงานเดิม (08c)
-- ค่าที่คงไว้ต่อใบ: ใบที่โรงงานเดิม (P4) ทับไว้ถ้ามี · ไม่มี = แม่แบบกรุ๊ป
-- แถวอื่นทั้งหมด (แม่แบบที่ถูก P4 ทับ / ไซต์อื่น) → archive.grp_site_docs_rows (jsonb · ไม่ลบทิ้ง)
-- คงไว้: grp.site_profile (ข้อมูลไซต์ที่กรอกแล้ว · ไม่มีใครอ่านหลังย้อน · 15a รันใหม่ใช้ต่อ)
-- 🔴 ต้องย้อนไฟล์นี้ก่อนย้อน 20261214 (ตัวนั้นมีด่านกันไว้)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  -- รหัสเอกสารต่อไซต์ (19a) แทนที่ RPC บันทึกข้อมูลไซต์ของไฟล์ 15a ⇒ ต้องย้อนตัวนั้นก่อน
  if to_regclass('grp.fn_backup') is not null and exists (select 1 from grp.fn_backup where kind = 'site_doc_code') then
    raise exception 'รหัสเอกสารต่อไซต์ (19a) ยังติดตั้งอยู่ — รัน 20261219_grp_site_doc_code.rollback_main.sql ก่อน';
  end if;
end $$;

create schema if not exists archive;
revoke all on schema archive from public, anon, authenticated;
create table if not exists archive.grp_site_docs_rows (
  table_name text not null, scope_node_id uuid, row_data jsonb not null,
  archived_at timestamptz not null default now());
revoke all on archive.grp_site_docs_rows from public, anon, authenticated;

-- ① ด่าน + trigger
drop policy if exists grp_cfg_sel on public.doc_forms;
drop policy if exists grp_cfg_ins on public.doc_forms;
drop policy if exists grp_cfg_upd on public.doc_forms;
drop policy if exists grp_cfg_del on public.doc_forms;
drop trigger if exists grp_cfg_scope_key on public.doc_forms;

do $$
declare v_fk text;
begin
  -- ② doc_forms: คงแถวละ doc_key (P4 ก่อนแม่แบบ) · ที่เหลือ → archive
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'doc_forms' and column_name = 'scope_node_id') then
    with keep as (
      select distinct on (doc_key) ctid as k from public.doc_forms
      where scope_node_id is null or scope_node_id = grp.legacy_plant()
      order by doc_key, (scope_node_id is null)
    ), gone as (
      delete from public.doc_forms t where t.ctid not in (select k from keep) returning t.*
    )
    insert into archive.grp_site_docs_rows (table_name, scope_node_id, row_data)
    select 'doc_forms', g.scope_node_id, to_jsonb(g) from gone g;
    update public.doc_forms set scope_node_id = null where scope_node_id is not null;
    if exists (select 1 from pg_constraint where conrelid = 'public.doc_forms'::regclass and conname = 'doc_forms_site_doc_key') then
      alter table public.doc_forms drop constraint doc_forms_site_doc_key;
    end if;
    alter table public.doc_forms drop column if exists scope_key;
    alter table public.doc_forms drop column if exists scope_node_id;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.doc_forms'::regclass and conname = 'doc_forms_doc_key_key') then
    alter table public.doc_forms add constraint doc_forms_doc_key_key unique (doc_key);
  end if;

  -- ชุดเซ็นที่ชี้ใบที่ไม่มีในทะเบียนแล้ว (ไม่ควรมี) → archive ก่อนใส่ FK คืน
  with gone as (
    delete from public.doc_form_scopes s where not exists (select 1 from public.doc_forms d where d.doc_key = s.doc_key) returning s.*
  )
  insert into archive.grp_site_docs_rows (table_name, row_data) select 'doc_form_scopes', to_jsonb(g) from gone g;
  if not exists (select 1 from pg_constraint where conrelid = 'public.doc_form_scopes'::regclass and conname = 'doc_form_scopes_doc_key_fkey') then
    select value into v_fk from grp.settings where key = 'docs_fk:doc_form_scopes';
    execute format('alter table public.doc_form_scopes add constraint doc_form_scopes_doc_key_fkey %s',
                   coalesce(v_fk, 'FOREIGN KEY (doc_key) REFERENCES doc_forms(doc_key) ON DELETE CASCADE'));
  end if;

  -- ③ ด่านโรงงานเดิม (08c) กลับมาที่ doc_forms
  if to_regprocedure('grp.scope_table(regclass)') is not null then perform grp.scope_table('public.doc_forms'::regclass); end if;

  delete from grp.settings where key = 'docs_fk:doc_form_scopes';
  if to_regclass('grp.config_tables') is not null then
    delete from grp.config_tables where db_name = current_database() and table_name = 'doc_forms';
  end if;
end $$;

drop function if exists public.grp_site_profile(uuid);
drop function if exists public.grp_site_profile_save(uuid, jsonb);
drop function if exists grp.rpc_site_profile(uuid);
drop function if exists grp.rpc_site_profile_save(uuid, jsonb);

select
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'doc_forms' and policyname like 'grp\_cfg\_%') as "ด่าน E5 ที่เหลือ (ต้อง 0)",
  (select count(*) from information_schema.columns where table_schema = 'public'
     and table_name = 'doc_forms' and column_name in ('scope_node_id', 'scope_key')) as "คอลัมน์ไซต์ที่เหลือ (ต้อง 0)",
  (select count(*) - count(distinct doc_key) from public.doc_forms) as "doc_key ซ้ำ (ต้อง 0)",
  (select count(*) from pg_constraint where conname in ('doc_forms_doc_key_key', 'doc_form_scopes_doc_key_fkey')) as "constraint เดิมคืนแล้ว (ต้อง 2)",
  (select count(*) from archive.grp_site_docs_rows) as "แถวที่เก็บใน archive";
