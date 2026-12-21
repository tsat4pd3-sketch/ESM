-- ของเพิ่มสำหรับซ้อม 12_merge_dr.sh (ข้อมูลปลอม) · รันทั้ง 2 ฐาน แยกด้วยชื่อฐาน
select current_database() = 'thai_summit_esm' as is_esm \gset
\if :is_esm
  -- สิทธิ์ตั้งต้นแบบ Supabase: ตารางใหม่แถมสิทธิ์ให้ anon — ต้องไม่ติดไปกับตารางที่ยกมา
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon;
  create function public.esm_benefits_rollup(p_from date) returns int language sql as $$ select 1 $$;
\else
  create function public.esm_benefits_rollup(p_from date) returns int language sql as $$ select 2 $$;
  create type public.part_kind as enum ('a','b');
  create sequence public.lone_seq start 500; select nextval('public.lone_seq');
  create table public.integration_sources (id int generated always as identity primary key, code text, secret text, kind public.part_kind default 'a', n numeric(8,3), f float8, twice numeric generated always as (n * 2) stored);
  alter table public.integration_sources enable row level security;
  create policy src_read on public.integration_sources for select to authenticated using (true);
  revoke all on public.integration_sources from anon, authenticated; grant select (id, code) on public.integration_sources to authenticated;
  insert into public.integration_sources(code, secret, n, f) values (E'tab\there', E'back\\slash "q" \n บรรทัดใหม่ ไทย', 1.5, 0.1), ('fn text: public.fn_audit()', null, null, 1e-9);
  create materialized view public.mv_mc as select count(*) n from public.machines;
  create view public.v_two as select * from public.v_ct_history;
  create function public.only_service() returns int language sql security definer as $$ select 7 $$;
  revoke all on function public.only_service() from public; grant execute on function public.only_service() to service_role;
  create function public.attach_audit() returns void language plpgsql as $$ begin execute 'create trigger x after insert on public.t for each row execute function public.fn_audit()'; end $$;
  comment on table public.machines is 'เครื่องจักร';
  create table archive.old_shots as select g id, 'x'||g v from generate_series(1,50) g;
  alter table public.machines replica identity full;
\endif