-- ══ ② จอสด (realtime) — publication ของฐาน thai_summit_esm (Main · MAIN) · 2026-12-04 ══════════════════════════════
-- ใครรัน: INET (superuser) · ต่อฐาน **thai_summit_esm** เท่านั้น · หลัง 01_roles.sql
-- ต้องมีก่อน: wal_level = logical + ติดตั้ง wal2json (realtime อ่านความเปลี่ยนแปลงผ่าน plugin นี้)
-- รายชื่อตารางลอกจาก Supabase จริง (pg_publication_tables 04/12) — ต้องตรงกับ src/utils/realtimeTables.js
-- ══════════════════════════════════════════════════════════════════════════════════════════════
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน thai_summit_esm — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'public.daily_production_logs',
    'public.four_m_logs',
    'public.line_helpers',
    'public.lpa_audits',
    'public.meeting_action_items',
    'public.notifications',
    'public.npi_change_requests',
    'public.npi_parts',
    'public.npi_tasks',
    'public.ojt_trainings',
    'public.pe_change_requests',
    'public.qa_capa',
    'public.qa_customer_claims',
    'public.qa_fme_obligations',
    'public.qa_inspection_sheets',
    'public.qa_ncr',
    'public.role_permissions',
    'public.user_feedback',
    'public.wip_replenish_requests'
  ] loop
    if to_regclass(t) is null then
      raise warning 'ไม่มีตาราง % ในฐานนี้ — ข้าม', t;
    elsif not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                      and format('%I.%I', schemaname, tablename) = t) then
      execute format('alter publication supabase_realtime add table %s', t);
    end if;
  end loop;
end $$;

select count(*) as "ตารางในจอสด" from pg_publication_tables where pubname = 'supabase_realtime';
