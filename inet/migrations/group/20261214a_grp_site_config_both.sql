-- ══ ระบบกรุ๊ป ขั้น E4 — ค่าตั้งระบบต่อไซต์ (ค่ากรุ๊ป → ไซต์ทับทั้งแถว) · รันทั้ง 2 ฐาน INET · 2026-12-14 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261212a (ทั้ง 2 ฐาน) + 20261212b (Main) · รันซ้ำได้ไม่พัง
-- 📄 docs/GROUP-ADMIN-DESIGN.md §4 · docs/modules/group-platform.md §ขั้น E
--
-- ปัญหา: ตารางค่าตั้ง "แถวเดียว" (id=1 / 'default') ใช้ร่วมทั้งเครือ · ด่านโรงงาน (08c) ทำให้โรงงาน 2 มองไม่เห็นแถวนั้น
--   ⇒ โรงงาน 2 ได้ค่าว่าง (งานสแกนข้ามทั้งโรงงาน / จอใช้ค่าตั้งต้นในโค้ด) และตั้งค่าของตัวเองไม่ได้ (10g ข้ามตารางพวกนี้โดยตั้งใจ)
-- กติกา (user เคาะ 12/12 · D5 = ทับทั้งแถว):
--   · แถวที่ scope_node_id = null = "ค่ากรุ๊ป" · = ไซต์ (company/plant) = ค่าของไซต์นั้น
--   · ทุกคนเห็นแถวเดียวต่อ id: แถวของไซต์ตัวเองถ้ามี ไม่มี = ค่ากรุ๊ป ⇒ คิวรีเดิม `.eq('id',1).maybeSingle()` (จอ + edge สแกนรายโรงงาน) ใช้ต่อได้ไม่ต้องแก้
--   · ไซต์ของบัตร = grp.my_site() (ช่อง site ในบัตร → Main ไล่ผังสด → โรงงานบ้าน) · งานสแกนรายโรงงาน (บัตรไม่มี sub) = โรงงานนั้น
--   · ย้ายของเดิม (ครั้งเดียว): แถวเดิม = ค่าของโรงงานเดิม (P4 แก้ต่อได้เหมือนเดิมเป๊ะ) + สำเนาเป็นค่ากรุ๊ป (ไซต์ใหม่เริ่มจากค่าเดียวกับ P4)
--   · แก้แถวไซต์ตัวเอง = สิทธิ์เดิมของตาราง (qa:manage / kpi:manage / DR เปิดตามเดิม) · ไซต์อื่น = grp.can_admin · ค่ากรุ๊ป = super user
--   · ไซต์ที่ยังไม่มีแถว แก้ครั้งแรก = สร้างจากค่ากรุ๊ป (copy-on-write) ผ่าน RPC grp_cfg_save · "คืนตามค่ากรุ๊ป" = grp_cfg_reset (ลบแถวไซต์)
-- ไม่เข้าข่าย (ตั้งใจ): notification_settings (กุญแจ VAPID/บอทใช้ร่วม) · skill_exp_config (ทะเบียนกลาง + ฟังก์ชัน EXP ฝั่ง DB อ่าน) ·
--   act01/02/08_setting · company_calendar · energy_panel_settings · tpm_settings (เป็นรายโรงงานอยู่แล้วตั้งแต่ 10c/10g)
-- ⚠️ รัน 08c ซ้ำ = ด่านโรงงานเดิมกลับมาที่ตารางพวกนี้ (โรงงาน 2 กลับไปมองไม่เห็นค่ากรุ๊ป · fail-closed) — รัน Job 8 ทั้งชุดเสมอ
-- ⚠️ รัน 12b ซ้ำ = บัตรไม่มีช่อง site (ถอยไปไล่ผังสด/โรงงานบ้าน · ผลเท่าเดิมสำหรับคนในโรงงาน)
-- ย้อน = 20261214_grp_site_config.rollback_both.sql (ค่าของโรงงานเดิมกลับเป็นแถวเดียว · ไซต์อื่น → archive)
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.can_admin(uuid)') is null then
    raise exception 'ยังไม่ได้รัน 20261212a (ผู้ดูแลไซต์)';
  end if;
  if current_database() = 'thai_summit_esm' and to_regprocedure('grp.site_of_profile(uuid)') is null then
    raise exception 'ฐาน Main ต้องรัน 20261212b ก่อน';
  end if;
  if to_regclass('grp.fn_backup') is null then
    raise exception 'ยังไม่ได้รัน 20261210a (grp.fn_backup)';
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

-- ── 1. ทะเบียนตารางค่าตั้งต่อไซต์ (เพิ่มตารางใหม่ = เติมที่นี่ + รันซ้ำ) ──
create table if not exists grp.config_tables (
  db_name     text not null,
  table_name  text not null,
  id_col      text not null default 'id',
  perm_key    text,                 -- สิทธิ์เดิมของตาราง (Main · has_perm) · null = ไม่เช็คเพิ่ม (DR เปิดตามเดิม)
  why         text not null,
  old_pk_name text,                 -- จดตอนแปลงครั้งแรก (ไว้ย้อน)
  primary key (db_name, table_name)
);
-- ตารางที่แปลงเองในไฟล์ขั้นถัดไป (custom · เช่น doc_forms ของ E5) = ลูปข้างล่างข้าม · copy_skip = ไม่คัดลอกตอนสร้างแถวไซต์ (ปล่อย default) ·
-- copy_null = แถวไซต์เริ่มว่าง (ไม่ตามค่ากรุ๊ป · เช่น โลโก้ ⇒ ถอยไปโลโก้ไซต์) — เพิ่มที่นี่ให้รันซ้ำได้กับทะเบียนเดิม
alter table grp.config_tables add column if not exists custom    boolean not null default false;
alter table grp.config_tables add column if not exists copy_skip text[]  not null default '{}';
alter table grp.config_tables add column if not exists copy_null text[]  not null default '{}';
revoke all on grp.config_tables from public, anon, authenticated;
insert into grp.config_tables (db_name, table_name, perm_key, why) values
  ('thai_summit_esm', 'qa_fme_config',        'qa:manage',  'QA เรียกตรวจ FME (เปิด/ปิด · เวลา)'),
  ('thai_summit_esm', 'obeya_cost_settings',  'kpi:manage', 'ค่าแรง OT มาตรฐาน (Obeya)'),
  ('thai_summit_2',   'dt_alert_config',      null,         'เกณฑ์แจ้งเตือนเครื่องเปิดค้าง'),
  ('thai_summit_2',   'kanban_calc_settings', null,         'ค่ากลางคำนวณคัมบัง'),
  ('thai_summit_2',   'transport_settings',   null,         'มาตราส่วนผัง/เวลาจอดของรถส่งของ')
on conflict (db_name, table_name) do nothing;

-- ── 2. ไซต์ของบัตร ──
do $$
begin
  if current_database() = 'thai_summit_esm' then
    execute $f$
      create or replace function grp.my_site() returns uuid
      language sql stable set search_path = '' as $b$
        select coalesce(nullif(grp.claims() ->> 'site', '')::uuid, grp.site_of_profile(auth.uid()), grp.home())
      $b$ $f$;
  else
    execute $f$
      create or replace function grp.my_site() returns uuid
      language sql stable set search_path = '' as $b$
        select coalesce(nullif(grp.claims() ->> 'site', '')::uuid, grp.home())
      $b$ $f$;
  end if;
end $$;
grant execute on function grp.my_site() to authenticated, anon, service_role;

-- ฐาน Main: ใส่ช่อง site ในบัตร (ฐาน DR ไม่มีผัง ⇒ อ่านจากบัตร) · เก็บเนื้อเดิมของ 12b ไว้ย้อน
do $$
begin
  if current_database() <> 'thai_summit_esm' then return; end if;
  insert into grp.fn_backup (fn, def, kind, note)
  values ('grp.compute_admin(uuid,uuid[])', pg_get_functiondef('grp.compute_admin(uuid,uuid[])'::regprocedure), 'site_cfg', 'E4: ช่อง site ในบัตร')
  on conflict (fn, kind) do nothing;
  execute $f$
    create or replace function grp.compute_admin(p_profile uuid, p_write uuid[]) returns jsonb
    language sql stable security definer set search_path = '' as $b$
      select jsonb_build_object(
        'su',  grp.live_is_super(p_profile),
        'adm', to_jsonb(grp.live_admin_sites(p_profile)),
        'central', grp.live_is_super(p_profile)
                   or (not exists (select 1 from grp.super_users) and grp.legacy_plant() = any (coalesce(p_write, '{}'))),
        'site', grp.site_of_profile(p_profile))
    $b$ $f$;
end $$;

-- ── 3. ตัวช่วย (DEFINER · เจ้าของ = คนรันฐาน ⇒ อ่านข้าม RLS ได้ · ไม่วนกลับเข้า policy ของตารางเดียวกัน) ──
create or replace function grp.cfg_site_has(p_table text, p_id text, p_site uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_col text; v boolean;
begin
  if p_site is null then return false; end if;
  select id_col into v_col from grp.config_tables where db_name = current_database() and table_name = p_table;
  if v_col is null then return false; end if;
  execute format('select exists (select 1 from public.%I where scope_node_id = $1 and %I::text = $2)', p_table, v_col)
    into v using p_site, p_id;
  return v;
end $$;

-- คอลัมน์ที่ "ค่า" (ไม่รวมคีย์/ชั้นไซต์/โรงงาน/คอลัมน์ generated) · ตารางที่ไม่อยู่ทะเบียน = error
create or replace function grp.cfg_meta(p_table text, out id_col text, out cols text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  select c.id_col into id_col from grp.config_tables c where c.db_name = current_database() and c.table_name = p_table;
  if id_col is null then raise exception 'ตาราง % ไม่อยู่ในทะเบียนค่าตั้งต่อไซต์ (grp.config_tables)', p_table; end if;
  cols := array(
    select a.attname::text from pg_attribute a
    where a.attrelid = format('public.%I', p_table)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
      and a.attname not in (id_col, 'scope_node_id', 'scope_key', 'plant_node_id')
      and a.attname::text <> all (coalesce((select c.copy_skip from grp.config_tables c where c.db_name = current_database() and c.table_name = p_table), '{}'::text[]))
    order by a.attnum);
end $$;

create or replace function grp.cfg_scope_key() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.scope_key := coalesce(new.scope_node_id, '00000000-0000-0000-0000-000000000000'::uuid);
  return new;
end $$;

-- ช่องที่แถวไซต์เริ่มว่างตอนสร้างครั้งแรก (copy-on-write) · RPC ข้างล่างเป็น INVOKER อ่านทะเบียนตรงไม่ได้
create or replace function grp.cfg_copy_null(p_table text) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.copy_null from grp.config_tables c where c.db_name = current_database() and c.table_name = p_table), '{}')
$$;

grant execute on function grp.cfg_site_has(text, text, uuid), grp.cfg_meta(text), grp.cfg_copy_null(text) to authenticated, service_role;

-- ── 4. แปลงทีละตาราง ──
do $$
declare
  r record; v_pk text; v_pkdef text; v_cols text[]; v_list text; v_perm text; n int := 0; v_skip text := '';
  w text; ws text;
begin
  for r in select * from grp.config_tables where db_name = current_database() and not custom order by table_name loop
    if to_regclass(format('public.%I', r.table_name)) is null then
      v_skip := v_skip || r.table_name || ' (ไม่มีตาราง) · '; continue;
    end if;
    execute format('alter table public.%I add column if not exists scope_node_id uuid', r.table_name);
    execute format('alter table public.%I add column if not exists scope_key uuid not null default %L', r.table_name, '00000000-0000-0000-0000-000000000000');
    execute format('comment on column public.%I.scope_node_id is %L', r.table_name,
      'ระบบกรุ๊ป (INET · E4): null = ค่ากรุ๊ป · โหนด company/plant = ค่าของไซต์นั้น (ทับทั้งแถว)');
    execute format('drop trigger if exists grp_cfg_scope_key on public.%I', r.table_name);
    execute format('create trigger grp_cfg_scope_key before insert or update of scope_node_id on public.%I
                    for each row execute function grp.cfg_scope_key()', r.table_name);

    -- pk: (id) → (scope_key, id)
    select co.conname, pg_get_constraintdef(co.oid) into v_pk, v_pkdef
      from pg_constraint co where co.conrelid = format('public.%I', r.table_name)::regclass and co.contype = 'p';
    if v_pk is not null and v_pkdef !~ 'scope_key' then
      update grp.config_tables set old_pk_name = v_pk where db_name = r.db_name and table_name = r.table_name and old_pk_name is null;
      execute format('alter table public.%I drop constraint %I', r.table_name, v_pk);
      execute format('alter table public.%I add constraint %I primary key (scope_key, %I)', r.table_name, v_pk, r.id_col);
    end if;

    -- ย้ายของเดิมครั้งเดียว: แถวเดิม = ค่าของโรงงานเดิม + สำเนาเป็นค่ากรุ๊ป
    if not exists (select 1 from grp.settings where key = 'cfg_split:' || r.table_name) then
      execute format('update public.%I set scope_node_id = grp.legacy_plant() where scope_node_id is null', r.table_name);
      v_cols := (grp.cfg_meta(r.table_name)).cols;
      v_list := array_to_string(array(select format('%I', c) from unnest(array[r.id_col] || v_cols) c), ', ');
      execute format('insert into public.%I (%s, scope_node_id) select %s, null from public.%I where scope_node_id = grp.legacy_plant()',
                     r.table_name, v_list, v_list, r.table_name);
      insert into grp.settings (key, value, note)
      values ('cfg_split:' || r.table_name, now()::text, 'ห้ามลบ — ลบแล้วรันซ้ำ = สำเนาค่ากรุ๊ปซ้ำ/ทับ');
    end if;

    -- ด่าน: ถอดด่านโรงงาน (08c) → ด่านไซต์
    execute format('drop policy if exists grp_plant_sel on public.%I', r.table_name);
    execute format('drop policy if exists grp_plant_ins on public.%I', r.table_name);
    execute format('drop policy if exists grp_plant_upd on public.%I', r.table_name);
    execute format('drop policy if exists grp_plant_del on public.%I', r.table_name);
    execute format('drop policy if exists grp_cfg_sel on public.%I', r.table_name);
    execute format('drop policy if exists grp_cfg_ins on public.%I', r.table_name);
    execute format('drop policy if exists grp_cfg_upd on public.%I', r.table_name);
    execute format('drop policy if exists grp_cfg_del on public.%I', r.table_name);
    execute format('drop policy if exists grp_cfg_site on public.%I', r.table_name);
    -- เห็น: แถวของไซต์ตัวเอง · หรือค่ากรุ๊ปเมื่อไซต์ตัวเองยังไม่มีแถวของ id นั้น
    execute format($p$create policy grp_cfg_sel on public.%I as restrictive for select to public using (
        (select grp.is_system())
        or scope_node_id = (select grp.my_site())
        or (scope_node_id is null and not grp.cfg_site_has(%L, %I::text, (select grp.my_site()))))$p$,
      r.table_name, r.table_name, r.id_col);
    w := '(select grp.is_system()) or (scope_node_id is null and (select grp.is_central()))
          or (scope_node_id is not null and (scope_node_id = (select grp.my_site()) or grp.can_admin(scope_node_id)))';
    execute format('create policy grp_cfg_ins on public.%I as restrictive for insert to public with check (%s)', r.table_name, w);
    execute format('create policy grp_cfg_upd on public.%I as restrictive for update to public using (%s) with check (%s)', r.table_name, w, w);
    execute format('create policy grp_cfg_del on public.%I as restrictive for delete to public using (%s)', r.table_name, w);
    -- สร้าง/ลบแถวไซต์ตัวเองได้ด้วยสิทธิ์เดิมของตาราง (บางตารางเดิมไม่มี policy insert/delete เลย — แถวเดียวตลอด)
    v_perm := case when r.perm_key is null then 'true'
                   else format('(select public.has_perm(%L))', r.perm_key) end;
    ws := format('scope_node_id is not null and scope_node_id = (select grp.my_site()) and %s', v_perm);
    execute format('create policy grp_cfg_site on public.%I as permissive for all to authenticated using (%s) with check (%s)',
                   r.table_name, ws, ws);
    execute format('grant select, insert, update, delete on public.%I to authenticated', r.table_name);
    n := n + 1;
  end loop;
  raise notice 'ตารางค่าตั้งต่อไซต์ % ตาราง', n;
  if v_skip <> '' then raise warning 'ข้าม: %', v_skip; end if;
end $$;

-- ── 5. RPC ของจอ (INVOKER = วิ่งด้วยสิทธิ์คนกด ⇒ ด่าน RLS ข้างบนตัดสินทุกครั้ง) ──
-- บันทึกค่าของไซต์ตัวเอง: มีแถวแล้ว = แก้ · ยังไม่มี = สร้างจากค่ากรุ๊ป + ค่าที่แก้ (copy-on-write) · คืนแถวหลังบันทึก
create or replace function public.grp_cfg_save(p_table text, p_id text, p_patch jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  m record; v_site uuid := grp.my_site(); v_set text; v_sel text; v_list text; v_row jsonb;
begin
  if v_site is null then raise exception 'บัญชีนี้ไม่ได้อยู่ในไซต์ใด (บริษัท/โรงงาน) — ตั้งค่าต่อไซต์ไม่ได้'; end if;
  select * into m from grp.cfg_meta(p_table);
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'ค่าที่บันทึกต้องเป็น object'; end if;
  v_set := (select string_agg(format('%I = r.%I', c, c), ', ') from unnest(m.cols) c where p_patch ? c);
  if v_set is null then raise exception 'ไม่มีช่องที่แก้ได้ใน % (%)', p_table, (select string_agg(k, ', ') from jsonb_object_keys(p_patch) k); end if;
  execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r
                  where t.%I::text = $2 and t.scope_node_id = $3 returning to_jsonb(t)', p_table, v_set, p_table, m.id_col)
    into v_row using p_patch, p_id, v_site;
  if v_row is not null then return v_row; end if;
  -- มีแถวของไซต์แล้วแต่แก้ไม่ได้ = RLS ไม่ยอม (ไม่มีสิทธิ์) — ห้ามไหลไปสร้างแถวซ้ำ
  if grp.cfg_site_has(p_table, p_id, v_site) then
    raise exception 'ไม่มีสิทธิ์แก้ค่าตั้ง % ของไซต์นี้', p_table using errcode = '42501';
  end if;
  v_list := array_to_string(array(select format('%I', c) from unnest(m.cols) c), ', ');
  v_sel  := array_to_string(array(select case when p_patch ? c then format('r.%I', c)
                                              when c = any (grp.cfg_copy_null(p_table)) then 'null'
                                              else format('g.%I', c) end from unnest(m.cols) c), ', ');
  execute format('insert into public.%I as x (%I, %s, scope_node_id)
                  select g.%I, %s, $3 from public.%I g, jsonb_populate_record(null::public.%I, $1) r
                  where g.%I::text = $2 and g.scope_node_id is null returning to_jsonb(x)',
                 p_table, m.id_col, v_list, m.id_col, v_sel, p_table, p_table, m.id_col)
    into v_row using p_patch, p_id, v_site;
  if v_row is null then raise exception 'ยังไม่มีค่ากรุ๊ปของ % (id %) — ให้ super user ตั้งก่อน', p_table, p_id; end if;
  return v_row;
end $$;

-- คืนตามค่ากรุ๊ป (ลบแถวของไซต์ตัวเอง) · คืนจำนวนแถวที่ลบ (0 = ไม่มีแถวไซต์ หรือ RLS ไม่ยอม)
create or replace function public.grp_cfg_reset(p_table text, p_id text) returns integer
language plpgsql set search_path = '' as $$
declare m record; k int;
begin
  select * into m from grp.cfg_meta(p_table);
  execute format('delete from public.%I where %I::text = $1 and scope_node_id = $2', p_table, m.id_col)
    using p_id, grp.my_site();
  get diagnostics k = row_count;
  return k;
end $$;

-- ค่านี้มาจากไหน: site (ของไซต์ตัวเอง) / group (ค่ากรุ๊ป) / none (ไม่มีเลย)
create or replace function public.grp_cfg_state(p_table text, p_id text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare m record; v uuid; found_row boolean;
begin
  select * into m from grp.cfg_meta(p_table);
  execute format('select scope_node_id, true from public.%I where %I::text = $1 limit 1', p_table, m.id_col)
    into v, found_row using p_id;
  return jsonb_build_object('site', grp.my_site(),
    'from', case when not coalesce(found_row, false) then 'none' when v is null then 'group' else 'site' end);
end $$;

-- ค่ากรุ๊ป (แม่แบบ) — super user เท่านั้น · DEFINER เพราะแถวกรุ๊ปอาจถูกซ่อนจาก super ที่ไซต์ตัวเองทับไว้
create or replace function grp.rpc_cfg_save_group(p_table text, p_id text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m record; v_set text; v_row jsonb;
begin
  if not grp.is_central() then raise exception 'ค่ากรุ๊ปแก้ได้เฉพาะ super user'; end if;
  select * into m from grp.cfg_meta(p_table);
  v_set := (select string_agg(format('%I = r.%I', c, c), ', ') from unnest(m.cols) c where p_patch ? c);
  if v_set is null then raise exception 'ไม่มีช่องที่แก้ได้ใน %', p_table; end if;
  execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r
                  where t.%I::text = $2 and t.scope_node_id is null returning to_jsonb(t)', p_table, v_set, p_table, m.id_col)
    into v_row using p_patch, p_id;
  if v_row is null then raise exception 'ไม่พบค่ากรุ๊ปของ % (id %)', p_table, p_id; end if;
  return v_row;
end $$;
create or replace function public.grp_cfg_save_group(p_table text, p_id text, p_patch jsonb) returns jsonb
language sql as $$ select grp.rpc_cfg_save_group(p_table, p_id, p_patch) $$;

revoke all on function public.grp_cfg_save(text, text, jsonb), public.grp_cfg_reset(text, text), public.grp_cfg_state(text, text),
  public.grp_cfg_save_group(text, text, jsonb), grp.rpc_cfg_save_group(text, text, jsonb) from public, anon;
grant execute on function public.grp_cfg_save(text, text, jsonb), public.grp_cfg_reset(text, text), public.grp_cfg_state(text, text),
  public.grp_cfg_save_group(text, text, jsonb), grp.rpc_cfg_save_group(text, text, jsonb) to authenticated;

-- ── ผล ──
select
  (select count(*) from grp.config_tables c where c.db_name = current_database()
     and to_regclass(format('public.%I', c.table_name)) is not null) as "ตารางค่าตั้งต่อไซต์",
  (select count(*) from pg_policies where schemaname = 'public' and policyname = 'grp_cfg_sel') as "ติดด่านไซต์แล้ว",
  (select count(*) from grp.settings where key like 'cfg_split:%') as "ย้ายของเดิมแล้ว",
  (select count(*) from grp.config_tables c where c.db_name = current_database()
     and exists (select 1 from pg_policies p where p.tablename = c.table_name and p.policyname = 'grp_plant_sel')) as "ยังติดด่านโรงงานเดิม (ต้อง 0)";
