-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- 🌐 เติมชั้นบนของทั้งกลุ่มลงผังองค์กร จากทะเบียนที่มีอยู่แล้ว (2026-12-22)
-- ⛔ ยังไม่ apply — รอ user สั่ง (ร่างไว้คู่กับ PR ผังองค์กรชั้นบน)
--
-- ที่มา: user 22/12 "ควรเห็นภาพกว้าง … ตั้งแต่ไทยซัมมิทกรุ๊ปแตกออกมา" + "2110 / 2130 / 2140 แยกกัน"
--        user 17/12 "ชั้นบริษัทกับชั้นโรงงานเอาให้อยู่ชั้นเดียวเลย อย่าง TSAT ไม่มี มีเป็น TSAT1 3 4 แยก 3 บริษัท"
-- ทำอะไร:
--   §1 SPG ที่ยังไม่มีในผัง               ← companies.spg_no / spg_name           (คาด 7)
--   §2 ย้าย TSAT-P4 (2140) ขึ้นใต้ AMF แล้วปิดใช้โหนด TSAT รวม (2100) — ไม่ลบ
--   §3 โรงงานที่ยังไม่มีในผัง             ← cost_centers.plant_code · ใต้ SPG      (คาด 17 รวม TSAT-P1 2110 · TSAT-P3 2130)
--   §4 บริษัทที่ไม่มีโรงงานในทะเบียน       ← companies ที่ไม่มีแถว cost_centers     (คาด 15)
-- ไม่ทำ: 2120 (ไม่มีในทะเบียนไหนเลย — ต้องให้ user บอกชื่อก่อน) · ไม่เติมส่วนงานของโรงงานอื่น · ไม่แตะส่วนงานลงไป
--   ชั้นบนไม่ใส่ cost_center/division/labor_type (การตกทอดหยุดที่ชั้นบน — src/utils/orgLayers.js)
-- id ตายตัว `a0000000-0000-4000-8<1|2|3>00-<รหัส 12 หลัก>` ชุดเดียวกับไฟล์กรุ๊ปฝั่ง INET · รันซ้ำได้
--
-- ย้อนกลับ (รันได้ตราบที่ยังไม่มีใครเพิ่มหน่วยใต้โหนดใหม่ — FK parent_id เป็น RESTRICT จะบล็อกเอง):
--   begin;
--   update public.org_nodes set is_active = true where id = 'a0000000-0000-4000-8000-000000002100';
--   update public.org_nodes set parent_id = 'a0000000-0000-4000-8000-000000002100' where id = 'a0000000-0000-4000-8000-000000002140';
--   delete from public.org_nodes where id::text like 'a0000000-0000-4000-8200-%' or id::text like 'a0000000-0000-4000-8300-%';
--   delete from public.org_nodes where id::text like 'a0000000-0000-4000-8100-%';
--   commit;

begin;

-- §1 SPG
insert into public.org_nodes (id, kind, name, code, parent_id, sort_order, is_active)
select ('a0000000-0000-4000-8100-' || lpad(c.spg_no, 12, '0'))::uuid, 'spg', min(c.spg_name), c.spg_no,
       'a0000000-0000-4000-8000-000000000001', c.spg_no::int, true
  from public.companies c
 where c.is_active and c.spg_no ~ '^\d+$'
   and not exists (select 1 from public.org_nodes n where n.kind = 'spg' and n.code = c.spg_no)
 group by c.spg_no
on conflict (id) do nothing;

-- §2 TSAT-P4 ขึ้นใต้ AMF · ปิด TSAT รวม
update public.org_nodes set parent_id = 'a0000000-0000-4000-8000-000000002000'
 where id = 'a0000000-0000-4000-8000-000000002140' and parent_id = 'a0000000-0000-4000-8000-000000002100';
update public.org_nodes set is_active = false
 where id = 'a0000000-0000-4000-8000-000000002100'
   and not exists (select 1 from public.org_nodes k where k.parent_id = 'a0000000-0000-4000-8000-000000002100' and k.is_active);

-- §3 โรงงาน (ชื่อจากหมายเหตุบัญชี "SAP2027 <ชื่อโรงงาน> · …" · ไม่มี = ชื่อย่อบริษัท)
insert into public.org_nodes (id, kind, name, code, parent_id, sort_order, is_active)
select ('a0000000-0000-4000-8300-' || lpad(p.plant_code, 12, '0'))::uuid, 'plant', p.name, p.plant_code, s.id, p.plant_code::int, true
  from (select cc.plant_code, cc.company,
               coalesce(min(substring(cc.note from '^SAP2027 (\S+) · ')), cc.company) as name
          from public.cost_centers cc
         where cc.plant_code ~ '^\d+$' and cc.company is not null
         group by cc.plant_code, cc.company) p
  join public.companies c on c.code = p.company and c.is_active
  join public.org_nodes s on s.kind = 'spg' and s.code = c.spg_no and s.is_active
 where not exists (select 1 from public.org_nodes n where n.kind = 'plant' and n.code = p.plant_code)
on conflict (id) do nothing;

-- §4 บริษัทที่ไม่มีโรงงานในทะเบียน Cost Center
insert into public.org_nodes (id, kind, name, code, parent_id, sort_order, is_active)
select ('a0000000-0000-4000-8200-' || lpad(coalesce(c.sap_code, c.sap_b1_code), 12, '0'))::uuid, 'company',
       coalesce(nullif(btrim(c.name), ''), c.code), coalesce(c.sap_code, c.sap_b1_code), s.id, coalesce(c.sap_code, c.sap_b1_code)::int, true
  from public.companies c
  join public.org_nodes s on s.kind = 'spg' and s.code = c.spg_no and s.is_active
 where c.is_active and coalesce(c.sap_code, c.sap_b1_code) ~ '^\d+$'
   and not exists (select 1 from public.cost_centers cc where cc.company = c.code and cc.plant_code is not null)
   and not exists (select 1 from public.org_nodes n where n.kind = 'company' and n.code = coalesce(c.sap_code, c.sap_b1_code))
on conflict (id) do nothing;

commit;

-- ตรวจผล (คาด: company_group 1 · spg 8 · company 15 เปิด + 1 ปิด · plant 18 · ส่วนงาน/แผนก/กลุ่ม/ทีม เท่าเดิม):
--   select kind, count(*) filter (where is_active) as on_, count(*) filter (where not is_active) as off_ from public.org_nodes group by kind order by kind;
--   select n.code, n.name, p.name as under from public.org_nodes n join public.org_nodes p on p.id = n.parent_id where n.kind = 'plant' order by n.code;
