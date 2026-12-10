-- ══ ตัดสายที่ฐานสำเนาบน INET ยิงกลับไปหา Supabase ตัวจริง (09/12/2026) ══
-- ปัญหา: ฟังก์ชันใน public ที่ copy มา ฝัง URL `https://<project>.supabase.co/functions/v1/...` ไว้ แล้วยิงด้วย pg_net
--   · trg_notify_push (notifications)            → send-push ของจริง = push เด้งมือถือคนจริง
--   · trg_notify_skill_levelup / four_m_wf_notify / *_scan → send-event-notification ของจริง
--     = เขียนแจ้งเตือนลงฐานจริง + อาจส่ง Telegram จริง
--   ⇒ ทดสอบบน INET (อนุมัติ 4M · ขึ้นขั้นทักษะ · สร้างแจ้งเตือน) จะ "รั่ว" ไปถึงคนที่ใช้ระบบจริง
-- ทำ: เปลี่ยน host ใน URL เป็นที่อยู่ปลายตัน (127.0.0.1:9) — pg_net ยิงไม่ถึงที่ไหน ล้มเงียบ ไม่ทำ transaction ล้ม
--   ตัวฟังก์ชันยังอยู่ครบ (แค่ URL เปลี่ยน) · ตอนย้ายจริงค่อยชี้ไปบริการบน INET (docs/modules/inet-migration.md §13)
-- รันได้ทั้ง Main และ DR · รันซ้ำได้ · ห้ามรันกับ Supabase (ด่านชื่อฐานข้างล่าง)
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐานสำเนาบน INET เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

begin;
create temp table _cut (fn text, before_hits int) on commit drop;

do $$
declare
  r record;
  def text;
  n int := 0;
begin
  for r in
    select p.oid, n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname not in ('pg_catalog', 'information_schema')
      and p.prokind in ('f', 'p')
      and p.prosrc ~* 'https?://[a-z0-9-]+\.supabase\.(co|com)'
  loop
    def := pg_get_functiondef(r.oid);
    insert into _cut values (format('%I.%I(%s)', r.nspname, r.proname, r.args),
      (select count(*) from regexp_matches(def, 'https?://[a-z0-9-]+\.supabase\.(co|com)', 'gi')));
    def := regexp_replace(def, 'https?://[a-z0-9-]+\.supabase\.(co|com)', 'http://127.0.0.1:9/cut-supabase-cloud', 'gi');
    execute def;
    n := n + 1;
  end loop;
  raise notice 'ตัดสายแล้ว % ฟังก์ชัน', n;
end $$;

select fn as "ฟังก์ชันที่ตัดสาย", before_hits as "URL ที่เปลี่ยน" from _cut order by 1;
select count(*) as "ยังชี้ Supabase อยู่ (ต้อง 0)"
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname not in ('pg_catalog', 'information_schema')
  and p.prosrc ~* 'https?://[a-z0-9-]+\.supabase\.(co|com)';
commit;
