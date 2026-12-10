-- ══ ย้อนขั้น B++ (20261210a) — คืนเนื้อฟังก์ชันเดิม · คืนสิทธิ์เรียก · คืนเจ้าของตัวที่ย้ายเพิ่ม · รันทั้ง 2 ฐาน INET · รันซ้ำได้ ══
-- 🔴 ลำดับ: ไฟล์นี้ → 20261209_grp_definer.rollback → 20261208_grp_plant_scope.rollback
do $$
declare r record; n_body int := 0; n_move int := 0;
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.fn_backup') is null then
    raise notice 'ไม่เคยรัน 20261210a — ไม่มีอะไรต้องคืน';
    return;
  end if;
  for r in select fn, def from grp.fn_backup where kind = 'body' and def is not null and to_regprocedure(fn) is not null loop
    execute r.def;                                  -- create or replace ด้วย definition เดิม (เจ้าของคงเดิม)
    n_body := n_body + 1;
  end loop;
  for r in select fn from grp.fn_backup where kind = 'revoke' and to_regprocedure(fn) is not null loop
    execute format('grant execute on function %s to public, anon, authenticated', r.fn);
  end loop;
  -- ตัวที่ย้ายเพิ่มเพราะติดแค่ net: คืนเจ้าของเดิม + คืนสถานะ "คงเดิม" ใน definer_owners
  if to_regclass('grp.definer_owners') is not null then
    for r in select d.fn, d.old_owner from grp.definer_owners d
             where d.why = 'ย้าย (ติดแค่ net · 10a)' and to_regprocedure(d.fn) is not null loop
      execute format('alter function %s owner to %I', r.fn, r.old_owner);
      update grp.definer_owners set moved = false, why = 'แตะ schema ระบบ', noted_at = now() where fn = r.fn;
      n_move := n_move + 1;
    end loop;
  end if;
  if exists (select 1 from pg_namespace where nspname = 'net') then
    execute 'revoke execute on all functions in schema net from grp_definer';
    execute 'revoke usage on schema net from grp_definer';
  end if;
  drop function if exists grp.run_per_plant(text);
  drop function if exists grp.as_plant(uuid);
  drop function if exists grp.active_plants();
  delete from grp.fn_backup where kind in ('body', 'revoke', 'move');   -- kind 'conflict' เป็นของ 20261210c
  raise notice 'คืนเนื้อฟังก์ชัน % ตัว · คืนเจ้าของ % ตัว', n_body, n_move;
end $$;
select count(*) as "ฟังก์ชันที่ยังติด grp.home() ใน body ของ net (ต้อง 0)"
from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
where ns.nspname = 'public' and p.prosrc like '%''plant_node_id'', grp.home()%';
