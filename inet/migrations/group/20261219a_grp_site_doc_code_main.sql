-- ══ ระบบกรุ๊ป — รหัสเอกสารต่อไซต์ (เลขที่ใบขึ้นต้นด้วยรหัสไซต์ แทน TSAT4 ที่ฝังในโค้ด) · ฐาน Main INET (thai_summit_esm) · 2026-12-19 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261215a (grp.site_profile) · รันซ้ำได้
-- 📄 docs/modules/group-platform.md §ขั้น E5 · docs/GROUP-ADMIN-DESIGN.md §5
--
-- ปัญหา: เลขที่ใบรายงานของเสีย = 'TSAT4-PDX nnnn/MM-YY' + ช่องฝ่าย 'TSAT4' + ท้ายใบ 'BU TSAT4' ฝังในโค้ด
--   ⇒ บน INET โรงงานอื่นออกใบขึ้นต้น TSAT4 · เลข running นับแยกโรงงานอยู่แล้ว (ด่านโรงงาน) ⇒ 2 โรงงานได้ "TSAT4-PDX 0001/12-26" ซ้ำกัน
-- กติกา:
--   · grp.site_profile.doc_code = รหัสหน่วยธุรกิจบนเลขเอกสาร (ตัวอักษร/ตัวเลข 2–12 ตัว · ตัวใหญ่) · **ห้ามซ้ำข้ามไซต์** (unique)
--   · โรงงานเดิม (legacy_plant) ตั้งเป็น 'TSAT4' ให้ตั้งแต่ไฟล์นี้ ⇒ เลขที่ใบเดิมต่อเนื่อง ไม่ขึ้นรอบใหม่
--   · ไซต์ที่ยังไม่ตั้ง = จอออกเลขที่ใบไม่ได้ (ห้ามเดา/ห้ามถอยไป TSAT4) — ตั้งที่ /group-admin → 🏢 ข้อมูลไซต์
--   · เปลี่ยนรหัสแล้ว ใบเก่าคงเลขเดิม (เลขที่ = บันทึก) · ใบใหม่เริ่มนับ 0001 ของรหัสใหม่
-- ย้อน = 20261219_grp_site_doc_code.rollback_main.sql (คืน RPC บันทึกของ 15a · คอลัมน์/ค่าคงไว้ใน archive)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.site_profile') is null or to_regprocedure('grp.rpc_site_profile_save(uuid,jsonb)') is null then
    raise exception 'ยังไม่ได้รัน 20261215a (ทะเบียนไซต์)';
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

-- ── 1. คอลัมน์ + กติกา ──
alter table grp.site_profile add column if not exists doc_code text;
comment on column grp.site_profile.doc_code is
  'รหัสหน่วยธุรกิจบนเลขที่เอกสาร (เช่น TSAT4 → TSAT4-PDX 0001/12-26) · ห้ามซ้ำข้ามไซต์ · ว่าง = ไซต์นี้ออกเลขที่ใบที่มีรหัสไม่ได้';
alter table grp.site_profile drop constraint if exists site_profile_doc_code_fmt;
alter table grp.site_profile add constraint site_profile_doc_code_fmt check (doc_code is null or doc_code ~ '^[A-Z0-9]{2,12}$');
create unique index if not exists site_profile_doc_code_uq on grp.site_profile (doc_code) where doc_code is not null;

-- โรงงานเดิม = TSAT4 (ไม่ทับถ้าตั้งไว้แล้ว)
insert into grp.site_profile (node_id, doc_code)
select grp.legacy_plant(), 'TSAT4' where grp.legacy_plant() is not null
on conflict (node_id) do update set doc_code = coalesce(grp.site_profile.doc_code, excluded.doc_code);

-- ── 2. RPC บันทึก: เพิ่มช่อง doc_code (เนื้อเดิมของ 15a เก็บไว้ย้อน) ──
insert into grp.fn_backup (fn, def, kind, note)
values ('grp.rpc_site_profile_save(uuid,jsonb)', pg_get_functiondef('grp.rpc_site_profile_save(uuid,jsonb)'::regprocedure), 'site_doc_code', '19a: ช่อง doc_code')
on conflict (fn, kind) do nothing;

create or replace function grp.rpc_site_profile_save(p_site uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  f text[] := array['name_th', 'name_en', 'short_name', 'address', 'tax_id', 'logo_url', 'logo_mono_url', 'doc_code'];
  k text; bad text; v text; dup text;
begin
  if not grp.live_can_admin(me, p_site) then raise exception 'ไม่ได้เป็นผู้ดูแลไซต์นี้' using errcode = '42501'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'ค่าที่บันทึกต้องเป็น object'; end if;
  select string_agg(x, ', ') into bad from jsonb_object_keys(p_patch) x where x <> all (f);
  if bad is not null then raise exception 'ช่องที่ไม่รู้จัก: %', bad; end if;
  if p_patch ? 'doc_code' then
    v := upper(nullif(trim(p_patch ->> 'doc_code'), ''));
    if v is not null and v !~ '^[A-Z0-9]{2,12}$' then
      raise exception 'รหัสเอกสารต้องเป็นตัวอักษรอังกฤษ/ตัวเลข 2–12 ตัว ไม่มีช่องว่าง (ได้ "%")', p_patch ->> 'doc_code';
    end if;
    select o.name into dup from grp.site_profile p join public.org_nodes o on o.id = p.node_id
      where p.doc_code = v and p.node_id <> p_site;
    if dup is not null then raise exception 'รหัสเอกสาร % ถูกใช้แล้วที่ไซต์ % — เลขที่ใบจะชนกัน', v, dup; end if;
    p_patch := jsonb_set(p_patch, '{doc_code}', coalesce(to_jsonb(v), '""'::jsonb));
  end if;
  insert into grp.site_profile (node_id, updated_by) values (p_site, me) on conflict (node_id) do nothing;
  foreach k in array f loop
    if p_patch ? k then
      execute format('update grp.site_profile set %I = $1, updated_by = $2 where node_id = $3', k)
        using nullif(trim(p_patch ->> k), ''), me, p_site;
    end if;
  end loop;
  insert into grp.admin_log (actor, action, site_node_id, detail) values (me, 'site_profile_set', p_site, p_patch);
  return grp.rpc_site_profile(p_site);
end $$;
revoke all on function grp.rpc_site_profile_save(uuid, jsonb) from public, anon;
grant execute on function grp.rpc_site_profile_save(uuid, jsonb) to authenticated, service_role;

-- ── ผล ──
select
  (select doc_code from grp.site_profile where node_id = grp.legacy_plant()) as "รหัสเอกสารโรงงานเดิม (ต้อง TSAT4)",
  (select count(*) from grp.site_profile where doc_code is not null) as "ไซต์ที่ตั้งรหัสแล้ว",
  (select count(*) from pg_indexes where schemaname = 'grp' and indexname = 'site_profile_doc_code_uq') as "ห้ามซ้ำข้ามไซต์ (ต้อง 1)";
