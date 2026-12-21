-- ══ ฐานเปล่าสำหรับโรงงานที่จะลองใช้ ESM บน INET (2026-12-16 · คำสั่ง user) ══════════════════════
-- user: "แยกเป็นถาดบ้างเลย แบบว่าเหมือนเป็นโปรแกรมเปล่า ๆ ไม่มีข้อมูลอะไรเลย … ให้ยูสเซอร์ที่เขาจะลองใช้
--        ไปลองสร้างข้อมูลเอง" + "เก็บไว้ ล้างแค่ข้อมูลโรงงาน" (เก็บตารางตั้งค่าระบบ)
--
-- รันบน "ฐานใหม่" ที่ INET copy มาจาก thai_summit_esm / thai_summit_2 เท่านั้น (ฐานสำเนาเดิมไม่แตะ)
--   psql -X -v ON_ERROR_STOP=1 -v confirm=CLEAR_PLANT_DATA -d <ฐานใหม่> -f 10_blank_plant.sql
-- 🔴 ด่าน: ชื่อฐานเดิม (thai_summit_esm · thai_summit_2 · postgres) = หยุด · ไม่ส่ง confirm = หยุด
-- 🔴 ต้องใช้ superuser (session_replication_role) · รันซ้ำได้ (ฐานที่ล้างแล้วล้างซ้ำได้ผลเดิม)
--
-- เก็บ (ตั้งค่าระบบ · ไม่ใช่ข้อมูลโรงงาน): สิทธิ์ · เมนู · กฎแจ้งเตือน · แม่แบบ workflow · ทะเบียนฟอร์ม
--   คอลัมน์ในตารางที่เก็บ ที่ชี้ไปตารางที่ถูกล้าง (เช่น created_by → profiles) = ตั้งเป็น null
-- ล้าง: ทุกตารางที่เหลือใน public + archive (master data · ข้อมูลผลิต · ประวัติ · audit) ·
--   auth ทั้งหมด (บัญชีผู้ใช้) ยกเว้นตารางประวัติ migration ของ GoTrue · storage.objects (ไฟล์) — bucket เก็บไว้
--
-- ฐานที่มีชุดกรุ๊ป (schema grp · ระบบกลางทุกบริษัทในเครือ · user 16/12 17:40 "ให้ล้าง Data เราออกก่อน
--   เพื่อที่จะให้ทุกบริษัทไปลองใช้"): เพิ่มกฎ 3 ข้อ (ฐานไม่มี grp = ทำแบบเดิมทุกอย่าง)
--   ① org_nodes เก็บเฉพาะผังชั้นบน (company_group · spg · company · plant) · ส่วนงาน/แผนก/ไลน์/ทีม = ล้าง
--   ② grp ที่ผูกคน/ประวัติ = ล้าง: super_users · site_admins · admin_log · profile_home · overview_nodes ·
--      storage_object_plant (ไฟล์ถูกล้าง) · template_log · ตาราง grp อื่น (ตั้งค่า/แม่แบบ/สวิตช์โมดูล) = เก็บ
--   ③ archive.grp_* (สำรองของชุดกรุ๊ปไว้ย้อนกลับ) = เก็บ
--   บัญชีแรก (super) สร้างหลังล้างด้วย Job แยก (เฟส B) — สคริปต์นี้ไม่สร้างบัญชี
\set ON_ERROR_STOP on

select set_config('blank.confirm', :'confirm', false);

begin;

-- รายการกลางใช้ร่วมกันระหว่างขั้นล้างกับขั้นตรวจ (อยู่แค่ในทรานแซกชันนี้)
create temp table blank_keep (tname text primary key) on commit drop;
insert into blank_keep values
  ('public.role_permissions'), ('public.permission_catalog'), ('public.nav_groups'),
  ('public.notification_rules'), ('public.wf_defs'), ('public.wf_versions'),
  ('public.doc_forms'), ('public.doc_form_revisions');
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
     and n.nspname || '.' || c.relname not in (select tname from blank_keep);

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
begin
  if current_setting('blank.confirm', true) is distinct from 'CLEAR_PLANT_DATA' then
    raise exception 'ไม่ได้ส่ง -v confirm=CLEAR_PLANT_DATA — หยุด ไม่ทำอะไร';
  end if;
  if db in ('thai_summit_esm', 'thai_summit_2', 'postgres', 'template0', 'template1') then
    raise exception 'ฐาน % เป็นฐานสำเนาเดิม/ฐานระบบ — หยุด ไม่ทำอะไร (ต้องรันบนฐานใหม่เท่านั้น)', db;
  end if;
  if not (select rolsuper from pg_roles where rolname = current_user) then
    raise exception 'ต้องใช้ superuser';
  end if;
  if grp_on and nodes is null then
    raise exception 'มี schema grp แต่ไม่มี public.org_nodes — หยุด';
  end if;
  raise notice 'โหมด: %', case when grp_on then 'กรุ๊ป (เก็บผังชั้นบน + ตั้งค่า grp)' else 'โรงงานเดียว (แบบเดิม)' end;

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
       and not (grp_on and (ns.nspname = 'grp' or f.conrelid = nodes))
  loop
    raise notice '⚠️ % (นอกรายการ ไม่แตะ) ชี้ไป % ที่ถูกล้าง', r.tbl, r.ref;
  end loop;

  -- trigger (audit ฯลฯ) + FK ไม่ทำงานระหว่างล้าง — ไม่ให้ audit_log งอกจากการลบ
  set local session_replication_role = replica;
  if cardinality(trunc) > 0 then
    execute 'truncate table ' || array_to_string(trunc, ', ') || ' restart identity';
  end if;
  foreach t in array del loop
    execute 'delete from ' || t;
  end loop;
  if grp_on then
    -- ผังชั้นล่าง (ส่วนงาน/แผนก/ไลน์/ทีม) ของโรงงานเดิม = ล้าง · ผังชั้นบนเก็บไว้ให้ทุกบริษัทใช้
    delete from public.org_nodes o where o.kind is null or o.kind not in (select kind from blank_upper);
    get diagnostics n = row_count;
    raise notice 'org_nodes: ล้างผังชั้นล่าง % โหนด · เก็บชั้นบน % โหนด', n, (select count(*) from public.org_nodes);
  end if;
  set local session_replication_role = origin;

  raise notice 'ล้าง % ตาราง (truncate % · delete %) · เก็บ % ตาราง%',
    cardinality(trunc) + cardinality(del), cardinality(trunc), cardinality(del), (select count(*) from blank_keep),
    case when grp_on then ' + grp ตั้งค่า + org_nodes ชั้นบน' else '' end;
end $$;

-- ตรวจ: ตารางที่ล้างต้องว่างทุกตัว (นับจริง ไม่ใช่สถิติ) · โหมดกรุ๊ป: org_nodes เหลือแต่ชั้นบน และไม่มีแถวไหนชี้โหนดที่หายไป
do $$
declare
  grp_on boolean := to_regnamespace('grp') is not null;
  r record; n bigint; bad int := 0;
  cond text;
begin
  for r in select tname, q from blank_targets loop
    execute 'select count(*) from ' || r.q into n;
    if n > 0 then
      raise warning '❌ % ยังเหลือ % แถว', r.tname, n; bad := bad + 1;
    end if;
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
    -- ตารางที่ยังมีแถว ห้ามชี้โหนดที่ถูกลบ (FK ถูกปิดระหว่างล้าง ⇒ ตรวจเอง)
    for r in
      select f.conrelid::regclass::text as tbl, f.conname,
             (select string_agg(format('%I', a.attname), ',' order by k.i)
                from unnest(f.conkey) with ordinality k(att, i)
                join pg_attribute a on a.attrelid = f.conrelid and a.attnum = k.att) as cols
        from pg_constraint f
       where f.contype = 'f' and f.conparentid = 0
         and f.confrelid = 'public.org_nodes'::regclass
         and cardinality(f.conkey) = 1
    loop
      execute format('select count(*) from %s x where x.%s is not null and not exists (select 1 from public.org_nodes o where o.id = x.%s)',
                     r.tbl, r.cols, r.cols) into n;
      if n > 0 then raise warning '❌ % (%) ชี้โหนดที่ถูกลบ % แถว', r.tbl, r.conname, n; bad := bad + 1; end if;
    end loop;
    select count(*) into n from public.org_nodes;
    raise notice '✅ org_nodes ชั้นบน = % โหนด', n;
  end if;
  if bad > 0 then raise exception 'ล้างไม่หมด/ข้อมูลค้าง % จุด — ยกเลิกทั้งหมด (rollback)', bad; end if;
  raise notice '✅ ตารางที่ล้างว่างทุกตัว';
end $$;

commit;
