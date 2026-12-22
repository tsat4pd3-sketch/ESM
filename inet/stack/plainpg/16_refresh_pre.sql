-- ══ นำสำเนาใหม่จาก Supabase กลับเข้าฐาน INET — ขั้นก่อน restore (22/12/2026 · คำสั่ง user "เอาแบบดึงสำเนาใหม่ทั้งชุด") ══
-- เรียกโดย 16_refresh_run.sh เท่านั้น (อยู่ในทรานแซกชันเดียวกับ restore ทั้งก้อน · ล้มตรงไหน = คืนทั้งหมด)
-- ทำ: ① ด่าน ② จดของนอก public/archive ที่ผูกกับ public/archive (trigger · policy · extension ใน public · กุญแจ push ของ INET)
--     ③ ลบ schema public + archive ทั้งก้อน แล้วสร้างใหม่ว่าง ④ ตรวจว่าการลบไม่พาของอื่นหายไปนอกจากที่จดไว้
-- 🔴 ไม่ drop ฐาน (pg_net + งาน cron ของ INET ผูกชื่อฐาน) · auth/storage/realtime/net/cron = ไม่แตะ
-- 📄 docs/modules/inet-migration.md §17
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if not (select rolsuper from pg_roles where rolname = current_user) then
    raise exception 'ต้องใช้ superuser (Secret esm-db-admin)';
  end if;
  if to_regnamespace('grp') is not null then
    raise exception 'ฐาน % มีระบบกรุ๊ป (Job 8) แล้ว — ถอย Job 8 (ACTION=rollback) ก่อน แล้วค่อยนำสำเนาใหม่กลับ', current_database();
  end if;
end $$;

set local lock_timeout = '60s';
-- ชื่อทุกตัวที่จดไว้ต้องเต็ม (schema.name) — ตอน restore เสร็จ search_path ว่าง
set local search_path = pg_catalog;

-- ② จดของ
create temp table _rf_ext on commit drop as
  select e.extname from pg_extension e where e.extnamespace = 'public'::regnamespace;

create temp table _rf_trg on commit drop as
  select format('%I.%I', n.nspname, c.relname) as tbl, t.tgname, pg_get_triggerdef(t.oid) as def
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
    join pg_proc p on p.oid = t.tgfoid join pg_namespace pn on pn.oid = p.pronamespace
   where not t.tgisinternal and n.nspname not in ('public', 'archive') and pn.nspname in ('public', 'archive');

-- policy นอก public/archive ที่อ้างของใน public/archive (storage = 03_storage_* ใส่คืนทั้งชุด · ไม่จดซ้ำ)
create temp table _rf_pol on commit drop as
  select format('%I.%I', p.schemaname, p.tablename) as tbl, p.policyname,
         format('create policy %I on %I.%I as %s for %s to %s%s%s', p.policyname, p.schemaname, p.tablename,
                p.permissive, p.cmd,
                (select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ') from unnest(p.roles) r),
                case when p.qual is not null then ' using (' || p.qual || ')' else '' end,
                case when p.with_check is not null then ' with check (' || p.with_check || ')' else '' end) as def
    from pg_policy po
    join pg_class c on c.oid = po.polrelid join pg_namespace n on n.oid = c.relnamespace
    join pg_policies p on p.schemaname = n.nspname and p.tablename = c.relname and p.policyname = po.polname
   where n.nspname not in ('public', 'archive', 'storage')
     and exists (select 1 from pg_depend d
                  where d.classid = 'pg_policy'::regclass and d.objid = po.oid
                    and ((d.refclassid = 'pg_class'::regclass and d.refobjid in
                           (select oid from pg_class where relnamespace in ('public'::regnamespace, 'archive'::regnamespace)))
                      or (d.refclassid = 'pg_proc'::regclass and d.refobjid in
                           (select oid from pg_proc where pronamespace in ('public'::regnamespace, 'archive'::regnamespace)))));

-- กุญแจ push ของ INET (Job 9 หมุนแล้ว) — สำเนาจาก Supabase มีกุญแจลับของระบบจริง ห้ามค้างหลังจบทรานแซกชัน
create temp table _rf_vapid (pub text, priv text) on commit drop;
create temp table _rf_pushlog (at timestamptz, old_pub_sha256 text, new_pub_sha256 text, subs_deleted int, forced boolean) on commit drop;
do $$
begin
  if current_database() <> 'thai_summit_esm' then return; end if;
  if to_regclass('public.notification_settings') is not null
     and (select count(*) from pg_attribute where attrelid = 'public.notification_settings'::regclass
           and attname in ('vapid_public_key', 'vapid_private_key') and not attisdropped) = 2 then
    insert into _rf_vapid
    select vapid_public_key, vapid_private_key from public.notification_settings
     where vapid_public_key is not null and vapid_private_key is not null limit 1;
  end if;
  if to_regclass('archive.grp_push_reset_log') is not null then
    insert into _rf_pushlog select at, old_pub_sha256, new_pub_sha256, subs_deleted, forced from archive.grp_push_reset_log;
  end if;
end $$;

-- ④ ภาพก่อนลบ: ของทุกชิ้นนอก public/archive (ใช้เทียบว่าการลบพาอะไรหายไปบ้าง)
create temp table _rf_before on commit drop as
  select 'rel' as k, format('%I.%I', n.nspname, c.relname) as id from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname not in ('public', 'archive', 'pg_catalog', 'information_schema', 'pg_toast') and n.nspname not like 'pg_temp%' and n.nspname not like 'pg_toast_temp%'
  union all
  select 'fn', format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname not in ('public', 'archive', 'pg_catalog', 'information_schema')
  union all
  select 'trg', format('%I.%I · %s', n.nspname, c.relname, t.tgname) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
   where not t.tgisinternal and n.nspname not in ('public', 'archive')
  union all
  select 'pol', format('%I.%I · %s', n.nspname, c.relname, po.polname) from pg_policy po join pg_class c on c.oid = po.polrelid join pg_namespace n on n.oid = c.relnamespace
   where n.nspname not in ('public', 'archive')
  union all
  select 'ext', e.extname from pg_extension e;

-- ③ ลบแล้วสร้างใหม่
drop schema archive cascade;
drop schema public cascade;
create schema public;
alter schema public owner to pg_database_owner;
create schema archive;
grant usage on schema public to anon, authenticated, service_role;
do $$
declare r record;
begin
  for r in select extname from _rf_ext loop
    execute format('create extension if not exists %I with schema public', r.extname);
  end loop;
end $$;

-- ④ ของที่หายไปกับการลบ ต้องเป็นของที่จดไว้/ใส่คืนได้เท่านั้น — อย่างอื่น = หยุดทั้งก้อน (ไม่ทิ้งของเงียบๆ)
do $$
declare
  lost text[];
begin
  select array_agg(b.k || ' ' || b.id order by b.k, b.id) into lost
    from _rf_before b
   where not exists (
           select 1 from (
             select 'rel' as k, format('%I.%I', n.nspname, c.relname) as id from pg_class c join pg_namespace n on n.oid = c.relnamespace
             union all select 'fn', format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             union all select 'trg', format('%I.%I · %s', n.nspname, c.relname, t.tgname) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where not t.tgisinternal
             union all select 'pol', format('%I.%I · %s', n.nspname, c.relname, po.polname) from pg_policy po join pg_class c on c.oid = po.polrelid join pg_namespace n on n.oid = c.relnamespace
             union all select 'ext', e.extname from pg_extension e
           ) a where a.k = b.k and a.id = b.id)
     and not (b.k = 'trg' and b.id in (select tbl || ' · ' || tgname from _rf_trg))
     and not (b.k = 'pol' and (b.id in (select tbl || ' · ' || policyname from _rf_pol) or b.id like 'storage.%'))
     and not (b.k = 'ext' and b.id in (select extname from _rf_ext));
  if lost is not null then
    raise exception 'ลบ public/archive แล้วของนอก schema หายไปด้วย % ชิ้น (ไม่มีทางใส่คืน) — หยุดทั้งก้อน: %',
      cardinality(lost), array_to_string(lost[1:30], ' · ');
  end if;
  raise notice 'ลบ public/archive แล้ว · จด trigger % · policy % · extension % ไว้ใส่คืน',
    (select count(*) from _rf_trg), (select count(*) from _rf_pol), (select count(*) from _rf_ext);
end $$;
