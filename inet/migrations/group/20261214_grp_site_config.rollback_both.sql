-- ══ ย้อนขั้น E4 (ค่าตั้งต่อไซต์) · รันทั้ง 2 ฐาน INET · 2026-12-14 ══
-- คืน: ตารางค่าตั้งกลับเป็น "แถวเดียวต่อ id" (pk เดิม · ด่านโรงงานของ 08c) · compute_admin ของ 12b (ฐาน Main)
-- ค่าที่คงไว้ต่อ id: ค่าของโรงงานเดิม (P4) ถ้ามี · ไม่มี (P4 กดคืนตามค่ากรุ๊ป) = ค่ากรุ๊ป
-- แถวอื่นทั้งหมด (ค่ากรุ๊ป/ไซต์อื่น) → archive.grp_site_config_rows (jsonb · ไม่ลบทิ้ง)
-- 🔴 ต้องย้อนไฟล์นี้ก่อนย้อน 20261212 (ด่านที่นี่เรียก grp.can_admin ของ 12a) · ไม่ขึ้นกับ 20261213
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  -- จอแม่แบบกรุ๊ป (18a) เรียก grp.cfg_meta / rpc_cfg_save_group ของไฟล์นี้ ⇒ ต้องย้อนตัวนั้นก่อน
  if to_regprocedure('grp.rpc_cfg_template_list()') is not null then
    raise exception 'จอแม่แบบกรุ๊ป (18a) ยังติดตั้งอยู่ — รัน 20261218_grp_template_admin.rollback_both.sql ก่อน';
  end if;
  -- ขั้นถัดไป (E5 ทะเบียนเอกสารต่อไซต์) ใช้ทะเบียน/ฟังก์ชันของไฟล์นี้ ⇒ ต้องย้อนตัวนั้นก่อน
  if to_regclass('grp.config_tables') is not null and exists (select 1 from information_schema.columns
       where table_schema = 'grp' and table_name = 'config_tables' and column_name = 'custom') then
    if exists (select 1 from grp.config_tables where db_name = current_database() and custom) then
      raise exception 'ขั้น E5 ยังติดตั้งอยู่ — รัน 20261215_grp_site_docs.rollback_main.sql ก่อน';
    end if;
  end if;
end $$;

create schema if not exists archive;
revoke all on schema archive from public, anon, authenticated;
create table if not exists archive.grp_site_config_rows (
  db_name text not null, table_name text not null, scope_node_id uuid, row_data jsonb not null,
  archived_at timestamptz not null default now());
revoke all on archive.grp_site_config_rows from public, anon, authenticated;

do $$
declare r record; v_pk text;
begin
  if to_regclass('grp.config_tables') is null then return; end if;
  for r in select * from grp.config_tables where db_name = current_database() order by table_name loop
    if to_regclass(format('public.%I', r.table_name)) is null then continue; end if;
    execute format('drop policy if exists grp_cfg_sel on public.%I', r.table_name);
    execute format('drop policy if exists grp_cfg_ins on public.%I', r.table_name);
    execute format('drop policy if exists grp_cfg_upd on public.%I', r.table_name);
    execute format('drop policy if exists grp_cfg_del on public.%I', r.table_name);
    execute format('drop policy if exists grp_cfg_site on public.%I', r.table_name);
    execute format('drop trigger if exists grp_cfg_scope_key on public.%I', r.table_name);
    if not exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = r.table_name and column_name = 'scope_node_id') then
      continue;
    end if;
    -- ① แถวที่ไม่คงไว้ → archive · แล้วเอาออก
    execute format($q$
      with keep as (
        select distinct on (%1$I::text) ctid as k from public.%2$I
        where scope_node_id is null or scope_node_id = grp.legacy_plant()
        order by %1$I::text, (scope_node_id is null)            -- ค่า P4 มาก่อนค่ากรุ๊ป
      ), gone as (
        delete from public.%2$I t where t.ctid not in (select k from keep) returning t.*
      )
      insert into archive.grp_site_config_rows (db_name, table_name, scope_node_id, row_data)
      select current_database(), %3$L, g.scope_node_id, to_jsonb(g) from gone g$q$,
      r.id_col, r.table_name, r.table_name);
    -- ② pk กลับเป็น (id) · ทุกแถวที่เหลือ = แถวเดียวต่อ id
    execute format('update public.%I set scope_node_id = null where scope_node_id is not null', r.table_name);
    select co.conname into v_pk from pg_constraint co
      where co.conrelid = format('public.%I', r.table_name)::regclass and co.contype = 'p';
    if v_pk is not null then execute format('alter table public.%I drop constraint %I', r.table_name, v_pk); end if;
    execute format('alter table public.%I add constraint %I primary key (%I)', r.table_name,
                   coalesce(r.old_pk_name, v_pk, r.table_name || '_pkey'), r.id_col);
    execute format('alter table public.%I drop column if exists scope_key', r.table_name);
    execute format('alter table public.%I drop column if exists scope_node_id', r.table_name);
    -- ③ ด่านโรงงานเดิม (08c)
    if to_regprocedure('grp.scope_table(regclass)') is not null then
      perform grp.scope_table(format('public.%I', r.table_name)::regclass);
    end if;
    delete from grp.settings where key = 'cfg_split:' || r.table_name;    -- รัน 14a ใหม่ = แยกค่าใหม่จากแถวเดียว
  end loop;
end $$;

-- ④ ฐาน Main: compute_admin ของ 12b (ไม่มีช่อง site)
do $$
declare v text;
begin
  if current_database() <> 'thai_summit_esm' or to_regclass('grp.fn_backup') is null then return; end if;
  select def into v from grp.fn_backup where fn = 'grp.compute_admin(uuid,uuid[])' and kind = 'site_cfg';
  if v is not null and to_regprocedure('grp.compute_admin(uuid,uuid[])') is not null then execute v; end if;
  delete from grp.fn_backup where kind = 'site_cfg';
end $$;

-- ⑤ ฟังก์ชันของ E4 · ทะเบียนลบเฉพาะแถวของฐานนี้ (14a ลงใหม่ + จด pk ใหม่) · ว่างแล้วค่อยทิ้งตาราง
do $$
begin
  if to_regclass('grp.config_tables') is null then return; end if;
  delete from grp.config_tables where db_name = current_database();
  if not exists (select 1 from grp.config_tables) then drop table grp.config_tables; end if;
end $$;
drop function if exists public.grp_cfg_save(text, text, jsonb);
drop function if exists public.grp_cfg_reset(text, text);
drop function if exists public.grp_cfg_state(text, text);
drop function if exists public.grp_cfg_save_group(text, text, jsonb);
drop function if exists grp.rpc_cfg_save_group(text, text, jsonb);
drop function if exists grp.cfg_meta(text);
drop function if exists grp.cfg_copy_null(text);
drop function if exists grp.cfg_site_has(text, text, uuid);
drop function if exists grp.cfg_scope_key();
drop function if exists grp.my_site();

select
  (select count(*) from pg_policies where schemaname = 'public' and policyname like 'grp\_cfg\_%') as "ด่าน E4 ที่เหลือ (ต้อง 0)",
  (select count(*) from information_schema.columns
     where table_schema = 'public' and column_name = 'scope_key'
       and table_name in ('qa_fme_config', 'obeya_cost_settings', 'dt_alert_config', 'kanban_calc_settings', 'transport_settings')) as "คอลัมน์ไซต์ที่เหลือ (ต้อง 0)",
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname = 'grp' and p.proname in ('my_site', 'cfg_meta', 'cfg_copy_null', 'cfg_site_has', 'cfg_scope_key', 'rpc_cfg_save_group'))
        or (n.nspname = 'public' and p.proname like 'grp\_cfg\_%')) as "ฟังก์ชัน E4 ที่เหลือ (ต้อง 0)",
  (select count(*) from archive.grp_site_config_rows where db_name = current_database()) as "แถวที่เก็บใน archive";
