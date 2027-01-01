-- ↩️ DR ("Product DB" · eyhclzkifitbhbljgoav) — ถอยใบผลิต (confirmed → open) แล้วต้องคืนยอดสต็อกที่ใบนั้นตัด/รับไว้ (01/01/2570 · คำสั่ง user)
--
-- ต้นเหตุ: หน้า Daily Report สั่งลบแถวใน line_stock_transactions แต่ตารางไม่มี DELETE policy ⇒ ลบได้ 0 แถว
--   และของที่ใบตัดไป (วัตถุดิบ/พาร์ทลูก/ชิ้นขั้น OP) ไม่เคยถูกคืนเลย · ปิดใหม่ก็ไม่คิดใหม่ (child_demand_explosions กันซ้ำ)
--   ⇒ ใบที่ปิดใหม่คนละจำนวน หรือไม่ได้ปิดอีก = ยอดค้างผิด
-- วิธี: ให้ฐานทำเองใน transaction เดียวกับการถอย — ไม่เปิด DELETE ให้ anon (เปิด = ใครก็ลบสมุดสต็อกได้ทั้งเล่ม)
--   ถอยใบ   → ย้ายแถว auto ของใบนั้น (เท่านั้น) ไปเก็บใน prod_order_stock_undo
--   ปิดใหม่ → ลงแถวที่ใบตัดไว้กลับตามสัดส่วนจำนวนใหม่ · ยอดเข้าคลังปกติ fn_post_confirmed_output ลงให้เองอยู่แล้ว
-- ไม่แตะ: แถวที่คนกดรับเข้าคลัง (created_by = ชื่อคน) · ใบขอเติม/สั่งซื้อที่ส่งไปแล้ว (ไม่ส่งซ้ำ) · ใบเก่าที่ถอยไปก่อนหน้านี้
create table if not exists public.prod_order_stock_undo (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null,
  base_qty    numeric,               -- จำนวนที่ใช้ตัดของตอนปิดครั้งก่อน
  txn         jsonb not null,        -- แถวเดิมทั้งแถว (ตรวจย้อนหลังได้)
  removed_at  timestamptz not null default now(),
  removed_by  text,
  replayed_at timestamptz            -- ว่าง = ใบยังไม่ถูกปิดใหม่
);
create index if not exists prod_order_stock_undo_open_idx on public.prod_order_stock_undo (order_id) where replayed_at is null;
alter table public.prod_order_stock_undo enable row level security;   -- ไม่มี policy โดยตั้งใจ: เขียนโดย trigger เท่านั้น
revoke all on public.prod_order_stock_undo from anon, authenticated;
comment on table public.prod_order_stock_undo is 'แถวสต็อกอัตโนมัติที่ถูกถอนตอนถอยใบผลิต — เขียนโดย fn_reopen_order_stock เท่านั้น';

create or replace function public.fn_reopen_order_stock()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_in numeric; v_out numeric;
begin
  if old.status = 'confirmed' and new.status = 'open' then
    with gone as (
      delete from public.line_stock_transactions t
       where t.ref_order_id = new.id and t.created_by = 'auto' and t.type in ('issue', 'consume')
      returning t.*)
    insert into public.prod_order_stock_undo (order_id, base_qty, txn, removed_by)
    select new.id, old.qty, to_jsonb(g), new.reopened_by from gone g;
    return null;
  end if;

  -- จำนวนที่ใช้ = กติกาเดียวกับ fn_explode_child_demand
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    v_in := new.qty;  v_out := coalesce(new.qty_ok, new.qty);
  elsif new.status in ('carry_over', 'cancelled') and old.status is distinct from new.status then
    v_in := new.qty_actual;  v_out := new.qty_actual;
  else
    return null;
  end if;
  if coalesce(v_in, 0) <= 0 then return null; end if;

  with again as (
    update public.prod_order_stock_undo u set replayed_at = now()
     where u.order_id = new.id and u.replayed_at is null
    returning u.base_qty, jsonb_populate_record(null::public.line_stock_transactions, u.txn) as t)
  insert into public.line_stock_transactions
    (line_name, mat_no, part_name, qty, type, ref_session_id, ref_order_id, work_date, note, created_by, storage_location)
  select (a.t).line_name, (a.t).mat_no, (a.t).part_name,
         case when (a.t).type = 'issue' then v_out
              when coalesce(a.base_qty, 0) > 0 then (a.t).qty * v_in / a.base_qty
              else (a.t).qty end,
         (a.t).type, new.session_id, new.id, (a.t).work_date,
         replace((a.t).note, ' · ปิดใหม่หลังถอยใบ', '') || ' · ปิดใหม่หลังถอยใบ', 'auto', (a.t).storage_location
    from again a
   where (a.t).type = 'consume'
      -- ยอดเข้าของขั้น OP: fn_post_confirmed_output ไม่ลงให้ ต้องลงกลับที่นี่ · พาร์ทปกติมันลงให้เองแล้ว
      or (v_out > 0 and exists (select 1 from public.dr_products d
                   where d.mat_no = new.mat_no and d.is_active and coalesce(d.is_operation, false)));
  return null;
end $$;

drop trigger if exists trg_reopen_order_stock on public.prod_orders;
create trigger trg_reopen_order_stock after update of status on public.prod_orders
  for each row when (old.status is distinct from new.status) execute function public.fn_reopen_order_stock();

-- ตรวจ: select tgname from pg_trigger where tgname = 'trg_reopen_order_stock';
-- ย้อนกลับ: drop trigger trg_reopen_order_stock on public.prod_orders; drop function public.fn_reopen_order_stock();
--   (เก็บตาราง prod_order_stock_undo ไว้ = ประวัติแถวที่ถอนแล้ว)
