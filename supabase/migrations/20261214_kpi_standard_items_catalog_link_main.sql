-- ═══ MAIN (ewhdfqwfwofivojtsizn) · 2026-12-14 ═══════════════════════════════════════════════
-- สะพาน "ทะเบียนมาตรฐานของกลุ่ม" ↔ "ชื่อ KPI ที่โรงงานใช้จริง"
--   kpi_standard_items.catalog_id (มีคอลัมน์ตั้งแต่ 20260921 แต่ว่างทุกแถว) → kpi_catalog.id
--
-- เคสจริง (PD2 · CC 2140470000 · 14/12): ใบมี "%RM (Raw Material)" / "DL+OH (Direct Labor + Overhead)" /
--   "Customer Satisfaction" / "PPM" (สร้างจาก kpi_catalog · std_item_id ว่าง) แต่ทะเบียนเขียน
--   "Raw Material Control" / "Direct Labour & Overhead Expenses" / "Customer Satisfaction (Q&D)" /
--   "Internal Quality Rate" ⇒ matchStdItems() เทียบชื่อไม่ตรง = ฟ้อง "ยังไม่ได้หยิบ 4 ข้อ" ทั้งที่หยิบแล้ว
--   แล้วคนกด "หยิบ" ซ้ำ ⇒ QA ได้ "Direct Labour & Overhead Expenses" ซ้อน "DL+OH" (18/11)
--
-- จับคู่ด้วย "หัวข้อ" ของทะเบียน (ทุกปี · ทุกหน่วย) ⇒ ชื่อเดียวกันในเอกสารกลุ่ม = KPI ตัวเดียวในโรงงาน
-- 🔴 ใส่เฉพาะคู่ที่ชัดเจน · หัวข้อที่ไม่แน่ใจ (เช่น "Keep inventory no more than") ปล่อยว่าง ห้ามเดา
-- ย้อนได้: update kpi_standard_items set catalog_id = null where catalog_id is not null;
begin;

with map(topic, cat_name) as (values
  ('Raw Material Control',               '%RM (Raw Material)'),
  ('Direct Labour & Overhead Expenses',  'DL+OH (Direct Labor + Overhead)'),
  ('Customer Satisfaction (Q&D)',        'Customer Satisfaction'),
  ('Safety',                             'Safety'),
  ('Overall Cost Improvement (100P)',    'Overall Cost Improvement (100P)'),
  ('Cost Reduction',                     'Cost Reduction'),
  ('Cost Reduction (MTN)',               'Cost Reduction (MTN)'),
  ('Day Sales of Inventory (DSI)',       'Day Sales of Inventory (DSI)'),
  ('Internal Quality Rate',              'PPM'),
  ('OEE',                                'OEE'),
  ('Annual Sale Per Head',               'Annual Sale Per Head'),
  ('TS Academy training',                'TS Academy training'),
  ('QCC',                                'QCC'),
  ('Engineering Day',                    'Engineering Day'),
  ('Customer Claim',                     'Customer Claim'),
  ('Incoming Quality Rate',              'Incoming Quality Rate'),
  ('Warranty claim',                     'Warranty claim'),
  ('Mean Time Between to Failure (MTBF)','Mean Time Between to Failure (MTBF)'),
  ('Mean Time To repair (MTTR)',         'Mean Time To repair (MTTR)'),
  ('Machine Break Down',                 'Machine Break Down'),
  ('MO Closed on target',                'MO Closed on target'),
  ('Internal Satisfaction',              'Internal Satisfaction')
)
update kpi_standard_items s
   set catalog_id = c.id, updated_at = now()
  from map m
  join kpi_catalog c on lower(trim(c.name)) = lower(trim(m.cat_name)) and c.is_active
 where lower(trim(s.topic)) = lower(trim(m.topic))
   and s.catalog_id is null;

-- แถวในใบที่หยิบจาก 📘 แล้วไม่ได้ผูก catalog_id (known gap ใน obeya-kpi-board.md) → เติมจากทะเบียน
-- 🔴 ข้ามแถวที่เติมแล้วจะชน unique (year, scope, catalog_id) — ใบนั้นมี KPI ตัวนี้อยู่แล้วอีกแถว = ซ้ำซ้อน ให้คนตัดสิน
update kpi_definitions d
   set catalog_id = s.catalog_id, updated_at = now()
  from kpi_standard_items s
 where s.id = d.std_item_id and d.catalog_id is null and s.catalog_id is not null
   and not exists (
     select 1 from kpi_definitions x
      where x.year = d.year and coalesce(x.scope_kind,'') = coalesce(d.scope_kind,'')
        and coalesce(x.scope_value,'') = coalesce(d.scope_value,'') and x.catalog_id = s.catalog_id);

commit;

-- ตรวจผล:
-- select topic, count(*) filter (where catalog_id is not null) linked, count(*) n from kpi_standard_items group by 1 order by 1;
-- select count(*) from kpi_definitions where std_item_id is not null and catalog_id is null;
