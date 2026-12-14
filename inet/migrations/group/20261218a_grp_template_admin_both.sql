-- ══ ระบบกรุ๊ป ขั้น E — จอแก้ "แม่แบบกรุ๊ป" ของ super user · รันทั้ง 2 ฐาน INET · 2026-12-18 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261214a (ทั้ง 2 ฐาน) · Main รันหลัง 20261217a ด้วย · รันซ้ำได้ไม่พัง
-- 📄 docs/GROUP-ADMIN-DESIGN.md §4.6 · docs/modules/group-platform.md §ขั้น E
--
-- ปัญหา: ค่ากรุ๊ป (แถว scope_node_id = null ของ grp.config_tables) แก้ได้ทาง RPC grp_cfg_save_group อย่างเดียว ไม่มีจอ
--   · super user ที่ไซต์ตัวเองทับค่าไว้ "อ่าน" ค่ากรุ๊ปไม่ได้เลย (RLS grp_cfg_sel ให้เห็นแถวไซต์แทน) ⇒ แก้แบบตาบอด
--   · ปฏิทินแม่แบบ (D4) เปลี่ยนได้ด้วย SQL ของคนรันฐานเท่านั้น
-- ไฟล์นี้เพิ่มแค่ RPC อ่าน/บันทึกสำหรับจอ /group-admin (ไม่แตะตาราง/ด่านเดิม):
--   · grp_cfg_template_list()             ค่ากรุ๊ปทุกตารางของฐานนี้ + ชนิดคอลัมน์ + ไซต์ที่ทับไว้ (super user เท่านั้น)
--   · grp_cfg_template_save(table,id,patch) = grp_cfg_save_group เดิม + เก็บก่อน/หลังลง grp.template_log
--   · (Main) grp_calendar_template_info() / grp_calendar_template_set(plant) — เลือกโรงงานที่ปฏิทินเป็นแม่แบบ (ลง admin_log)
-- ย้อน = 20261218_grp_template_admin.rollback_both.sql (ถอด RPC · ประวัติ grp.template_log คงไว้) · 🔴 ต้องย้อน 18 ก่อน 17 และก่อน 14
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.rpc_cfg_save_group(text,text,jsonb)') is null then
    raise exception 'ยังไม่ได้รัน 20261214a (ค่าตั้งต่อไซต์)';
  end if;
  if current_database() = 'thai_summit_esm' and to_regprocedure('grp.calendar_template()') is null then
    raise exception 'ฐาน Main ต้องรัน 20261217a (ปฏิทินกรุ๊ป) ก่อน';
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

-- ── 1. ประวัติการแก้แม่แบบ (ทั้ง 2 ฐาน · ฐาน DR ไม่มี admin_log) ──
create table if not exists grp.template_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  actor      uuid,
  table_name text not null,
  row_id     text not null,
  before     jsonb,
  after      jsonb
);
revoke all on grp.template_log from public, anon, authenticated;

-- ── 2. อ่านค่ากรุ๊ปทุกตาราง (DEFINER — อ่านข้าม RLS ที่ซ่อนแถวกรุ๊ปจาก super ที่ไซต์ตัวเองทับไว้) ──
create or replace function grp.rpc_cfg_template_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r record; m record; v_rows jsonb; v_sites jsonb; v_cols jsonb; out jsonb := '[]'::jsonb;
begin
  if not grp.is_central() then raise exception 'แม่แบบกรุ๊ปดูได้เฉพาะ super user' using errcode = '42501'; end if;
  for r in select * from grp.config_tables c where c.db_name = current_database() and not c.custom order by c.table_name loop
    if to_regclass(format('public.%I', r.table_name)) is null then continue; end if;
    select * into m from grp.cfg_meta(r.table_name);
    v_cols := (select coalesce(jsonb_agg(jsonb_build_object('name', a.attname, 'type', format_type(a.atttypid, a.atttypmod)) order by a.attnum), '[]')
               from pg_attribute a where a.attrelid = format('public.%I', r.table_name)::regclass
                 and a.attname::text = any (m.cols));
    execute format('select coalesce(jsonb_agg(to_jsonb(t) order by t.%I::text), ''[]'') from public.%I t where t.scope_node_id is null', m.id_col, r.table_name)
      into v_rows;
    execute format('select coalesce(jsonb_agg(jsonb_build_object(''id'', s.id, ''sites'', s.sites)), ''[]'')
                    from (select %I::text id, array_agg(scope_node_id order by scope_node_id) sites
                          from public.%I where scope_node_id is not null group by 1) s', m.id_col, r.table_name)
      into v_sites;
    out := out || jsonb_build_object('table', r.table_name, 'why', r.why, 'id_col', m.id_col, 'perm_key', r.perm_key,
                                     'cols', v_cols, 'rows', v_rows, 'overrides', v_sites);
  end loop;
  return jsonb_build_object('db', current_database(), 'tables', out);
end $$;

-- ── 3. บันทึกค่ากรุ๊ป + ประวัติ (ด่าน super user + ช่องที่แก้ได้ อยู่ใน rpc_cfg_save_group เดิม) ──
create or replace function grp.rpc_cfg_template_save(p_table text, p_id text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m record; v_before jsonb; v_after jsonb;
begin
  if not grp.is_central() then raise exception 'ค่ากรุ๊ปแก้ได้เฉพาะ super user' using errcode = '42501'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'ค่าที่บันทึกต้องเป็น object'; end if;
  select * into m from grp.cfg_meta(p_table);
  execute format('select to_jsonb(t) from public.%I t where t.%I::text = $1 and t.scope_node_id is null', p_table, m.id_col)
    into v_before using p_id;
  v_after := grp.rpc_cfg_save_group(p_table, p_id, p_patch);
  insert into grp.template_log (actor, table_name, row_id, before, after)
  values (auth.uid(), p_table, p_id,
          (select jsonb_object_agg(k, v_before -> k) from jsonb_object_keys(p_patch) k),
          (select jsonb_object_agg(k, v_after -> k) from jsonb_object_keys(p_patch) k));
  return v_after;
end $$;

-- ประวัติล่าสุด (super user)
create or replace function grp.rpc_cfg_template_log(p_limit int default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not grp.is_central() then null else
    (select coalesce(jsonb_agg(to_jsonb(l) order by l.id desc), '[]')
     from (select * from grp.template_log order by id desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) l) end
$$;

revoke all on function grp.rpc_cfg_template_list(), grp.rpc_cfg_template_save(text, text, jsonb), grp.rpc_cfg_template_log(int) from public, anon;
grant execute on function grp.rpc_cfg_template_list(), grp.rpc_cfg_template_save(text, text, jsonb), grp.rpc_cfg_template_log(int) to authenticated;
create or replace function public.grp_cfg_template_list() returns jsonb
language sql stable security invoker set search_path = '' as $$ select grp.rpc_cfg_template_list() $$;
create or replace function public.grp_cfg_template_save(p_table text, p_id text, p_patch jsonb) returns jsonb
language sql security invoker set search_path = '' as $$ select grp.rpc_cfg_template_save(p_table, p_id, p_patch) $$;
create or replace function public.grp_cfg_template_log(p_limit int default 50) returns jsonb
language sql stable security invoker set search_path = '' as $$ select grp.rpc_cfg_template_log(p_limit) $$;
revoke all on function public.grp_cfg_template_list(), public.grp_cfg_template_save(text, text, jsonb), public.grp_cfg_template_log(int) from public, anon;
grant execute on function public.grp_cfg_template_list(), public.grp_cfg_template_save(text, text, jsonb), public.grp_cfg_template_log(int) to authenticated;

-- ── 4. (Main) ปฏิทินแม่แบบ ──
do $$
begin
  if current_database() <> 'thai_summit_esm' then return; end if;
  execute $f$
    create or replace function grp.rpc_calendar_template_info() returns jsonb
    language plpgsql stable security definer set search_path = '' as $b$
    begin
      if not grp.is_central() then raise exception 'ปฏิทินแม่แบบดูได้เฉพาะ super user' using errcode = '42501'; end if;
      return jsonb_build_object(
        'template', grp.calendar_template(),
        'plants', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'name', n.name, 'days', coalesce(c.days, 0),
                                                                'last', c.last) order by n.name), '[]')
                   from public.org_nodes n
                   left join (select plant_node_id, count(*) days, max(work_date) last from public.company_calendar group by 1) c
                     on c.plant_node_id = n.id
                   where n.kind = 'plant'));
    end $b$ $f$;
  execute $f$
    create or replace function grp.rpc_calendar_template_set(p_plant uuid) returns jsonb
    language plpgsql security definer set search_path = '' as $b$
    declare v_old uuid := grp.calendar_template();
    begin
      if not grp.is_central() then raise exception 'ปฏิทินแม่แบบเปลี่ยนได้เฉพาะ super user' using errcode = '42501'; end if;
      if not exists (select 1 from public.org_nodes n where n.id = p_plant and n.kind = 'plant') then
        raise exception 'แม่แบบต้องเป็นโรงงาน (org_nodes kind = plant)';
      end if;
      -- แม่แบบว่าง = ทุกไซต์ที่ยังไม่มีปฏิทินเห็นปฏิทินว่าง (ทุกวัน จ-ศ เป็นวันทำงานเงียบๆ) ⇒ ห้าม
      if not grp.plant_has_calendar(p_plant) then
        raise exception 'โรงงานนี้ยังไม่มีปฏิทินเลย — ใช้เป็นแม่แบบไม่ได้';
      end if;
      if v_old is distinct from p_plant then
        insert into grp.settings (key, value, note) values ('calendar_template', p_plant::text, 'D4: เปลี่ยนจากจอ /group-admin')
        on conflict (key) do update set value = excluded.value;
        insert into grp.admin_log (actor, action, site_node_id, detail)
        values (auth.uid(), 'calendar_template', p_plant, jsonb_build_object('from', v_old));
      end if;
      return grp.rpc_calendar_template_info();
    end $b$ $f$;
  execute 'revoke all on function grp.rpc_calendar_template_info(), grp.rpc_calendar_template_set(uuid) from public, anon';
  execute 'grant execute on function grp.rpc_calendar_template_info(), grp.rpc_calendar_template_set(uuid) to authenticated';
  execute $f$ create or replace function public.grp_calendar_template_info() returns jsonb
    language sql stable security invoker set search_path = '' as $b$ select grp.rpc_calendar_template_info() $b$ $f$;
  execute $f$ create or replace function public.grp_calendar_template_set(p_plant uuid) returns jsonb
    language sql security invoker set search_path = '' as $b$ select grp.rpc_calendar_template_set(p_plant) $b$ $f$;
  execute 'revoke all on function public.grp_calendar_template_info(), public.grp_calendar_template_set(uuid) from public, anon';
  execute 'grant execute on function public.grp_calendar_template_info(), public.grp_calendar_template_set(uuid) to authenticated';
end $$;

-- ── ผล ──
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'grp_cfg_template_%') as "RPC แม่แบบค่าตั้ง (ต้อง 3)",
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'grp_calendar_template_%') as "RPC ปฏิทินแม่แบบ (Main 2 · DR 0)",
  (select count(*) from grp.config_tables c where c.db_name = current_database() and not c.custom) as "ตารางค่าตั้งในทะเบียน";
