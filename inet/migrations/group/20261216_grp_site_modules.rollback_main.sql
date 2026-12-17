-- ══ ย้อนขั้น E3 (โมดูลต่อไซต์) · ฐาน Main INET (thai_summit_esm) · 2026-12-16 ══
-- คืน: has_perm / wf_profile_has_perm รูปของ 13a (grp.perm_for อย่างเดียว) · ลบ RPC/ตัวตัดสินของ E3
-- สวิตช์ที่ตั้งไว้ = ย้ายไป archive.grp_module_switches (ไม่ลบทิ้ง) · ทะเบียน grp.modules ลบตามไปด้วย (ลงใหม่จาก 16a)
-- 🔴 ต้องย้อนไฟล์นี้ก่อนย้อน 20261213 (has_perm ที่นี่เรียก grp.perm_for ของ 13a)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

-- ① ตัวตัดสินกลับเป็นรูป 13a ก่อน (ระหว่างนี้ล้ม = ยังมี has_perm ใช้ได้)
do $$
begin
  if to_regprocedure('grp.perm_for(uuid,text)') is not null then
    execute $f$
      create or replace function public.has_perm(perm_key text) returns boolean
      language sql stable security definer set search_path to 'public' as $b$
        select grp.perm_for(auth.uid(), perm_key)
      $b$ $f$;
    if to_regprocedure('public.wf_profile_has_perm(uuid,text)') is not null then
      execute $f$
        create or replace function public.wf_profile_has_perm(p_uid uuid, p_key text) returns boolean
        language sql stable security definer set search_path to 'public' as $b$
          select grp.perm_for(p_uid, p_key)
        $b$ $f$;
    end if;
  end if;
end $$;

-- ② สวิตช์ → archive
create schema if not exists archive;
revoke all on schema archive from public, anon, authenticated;
create table if not exists archive.grp_module_switches (
  site_node_id uuid, module_key text, licensed boolean, enabled boolean, note text,
  updated_at timestamptz, updated_by uuid, archived_at timestamptz not null default now());
revoke all on archive.grp_module_switches from public, anon, authenticated;
do $$
begin
  if to_regclass('grp.module_switches') is not null then
    insert into archive.grp_module_switches (site_node_id, module_key, licensed, enabled, note, updated_at, updated_by)
    select site_node_id, module_key, licensed, enabled, note, updated_at, updated_by from grp.module_switches;
  end if;
end $$;

-- ③ ฟังก์ชัน + ตาราง ของ E3
drop function if exists public.grp_my_modules();
drop function if exists public.grp_module_matrix(uuid);
drop function if exists public.grp_module_set(uuid, text, boolean, boolean, text);
drop function if exists grp.rpc_my_modules();
drop function if exists grp.rpc_module_matrix(uuid);
drop function if exists grp.rpc_module_set(uuid, text, boolean, boolean, text);
drop function if exists grp.module_blocked(uuid, text);
drop function if exists grp.site_modules_off(uuid);
drop function if exists grp.module_of_key(text);
drop table if exists grp.module_switches;
drop function if exists grp.module_switch_check();
drop table if exists grp.modules;

select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname = 'grp' and p.proname in ('module_blocked', 'module_of_key', 'site_modules_off', 'rpc_my_modules', 'rpc_module_matrix', 'rpc_module_set'))
        or (n.nspname = 'public' and (p.proname in ('grp_my_modules', 'grp_module_matrix', 'grp_module_set')
                                      or (p.proname in ('has_perm', 'wf_profile_has_perm') and p.prosrc like '%module_blocked%')))
  ) as "ฟังก์ชัน E3 ที่เหลือ (ต้อง 0)",
  (select count(*) from archive.grp_module_switches) as "สวิตช์ที่เก็บใน archive";
