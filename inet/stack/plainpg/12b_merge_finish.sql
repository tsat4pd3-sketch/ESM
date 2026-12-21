-- ปิดงานรวมฐาน (อยู่ในทรานแซกชันเดียวกับ restore ของ 12_merge_dr.sh — ห้ามรันเดี่ยว) · 21/12/2026
-- ลำดับ: ① โหลดค่าที่คาด ② รวม audit ③ จอสด ④ เทียบข้อมูลทุกตาราง ⑤ เทียบโครงสร้าง/สิทธิ์ ⑥ ของเดิมฝั่ง Main ไม่เปลี่ยน ⑦ เลื่อนเลข archive ⑧ จดไว้ให้ย้อนได้
-- ไม่ตรงข้อไหน = raise ⇒ ทั้งก้อนย้อนกลับ ไม่เหลืออะไรในฐาน
set search_path = '';
set local timezone = 'UTC'; set local datestyle = 'ISO, MDY'; set local intervalstyle = 'postgres';
set local extra_float_digits = 1; set local bytea_output = 'hex';

create temp table _exp (kind text, ident text, owner text, val text);
create temp table _main_before (kind text, ident text, owner text, val text);
create temp table _data (rel text, n bigint, h text);
\copy pg_temp._exp from 'work/dr_expected.tsv'
\copy pg_temp._main_before from 'work/main_fp.tsv'
\copy pg_temp._data from 'work/dr_data.tsv'

-- ② audit_log: id ของ DR +1,000,000,000 (ดูเลขก็รู้ว่ามาจาก DR) · ตัวนับของ Main เดินต่อจากเลขเดิม ⇒ ไม่ชน และย้อนได้ด้วยช่วงเลข
do $$
declare mx bigint; n bigint; want record; got_n bigint; got_h text;
begin
  select coalesce(max(id), 0) into mx from public.audit_log;
  if mx >= 1000000000 then raise exception 'audit_log ของ Main มี id ถึง % แล้ว — เคยรวมไปแล้ว หรือค่าชดเชยไม่พอ', mx; end if;
  insert into public.audit_log (id, table_name, row_pk, action, actor, actor_uid, changed_fields, old_data, new_data, changed_at) overriding system value
    select id + 1000000000, table_name, row_pk, action, actor, actor_uid, changed_fields, old_data, new_data, changed_at from pg_temp._dr_audit;
  get diagnostics n = row_count;
  select * into want from pg_temp._data where rel = 'audit_log#cols';
  select count(*), md5(coalesce(string_agg(h, '' order by h), '')) into got_n, got_h
    from (select md5(row(id - 1000000000, table_name, row_pk, action, actor, actor_uid, changed_fields, old_data, new_data, changed_at)::text) h
          from public.audit_log where id >= 1000000000) s;
  if want is null or got_n <> want.n or got_h <> want.h then raise exception 'audit_log ของ DR ไม่ครบ/เพี้ยน: ต้นทาง % ใหม่ %', want.n, got_n; end if;
  raise notice 'audit_log: Main เดิม (id สูงสุด %) + DR % แถว', mx, n;
end $$;

-- ③ จอสด: ตารางของ DR เข้า publication ของฐานรวม
do $$
declare r record; n int := 0;
begin
  if not exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then create publication supabase_realtime; end if;
  for r in select split_part(ident, '.', 1) s, substr(ident, strpos(ident, '.') + 1) t from pg_temp._exp where kind = 'pub' loop
    execute format('alter publication supabase_realtime add table %I.%I', r.s, r.t); n := n + 1;
  end loop;
  raise notice 'จอสด: เพิ่ม % ตาราง', n;
end $$;

-- ④ ข้อมูลทุกตาราง: จำนวนแถว + checksum ต้องเท่าต้นทางเป๊ะ
do $$
declare r record; n bigint; h text; bad int := 0; t int := 0; total bigint := 0;
begin
  for r in select * from pg_temp._data where rel <> 'audit_log#cols' order by rel loop
    if to_regclass(format('%I.%I', split_part(r.rel, '.', 1), substr(r.rel, strpos(r.rel, '.') + 1))) is null then
      raise warning 'ไม่มีตาราง %', r.rel; bad := bad + 1; continue; end if;
    execute format('select count(*), md5(coalesce(string_agg(h, '''' order by h), '''')) from (select md5(x::text) h from %I.%I x) s',
                   split_part(r.rel, '.', 1), substr(r.rel, strpos(r.rel, '.') + 1)) into n, h;
    if n <> r.n or h <> r.h then raise warning 'ข้อมูลไม่ตรง % — ต้นทาง % แถว · ใหม่ % แถว', r.rel, r.n, n; bad := bad + 1; end if;
    t := t + 1; total := total + n;
  end loop;
  if bad > 0 then raise exception 'ข้อมูลไม่ตรง % ตาราง — ยกเลิกทั้งหมด', bad; end if;
  raise notice 'ข้อมูลตรงทุกตาราง: % ตาราง · % แถว (+audit)', t, total;
end $$;

-- ⑤⑥ โครงสร้าง + สิทธิ์
create temp table _got as
-- @FINGERPRINT@ (12_merge_dr.sh แทรก 12a_fingerprint.sql ตรงนี้)
;
create temp table _diff as
  select 'DR' as side, e.kind, e.ident, e.val as want, g.val as got from pg_temp._exp e
    left join pg_temp._got g on g.kind = e.kind and g.ident = e.ident where g.val is distinct from e.val or g.ident is null
  union all
  select 'MAIN', e.kind, e.ident, e.val, g.val from pg_temp._main_before e
    left join pg_temp._got g on g.kind = e.kind and g.ident = e.ident
   where (g.val is distinct from e.val or g.ident is null) and e.kind <> 'seq_value';
do $$
declare r record; hard int := 0; soft int := 0; is_soft boolean;
begin
  for r in select * from pg_temp._diff order by side, kind, ident loop
    -- นิยามเป็นข้อความ (Postgres เขียนวงเล็บ/cast ใหม่ตอนสร้างซ้ำได้) = เตือนให้คนดู · ของหาย/สิทธิ์/RLS/ฟังก์ชันต่าง = ล้ม
    is_soft := r.side = 'DR' and r.got is not null and r.kind in ('col_default','con','idx','pol_expr','view_def','seq_value','trg');
    if is_soft then soft := soft + 1; else hard := hard + 1; end if;
    if hard + soft <= 60 then
      raise warning '% % % % | เดิม: % | ใหม่: %', case when is_soft then 'ต่างที่ข้อความ' else 'ไม่ตรง' end, r.side, r.kind, r.ident, left(r.want, 300), coalesce(left(r.got, 300), '(ไม่มี)');
    end if;
  end loop;
  if hard > 0 then raise exception 'โครงสร้าง/สิทธิ์ไม่ตรง % จุด — ยกเลิกทั้งหมด', hard; end if;
  raise notice 'โครงสร้าง+สิทธิ์ตรง: DR % รายการ · Main เดิมไม่เปลี่ยน % รายการ · ต่างแค่ข้อความ % จุด',
    (select count(*) from pg_temp._exp), (select count(*) from pg_temp._main_before), soft;
end $$;

-- ⑦ archive ของ audit ใช้ค่าชดเชยเดียวกัน (ตรวจข้อมูลไปแล้วข้างบนก่อนเลื่อน)
do $$ begin
  if to_regclass('archive.audit_log_aged') is not null
     and exists (select 1 from pg_temp._exp where kind = 'rel' and ident = 'archive.audit_log_aged') then
    update archive.audit_log_aged set id = id + 1000000000 where id < 1000000000;
  end if;
end $$;

-- ⑧ จดของที่ยกมา (12c_merge_undo.sql ใช้ถอด — ถอดเฉพาะที่อยู่ในทะเบียนนี้)
create table archive.dr_merge_log (kind text not null, ident text not null, info text, merged_at timestamptz not null default now(), primary key (kind, ident));
comment on table archive.dr_merge_log is 'ของที่ยกมาจาก thai_summit_2 ตอนรวมฐาน INET (12_merge_dr.sh) — ใช้ถอดกลับ · ห้ามแก้มือ';
insert into archive.dr_merge_log (kind, ident, info)
  select kind, ident, left(val, 1) from pg_temp._exp where kind = 'rel' and owner = ident
  union all select kind, ident, null from pg_temp._exp where kind in ('fn', 'type');
alter table archive.dr_merge_log enable row level security;