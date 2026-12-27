-- ══ ฐานเปล่าสำหรับโรงงานที่จะลองใช้ ESM บน INET (2026-12-16 · คำสั่ง user) ══════════════════════
-- user: "แยกเป็นถาดบ้างเลย แบบว่าเหมือนเป็นโปรแกรมเปล่า ๆ ไม่มีข้อมูลอะไรเลย … ให้ยูสเซอร์ที่เขาจะลองใช้
--        ไปลองสร้างข้อมูลเอง" + "เก็บไว้ ล้างแค่ข้อมูลโรงงาน" (เก็บตารางตั้งค่าระบบ)
--
-- ใช้ได้ 2 ทาง (คำยืนยันคนละคำ ใส่สลับกัน = หยุด):
--   ก) ฐานใหม่ที่ INET copy มา   -v confirm=CLEAR_PLANT_DATA      -d <ฐานใหม่>
--   ข) ล้างในฐาน INET เดิมเลย    -v confirm=CLEAR_TSAT4_ON_INET   -d thai_summit_esm (ฐานรวม · 22/12 เลิกแยกฐาน DR)   (21/12 · คำสั่ง user
--      "เก็บข้อมูล TSAT4 ไว้ก่อน ปรับสคริปต์ล้างรอไว้เลย") · ต้องรัน Job 8 แล้ว + ฐาน Main ต้องมี super user อย่างน้อย 1 คน
--      บัญชี super (login · รหัสผ่าน · โปรไฟล์) = เก็บไว้ ไม่งั้นล้างแล้วไม่มีใครเข้าระบบได้
-- 🔴 mode: ไม่ส่ง / check = ซ้อม (ล้างจริงในทรานแซกชัน + ตรวจ แล้ว rollback ทั้งหมด) · mode=apply = ล้างจริง ย้อนไม่ได้
--   psql -X -v ON_ERROR_STOP=1 -v confirm=<คำยืนยัน> -v mode=check -d <ฐาน> -f 10_blank_plant.sql
-- 🔴 ด่าน: ฐาน postgres (= ชื่อฐานของ Supabase เดิม) / template = หยุดเสมอ · ไม่ส่ง confirm = หยุด
-- 🔴 ต้องใช้ superuser (session_replication_role) · รันซ้ำได้ (ฐานที่ล้างแล้วล้างซ้ำได้ผลเดิม)
--
-- เก็บ (ตั้งค่าระบบ · ไม่ใช่ข้อมูลโรงงาน): สิทธิ์ · เมนู · กฎแจ้งเตือน · แม่แบบ workflow · ทะเบียนฟอร์ม
--   คอลัมน์ในตารางที่เก็บ ที่ชี้ไปตารางที่ถูกล้าง (เช่น created_by → profiles) = ตั้งเป็น null
-- ล้าง: ทุกตารางที่เหลือใน public + archive (master data · ข้อมูลผลิต · ประวัติ · audit) ·
--   auth ทั้งหมด (บัญชีผู้ใช้) ยกเว้นตารางประวัติ migration ของ GoTrue · storage.objects (ไฟล์) — bucket เก็บไว้
--
-- ⚠️ ไฟล์จริงบน PVC ของ storage ไม่ถูกลบ (ล้างแค่ทะเบียน storage.objects) — เปิดดูจากแอปไม่ได้แล้ว แต่ยังกินที่
--
-- ฐานที่มีชุดกรุ๊ป (schema grp · ระบบกลางทุกบริษัทในเครือ · user 16/12 17:40 "ให้ล้าง Data เราออกก่อน
--   เพื่อที่จะให้ทุกบริษัทไปลองใช้"): เพิ่มกฎ 5 ข้อ (ฐานไม่มี grp = ทำแบบเดิมทุกอย่าง)
--   ① org_nodes เก็บเฉพาะผังชั้นบน (company_group · spg · company · plant) · ส่วนงาน/แผนก/ไลน์/ทีม = ล้าง
--   ② grp ที่ผูกคน/ประวัติ = ล้าง: super_users · site_admins · admin_log · profile_home · overview_nodes ·
--      storage_object_plant (ไฟล์ถูกล้าง) · template_log · ตาราง grp อื่น (ตั้งค่า/แม่แบบ/สวิตช์โมดูล) = เก็บ
--   ③ archive.grp_* (สำรองของชุดกรุ๊ปไว้ย้อนกลับ) = เก็บ
--   ④ (แก้ 22/12 · user "ล้างทุกอย่างเลย ยกเว้น user tsat4pd3 … เก็บแค่เรื่องจัดการสิทธิ์") เก็บแค่:
--      ชุดสิทธิ์ (role_permissions · permission_catalog · nav_groups) · ผังกลุ่ม (companies · cost_centers + ผังชั้นบน ข้อ ①) ·
--      กุญแจ push (notification_settings) · อายุ log (audit_log_retention) · กฎแจ้งเตือน + ทะเบียนฟอร์ม (รอบ 2 · โลโก้ = ค่าเริ่มต้น)
--      — ทะเบียนกลางอื่นใน grp.shared_tables = ล้าง
--   ⑤ ตารางค่าตั้งต่อไซต์ (grp.config_tables) = ล้างทั้งตาราง (เดิมเก็บค่ากรุ๊ป · 22/12 ล้างหมด)
--   ⑥ บัญชี super = role admin + all_units (คุมได้ทุกอย่าง)
--   ทาง ก ไม่เก็บบัญชีใครไว้ ⇒ ต้องสร้าง super เอง · ฐาน DR มี grp แต่ไม่มีผัง/โปรไฟล์ = ข้ามขั้นผังกับบัญชี
-- 📄 tests/test-blank-plant.mjs · db-setup-job/11-blank-tsat4.yaml · docs/modules/inet-migration.md §14
\set ON_ERROR_STOP on

\if :{?confirm}
\else
  \set confirm ''
\endif
\if :{?mode}
\else
  \set mode check
\endif
select set_config('blank.confirm', :'confirm', false);
select (:'mode' = 'apply') as blank_apply \gset

begin;

-- รายการกลางใช้ร่วมกันระหว่างขั้นล้างกับขั้นตรวจ (อยู่แค่ในทรานแซกชันนี้)
create temp table blank_keep (tname text primary key) on commit drop;
-- ชุดสิทธิ์ (role × คีย์สิทธิ์ + หมวดเมนูที่จอ /permissions ใช้จัดกลุ่ม) = เก็บทุกทาง · ค่าปัจจุบันเป็นค่าตั้งต้นของโปรแกรมเปล่า
insert into blank_keep values
  ('public.role_permissions'), ('public.permission_catalog'), ('public.nav_groups');
-- ตารางค่าตั้งที่เก็บเฉพาะค่ากรุ๊ป (⑤ · โหมดโรงงานเดียวไม่ใช้ · โหมดกรุ๊ปตั้งแต่ 22/12 ล้างทั้งตาราง)
create temp table blank_cfg (tname text primary key) on commit drop;
do $$
begin
  if to_regnamespace('grp') is null then
    -- ทาง ก แบบเดิม (16/12 "เก็บตั้งค่าระบบ"): กฎแจ้งเตือน · แม่แบบ workflow · ทะเบียนฟอร์ม
    insert into blank_keep values ('public.notification_rules'), ('public.wf_defs'), ('public.wf_versions'),
      ('public.doc_forms'), ('public.doc_form_revisions');
    return;
  end if;
  -- โหมดกรุ๊ป (22/12 · user "ล้างทุกอย่างเลย … เก็บแค่เรื่องจัดการสิทธิ์ที่จำค่าปัจจุบันไว้เป็น default ที่เหลือล้างได้เลย"):
  --   เก็บเพิ่มเฉพาะ "โครงของโปรแกรม" ที่ไม่ใช่ข้อมูลโรงงาน —
  --   ผังกลุ่ม (ทะเบียนบริษัท + Cost Center ใต้ 18 โรงงาน · ลงจากไฟล์ในรีโปโดย Job 8 · ผังชั้นบนเก็บที่ขั้นผังข้างล่าง)
  --   กุญแจ push (ล้าง = แจ้งเตือนบนมือถือใช้ไม่ได้ทั้งเครือ) · ตั้งค่าอายุ log (งาน cron กวาด audit อ่าน)
  --   + (22/12 รอบ 2 · user "เก็บกฎแจ้งเตือนกับทะเบียนฟอร์มไว้ด้วย") กฎแจ้งเตือน + ทะเบียนฟอร์ม/ประวัติ Rev (ทุกแถว · โลโก้ = ค่าเริ่มต้น)
  --   ทะเบียนกลางอื่น (KPI · หน่วยนับ · ตำแหน่ง · แม่แบบ workflow · ค่าตั้งทุกไซต์) = ล้าง
  insert into blank_keep values ('public.notification_settings'), ('public.audit_log_retention'),
    ('public.companies'), ('public.cost_centers'),
    ('public.notification_rules'), ('public.doc_forms'), ('public.doc_form_revisions');
end $$;
-- บัญชี super ที่เก็บไว้ (ทาง ข · ฐาน Main เท่านั้น): สำเนาแถว + จำนวนที่ต้องเหลือหลังล้าง
create temp table blank_super (id uuid primary key) on commit drop;
create temp table blank_expect (tname text primary key, ord int, id_col text, n bigint) on commit drop;
create temp table blank_grp_clear (tname text primary key) on commit drop;
insert into blank_grp_clear values
  ('grp.super_users'), ('grp.site_admins'), ('grp.admin_log'), ('grp.profile_home'),
  ('grp.overview_nodes'), ('grp.storage_object_plant'), ('grp.template_log');
-- ผังชั้นบนที่เก็บในโหมดกรุ๊ป
create temp table blank_upper (kind text primary key) on commit drop;
insert into blank_upper values ('company_group'), ('spg'), ('company'), ('plant');

-- ตารางที่จะล้าง (ทั้งตาราง) — ใช้ทั้งขั้นล้างและขั้นตรวจ
create temp view blank_targets as
  select c.oid, n.nspname || '.' || c.relname as tname, format('%I.%I', n.nspname, c.relname) as q
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.relkind in ('r', 'p') and not c.relispartition
     and (   (n.nspname = 'public' and not (to_regnamespace('grp') is not null and c.relname = 'org_nodes'))
          or (n.nspname = 'archive' and not (to_regnamespace('grp') is not null and c.relname like 'grp\_%'))
          or (n.nspname = 'auth' and c.relname <> 'schema_migrations')
          or (n.nspname = 'storage' and c.relname = 'objects')
          or (n.nspname = 'grp' and n.nspname || '.' || c.relname in (select tname from blank_grp_clear)))
     and n.nspname || '.' || c.relname not in (select tname from blank_keep)
     and n.nspname || '.' || c.relname not in (select tname from blank_cfg);

do $$
declare
  db text := current_database();
  grp_on boolean := to_regnamespace('grp') is not null;
  nodes oid := to_regclass('public.org_nodes');
  r record;
  clear_oid oid[];
  trunc_oid oid[];
  moved oid[];
  trunc text[];
  del text[];
  n bigint;
  t text;
  cols text;
  confirm text := coalesce(current_setting('blank.confirm', true), '');
  in_place boolean := db = 'thai_summit_esm';   -- 22/12: ฐาน DR รวมเข้า thai_summit_esm แล้ว ⇒ ฐาน INET ที่ใช้อยู่มีฐานเดียว
begin
  if db in ('postgres', 'template0', 'template1') then
    raise exception 'ฐาน % เป็นฐานระบบ (ชื่อเดียวกับฐานของ Supabase เดิม) — หยุด ไม่ทำอะไร', db;
  end if;
  if db = 'thai_summit_2' then
    raise exception 'ฐาน thai_summit_2 = สำเนา DR เก่าที่เก็บไว้เป็นทางถอยของการรวมฐาน (22/12) — ห้ามล้าง · ล้างที่ thai_summit_esm ที่เดียว';
  end if;
  if in_place and confirm <> 'CLEAR_TSAT4_ON_INET' then
    raise exception 'ฐาน % คือฐาน INET ที่ใช้อยู่ — จะล้างต้องส่ง -v confirm=CLEAR_TSAT4_ON_INET · หยุด ไม่ทำอะไร', db;
  end if;
  if not in_place and confirm <> 'CLEAR_PLANT_DATA' then
    raise exception 'ฐานใหม่ (%) ต้องส่ง -v confirm=CLEAR_PLANT_DATA — หยุด ไม่ทำอะไร', db;
  end if;
  if in_place and (to_regclass('grp.shared_tables') is null or to_regclass('grp.config_tables') is null) then
    raise exception 'ฐาน % ยังไม่ได้ลงชุดกรุ๊ป (Job 8) — ล้างตอนนี้ทะเบียนกลางหายด้วย · หยุด', db;
  end if;
  if not (select rolsuper from pg_roles where rolname = current_user) then
    raise exception 'ต้องใช้ superuser';
  end if;
  if grp_on and nodes is null and to_regclass('public.profiles') is not null then
    raise exception 'ฐาน Main มี schema grp แต่ไม่มี public.org_nodes — หยุด';
  end if;
  raise notice 'โหมด: %', case when grp_on then 'กรุ๊ป (เก็บผังชั้นบน + ตั้งค่า grp)' else 'โรงงานเดียว (แบบเดิม)' end;

  set local lock_timeout = '30s';
  -- trigger (audit · ด่านแก้ข้อมูล) + FK ไม่ทำงานระหว่างล้าง — ไม่ให้ audit_log งอกจากการลบ (FK ตรวจเองท้ายไฟล์)
  set local session_replication_role = replica;

  -- 0) สำเนาบัญชี super ไว้ใส่คืน (ทาง ข · Main)
  if in_place and nodes is not null then
    insert into blank_super
    select s.profile_id from grp.super_users s
      join public.profiles p on p.id = s.profile_id join auth.users u on u.id = s.profile_id;
    get diagnostics n = row_count;
    if n = 0 then
      raise exception 'ยังไม่มี super user — ล้างแล้วจะไม่มีใครเข้าระบบได้ · รัน Job 8 พร้อม SUPER_EMAIL ก่อน';
    end if;
    -- จดโรงงานบ้านไว้ (โหนดชั้นล่างที่ผูกอยู่กำลังจะถูกลบ)
    insert into grp.profile_home (profile_id, plant_node_id, note)
    select p.id, coalesce(p.plant_node_id, grp.legacy_plant()), 'super user · จดตอนล้างข้อมูลโรงงาน'
      from public.profiles p where p.id in (select id from blank_super)
    on conflict (profile_id) do nothing;
    insert into blank_expect (tname, ord, id_col) values
      ('auth.users', 1, 'id'), ('auth.identities', 2, 'user_id'), ('public.profiles', 3, 'id'),
      ('grp.super_users', 4, 'profile_id'), ('grp.profile_home', 5, 'profile_id');
    for r in select * from blank_expect order by ord loop
      execute format('create temp table %I on commit drop as select x.* from %s x where x.%I in (select id from blank_super)',
                     'blank_save_' || r.ord, r.tname, r.id_col);
      get diagnostics n = row_count;
      execute 'update blank_expect set n = $1 where tname = $2' using n, r.tname;
    end loop;
    -- โปรไฟล์: ค่าที่ชี้ของโรงงานเดิม (พนักงาน · ไลน์ · โหนดชั้นล่าง) = ว่าง · ข้อความขอบเขต/รูปของโรงงานเดิม = ว่าง
    for r in
      select a.attname as col, a.attnotnull as notnull, c.confrelid as ref
        from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
       where c.contype = 'f' and c.conrelid = 'public.profiles'::regclass
         and c.confrelid not in ('auth.users'::regclass, 'public.profiles'::regclass)
         and (c.confrelid = nodes or c.confrelid in (select oid from blank_targets))
    loop
      if r.notnull then raise exception 'profiles.% (not null) ชี้ตารางที่จะถูกล้าง — หยุด ให้คนตัดสินก่อน', r.col; end if;
      if r.ref = nodes then
        execute format('update blank_save_3 s set %I = null where not exists (select 1 from public.org_nodes o join blank_upper b on b.kind = o.kind where o.id = s.%I)', r.col, r.col);
      else
        execute format('update blank_save_3 set %I = null', r.col);
      end if;
    end loop;
    for r in
      select a.attname as col, a.attnotnull as notnull, a.atttypid::regtype::text as ty from pg_attribute a
       where a.attrelid = 'public.profiles'::regclass and not a.attisdropped
         and a.attname in ('section', 'team', 'sections', 'mtn_teams', 'resp_cost_centers', 'signature_url', 'avatar_url')
    loop
      execute format('update blank_save_3 set %I = %s', r.col,
        case when r.notnull and r.ty like '%[]' then quote_literal('{}') when r.notnull then quote_literal('') else 'null' end);
    end loop;
    -- 22/12 (user "ปรับเป็น admin ระบบที่คุมได้ทุกอย่าง"): super = role admin + ใบผ่านข้ามหน่วย (all_units) ด้วย
    --   ไม่พึ่งค่าที่สำเนามาจาก Supabase · ตัวคุมทั้งเครือจริง = grp.super_users (ลงโดย Job 8 SUPER_EMAIL)
    for r in
      select a.attname as col from pg_attribute a
       where a.attrelid = 'public.profiles'::regclass and not a.attisdropped and a.attname in ('role', 'all_units')
    loop
      execute format('update blank_save_3 set %I = %s', r.col, case r.col when 'role' then quote_literal('admin') else 'true' end);
    end loop;
    raise notice 'เก็บบัญชี super % คน (role admin + ข้ามหน่วยได้)', (select count(*) from blank_super);
  end if;

  -- 1) รายชื่อตารางที่จะล้าง
  select coalesce(array_agg(oid), '{}') into clear_oid from blank_targets;

  -- 2) ตารางที่ยังมีแถวเหลือ (ตารางที่เก็บ · grp ที่เก็บ · org_nodes ชั้นบน): คอลัมน์ FK ที่ชี้ไปตารางที่ถูกล้าง → null
  --    (nullable เท่านั้น · not null = หยุดให้คนตัดสิน)
  for r in
    select c.conrelid::regclass::text as tbl, a.attname as col, a.attnotnull as notnull, c.confrelid::regclass::text as ref
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
      join pg_class cl on cl.oid = c.conrelid join pg_namespace ns on ns.oid = cl.relnamespace
     where c.contype = 'f' and c.conparentid = 0
       and c.confrelid = any (clear_oid)
       and (   ns.nspname || '.' || cl.relname in (select tname from blank_keep)
            or ns.nspname || '.' || cl.relname in (select tname from blank_cfg)
            or (grp_on and ns.nspname = 'grp' and c.conrelid <> all (clear_oid))
            or (grp_on and c.conrelid = nodes))
  loop
    if r.notnull then
      raise exception '%.% (not null) ชี้ไป % ที่จะถูกล้าง — หยุด ให้คนตัดสินก่อน', r.tbl, r.col, r.ref;
    end if;
    execute format('update %s set %I = null where %I is not null', r.tbl, r.col, r.col);
    get diagnostics n = row_count;
    raise notice 'เก็บ % · ล้างคอลัมน์ % ที่ชี้ % (% แถว)', r.tbl, r.col, r.ref, n;
  end loop;

  -- 3) แยก TRUNCATE / DELETE · TRUNCATE ได้เฉพาะตารางที่ทุกตารางที่ชี้มา (FK) อยู่ในชุด TRUNCATE เดียวกัน
  --    ตารางที่ถูกชี้จากตารางนอกชุด (ตารางที่เก็บ · ตารางที่ต้อง DELETE · schema อื่น) = DELETE · วนจนนิ่ง
  --    (เช่น wf_defs → profiles ทำให้ profiles = DELETE แล้ว profiles → employees/org_nodes ก็ต้อง DELETE ตาม)
  trunc_oid := clear_oid;
  loop
    select coalesce(array_agg(distinct f.confrelid), '{}') into moved
      from pg_constraint f
     where f.contype = 'f' and f.conparentid = 0
       and f.confrelid = any (trunc_oid)
       and f.conrelid <> all (trunc_oid);
    exit when cardinality(moved) = 0;
    trunc_oid := array(select unnest(trunc_oid) except select unnest(moved));
  end loop;
  trunc := array(select format('%s', o::regclass) from unnest(trunc_oid) o order by 1);
  del := array(select format('%s', o::regclass) from unnest(clear_oid) o where o <> all (trunc_oid) order by 1);

  -- ตารางนอกชุดล้างและนอกชุดเก็บ ที่ชี้มาตารางที่ถูกล้าง = แจ้งไว้ (ไม่แก้ตารางที่ไม่ได้อยู่ในรายการ)
  for r in
    select distinct f.conrelid::regclass::text as tbl, f.confrelid::regclass::text as ref
      from pg_constraint f
      join pg_class cl on cl.oid = f.conrelid join pg_namespace ns on ns.oid = cl.relnamespace
     where f.contype = 'f' and f.conparentid = 0
       and f.confrelid = any (clear_oid)
       and f.conrelid <> all (clear_oid)
       and ns.nspname || '.' || cl.relname not in (select tname from blank_keep)
       and ns.nspname || '.' || cl.relname not in (select tname from blank_cfg)
       and not (grp_on and (ns.nspname = 'grp' or f.conrelid = nodes))
  loop
    raise notice '⚠️ % (นอกรายการ ไม่แตะ) ชี้ไป % ที่ถูกล้าง', r.tbl, r.ref;
  end loop;

  if cardinality(trunc) > 0 then
    execute 'truncate table ' || array_to_string(trunc, ', ') || ' restart identity';
  end if;
  foreach t in array del loop
    execute 'delete from ' || t;
  end loop;
  for t in select tname from blank_cfg loop
    execute 'delete from ' || t || ' where scope_node_id is not null';
    get diagnostics n = row_count;
    raise notice 'ค่าตั้ง %: ล้างแถวของไซต์ % แถว · เก็บค่ากรุ๊ป', t, n;
  end loop;
  -- ทะเบียนฟอร์มที่เก็บ: ไฟล์โลโก้ถูกล้างไปกับ storage ⇒ ใช้โลโก้ค่าเริ่มต้น (logo_url ว่าง) แทนรูปเสีย
  if grp_on and to_regclass('public.doc_forms') is not null and exists (select 1 from pg_attribute a
       where a.attrelid = 'public.doc_forms'::regclass and a.attname = 'logo_url' and not a.attisdropped) then
    update public.doc_forms set logo_url = null where logo_url is not null;
    get diagnostics n = row_count;
    raise notice 'ทะเบียนฟอร์ม: ล้างลิงก์โลโก้ % แถว (ไฟล์ถูกล้าง · ใช้โลโก้ค่าเริ่มต้น)', n;
  end if;
  if grp_on and nodes is not null then
    -- ผังชั้นล่าง (ส่วนงาน/แผนก/ไลน์/ทีม) ของโรงงานเดิม = ล้าง · ผังชั้นบนเก็บไว้ให้ทุกบริษัทใช้
    delete from public.org_nodes o where o.kind is null or o.kind not in (select kind from blank_upper);
    get diagnostics n = row_count;
    raise notice 'org_nodes: ล้างผังชั้นล่าง % โหนด · เก็บชั้นบน % โหนด', n, (select count(*) from public.org_nodes);
  end if;
  -- ใส่บัญชี super คืน (ข้ามคอลัมน์ generated เช่น auth.users.confirmed_at)
  for r in select * from blank_expect order by ord loop
    select string_agg(format('%I', a.attname), ', ' order by a.attnum) into cols from pg_attribute a
     where a.attrelid = r.tname::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
    execute format('insert into %s (%s) overriding system value select %s from %I', r.tname, cols, cols, 'blank_save_' || r.ord);
  end loop;
  set local session_replication_role = origin;

  raise notice 'ล้าง % ตาราง (truncate % · delete %) · เก็บ % ตาราง%',
    cardinality(trunc) + cardinality(del), cardinality(trunc), cardinality(del), (select count(*) from blank_keep),
    case when grp_on then ' + grp ตั้งค่า + org_nodes ชั้นบน (ถ้ามี)' else '' end;
end $$;

-- ตรวจ: ตารางที่ล้างต้องว่างทุกตัว (นับจริง ไม่ใช่สถิติ) · โหมดกรุ๊ป: org_nodes เหลือแต่ชั้นบน และไม่มีแถวไหนชี้โหนดที่หายไป
do $$
declare
  nodes oid := to_regclass('public.org_nodes');
  grp_on boolean := to_regnamespace('grp') is not null and to_regclass('public.org_nodes') is not null;
  r record; n bigint; bad int := 0;
begin
  for r in select t.tname, t.q, coalesce(e.n, 0) as want from blank_targets t left join blank_expect e using (tname) loop
    execute 'select count(*) from ' || r.q into n;
    if n <> r.want then
      raise warning '❌ % เหลือ % แถว (ต้อง %)', r.tname, n, r.want; bad := bad + 1;
    elsif r.want > 0 then
      raise notice '✅ บัญชี super ใน % = % แถว', r.tname, n;
    end if;
  end loop;
  for r in select tname from blank_cfg loop
    execute 'select count(*) from ' || r.tname || ' where scope_node_id is not null' into n;
    if n > 0 then raise warning '❌ % ยังมีค่าของไซต์ % แถว', r.tname, n; bad := bad + 1; end if;
  end loop;
  for r in select tname from blank_keep loop
    if to_regclass(r.tname) is not null then
      execute 'select count(*) from ' || r.tname into n;
      raise notice '✅ เก็บ % = % แถว', r.tname, n;
    end if;
  end loop;
  if grp_on then
    select count(*) into n from public.org_nodes o where o.kind is null or o.kind not in (select kind from blank_upper);
    if n > 0 then raise warning '❌ org_nodes ยังมีผังชั้นล่าง % โหนด', n; bad := bad + 1; end if;
    select count(*) into n from public.org_nodes;
    raise notice '✅ org_nodes ชั้นบน = % โหนด', n;
  end if;
  -- แถวที่เหลือ ห้ามชี้แถวที่ถูกลบ (FK ถูกปิดระหว่างล้าง ⇒ ตรวจเองทุก FK ที่ชี้ตารางที่ล้าง/ผัง)
  for r in
    select f.conrelid::regclass::text as tbl, f.confrelid::regclass::text as ref, f.conname,
           (select string_agg(format('x.%I is not null', a.attname), ' and ') from unnest(f.conkey) k(att)
              join pg_attribute a on a.attrelid = f.conrelid and a.attnum = k.att) as filled,
           (select string_agg(format('o.%I = x.%I', b.attname, a.attname), ' and ') from unnest(f.conkey, f.confkey) k(att, ratt)
              join pg_attribute a on a.attrelid = f.conrelid and a.attnum = k.att
              join pg_attribute b on b.attrelid = f.confrelid and b.attnum = k.ratt) as cond
      from pg_constraint f
     where f.contype = 'f' and f.conparentid = 0
       and (f.confrelid = nodes or f.confrelid in (select oid from blank_targets))
  loop
    execute format('select count(*) from %s x where %s and not exists (select 1 from %s o where %s)', r.tbl, r.filled, r.ref, r.cond) into n;
    if n > 0 then raise warning '❌ % (%) ชี้ % ที่ถูกลบ % แถว', r.tbl, r.conname, r.ref, n; bad := bad + 1; end if;
  end loop;
  if bad > 0 then raise exception 'ล้างไม่หมด/ข้อมูลค้าง % จุด — ยกเลิกทั้งหมด (rollback)', bad; end if;
  raise notice '✅ ตารางที่ล้างว่างทุกตัว';
end $$;

\if :blank_apply
commit;
\echo '✅ ล้างจริงแล้ว (mode=apply)'
\else
rollback;
\echo '🔎 ซ้อมอย่างเดียว — คืนข้อมูลทั้งหมดแล้ว ไม่มีอะไรเปลี่ยน (ล้างจริง = mode=apply)'
\endif
