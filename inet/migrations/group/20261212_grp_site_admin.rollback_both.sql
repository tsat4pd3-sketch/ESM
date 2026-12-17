-- ══ ย้อนขั้น E1 (ผู้ดูแล) · รันทั้ง 2 ฐาน INET · 2026-12-12 ══
-- คืน: hook ของ 20261208b (ฐาน Main) · grp.is_central() ของ 20261208a · ถอด RPC/ตัวอ่านบัตรใหม่
-- คงไว้: ทะเบียน grp.super_users / grp.site_admins / grp.admin_log (ไม่มีใครอ่านหลังย้อน · รัน 12a/12b ซ้ำแล้วใช้ต่อได้)
-- บัตรที่ออกไปแล้วยังมีช่อง su/adm/central จนหมดอายุ (~1 ชม.) — is_central ตัวเดิมไม่อ่านช่องพวกนั้น ⇒ กติกาเดิมทันที
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  -- ขั้น E2 (13a) ใช้ grp.can_admin ในด่าน role_permissions — ย้อนครึ่งทาง = ด่านพัง
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'role_permissions' and policyname = 'grp_rp_site_admin') then
    raise exception 'ขั้น E2 ยังติดตั้งอยู่ — รัน 20261213_grp_site_perms.rollback_main.sql ก่อน';
  end if;
  -- ขั้น E4 (14a) ใช้ grp.can_admin ในด่านตารางค่าตั้ง
  if exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'grp_cfg_upd') then
    raise exception 'ขั้น E4 ยังติดตั้งอยู่ — รัน 20261214_grp_site_config.rollback_both.sql ก่อน';
  end if;
end $$;

create or replace function grp.is_central() returns boolean
language sql stable set search_path = '' as $$
  select grp.legacy_plant() = any (grp.write())
$$;

do $$
begin
  if to_regprocedure('grp.compute(uuid)') is not null then
    -- hook ของ 20261208b เป๊ะ
    execute $h$
      create or replace function grp.access_token_hook(event jsonb) returns jsonb
      language plpgsql stable security definer set search_path = '' as $f$
      declare
        v jsonb;
      begin
        begin
          v := grp.compute((event ->> 'user_id')::uuid);
        exception when others then
          v := jsonb_build_object('v', 1, 'home', null, 'see', '[]'::jsonb, 'write', '[]'::jsonb, 'err', sqlerrm);
        end;
        return jsonb_set(event, '{claims,grp}', v, true);
      end $f$
    $h$;
  end if;
end $$;

drop function if exists public.grp_admin_overview();
drop function if exists public.grp_site_people(uuid, text);
drop function if exists public.grp_site_admin_add(uuid, uuid, date, date, text);
drop function if exists public.grp_site_admin_remove(uuid);
drop function if exists public.grp_super_add(uuid, text);
drop function if exists public.grp_super_remove(uuid);
drop function if exists grp.rpc_admin_overview();
drop function if exists grp.rpc_site_people(uuid, text);
drop function if exists grp.rpc_site_admin_add(uuid, uuid, date, date, text);
drop function if exists grp.rpc_site_admin_remove(uuid);
drop function if exists grp.rpc_super_add(uuid, text);
drop function if exists grp.rpc_super_remove(uuid);
drop function if exists grp.compute_admin(uuid, uuid[]);
drop function if exists grp.can_admin(uuid);
drop function if exists grp.admin_sites();
drop function if exists grp.is_super();

select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where (n.nspname = 'grp' and p.proname in ('is_super', 'admin_sites', 'can_admin', 'compute_admin')
                 or p.proname like 'rpc\_%' and n.nspname = 'grp')
           or (n.nspname = 'public' and p.proname like 'grp\_%')) as "ฟังก์ชัน E1 ที่เหลือ (ต้อง 0)";
