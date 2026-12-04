-- ══ ตรวจผล — รันได้ทุกเมื่อ (อ่านอย่างเดียว · ยกเว้นสร้าง slot ชั่วคราวที่หายเองเมื่อจบ session) ══
-- รันทีละฐาน: thai_summit_esm แล้ว thai_summit_2 · ทุกแถวต้องขึ้น ✅ (⚠️ = ยังไม่บล็อก แต่ฟีเจอร์นั้นไม่ทำงาน)

with chk(lv, item, ok, note) as (
  select 'ต้องมี', 'role authenticator login + noinherit',
         exists (select 1 from pg_roles where rolname = 'authenticator' and rolcanlogin and not rolinherit), 'API ต่อฐานด้วยตัวนี้'
  union all select 'ต้องมี', 'authenticator เป็นสมาชิก anon/authenticated/service_role',
         (select count(*) = 3 from pg_auth_members m join pg_roles a on a.oid = m.roleid join pg_roles b on b.oid = m.member
           where b.rolname = 'authenticator' and a.rolname in ('anon','authenticated','service_role')), 'สลับ role ตาม JWT'
  union all select 'ต้องมี', 'anon/authenticated ไม่ bypass RLS',
         not exists (select 1 from pg_roles where rolname in ('anon','authenticated','authenticator') and (rolbypassrls or rolsuper)), '🔴 ห้าม bypass'
  union all select 'ต้องมี', 'service_role bypassrls (เหมือน cloud)',
         exists (select 1 from pg_roles where rolname = 'service_role' and rolbypassrls and not rolcanlogin), 'edge function ฝั่ง admin'
  union all select 'ต้องมี', 'role supabase_auth_admin / supabase_storage_admin login ได้',
         (select count(*) = 2 from pg_roles where rolname in ('supabase_auth_admin','supabase_storage_admin') and rolcanlogin), 'login · ไฟล์'
  union all select 'ต้องมี', 'schema auth เป็นของ supabase_auth_admin',
         (select pg_get_userbyid(nspowner) = 'supabase_auth_admin' from pg_namespace where nspname = 'auth'), 'GoTrue migrate ได้'
  union all select 'ต้องมี', 'auth.users มีข้อมูล',
         (select count(*) > 0 from auth.users), 'ผู้ใช้เดิม login ด้วยรหัสเดิม (ฐาน DR อาจเป็น 0 ได้ ไม่เป็นไร)'
  union all select 'ต้องมี', 'schema storage + _realtime มีแล้ว',
         (select count(*) = 2 from pg_namespace where nspname in ('storage','_realtime')), '01_roles.sql'
  union all select 'ต้องมี', 'RLS ยังเปิดอยู่ (ตาราง public ที่เปิด RLS)',
         (select count(*) > 150 from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity), '🔴 ห้ามปิด RLS'
  union all select 'จอสด', 'wal_level = logical', current_setting('wal_level') = 'logical', 'ตั้งใน postgresql.conf + restart'
  union all select 'จอสด', 'role supabase_admin (superuser) สำหรับ realtime',
         exists (select 1 from pg_roles where rolname = 'supabase_admin' and rolcanlogin and rolsuper), 'ใช้กับ realtime ตัวเดียว'
  union all select 'จอสด', 'publication supabase_realtime มีตาราง',
         (select count(*) > 0 from pg_publication_tables where pubname = 'supabase_realtime'), '02_realtime_*.sql'
  union all select 'ไฟล์', 'bucket ครบ (Main 15 · DR 6)',
         case when to_regclass('storage.buckets') is null then false
              else (xpath('/row/c/text()', query_to_xml('select count(*) as c from storage.buckets', false, false, '')))[1]::text::int
                   = case current_database() when 'thai_summit_esm' then 15 when 'thai_summit_2' then 6 else -1 end end,
         '03_storage_*.sql (หลังเปิด storage ครั้งแรก)'
  union all select 'งานตั้งเวลา', 'มี pg_cron ให้ติดตั้ง',
         exists (select 1 from pg_available_extensions where name = 'pg_cron'), 'ไม่มี = cron 26 งานไม่ทำงาน'
  union all select 'แจ้งเตือน', 'มี pg_net ให้ติดตั้ง',
         exists (select 1 from pg_available_extensions where name = 'pg_net'), 'ไม่มี = แจ้งเตือน push/4M ไม่ออก (การบันทึกไม่พัง)'
)
select case when ok then '✅' when lv in ('ต้องมี') then '❌' else '⚠️' end as ผล,
       current_database() as ฐาน, lv as หมวด, item as รายการ, note as หมายเหตุ
from chk;

-- wal2json (ตัวที่ realtime ใช้อ่านความเปลี่ยนแปลง) — ลองสร้าง slot ชั่วคราว (หายเองเมื่อจบ session)
do $$
begin
  if current_setting('wal_level') <> 'logical' then
    raise notice '⚠️ wal_level ยังไม่ใช่ logical — ข้ามการลอง wal2json';
    return;
  end if;
  perform pg_create_logical_replication_slot('esm_probe_' || pg_backend_pid(), 'wal2json', true);
  raise notice '✅ wal2json ใช้ได้';
exception when others then
  raise notice '❌ wal2json ใช้ไม่ได้: % — ต้องติดตั้งแพ็กเกจ wal2json ของ PostgreSQL รุ่นนี้', sqlerrm;
end $$;
