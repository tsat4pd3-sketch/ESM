-- ══ ระบบกรุ๊ป — ปิด anon "เฉพาะของที่ยกมาจาก DR" ในฐานรวม INET (thai_summit_esm) · 2026-12-23 ══════════
-- แทน 20261207_dr_close_anon_dr.sql (เขียนไว้สำหรับฐาน DR แยก · ฐาน DR รวมเข้า thai_summit_esm แล้ว 22/12 ⇒ เลิกใช้)
-- 🔴 ห้ามรันกับ Supabase · รันก่อนไฟล์กรุ๊ปชุด Job 8 · รันซ้ำได้ไม่พัง · 📄 docs/modules/group-platform.md §ขั้น A
--
-- ทำไมแคบกว่าไฟล์เดิม: ฐานรวมมีของฝั่ง Main ปนอยู่ — ถอน anon ทั้ง schema = แตะสิทธิ์ของ Main ที่ระบบเดิมตั้งใจเปิด
--   ⇒ ไล่เฉพาะของในทะเบียนการรวม archive.dr_merge_log (ตาราง/วิว/sequence + ฟังก์ชัน ที่ 12_merge_dr.sh ยกมา)
--   · ของ Main ไม่แตะ · ไม่เปลี่ยน default privileges (ของใหม่ฝั่ง Main ยังได้สิทธิ์ตามเดิม)
-- ทำไมแค่ถอนสิทธิ์ anon ก็พอ (เหตุผลเดียวกับไฟล์เดิม): ตาราง DR เปิด RLS ครบ · policy เป็น TO public / TO anon,authenticated
--   ⇒ เว็บกรุ๊ปส่ง JWT ผู้ใช้เสมอ = role authenticated ผ่านเหมือนเดิม · ไม่มี JWT = ไม่มีสิทธิ์ในของฝั่ง DR
-- ย้อน = 20261223_dr_close_anon_merged.rollback.sql (คืนสิทธิ์จากตารางสำรอง)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐานรวม INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('archive.dr_merge_log') is null then
    raise exception 'ไม่มีทะเบียนการรวม archive.dr_merge_log — ต้องรวมฐาน (Job 12 · ACTION=merge) ก่อน';
  end if;
end $$;

-- ── 0. ของฝั่ง DR ตามทะเบียน (ที่ยังมีอยู่จริง) · temp ระดับ session (psql รันทีละคำสั่ง ห้าม on commit drop) ──
drop table if exists pg_temp._dr_rel, pg_temp._dr_fn;
create temp table _dr_rel as
  select c.oid, c.relkind, format('%I.%I', n.nspname, c.relname) as name
  from archive.dr_merge_log k
  join pg_namespace n on n.nspname = split_part(k.ident, '.', 1)
  join pg_class c on c.relnamespace = n.oid and c.relname = substr(k.ident, strpos(k.ident, '.') + 1)
  where k.kind = 'rel';
create temp table _dr_fn as
  select p.oid, p.oid::regprocedure::text as name
  from archive.dr_merge_log k
  join pg_proc p on p.prokind in ('f', 'p')
  join pg_namespace n on n.oid = p.pronamespace
  where k.kind = 'fn' and n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' = k.ident;

-- ── 1. สำรองสิทธิ์ของ anon ก่อนถอน (ครั้งแรกเท่านั้น — รันซ้ำไม่ทับของเดิม) ──
create table if not exists archive.grp_merged_dr_anon_backup (
  obj_kind  text not null,            -- table / sequence / function
  obj_name  text not null,            -- ชื่อเต็มแบบ regclass / regprocedure
  privilege text not null,
  taken_at  timestamptz not null default now(),
  primary key (obj_kind, obj_name, privilege)
);
revoke all on archive.grp_merged_dr_anon_backup from public, anon, authenticated;

insert into archive.grp_merged_dr_anon_backup (obj_kind, obj_name, privilege)
select 'table', r.name, p.priv
from _dr_rel r
cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p(priv)
where r.relkind <> 'S' and has_table_privilege('anon', r.oid, p.priv)
on conflict do nothing;

insert into archive.grp_merged_dr_anon_backup (obj_kind, obj_name, privilege)
select 'sequence', r.name, 'USAGE' from _dr_rel r
where case when r.relkind = 'S' then has_sequence_privilege('anon', r.oid, 'USAGE') else false end   -- case: กันตัววางแผนเรียกกับตารางก่อนกรองชนิด
on conflict do nothing;

-- ฟังก์ชัน: จดทั้งสิทธิ์ที่ให้ anon ตรงๆ และที่มาทาง PUBLIC (ค่าเริ่มต้นของ Postgres) — ย้อนต้องคืนให้ถูกทาง
insert into archive.grp_merged_dr_anon_backup (obj_kind, obj_name, privilege)
select 'function', f.name, case when a.grantee = 0 then 'EXECUTE_PUBLIC' else 'EXECUTE' end
from _dr_fn f join pg_proc p on p.oid = f.oid,
  lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
where a.privilege_type = 'EXECUTE' and (a.grantee = 0 or a.grantee = 'anon'::regrole)
on conflict do nothing;

-- ── 2. ถอน ──
do $$
declare r record;
begin
  -- ฟังก์ชัน: ให้ authenticated/service_role ตรงๆ ก่อน แล้วค่อยถอน PUBLIC + anon — คนที่ login ต้องเรียกได้เหมือนเดิม
  for r in select name from _dr_fn loop
    execute format('grant execute on function %s to authenticated, service_role', r.name);
    execute format('revoke execute on function %s from public, anon', r.name);
  end loop;
  for r in select name, relkind from _dr_rel loop
    if r.relkind = 'S' then
      execute format('revoke all on sequence %s from anon', r.name);
    else
      execute format('revoke all on table %s from anon', r.name);   -- รวมวิว (วิวไม่ผ่าน RLS ของผู้เรียก)
    end if;
  end loop;
end $$;

-- ── 3. ผล ──
select
  (select count(*) from archive.grp_merged_dr_anon_backup) as "สิทธิ์ anon ที่สำรองไว้",
  (select count(*) from _dr_rel) as "ตาราง/วิว/sequence ฝั่ง DR",
  (select count(*) from _dr_fn) as "ฟังก์ชันฝั่ง DR",
  (select count(*) from _dr_rel r where r.relkind <> 'S' and (has_table_privilege('anon', r.oid, 'SELECT') or has_table_privilege('anon', r.oid, 'INSERT')
     or has_table_privilege('anon', r.oid, 'UPDATE') or has_table_privilege('anon', r.oid, 'DELETE'))) as "anon ตาราง DR (ต้อง 0)",
  (select count(*) from _dr_fn f where has_function_privilege('anon', f.oid, 'EXECUTE')) as "anon ฟังก์ชัน DR (ต้อง 0)",
  (select count(*) from _dr_fn f where not has_function_privilege('authenticated', f.oid, 'EXECUTE')) as "authenticated ขาด (ต้อง 0)";
