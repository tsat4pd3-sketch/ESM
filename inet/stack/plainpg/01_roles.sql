-- ══ ① ตั้ง role/schema ของชั้นบริการ บน PostgreSQL ธรรมดาของ INET (2 ฐาน · 2026-12-04) ══════════
-- ใครรัน: INET (ต้องเป็น superuser) · รัน **2 รอบ** — รอบแรกต่อฐาน thai_summit_esm · รอบสองต่อ thai_summit_2
--          ไฟล์เดียวกันทั้ง 2 รอบ (role เป็นของทั้งเครื่อง สร้างครั้งเดียว · ส่วนที่เป็นของฐานทำซ้ำได้ไม่พัง)
-- ก่อนรัน: แก้บรรทัด v_pass ข้างล่าง 1 จุด = ค่า POSTGRES_PASSWORD ใน .env จาก `node inet/stack/gen-keys.mjs`
--          (ห้าม commit ไฟล์ที่กรอกรหัสแล้ว · ห้ามแปะแชท)
--
-- 🔴 ไฟล์นี้ "ไม่ปิด RLS" และ "ไม่ให้แอปต่อด้วย superuser" — ทำแบบเดียวกับ Supabase จริงทุกตัวที่วัดมา 04/12:
--    แอป → PostgREST ต่อด้วย authenticator (NOINHERIT · ไม่มีสิทธิ์อะไรเอง) → SET ROLE เป็น anon/authenticated
--    ตาม JWT ของคนที่ยิงมา ⇒ policy 447+230 ตัวที่ใช้ auth.uid() ทำงานเหมือนเดิมเป๊ะ
--    ข้อยกเว้นเดียว: supabase_admin (superuser) ใช้กับ "จอสด realtime" ตัวเดียว เหมือน Supabase self-host ทางการ
--    — realtime ต้องอ่าน WAL (replication slot) · ตัวมันเองกรองแถวตาม RLS ของผู้ subscribe ทุกครั้ง
--    INET ไม่ยอมให้ superuser = ข้ามส่วน supabase_admin ได้ ระบบยังใช้ได้ แค่จอสดไม่อัปเดตเอง
-- ══════════════════════════════════════════════════════════════════════════════════════════════════

do $$
declare
  v_pass text := 'ใส่ POSTGRES_PASSWORD จาก .env';   -- ← แก้ตรงนี้จุดเดียว
  r text;
begin
  if not (select rolsuper from pg_roles where rolname = current_user) then
    raise exception 'ต้องรันด้วย superuser (ตอนนี้เป็น %)', current_user;
  end if;
  if v_pass like 'ใส่%' or length(v_pass) < 24 then
    raise exception 'ยังไม่ได้ใส่รหัส v_pass (ต้องยาว ≥ 24 ตัว · ค่า POSTGRES_PASSWORD จาก gen-keys.mjs)';
  end if;

  -- role ที่ policy อ้างถึง (INET สร้างไว้แล้วตอน restore — ตรงนี้กันพลาดเฉยๆ)
  foreach r in array array['anon','authenticated','service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin noinherit', r);
    end if;
  end loop;

  -- role ที่บริการใช้ login (ค่าลอกจาก Supabase MAIN จริง 04/12)
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    create role authenticator login noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    create role supabase_auth_admin login noinherit createrole;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_storage_admin') then
    create role supabase_storage_admin login noinherit createrole;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    create role supabase_admin login superuser replication createrole createdb bypassrls;  -- realtime เท่านั้น
  end if;

  execute format('alter role authenticator          with login password %L', v_pass);
  execute format('alter role supabase_auth_admin    with login password %L', v_pass);
  execute format('alter role supabase_storage_admin with login password %L', v_pass);
  execute format('alter role supabase_admin         with login password %L', v_pass);
end $$;

-- คุณสมบัติ role ให้ตรงกับ Supabase จริง (วัด 04/12 ทั้ง MAIN และ Product DB ค่าเดียวกัน)
alter role anon            nologin nobypassrls;
alter role authenticated   nologin nobypassrls;
alter role service_role    nologin bypassrls;        -- edge function ฝั่ง admin (สร้างผู้ใช้ ฯลฯ) — เหมือน cloud
alter role authenticator   noinherit;
alter role anon            set statement_timeout = '3s';
alter role authenticated   set statement_timeout = '8s';
alter role authenticator   set statement_timeout = '8s';
alter role authenticator   set lock_timeout = '8s';
alter role supabase_auth_admin    set search_path = auth;
alter role supabase_auth_admin    set idle_in_transaction_session_timeout = 60000;
alter role supabase_storage_admin set search_path = storage;

grant anon, authenticated, service_role to authenticator;   -- PostgREST สลับ role ตาม JWT
grant authenticator to supabase_storage_admin;               -- storage-api สลับ role ตาม JWT (cloud ทำแบบนี้)

-- ─────────── ส่วนของ "ฐานนี้" (ทำซ้ำได้) ───────────

-- schema ที่ policy/บริการต้องมองเห็น
grant usage on schema public     to anon, authenticated, service_role;
grant usage on schema extensions to anon, authenticated, service_role;
grant usage on schema auth       to anon, authenticated, service_role, supabase_storage_admin;

-- auth.* เป็นของ GoTrue (มันต้อง alter ตารางตอน migrate) — ย้ายเจ้าของทั้ง schema
alter schema auth owner to supabase_auth_admin;
do $$
declare o record;
begin
  for o in select c.oid::regclass as obj, c.relkind from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'auth' and c.relkind in ('r','p','v','m','S')
             -- sequence ที่คอลัมน์เป็นเจ้าของ (serial/identity) ย้ายเจ้าของตรงๆ ไม่ได้ — ย้ายตามตารางเอง (INET 07/12)
             and not (c.relkind = 'S' and exists (select 1 from pg_depend d
                       where d.classid = 'pg_class'::regclass and d.objid = c.oid
                         and d.refclassid = 'pg_class'::regclass and d.deptype in ('a','i')))
           order by (c.relkind = 'S') loop
    execute format('alter %s %s owner to supabase_auth_admin',
                   case o.relkind when 'S' then 'sequence' when 'v' then 'view' when 'm' then 'materialized view' else 'table' end, o.obj);
  end loop;
  for o in select p.oid::regprocedure as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'auth' loop
    execute format('alter function %s owner to supabase_auth_admin', o.fn);
  end loop;
  for o in select t.oid::regtype as typ from pg_type t join pg_namespace n on n.oid = t.typnamespace
           where n.nspname = 'auth' and t.typtype in ('e','d','c') and not exists (select 1 from pg_class c where c.reltype = t.oid) loop
    execute format('alter type %s owner to supabase_auth_admin', o.typ);
  end loop;
end $$;
grant execute on all functions in schema auth to anon, authenticated, service_role;   -- auth.uid()/role()/jwt()

-- GoTrue อ่านคอลัมน์ token เป็น string — NULL = login ไม่ได้ ("Database error querying schema")
-- ตาข่ายจากตอนซ้อม 20/11 · ของจริงเป็น '' อยู่แล้ว ⇒ ไม่เปลี่ยนค่าที่มี
update auth.users set
  confirmation_token = coalesce(confirmation_token,''), recovery_token = coalesce(recovery_token,''),
  email_change = coalesce(email_change,''), email_change_token_new = coalesce(email_change_token_new,''),
  email_change_token_current = coalesce(email_change_token_current,''), phone_change = coalesce(phone_change,''),
  phone_change_token = coalesce(phone_change_token,''), reauthentication_token = coalesce(reauthentication_token,''),
  updated_at = coalesce(updated_at, created_at, now())
where updated_at is null or confirmation_token is null or recovery_token is null or email_change is null
   or email_change_token_new is null or email_change_token_current is null or phone_change is null
   or phone_change_token is null or reauthentication_token is null;

-- storage: INET ไม่ได้ย้าย schema นี้มา ⇒ สร้างว่างให้ storage-api สร้างตารางเองตอนเปิดครั้งแรก
-- (bucket + policy ใส่ทีหลังด้วย 03_storage_*.sql)
create schema if not exists storage authorization supabase_storage_admin;
grant usage on schema storage to anon, authenticated, service_role;
alter default privileges for role supabase_storage_admin in schema storage
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role supabase_storage_admin in schema storage
  grant all on sequences to anon, authenticated, service_role;

-- realtime: ที่เก็บค่าของตัว realtime เอง + schema `realtime` (realtime สร้างแค่ตาราง ไม่สร้าง schema · 09/12 · 07_realtime_schema.sql)
create schema if not exists _realtime authorization supabase_admin;
create schema if not exists realtime authorization supabase_admin;
grant usage on schema realtime to anon, authenticated, service_role;

-- ชื่อฐานนี้ (ไว้เช็คใน log ว่ารันครบ 2 ฐาน)
select current_database() as "ตั้งเสร็จที่ฐาน", now();
