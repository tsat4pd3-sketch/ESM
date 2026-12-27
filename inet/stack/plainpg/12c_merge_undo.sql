-- ถอดของที่ 12_merge_dr.sh ยกเข้ามา ออกจาก thai_summit_esm (ฐาน thai_summit_2 ยังอยู่ครบ) · 21/12/2026
-- 🔴 ข้อมูลที่บันทึกเพิ่มในตารางเหล่านี้ "หลังรวม" จะหายไปด้วย — ใช้ก่อนเปิดให้คนใช้เท่านั้น
-- ไม่ใช้ cascade: ถ้ามีของอื่นมาผูกแล้ว (เช่น ไฟล์กรุ๊ป) = ล้มทั้งก้อน ไม่ถอดครึ่งๆ
\set ON_ERROR_STOP on
begin;
set local lock_timeout = '20s';
do $$
declare lst text; r record; n int := 0; a bigint;
begin
  if current_database() <> 'thai_summit_esm' then raise exception 'ไฟล์นี้สำหรับ thai_summit_esm — ตอนนี้ต่ออยู่ที่ %', current_database(); end if;
  if to_regclass('archive.dr_merge_log') is null then raise exception 'ไม่มีทะเบียนการรวม — ฐานนี้ยังไม่ได้รวม ไม่มีอะไรให้ถอด'; end if;
  -- view ก่อน (ทุกตัวในคำสั่งเดียว พึ่งกันเองได้)
  for r in select k.info, string_agg(format('%I.%I', split_part(k.ident,'.',1), substr(k.ident, strpos(k.ident,'.')+1)), ', ') l
             from archive.dr_merge_log k where k.kind = 'rel' and to_regclass(format('%I.%I', split_part(k.ident,'.',1), substr(k.ident, strpos(k.ident,'.')+1))) is not null
             group by k.info order by array_position(array['m','v','r','p','S'], k.info) loop
    execute format('drop %s %s', case r.info when 'm' then 'materialized view' when 'v' then 'view' when 'S' then 'sequence' else 'table' end, r.l);
  end loop;
  select string_agg(p.oid::regprocedure::text, ', '), count(*) into lst, n
    from archive.dr_merge_log k join pg_proc p on true join pg_namespace s on s.oid = p.pronamespace
   where k.kind = 'fn' and p.prokind in ('f','p') and s.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' = k.ident;
  if lst is not null then execute 'drop routine '||lst; end if;
  select string_agg(format('%I.%I', split_part(ident,'.',1), substr(ident, strpos(ident,'.')+1)), ', ') into lst from archive.dr_merge_log where kind = 'type';
  if lst is not null then execute 'drop type '||lst; end if;
  delete from public.audit_log where id >= 1000000000; get diagnostics a = row_count;
  drop table archive.dr_merge_log;
  raise notice 'ถอดแล้ว: ฟังก์ชัน % ตัว · audit % แถว · ตาราง/วิวตามทะเบียน', n, a;
end $$;
commit;