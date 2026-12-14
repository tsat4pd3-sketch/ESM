-- ══ ย้อน D4 (ปฏิทินถอยใช้ของกรุ๊ป) · ฐาน Main INET (thai_summit_esm) · 2026-12-17 ══
-- คืนด่านอ่านของ 08c (เห็นเฉพาะโรงงานที่เห็น) · ลบ RPC/ตัวช่วย · คงแถวที่ไซต์คัดลอกไปแล้ว (เป็นปฏิทินของไซต์นั้นจริง) · คงค่า calendar_template
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.rpc_calendar_template_set(uuid)') is not null then
    raise exception 'จอแม่แบบกรุ๊ป (18a) ยังติดตั้งอยู่ — รัน 20261218_grp_template_admin.rollback_both.sql ก่อน';
  end if;
end $$;

drop policy if exists grp_plant_sel on public.company_calendar;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'company_calendar' and column_name = 'plant_node_id') then
    execute 'create policy grp_plant_sel on public.company_calendar as restrictive for select to public
               using ((select grp.is_system()) or plant_node_id = any ((select grp.see())::uuid[]))';
  end if;
end $$;

drop function if exists public.grp_calendar_source();
drop function if exists public.grp_calendar_adopt();
drop function if exists grp.rpc_calendar_source();
drop function if exists grp.rpc_calendar_adopt();
drop function if exists grp.plant_has_calendar(uuid);
drop function if exists grp.calendar_template();

select
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'company_calendar'
     and policyname = 'grp_plant_sel' and qual like '%calendar_template%') as "ด่านถอยที่เหลือ (ต้อง 0)",
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname = 'grp' and p.proname in ('calendar_template', 'plant_has_calendar', 'rpc_calendar_source', 'rpc_calendar_adopt'))
        or (n.nspname = 'public' and p.proname in ('grp_calendar_source', 'grp_calendar_adopt'))) as "ฟังก์ชัน D4 ที่เหลือ (ต้อง 0)";
