-- ══ ระบบกรุ๊ป — ลงผังชั้นบนของทุกบริษัทในเครือ (SPG → บริษัท → โรงงาน) · ฐาน Main INET (thai_summit_esm) · 2026-12-21 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261212b · รันซ้ำได้ (แถวที่มีอยู่แล้วไม่แตะ)
-- 📄 docs/modules/group-platform.md §ขั้น E7 · docs/modules/org-hierarchy.md §ชั้นบนของผัง
--
-- ที่มา (user 17/12): "ในrepoจะมี comcodeแล้วนะ" + "รหัสพนักงานกับชื่อพนักงาน ไว้ให้เค้าไปใส่เองหลังเราสร้างuser admin plant"
--   ⇒ ไฟล์นี้ลง **โหนดผังเท่านั้น** ไม่ลงพนักงาน/บัญชี/ส่วนงาน
-- แหล่งข้อมูลในรีโป (ไม่พิมพ์เอง):
--   · SPG + บริษัท 26 แห่ง = seed ของ supabase/migrations/20261125_companies_registry_main.sql (template Com Code 25/11)
--   · โรงงาน 18 แห่ง = คู่ company|plant_code|plant_name ใน supabase/migrations/20261103_cost_centers_sap_2027_main.sql (Activity Rate 2027)
-- กติกา:
--   · ชื่อ SPG = spg_name ในทะเบียน · ชื่อบริษัท = ชื่อย่อ (ทะเบียนยังไม่มีชื่อเต็ม · เหมือนโหนด TSAT เดิม) · ชื่อโรงงาน = plant_name ในไฟล์บัญชี
--   · code: SPG = spg_no · บริษัท = sap_code (บริษัท SAP B1 ไม่มี sap_code ⇒ ใช้ sap_b1_code) · โรงงาน = plant_code ตามไฟล์ (ห้ามแกะจากรหัส CC)
--   · 4 โหนดเดิมสาย P4 (TSG · AMF 2000 · TSAT 2100 · TSAT-P4 2140) ไม่แตะ · แถวที่มี kind+code ซ้ำอยู่แล้ว = ข้าม
--   · id ตายตัว a0000000-0000-4000-8<k>00-<code 12 หลัก> · k: 1 = SPG · 2 = บริษัท · 3 = โรงงาน (กันชนกัน เช่น TSAP บริษัท 2900 = โรงงาน 2900)
--   · บริษัทที่ไฟล์บัญชีไม่มีโรงงาน (14 แห่ง) = ลงแค่โหนดบริษัท · ยังสร้างบัญชีให้ไม่ได้จนกว่าจะเพิ่มโรงงาน (grp.user_target ต้องมีโรงงาน)
--   · SPG 9000 Other ไม่มีบริษัทในทะเบียน ⇒ ไม่ลง
-- ย้อน = 20261221_grp_org_upper_seed.rollback_main.sql (ลบเฉพาะ id ชุดนี้ · ปฏิเสธถ้ามีแถวไหนชี้อยู่)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.site_of(uuid)') is null then
    raise exception 'ยังไม่ได้รัน 20261212b (ทะเบียนผู้ดูแล)';
  end if;
  if not exists (select 1 from public.org_nodes where id = 'a0000000-0000-4000-8000-000000000001' and kind = 'company_group') then
    raise exception 'ไม่พบโหนดกรุ๊ป TSG (a0000000-…0001) — ผังชั้นบนเดิมยังไม่ลง';
  end if;
  if not exists (select 1 from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'ผู้รัน (%) ต้องเป็น superuser / bypassrls — ใช้ Secret esm-db-admin', current_user;
  end if;
end $$;

-- ทั้งก้อนเป็นทรานแซกชันเดียว (Job 8 รัน psql แบบ autocommit · ตารางชั่วคราว on commit drop ต้องอยู่ในทรานแซกชันนี้)
begin;

create temp table seed_spg (spg_no text, spg_name text) on commit drop;
insert into seed_spg values
  ('1000', 'Holding'),
  ('2000', 'Automotive Metal Forming - AMF'),
  ('3000', 'Interior & Exterior (Int & Ext)'),
  ('4000', 'Motorcycle (Mocy)'),
  ('5000', 'Diecasting Forging and Machining (DFM)'),
  ('6000', 'Electric car'),
  ('7000', 'OGI'),
  ('8000', 'Advanced Composites');

create temp table seed_company (code text, spg_no text, node_code text, sort_order int) on commit drop;
insert into seed_company values
  ('TSA',    '1000', '1100', 1100),
  ('TSLA',   '2000', '1200', 1200),
  ('TSESA',  '2000', '1300', 1300),
  ('TSAT',   '2000', '2100', 2100),
  ('TSBP',   '2000', '2200', 2200),
  ('TSRF',   '2000', '2300', 2300),
  ('TSAP',   '2000', '2900', 2900),
  ('ITSA',   '2000', '600',  2600),
  ('TSSA',   '2000', '608',  2608),
  ('TSIS',   '3000', '1500', 1500),
  ('TSRA',   '3000', '1800', 1800),
  ('TSPT',   '3000', '3100', 3100),
  ('K99',    '3000', '3200', 3200),
  ('TSISVN', '3000', '602',  3602),
  ('TSISIN', '3000', '603',  3603),
  ('ITSP',   '3000', '606',  3606),
  ('ITSPP1', '3000', '616',  3616),
  ('ITSPP2', '3000', '626',  3626),
  ('TSGP',   '4000', '1400', 1400),
  ('TSVN',   '4000', '601',  4601),
  ('TSAI',   '4000', '604',  4604),
  ('TCT',    '5000', '1600', 1600),
  ('TSVT',   '6000', '8100', 8100),
  ('FOTS',   '7000', '701',  7701),
  ('CTSO',   '7000', '702',  7702),
  ('CAC',    '8000', '8200', 8200);

create temp table seed_plant (company text, plant_code text, plant_name text) on commit drop;
insert into seed_plant values
  ('TSLA', '1210', 'TSLA'),
  ('TSGP', '1410', 'TSGP-P1'), ('TSGP', '1420', 'TSGP-P2'), ('TSGP', '1430', 'TSGP-P3'),
  ('TSIS', '1510', 'TSIS-P1'), ('TSIS', '1520', 'TSIS-P2'),
  ('TCT',  '1610', 'TCT'),
  ('TSRA', '1820', 'TSRA-P2'),
  ('TSAT', '2110', 'TSAT-P1'), ('TSAT', '2130', 'TSAT-P3'), ('TSAT', '2140', 'TSAT-P4'),
  ('TSBP', '2210', 'TSBP'),
  ('TSRF', '2310', 'TSRF'),
  ('TSAP', '2900', 'TSAP'),
  ('TSPT', '3110', 'TSPT-P1'), ('TSPT', '3130', 'TSPT-P3'), ('TSPT', '3140', 'TSPT-P4'),
  ('K99',  '3210', 'K99');

create or replace function pg_temp.seed_id(k int, code text) returns uuid language sql immutable as
  $f$ select ('a0000000-0000-4000-8' || k || '00-' || lpad(code, 12, '0'))::uuid $f$;

-- โหนดที่มีอยู่แล้ว (kind + code) ใช้ของเดิมเป็นพ่อ ไม่สร้างซ้ำ
create temp table seed_node (kind text, code text, id uuid) on commit drop;

-- ── SPG ──
insert into public.org_nodes (id, kind, name, code, parent_id, sort_order, is_active)
select pg_temp.seed_id(1, s.spg_no), 'spg', s.spg_name, s.spg_no, 'a0000000-0000-4000-8000-000000000001', s.spg_no::int, true
  from seed_spg s
 where not exists (select 1 from public.org_nodes n where n.kind = 'spg' and n.code = s.spg_no)
on conflict (id) do nothing;
insert into seed_node select 'spg', s.spg_no,
  (select n.id from public.org_nodes n where n.kind = 'spg' and n.code = s.spg_no order by n.id limit 1) from seed_spg s;

-- ── บริษัท ──
insert into public.org_nodes (id, kind, name, code, parent_id, sort_order, is_active)
select pg_temp.seed_id(2, c.node_code), 'company', c.code, c.node_code, sp.id, c.sort_order, true
  from seed_company c join seed_node sp on sp.kind = 'spg' and sp.code = c.spg_no
 where not exists (select 1 from public.org_nodes n where n.kind = 'company' and n.code = c.node_code)
on conflict (id) do nothing;
insert into seed_node select 'company', c.code,
  (select n.id from public.org_nodes n where n.kind = 'company' and n.code = c.node_code order by n.id limit 1) from seed_company c;

-- ── โรงงาน ──
insert into public.org_nodes (id, kind, name, code, parent_id, sort_order, is_active)
select pg_temp.seed_id(3, p.plant_code), 'plant', p.plant_name, p.plant_code, co.id, p.plant_code::int, true
  from seed_plant p join seed_node co on co.kind = 'company' and co.code = p.company
 where not exists (select 1 from public.org_nodes n where n.kind = 'plant' and n.code = p.plant_code)
on conflict (id) do nothing;

-- ── ตรวจผล (ไม่ครบ = rollback ทั้งก้อน) ──
do $$
declare v_spg int; v_co int; v_pl int; v_bad int;
begin
  select count(distinct code) into v_spg from public.org_nodes where kind = 'spg' and is_active and code in (select spg_no from seed_spg);
  select count(distinct code) into v_co  from public.org_nodes where kind = 'company' and is_active and code in (select node_code from seed_company);
  select count(distinct code) into v_pl  from public.org_nodes where kind = 'plant' and is_active and code in (select plant_code from seed_plant);
  if v_spg <> 8 or v_co <> 26 or v_pl <> 18 then
    raise exception 'ผังชั้นบนไม่ครบ: SPG % / 8 · บริษัท % / 26 · โรงงาน % / 18', v_spg, v_co, v_pl;
  end if;
  -- ทุกโรงงานในชุดต้องไต่ขึ้นถึง TSG ผ่านบริษัท → SPG ที่ถูกตัว
  select count(*) into v_bad
    from seed_plant p
    join public.org_nodes pl on pl.kind = 'plant' and pl.code = p.plant_code
    join public.org_nodes co on co.id = pl.parent_id and co.kind = 'company'
    join seed_company c on c.node_code = co.code
    join public.org_nodes sp on sp.id = co.parent_id and sp.kind = 'spg' and sp.code = c.spg_no
   where sp.parent_id is distinct from 'a0000000-0000-4000-8000-000000000001' or c.code <> p.company;
  if v_bad > 0 then raise exception 'มีโรงงาน % แห่งต่อผังผิดสาย', v_bad; end if;
  if (select count(*) from seed_plant p join public.org_nodes pl on pl.kind = 'plant' and pl.code = p.plant_code
        join public.org_nodes co on co.id = pl.parent_id join seed_company c on c.node_code = co.code and c.code = p.company) <> 18 then
    raise exception 'มีโรงงานที่ไม่ได้อยู่ใต้บริษัทของมัน';
  end if;
  raise notice 'ผังชั้นบน: SPG 8 · บริษัท 26 · โรงงาน 18 ✅';
end $$;

commit;
