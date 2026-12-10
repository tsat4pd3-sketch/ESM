-- ══ 📦 Store Usage — สโตร์ยืนยันจำนวนใบจองรายบรรทัด (2026-12-09 · คำสั่ง user) ══════════════════════════
-- project: MAIN (ewhdfqwfwofivojtsizn)
-- user: "หลายหน่วยงานสั่งจอง Usage ตาม Costcenter → รวมยอดเพื่อสั่งซื้อ แต่เจ้าหน้าที่ Admin จะตรวจจัดการ
--        ยืนยันจำนวนอีกครั้ง เช่น กรณีจำนวนมากอาจ reject"
-- เคาะกับ user: ผู้ยืนยัน = สโตร์ (su:store) · ยืนยัน "หลังเซ็นครบ 3 ขั้น" · ปรับ/ตัด "รายบรรทัด" พร้อมเหตุผล · สายเซ็นคงเดิม
--
-- ย้อนได้: คอลัมน์ใหม่ nullable ทั้งหมด · ฟังก์ชันใหม่ 1 ตัว · trigger ใหม่ 2 ตัว · `su_issue_booking` = create or replace
--   ย้อน = revert โค้ดก่อน → drop trigger/function ใหม่ → คืน `su_issue_booking` จาก 20261204_store_usage_main.sql → drop column
-- พฤติกรรมที่เปลี่ยน: ใบจองที่อนุมัติครบแต่ "สโตร์ยังไม่ยืนยันจำนวน" จ่ายของไม่ได้ (ต้องยืนยันก่อน) · จ่ายตามจำนวนที่ยืนยัน

alter table public.su_booking_lines
  add column if not exists qty_confirmed numeric check (qty_confirmed is null or qty_confirmed >= 0),   -- null = สโตร์ยังไม่ยืนยัน
  add column if not exists confirm_note  text;                                                          -- เหตุผลเมื่อปรับ/ตัด

alter table public.su_bookings
  add column if not exists confirmed_at      timestamptz,   -- ตัวตัดสิน "ใบนี้ยืนยันแล้ว" (ไม่ใช่ค่าในบรรทัด)
  add column if not exists confirmed_by      uuid,
  add column if not exists confirmed_by_name text;

-- 🔒 ช่องยืนยันเขียนได้ทาง RPC ของสโตร์เท่านั้น (esm.wf_sync) — เขียนตรงจาก client = ถูกล้าง/คงค่าเดิม
create or replace function public.su_confirm_guard()
returns trigger language plpgsql as $$
begin
  if current_setting('esm.wf_sync', true) = 'on' then return new; end if;
  if tg_table_name = 'su_bookings' then
    if tg_op = 'INSERT' then
      new.confirmed_at := null; new.confirmed_by := null; new.confirmed_by_name := null;
    else
      new.confirmed_at := old.confirmed_at; new.confirmed_by := old.confirmed_by; new.confirmed_by_name := old.confirmed_by_name;
    end if;
  else
    new.qty_confirmed := null; new.confirm_note := null;   -- แผนกแก้บรรทัดได้เฉพาะใบร่าง/ตีกลับ = ยังไม่มีการยืนยันอยู่แล้ว
  end if;
  return new;
end $$;
drop trigger if exists trg_su_bookings_confirm_guard on public.su_bookings;
create trigger trg_su_bookings_confirm_guard before insert or update on public.su_bookings
  for each row execute function su_confirm_guard();
drop trigger if exists trg_su_booking_lines_confirm_guard on public.su_booking_lines;
create trigger trg_su_booking_lines_confirm_guard before insert or update on public.su_booking_lines
  for each row execute function su_confirm_guard();

-- ✅ สโตร์ยืนยันจำนวนทั้งใบ — p_lines = [{ id, qty, note }] เฉพาะบรรทัดที่ปรับ · บรรทัดที่ไม่ส่งมา = ยืนยันตามที่จอง
--    ปรับได้ "ลด/ตัดเป็น 0" เท่านั้น (ห้ามเกินที่จอง — ยอดที่ผู้บริหารเซ็นคือเพดาน) · ปรับแล้วต้องมีเหตุผล
--    ยืนยันซ้ำได้จนกว่าจะจ่ายของ
create or replace function public.su_confirm_booking(p_id uuid, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare bk su_bookings%rowtype; l record; e jsonb; q numeric; note text; nm text; k int := 0; cut int := 0;
begin
  if not has_perm('su:store') then raise exception 'ไม่มีสิทธิ์สโตร์ (su:store)'; end if;
  select * into bk from su_bookings where id = p_id for update;
  if not found or bk.status <> 'approved' then raise exception 'ยืนยันจำนวนได้เฉพาะใบจองที่อนุมัติครบแล้วและยังไม่จ่าย'; end if;
  perform set_config('esm.wf_sync', 'on', true);
  for l in select id, qty from su_booking_lines where booking_id = bk.id order by id loop
    q := l.qty; note := null;
    select x into e from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) x where x->>'id' = l.id::text limit 1;
    if found then
      q := coalesce((e->>'qty')::numeric, l.qty);
      note := nullif(trim(coalesce(e->>'note', '')), '');
    end if;
    if q < 0 or q > l.qty then
      perform set_config('esm.wf_sync', 'off', true);
      raise exception 'จำนวนยืนยันต้องอยู่ระหว่าง 0 ถึงจำนวนที่จอง';
    end if;
    if q <> l.qty and note is null then
      perform set_config('esm.wf_sync', 'off', true);
      raise exception 'ปรับ/ตัดจำนวนต้องใส่เหตุผล';
    end if;
    update su_booking_lines set qty_confirmed = q, confirm_note = case when q <> l.qty then note end where id = l.id;
    k := k + 1;
    if q <> l.qty then cut := cut + 1; end if;
  end loop;
  select full_name into nm from profiles where id = auth.uid();
  update su_bookings set confirmed_at = now(), confirmed_by = auth.uid(), confirmed_by_name = nm where id = bk.id;
  perform set_config('esm.wf_sync', 'off', true);
  return jsonb_build_object('ok', true, 'lines', k, 'adjusted', cut);
end $$;
revoke all on function public.su_confirm_booking(uuid, jsonb) from public, anon;
grant execute on function public.su_confirm_booking(uuid, jsonb) to authenticated;

-- 🚚 จ่ายของตามใบจอง = ตามจำนวนที่สโตร์ยืนยัน · ยังไม่ยืนยัน = ไม่ให้จ่าย (เดิมจ่ายตามที่จองทันที)
create or replace function public.su_issue_booking(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare bk su_bookings%rowtype; l record; k int := 0;
begin
  if not has_perm('su:store') then raise exception 'ไม่มีสิทธิ์สโตร์ (su:store)'; end if;
  select * into bk from su_bookings where id = p_id for update;
  if not found or bk.status <> 'approved' then raise exception 'จ่ายได้เฉพาะใบจองที่อนุมัติครบแล้วและยังไม่จ่าย'; end if;
  if bk.confirmed_at is null then raise exception 'สโตร์ต้องยืนยันจำนวนของใบนี้ก่อนจ่าย (Receiving › ยืนยันยอด)'; end if;
  for l in select item_id, qty_confirmed from su_booking_lines where booking_id = bk.id and qty_confirmed > 0 order by item_id loop
    perform su_move('issue', l.item_id, l.qty_confirmed, bk.cost_center, 'booking', bk.id, 'จ่ายตามใบจอง ' || bk.month);
    k := k + 1;
  end loop;
  perform set_config('esm.wf_sync', 'on', true);
  update su_bookings set status = 'issued', issued_at = now() where id = bk.id;
  perform set_config('esm.wf_sync', 'off', true);
  return jsonb_build_object('ok', true, 'lines', k);
end $$;
revoke all on function public.su_issue_booking(uuid) from public, anon;
grant execute on function public.su_issue_booking(uuid) to authenticated;

-- ตรวจผล:
--   select column_name from information_schema.columns where table_schema='public' and table_name='su_booking_lines' and column_name in ('qty_confirmed','confirm_note');
--   select column_name from information_schema.columns where table_schema='public' and table_name='su_bookings' and column_name like 'confirmed%';
--   select proname from pg_proc where proname in ('su_confirm_booking','su_confirm_guard');
