-- ══ ระบบกรุ๊ป ขั้น B+ — ฟังก์ชัน SECURITY DEFINER ต้องผ่านด่านโรงงาน · รันทั้ง 2 ฐาน INET · 2026-12-09 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261208c (ต้องมีด่านโรงงานก่อน) · รันซ้ำได้ไม่พัง
-- 📄 docs/modules/group-platform.md §ขั้น B+
--
-- ปัญหา: ฟังก์ชัน DEFINER วิ่งด้วยสิทธิ์เจ้าของ (postgres = ข้าม RLS) ⇒ ด่านโรงงานไม่มีผล
--   ตัวคืนแถว/ยอดรวม = เห็นทุกโรงงาน · ตัวเขียนที่รับ id = แก้แถวโรงงานอื่นได้
--   (แถวที่ INSERT ใหม่ไม่รั่ว — ค่า default อ่านบัตรของคนเรียกได้อยู่แล้ว)
-- ทาง: ย้ายเจ้าของไปที่ role `grp_definer` (ไม่ข้าม RLS) แล้วให้ role นี้ผ่าน policy เดิมทุกตัว (permissive
--   `grp_definer_all`) ⇒ ฟังก์ชันยังทำหน้าที่เดิมได้ครบ แต่ด่านโรงงาน (restrictive · TO public) บังคับทุกครั้ง
--   · ผู้ใช้เรียก = เห็น/แก้ตามบัตรของคนเรียก · ระบบเรียก (cron/service_role/trigger จาก GoTrue) = `grp.is_system()` ผ่าน
-- ไม่ย้าย (คงเจ้าของเดิม · จดเหตุผลใน grp.definer_owners):
--   ① ตัวช่วยสิทธิ์ที่คืนค่าเดี่ยว boolean/text/array (has_perm · app_* · *_can_* …) — ถูกเรียกใน policy
--      ย้ายแล้ว policy เรียก policy วนไม่จบ · และตอบแค่เรื่องของคนเรียก ไม่ใช่แถวข้อมูล
--   ② ตัวที่แตะ schema ระบบ (auth.users · storage · cron · net · vault · archive) — grp_definer ไม่มีสิทธิ์ที่นั่น
--      ⇒ ตัวที่คืนแถวในกองนี้ (เช่น get_auth_users) = ต้องไล่มือ · ดูคอลัมน์ "ต้องไล่มือ" ท้ายไฟล์
-- ย้อน = 20261209_grp_definer.rollback_both.sql (คืนเจ้าของเดิมทุกตัวที่จดไว้)
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.is_system()') is null or to_regprocedure('grp.scope_table(regclass)') is null then
    raise exception 'ต้องรัน 20261208a (ตัวล่าสุด มี grp.is_system) และ 20261208c ก่อน';
  end if;
end $$;

-- ── role (ระดับ cluster · 2 ฐานใช้ร่วม) ──
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'grp_definer') then
    create role grp_definer nologin nobypassrls noinherit;
  end if;
end $$;
alter role grp_definer nologin nobypassrls nosuperuser;
grant grp_definer to current_user;              -- คนรันต้องเป็นสมาชิกจึงย้ายเจ้าของไปได้

grant usage, create on schema public to grp_definer;   -- create: เงื่อนไขของการเป็นเจ้าของฟังก์ชันใน schema
grant usage on schema grp to grp_definer;
grant execute on all functions in schema grp to grp_definer;
grant all on all tables in schema public to grp_definer;
grant all on all sequences in schema public to grp_definer;
grant execute on all functions in schema public to grp_definer;
alter default privileges in schema public grant all on tables to grp_definer;
alter default privileges in schema public grant all on sequences to grp_definer;
do $$
declare s text;
begin
  -- auth.uid()/auth.jwt()/auth.role() ใช้ทั่วไปในฟังก์ชัน · ไม่ให้สิทธิ์ตารางใน auth
  if exists (select 1 from pg_namespace where nspname = 'auth') then
    execute 'grant usage on schema auth to grp_definer';
    for s in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'auth' and p.proname in ('uid', 'jwt', 'role', 'email') loop
      execute format('grant execute on function %s to grp_definer', s);
    end loop;
  end if;
  if exists (select 1 from pg_namespace where nspname = 'extensions') then
    execute 'grant usage on schema extensions to grp_definer';
    execute 'grant execute on all functions in schema extensions to grp_definer';
  end if;
end $$;

-- ── ให้ grp_definer ผ่าน policy เดิมทุกตาราง (ด่านโรงงานเป็น restrictive จึงยังบังคับ) ──
create or replace function grp.definer_pass(p_tbl regclass) returns text
language plpgsql set search_path = '' as $$
begin
  execute format('drop policy if exists grp_definer_all on %s', p_tbl);
  execute format('create policy grp_definer_all on %s as permissive for all to grp_definer using (true) with check (true)', p_tbl);
  return p_tbl::text;
end $$;
revoke all on function grp.definer_pass(regclass) from public, anon, authenticated;

do $$
declare r record; n int := 0;
begin
  for r in select c.oid::regclass as t from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
           where ns.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition and c.relrowsecurity
  loop
    perform grp.definer_pass(r.t);
    n := n + 1;
  end loop;
  raise notice 'grp_definer ผ่าน policy เดิม % ตาราง', n;
end $$;

-- ── ย้ายเจ้าของ ──
create table if not exists grp.definer_owners (
  fn         text primary key,          -- regprocedure
  old_owner  text not null,
  moved      boolean not null,          -- true = ย้ายไป grp_definer แล้ว · false = คงเดิม (ดู why)
  why        text not null,
  returns    text not null,
  noted_at   timestamptz not null default now()
);
revoke all on grp.definer_owners from public, anon, authenticated;

do $$
declare
  r record; why text; n_move int := 0; n_keep int := 0;
  sys_re constant text := '\m(auth\.(users|identities|sessions|refresh_tokens|mfa_\w+|audit_log_entries|one_time_tokens)|storage\.|cron\.|net\.|vault\.|pgsodium\.|supabase_functions\.|archive\.)';
begin
  for r in
    select p.oid, p.oid::regprocedure::text as fn, o.rolname as owner, p.proretset,
           pg_get_function_result(p.oid) as ret, t.typname, p.prosrc, l.lanname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_roles o on o.oid = p.proowner
    join pg_type t on t.oid = p.prorettype
    join pg_language l on l.oid = p.prolang
    where n.nspname = 'public' and p.prosecdef and p.prokind = 'f'
  loop
    if r.owner = 'grp_definer' then
      continue;                                   -- ย้ายไปแล้วรอบก่อน
    end if;
    why := case
      when r.lanname not in ('sql', 'plpgsql') then 'ภาษา ' || r.lanname
      when r.prosrc ~* sys_re then 'แตะ schema ระบบ'
      when not r.proretset and r.typname in ('bool', 'text', '_text', '_uuid', 'user_role', 'varchar')
        then 'ตัวช่วยสิทธิ์ค่าเดี่ยว'
      else null end;
    if why is null then
      execute format('alter function %s owner to grp_definer', r.fn);
      n_move := n_move + 1;
    else
      n_keep := n_keep + 1;
    end if;
    insert into grp.definer_owners (fn, old_owner, moved, why, returns)
    values (r.fn, r.owner, why is null, coalesce(why, 'ย้าย'), r.ret)
    on conflict (fn) do update set moved = excluded.moved, why = excluded.why, returns = excluded.returns, noted_at = now()
      where grp.definer_owners.moved = false;    -- เคยย้ายแล้ว = คง old_owner เดิมไว้ให้ rollback
  end loop;
  raise notice 'ย้ายเจ้าของ % ตัว · คงเดิม % ตัว', n_move, n_keep;
end $$;

-- ── ผล ──
select
  (select count(*) from grp.definer_owners where moved) as "ย้ายไป grp_definer",
  (select count(*) from grp.definer_owners where not moved and why = 'ตัวช่วยสิทธิ์ค่าเดี่ยว') as "คงเดิม: ตัวช่วยสิทธิ์",
  (select count(*) from grp.definer_owners where not moved and why <> 'ตัวช่วยสิทธิ์ค่าเดี่ยว') as "คงเดิม: แตะ schema ระบบ",
  (select string_agg(fn, ' · ' order by fn) from grp.definer_owners
     where not moved and why <> 'ตัวช่วยสิทธิ์ค่าเดี่ยว'
       and (returns ilike 'setof%' or returns ilike 'table%' or returns in ('json', 'jsonb'))) as "ต้องไล่มือ (คืนแถว + ข้ามด่าน)",
  (select count(*) from pg_policies where schemaname = 'public' and policyname = 'grp_definer_all') as "ตารางที่ grp_definer ผ่าน policy เดิม";
