-- ══ ปิด anon บนฐาน DR ของ Supabase (Product DB · eyhclzkifitbhbljgoav) · แผนชั่วคราว 2026-12-17 ══════════
-- 🔴 ห้ามรันจนกว่าจะครบ 3 ข้อ (ลำดับเต็มใน docs/ROLLBACK_DR_CLOSE_ANON.md):
--   1. DR เชื่อ JWT ของ Main แล้ว (Third-party auth) และลองบนโปรเจกต์ทดลองผ่านแล้ว
--   2. เว็บบน Render build ใหม่ด้วย VITE_DR_USER_TOKEN=1 แล้ว และล็อกอินใช้งานหน้า DR ได้
--   3. ตั้ง secret DR_SERVICE_ROLE_KEY ครบ (edge function ฝั่ง Main + GitHub) แล้ว
-- ไฟล์นี้ดัดแปลงจาก inet/migrations/group/20261207_dr_close_anon_dr.sql (ตัวของ INET) ให้ใช้กับ Supabase ได้
-- ไม่แก้ policy สักตัว · ไม่แตะ service_role / postgres (cron) / supabase_admin (realtime)
-- ผลหลังรัน: anon key ล้วน = ไม่มีสิทธิ์ในตาราง/วิว/ฟังก์ชันของ public · คนที่ล็อกอิน (authenticated) ใช้ได้เหมือนเดิม
--
-- ⛔ ด่านกันรันพลาด: ต้องสั่ง `set local esm.dr_close_anon_confirm = 'product-db';` ในคำสั่งเดียวกัน (begin ... commit)
-- รันซ้ำได้ไม่พัง · ย้อนกลับ = 20261217_dr_close_anon_product_db_dr.rollback.sql
do $$
begin
  if coalesce(current_setting('esm.dr_close_anon_confirm', true), '') <> 'product-db' then
    raise exception 'ยังไม่ได้ยืนยัน — ต้อง set local esm.dr_close_anon_confirm = ''product-db'' ก่อน (อ่าน docs/ROLLBACK_DR_CLOSE_ANON.md)';
  end if;
  if to_regclass('public.dr_products') is null or to_regclass('public.profiles') is not null then
    raise exception 'ฐานนี้ไม่ใช่ DR (Product DB) — ไม่มี dr_products หรือมี profiles ซึ่งเป็นของ Main';
  end if;
end $$;

-- ── 1. สำรองสิทธิ์ของ anon ก่อนถอน (ครั้งแรกเท่านั้น — รันซ้ำไม่ทับของเดิม) ──
create schema if not exists archive;
create table if not exists archive.dr_anon_grants_backup (
  obj_kind text not null,            -- table / sequence / function / function_public / default_fn_schema / default_fn_global
  obj_name text not null,            -- ชื่อเต็มแบบ regclass / regprocedure
  privilege text not null,
  taken_at timestamptz not null default now(),
  primary key (obj_kind, obj_name, privilege)
);
revoke all on archive.dr_anon_grants_backup from anon, authenticated;

insert into archive.dr_anon_grants_backup (obj_kind, obj_name, privilege)
select 'table', format('%I.%I', table_schema, table_name), privilege_type
from information_schema.role_table_grants
where grantee = 'anon' and table_schema = 'public'
on conflict do nothing;

insert into archive.dr_anon_grants_backup (obj_kind, obj_name, privilege)
select 'sequence', c.oid::regclass::text, 'USAGE'
from pg_class c join pg_namespace n on n.oid = c.relnamespace
-- CASE กันตัววางแผนเรียก has_sequence_privilege กับแถวที่ไม่ใช่ sequence (เจอจริงตอนจำลอง: "pg_toast_… is not a sequence")
where n.nspname = 'public' and case when c.relkind = 'S' then has_sequence_privilege('anon', c.oid, 'USAGE') else false end
on conflict do nothing;

-- ฟังก์ชันที่ anon เรียกได้อยู่ (ทั้งที่ให้ anon ตรงๆ และที่ได้ผ่าน PUBLIC) — ชุดนี้ชุดเดียวที่จะถูกแตะในข้อ 2
insert into archive.dr_anon_grants_backup (obj_kind, obj_name, privilege)
select 'function', p.oid::regprocedure::text, 'EXECUTE'
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind in ('f','p') and has_function_privilege('anon', p.oid, 'EXECUTE')
on conflict do nothing;

-- ฟังก์ชันที่ PUBLIC เรียกได้อยู่ (acl ว่าง = ค่าตั้งต้นของ Postgres ซึ่งให้ PUBLIC · หรือมี "=X" ใน acl)
-- เก็บแยกไว้ให้ไฟล์ rollback คืน PUBLIC เฉพาะตัวที่เคยมีจริง (รีวิว Codex 2026-12-19)
insert into archive.dr_anon_grants_backup (obj_kind, obj_name, privilege)
select 'function_public', p.oid::regprocedure::text, 'EXECUTE'
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind in ('f','p')
  and (p.proacl is null
       or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE'))
on conflict do nothing;

-- ── 2. ฟังก์ชัน: แตะ "เฉพาะตัวที่ anon เรียกได้อยู่" (รีวิว Codex 2026-12-19) ──
-- ให้ authenticated/service_role ตรงๆ ก่อน แล้วค่อยถอน PUBLIC + anon
-- ตัวที่ตั้งใจปิดไว้แล้ว (เช่น fn_audit_log_sweep(int) = service_role เท่านั้น · deploy_tick() = ไม่ให้ใคร)
-- anon เรียกไม่ได้อยู่แล้ว ⇒ ไม่อยู่ในชุดนี้ ⇒ ไม่ถูกเปิดให้ authenticated
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind in ('f','p') and has_function_privilege('anon', p.oid, 'EXECUTE')
  loop
    execute format('grant execute on function %s to authenticated, service_role', r.fn);
    execute format('revoke execute on function %s from public', r.fn);
    execute format('revoke execute on function %s from anon', r.fn);
  end loop;
end $$;

-- ── 3. ตาราง / วิว / sequence ──
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- ── 4. ของที่จะสร้างในอนาคต ไม่ให้ anon อีก ──
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

-- ── 4b. ฟังก์ชันใหม่ไม่ได้ PUBLIC อีก (เรื่องที่ 4 · 2026-12-21) ──
-- ค่าตั้งต้นของ Postgres ให้ PUBLIC เรียกฟังก์ชันใหม่ได้ "ทั้งฐาน" และบรรทัด "in schema public revoke … from public" ข้างบน
-- ถอนของระดับทั้งฐานไม่ได้ (Postgres ให้ค่าระดับ schema แค่เพิ่ม ไม่ให้ลด) ⇒ จำลองแล้ว ฟังก์ชันใหม่ anon ยังเรียกได้
-- วิธีแก้: ถอน PUBLIC ที่ระดับทั้งฐาน (เฉพาะฟังก์ชันที่ role ที่รันไฟล์นี้สร้าง · ปกติคือ postgres ใน SQL Editor)
--          แล้วคืน PUBLIC ให้ทุก schema อื่นที่มีอยู่ตอนนี้ ⇒ เปลี่ยนแค่ schema public · schema อื่นเหมือนเดิม
-- สำรองไว้ใน archive.dr_anon_grants_backup (default_fn_global / default_fn_schema) ให้ไฟล์ rollback คืนได้ · รันซ้ำไม่ทำซ้ำ
do $$
declare
  v_role oid := (select oid from pg_roles where rolname = current_user);
  v_global_public boolean;
  r record;
begin
  -- ไม่มีแถวใน pg_default_acl = ใช้ค่าตั้งต้นของ Postgres = PUBLIC ได้
  select coalesce(
    (select exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
       from pg_default_acl d
      where d.defaclrole = v_role and d.defaclnamespace = 0 and d.defaclobjtype = 'f'),
    true) into v_global_public;

  if v_global_public then
    for r in
      select n.nspname
      from pg_namespace n
      where n.nspname <> 'public' and n.nspname <> 'information_schema' and n.nspname not like 'pg\_%'
        and not exists (
          select 1 from pg_default_acl d, aclexplode(d.defaclacl) a
          where d.defaclrole = v_role and d.defaclnamespace = n.oid and d.defaclobjtype = 'f'
            and a.grantee = 0 and a.privilege_type = 'EXECUTE')
    loop
      execute format('alter default privileges in schema %I grant execute on functions to public', r.nspname);
      insert into archive.dr_anon_grants_backup (obj_kind, obj_name, privilege)
      values ('default_fn_schema', r.nspname, 'EXECUTE') on conflict do nothing;
    end loop;
    execute 'alter default privileges revoke execute on functions from public';
    insert into archive.dr_anon_grants_backup (obj_kind, obj_name, privilege)
    values ('default_fn_global', current_user, 'EXECUTE') on conflict do nothing;
  end if;
end $$;

-- ── 4c. ลองจริง: สร้างฟังก์ชันทดสอบใน public แล้วลบทิ้ง · ไม่ผ่าน = ยกเลิกทั้งก้อน (begin … commit) ──
do $$
begin
  create function public.__esm_dr_close_anon_probe() returns int language sql as 'select 1';
  if has_function_privilege('anon', 'public.__esm_dr_close_anon_probe()', 'EXECUTE') then
    raise exception 'ฟังก์ชันใหม่ใน public ยังให้ anon เรียกได้ — ยกเลิกทั้งหมด (role ที่รันคือ %)', current_user;
  end if;
  if not has_function_privilege('authenticated', 'public.__esm_dr_close_anon_probe()', 'EXECUTE') then
    raise exception 'ฟังก์ชันใหม่ใน public คนล็อกอินเรียกไม่ได้ — ยกเลิกทั้งหมด (role ที่รันคือ %)', current_user;
  end if;
  drop function public.__esm_dr_close_anon_probe();
end $$;

-- ── 5. ผล ── (ชื่อคอลัมน์ต้องไม่เกิน 63 ไบต์ ไม่งั้น Postgres ตัดท้ายทิ้ง · ไทย 1 ตัว = 3 ไบต์)
select
  (select count(*) from archive.dr_anon_grants_backup where obj_kind in ('table','sequence','function')) as "สิทธิ์ anon ที่สำรองไว้",
  (select count(*) from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public') as "anon ตาราง (ต้อง 0)",
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind in ('f','p') and has_function_privilege('anon', p.oid, 'EXECUTE')) as "anon ฟังก์ชัน (ต้อง 0)",
  -- นับเฉพาะตัวที่ anon เคยเรียกได้ (ตามตารางสำรอง) — ตัวที่ตั้งใจปิดไว้ก่อนแล้วไม่นับ (รีวิว Codex 2026-12-19)
  (select count(*) from archive.dr_anon_grants_backup b
    where b.obj_kind = 'function' and to_regprocedure(b.obj_name) is not null
      and not has_function_privilege('authenticated', to_regprocedure(b.obj_name), 'EXECUTE')) as "login ใช้ไม่ได้ (ต้อง 0)";
