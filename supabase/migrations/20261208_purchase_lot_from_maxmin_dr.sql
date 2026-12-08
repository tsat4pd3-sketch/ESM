-- ═══════════════════════════════════════════════════════════════════════════════
-- 20261208 — ของซื้อ (MAT 3xx/5xx) ที่ "ขนาดล็อต" ว่าง = ไม่เคยออกใบสั่งซื้อ (DR · "Product DB" · eyhclzkifitbhbljgoav)
--
-- อาการ (user 08/12 "เช็คทำไมรายการในรูปไม่มีใน จัดซื้อ · ปัญหาคือมันสั่งซื้อเข้ามาไม่ได้"):
--   แถว kanban_standards ที่สโตร์นำเข้าไฟล์ MAX/MIN (StoreStockUpload) ไม่มี lot_size
--   ⇒ fn_child_short สะสมยอดขาดใน child_demand_accumulator แล้ว `return` เงียบ ไม่ออก purchase_requests เลย
--   วัด 08/12: ของซื้อ active 165 ตัว · lot_size ว่าง 87 ตัว · ใบสั่งซื้อเคยเกิด 0 ใบทั้ง 87
--
-- user เคาะ 08/12: "จัดซื้อเติมเต็ม ตามค่า Max − Min"
--   ⇒ ขนาดล็อตของซื้อ = lot_size (ถ้าตั้ง) → MAX − MIN (ถ้า > 0) → จำนวนต่อใบคัมบัง (MAX = MIN / ไม่มี MAX-MIN · 48 ตัว)
--   · เฉพาะ MAT 3%/5% (ตัวที่ fn_emit_child_demand_slip ส่งเข้า purchase_requests) — พาร์ทลูกที่ผลิตเอง ไม่เปลี่ยน
--   · lot_size ที่ตั้งไว้แล้ว ชนะเสมอ (78 ตัวที่ทำงานอยู่ พฤติกรรมเดิมเป๊ะ)
--
-- ยอดค้างย้อนหลัง: 87 ตัวสะสมไว้ตั้งแต่ ส.ค. (บางตัวเกินแสนชิ้น — ของจริงจัดซื้อสั่งนอกระบบไปแล้ว)
--   ไม่ล้าง = ปิดใบผลิตถัดไปออกใบสั่งซื้อย้อนหลังรวด ~446 ใบ ⇒ ล้างเป็น 0 ให้เริ่มนับใหม่
--   สำรองค่าเดิมไว้ที่ archive.child_demand_accumulator_20261208 ก่อนล้าง
--
-- ย้อนกลับ: ส่วน ROLLBACK ท้ายไฟล์
-- ═══════════════════════════════════════════════════════════════════════════════

create schema if not exists archive;

create table if not exists archive.child_demand_accumulator_20261208 as
select a.*, now() as archived_at
  from public.child_demand_accumulator a
  join public.kanban_standards k on k.mat_no = a.child_mat_no and k.is_active
 where k.lot_size is null and (k.mat_no like '3%' or k.mat_no like '5%');

update public.child_demand_accumulator a
   set pending_qty = 0, updated_at = now()
  from archive.child_demand_accumulator_20261208 b
 where b.child_mat_no = a.child_mat_no and a.pending_qty <> 0;

create or replace function public.fn_child_short(p_mat text, p_part text, p_short numeric, p_line text, p_wd date,
                                                 p_prod_no text, p_source_line text)
returns void language plpgsql as $function$
declare v_lot integer; v_mode text; v_max numeric; v_min numeric; v_qpk integer;
        v_pending numeric; v_made int := 0; MAX_LOTS constant int := 50;
begin
  if coalesce(p_short,0) <= 0 then return; end if;
  select lot_size, lot_mode, max_qty, min_qty, qty_per_kanban into v_lot, v_mode, v_max, v_min, v_qpk
    from public.kanban_standards where mat_no = p_mat and is_active limit 1;
  if v_mode = 'direct' then
    perform public.fn_emit_child_demand_slip(p_mat, p_part, ceil(p_short), p_line, p_wd, p_prod_no, p_source_line);
    return;
  end if;
  -- 08/12 (user "จัดซื้อเติมเต็มตาม Max − Min"): ของซื้อที่ไม่ได้ตั้งขนาดล็อต → MAX − MIN → จำนวนต่อใบคัมบัง
  if (v_lot is null or v_lot <= 0) and (p_mat like '3%' or p_mat like '5%') then
    v_lot := case when v_max is not null and v_min is not null and v_max > v_min then (v_max - v_min)::integer
                  when v_qpk > 0 then v_qpk end;
  end if;
  insert into public.child_demand_accumulator(child_mat_no, pending_qty, updated_at) values (p_mat, p_short, now())
  on conflict (child_mat_no) do update set pending_qty = child_demand_accumulator.pending_qty + excluded.pending_qty, updated_at = now();
  if v_lot is null or v_lot <= 0 then return; end if;
  select pending_qty into v_pending from public.child_demand_accumulator where child_mat_no = p_mat;
  while v_pending >= v_lot and v_made < MAX_LOTS loop
    perform public.fn_emit_child_demand_slip(p_mat, p_part, v_lot, p_line, p_wd, p_prod_no, p_source_line);
    v_pending := v_pending - v_lot; v_made := v_made + 1;
  end loop;
  update public.child_demand_accumulator set pending_qty = v_pending, updated_at = now() where child_mat_no = p_mat;
end $function$;

-- ── ROLLBACK ──────────────────────────────────────────────────────────────────
-- (1) คืนฟังก์ชันตัวเดิม: create or replace fn_child_short จาก 20261109b_op_stage_stock_trigger_dr.sql
-- (2) คืนยอดค้าง (ถ้าต้องการ):
--   update public.child_demand_accumulator a set pending_qty = b.pending_qty, updated_at = now()
--     from archive.child_demand_accumulator_20261208 b where b.child_mat_no = a.child_mat_no;
