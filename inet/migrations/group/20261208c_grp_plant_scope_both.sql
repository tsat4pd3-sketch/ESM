-- ══ ระบบกรุ๊ป ขั้น B-3 — ทุกตารางรู้ว่าแถวเป็นของโรงงานไหน + ด่านโรงงาน · รันทั้ง 2 ฐาน INET · 2026-12-08 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261208a (และ 20261208b สำหรับฐาน Main) · รันซ้ำได้ไม่พัง
-- 📄 docs/modules/group-platform.md §ขั้น B
--
-- ทำอะไร (ต่อตาราง public ที่เปิด RLS · ยกเว้นทะเบียนกลาง):
--   1. เพิ่ม `plant_node_id uuid` — แถวเดิมทั้งหมด = โรงงานเดิม (ค่าคงที่ ⇒ ไม่เขียนทับทั้งตาราง · ตารางใหญ่ก็เร็ว)
--      แถวใหม่ = `grp.default_plant()` (โรงงานบ้านของคนบันทึก · จอไม่ต้องส่งค่า)
--   2. ด่านแบบ "ต้องผ่านด้วย" (AS RESTRICTIVE) 4 ตัว — ซ้อนบน policy เดิมโดยไม่แตะของเดิมสักตัว:
--        อ่าน = แถวของโรงงานที่เห็นได้ · เพิ่ม/แก้/ลบ = แถวของโรงงานที่แก้ได้ (แก้ต้องผ่านทั้งแถวเดิมและแถวใหม่)
--   3. ทะเบียนกลาง: ไม่มีคอลัมน์โรงงาน · ทุกคนอ่านได้ตาม policy เดิม · แก้ได้เฉพาะคนที่แก้โรงงานเดิมได้ (grp.is_central)
--   4. วิวทั้งหมดใน public = security_invoker (ไม่งั้นวิววิ่งด้วยสิทธิ์เจ้าของ = ข้ามด่านโรงงาน)
-- service_role / postgres / supabase_admin ข้าม RLS อยู่แล้ว (edge function · cron · realtime) — ไม่กระทบ
-- ทุกด่านมี `grp.is_system()` นำหน้า = ฟังก์ชัน DEFINER ของ grp_definer ที่ระบบเรียก (ไม่มีผู้ใช้) ผ่านได้ — 20261209a
-- ย้อน = 20261208_grp_plant_scope.rollback_both.sql (ถอดด่าน · คงคอลัมน์ไว้)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐานรวม INET (thai_summit_esm) เท่านั้น — ฐาน DR รวมเข้ามาแล้ว 22/12 · ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.default_plant()') is null then
    raise exception 'ยังไม่ได้รัน 20261208a_grp_core_both.sql';
  end if;
  if current_database() = 'thai_summit_esm' and to_regprocedure('grp.access_token_hook(jsonb)') is null then
    raise exception 'ฐาน Main ต้องรัน 20261208b_grp_claims_main.sql ก่อน';
  end if;
end $$;

-- ── ทะเบียนกลางของทั้งกลุ่ม (ไม่แยกโรงงาน) — เพิ่ม/ถอดที่นี่ที่เดียว ──
create table if not exists grp.shared_tables (
  db_name    text not null,
  table_name text not null,
  why        text not null,
  primary key (db_name, table_name)
);
revoke all on grp.shared_tables from public, anon, authenticated;

insert into grp.shared_tables (db_name, table_name, why) values
  ('thai_summit_esm', 'permission_catalog', 'ทะเบียนคีย์สิทธิ์'),
  ('thai_summit_esm', 'role_permissions',   'ชุดสิทธิ์ของ role ใช้ร่วมทั้งกลุ่ม'),
  ('thai_summit_esm', 'nav_groups',         'หมวดเมนู'),
  ('thai_summit_esm', 'companies',          'ทะเบียนบริษัทในเครือ'),
  ('thai_summit_esm', 'cost_centers',       'รหัส CC ทั้งเครือ (unique ทั้งกลุ่ม)'),
  ('thai_summit_esm', 'org_divisions',      'ทะเบียนฝ่าย'),
  ('thai_summit_esm', 'grades',             'ทะเบียน HR กลาง'),
  ('thai_summit_esm', 'positions',          'ทะเบียน HR กลาง'),
  ('thai_summit_esm', 'leave_types',        'ทะเบียน HR กลาง'),
  ('thai_summit_esm', 'kpi_catalog',        'แคตตาล็อก KPI กลาง'),
  ('thai_summit_esm', 'kpi_standard_items', 'มาตรฐาน KPI ของกลุ่ม'),
  ('thai_summit_esm', 'skill_exp_config',   'เกณฑ์ EXP กลาง'),
  ('thai_summit_esm', 'notification_rules', 'กฎแจ้งเตือน (ตัวกรองผู้รับอยู่ที่ notify_recipients)'),
  ('thai_summit_esm', 'org_nodes',          'ผังองค์กร — ด่านแก้แยกใน 20261208b'),
  ('thai_summit_esm', 'org_assignments',    'การมอบหมาย — ด่านแก้แยกใน 20261208b')
on conflict do nothing;
insert into grp.shared_tables (db_name, table_name, why) values
  ('thai_summit_esm', 'uom_units',               'หน่วยนับ'),
  ('thai_summit_esm', 'integration_kinds',       'ชนิดการเชื่อมต่อ'),
  ('thai_summit_esm', 'energy_emission_factors', 'ค่าแปลงคาร์บอนระดับประเทศ'),
  ('thai_summit_esm', 'process_types',           'ชนิดกระบวนการ (แกนวิศวกรรมกลาง)'),
  ('thai_summit_esm', 'audit_log_retention',     'ตั้งค่าเก็บ log')
on conflict do nothing;

-- ── ตัวติดด่านรายตาราง (เรียกซ้ำได้ · ใช้กับตารางใหม่ในอนาคตด้วย: select grp.scope_table('public.x')) ──
create or replace function grp.scope_table(p_tbl regclass) returns text
language plpgsql set search_path = '' as $$
declare
  t text := p_tbl::text;
  w text := '(select grp.is_system()) or plant_node_id = any ((select grp.write())::uuid[])';
begin
  execute format('alter table %s add column if not exists plant_node_id uuid default %L', t, grp.legacy_plant());
  execute format('alter table %s alter column plant_node_id set default grp.default_plant()', t);
  execute format('comment on column %s.plant_node_id is %L', t,
    'ระบบกรุ๊ป: โรงงานเจ้าของแถว (org_nodes kind=plant ฝั่ง Main) · เฉพาะฐาน INET');
  execute format('drop policy if exists grp_plant_sel on %s', t);
  execute format('drop policy if exists grp_plant_ins on %s', t);
  execute format('drop policy if exists grp_plant_upd on %s', t);
  execute format('drop policy if exists grp_plant_del on %s', t);
  execute format('create policy grp_plant_sel on %s as restrictive for select to public using ((select grp.is_system()) or plant_node_id = any ((select grp.see())::uuid[]))', t);
  execute format('create policy grp_plant_ins on %s as restrictive for insert to public with check (%s)', t, w);
  execute format('create policy grp_plant_upd on %s as restrictive for update to public using (%s) with check (%s)', t, w, w);
  execute format('create policy grp_plant_del on %s as restrictive for delete to public using (%s)', t, w);
  return t;
end $$;

-- ทะเบียนกลาง: อ่านตามเดิม · แก้ได้เฉพาะ grp.is_central() (ผัง/มอบหมายมีด่านของตัวเองแล้ว)
create or replace function grp.share_table(p_tbl regclass) returns text
language plpgsql set search_path = '' as $$
declare t text := p_tbl::text;
begin
  execute format('drop policy if exists grp_central_ins on %s', t);
  execute format('drop policy if exists grp_central_upd on %s', t);
  execute format('drop policy if exists grp_central_del on %s', t);
  execute format('create policy grp_central_ins on %s as restrictive for insert to public with check (grp.is_system() or grp.is_central())', t);
  execute format('create policy grp_central_upd on %s as restrictive for update to public using (grp.is_system() or grp.is_central()) with check (grp.is_system() or grp.is_central())', t);
  execute format('create policy grp_central_del on %s as restrictive for delete to public using (grp.is_system() or grp.is_central())', t);
  return t;
end $$;
revoke all on function grp.scope_table(regclass), grp.share_table(regclass) from public, anon, authenticated;

-- ── ลงมือ ──
do $$
declare
  r record;
  n_scoped int := 0; n_shared int := 0; n_skip int := 0;
begin
  for r in
    select c.oid::regclass as tbl, c.relname, c.relrowsecurity,
           exists (select 1 from grp.shared_tables s
                   where s.db_name = current_database() and s.table_name = c.relname) as is_shared
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
    where ns.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
    order by c.relname
  loop
    if not r.relrowsecurity then
      n_skip := n_skip + 1;
      raise warning 'ข้าม % — ตารางไม่ได้เปิด RLS (ด่านโรงงานไม่มีผล) ต้องตัดสินเป็นรายตาราง', r.relname;
    elsif r.is_shared then
      if r.relname not in ('org_nodes', 'org_assignments') then perform grp.share_table(r.tbl); end if;
      n_shared := n_shared + 1;
    else
      perform grp.scope_table(r.tbl);
      n_scoped := n_scoped + 1;
    end if;
  end loop;
  raise notice 'ติดด่านโรงงาน % ตาราง · ทะเบียนกลาง % · ข้าม %', n_scoped, n_shared, n_skip;
end $$;

-- ── profiles: เห็น/แก้แถวของตัวเองได้เสมอ (ไม่งั้นคนดูอย่างเดียว/บัญชีที่ย้ายโรงงาน โหลดแอปไม่ขึ้น) ──
do $$
begin
  if to_regclass('public.profiles') is not null then
    execute 'drop policy if exists grp_plant_sel on public.profiles';
    execute 'drop policy if exists grp_plant_upd on public.profiles';
    execute 'create policy grp_plant_sel on public.profiles as restrictive for select to public
               using ((select grp.is_system()) or id = (select auth.uid()) or plant_node_id = any ((select grp.see())::uuid[]))';
    execute 'create policy grp_plant_upd on public.profiles as restrictive for update to public
               using ((select grp.is_system()) or id = (select auth.uid()) or plant_node_id = any ((select grp.write())::uuid[]))
               with check ((select grp.is_system()) or id = (select auth.uid()) or plant_node_id = any ((select grp.write())::uuid[]))';
  end if;
end $$;

-- ── ฐาน Main: profiles / employees ย้ายโหนด = ย้ายโรงงานตาม + ตั้งค่าแถวเดิมตามโหนดที่ผูกอยู่ ──
do $$
declare t text;
begin
  if current_database() <> 'thai_summit_esm' then return; end if;
  foreach t in array array['profiles', 'employees'] loop
    execute format('drop trigger if exists grp_stamp_plant on public.%I', t);
    execute format('create trigger grp_stamp_plant before insert or update of org_node_id on public.%I
                    for each row execute function grp.stamp_plant_from_node()', t);
    execute format('update public.%I x set plant_node_id = grp.plant_of(x.org_node_id)
                    where x.org_node_id is not null and grp.plant_of(x.org_node_id) is not null
                      and x.plant_node_id is distinct from grp.plant_of(x.org_node_id)', t);
  end loop;
end $$;

-- ── วิว: ให้วิ่งด้วยสิทธิ์ของผู้เรียก (ด่านโรงงานของตารางข้างใต้จึงมีผล) ──
-- จดเฉพาะตัวที่เราเปลี่ยน (วิว Main ทั้ง 4 ตัวเป็น invoker อยู่แล้ว · DR 8 ตัวยังไม่เป็น) ⇒ rollback คืนเฉพาะตัวที่จดไว้
create table if not exists grp.changed_views (view_name text primary key, changed_at timestamptz not null default now());
revoke all on grp.changed_views from public, anon, authenticated;
do $$
declare r record; n int := 0;
begin
  for r in select c.oid::regclass as v from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
           where ns.nspname = 'public' and c.relkind = 'v'
             and not coalesce('security_invoker=true' = any (c.reloptions), false)
  loop
    execute format('alter view %s set (security_invoker = true)', r.v);
    insert into grp.changed_views (view_name) values (r.v::text) on conflict do nothing;
    n := n + 1;
  end loop;
  raise notice 'วิว % ตัว = security_invoker', n;
end $$;

-- ── ผล + สิ่งที่ยังรั่วได้ (ต้องไล่ทีละตัวก่อนนำร่องโรงงานที่ 2) ──
select
  (select count(*) from pg_policies where schemaname = 'public' and policyname = 'grp_plant_sel') as "ติดด่านโรงงาน",
  (select count(*) from grp.shared_tables where db_name = current_database()) as "ทะเบียนกลาง",
  (select count(*) from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public' and c.relkind = 'm') as "matview ต้องไล่",
  (select count(*) from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public' and p.prosecdef) as "definer ต้องไล่",
  (select count(*) from information_schema.columns
     where table_schema = 'public' and column_name = 'plant_node_id') as "มีคอลัมน์โรงงาน";
