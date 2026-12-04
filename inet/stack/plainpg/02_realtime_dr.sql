-- ══ ② จอสด (realtime) — publication ของฐาน thai_summit_2 (DR · Product DB) · 2026-12-04 ══════════════════════════════
-- ใครรัน: INET (superuser) · ต่อฐาน **thai_summit_2** เท่านั้น · หลัง 01_roles.sql
-- ต้องมีก่อน: wal_level = logical + ติดตั้ง wal2json (realtime อ่านความเปลี่ยนแปลงผ่าน plugin นี้)
-- รายชื่อตารางลอกจาก Supabase จริง (pg_publication_tables 04/12) — ต้องตรงกับ src/utils/realtimeTables.js
-- ══════════════════════════════════════════════════════════════════════════════════════════════
do $$
begin
  if current_database() <> 'thai_summit_2' then
    raise exception 'ไฟล์นี้สำหรับฐาน thai_summit_2 — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'public.child_lot_requests',
    'public.defect_logs',
    'public.downtime_logs',
    'public.improvements',
    'public.inspections',
    'public.kanban_scans',
    'public.kanban_standards',
    'public.kanban_targets',
    'public.line_stock_transactions',
    'public.material_requests',
    'public.monitor_board_parts',
    'public.monitor_boards',
    'public.monitor_cells',
    'public.mtn_orders',
    'public.plating_orders',
    'public.prod_orders',
    'public.production_sessions',
    'public.quality_bin_records',
    'public.rack_requests',
    'public.scrap_reports',
    'public.stock_receipts'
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
