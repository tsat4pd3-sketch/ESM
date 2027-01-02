-- 🗑️ DR ("Product DB" · eyhclzkifitbhbljgoav) — ลบใบผลิตแล้วต้องคืนยอดสต็อกที่ใบนั้นลงไว้เอง (02/01/2570 · ข้อ 111)
-- ต้นเหตุ: หน้า Daily Report ลบแค่แถว prod_orders · รายการสต็อกอัตโนมัติ (ของที่ใบตัด/รับ) ค้างอยู่โดยไม่มีใบ
-- วิธี: เหมือนการถอยใบ (20270101_reopen_order_undo_stock_dr.sql) — ย้ายแถว auto ของใบไปเก็บใน prod_order_stock_undo ใน transaction เดียวกับการลบ
--   + ใบรอรับเข้าคลังที่ยังไม่มีใครกดรับ = ยกเลิก (ไม่งั้นคลังกดรับของจากใบที่ไม่มีแล้ว)
-- ไม่แตะ: แถวที่คนกดรับเข้าคลังแล้ว · ใบที่ถูกลบไปก่อนหน้านี้
create or replace function public.fn_delete_order_stock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  with gone as (
    delete from public.line_stock_transactions t
     where t.ref_order_id = old.id and t.created_by = 'auto' and t.type in ('issue', 'consume')
    returning t.*)
  insert into public.prod_order_stock_undo (order_id, base_qty, txn, removed_by)
  select old.id, old.qty, to_jsonb(g), 'ลบใบผลิต' from gone g;

  update public.stock_receipts
     set status = 'cancelled', cancel_reason = 'ใบผลิต ' || coalesce(old.prod_no, '') || ' ถูกลบ',
         cancelled_by = 'ระบบ', cancelled_at = now()
   where prod_order_id = old.id and status = 'pending';
  return old;
end $$;

drop trigger if exists trg_delete_order_stock on public.prod_orders;
create trigger trg_delete_order_stock before delete on public.prod_orders
  for each row execute function public.fn_delete_order_stock();

-- ตรวจ: select tgname from pg_trigger where tgname = 'trg_delete_order_stock';
-- ย้อนกลับ: drop trigger trg_delete_order_stock on public.prod_orders; drop function public.fn_delete_order_stock();
