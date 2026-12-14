-- ══ ระบบกรุ๊ป ขั้น E3 — เปิด/ปิดโมดูลต่อไซต์ · ฐาน Main INET (thai_summit_esm) · 2026-12-16 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261213a (E2) · รันซ้ำได้ไม่พัง
-- 📄 docs/GROUP-ADMIN-DESIGN.md §3 · docs/modules/group-platform.md §ขั้น E
--
-- กติกา (ออกแบบ 12/12):
--   · สวิตช์ 2 ชั้น: licensed (super user ให้สิทธิ์ใช้) + enabled (admin ไซต์เปิดใช้) · เปิดจริง = ทั้งคู่ true
--   · ไม่มีแถว = เปิด (ไซต์ใหม่/ระบบเดิม ไม่ต้องตั้งอะไร) · ข้อมูลของโมดูลที่ปิด ไม่ลบ
--   · ปิดแล้ว: has_perm / wf_profile_has_perm ตอบ false กับคีย์ของโมดูลนั้น — ทุก role รวม admin (ไม่มีใครข้าม)
--   · ทะเบียนโมดูล grp.modules ต้องตรงกับ src/utils/modules.js ตัวต่อตัว (ด่าน src/utils/__tests__/modules.test.mjs)
--   · คีย์ของโมดูล: `page:<หน้า>` ที่อยู่ในโมดูล · หรือส่วนหน้าก่อน ':' ตัวแรกตรงกับ perm_prefixes (ตรงตัว)
-- ย้อน = 20261216_grp_site_modules.rollback_main.sql — ต้องย้อนไฟล์นี้ก่อนย้อน 13
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.perm_for(uuid,text)') is null then
    raise exception 'ยังไม่ได้รัน 20261213a (สิทธิ์ต่อไซต์ E2)';
  end if;
  if to_regprocedure('grp.live_can_admin(uuid,uuid)') is null or to_regclass('grp.admin_log') is null then
    raise exception 'ยังไม่ได้รัน 20261212b (ผู้ดูแลไซต์)';
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

-- ── 1. ทะเบียนโมดูล (client แตะตรงไม่ได้ · อ่านผ่าน RPC) ──
create table if not exists grp.modules (
  module_key    text primary key,
  label         text not null,
  pages         text[] not null default '{}',
  perm_prefixes text[] not null default '{}',
  sort          int not null default 0
);
revoke all on grp.modules from public, anon, authenticated;

-- 🔴 ตรงกับ MODULES ใน src/utils/modules.js (ลำดับ = sort) · จัดกลุ่มตาม business flow 7 กลุ่ม (user 16/12)
--    flow หลัก: วางแผน·ผลิต (แกน) → จัดหา & สโตร์ → จัดส่ง & ลูกค้า · คุณภาพ & วิศวกรรม · ซ่อมบำรุง & TPM
--    สนับสนุน: พัฒนาพาร์ทใหม่ · ปรับปรุง & คน · ผู้บริหาร & เดโม
--    ห้ามผูก: wf/wi (ใบอนุมัติ 4M วิ่งบน e-Workflow) · qa:* (ใช้ในใบปัญหา/Daily Report)
drop table if exists pg_temp._grp_mod_seed;
create temp table _grp_mod_seed (module_key text primary key, label text, pages text[], perm_prefixes text[], sort int);
insert into _grp_mod_seed values
  ('supply', 'จัดหา & สโตร์ (วัตถุดิบ · ระหว่างผลิต · จัดซื้อ · สต๊อกหน้าไลน์ · แร็ค · ชุบนอก)',
     '{/store-dashboard,/store-raw,/store-semi,/store-purchase,/store-edp,/store-usage,/line-stock,/store-monitor,/rack-center}',
     '{su,line_stock,rack_center,delivery_point,wip_request,plating}', 1),
  ('delivery', 'จัดส่ง & ลูกค้า (ขนส่ง · Planner & Sales · ความต้องการลูกค้า · กลยุทธ์โลจิสติกส์)',
     '{/transport,/planner-sales,/logistic-strategy,/customer-demand}', '{transport,demand,shipping}', 2),
  ('quality', 'คุณภาพ & วิศวกรรม (QA · CQI-15 · PFC/PFMEA/Control Plan)',
     '{/qa,/qa-setup,/event-log,/pe-docs}', '{event_log,pe}', 3),
  ('maintenance', 'ซ่อมบำรุง & TPM (MO · PM · วิเคราะห์ · ทะเบียนอุปกรณ์ · TPM)',
     '{/mtn-repair,/pm,/mtn-analysis,/mtn-layout,/equipment,/tpm}', '{mtn_repair,pm,pm_coord,am,fixture_shim,fixture_point,tpm}', 4),
  ('npi', 'พัฒนาพาร์ทใหม่ (NPI · New Model · RFQ)', '{/npi,/nm-board,/rfq}', '{npi,rfq}', 5),
  ('improve', 'ปรับปรุง & คน (กิจกรรม 100P · 5ส · SMART · KYT · Kaizen · QCC · Lean · CFO · CFP · พลังงาน · OJT · ทักษะ)',
     '{/activity-100p,/activity-5s,/activity-smart,/activity-kyt,/activity-kaizen,/activity-qcc,/activity-lean,/activity-cfo,/activity-cfp,/activity-energy,/energy,/vsm,/ojt-training,/skills-report,/workforce-insight}',
     '{act_100p,act_5s,act_smf,act_kyt,act_kaizen,act_qcc,act_cfo,vsm,energy,ojt}', 6),
  ('executive', 'ผู้บริหาร & เดโม (Flow Tower · ESM Overview · Adoption · ดูงานต่างประเทศ)',
     '{/flow-tower,/esm-overview,/adoption-outlook,/overseas-travel}', '{esm_overview}', 7);

-- โมดูลที่ถอดจากทะเบียน: ลบได้เมื่อไม่มีไซต์ไหนตั้งสวิตช์ไว้ · มีสวิตช์ = หยุด (ลบเงียบ = โมดูลที่ไซต์ปิดไว้เปิดเองโดยไม่มีใครรู้)
do $$
declare used text;
begin
  if to_regclass('grp.module_switches') is not null then
    select string_agg(distinct s.module_key, ', ') into used from grp.module_switches s
    where not exists (select 1 from _grp_mod_seed x where x.module_key = s.module_key);
    if used is not null then
      raise exception 'โมดูล % ถูกถอดจากทะเบียนแต่ยังมีสวิตช์ของไซต์ — ย้ายสวิตช์ไปโมดูลใหม่ก่อน', used;
    end if;
  end if;
  delete from grp.modules m where not exists (select 1 from _grp_mod_seed x where x.module_key = m.module_key);
end $$;

insert into grp.modules (module_key, label, pages, perm_prefixes, sort)
select module_key, label, pages, perm_prefixes, sort from _grp_mod_seed
on conflict (module_key) do update
  set label = excluded.label, pages = excluded.pages, perm_prefixes = excluded.perm_prefixes, sort = excluded.sort;
drop table _grp_mod_seed;
-- หน้า/คีย์หนึ่งตัวต้องอยู่โมดูลเดียว (กันทะเบียนชนกันเงียบ)
do $$
declare d text;
begin
  select string_agg(x, ', ') into d from (
    select p as x from grp.modules, unnest(pages) p group by p having count(*) > 1
    union all
    select p from grp.modules, unnest(perm_prefixes) p group by p having count(*) > 1) z;
  if d is not null then raise exception 'ทะเบียนโมดูลชนกัน: %', d; end if;
end $$;

-- ── 2. สวิตช์ต่อไซต์ ──
create table if not exists grp.module_switches (
  site_node_id uuid not null references public.org_nodes(id) on delete cascade,
  module_key   text not null references grp.modules(module_key) on delete cascade on update cascade,
  licensed     boolean not null default true,
  enabled      boolean not null default true,
  note         text,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  primary key (site_node_id, module_key)
);
revoke all on grp.module_switches from public, anon, authenticated;

create or replace function grp.module_switch_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.org_nodes n where n.id = new.site_node_id and n.kind in ('plant', 'company')) then
    raise exception 'สวิตช์โมดูลต้องผูกที่โหนดบริษัทหรือโรงงานเท่านั้น (%)', new.site_node_id;
  end if;
  return new;
end $$;
drop trigger if exists grp_module_switch_check on grp.module_switches;
create trigger grp_module_switch_check before insert or update of site_node_id on grp.module_switches
  for each row execute function grp.module_switch_check();

-- ── 3. ตัวตัดสิน ──
create or replace function grp.module_of_key(p_key text) returns text
language sql stable security definer set search_path = '' as $$
  select m.module_key from grp.modules m
  where case when p_key like 'page:%'
             then regexp_replace(split_part(substr(p_key, 6), '?', 1), '/+$', '') = any (m.pages)
             else split_part(p_key, ':', 1) = any (m.perm_prefixes) end
  order by m.sort limit 1
$$;

-- โมดูลที่ปิดของไซต์หนึ่ง (เรียงตามทะเบียน)
create or replace function grp.site_modules_off(p_site uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(s.module_key order by m.sort), '{}'::text[])
  from grp.module_switches s join grp.modules m on m.module_key = s.module_key
  where s.site_node_id = p_site and not (s.licensed and s.enabled)
$$;

-- คีย์นี้ของคนนี้ถูกโมดูลปิดไหม · ไม่มีสวิตช์ปิดที่ไหนเลย = false ทันที (ไม่ต้องไล่ไซต์)
create or replace function grp.module_blocked(p_uid uuid, p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from grp.module_switches where not (licensed and enabled)) then false
    else exists (select 1 from grp.module_switches s
                 where not (s.licensed and s.enabled)
                   and s.site_node_id = grp.site_of_profile(p_uid)
                   and s.module_key = grp.module_of_key(p_key))
  end
$$;
revoke all on function grp.module_of_key(text), grp.site_modules_off(uuid), grp.module_blocked(uuid, text) from public, anon, authenticated;

-- has_perm / wf_profile_has_perm = ตัดสินสิทธิ์ (E2) แล้วผ่านด่านโมดูล · ย้อน = 16 rollback คืนรูป 13a
create or replace function public.has_perm(perm_key text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select grp.perm_for(auth.uid(), perm_key) and not grp.module_blocked(auth.uid(), perm_key)
$$;
do $$
begin
  if to_regprocedure('public.wf_profile_has_perm(uuid,text)') is not null then
    execute $f$
      create or replace function public.wf_profile_has_perm(p_uid uuid, p_key text) returns boolean
      language sql stable security definer set search_path to 'public' as $b$
        select grp.perm_for(p_uid, p_key) and not grp.module_blocked(p_uid, p_key)
      $b$ $f$;
  end if;
end $$;

-- ── 4. RPC ──
-- จอทุกคน: โมดูลที่ปิดของไซต์บัตรนี้ (permissions.js ใน IS_GROUP)
create or replace function grp.rpc_my_modules() returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (select grp.site_of_profile(auth.uid()) as site)
  select jsonb_build_object('site', s.site,
           'off', to_jsonb(case when s.site is null then '{}'::text[] else grp.site_modules_off(s.site) end))
  from s
$$;

-- จอ /group-admin: ตารางโมดูลของไซต์ (super user / admin ไซต์นั้น)
create or replace function grp.rpc_module_matrix(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not grp.live_can_admin(me, p_site) then raise exception 'ไม่ได้เป็นผู้ดูแลไซต์นี้' using errcode = '42501'; end if;
  return jsonb_build_object(
    'site', p_site,
    'can_license', grp.live_is_super(me),
    'modules', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', m.module_key, 'label', m.label, 'pages', to_jsonb(m.pages),
               'licensed', coalesce(s.licensed, true), 'enabled', coalesce(s.enabled, true),
               'note', s.note, 'updated_at', s.updated_at) order by m.sort)
      from grp.modules m
      left join grp.module_switches s on s.module_key = m.module_key and s.site_node_id = p_site), '[]'::jsonb));
end $$;

-- ตั้งสวิตช์: licensed = super user เท่านั้น · enabled = admin ไซต์นั้น · null = ไม่แตะช่องนั้น
create or replace function grp.rpc_module_set(p_site uuid, p_module text, p_licensed boolean default null,
                                              p_enabled boolean default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); prev record;
begin
  if not grp.live_can_admin(me, p_site) then raise exception 'ไม่ได้เป็นผู้ดูแลไซต์นี้' using errcode = '42501'; end if;
  if p_licensed is not null and not grp.live_is_super(me) then
    raise exception 'สิทธิ์ใช้โมดูล (license) ตั้งได้เฉพาะ super user' using errcode = '42501';
  end if;
  if not exists (select 1 from grp.modules where module_key = p_module) then
    raise exception 'ไม่รู้จักโมดูล %', p_module;
  end if;
  select licensed, enabled into prev from grp.module_switches where site_node_id = p_site and module_key = p_module;
  insert into grp.module_switches (site_node_id, module_key, licensed, enabled, note, updated_by, updated_at)
  values (p_site, p_module, coalesce(p_licensed, true), coalesce(p_enabled, true), nullif(trim(p_note), ''), me, now())
  on conflict (site_node_id, module_key) do update
    set licensed = coalesce(p_licensed, grp.module_switches.licensed),
        enabled  = coalesce(p_enabled, grp.module_switches.enabled),
        note     = coalesce(nullif(trim(p_note), ''), grp.module_switches.note),
        updated_by = me, updated_at = now();
  -- เปิดครบทั้งคู่ + ไม่มีหมายเหตุ = เท่ากับไม่มีแถว ⇒ ลบทิ้ง (ทะเบียนเก็บแค่ข้อยกเว้น)
  delete from grp.module_switches
  where site_node_id = p_site and module_key = p_module and licensed and enabled and note is null;
  insert into grp.admin_log (actor, action, site_node_id, detail)
  values (me, 'module_set', p_site, jsonb_build_object('module', p_module,
          'licensed', p_licensed, 'enabled', p_enabled, 'note', p_note,
          'before', case when prev.licensed is null then null else jsonb_build_object('licensed', prev.licensed, 'enabled', prev.enabled) end));
  return grp.rpc_module_matrix(p_site);
end $$;

revoke all on function grp.rpc_my_modules(), grp.rpc_module_matrix(uuid),
  grp.rpc_module_set(uuid, text, boolean, boolean, text) from public, anon;
grant execute on function grp.rpc_my_modules(), grp.rpc_module_matrix(uuid),
  grp.rpc_module_set(uuid, text, boolean, boolean, text) to authenticated, service_role;

create or replace function public.grp_my_modules() returns jsonb
language sql stable security invoker set search_path = '' as $$ select grp.rpc_my_modules() $$;
create or replace function public.grp_module_matrix(p_site uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select grp.rpc_module_matrix(p_site) $$;
create or replace function public.grp_module_set(p_site uuid, p_module text, p_licensed boolean default null,
                                                 p_enabled boolean default null, p_note text default null) returns jsonb
language sql security invoker set search_path = '' as $$ select grp.rpc_module_set(p_site, p_module, p_licensed, p_enabled, p_note) $$;
revoke all on function public.grp_my_modules(), public.grp_module_matrix(uuid),
  public.grp_module_set(uuid, text, boolean, boolean, text) from public, anon;
grant execute on function public.grp_my_modules(), public.grp_module_matrix(uuid),
  public.grp_module_set(uuid, text, boolean, boolean, text) to authenticated;

-- ── ผล ──
select
  (select count(*) from grp.modules) as "โมดูลในทะเบียน",
  (select count(*) from grp.module_switches where not (licensed and enabled)) as "สวิตช์ที่ปิดอยู่",
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('has_perm', 'wf_profile_has_perm')
       and p.prosrc like '%grp.module_blocked%') as "ด่านโมดูลใน has_perm (ต้อง 2)";
