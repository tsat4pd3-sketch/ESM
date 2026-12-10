-- ══ ย้อนขั้น B+ (เจ้าของฟังก์ชัน DEFINER) — คืนเจ้าของเดิมทุกตัวที่ 20261209a ย้ายไป · รันทั้ง 2 ฐาน INET · รันซ้ำได้ ══
-- 🔴 ต้องรันไฟล์นี้ "ก่อน" 20261208_grp_plant_scope.rollback_both.sql (ไฟล์นั้นถอด policy grp_definer_all
--    ถ้าเจ้าของยังเป็น grp_definer = ฟังก์ชันเห็นตารางว่างทันที) — ไฟล์นั้นเรียกไฟล์นี้ซ้ำให้อีกชั้นแล้ว
do $$
declare r record; n int := 0;
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.definer_owners') is null then
    raise notice 'ไม่เคยรัน 20261209a — ไม่มีอะไรต้องคืน';
    return;
  end if;
  for r in select d.fn, d.old_owner from grp.definer_owners d
           where d.moved and to_regprocedure(d.fn) is not null
             and (select o.rolname from pg_proc p join pg_roles o on o.oid = p.proowner where p.oid = to_regprocedure(d.fn)) = 'grp_definer'
  loop
    execute format('alter function %s owner to %I', r.fn, r.old_owner);
    n := n + 1;
  end loop;
  delete from grp.definer_owners;
  raise notice 'คืนเจ้าของเดิม % ตัว', n;
end $$;
select count(*) as "ฟังก์ชันที่ grp_definer ยังเป็นเจ้าของ (ต้อง 0)"
from pg_proc p join pg_roles o on o.oid = p.proowner where o.rolname = 'grp_definer';
