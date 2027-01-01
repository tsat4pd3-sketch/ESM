-- DR ("Product DB" · eyhclzkifitbhbljgoav) — รับของใบขอซื้องานช่างได้หลายรอบ (01/01/2027)
-- เดิม: รับ 4 จาก 10 = ปิดใบเป็น received ทันที ของอีก 6 รับเข้าไม่ได้ และ received_qty ถูกเขียนทับ
-- ใหม่: p_close=false และยอดรวมยังไม่ถึงที่สั่ง = ใบค้างเป็น ordered · received_qty สะสม · invoice ต่อท้าย
--       p_qty=0 + p_close=true = ปิดใบที่รับมาแล้วบางส่วน (ไม่แตะสต็อก)
-- แท็บเก่าที่ส่ง 4 ค่า: p_close default true = ปิดใบเหมือนเดิม
-- ย้อน: drop ตัว 5 ค่า แล้วสร้างตัว 4 ค่าจากไฟล์ migration เดิมของ mtn_pr_receive
begin;
drop function if exists public.mtn_pr_receive(uuid, numeric, text, text);
create or replace function public.mtn_pr_receive(
  p_id uuid, p_qty numeric, p_by_name text default null, p_invoice_no text default null, p_close boolean default true)
returns numeric language plpgsql security definer set search_path to 'public' as $function$
declare r public.mtn_purchase_requests%rowtype; v_bal numeric; v_inv text; v_total numeric;
begin
  select * into r from public.mtn_purchase_requests where id = p_id for update;
  if not found then raise exception 'ไม่พบใบขอซื้อ'; end if;
  if p_qty is null or p_qty < 0 or (p_qty = 0 and not (coalesce(p_close, true) and coalesce(r.received_qty, 0) > 0)) then
    raise exception 'จำนวนรับต้องมากกว่า 0';
  end if;
  v_inv := nullif(btrim(coalesce(p_invoice_no, '')), '');
  if r.status not in ('requested', 'ordered') then
    raise exception 'ใบนี้อยู่สถานะ % — รับเข้าไม่ได้ (อาจมีคนกดรับไปแล้ว)', r.status;
  end if;
  v_total := coalesce(r.received_qty, 0) + p_qty;
  update public.mtn_purchase_requests
     set status = case when coalesce(p_close, true) or v_total >= coalesce(r.qty, 0) then 'received' else 'ordered' end,
         received_at = case when p_qty > 0 then now() else received_at end,
         received_by = case when p_qty > 0 then p_by_name else received_by end,
         received_qty = v_total,
         invoice_no = case
           when v_inv is null then invoice_no
           when coalesce(r.received_qty, 0) > 0 and invoice_no is not null and position(v_inv in invoice_no) = 0
             then invoice_no || ', ' || v_inv
           when coalesce(r.received_qty, 0) > 0 and invoice_no is not null then invoice_no
           else v_inv end,
         updated_at = now()
   where id = p_id;
  if r.part_id is not null and p_qty > 0 then
    v_bal := public.mtn_stock_move(
      r.part_id, 'in', p_qty,
      'รับเข้าจาก PR ' || coalesce(r.pr_no, '(ยังไม่มีเลข)')
        || coalesce(' · PO ' || r.po_no, '')
        || coalesce(' · Inv ' || v_inv, ''),
      p_by_name, r.order_id);
  end if;
  return v_bal;
end $function$;
grant execute on function public.mtn_pr_receive(uuid, numeric, text, text, boolean) to anon, authenticated, service_role;
commit;
notify pgrst, 'reload schema';
