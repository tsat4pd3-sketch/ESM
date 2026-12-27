-- ══ ย้อน 20261224a (4 แกน · Authorization รวมที่ grp.user_access) · ฐาน Main INET (thai_summit_esm) · 2026-12-24 ══
-- คืน: เนื้อฟังก์ชันเดิมจาก grp.fn_backup (kind = user_access) เป๊ะ · ถอด RPC/ตัวห่อใหม่
-- ข้อมูล: แถว admin/view ใน grp.user_access คัดกลับเข้า grp.site_admins / grp.overview_nodes (ทับช่วงวันที่/หมายเหตุให้ตรง)
--   · แถวระดับ edit ไม่มีที่อยู่ในของเดิม = ไม่มีผลหลังย้อน (ตารางคงไว้ · รัน 20261224a ซ้ำแล้วใช้ต่อ)
--   · ระหว่างย้อน ถ้าแก้ผู้ดูแลที่ /group-admin แล้วรัน 20261224a ซ้ำ = ต้องตั้งรายการที่แก้ใหม่ (ธง backfill อยู่แล้ว ไม่ดึงซ้ำ)
-- บัตรที่ออกไปแล้วยังเป็นแบบใหม่จนหมดอายุ (~1 ชม.)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

do $$
declare r record; n int := 0;
begin
  if to_regclass('grp.user_access') is not null then
    insert into grp.site_admins (site_node_id, profile_id, starts_on, ends_on, note, created_at, created_by)
    select a.node_id, a.profile_id, a.starts_on, a.ends_on, a.note, a.created_at, a.created_by
    from grp.user_access a join public.org_nodes n on n.id = a.node_id and n.kind in ('plant', 'company')
    where a.level = 'admin'
    on conflict (site_node_id, profile_id) do update
      set starts_on = excluded.starts_on, ends_on = excluded.ends_on, note = excluded.note;
    delete from grp.site_admins s
     where not exists (select 1 from grp.user_access a where a.level = 'admin' and a.node_id = s.site_node_id and a.profile_id = s.profile_id);
    insert into grp.overview_nodes (profile_id, node_id, note, created_at, created_by)
    select a.profile_id, a.node_id, a.note, a.created_at, a.created_by from grp.user_access a where a.level = 'view'
    on conflict (profile_id, node_id) do update set note = excluded.note;
    delete from grp.overview_nodes o
     where not exists (select 1 from grp.user_access a where a.level = 'view' and a.node_id = o.node_id and a.profile_id = o.profile_id);
  end if;
  for r in select fn, def from grp.fn_backup where kind = 'user_access' and def is not null loop
    execute r.def;
    n := n + 1;
  end loop;
  delete from grp.fn_backup where kind = 'user_access';
  raise notice 'คืนฟังก์ชันเดิม % ตัว', n;
end $$;

drop function if exists public.grp_user_access(uuid);
drop function if exists public.grp_user_access_set(uuid, uuid, text, date, date, text);
drop function if exists public.grp_user_access_remove(uuid);
drop function if exists grp.rpc_user_access(uuid);
drop function if exists grp.rpc_user_access_set(uuid, uuid, text, date, date, text);
drop function if exists grp.rpc_user_access_remove(uuid);
drop function if exists grp.access_live(uuid);

select 'ย้อน 4 แกน (Authorization) แล้ว' as "ผล",
  (select count(*) from grp.site_admins) as "admin ไซต์ (ตารางเดิม)",
  (select count(*) from grp.overview_nodes) as "ผูกดูภาพรวม (ตารางเดิม)",
  (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where (s.nspname = 'public' and p.proname like 'grp_user_access%') or (s.nspname = 'grp' and p.proname in ('rpc_user_access', 'rpc_user_access_set', 'rpc_user_access_remove', 'access_live'))) as "ฟังก์ชันใหม่ที่เหลือ (ต้อง 0)";
