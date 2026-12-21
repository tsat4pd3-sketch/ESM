-- ลายนิ้วมือโครงสร้างของฐาน (public + archive) — คิวรีเดียวใช้ทั้งต้นทาง/ปลายทางของ 12_merge_dr.sh · อ่านอย่างเดียว
-- คืน: kind · ident · owner (ตาราง/ฟังก์ชันที่ของชิ้นนี้สังกัด — ใช้ตัดของที่ไม่ยก) · val
-- 🔴 ต้องรันด้วย search_path = '' (ชื่อในนิยามจะระบุ schema เสมอ เทียบข้ามฐานได้) · ห้ามใส่ ; ท้ายไฟล์ (ถูกครอบด้วย COPY / CREATE TABLE AS)
with ns as (select oid, nspname from pg_catalog.pg_namespace where nspname in ('public','archive')),
ext as (select classid, objid from pg_catalog.pg_depend where deptype = 'e'),
rel as (
  select c.*, n.nspname||'.'||c.relname as id from pg_catalog.pg_class c join ns n on n.oid = c.relnamespace
  where not exists (select 1 from ext e where e.classid = 'pg_catalog.pg_class'::pg_catalog.regclass and e.objid = c.oid)),
-- sequence ของ serial/identity: owner = ตารางเจ้าของ (ไม่ยกตาราง = ไม่ยก sequence)
own as (
  select s.oid, coalesce((select t.id from pg_catalog.pg_depend d join rel t on t.oid = d.refobjid
     where d.classid = 'pg_catalog.pg_class'::pg_catalog.regclass and d.objid = s.oid and d.deptype in ('a','i')
       and d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass and s.relkind = 'S' limit 1), s.id) as owner
  from rel s where s.relkind in ('r','p','v','m','S','f')),
fn as (
  select p.*, n.nspname||'.'||p.proname||'('||pg_catalog.pg_get_function_identity_arguments(p.oid)||')' as id
  from pg_catalog.pg_proc p join ns n on n.oid = p.pronamespace
  where p.prokind in ('f','p') and not exists (select 1 from ext e where e.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass and e.objid = p.oid)),
acl as (
  select r.id, o.owner, a.* from rel r join own o on o.oid = r.oid,
    lateral pg_catalog.aclexplode(coalesce(r.relacl, pg_catalog.acldefault((case r.relkind when 'S' then 's' else 'r' end)::"char", r.relowner))) a
  union all
  select f.id, f.id, a.* from fn f, lateral pg_catalog.aclexplode(coalesce(f.proacl, pg_catalog.acldefault('f', f.proowner))) a
  union all
  select r.id||'.'||t.attname, r.id, a.* from rel r join pg_catalog.pg_attribute t on t.attrelid = r.oid and t.attnum > 0 and not t.attisdropped,
    lateral pg_catalog.aclexplode(t.attacl) a where t.attacl is not null)
select 'rel' as kind, r.id as ident, o.owner,
       concat_ws('|', r.relkind, pg_catalog.pg_get_userbyid(r.relowner), 'rls='||r.relrowsecurity, 'force='||r.relforcerowsecurity, 'ri='||r.relreplident::text, r.relpersistence, array_to_string(r.reloptions, ',')) as val
  from rel r join own o on o.oid = r.oid
union all
select 'col', r.id||'.'||a.attname, r.id, concat_ws('|', pg_catalog.format_type(a.atttypid, a.atttypmod), 'nn='||a.attnotnull, 'id='||a.attidentity::text, 'gen='||a.attgenerated::text)
  from rel r join pg_catalog.pg_attribute a on a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped where r.relkind in ('r','p','v','m','f')
union all
select 'col_default', r.id||'.'||a.attname, r.id, pg_catalog.pg_get_expr(d.adbin, d.adrelid)
  from rel r join pg_catalog.pg_attribute a on a.attrelid = r.oid and not a.attisdropped
  join pg_catalog.pg_attrdef d on d.adrelid = r.oid and d.adnum = a.attnum
union all
select 'con', r.id||'.'||c.conname, r.id, pg_catalog.pg_get_constraintdef(c.oid)
  from rel r join pg_catalog.pg_constraint c on c.conrelid = r.oid where c.contype <> 't'
union all
select 'idx', n.nspname||'.'||ic.relname, r.id, pg_catalog.pg_get_indexdef(i.indexrelid)
  from rel r join pg_catalog.pg_index i on i.indrelid = r.oid join pg_catalog.pg_class ic on ic.oid = i.indexrelid join ns n on n.oid = ic.relnamespace
union all
select 'trg', r.id||'.'||t.tgname, r.id, t.tgenabled::text||'|'||pg_catalog.pg_get_triggerdef(t.oid)
  from rel r join pg_catalog.pg_trigger t on t.tgrelid = r.oid where not t.tgisinternal
union all
select 'pol', r.id||'.'||p.polname, r.id, concat_ws('|', p.polcmd, 'perm='||p.polpermissive,
         (select string_agg(coalesce(ro.rolname, 'public'), ',' order by coalesce(ro.rolname, 'public'))
            from unnest(p.polroles) x(o) left join pg_catalog.pg_roles ro on ro.oid = x.o))
  from rel r join pg_catalog.pg_policy p on p.polrelid = r.oid
union all
select 'pol_expr', r.id||'.'||p.polname, r.id, concat_ws('|', 'using='||pg_catalog.pg_get_expr(p.polqual, p.polrelid), 'check='||pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid))
  from rel r join pg_catalog.pg_policy p on p.polrelid = r.oid
union all
select 'view_def', r.id, r.id, md5(pg_catalog.pg_get_viewdef(r.oid)) from rel r where r.relkind in ('v','m')
union all
select 'seq', s.schemaname||'.'||s.sequencename, coalesce(o.owner, s.schemaname||'.'||s.sequencename),
       concat_ws('|', s.data_type, s.start_value, s.min_value, s.max_value, s.increment_by, s.cycle, s.cache_size)
  from pg_catalog.pg_sequences s left join rel r on r.id = s.schemaname||'.'||s.sequencename left join own o on o.oid = r.oid where s.schemaname in ('public','archive')
union all
select 'seq_value', s.schemaname||'.'||s.sequencename, coalesce(o.owner, s.schemaname||'.'||s.sequencename), coalesce(s.last_value::text, '-')
  from pg_catalog.pg_sequences s left join rel r on r.id = s.schemaname||'.'||s.sequencename left join own o on o.oid = r.oid where s.schemaname in ('public','archive')
union all
select 'fn', f.id, f.id, pg_catalog.pg_get_userbyid(f.proowner)||'|'||md5(regexp_replace(pg_catalog.pg_get_functiondef(f.oid), '\s+', ' ', 'g')) from fn f
union all
select 'type', n.nspname||'.'||t.typname, n.nspname||'.'||t.typname, concat_ws('|', t.typtype,
       (select string_agg(e.enumlabel, ',' order by e.enumsortorder) from pg_catalog.pg_enum e where e.enumtypid = t.oid),
       case when t.typtype = 'd' then pg_catalog.format_type(t.typbasetype, t.typtypmod) end)
  from pg_catalog.pg_type t join ns n on n.oid = t.typnamespace
  where (t.typtype in ('e','d') or (t.typtype = 'c' and exists (select 1 from pg_catalog.pg_class c where c.oid = t.typrelid and c.relkind = 'c')))
    and not exists (select 1 from ext e where e.classid = 'pg_catalog.pg_type'::pg_catalog.regclass and e.objid = t.oid)
union all
select 'acl', a.id, a.owner, string_agg(coalesce(ro.rolname, 'PUBLIC')||':'||a.privilege_type||case when a.is_grantable then '*' else '' end, ',' order by coalesce(ro.rolname, 'PUBLIC'), a.privilege_type)
  from acl a left join pg_catalog.pg_roles ro on ro.oid = a.grantee group by a.id, a.owner
union all
select 'comment', r.id||coalesce('.'||a.attname, ''), r.id, md5(d.description)
  from rel r join pg_catalog.pg_description d on d.objoid = r.oid and d.classoid = 'pg_catalog.pg_class'::pg_catalog.regclass
  left join pg_catalog.pg_attribute a on a.attrelid = r.oid and a.attnum = d.objsubid and d.objsubid > 0 where r.relkind in ('r','p','v','m','f')
union all
select 'pub', schemaname||'.'||tablename, schemaname||'.'||tablename, 'supabase_realtime' from pg_catalog.pg_publication_tables where pubname = 'supabase_realtime'