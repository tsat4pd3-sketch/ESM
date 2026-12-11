-- 2026-12-10 · หลัก · DR (ชื่อในจอ Supabase "Product DB" · eyhclzkifitbhbljgoav)
-- realtime: บอร์ดสโตร์ (HeijunkaKanban · Store Raw/Semi/Purchase › Receiving/Issuing · /store-dashboard)
--   subscribe ใบเบิกวัตถุดิบล็อต 3 ขั้น (ทะเบียน src/utils/realtimeTables.js)
--   เดิมบอร์ดไม่มี realtime เลย — เครื่องอื่นหยิบ/ส่ง/ไลน์กดรับ แล้วบอร์ดนี้ไม่เห็นจนกว่าจะเปิดหน้าใหม่
-- publication เท่านั้น · ไม่แตะ schema/RLS · idempotent
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                  and schemaname = 'public' and tablename = 'raw_withdrawal_requests') then
    alter publication supabase_realtime add table public.raw_withdrawal_requests;
  end if;
end $$;

-- ตรวจผล:
--   select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'raw_withdrawal_requests';
-- ROLLBACK (revert โค้ดก่อน แล้วค่อยรัน):
--   alter publication supabase_realtime drop table public.raw_withdrawal_requests;
