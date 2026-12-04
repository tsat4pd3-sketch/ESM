-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 📦 Store Usage — วัสดุสิ้นเปลือง + PPE (Asset Usage) · เฟส ① (2026-12-04 · คำสั่ง user)
-- Project: **Main** (`ewhdfqwfwofivojtsizn` · จอ Supabase "MAIN") — RLS + has_perm (ไม่ใช่ DR)
-- 📄 docs/modules/store-usage.md · สูตรฝั่งจอ src/utils/storeUsage.js
--
-- กฎธุรกิจที่ user เคาะ (04/12):
--   · สโตร์กลางถือของ → จ่ายเข้า "สต็อกแผนก" ราย Cost Center · ตัดค่าใช้จ่ายตาม CC (PPE ไม่ลงรายคน)
--   · สต็อกแผนก = ระบบคิดเอง (รับจากสโตร์ − บันทึกใช้ ± ตรวจนับ) — แผนกต้องบันทึกการใช้ทุกครั้ง
--   · ใบจอง Asset Usage ล่วงหน้า 1 เดือน (ถอดแบบใบจริง) ≠ ใบขอเบิกรายครั้ง — คนละใบ
--       ใบจอง  : ผู้จอง → หัวหน้าแผนก → ผู้จัดการแผนก → ผู้จัดการทั่วไป (e-Workflow `su_booking` · 3 ขั้น)
--       ใบขอเบิก: ผู้ขอ → หัวหน้า 1 ชั้น (e-Workflow `su_request` · 1 ขั้น) → สโตร์จ่าย
--   · งบเดือนราย CC = admin ของ CC กรอกเอง (su:budget + ขอบเขต CC)
--   · ราคาจากทะเบียน · ตรึงราคา/คงเหลือ/MAX/MIN ลงบรรทัดใบจองตอนส่งเซ็น (ใบที่ส่งแล้ว = บันทึก)
--
-- สต็อกเปลี่ยนได้ทาง RPC `su_move` ทางเดียว (FOR UPDATE · ห้ามติดลบ · ledger ในธุรกรรมเดียวกัน)
--   ด่านจริง = trigger su_stock_guard (แก้ store_qty / on_hand ตรงๆ = ล้ม)
--
-- ROLLBACK (ย้อนโค้ดก่อน แล้วค่อยรันชุดนี้):
--   drop trigger if exists trg_wf_su_sync on public.wf_instances; drop function if exists public.wf_su_sync();
--   คืน wf_request_publish จาก archive.bk_fn_20261204_su (คอลัมน์ def — รันทั้งแถว)
--   update wf_defs set status='retired' where key in ('su_booking','su_request');  (ห้าม delete — wf_instances อ้างอยู่)
--   drop function if exists public.su_import; drop table if exists public.su_monthly;
--   delete from doc_forms where doc_key = 'xlsx_store_usage';
--   drop table if exists public.su_txns, public.su_request_lines, public.su_requests,
--     public.su_booking_lines, public.su_bookings, public.su_budgets, public.su_cc_items, public.su_items;
--   drop function if exists public.su_move, public.su_submit_booking, public.su_submit_request,
--     public.su_issue_booking, public.su_issue_request, public.su_set_reserv, public.su_can_write_cc;
--   delete from permission_catalog where resource='su';
--   delete from role_permissions where permission_key in ('page:/store-usage','su:store','su:book','su:budget');
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

create schema if not exists archive;
create table if not exists archive.bk_fn_20261204_su as
  select p.proname::text as name, pg_get_functiondef(p.oid) as def, now() as saved_at
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'wf_request_publish';

-- ── ⓪ ขอบเขต CC ฝั่ง DB — ตรรกะเดียวกับ canWriteScope({kind:'cost_center'}) · CC ที่ผังไม่รู้จัก = บล็อก (fail-closed) ──
create or replace function public.su_can_write_cc(p_cc text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_ccs text[]; v_node uuid; v_cov text; v_units text[]; v_key text;
begin
  if auth.uid() is null then return true; end if;                  -- service/edge
  if public.app_all_units() then return true; end if;
  if coalesce(trim(p_cc), '') = '' then return false; end if;
  select resp_cost_centers into v_ccs from public.profiles where id = auth.uid();
  if trim(p_cc) = any(coalesce(v_ccs, '{}')) then return true; end if;
  select n.id into v_node from public.org_nodes n
   where n.is_active and trim(n.cost_center) = trim(p_cc)
   order by array_position(array['section','department','line','team'], n.kind::text) nulls last limit 1;
  if v_node is null then return false; end if;
  if coalesce(array_length(v_ccs, 1), 0) > 0 then
    v_cov := public.app_cc_covers(v_node, v_ccs);
    if v_cov = 'yes' then return true; end if;
    if v_cov = 'no' then return false; end if;
  end if;
  v_units := public.app_write_units();
  v_key := public.app_section_key_of(v_node);
  return v_key is not null and exists (select 1 from unnest(coalesce(v_units, '{}')) u where lower(trim(u)) = lower(trim(v_key)));
end $$;
revoke all on function public.su_can_write_cc(text) from public, anon;
grant execute on function public.su_can_write_cc(text) to authenticated;

-- ── ① ทะเบียนของ (สโตร์กลาง) ──────────────────────────────────────────────────────────────────────
create table if not exists public.su_items (
  id          uuid primary key default gen_random_uuid(),
  mat_no      text not null unique,                       -- Material SAP (เช่น 340000003)
  name        text not null,
  kind        text not null default 'consumable' check (kind in ('consumable', 'ppe')),
  ppe_item_id bigint references public.ppe_items(id) on delete set null,
  uom         text not null default 'EA',
  unit_price  numeric check (unit_price is null or unit_price >= 0),   -- null = ยังไม่มีราคา (ห้ามตีเป็น 0)
  pack_qty    numeric not null default 1 check (pack_qty > 0),
  lead_days   int check (lead_days is null or lead_days >= 0),
  store_qty   numeric not null default 0 check (store_qty >= 0),       -- เปลี่ยนได้ทาง su_move เท่านั้น
  store_min   numeric check (store_min is null or store_min >= 0),
  store_max   numeric check (store_max is null or store_max >= 0),
  location    text,                                                     -- ชั้นวาง/ช่อง
  order_rule  text,                                                     -- กติกาสั่งซื้อ (ชีต 'สั่งซื้อจำกัดจำนวน' เช่น ห้ามมีเศษ / ขั้นต่ำ 2,000 บาท)
  is_active   boolean not null default true,
  note        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ── ② สต็อกแผนก ราย CC × ของ (MAX/MIN ตั้งโดยแผนก · on_hand = ระบบคิด) ────────────────────────────
create table if not exists public.su_cc_items (
  id          uuid primary key default gen_random_uuid(),
  cost_center text not null,
  item_id     uuid not null references public.su_items(id) on delete restrict,
  max_qty     numeric check (max_qty is null or max_qty >= 0),
  min_qty     numeric check (min_qty is null or min_qty >= 0),
  on_hand     numeric not null default 0 check (on_hand >= 0),         -- เปลี่ยนได้ทาง su_move / su_import เท่านั้น
  dept_label  text,                                                     -- ชื่อแผนกตามไฟล์ Excel ของสโตร์ (อ้างอิง/ออกไฟล์ · ไม่ใช่ขอบเขตสิทธิ์)
  updated_at  timestamptz not null default now(),
  unique (cost_center, item_id)
);
create index if not exists su_cc_items_item_idx on public.su_cc_items (item_id);

-- ── ③ งบเดือนราย CC (admin ของ CC กรอกเอง) ─────────────────────────────────────────────────────────
create table if not exists public.su_budgets (
  cost_center text not null,
  month       text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount      numeric not null check (amount >= 0),
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  primary key (cost_center, month)
);

-- ── ④ ใบจอง Asset Usage รายเดือน ────────────────────────────────────────────────────────────────────
create table if not exists public.su_bookings (
  id              uuid primary key default gen_random_uuid(),
  month           text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  cost_center     text not null,
  status          text not null default 'draft' check (status in ('draft', 'in_review', 'approved', 'rejected', 'issued')),
  wf_instance_id  uuid,
  sap_reserv_no   text,                       -- สโตร์กรอกหลังอนุมัติ (SAP Reservation)
  reject_reason   text,
  approved_at     timestamptz,
  issued_at       timestamptz,
  section         text,
  created_by      uuid default auth.uid(),
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (cost_center, month)
);
create index if not exists su_bookings_month_idx on public.su_bookings (month, status);

create table if not exists public.su_booking_lines (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.su_bookings(id) on delete cascade,
  item_id      uuid not null references public.su_items(id) on delete restrict,
  qty          numeric not null default 0 check (qty >= 0),
  use_note     text,                          -- ใช้งาน/เดือน (เช่น "ตามหน้างาน")
  over_reason  text,                          -- คงเหลือหลังรับ > MAX ต้องมีเหตุผล (ด่านตอนส่ง)
  remark       text,
  on_hand_snap numeric, max_snap numeric, min_snap numeric, price_snap numeric,   -- ตรึงตอนส่งเซ็น
  unique (booking_id, item_id)
);

-- ── ⑤ ใบขอเบิกรายครั้ง ──────────────────────────────────────────────────────────────────────────────
create table if not exists public.su_requests (
  id              uuid primary key default gen_random_uuid(),
  cost_center     text not null,
  reason          text,
  status          text not null default 'draft' check (status in ('draft', 'in_review', 'approved', 'rejected', 'issued')),
  wf_instance_id  uuid,
  reject_reason   text,
  approved_at     timestamptz,
  issued_at       timestamptz,
  issued_by_name  text,
  section         text,
  created_by      uuid default auth.uid(),
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists su_requests_status_idx on public.su_requests (status, updated_at desc);

create table if not exists public.su_request_lines (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references public.su_requests(id) on delete cascade,
  item_id     uuid not null references public.su_items(id) on delete restrict,
  qty         numeric not null check (qty > 0),
  unique (request_id, item_id)
);

-- ── ⑥ ledger (เขียนทาง RPC เท่านั้น) ──────────────────────────────────────────────────────────────
create table if not exists public.su_txns (
  id          bigserial primary key,
  item_id     uuid not null references public.su_items(id) on delete restrict,
  kind        text not null check (kind in ('receive', 'issue', 'use', 'count_store', 'count_cc')),
  cost_center text,
  store_delta numeric not null default 0,
  cc_delta    numeric not null default 0,
  store_bal   numeric,
  cc_bal      numeric,
  unit_price  numeric,                        -- ราคา ณ วันเคลื่อนไหว (ตรึง)
  value       numeric,                        -- issue = ยอดตัดเข้า CC · null = ไม่มีราคา
  ref_kind    text check (ref_kind is null or ref_kind in ('booking', 'request')),
  ref_id      uuid,
  note        text,
  by_id       uuid default auth.uid(),
  by_name     text,
  created_at  timestamptz not null default now()
);
create index if not exists su_txns_item_idx on public.su_txns (item_id, created_at desc);
create index if not exists su_txns_cc_idx on public.su_txns (cost_center, created_at desc);

-- ── ⑥ข ประวัติรายเดือน ราย CC × ของ (จากไฟล์ Excel ของสโตร์ · เขียนทาง su_import เท่านั้น) ─────────────
--   1 แถว = เดือนที่จอง M: ordered = สั่ง (จอง) ในเดือน M ⇒ ของเข้าต้นเดือน M+1 · used = ยอดเบิกใช้ในเดือน M
--   closing = คงเหลือสิ้นเดือน M · opening_next = คงเหลือต้นเดือน M+1 (= ordered + closing ตามสูตรไฟล์)
--   ค่าติดลบเก็บตามไฟล์ (เป็นประวัติ ห้ามแต่ง) · เดือนหลังเริ่มใช้ระบบ คิดจาก su_txns แทน
create table if not exists public.su_monthly (
  cost_center  text not null,
  item_id      uuid not null references public.su_items(id) on delete cascade,
  month        text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  ordered      numeric,
  used         numeric,
  closing      numeric,
  opening_next numeric,
  source       text not null default 'excel' check (source in ('excel', 'system')),
  updated_at   timestamptz not null default now(),
  primary key (cost_center, item_id, month)
);
create index if not exists su_monthly_item_idx on public.su_monthly (item_id, month);
alter table public.su_monthly enable row level security;
drop policy if exists su_monthly_select on public.su_monthly;
create policy su_monthly_select on public.su_monthly for select to authenticated using (true);
grant select on public.su_monthly to authenticated;
revoke all on public.su_monthly from anon;

-- ── ⑦ ด่าน trigger ─────────────────────────────────────────────────────────────────────────────────
-- 🔒 ยอดสต็อกเปลี่ยนได้ทาง su_move เท่านั้น (esm.su_move = on)
create or replace function public.su_stock_guard()
returns trigger language plpgsql as $$
begin
  if current_setting('esm.su_move', true) = 'on' then new.updated_at := now(); return new; end if;
  if tg_table_name = 'su_items' then
    if tg_op = 'INSERT' and new.store_qty <> 0 then raise exception 'ยอดคงคลังเริ่มต้นต้องเป็น 0 — รับเข้าผ่าน "รับของเข้าสโตร์"'; end if;
    if tg_op = 'UPDATE' and new.store_qty is distinct from old.store_qty then raise exception 'แก้ยอดคงคลังตรงๆ ไม่ได้ — ใช้รับเข้า/ตรวจนับ'; end if;
  else
    if tg_op = 'INSERT' and new.on_hand <> 0 then raise exception 'ยอดคงเหลือแผนกเริ่มต้นต้องเป็น 0 — ใช้ "ตรวจนับ"'; end if;
    if tg_op = 'UPDATE' and (new.on_hand is distinct from old.on_hand or new.cost_center is distinct from old.cost_center or new.item_id is distinct from old.item_id) then
      raise exception 'แก้ยอดคงเหลือ/ย้าย CC ตรงๆ ไม่ได้ — ใช้บันทึกใช้/ตรวจนับ';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_su_items_guard on public.su_items;
create trigger trg_su_items_guard before insert or update on public.su_items for each row execute function su_stock_guard();
drop trigger if exists trg_su_cc_items_guard on public.su_cc_items;
create trigger trg_su_cc_items_guard before insert or update on public.su_cc_items for each row execute function su_stock_guard();

-- 🔒 หัวใบ (จอง/ขอเบิก): เนื้อหาแก้ได้เฉพาะ draft/rejected · สถานะ/ช่องสายเซ็นเปลี่ยนทาง RPC/engine เท่านั้น (esm.wf_sync)
create or replace function public.su_doc_guard()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if current_setting('esm.wf_sync', true) is distinct from 'on' then
      new.status := 'draft'; new.wf_instance_id := null; new.approved_at := null; new.reject_reason := null; new.issued_at := null;
      if tg_table_name = 'su_bookings' then new.sap_reserv_no := null; end if;
    end if;
    return new;
  end if;
  if current_setting('esm.wf_sync', true) = 'on' then new.updated_at := now(); return new; end if;
  if new.status is distinct from old.status or new.wf_instance_id is distinct from old.wf_instance_id
     or new.approved_at is distinct from old.approved_at or new.issued_at is distinct from old.issued_at
     or new.reject_reason is distinct from old.reject_reason or new.cost_center is distinct from old.cost_center
     or new.created_by is distinct from old.created_by then
    raise exception 'สถานะ/CC ของใบเปลี่ยนได้ทางปุ่มส่งเซ็น/อนุมัติ/จ่ายของเท่านั้น';
  end if;
  if tg_table_name = 'su_bookings' and (to_jsonb(new)->>'sap_reserv_no') is distinct from (to_jsonb(old)->>'sap_reserv_no') then
    raise exception 'เลข SAP Reserv. กรอกทางปุ่มของสโตร์เท่านั้น';
  end if;
  if old.status not in ('draft', 'rejected') then raise exception 'ใบนี้ส่งเซ็นแล้ว — แก้ไม่ได้'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_su_bookings_guard on public.su_bookings;
create trigger trg_su_bookings_guard before insert or update on public.su_bookings for each row execute function su_doc_guard();
drop trigger if exists trg_su_requests_guard on public.su_requests;
create trigger trg_su_requests_guard before insert or update on public.su_requests for each row execute function su_doc_guard();

-- 🔒 บรรทัด: แก้ได้เมื่อหัวใบยังเป็น draft/rejected (ตรึง snapshot ตอนส่ง = esm.wf_sync)
create or replace function public.su_line_guard()
returns trigger language plpgsql as $$
declare st text; pid uuid;
begin
  if current_setting('esm.wf_sync', true) = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_table_name = 'su_booking_lines' then
    if tg_op = 'DELETE' then pid := old.booking_id; else pid := new.booking_id; end if;
    select status into st from su_bookings where id = pid;
    if tg_op = 'UPDATE' then
      if new.booking_id is distinct from old.booking_id then raise exception 'ย้ายบรรทัดข้ามใบไม่ได้'; end if;
    end if;
    if tg_op <> 'DELETE' then new.on_hand_snap := null; new.max_snap := null; new.min_snap := null; new.price_snap := null; end if;
  else
    if tg_op = 'DELETE' then pid := old.request_id; else pid := new.request_id; end if;
    select status into st from su_requests where id = pid;
    if tg_op = 'UPDATE' then
      if new.request_id is distinct from old.request_id then raise exception 'ย้ายบรรทัดข้ามใบไม่ได้'; end if;
    end if;
  end if;
  if st is null and tg_op = 'DELETE' then return old; end if;   -- ลบหัวใบ (cascade)
  if st not in ('draft', 'rejected') then raise exception 'ใบนี้ส่งเซ็นแล้ว — แก้รายการไม่ได้'; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists trg_su_booking_lines_guard on public.su_booking_lines;
create trigger trg_su_booking_lines_guard before insert or update or delete on public.su_booking_lines for each row execute function su_line_guard();
drop trigger if exists trg_su_request_lines_guard on public.su_request_lines;
create trigger trg_su_request_lines_guard before insert or update or delete on public.su_request_lines for each row execute function su_line_guard();

-- ── ⑧ RLS + GRANT (ครบทุก cmd ที่ client ใช้) ─────────────────────────────────────────────────────
alter table public.su_items enable row level security;
alter table public.su_cc_items enable row level security;
alter table public.su_budgets enable row level security;
alter table public.su_bookings enable row level security;
alter table public.su_booking_lines enable row level security;
alter table public.su_requests enable row level security;
alter table public.su_request_lines enable row level security;
alter table public.su_txns enable row level security;

drop policy if exists su_items_select on public.su_items;
drop policy if exists su_items_insert on public.su_items;
drop policy if exists su_items_update on public.su_items;
drop policy if exists su_items_delete on public.su_items;
create policy su_items_select on public.su_items for select to authenticated using (true);
create policy su_items_insert on public.su_items for insert to authenticated with check (has_perm('su:store'));
create policy su_items_update on public.su_items for update to authenticated using (has_perm('su:store')) with check (has_perm('su:store'));
create policy su_items_delete on public.su_items for delete to authenticated using (has_perm('su:store') and store_qty = 0);

drop policy if exists su_cc_items_select on public.su_cc_items;
drop policy if exists su_cc_items_insert on public.su_cc_items;
drop policy if exists su_cc_items_update on public.su_cc_items;
drop policy if exists su_cc_items_delete on public.su_cc_items;
create policy su_cc_items_select on public.su_cc_items for select to authenticated using (true);
create policy su_cc_items_insert on public.su_cc_items for insert to authenticated
  with check (has_perm('su:store') or (has_perm('su:book') and su_can_write_cc(cost_center)));
create policy su_cc_items_update on public.su_cc_items for update to authenticated
  using (has_perm('su:store') or (has_perm('su:book') and su_can_write_cc(cost_center)))
  with check (has_perm('su:store') or (has_perm('su:book') and su_can_write_cc(cost_center)));
create policy su_cc_items_delete on public.su_cc_items for delete to authenticated
  using (on_hand = 0 and (has_perm('su:store') or (has_perm('su:book') and su_can_write_cc(cost_center))));

drop policy if exists su_budgets_select on public.su_budgets;
drop policy if exists su_budgets_insert on public.su_budgets;
drop policy if exists su_budgets_update on public.su_budgets;
drop policy if exists su_budgets_delete on public.su_budgets;
create policy su_budgets_select on public.su_budgets for select to authenticated using (true);
create policy su_budgets_insert on public.su_budgets for insert to authenticated with check (has_perm('su:budget') and su_can_write_cc(cost_center));
create policy su_budgets_update on public.su_budgets for update to authenticated
  using (has_perm('su:budget') and su_can_write_cc(cost_center)) with check (has_perm('su:budget') and su_can_write_cc(cost_center));
create policy su_budgets_delete on public.su_budgets for delete to authenticated using (has_perm('su:budget') and su_can_write_cc(cost_center));

drop policy if exists su_bookings_select on public.su_bookings;
drop policy if exists su_bookings_insert on public.su_bookings;
drop policy if exists su_bookings_update on public.su_bookings;
drop policy if exists su_bookings_delete on public.su_bookings;
create policy su_bookings_select on public.su_bookings for select to authenticated using (true);
create policy su_bookings_insert on public.su_bookings for insert to authenticated
  with check (has_perm('su:book') and su_can_write_cc(cost_center) and created_by = auth.uid());
create policy su_bookings_update on public.su_bookings for update to authenticated
  using (has_perm('su:book') and su_can_write_cc(cost_center)) with check (has_perm('su:book') and su_can_write_cc(cost_center));
create policy su_bookings_delete on public.su_bookings for delete to authenticated
  using (has_perm('su:book') and su_can_write_cc(cost_center) and status = 'draft' and wf_instance_id is null);

drop policy if exists su_booking_lines_select on public.su_booking_lines;
drop policy if exists su_booking_lines_write on public.su_booking_lines;
create policy su_booking_lines_select on public.su_booking_lines for select to authenticated using (true);
create policy su_booking_lines_write on public.su_booking_lines for all to authenticated
  using (has_perm('su:book') and exists (select 1 from su_bookings b where b.id = booking_id and su_can_write_cc(b.cost_center)))
  with check (has_perm('su:book') and exists (select 1 from su_bookings b where b.id = booking_id and su_can_write_cc(b.cost_center)));

drop policy if exists su_requests_select on public.su_requests;
drop policy if exists su_requests_insert on public.su_requests;
drop policy if exists su_requests_update on public.su_requests;
drop policy if exists su_requests_delete on public.su_requests;
create policy su_requests_select on public.su_requests for select to authenticated using (true);
create policy su_requests_insert on public.su_requests for insert to authenticated
  with check (has_perm('su:book') and su_can_write_cc(cost_center) and created_by = auth.uid());
create policy su_requests_update on public.su_requests for update to authenticated
  using (has_perm('su:book') and su_can_write_cc(cost_center)) with check (has_perm('su:book') and su_can_write_cc(cost_center));
create policy su_requests_delete on public.su_requests for delete to authenticated
  using (has_perm('su:book') and su_can_write_cc(cost_center) and status = 'draft' and wf_instance_id is null);

drop policy if exists su_request_lines_select on public.su_request_lines;
drop policy if exists su_request_lines_write on public.su_request_lines;
create policy su_request_lines_select on public.su_request_lines for select to authenticated using (true);
create policy su_request_lines_write on public.su_request_lines for all to authenticated
  using (has_perm('su:book') and exists (select 1 from su_requests r where r.id = request_id and su_can_write_cc(r.cost_center)))
  with check (has_perm('su:book') and exists (select 1 from su_requests r where r.id = request_id and su_can_write_cc(r.cost_center)));

drop policy if exists su_txns_select on public.su_txns;
create policy su_txns_select on public.su_txns for select to authenticated using (true);

grant select, insert, update, delete on public.su_items, public.su_cc_items, public.su_budgets,
  public.su_bookings, public.su_booking_lines, public.su_requests, public.su_request_lines to authenticated;
grant select on public.su_txns to authenticated;
revoke all on public.su_items, public.su_cc_items, public.su_budgets, public.su_bookings, public.su_booking_lines,
  public.su_requests, public.su_request_lines, public.su_txns from anon;

do $$ declare t text; begin
  foreach t in array array['su_items','su_cc_items','su_budgets','su_bookings','su_booking_lines','su_requests','su_request_lines'] loop
    execute format('drop trigger if exists trg_audit on public.%I', t);
    execute format('create trigger trg_audit after insert or delete or update on public.%I for each row execute function fn_audit()', t);
  end loop;
end $$;

-- ── ⑨ RPC เคลื่อนไหวสต็อก — ทางเดียว ─────────────────────────────────────────────────────────────
--   receive     สโตร์รับเข้า (+store)                    · su:store
--   issue       สโตร์จ่ายเข้าแผนก (−store +cc · ตัดเงินเข้า CC) · su:store
--   use         แผนกบันทึกใช้ (−cc)                       · su:book + ขอบเขต CC
--   count_store ตรวจนับสโตร์ (p_qty = ยอดที่นับได้)          · su:store
--   count_cc    ตรวจนับแผนก (p_qty = ยอดที่นับได้)          · su:book + ขอบเขต CC
create or replace function public.su_move(p_kind text, p_item uuid, p_qty numeric, p_cc text default null,
  p_ref_kind text default null, p_ref_id uuid default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it su_items%rowtype; ci su_cc_items%rowtype; sd numeric := 0; cd numeric := 0; nm text; cc text := nullif(trim(p_cc), '');
begin
  if p_kind not in ('receive', 'issue', 'use', 'count_store', 'count_cc') then raise exception 'ชนิดรายการไม่รู้จัก: %', p_kind; end if;
  if p_qty is null or p_qty < 0 or (p_kind in ('receive', 'issue', 'use') and p_qty = 0) then raise exception 'จำนวนไม่ถูกต้อง'; end if;
  if p_kind in ('receive', 'issue', 'count_store') and not has_perm('su:store') then raise exception 'ไม่มีสิทธิ์สโตร์ (su:store)'; end if;
  if p_kind in ('use', 'count_cc') then
    if not has_perm('su:book') then raise exception 'ไม่มีสิทธิ์บันทึกของแผนก (su:book)'; end if;
    if not su_can_write_cc(cc) then raise exception 'Cost Center % อยู่นอกขอบเขตที่คุณแก้ได้', coalesce(cc, '(ว่าง)'); end if;
  end if;
  if p_kind in ('issue', 'use', 'count_cc') and cc is null then raise exception 'ต้องระบุ Cost Center'; end if;
  select full_name into nm from profiles where id = auth.uid();
  select * into it from su_items where id = p_item for update;
  if not found then raise exception 'ไม่พบรายการนี้ในทะเบียน'; end if;
  if p_kind in ('issue', 'use', 'count_cc') then
    insert into su_cc_items (cost_center, item_id) values (cc, p_item) on conflict (cost_center, item_id) do nothing;
    select * into ci from su_cc_items where cost_center = cc and item_id = p_item for update;
  end if;
  if p_kind = 'receive' then sd := p_qty;
  elsif p_kind = 'issue' then sd := -p_qty; cd := p_qty;
  elsif p_kind = 'use' then cd := -p_qty;
  elsif p_kind = 'count_store' then sd := p_qty - it.store_qty;
  else cd := p_qty - ci.on_hand;
  end if;
  if it.store_qty + sd < 0 then raise exception 'สโตร์มี % % ไม่พอจ่าย % %', it.store_qty, it.uom, -sd, it.uom; end if;
  if ci.id is not null and ci.on_hand + cd < 0 then raise exception 'แผนก % มี % % ไม่พอตัดใช้ % % — ตรวจนับก่อน', cc, ci.on_hand, it.uom, -cd, it.uom; end if;
  if sd = 0 and cd = 0 then return jsonb_build_object('ok', true, 'changed', false); end if;
  perform set_config('esm.su_move', 'on', true);
  if sd <> 0 then update su_items set store_qty = store_qty + sd where id = p_item; end if;
  if cd <> 0 then update su_cc_items set on_hand = on_hand + cd where id = ci.id; end if;
  perform set_config('esm.su_move', 'off', true);
  insert into su_txns (item_id, kind, cost_center, store_delta, cc_delta, store_bal, cc_bal, unit_price, value, ref_kind, ref_id, note, by_id, by_name)
  values (p_item, p_kind, cc, sd, cd, it.store_qty + sd, case when ci.id is null then null else ci.on_hand + cd end,
          it.unit_price, case when p_kind = 'issue' and it.unit_price is not null then p_qty * it.unit_price end,
          p_ref_kind, p_ref_id, nullif(trim(p_note), ''), auth.uid(), nm);
  return jsonb_build_object('ok', true, 'changed', true, 'store_bal', it.store_qty + sd,
    'cc_bal', case when ci.id is null then null else ci.on_hand + cd end);
end $$;
revoke all on function public.su_move(text, uuid, numeric, text, text, uuid, text) from public, anon;
grant execute on function public.su_move(text, uuid, numeric, text, text, uuid, text) to authenticated;

-- ── ⑩ ใบงานระบบ e-Workflow (owner 'ระบบ' ⇒ ปรับผู้อนุมัติได้เฉพาะ admin ที่ /workflow-designer) ─────────
do $$
declare did uuid; vid uuid;
begin
  if not exists (select 1 from wf_defs where key = 'su_booking') then
    insert into wf_defs (key, name, description, owner_section, number_prefix, status)
    values ('su_booking', 'ใบจอง Asset Usage รายเดือน — อนุมัติ', 'ใบงานระบบ: สายเซ็นใบจองวัสดุสิ้นเปลือง/PPE ล่วงหน้า 1 เดือน (ตัวใบอยู่ที่ /store-usage) · ปรับได้เฉพาะผู้อนุมัติ', 'ระบบ', 'SUB', 'draft')
    returning id into did;
    insert into wf_versions (def_id, version_no, form_schema, flow_schema, start_roles, status, published_at)
    values (did, 1, '{"fields": []}'::jsonb,
      '{"record": "su_booking", "onReturn": "first", "steps": [
         {"key": "head", "label": "หัวหน้าแผนก", "kind": "approve", "sig_label": "หัวหน้าแผนก", "assignee": {"rule": "creator_head", "levels": 1}},
         {"key": "mgr",  "label": "ผู้จัดการแผนก", "kind": "approve", "sig_label": "ผู้จัดการแผนก", "assignee": {"rule": "creator_head", "levels": 2}},
         {"key": "gm",   "label": "ผู้จัดการทั่วไป", "kind": "approve", "sig_label": "ผู้จัดการทั่วไป", "assignee": {"rule": "creator_head", "levels": 3}}]}'::jsonb,
      '{}', 'published', now())
    returning id into vid;
    update wf_defs set current_version_id = vid, status = 'active' where id = did;
  end if;
  if not exists (select 1 from wf_defs where key = 'su_request') then
    insert into wf_defs (key, name, description, owner_section, number_prefix, status)
    values ('su_request', 'ใบขอเบิกวัสดุสิ้นเปลือง/PPE — อนุมัติ', 'ใบงานระบบ: ใบขอเบิกรายครั้ง (ตัวใบอยู่ที่ /store-usage) · หัวหน้าอนุมัติแล้วสโตร์จ่าย · ปรับได้เฉพาะผู้อนุมัติ', 'ระบบ', 'SUR', 'draft')
    returning id into did;
    insert into wf_versions (def_id, version_no, form_schema, flow_schema, start_roles, status, published_at)
    values (did, 1, '{"fields": []}'::jsonb,
      '{"record": "su_request", "onReturn": "first", "steps": [
         {"key": "head", "label": "หัวหน้า", "kind": "approve", "sig_label": "หัวหน้า", "assignee": {"rule": "creator_head", "levels": 1}}]}'::jsonb,
      '{}', 'published', now())
    returning id into vid;
    update wf_defs set current_version_id = vid, status = 'active' where id = did;
  end if;
end $$;

-- ── ⑪ wf_request_publish — แปะทับตัวที่ลงอยู่จริง (หาจุดยึดไม่เจอ = ล้มทั้ง migration) ──────────────
do $patch$
declare d text;
  lst constant text := $a$in ('four_m', 'wi_doc')$a$;
  anchor constant text := $a$select count(*) into ng from$a$;
  blk text := $b$if rec in ('su_booking', 'su_request') then
    if b is not null then raise exception 'ใบ Store Usage ผูกรอบเอกสารซ้อนไม่ได้'; end if;
    if rec = 'su_booking' and (n <> 3 or v.flow_schema->'steps'->0->>'key' <> 'head' or v.flow_schema->'steps'->1->>'key' <> 'mgr' or v.flow_schema->'steps'->2->>'key' <> 'gm') then
      raise exception 'ใบจอง Asset Usage ต้องมี 3 ขั้น หัวหน้าแผนก → ผู้จัดการแผนก → ผู้จัดการทั่วไป (ปรับได้เฉพาะผู้เซ็น)';
    end if;
    if rec = 'su_request' and (n <> 1 or v.flow_schema->'steps'->0->>'key' <> 'head') then
      raise exception 'ใบขอเบิกต้องมี 1 ขั้น หัวหน้า (ปรับได้เฉพาะผู้เซ็น)';
    end if;
    if exists (select 1 from jsonb_array_elements(v.flow_schema->'steps') s where coalesce(s->>'kind', 'approve') <> 'approve' or s ? 'skip_if') then
      raise exception 'ขั้นของใบ Store Usage ต้องเป็นขั้นอนุมัติ (ไม่มีเงื่อนไขข้ามขั้น)';
    end if;
  end if;
  $b$;
begin
  d := pg_get_functiondef('public.wf_request_publish(uuid)'::regprocedure);
  if position('su_booking' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, lst, ''))) / length(lst) <> 2 then raise exception 'wf_request_publish: รายชื่อใบผูกระเบียนไม่ตรงที่คาด (ต้องพบ 2 จุด)'; end if;
  if position(anchor in d) = 0 then raise exception 'wf_request_publish: ไม่พบจุดยึด'; end if;
  d := replace(d, lst, $a$in ('four_m', 'wi_doc', 'su_booking', 'su_request')$a$);
  d := replace(d, anchor, blk || anchor);
  execute d;
end $patch$;

-- ── ⑫ ส่งเซ็น ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.su_next_doc_no(p_prefix text)
returns text language plpgsql security definer set search_path = public as $$
declare ym text := to_char(now() at time zone 'Asia/Bangkok', 'YYMM'); seq int; pre text := upper(p_prefix);
begin
  perform pg_advisory_xact_lock(hashtext('wf_doc_no:' || pre || ym));
  select coalesce(max(nullif(regexp_replace(doc_no, '^.*-', ''), '')::int), 0) + 1 into seq
    from wf_instances where doc_no like pre || '-' || ym || '-%' and doc_no ~ '-[0-9]+$';
  return pre || '-' || ym || '-' || lpad(seq::text, 3, '0');
end $$;
revoke all on function public.su_next_doc_no(text) from public, anon, authenticated;

create or replace function public.su_submit_booking(p_id uuid, p_expected_updated timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare bk su_bookings%rowtype; d wf_defs%rowtype; me profiles%rowtype; iid uuid; no text; uids uuid[]; blocked text; bad text; nlines int;
begin
  if not has_perm('su:book') then raise exception 'คุณไม่มีสิทธิ์ส่งใบจอง (su:book)'; end if;
  select * into me from profiles where id = auth.uid();
  select * into bk from su_bookings where id = p_id for update;
  if not found then raise exception 'ไม่พบใบจองนี้'; end if;
  if bk.status not in ('draft', 'rejected') then raise exception 'ใบจองนี้ส่งเซ็นไปแล้ว'; end if;
  if p_expected_updated is not null and bk.updated_at <> p_expected_updated then raise exception 'มีคนแก้ใบนี้ระหว่างที่คุณเปิดอยู่ — โหลดใหม่ก่อนส่ง'; end if;
  if not su_can_write_cc(bk.cost_center) then raise exception 'Cost Center % อยู่นอกขอบเขตที่คุณแก้ได้', bk.cost_center; end if;
  select count(*) into nlines from su_booking_lines where booking_id = bk.id and qty > 0;
  if nlines = 0 then raise exception 'ยังไม่มีรายการที่สั่ง — ใส่จำนวนอย่างน้อย 1 รายการ'; end if;
  -- ตรึงคงเหลือ/MAX/MIN/ราคา ณ ตอนส่ง (ใบที่ส่งแล้ว = บันทึก)
  perform set_config('esm.wf_sync', 'on', true);
  update su_booking_lines l set on_hand_snap = coalesce(c.on_hand, 0), max_snap = c.max_qty, min_snap = c.min_qty, price_snap = i.unit_price
    from su_items i left join su_cc_items c on c.item_id = i.id and c.cost_center = bk.cost_center
   where l.booking_id = bk.id and i.id = l.item_id;
  perform set_config('esm.wf_sync', 'off', true);
  -- คงเหลือหลังรับ > MAX ต้องมีเหตุผล (กฎเดียวกับ usageLineState ฝั่งจอ)
  select string_agg(i.mat_no, ', ') into bad from su_booking_lines l join su_items i on i.id = l.item_id
   where l.booking_id = bk.id and l.qty > 0 and l.max_snap > 0 and l.on_hand_snap + l.qty > l.max_snap and coalesce(trim(l.over_reason), '') = '';
  if bad is not null then raise exception 'รายการ % สั่งแล้วเกิน MAX — ต้องใส่เหตุผลก่อนส่ง', bad; end if;
  select * into d from wf_defs where key = 'su_booking';
  if not found or d.status <> 'active' or d.current_version_id is null then raise exception 'ใบงานเซ็นใบจองยังไม่เปิดใช้ (แจ้ง admin ที่ /workflow-designer)'; end if;
  no := su_next_doc_no(coalesce(d.number_prefix, 'SUB'));
  insert into wf_instances (def_id, version_id, doc_no, title, data, status, current_step, section, created_by, created_by_name, subject_kind, subject_key)
  values (d.id, d.current_version_id, no, 'ใบจอง Asset Usage ' || bk.month || ' · CC ' || bk.cost_center,
          jsonb_build_object('booking_id', bk.id, 'month', bk.month, 'cost_center', bk.cost_center),
          'in_progress', 0, coalesce(nullif(trim(bk.section), ''), me.section), me.id, me.full_name, 'su_booking', bk.id::text)
  returning id into iid;
  insert into wf_actions (instance_id, step_index, action, actor_id, actor_name, comment)
  values (iid, null, 'submit', me.id, me.full_name, case when bk.status = 'rejected' then 'แก้แล้วส่งใหม่' else 'ส่งใบจอง' end);
  perform set_config('esm.wf_sync', 'on', true);
  update su_bookings set status = 'in_review', wf_instance_id = iid, reject_reason = null where id = bk.id;
  perform set_config('esm.wf_sync', 'off', true);
  uids := wf_open_step(iid);
  select blocked_reason into blocked from wf_instances where id = iid;
  return jsonb_build_object('id', iid, 'doc_no', no, 'blocked', blocked,
    'notify', jsonb_build_array(jsonb_build_object('event', 'wf.task_assigned', 'users', to_jsonb(coalesce(uids, '{}')),
      'text', format('ใบจอง Asset Usage %s CC %s รอคุณอนุมัติ (%s)', bk.month, bk.cost_center, no))));
end $$;
revoke all on function public.su_submit_booking(uuid, timestamptz) from public, anon;
grant execute on function public.su_submit_booking(uuid, timestamptz) to authenticated;

create or replace function public.su_submit_request(p_id uuid, p_expected_updated timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rq su_requests%rowtype; d wf_defs%rowtype; me profiles%rowtype; iid uuid; no text; uids uuid[]; blocked text;
begin
  if not has_perm('su:book') then raise exception 'คุณไม่มีสิทธิ์ส่งใบขอเบิก (su:book)'; end if;
  select * into me from profiles where id = auth.uid();
  select * into rq from su_requests where id = p_id for update;
  if not found then raise exception 'ไม่พบใบขอเบิกนี้'; end if;
  if rq.status not in ('draft', 'rejected') then raise exception 'ใบขอเบิกนี้ส่งเซ็นไปแล้ว'; end if;
  if p_expected_updated is not null and rq.updated_at <> p_expected_updated then raise exception 'มีคนแก้ใบนี้ระหว่างที่คุณเปิดอยู่ — โหลดใหม่ก่อนส่ง'; end if;
  if not su_can_write_cc(rq.cost_center) then raise exception 'Cost Center % อยู่นอกขอบเขตที่คุณแก้ได้', rq.cost_center; end if;
  if not exists (select 1 from su_request_lines where request_id = rq.id) then raise exception 'ยังไม่มีรายการที่ขอเบิก'; end if;
  if coalesce(trim(rq.reason), '') = '' then raise exception 'ต้องใส่เหตุผลการขอเบิก (นอกใบจองรายเดือน)'; end if;
  select * into d from wf_defs where key = 'su_request';
  if not found or d.status <> 'active' or d.current_version_id is null then raise exception 'ใบงานเซ็นใบขอเบิกยังไม่เปิดใช้ (แจ้ง admin ที่ /workflow-designer)'; end if;
  no := su_next_doc_no(coalesce(d.number_prefix, 'SUR'));
  insert into wf_instances (def_id, version_id, doc_no, title, data, status, current_step, section, created_by, created_by_name, subject_kind, subject_key)
  values (d.id, d.current_version_id, no, 'ขอเบิกวัสดุ/PPE · CC ' || rq.cost_center,
          jsonb_build_object('request_id', rq.id, 'cost_center', rq.cost_center, 'reason', rq.reason),
          'in_progress', 0, coalesce(nullif(trim(rq.section), ''), me.section), me.id, me.full_name, 'su_request', rq.id::text)
  returning id into iid;
  insert into wf_actions (instance_id, step_index, action, actor_id, actor_name, comment)
  values (iid, null, 'submit', me.id, me.full_name, case when rq.status = 'rejected' then 'แก้แล้วส่งใหม่' else 'ส่งใบขอเบิก' end);
  perform set_config('esm.wf_sync', 'on', true);
  update su_requests set status = 'in_review', wf_instance_id = iid, reject_reason = null where id = rq.id;
  perform set_config('esm.wf_sync', 'off', true);
  uids := wf_open_step(iid);
  select blocked_reason into blocked from wf_instances where id = iid;
  return jsonb_build_object('id', iid, 'doc_no', no, 'blocked', blocked,
    'notify', jsonb_build_array(jsonb_build_object('event', 'wf.task_assigned', 'users', to_jsonb(coalesce(uids, '{}')),
      'text', format('ใบขอเบิกวัสดุ CC %s รอคุณอนุมัติ (%s)', rq.cost_center, no))));
end $$;
revoke all on function public.su_submit_request(uuid, timestamptz) from public, anon;
grant execute on function public.su_submit_request(uuid, timestamptz) to authenticated;

-- ── ⑬ ผลของ engine → ใบ (CAS ไม่ตรง = ล้มทั้งก้อน) ─────────────────────────────────────────────────
create or replace function public.wf_su_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare a record; rid uuid := new.subject_key::uuid; n int := 0; tbl text := case new.subject_kind when 'su_booking' then 'su_bookings' else 'su_requests' end;
begin
  if new.status is not distinct from old.status then return null; end if;
  select actor_id, acted_at, comment into a from wf_actions
   where instance_id = new.id and action in ('approve', 'reject', 'cancel', 'revoke') order by id desc limit 1;
  perform set_config('esm.wf_sync', 'on', true);
  if new.status = 'approved' then
    execute format('update %I set status = ''approved'', approved_at = $1 where id = $2 and status = ''in_review'' and wf_instance_id = $3', tbl)
      using coalesce(a.acted_at, now()), rid, new.id;
  elsif new.status = 'rejected' then
    execute format('update %I set status = ''rejected'', reject_reason = $1 where id = $2 and status = ''in_review'' and wf_instance_id = $3', tbl)
      using a.comment, rid, new.id;
  elsif new.status in ('cancelled', 'revoked') then
    execute format('update %I set status = ''draft'', approved_at = null where id = $1 and status in (''in_review'', ''approved'') and wf_instance_id = $2', tbl)
      using rid, new.id;
  else
    perform set_config('esm.wf_sync', 'off', true);
    return null;
  end if;
  get diagnostics n = row_count;
  perform set_config('esm.wf_sync', 'off', true);
  if n = 0 then raise exception 'ใบ Store Usage ไม่อยู่ในสถานะที่ใบงานคาดไว้ (จ่ายของไปแล้ว/มีคนแก้ทางอื่น) — โหลดใหม่'; end if;
  return null;
end $$;
drop trigger if exists trg_wf_su_sync on public.wf_instances;
create trigger trg_wf_su_sync after update on public.wf_instances
  for each row when (new.subject_kind in ('su_booking', 'su_request')) execute function wf_su_sync();

-- ── ⑭ ฝั่งสโตร์: เลข SAP Reserv. · จ่ายของตามใบ (ทั้งใบในธุรกรรมเดียว — ขาดตัวไหน = ไม่จ่ายเลย) ─────────
create or replace function public.su_set_reserv(p_id uuid, p_no text)
returns void language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not has_perm('su:store') then raise exception 'ไม่มีสิทธิ์สโตร์ (su:store)'; end if;
  perform set_config('esm.wf_sync', 'on', true);
  update su_bookings set sap_reserv_no = nullif(trim(p_no), '') where id = p_id and status in ('approved', 'issued');
  get diagnostics n = row_count;
  perform set_config('esm.wf_sync', 'off', true);
  if n = 0 then raise exception 'ใส่เลข Reserv. ได้เฉพาะใบที่อนุมัติครบแล้ว'; end if;
end $$;
revoke all on function public.su_set_reserv(uuid, text) from public, anon;
grant execute on function public.su_set_reserv(uuid, text) to authenticated;

create or replace function public.su_issue_booking(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare bk su_bookings%rowtype; l record; k int := 0; nm text;
begin
  if not has_perm('su:store') then raise exception 'ไม่มีสิทธิ์สโตร์ (su:store)'; end if;
  select * into bk from su_bookings where id = p_id for update;
  if not found or bk.status <> 'approved' then raise exception 'จ่ายได้เฉพาะใบจองที่อนุมัติครบแล้วและยังไม่จ่าย'; end if;
  for l in select item_id, qty from su_booking_lines where booking_id = bk.id and qty > 0 order by item_id loop
    perform su_move('issue', l.item_id, l.qty, bk.cost_center, 'booking', bk.id, 'จ่ายตามใบจอง ' || bk.month);
    k := k + 1;
  end loop;
  select full_name into nm from profiles where id = auth.uid();
  perform set_config('esm.wf_sync', 'on', true);
  update su_bookings set status = 'issued', issued_at = now() where id = bk.id;
  perform set_config('esm.wf_sync', 'off', true);
  return jsonb_build_object('ok', true, 'lines', k);
end $$;
revoke all on function public.su_issue_booking(uuid) from public, anon;
grant execute on function public.su_issue_booking(uuid) to authenticated;

create or replace function public.su_issue_request(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rq su_requests%rowtype; l record; k int := 0; nm text;
begin
  if not has_perm('su:store') then raise exception 'ไม่มีสิทธิ์สโตร์ (su:store)'; end if;
  select * into rq from su_requests where id = p_id for update;
  if not found or rq.status <> 'approved' then raise exception 'จ่ายได้เฉพาะใบขอเบิกที่หัวหน้าอนุมัติแล้วและยังไม่จ่าย'; end if;
  for l in select item_id, qty from su_request_lines where request_id = rq.id order by item_id loop
    perform su_move('issue', l.item_id, l.qty, rq.cost_center, 'request', rq.id, 'จ่ายตามใบขอเบิก');
    k := k + 1;
  end loop;
  select full_name into nm from profiles where id = auth.uid();
  perform set_config('esm.wf_sync', 'on', true);
  update su_requests set status = 'issued', issued_at = now(), issued_by_name = nm where id = rq.id;
  perform set_config('esm.wf_sync', 'off', true);
  return jsonb_build_object('ok', true, 'lines', k);
end $$;
revoke all on function public.su_issue_request(uuid) from public, anon;
grant execute on function public.su_issue_request(uuid) to authenticated;

-- ── ⑭ข นำเข้าไฟล์ "Stock Usage" ของสโตร์ (client แกะไฟล์ src/utils/storeUsageImport.js แล้วส่งเป็นชุด ≤ 1,000) ──
--   p_items [{mat_no,name,uom,unit_price,pack_qty?,order_rule?}] · p_cc [{cc,mat_no,max,min,dept_label,on_hand?}]
--   p_hist [{cc,mat_no,month,ordered,used,closing,opening_next}] · p_store [{mat_no,qty}]
--   on_hand/qty = "ยอดตั้งต้น" ⇒ ลง ledger เป็น count_cc / count_store (ย้อนดูได้ว่ามาจากไฟล์) · ติดลบ = ล้มทั้งชุด
create or replace function public.su_import(p_items jsonb default '[]', p_cc jsonb default '[]',
  p_hist jsonb default '[]', p_store jsonb default '[]', p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; it su_items%rowtype; ci su_cc_items%rowtype; d numeric; nm text;
        n_items int := 0; n_cc int := 0; n_bal int := 0; n_hist int := 0; n_store int := 0;
        note text := coalesce(nullif(trim(p_note), ''), 'ยอดตั้งต้นจากไฟล์ Stock Usage');
begin
  if not has_perm('su:store') then raise exception 'ไม่มีสิทธิ์สโตร์ (su:store)'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) + jsonb_array_length(coalesce(p_cc, '[]'))
     + jsonb_array_length(coalesce(p_hist, '[]')) + jsonb_array_length(coalesce(p_store, '[]')) > 5000 then
    raise exception 'ชุดนำเข้าใหญ่เกิน 5,000 แถว — แบ่งส่ง';
  end if;
  select full_name into nm from profiles where id = auth.uid();

  for r in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    if coalesce(trim(r->>'mat_no'), '') = '' then raise exception 'มีแถวไม่มี Material'; end if;
    insert into su_items (mat_no, name, uom, unit_price, pack_qty, order_rule)
    values (trim(r->>'mat_no'), coalesce(nullif(trim(r->>'name'), ''), trim(r->>'mat_no')), coalesce(nullif(trim(r->>'uom'), ''), 'EA'),
            nullif(r->>'unit_price', '')::numeric, coalesce(nullif(r->>'pack_qty', '')::numeric, 1), nullif(trim(r->>'order_rule'), ''))
    on conflict (mat_no) do update set
      name = excluded.name, uom = excluded.uom,
      unit_price = coalesce(excluded.unit_price, su_items.unit_price),
      pack_qty = case when nullif(r->>'pack_qty', '') is not null then excluded.pack_qty else su_items.pack_qty end,
      order_rule = coalesce(excluded.order_rule, su_items.order_rule);
    n_items := n_items + 1;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_cc, '[]')) loop
    select * into it from su_items where mat_no = trim(r->>'mat_no');
    if not found then raise exception 'ไม่พบ Material % ในทะเบียน (ส่งทะเบียนก่อน)', r->>'mat_no'; end if;
    if coalesce(trim(r->>'cc'), '') = '' then raise exception 'Material % ไม่มี Cost Center', r->>'mat_no'; end if;
    insert into su_cc_items (cost_center, item_id, max_qty, min_qty, dept_label)
    values (trim(r->>'cc'), it.id, nullif(r->>'max', '')::numeric, nullif(r->>'min', '')::numeric, nullif(trim(r->>'dept_label'), ''))
    on conflict (cost_center, item_id) do update set max_qty = excluded.max_qty, min_qty = excluded.min_qty,
      dept_label = coalesce(excluded.dept_label, su_cc_items.dept_label)
    returning * into ci;
    n_cc := n_cc + 1;
    if nullif(r->>'on_hand', '') is not null then
      if (r->>'on_hand')::numeric < 0 then raise exception 'ยอดตั้งต้นติดลบ (CC % · %) — ตัวแกะไฟล์ต้องปัดเป็น 0 และแจ้งให้นับ', r->>'cc', r->>'mat_no'; end if;
      d := (r->>'on_hand')::numeric - ci.on_hand;
      if d <> 0 then
        perform set_config('esm.su_move', 'on', true);
        update su_cc_items set on_hand = on_hand + d where id = ci.id;
        perform set_config('esm.su_move', 'off', true);
        insert into su_txns (item_id, kind, cost_center, cc_delta, store_bal, cc_bal, unit_price, note, by_id, by_name)
        values (it.id, 'count_cc', ci.cost_center, d, it.store_qty, ci.on_hand + d, it.unit_price, note, auth.uid(), nm);
        n_bal := n_bal + 1;
      end if;
    end if;
  end loop;

  insert into su_monthly (cost_center, item_id, month, ordered, used, closing, opening_next, source)
  select trim(h.cc), i.id, h.month, h.ordered, h.used, h.closing, h.opening_next, 'excel'
    from jsonb_to_recordset(coalesce(p_hist, '[]')) as h(cc text, mat_no text, month text, ordered numeric, used numeric, closing numeric, opening_next numeric)
    join su_items i on i.mat_no = trim(h.mat_no)
   where coalesce(trim(h.cc), '') <> ''
  on conflict (cost_center, item_id, month) do update set ordered = excluded.ordered, used = excluded.used,
    closing = excluded.closing, opening_next = excluded.opening_next, source = 'excel', updated_at = now();
  get diagnostics n_hist = row_count;

  for r in select * from jsonb_array_elements(coalesce(p_store, '[]')) loop
    select * into it from su_items where mat_no = trim(r->>'mat_no') for update;
    if not found then raise exception 'ไม่พบ Material % ในทะเบียน (Store Hub)', r->>'mat_no'; end if;
    if nullif(r->>'qty', '') is null or (r->>'qty')::numeric < 0 then raise exception 'ยอด Store Hub ของ % ไม่ถูกต้อง', r->>'mat_no'; end if;
    d := (r->>'qty')::numeric - it.store_qty;
    if d <> 0 then
      perform set_config('esm.su_move', 'on', true);
      update su_items set store_qty = store_qty + d where id = it.id;
      perform set_config('esm.su_move', 'off', true);
      insert into su_txns (item_id, kind, store_delta, store_bal, unit_price, note, by_id, by_name)
      values (it.id, 'count_store', d, it.store_qty + d, it.unit_price, note, auth.uid(), nm);
      n_store := n_store + 1;
    end if;
  end loop;

  return jsonb_build_object('items', n_items, 'cc_rows', n_cc, 'balances_set', n_bal, 'history', n_hist, 'store_set', n_store);
end $$;
revoke all on function public.su_import(jsonb, jsonb, jsonb, jsonb, text) from public, anon;
grant execute on function public.su_import(jsonb, jsonb, jsonb, jsonb, text) to authenticated;

-- ── ⑭ค ทะเบียนเอกสาร: ไฟล์ Excel ส่งออก (เลขฟอร์มอยู่ที่ชื่อไฟล์ · ตั้งที่ /doc-forms · null = ชื่อไฟล์เดิม) ──
insert into doc_forms (doc_key, title, form_code) values
  ('xlsx_store_usage', 'Stock Usage — สต็อกวัสดุสิ้นเปลือง/PPE ราย CC (Excel)', null)
on conflict (doc_key) do nothing;

-- ── ⑮ สิทธิ์ ──────────────────────────────────────────────────────────────────────────────────────
insert into permission_catalog (resource, action, label, group_name, sort)
select v.r, v.a, v.l, 'Logistic - Planning & Store (แผนงาน + ป้อนของเข้าไลน์)', v.s
from (values ('su', 'store',  'Store Usage: สโตร์ (ทะเบียนของ · รับเข้า · จ่าย · ตรวจนับ · เลข Reserv.)', 361),
             ('su', 'book',   'Store Usage: แผนก (ใบจองรายเดือน · ใบขอเบิก · บันทึกใช้ · ตรวจนับ · MAX/MIN) — เฉพาะ CC ในขอบเขต', 362),
             ('su', 'budget', 'Store Usage: ตั้งงบเดือนของ CC — เฉพาะ CC ในขอบเขต', 363)) v(r, a, l, s)
where not exists (select 1 from permission_catalog c where c.resource = v.r and c.action = v.a);

insert into role_permissions (role, permission_key, allowed)
select x.r::user_role, x.k, true
from (values ('admin', 'page:/store-usage'), ('admin', 'su:store'), ('admin', 'su:book'), ('admin', 'su:budget'),
             ('planner_store', 'page:/store-usage'), ('planner_store', 'su:store'),
             ('manager', 'page:/store-usage'), ('manager', 'su:book'), ('manager', 'su:budget'),
             ('supervisor', 'page:/store-usage'), ('supervisor', 'su:book'),
             ('leader', 'page:/store-usage'), ('leader', 'su:book')) x(r, k)
where not exists (select 1 from role_permissions p where p.role = x.r::user_role and p.permission_key = x.k);
