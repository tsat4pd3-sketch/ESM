-- 📊 รายงาน "เทียบตัดแบบ SAP" — นับการตัดวัตถุดิบของล็อตที่สโตร์จ่ายด้วย (DR · 2026-11-30 · คำสั่ง user)
-- Project: DR "Product DB" (eyhclzkifitbhbljgoav)
--
-- เดิม (20261120b): ESM = เฉพาะ consume อัตโนมัติที่ผูกใบผลิต ⇒ ตั้งแต่ 20/11 (fn_raw_lot_owned · ตัดวัตถุดิบล็อตที่เดียว
-- ตอนสโตร์จ่าย) วัตถุดิบของพาร์ทลูกที่ผลิตเป็นล็อตไม่ถูกนับ ⇒ รายงานโชว์ "ESM ตัดน้อยกว่า SAP" ทั้งที่ตัดครบ
-- ใหม่: ESM = ① ตัดตอนปิดใบผลิต (ผูก ref_order_id · ช่วงตามวันผลิตของใบ — เหมือนเดิม)
--           + ② ตัดตอนสโตร์จ่ายวัตถุดิบล็อต (ไม่ผูกใบ · ช่วงตาม work_date ของธุรกรรม)
--   ② ระบุจากโน้ตที่ระบบเขียนเอง `auto: ใช้ผลิต <child> (ล็อต…)` (src/pages/HeijunkaKanban.jsx 2 จุด · โน้ตผ่าน tr() ⇒ รับคำแปล EN ด้วย)
--   🔴 ห้ามนับ consume อื่นที่ไม่ผูกใบ: "ยืนยันจ่ายย้อนหลัง" / "ใบขอเติม … →" = ย้ายของสโตร์→ไลน์ (ไลน์ตัดใช้จริงไปแล้วตอนปิดใบ)
--      · ส่งลูกค้า = ไม่ใช่การใช้ผลิต ⇒ ใช้ whitelist ไม่ใช่ blacklist (ทางใหม่ที่ยังไม่รู้จักต้องไม่ถูกนับเงียบๆ)
--   · ไลน์ (p_lines) กรอง ② ด้วยไลน์ที่ใช้จริงในโน้ตไม่ได้ ⇒ ส่ง p_lines = ไม่นับ ② (จอเขียนบอก) · จอหลักส่ง null
-- เปลี่ยนชนิดผลลัพธ์ (เพิ่ม esm_order_qty / esm_lot_qty) ⇒ drop + create
-- ย้อนกลับ: drop function public.fn_sap_view_consumption(date, date, text[]); แล้วรันไฟล์ 20261120b_sap_view_consumption_dr.sql ใหม่

drop function if exists public.fn_sap_view_consumption(date, date, text[]);

create function public.fn_sap_view_consumption(p_from date, p_to date, p_lines text[] default null)
returns table(mat_no text, part_name text, sap_qty numeric, esm_qty numeric, esm_order_qty numeric, esm_lot_qty numeric, op_eaten boolean)
language sql stable as $$
  with o as (
    select po.id, po.mat_no,
           case when po.status = 'confirmed' then po.qty else po.qty_actual end as q
      from public.prod_orders po
      join public.production_sessions ps on ps.id = po.session_id
     where ps.work_date between p_from and p_to
       and po.status in ('confirmed', 'carry_over', 'cancelled')
       and (p_lines is null or ps.line_name = any(p_lines))),
  fg as (
    select o.mat_no, sum(o.q) as q from o
      join public.dr_products d on d.mat_no = o.mat_no and d.is_active and not coalesce(d.is_operation, false)
     where o.q > 0 group by o.mat_no),
  sap as (
    select k.mat_no, max(k.part_name) as part_name, sum(fg.q * k.qty_per_unit) as sap_qty
      from fg cross join lateral public.fn_bom_direct_demand(fg.mat_no) k
     where not exists (select 1 from public.dr_products x where x.mat_no = k.mat_no and x.is_active and coalesce(x.is_operation, false))
     group by k.mat_no),
  esm_order as (
    select t.mat_no, max(t.part_name) as part_name, sum(t.qty) as q
      from public.line_stock_transactions t
     where t.type = 'consume' and t.created_by = 'auto' and t.ref_order_id in (select id from o)
     group by t.mat_no),
  esm_lot as (
    select t.mat_no, max(t.part_name) as part_name, sum(t.qty) as q
      from public.line_stock_transactions t
     where p_lines is null
       and t.type = 'consume' and t.ref_order_id is null
       and t.work_date between p_from and p_to
       and (t.note like 'auto: ใช้ผลิต %' or t.note like 'auto: used in production %')
     group by t.mat_no),
  esm as (
    select coalesce(a.mat_no, b.mat_no) as mat_no, coalesce(a.part_name, b.part_name) as part_name,
           coalesce(a.q, 0) as oq, coalesce(b.q, 0) as lq
      from esm_order a full join esm_lot b on b.mat_no = a.mat_no),
  esm_f as (
    select e.* from esm e
     where not exists (select 1 from public.dr_products x where x.mat_no = e.mat_no and x.is_active and coalesce(x.is_operation, false))),
  eaten as (
    select distinct i.mat_no from public.dr_products s cross join lateral public.fn_op_inputs(s.mat_no) i
     where s.is_active and coalesce(s.is_operation, false) and not i.is_op_output)
  select coalesce(s.mat_no, e.mat_no), coalesce(s.part_name, e.part_name),
         coalesce(s.sap_qty, 0), coalesce(e.oq, 0) + coalesce(e.lq, 0), coalesce(e.oq, 0), coalesce(e.lq, 0),
         exists (select 1 from eaten x where x.mat_no = coalesce(s.mat_no, e.mat_no))
    from sap s full join esm_f e on e.mat_no = s.mat_no;
$$;

grant execute on function public.fn_sap_view_consumption(date, date, text[]) to anon, authenticated;
