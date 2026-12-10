-- ══ ระบบกรุ๊ป ขั้น B++ — ฟังก์ชันที่ต้องไล่มือ + งานระบบวนรายโรงงาน + แจ้งเตือนติดรหัสโรงงาน · รันทั้ง 2 ฐาน INET · 2026-12-10 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261209a · รันซ้ำได้ไม่พัง · ย้อน = 20261210_grp_system_jobs.rollback_both.sql
-- 📄 docs/modules/group-platform.md §ขั้น B++
--
-- ① ตัวที่ 09a คงเดิมเพราะเรียก net.http_post อย่างเดียว (ตัวสแกนแจ้งเตือน) → ให้ grp_definer ใช้ net ได้ แล้วย้ายเจ้าของ
--    ⇒ ตัวสแกนเห็นข้อมูลตามบัตร (รันผ่าน ③ = ทีละโรงงาน) · ตัวที่แตะ auth.users/storage/cron ยังคงเดิม
-- ② ไล่มือ: get_auth_users (คืนอีเมลผู้ใช้ทั้งฐาน) → กรองตามโรงงานที่เห็น · fn_profile_reassign_refs → ห้ามโอนข้ามโรงงาน
--    · fn_lpa_mgmt_scan → ถอดสิทธิ์เรียกจาก anon/authenticated (งานระบบ · ไม่มีจอเรียก)
-- ③ grp.run_per_plant('public.fn_x(…)') — cron บน INET เรียกผ่านตัวนี้ = รันทีละโรงงานด้วยบัตรของโรงงานนั้น
-- ④ body ของ net.http_post ทุกตัวติด 'plant_node_id' (= โรงงานบ้านของคนกด / โรงงานรอบนั้น · ไม่มีบัตร = null = ทุกโรงงานเหมือนเดิม)
--    ⇒ edge function ส่งแจ้งเตือนกรองผู้รับตามโรงงานได้ (ฝั่งฟังก์ชันอ่านค่านี้เมื่อตั้ง env GRP_MODE เท่านั้น)
-- ทุกตัวที่แก้เนื้อฟังก์ชัน เก็บ definition เดิมไว้ใน grp.fn_backup ก่อน (ย้อนได้ 100%)
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.definer_owners') is null or not exists (select 1 from pg_roles where rolname = 'grp_definer') then
    raise exception 'ต้องรัน 20261209a ก่อน';
  end if;
end $$;

create table if not exists grp.fn_backup (
  fn        text not null,              -- regprocedure
  def       text,                       -- pg_get_functiondef ก่อนแก้ (null = ไม่ได้แก้เนื้อ)
  kind      text not null,              -- body · revoke · move
  note      text,
  noted_at  timestamptz not null default now(),
  primary key (fn, kind)                -- ตัวเดียวกันอาจทั้งย้ายเจ้าของและแก้เนื้อ
);
revoke all on grp.fn_backup from public, anon, authenticated;

-- เก็บของเดิมครั้งแรกครั้งเดียว (รันซ้ำ = ไม่ทับ backup ด้วยตัวที่แก้แล้ว)
create or replace function grp.backup_fn(p_fn regprocedure, p_kind text, p_note text) returns void
language sql set search_path = '' as $$
  insert into grp.fn_backup (fn, def, kind, note)
  values (p_fn::text, case when p_kind = 'body' then pg_get_functiondef(p_fn) end, p_kind, p_note)
  on conflict (fn, kind) do nothing
$$;
revoke all on function grp.backup_fn(regprocedure, text, text) from public, anon, authenticated;

-- ── ① net ให้ grp_definer (มีเฉพาะฐานที่ติดตั้ง pg_net) แล้วย้ายตัวที่ติดแค่ net ──
do $$
declare
  r record; n int := 0;
  sys_re constant text := '\m(auth\.(users|identities|sessions|refresh_tokens|mfa_\w+|audit_log_entries|one_time_tokens)|storage\.|cron\.|vault\.|pgsodium\.|supabase_functions\.|archive\.)';
begin
  if not exists (select 1 from pg_namespace where nspname = 'net') then
    raise notice 'ฐานนี้ไม่มี pg_net — ข้ามข้อ ①';
    return;
  end if;
  execute 'grant usage on schema net to grp_definer';
  execute 'grant execute on all functions in schema net to grp_definer';
  for r in select d.fn, p.prosrc, o.rolname as owner
           from grp.definer_owners d
           join pg_proc p on p.oid = to_regprocedure(d.fn)
           join pg_roles o on o.oid = p.proowner
           where not d.moved and d.why = 'แตะ schema ระบบ'
  loop
    continue when r.prosrc ~* sys_re or r.prosrc !~* '\mnet\.';
    perform grp.backup_fn(r.fn::regprocedure, 'move', 'ติดแค่ net → ย้ายไป grp_definer (เจ้าของเดิม ' || r.owner || ')');
    execute format('alter function %s owner to grp_definer', r.fn);
    update grp.definer_owners set moved = true, why = 'ย้าย (ติดแค่ net · 10a)', noted_at = now() where fn = r.fn;
    n := n + 1;
  end loop;
  raise notice 'ย้ายตัวที่ติดแค่ net % ตัว', n;
end $$;

-- ── ② ไล่มือ (มีเฉพาะฐาน Main · ไม่มีฟังก์ชัน = ข้าม) ──
do $do$
begin
  -- get_auth_users: เดิมคืนทุกบัญชีในฐาน → เห็นเฉพาะบัญชีที่ profile อยู่โรงงานที่ตัวเองเห็น
  --   บัญชีที่ไม่มี profile (ค้างจากสร้างไม่จบ) = ของโรงงานเดิม ⇒ เห็นเฉพาะคนที่เห็นโรงงานเดิม
  if to_regprocedure('public.get_auth_users()') is not null
     and pg_get_function_result('public.get_auth_users()'::regprocedure)
         = 'TABLE(id uuid, email text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone)' then
    perform grp.backup_fn('public.get_auth_users()'::regprocedure, 'body', 'กรองตามโรงงานที่เห็น');
    execute $q$
create or replace function public.get_auth_users()
returns table(id uuid, email text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone)
language plpgsql security definer set search_path = '' as $f$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') then
    raise exception 'forbidden: admin only';
  end if;
  return query
    select u.id, u.email::text, u.created_at, u.last_sign_in_at
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.id = auth.uid()
       or (p.id is not null and p.plant_node_id = any (grp.see()))
       or (p.id is null and grp.legacy_plant() = any (grp.see()))
    order by u.created_at;
end;
$f$
$q$;
  elsif to_regprocedure('public.get_auth_users()') is not null then
    raise warning 'get_auth_users() รูปผลลัพธ์ไม่ตรงที่รู้จัก — ไม่ได้แก้ ต้องไล่มือ';
  end if;

  -- fn_profile_reassign_refs: เรียกได้แค่ service_role (delete-user) · กันโอนประวัติไปบัญชีอีกโรงงาน
  if to_regprocedure('public.fn_profile_reassign_refs(uuid,uuid)') is not null then
    perform grp.backup_fn('public.fn_profile_reassign_refs(uuid,uuid)'::regprocedure, 'body', 'ห้ามโอนข้ามโรงงาน');
    execute $q$
create or replace function public.fn_profile_reassign_refs(p_from uuid, p_to uuid)
returns table(tbl text, col text, n bigint)
language plpgsql security definer set search_path = '' as $f$
declare
  r   record;
  cnt bigint;
  v_pf uuid;
  v_pt uuid;
begin
  if p_to is null or p_from is null or p_from = p_to then
    raise exception 'reassign: ต้องระบุบัญชีปลายทางที่ไม่ใช่บัญชีเดิม';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_to) then
    raise exception 'reassign: ไม่พบบัญชีปลายทาง %', p_to;
  end if;
  -- ระบบกรุ๊ป (INET): ประวัติของคนโรงงานหนึ่ง ห้ามโอนไปบัญชีอีกโรงงาน
  select p.plant_node_id into v_pf from public.profiles p where p.id = p_from;
  select p.plant_node_id into v_pt from public.profiles p where p.id = p_to;
  if v_pf is not null and v_pt is distinct from v_pf then
    raise exception 'reassign: บัญชีปลายทางอยู่คนละโรงงานกับบัญชีที่จะลบ';
  end if;
  for r in
    select c.conrelid::regclass::text as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a  on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    join pg_namespace ns on ns.oid = c.connamespace
    where c.contype = 'f'
      and c.confdeltype in ('a', 'r', 'n')
      and c.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
      and ns.nspname = 'public'
      and array_length(c.conkey, 1) = 1
      and c.conrelid <> 'public.profiles'::regclass
  loop
    execute format('update %s set %I = $1 where %I = $2', r.tbl, r.col, r.col) using p_to, p_from;
    get diagnostics cnt = row_count;
    if cnt > 0 then
      tbl := r.tbl; col := r.col; n := cnt;
      return next;
    end if;
  end loop;
end;
$f$
$q$;
  end if;

  -- fn_lpa_mgmt_scan: งานระบบ (cron) แต่บน Supabase anon/authenticated เรียกได้ = ยิงแจ้งเตือนรัวได้ · บน INET ปิด
  if to_regprocedure('public.fn_lpa_mgmt_scan(text,boolean,boolean)') is not null then
    perform grp.backup_fn('public.fn_lpa_mgmt_scan(text,boolean,boolean)'::regprocedure, 'revoke', 'ถอด execute จาก anon/authenticated');
    execute 'revoke execute on function public.fn_lpa_mgmt_scan(text,boolean,boolean) from public, anon, authenticated';
  end if;
end $do$;

-- ── ③ งานระบบวนรายโรงงาน ──
-- โรงงานที่ใช้งาน: ฐาน Main = โหนด plant ในผัง · ฐาน DR (ไม่มีผัง) = โรงงานที่มีเครื่องจักรลงทะเบียน ∪ โรงงานเดิม
create or replace function grp.active_plants() returns uuid[]
language plpgsql stable set search_path = '' as $$
declare v uuid[];
begin
  if to_regclass('public.org_nodes') is not null then
    execute $q$select array_agg(id order by id) from public.org_nodes where kind = 'plant' and is_active is not false$q$ into v;
  elsif to_regclass('public.machines') is not null then
    execute $q$select array_agg(distinct plant_node_id) from public.machines where plant_node_id is not null$q$ into v;
  end if;
  v := coalesce(v, '{}'::uuid[]);
  if not grp.legacy_plant() = any (v) then v := grp.legacy_plant() || v; end if;
  return v;
end $$;

-- บัตรชั่วคราวของโรงงานหนึ่ง (เห็น/แก้/บ้าน = โรงงานนั้น · role authenticated ⇒ grp.is_system() = false)
create or replace function grp.as_plant(p_plant uuid) returns void
language sql set search_path = '' as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('role', 'authenticated',
      'grp', jsonb_build_object('v', 1, 'home', p_plant, 'see', jsonb_build_array(p_plant), 'write', jsonb_build_array(p_plant)))::text,
    true)
$$;

-- p_call = การเรียกฟังก์ชันที่คืนค่าเดี่ยว เช่น 'public.fn_lpa_missed_scan(null)' · ผล = { "<plant>": <ผลรอบนั้น> }
-- 🔴 เฉพาะงานระบบ: มีบัตรผู้ใช้อยู่ = ปฏิเสธ · ฟังก์ชันที่ไม่ได้เป็นของ grp_definer (ข้าม RLS) จะเห็นทุกโรงงานทุกรอบ ⇒ เตือนก่อนรัน
create or replace function grp.run_per_plant(p_call text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  pl uuid; v_out jsonb; v_res jsonb := '{}'::jsonb;
  v_old text := current_setting('request.jwt.claims', true);
  v_fn regproc;
begin
  if grp.claims() is not null then
    raise exception 'grp.run_per_plant: สำหรับงานระบบเท่านั้น (มีบัตรผู้ใช้อยู่)';
  end if;
  begin
    v_fn := to_regproc(split_part(p_call, '(', 1));
  exception when others then v_fn := null;
  end;
  if v_fn is not null and (select o.rolname from pg_proc p join pg_roles o on o.oid = p.proowner where p.oid = v_fn) <> 'grp_definer' then
    raise warning 'grp.run_per_plant: % ไม่ได้เป็นของ grp_definer — ข้าม RLS = ทุกรอบเห็นทุกโรงงาน', p_call;
  end if;
  foreach pl in array grp.active_plants() loop
    perform grp.as_plant(pl);
    execute format('select to_jsonb(%s)', p_call) into v_out;
    v_res := v_res || jsonb_build_object(pl::text, v_out);
  end loop;
  perform set_config('request.jwt.claims', coalesce(v_old, ''), true);
  return v_res;
end $$;
revoke all on function grp.active_plants(), grp.as_plant(uuid), grp.run_per_plant(text) from public, anon, authenticated;

-- ── ④ body ของ net.http_post ติดรหัสโรงงาน ──
do $$
declare
  r record; v_def text; v_new text; n int := 0; v_miss text := '';
  -- ใส่หลัง "body := jsonb_build_object(" · ไม่ใส่ซ้ำถ้ามีแล้ว
  re constant text := '(body\s*:=\s*jsonb_build_object\s*\()(?!\s*''plant_node_id'')';
begin
  for r in select p.oid, p.oid::regprocedure::text as fn
           from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
           where ns.nspname = 'public' and p.prokind = 'f' and p.prosrc ~* '\mnet\.http_post'
  loop
    v_def := pg_get_functiondef(r.oid);
    v_new := regexp_replace(v_def, re, '\1''plant_node_id'', grp.home(), ', 'gi');
    if v_new = v_def then
      if v_def !~* '''plant_node_id'', grp.home\(\)' then v_miss := v_miss || r.fn || ' · '; end if;
      continue;
    end if;
    perform grp.backup_fn(r.oid::regprocedure, 'body', 'ติด plant_node_id ใน body ของ net.http_post');
    execute v_new;
    n := n + 1;
  end loop;
  raise notice 'ติดรหัสโรงงานใน net.http_post % ฟังก์ชัน', n;
  if v_miss <> '' then raise warning 'เรียก net.http_post แบบอื่น (ต้องไล่มือ): %', v_miss; end if;
end $$;

-- ── ผล ──
select
  (select count(*) from grp.fn_backup where kind = 'move')   as "ย้ายเพิ่ม (ติดแค่ net)",
  (select count(*) from grp.fn_backup where kind = 'body')   as "แก้เนื้อฟังก์ชัน (เก็บของเดิมแล้ว)",
  (select count(*) from grp.fn_backup where kind = 'revoke') as "ถอดสิทธิ์เรียก",
  (select string_agg(fn, ' · ' order by fn) from grp.definer_owners
     where not moved and why <> 'ตัวช่วยสิทธิ์ค่าเดี่ยว'
       and (returns ilike 'setof%' or returns ilike 'table%' or returns in ('json', 'jsonb'))
       and to_regprocedure(fn) not in (select to_regprocedure(b.fn) from grp.fn_backup b where b.kind = 'body')
       and (has_function_privilege('authenticated', fn::regprocedure, 'execute')
            or has_function_privilege('anon', fn::regprocedure, 'execute'))) as "ยังต้องไล่มือ (คืนแถว + ข้ามด่าน)",
  array_length(grp.active_plants(), 1) as "โรงงานที่งานระบบจะวน";
