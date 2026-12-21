-- ══ 🧹 ชุด E — ถอดคอลัมน์ที่ว่างและไม่มีใครใช้ · ฝั่ง Main (Supabase "MAIN" · ewhdfqwfwofivojtsizn) · 2026-12-20 ══
-- เกณฑ์เดียวกับไฟล์ DR (ว่างทุกแถว นับจริง · ไม่มีฐาน/โค้ดอ้าง · ไม่ใช่ของที่ออกแบบเผื่อฟีเจอร์)
--   act08_activity.mat_group_id — กลุ่มวัสดุของเว็บ CFO เดิม ตัดทิ้งตอนย้าย (docs/modules/activity-cfo.md)
--   pokayoke_checks.checker_sig_url — ช่องลายเซ็นที่ไม่มีจอเขียน
--   wip_replenish_requests.packaging_no / packaging_type — ไม่มี migration หรือโค้ดไหนใช้ (0 / 1,088 แถว)
-- ไม่มีข้อมูลให้สำรอง (ว่างทุกแถว) · ย้อน: alter table … add column <ชื่อ> <ชนิดเดิม>; (bigint / text)

begin;
alter table public.act08_activity drop column mat_group_id;
alter table public.pokayoke_checks drop column checker_sig_url;
alter table public.wip_replenish_requests drop column packaging_no;
alter table public.wip_replenish_requests drop column packaging_type;
commit;

-- ── คิวรีเช็คผล (ต้องได้ 0) ──
-- select count(*) from information_schema.columns where table_schema='public' and
--   (table_name, column_name) in (('act08_activity','mat_group_id'), ('pokayoke_checks','checker_sig_url'),
--     ('wip_replenish_requests','packaging_no'), ('wip_replenish_requests','packaging_type'));
