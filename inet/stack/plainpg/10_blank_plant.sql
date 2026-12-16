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
\set ON_ERROR_STOP on

select set_config('blank.confirm', :'confirm', false);

begin;

do $$
declare
  keep text[] := array[
    'public.role_permissions', 'public.permission_catalog', 'public.nav_groups',
    'public.notification_rules', 'public.wf_defs', 'public.wf_versions',
    'public.doc_forms', 'public.doc_form_revisions'];
  db text := current_database();
  r record;
  clear_oid oid[] := '{}';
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

  -- 1) ตารางที่เก็บ: คอลัมน์ FK ที่ชี้ไปตารางที่จะถูกล้าง → null (ทั้ง nullable เท่านั้น · not null = หยุดให้คนตัดสิน)
  for r in
    select c.conrelid::regclass::text as tbl, a.attname as col, a.attnotnull as notnull, c.confrelid::regclass::text as ref
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
     where c.contype = 'f'
       and (select n.nspname || '.' || cl.relname from pg_class cl join pg_namespace n on n.oid = cl.relnamespace where cl.oid = c.conrelid) = any (keep)
       and (select n.nspname || '.' || cl.relname from pg_class cl join pg_namespace n on n.oid = cl.relnamespace where cl.oid = c.confrelid) <> all (keep)
  loop
    if r.notnull then
      raise exception '%.% (not null) ชี้ไป % ที่จะถูกล้าง — หยุด ให้คนตัดสินก่อน', r.tbl, r.col, r.ref;
    end if;
    execute format('update %s set %I = null where %I is not null', r.tbl, r.col, r.col);
    get diagnostics n = row_count;
    raise notice 'เก็บ % · ล้างคอลัมน์ % ที่ชี้ % (% แถว)', r.tbl, r.col, r.ref, n;
  end loop;

  -- 2) รายชื่อตารางที่จะล้าง
  for r in
    select c.oid
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p')
       and not c.relispartition
       and (n.nspname in ('public', 'archive')
            or (n.nspname = 'auth' and c.relname <> 'schema_migrations')
            or (n.nspname = 'storage' and c.relname = 'objects'))
       and n.nspname || '.' || c.relname <> all (keep)
  loop
    clear_oid := clear_oid || r.oid;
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
     where f.contype = 'f' and f.conparentid = 0
       and f.confrelid = any (clear_oid)
       and f.conrelid <> all (clear_oid)
       and (select n.nspname || '.' || cl.relname from pg_class cl join pg_namespace n on n.oid = cl.relnamespace where cl.oid = f.conrelid) <> all (keep)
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
  set local session_replication_role = origin;

  raise notice 'ล้าง % ตาราง (truncate % · delete %) · เก็บ % ตาราง',
    cardinality(trunc) + cardinality(del), cardinality(trunc), cardinality(del), cardinality(keep);
end $$;

-- ตรวจ: ตารางที่ล้างต้องว่างทุกตัว (นับจริง ไม่ใช่สถิติ)
do $$
declare
  keep text[] := array[
    'public.role_permissions', 'public.permission_catalog', 'public.nav_groups',
    'public.notification_rules', 'public.wf_defs', 'public.wf_versions',
    'public.doc_forms', 'public.doc_form_revisions'];
  r record; n bigint; bad int := 0;
begin
  for r in
    select n.nspname || '.' || c.relname as full, format('%I.%I', n.nspname, c.relname) as q
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p') and not c.relispartition
       and (n.nspname in ('public', 'archive')
            or (n.nspname = 'auth' and c.relname <> 'schema_migrations')
            or (n.nspname = 'storage' and c.relname = 'objects'))
  loop
    execute 'select count(*) from ' || r.q into n;
    if r.full = any (keep) then
      raise notice '✅ เก็บ % = % แถว', r.full, n;
    elsif n > 0 then
      raise warning '❌ % ยังเหลือ % แถว', r.full, n; bad := bad + 1;
    end if;
  end loop;
  if bad > 0 then raise exception 'ล้างไม่หมด % ตาราง — ยกเลิกทั้งหมด (rollback)', bad; end if;
  raise notice '✅ ตารางที่ล้างว่างทุกตัว';
end $$;

commit;
