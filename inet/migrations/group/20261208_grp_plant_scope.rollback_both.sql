-- ══ ย้อนขั้น B (ด่านโรงงาน) — ถอดด่านทุกตัวที่ grp ใส่ · คงคอลัมน์ plant_node_id ไว้ (ไม่มีผลกับของเดิม) ══
-- 🔴 ฐาน Main: ถอด env GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_* ออกจาก esm-auth "ก่อน" รันไฟล์นี้
--    (ไฟล์นี้ไม่ลบฟังก์ชัน hook — แต่ถอด env ก่อนเสมอ เผื่อรันไฟล์ลบ schema ตามทีหลัง)
-- รันได้ทั้ง 2 ฐาน INET · รันซ้ำได้
-- ขั้น B+ (20261209a) ต้องคืนเจ้าของฟังก์ชันก่อนถอด policy grp_definer_all — ทำให้ในตัวที่นี่ (ซ้ำกับไฟล์ rollback ของมันได้ ไม่พัง)
do $$
declare r record;
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') or to_regclass('grp.definer_owners') is null then return; end if;
  for r in select d.fn, d.old_owner from grp.definer_owners d
           where d.moved and to_regprocedure(d.fn) is not null
             and (select o.rolname from pg_proc p join pg_roles o on o.oid = p.proowner where p.oid = to_regprocedure(d.fn)) = 'grp_definer'
  loop
    execute format('alter function %s owner to %I', r.fn, r.old_owner);
  end loop;
  delete from grp.definer_owners;
end $$;
do $$
declare r record; n int := 0;
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  for r in select schemaname, tablename, policyname from pg_policies
           where schemaname = 'public' and policyname ~ '^grp_'
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    n := n + 1;
  end loop;
  for r in select c.oid::regclass as t from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
           join pg_attribute a on a.attrelid = c.oid and a.attname = 'plant_node_id' and not a.attisdropped
           where ns.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format('alter table %s alter column plant_node_id drop default', r.t);
  end loop;
  for r in select tgrelid::regclass as t from pg_trigger where tgname = 'grp_stamp_plant' loop
    execute format('drop trigger grp_stamp_plant on %s', r.t);
  end loop;
  if to_regclass('grp.changed_views') is not null then
    for r in select view_name from grp.changed_views where to_regclass(view_name) is not null loop
      execute format('alter view %s reset (security_invoker)', r.view_name);   -- คืนเฉพาะตัวที่ขั้น B เปลี่ยน
    end loop;
    delete from grp.changed_views;
  end if;
  raise notice 'ถอดด่าน grp % ตัว', n;
end $$;
select count(*) as "ด่าน grp ที่เหลือ (ต้อง 0)" from pg_policies where schemaname = 'public' and policyname ~ '^grp_';
