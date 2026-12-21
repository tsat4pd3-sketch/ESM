-- ══ 🧹 ชุด E — ถอดคอลัมน์ที่ว่างและไม่มีใครใช้ · ฝั่ง DR (Supabase "Product DB" · eyhclzkifitbhbljgoav) · 2026-12-20 ══
-- เกณฑ์ (ตรวจ 20/12 อ่านอย่างเดียว): ค่าว่างทุกแถว (นับจริง ไม่ใช่สถิติ) + ไม่มีฟังก์ชัน/view/index/constraint/policy/trigger อ้าง
--   + ชื่อคอลัมน์ไม่ปรากฏเลยใน src · supabase/functions · scripts
--   + ไม่ใช่คอลัมน์ที่ออกแบบเผื่อฟีเจอร์ที่วางแผนไว้ (เช่น machine_counters.stroke_total · pm_plans.condition_rules · ค่าตรวจซ้ำ inspection_results = เก็บไว้)
--   customer_shipping_orders.overdue_notified_at — ใส่มากับ 20260710_shipping_walkback_workflow แต่ไม่มีตัวแจ้งเตือนเขียนเลย (0 / 4,971 แถว)
--   facility_supply_links.utility_kind — ช่องข้อความอิสระที่ไม่มีจอกรอก (0 แถวมีค่า)
-- ไม่มีข้อมูลให้สำรอง (ว่างทุกแถว) · ย้อน: alter table … add column <ชื่อ> <ชนิดเดิม>; (ชนิดดูใน migration ต้นทาง)

begin;
alter table public.facility_supply_links drop column utility_kind;
commit;

-- ตารางใบส่งของมีคนเขียนตลอดวัน ⇒ แยกก้อน รอ lock แค่ 5 วินาที · ล้ม = ก้อนแรกยังลงแล้ว รันซ้ำทีหลังได้
begin;
set local lock_timeout = '5s';
alter table public.customer_shipping_orders drop column overdue_notified_at;
commit;

-- ── คิวรีเช็คผล (ต้องได้ 0 · 0) ──
-- select (select count(*) from information_schema.columns where table_schema='public' and table_name='customer_shipping_orders' and column_name='overdue_notified_at') a,
--   (select count(*) from information_schema.columns where table_schema='public' and table_name='facility_supply_links' and column_name='utility_kind') b;
