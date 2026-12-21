-- 🏢 เติมผังองค์กร TSAT Plant 4 ให้ตรงผัง HR (ORG-001…018) — ฐาน MAIN (2026-12-20 · smf01 · user สั่ง "นำ Core มาใช้ ต่อเลย")
-- แหล่ง: ชุดที่ถอดจาก PDF ทีละกล่องแล้วใน Core (core_preview · db_costcenter org_level) — ผังมี 5 ฝ่าย · 19 ส่วน · 41 แผนก · 26 กลุ่ม
--        ESM มีครบ 54/91 ก่อนไฟล์นี้
-- ขอบเขตไฟล์นี้ (เพิ่มอย่างเดียว ไม่ลบ ไม่ย้ายคน ไม่แตะโค้ด):
--   ① cost_centers: เพิ่มรหัสที่ผังใช้แต่ทะเบียนยังไม่มี (ไม่รวม PD1 Line A–E — user เก็บ BIG/SMALL PRESS เป็นกองคน · 2140561100 user ปิดไว้ 16/11)
--   ② org_nodes: ส่วน W/H & Delivery & Rack Center + แผนก/หน่วยย่อย · หน่วยย่อยของ Planning/Sale/STORE · ส่วนสนับสนุน 5 ส่วน
--      หน่วยย่อยใต้แผนกใช้ kind 'line' ตามแบบเดิม (Store Raw/Semi ใต้ STORE)
--   ⏸ JIG MTN รหัสตามผัง ORG-017 = 2140562300 (ESM ใช้ 2140563100) — **ไม่ทำในไฟล์นี้**: รหัสเดิมถูกอ้างด้วยข้อความ
--      ใน kpi_definitions 11 · production_lines 1 · profiles.resp_cost_centers 2 ⇒ ต้องเป็นงานเปลี่ยนรหัสที่ไล่ครบทุกปลายทาง
-- ❌ ยังไม่ทำ: ชั้น "ฝ่าย" เป็นกล่องจริง (ESM เก็บฝ่ายเป็นป้าย division บนส่วนงาน ใช้ตัดสินขอบเขต — ต้องแก้โค้ด + ชนงานกรุ๊ปของหลัก ⇒ คุยก่อน)
-- ถอยกลับ: ดูท้ายไฟล์

begin;

-- ① ทะเบียน Cost Center
insert into public.cost_centers (code, name, section, level, company, plant_code, note) values
  ('2140320000', 'Logistic and Sales',            null,      3, 'TSAT', '2140', 'ฝ่าย · ORG-001'),
  ('2140340000', 'Engineering',                   null,      3, 'TSAT', '2140', 'ฝ่าย · ORG-001'),
  ('2140360000', 'Production',                    null,      3, 'TSAT', '2140', 'ฝ่าย · ORG-001'),
  ('2140306000', 'Steel Auto Office Plant 4',     null,      3, 'TSAT', '2140', 'ฝ่าย · ORG-001/002'),
  ('2140428000', 'W/H & Delivery & Rack Center',  'WH&DEL',  4, 'TSAT', '2140', 'ส่วน · ORG-009 Outbound'),
  ('2140426000', 'Warehouse',                     'WH&DEL',  4, 'TSAT', '2140', 'แผนก · ORG-009 Outbound'),
  ('2140526110', 'Warehouse 1',                   'WH&DEL',  5, 'TSAT', '2140', 'ORG-009 Outbound'),
  ('2140526120', 'Warehouse 2',                   'WH&DEL',  5, 'TSAT', '2140', 'ORG-009 Outbound'),
  ('2140427000', 'Delivery',                      'WH&DEL',  4, 'TSAT', '2140', 'แผนก · ORG-009 Outbound'),
  ('2140527210', 'Delivery 1',                    'WH&DEL',  5, 'TSAT', '2140', 'ORG-009 Outbound'),
  ('2140527220', 'Delivery 2',                    'WH&DEL',  5, 'TSAT', '2140', 'ORG-009 Outbound'),
  ('2140527100', 'Billing',                       'WH&DEL',  5, 'TSAT', '2140', 'ORG-009 Outbound'),
  ('2140528010', 'Rack Center',                   'WH&DEL',  5, 'TSAT', '2140', 'แผนก · ORG-009 Outbound'),
  ('2140522200', 'Production Planning',           'PLN&STO', 5, 'TSAT', '2140', 'แผนก · ORG-009 Inbound'),
  ('2140522100', 'Material Planning',             'PLN&STO', 5, 'TSAT', '2140', 'แผนก · ORG-009 Inbound'),
  ('2140524400', 'Store Usage',                   'PLN&STO', 5, 'TSAT', '2140', 'แผนก · ORG-009 Inbound'),
  ('2140521100', 'Sale 1',                        'PLN&STO', 5, 'TSAT', '2140', 'แผนก · ORG-009 Inbound'),
  ('2140521200', 'Sale 2',                        'PLN&STO', 5, 'TSAT', '2140', 'แผนก · ORG-009 Inbound'),
  ('2100413500', 'Acct Div R2',                   'SUPPORT', null, null, null, 'ส่วนสนับสนุนบัญชี · ORG-004'),
  ('2100413600', 'Acct Div Plant 4',              'SUPPORT', null, null, null, 'ส่วนสนับสนุนบัญชี · ORG-004'),
  ('2100415024', 'HRM Div R2 Plant 4',            'SUPPORT', null, null, null, 'ส่วนสนับสนุน HRM · ORG-003'),
  ('2100414300', 'Pur Div PP General 2',          'SUPPORT', null, null, null, 'ส่วนจัดซื้อ · ORG-005'),
  ('2100416124', 'CIC Div Plant 4',               'SUPPORT', null, null, null, 'ส่วน CIC · ORG-006')
on conflict (code) do nothing;

-- ② ผังองค์กร — เพิ่มเฉพาะหน่วยที่ยังไม่มี (รันซ้ำได้)
do $$
declare
  v_plant uuid; v_pls uuid; v_plan uuid; v_sale uuid; v_store uuid;
  v_wh uuid; v_whd uuid; v_del uuid;
begin
  select id into v_plant from public.org_nodes where kind = 'plant' and code = '2140' and is_active;
  select id into v_pls   from public.org_nodes where kind = 'section' and cost_center = '2140429000' and is_active;
  select id into v_plan  from public.org_nodes where kind = 'department' and cost_center = '2140422000' and is_active;
  select id into v_sale  from public.org_nodes where kind = 'department' and cost_center = '2140421000' and is_active;
  select id into v_store from public.org_nodes where kind = 'department' and cost_center = '2140524000' and is_active;
  if v_plant is null or v_pls is null or v_plan is null or v_sale is null or v_store is null then
    raise exception 'ผังต้นทางไม่ครบ (plant/Planning&Store/Planning/Sale/STORE) — หยุด ไม่แตะอะไร';
  end if;

  -- ส่วน W/H & Delivery & Rack Center (ORG-009 Outbound) — สายวางแผน-คลัง
  select id into v_wh from public.org_nodes where cost_center = '2140428000' and is_active;
  if v_wh is null then
    insert into public.org_nodes (kind, name, code, parent_id, cost_center, division, labor_type, sort_order)
    values ('section', 'W/H & Delivery & Rack Center', 'WH&DEL', v_plant, '2140428000', 'logistic', 'indirect', 43)
    returning id into v_wh;
  end if;

  select id into v_whd from public.org_nodes where cost_center = '2140426000' and is_active;
  if v_whd is null then
    insert into public.org_nodes (kind, name, parent_id, cost_center, division, labor_type, sort_order)
    values ('department', 'Warehouse', v_wh, '2140426000', 'logistic', 'indirect', 1) returning id into v_whd;
  end if;
  select id into v_del from public.org_nodes where cost_center = '2140427000' and is_active;
  if v_del is null then
    insert into public.org_nodes (kind, name, parent_id, cost_center, division, labor_type, sort_order)
    values ('department', 'Delivery', v_wh, '2140427000', 'logistic', 'indirect', 2) returning id into v_del;
  end if;

  insert into public.org_nodes (kind, name, parent_id, cost_center, division, labor_type, sort_order)
  select v.kind, v.name, v.parent, v.cc, 'logistic', 'indirect', v.ord
  from (values
    ('department', 'Rack Center',         v_wh,    '2140528010', 3),
    ('line',       'Warehouse 1',         v_whd,   '2140526110', 1),
    ('line',       'Warehouse 2',         v_whd,   '2140526120', 2),
    ('line',       'Delivery 1',          v_del,   '2140527210', 1),
    ('line',       'Delivery 2',          v_del,   '2140527220', 2),
    ('line',       'Billing',             v_del,   '2140527100', 3),
    ('line',       'Production Planning', v_plan,  '2140522200', 1),
    ('line',       'Material Planning',   v_plan,  '2140522100', 2),
    ('line',       'Sale 1',              v_sale,  '2140521100', 1),
    ('line',       'Sale 2',              v_sale,  '2140521200', 2),
    ('line',       'Store Usage',         v_store, '2140524400', 53)
  ) v(kind, name, parent, cc, ord)
  where not exists (select 1 from public.org_nodes n where n.cost_center = v.cc and n.is_active);

  -- ส่วนสนับสนุนกลาง (ORG-001 แถวล่าง · ORG-003/004/005/006) — สายสำนักงาน เหมือน QSM
  insert into public.org_nodes (kind, name, code, parent_id, cost_center, division, labor_type, sort_order)
  select 'section', v.name, v.code, v_plant, v.cc, 'office', 'indirect', v.ord
  from (values
    ('Acct Div R2',          'ACC-R2', '2100413500', 97),
    ('Acct Div Plant 4',     'ACC-P4', '2100413600', 98),
    ('HRM Div R2 Plant 4',   'HRM',    '2100415024', 99),
    ('Pur Div PP General 2', 'PUR',    '2100414300', 100),
    ('CIC Div Plant 4',      'CIC',    '2100416124', 101)
  ) v(name, code, cc, ord)
  where not exists (select 1 from public.org_nodes n where n.cost_center = v.cc and n.is_active);
end $$;

commit;

-- ✅ ตรวจผล (คาดไว้: cc_added_ok 23 · units_ok 19)
-- select
--   (select count(*) from public.cost_centers where code in ('2140320000','2140340000','2140360000','2140306000','2140428000','2140426000','2140526110','2140526120','2140427000','2140527210','2140527220','2140527100','2140528010','2140522200','2140522100','2140524400','2140521100','2140521200','2100413500','2100413600','2100415024','2100414300','2100416124')) cc_added_ok,
--   (select count(*) from public.org_nodes where is_active and cost_center in ('2140428000','2140426000','2140427000','2140528010','2140526110','2140526120','2140527210','2140527220','2140527100','2140522200','2140522100','2140521100','2140521200','2140524400','2100413500','2100413600','2100415024','2100414300','2100416124')) units_ok;

-- ↩️ ถอยกลับ (ถ้าจำเป็น):
-- update public.org_nodes set is_active = false where cost_center in (…19 รหัสใน units_ok…) and created_at >= '2026-12-20';
-- delete from public.cost_centers where code in (…23 รหัสใน cc_added_ok…) and created_at >= '2026-12-20';
