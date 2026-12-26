-- ══ 📦 Store Usage — จองแบบตะกร้า → ผู้ดูแลตรวจ MAX → รวมยอดสั่งซื้อ → รับเข้า → จ่าย → หน่วยงานรับของ (2026-12-25 · คำสั่ง user) ══
-- project: MAIN (ชื่อในจอ "MAIN" · ewhdfqwfwofivojtsizn)
-- user 25/12: "การเบิกจ่ายมีลำดับขั้น … แต่หลักการคือซื้อของออนไลน์หยิบใส่ตะกร้า · จะมีการกำหนดผู้ดูแล Store usage ·
--   รายการเดียวกันจะมีการรวมและแยกข้อมูลให้ทราบ · ถ้ายอดเกิน MAX ผู้ดูแลจะ reject หน่วยงานที่ต้องการกลับคืน"
-- เคาะแล้ว 25/12: เกิน MAX = ของที่มีอยู่ + ที่จอง · ตีกลับเฉพาะรายการ (รายการอื่นเดินต่อ) · ผู้ดูแลลดจำนวน/ให้เกิน MAX ได้ถ้ามีเหตุผล ·
--   สั่งซื้อ = ยอดที่ผ่าน − ของในสโตร์ ปัดตามแพ็ก · รับ/จ่ายบางส่วนได้ · หน่วยงานกดรับของ · แจ้งเตือน · มีผู้ดูแลสำรอง ตัดสินใบตัวเองไม่ได้
-- 🔁 เคาะ 26/12: "ปรับเหมือนกันจะได้เป็นมาตรฐาน แบบใช้อยู่" = เดินแบบเดียวกับเบิกชิ้นงาน (wip_replenish_requests)
--   ไม่มีขั้นหัวหน้าเซ็น (ทั้งใบจองและใบเบิก) · สโตร์เตรียมของ = ตัดยอดทันที · ส่งของ · ผู้รับกดรับ แจ้งขาดได้ · ส่วนที่ขาดไม่หาย (เคส + ยืนยันคู่)
--
-- สิ่งที่เปลี่ยน
--   ⓪ su_can_request / su_can_book / su_can_minmax = su:book + ขอบเขต CC (หัวหน้ากลุ่มขึ้นไป) · เลิกอ่านรายชื่อ su_members
--   ① su_keepers = ผู้ดูแล Store Usage (หลัก/สำรอง) · ยังไม่ตั้งใครเลย = ทุกคนที่มี su:store (พฤติกรรมเดิม) · ตั้งแล้ว = เฉพาะคนในรายชื่อที่มี su:store
--   ② su_booking_lines.decision (pass|reduced|over_ok|returned|dropped) + issued_qty · su_request_lines.issued_qty · หัวใบ received_*
--   ③ su_orders / su_order_lines = ใบสั่งซื้อจากยอดรวม (เขียนทาง RPC เท่านั้น)
--   ④ RPC: su_decide_lines · su_resubmit_line · su_open_order · su_receive_order · su_close_order_line · su_count · su_issue_lines · su_confirm_receipt
--       su_return_request · su_deliver · su_short_propose · su_short_confirm · su_submit_booking / su_submit_request เขียนใหม่ (ไม่สร้างใบงาน e-Workflow)
--   ⑤ su_issue_booking / su_issue_request / su_confirm_booking (จอรุ่นเดิม) ยังเรียกได้ — วิ่งเข้าทางใหม่ ไม่มีสูตรชุดที่ 2
--   ⑥ แจ้งเตือนในแอป 5 เรื่อง + cron เตือนใกล้ปิดรอบจอง
--
-- ROLLBACK (ย้อนโค้ดก่อน แล้วค่อยรัน):
--   select cron.unschedule('su-booking-cutoff');
--   คืน su_move · su_submit_booking · su_submit_request · su_next_doc_no · su_issue_booking · su_issue_request · su_confirm_booking · su_can_request · su_can_book · su_can_minmax จาก archive.bk_fn_20261225_su (คอลัมน์ def)
--   drop trigger trg_su_bookings_flow, trg_su_requests_flow, trg_su_bookings_flow_after, trg_su_requests_flow_after, trg_su_booking_lines_flow, trg_su_request_lines_flow
--   drop function su_flow_guard, su_flow_after, su_line_flow_guard และ RPC ใน ④ · delete from notification_rules where event_key like 'su\_flow\_%';
--   คอลัมน์/ตารางใหม่ทิ้งไว้ได้ (nullable/default) — ถ้ารับของตามใบสั่งแล้ว ห้าม drop su_orders (ledger อ้างอยู่)

create schema if not exists archive;
create table if not exists archive.bk_fn_20261225_su as
  select p.proname::text as name, pg_get_functiondef(p.oid) as def, now() as saved_at
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('su_move', 'su_submit_booking', 'su_submit_request', 'su_next_doc_no', 'su_issue_booking', 'su_issue_request', 'su_confirm_booking',
    'su_can_request', 'su_can_book', 'su_can_minmax');

-- ── ⓪ ผู้เบิก/ผู้จอง = หัวหน้ากลุ่มขึ้นไป (สิทธิ์ su:book) ของ CC ที่ดูแล — กติกาเดียวกับเบิกชิ้นงาน (user 26/12) ──
--    เลิกใช้รายชื่อราย CC (`su_members` · บน MAIN มี 0 แถว) — ตารางเก็บไว้เผื่อย้อน แต่ไม่มีฟังก์ชันไหนอ่านแล้ว
create or replace function public.su_can_request(p_cc text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return true; end if;                          -- service/edge
  return has_perm('su:book') and su_can_write_cc(p_cc);
end $$;
create or replace function public.su_can_book(p_cc text)
returns boolean language sql stable security definer set search_path = public as $$ select su_can_request(p_cc); $$;
create or replace function public.su_can_minmax(p_cc text)
returns boolean language sql stable security definer set search_path = public as $$ select has_perm('su:store') or su_can_request(p_cc); $$;

-- ── ① ผู้ดูแล Store Usage ─────────────────────────────────────────────────────────────────────────
create table if not exists public.su_keepers (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  is_backup  boolean not null default false,             -- true = ผู้ดูแลสำรอง (ทำได้เท่ากัน)
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.su_keepers enable row level security;
drop policy if exists su_keepers_select on public.su_keepers;
drop policy if exists su_keepers_insert on public.su_keepers;
drop policy if exists su_keepers_update on public.su_keepers;
drop policy if exists su_keepers_delete on public.su_keepers;
create policy su_keepers_select on public.su_keepers for select to authenticated using (true);
create policy su_keepers_insert on public.su_keepers for insert to authenticated with check (has_perm('su:setting'));
create policy su_keepers_update on public.su_keepers for update to authenticated using (has_perm('su:setting')) with check (has_perm('su:setting'));
create policy su_keepers_delete on public.su_keepers for delete to authenticated using (has_perm('su:setting'));
grant select, insert, update, delete on public.su_keepers to authenticated;
revoke all on public.su_keepers from anon;
drop trigger if exists trg_audit on public.su_keepers;
create trigger trg_audit after insert or delete or update on public.su_keepers for each row execute function fn_audit();

create or replace function public.su_is_keeper()
returns boolean language sql stable security definer set search_path = public as $$
  select has_perm('su:store') and (not exists (select 1 from su_keepers)
    or exists (select 1 from su_keepers k where k.user_id = auth.uid()));
$$;
revoke all on function public.su_is_keeper() from public, anon;
grant execute on function public.su_is_keeper() to authenticated;

-- su_move: รับ/จ่าย/นับสโตร์ = ผู้ดูแล (เดิม = ใครก็ได้ที่มี su:store)
do $patch$
declare d text;
  anchor constant text := $a$if p_kind in ('receive', 'issue', 'count_store') and not has_perm('su:store') then raise exception 'ไม่มีสิทธิ์สโตร์ (su:store)'; end if;$a$;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'su_move';
  if d is null then raise exception 'ไม่พบฟังก์ชัน su_move'; end if;
  if position('su_is_keeper()' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, anchor, ''))) / length(anchor) <> 1 then raise exception 'anchor ใน su_move ไม่ตรง 1 ครั้ง — หยุด'; end if;
  execute replace(d, anchor, $b$if p_kind in ('receive', 'issue', 'count_store') and not su_is_keeper() then raise exception 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ คลัง › MAX/MIN + งบ › ผู้ดูแล)'; end if;$b$);
end $patch$;

-- ── ② คอลัมน์ใหม่ ─────────────────────────────────────────────────────────────────────────────────
alter table public.su_booking_lines
  add column if not exists decision        text check (decision is null or decision in ('pass', 'reduced', 'over_ok', 'returned', 'dropped')),
  add column if not exists decided_at      timestamptz,
  add column if not exists decided_by_name text,
  add column if not exists issued_qty      numeric not null default 0 check (issued_qty >= 0);
alter table public.su_request_lines
  add column if not exists issued_qty      numeric not null default 0 check (issued_qty >= 0);
-- เตรียมแล้ว (issued_qty = ตัดยอดแล้ว) → ส่งแล้ว → รับจริง + ขาด · ค้างรับ = delivered − received − short
alter table public.su_booking_lines
  add column if not exists delivered_qty numeric not null default 0 check (delivered_qty >= 0),
  add column if not exists received_qty  numeric not null default 0 check (received_qty >= 0),
  add column if not exists short_qty     numeric not null default 0 check (short_qty >= 0);
alter table public.su_request_lines
  add column if not exists delivered_qty numeric not null default 0 check (delivered_qty >= 0),
  add column if not exists received_qty  numeric not null default 0 check (received_qty >= 0),
  add column if not exists short_qty     numeric not null default 0 check (short_qty >= 0);
alter table public.su_bookings
  add column if not exists doc_no            text,
  add column if not exists delivered_at      timestamptz,
  add column if not exists delivered_by_name text,
  add column if not exists received_at      timestamptz,
  add column if not exists received_by_name text;
alter table public.su_requests
  add column if not exists doc_no            text,
  add column if not exists delivered_at      timestamptz,
  add column if not exists delivered_by_name text,
  add column if not exists received_at      timestamptz,
  add column if not exists received_by_name text;

-- ใบเดิมที่ยืนยัน/จ่ายไปแล้ว → ผลตัดสินตรงกับจำนวนที่ยืนยัน (ไม่เดา: เทียบ qty_confirmed กับ qty)
do $$ begin
  perform set_config('esm.wf_sync', 'on', true);
  update su_booking_lines l set decision = case when l.qty_confirmed = 0 and l.qty > 0 then 'dropped' when l.qty_confirmed < l.qty then 'reduced' else 'pass' end,
         decided_at = b.confirmed_at, decided_by_name = b.confirmed_by_name,
         issued_qty = case when b.status = 'issued' then coalesce(l.qty_confirmed, 0) else 0 end
    from su_bookings b where b.id = l.booking_id and b.confirmed_at is not null and l.qty_confirmed is not null and l.decision is null;
  update su_request_lines l set issued_qty = l.qty from su_requests r where r.id = l.request_id and r.status = 'issued' and l.issued_qty = 0;
  update su_booking_lines set delivered_qty = issued_qty where issued_qty > 0 and delivered_qty = 0;
  update su_request_lines set delivered_qty = issued_qty where issued_qty > 0 and delivered_qty = 0;
  update su_bookings d set doc_no = w.doc_no from wf_instances w where w.id = d.wf_instance_id and d.doc_no is null;
  update su_requests d set doc_no = w.doc_no from wf_instances w where w.id = d.wf_instance_id and d.doc_no is null;
  perform set_config('esm.wf_sync', 'off', true);
end $$;

-- 🔒 ช่องใหม่เขียนได้ทาง RPC เท่านั้น (esm.wf_sync) · ใบที่จ่ายไปแล้วบางส่วน ย้อนเป็นร่างไม่ได้
create or replace function public.su_flow_guard()
returns trigger language plpgsql set search_path = public as $$
declare gone numeric;
begin
  if current_setting('esm.wf_sync', true) is distinct from 'on' then
    if tg_op = 'INSERT' then new.received_at := null; new.received_by_name := null; new.delivered_at := null; new.delivered_by_name := null; new.doc_no := null;
    else new.received_at := old.received_at; new.received_by_name := old.received_by_name; new.delivered_at := old.delivered_at; new.delivered_by_name := old.delivered_by_name; new.doc_no := old.doc_no; end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'approved' and new.status in ('draft', 'rejected') then
    if tg_table_name = 'su_bookings' then select coalesce(sum(issued_qty), 0) into gone from su_booking_lines where booking_id = new.id;
    else select coalesce(sum(issued_qty), 0) into gone from su_request_lines where request_id = new.id; end if;
    if gone > 0 then raise exception 'ใบนี้จ่ายของไปแล้วบางส่วน — ยกเลิก/ตีกลับทั้งใบไม่ได้'; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_su_bookings_flow on public.su_bookings;
create trigger trg_su_bookings_flow before insert or update on public.su_bookings for each row execute function su_flow_guard();
drop trigger if exists trg_su_requests_flow on public.su_requests;
create trigger trg_su_requests_flow before insert or update on public.su_requests for each row execute function su_flow_guard();

create or replace function public.su_line_flow_guard()
returns trigger language plpgsql as $$
begin
  if current_setting('esm.wf_sync', true) = 'on' then return new; end if;
  new.delivered_qty := 0; new.received_qty := 0; new.short_qty := 0;
  new.issued_qty := 0;                                     -- client แก้บรรทัดได้เฉพาะใบร่าง/ตีกลับ = ยังไม่เคยจ่าย
  if tg_table_name = 'su_booking_lines' then new.decision := null; new.decided_at := null; new.decided_by_name := null; end if;
  return new;
end $$;
drop trigger if exists trg_su_booking_lines_flow on public.su_booking_lines;
create trigger trg_su_booking_lines_flow before insert or update on public.su_booking_lines for each row execute function su_line_flow_guard();
drop trigger if exists trg_su_request_lines_flow on public.su_request_lines;
create trigger trg_su_request_lines_flow before insert or update on public.su_request_lines for each row execute function su_line_flow_guard();

-- ── ⑥ แจ้งเตือน (ยิงจาก DB ทางเดียว · ยิงไม่ได้ = ไม่ทำให้งานหลักล้ม) ─────────────────────────────────────
create or replace function public.su_notify(p_event text, p_title text, p_lines text[], p_users uuid[], p_link text, p_table text, p_ref uuid)
returns void language plpgsql security definer set search_path = public as $$
declare k int := 1; u uuid[] := coalesce(array(select distinct x from unnest(p_users) x where x is not null), '{}');
begin
  loop
    perform net.http_post(
      url := 'https://ewhdfqwfwofivojtsizn.supabase.co/functions/v1/send-event-notification',
      headers := jsonb_build_object('Content-Type', 'application/json'),
      body := jsonb_build_object('event', p_event, 'title', p_title, 'type', 'info', 'ref_table', p_table, 'ref_id', p_ref, 'link', p_link,
        'actor_id', auth.uid(), 'extra_user_ids', to_jsonb(u[k:k + 19]), 'lines', to_jsonb(coalesce(p_lines, '{}'))));
    k := k + 20;
    exit when k > coalesce(array_length(u, 1), 0);
  end loop;
exception when others then raise warning 'su_notify %: %', p_event, sqlerrm;
end $$;
revoke all on function public.su_notify(text, text, text[], uuid[], text, text, uuid) from public, anon, authenticated;

create or replace function public.su_keeper_ids()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(user_id), '{}') from su_keepers;
$$;
revoke all on function public.su_keeper_ids() from public, anon, authenticated;

-- ส่ง (ร่าง/ตีกลับ → approved = "รอสโตร์") = ล้างผลตัดสินรอบก่อน + ผ่านเองเมื่อไม่เกิน MAX + บอกผู้ดูแล
create or replace function public.su_flow_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare prev text := current_setting('esm.wf_sync', true); nover int := 0;
begin
  if new.status is not distinct from old.status then return null; end if;
  if new.status <> 'approved' then return null; end if;
  if old.status in ('draft', 'rejected') and tg_table_name = 'su_bookings' then
    perform set_config('esm.wf_sync', 'on', true);
    update su_booking_lines set decision = null, decided_at = null, decided_by_name = null, qty_confirmed = null, confirm_note = null where booking_id = new.id and (decision is not null or qty_confirmed is not null);
    -- ไม่เกิน MAX (หรือไม่ได้ตั้ง MAX) = ผ่านเอง · เกิน = รอผู้ดูแลตัดสิน (ผลที่ผ่านเองผู้ดูแลยังแก้ได้จนกว่าจะเตรียมของ)
    update su_booking_lines set decision = 'pass', qty_confirmed = qty, decided_at = now(), decided_by_name = 'ไม่เกิน MAX'
     where booking_id = new.id and qty > 0 and not (coalesce(max_snap, 0) > 0 and coalesce(on_hand_snap, 0) + qty > max_snap);
    select count(*) into nover from su_booking_lines where booking_id = new.id and qty > 0 and decision is null;
    update su_bookings set confirmed_at = null, confirmed_by = null, confirmed_by_name = null where id = new.id and confirmed_at is not null;
    perform set_config('esm.wf_sync', coalesce(prev, 'off'), true);
  end if;
  perform su_notify('su_flow_approved',
      case when tg_table_name = 'su_bookings' then '📦 ใบจอง CC ' || new.cost_center || ' ส่งแล้ว' || case when nover > 0 then ' · เกิน MAX ' || nover || ' รายการ รอตัดสิน' else ' รอรวมสั่งซื้อ' end else '📦 ใบเบิกด่วน CC ' || new.cost_center || ' ส่งแล้ว รอสโตร์เตรียมของ' end,
      array['ผู้ขอ: ' || coalesce(new.created_by_name, '-')], su_keeper_ids(),
      case when tg_table_name = 'su_bookings' then '/store-usage?tab=receive&sec=order' else '/store-usage?tab=issue&sec=docs' end, tg_table_name::text, new.id);
  return null;
end $$;
drop trigger if exists trg_su_bookings_flow_after on public.su_bookings;
create trigger trg_su_bookings_flow_after after update on public.su_bookings for each row execute function su_flow_after();
drop trigger if exists trg_su_requests_flow_after on public.su_requests;
create trigger trg_su_requests_flow_after after update on public.su_requests for each row execute function su_flow_after();

-- ── ②ข ส่งใบ = เข้าคิวสโตร์ทันที (26/12 · ไม่มีขั้นหัวหน้าเซ็น ⇒ ไม่สร้างใบงาน e-Workflow · status 'approved' = "ส่งแล้ว รอสโตร์") ──────
create or replace function public.su_next_doc_no(p_prefix text)
returns text language plpgsql security definer set search_path = public as $$
declare ym text := to_char(now() at time zone 'Asia/Bangkok', 'YYMM'); seq int; pre text := upper(p_prefix);
begin
  perform pg_advisory_xact_lock(hashtext('wf_doc_no:' || pre || ym));
  select coalesce(max(regexp_replace(n, '^.*-', '')::int), 0) + 1 into seq
    from (select doc_no n from wf_instances union all select doc_no from su_bookings union all select doc_no from su_requests) x
   where n like pre || '-' || ym || '-%' and n ~ '-[0-9]+$';
  return pre || '-' || ym || '-' || lpad(seq::text, 3, '0');
end $$;
revoke all on function public.su_next_doc_no(text) from public, anon, authenticated;

create or replace function public.su_submit_booking(p_id uuid, p_expected_updated timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare bk su_bookings%rowtype; no text; bad text;
begin
  if not has_perm('su:book') then raise exception 'คุณไม่มีสิทธิ์ส่งใบจอง (su:book)'; end if;
  select * into bk from su_bookings where id = p_id for update;
  if not found then raise exception 'ไม่พบใบจองนี้'; end if;
  if bk.status not in ('draft', 'rejected') then raise exception 'ใบจองนี้ส่งไปแล้ว'; end if;
  if p_expected_updated is not null and bk.updated_at <> p_expected_updated then raise exception 'มีคนแก้ใบนี้ระหว่างที่คุณเปิดอยู่ — โหลดใหม่ก่อนส่ง'; end if;
  if not su_can_write_cc(bk.cost_center) then raise exception 'Cost Center % อยู่นอกขอบเขตที่คุณแก้ได้', bk.cost_center; end if;
  if not exists (select 1 from su_booking_lines where booking_id = bk.id and qty > 0) then raise exception 'ยังไม่มีรายการที่สั่ง — ใส่จำนวนอย่างน้อย 1 รายการ'; end if;
  -- ตรึงคงเหลือ/MAX/MIN/ราคา ณ ตอนส่ง (ใบที่ส่งแล้ว = บันทึก)
  perform set_config('esm.wf_sync', 'on', true);
  update su_booking_lines l set on_hand_snap = coalesce(c.on_hand, 0), max_snap = c.max_qty, min_snap = c.min_qty, price_snap = i.unit_price
    from su_items i left join su_cc_items c on c.item_id = i.id and c.cost_center = bk.cost_center
   where l.booking_id = bk.id and i.id = l.item_id;
  select string_agg(i.mat_no, ', ') into bad from su_booking_lines l join su_items i on i.id = l.item_id
   where l.booking_id = bk.id and l.qty > 0 and l.max_snap > 0 and l.on_hand_snap + l.qty > l.max_snap and coalesce(trim(l.over_reason), '') = '';
  if bad is not null then raise exception 'รายการ % สั่งแล้วเกิน MAX — ต้องใส่เหตุผลก่อนส่ง', bad; end if;
  no := coalesce(bk.doc_no, su_next_doc_no('SUB'));
  update su_bookings set status = 'approved', approved_at = now(), doc_no = no, wf_instance_id = null, reject_reason = null where id = bk.id;
  perform set_config('esm.wf_sync', 'off', true);
  return jsonb_build_object('id', bk.id, 'doc_no', no, 'blocked', null, 'notify', '[]'::jsonb);
end $$;

create or replace function public.su_submit_request(p_id uuid, p_expected_updated timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rq su_requests%rowtype; no text;
begin
  if not has_perm('su:book') then raise exception 'คุณไม่มีสิทธิ์ส่งใบขอเบิก (su:book)'; end if;
  select * into rq from su_requests where id = p_id for update;
  if not found then raise exception 'ไม่พบใบขอเบิกนี้'; end if;
  if rq.status not in ('draft', 'rejected') then raise exception 'ใบขอเบิกนี้ส่งไปแล้ว'; end if;
  if p_expected_updated is not null and rq.updated_at <> p_expected_updated then raise exception 'มีคนแก้ใบนี้ระหว่างที่คุณเปิดอยู่ — โหลดใหม่ก่อนส่ง'; end if;
  if not su_can_write_cc(rq.cost_center) then raise exception 'Cost Center % อยู่นอกขอบเขตที่คุณแก้ได้', rq.cost_center; end if;
  if not exists (select 1 from su_request_lines where request_id = rq.id) then raise exception 'ยังไม่มีรายการที่ขอเบิก'; end if;
  if coalesce(trim(rq.reason), '') = '' then raise exception 'ต้องใส่เหตุผลการขอเบิก (นอกใบจองรายเดือน)'; end if;
  no := coalesce(rq.doc_no, su_next_doc_no('SUR'));
  perform set_config('esm.wf_sync', 'on', true);
  update su_requests set status = 'approved', approved_at = now(), doc_no = no, wf_instance_id = null, reject_reason = null where id = rq.id;
  perform set_config('esm.wf_sync', 'off', true);
  return jsonb_build_object('id', rq.id, 'doc_no', no, 'blocked', null, 'notify', '[]'::jsonb);
end $$;

-- ── ③ ใบสั่งซื้อจากยอดรวม ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.su_orders (
  id              uuid primary key default gen_random_uuid(),
  order_no        text not null unique,
  month           text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status          text not null default 'open' check (status in ('open', 'received', 'closed')),   -- closed = ปิดทั้งที่ของไม่ครบ
  close_reason    text,
  created_by      uuid,
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists su_orders_status_idx on public.su_orders (status, created_at desc);
create table if not exists public.su_order_lines (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.su_orders(id) on delete cascade,
  item_id      uuid not null references public.su_items(id) on delete restrict,
  need_qty     numeric,                                   -- ยอดที่ผ่านและยังไม่จ่าย ณ ตอนเปิด (อ้างอิง)
  qty          numeric not null check (qty > 0),
  received_qty numeric not null default 0 check (received_qty >= 0),
  closed_qty   numeric not null default 0 check (closed_qty >= 0),      -- เลิกรอ (ผู้ขายส่งไม่ได้ ฯลฯ) — ค้างรับ = qty − received_qty − closed_qty
  close_reason text,
  price_snap   numeric,
  unique (order_id, item_id)
);
create index if not exists su_order_lines_item_idx on public.su_order_lines (item_id);
alter table public.su_orders enable row level security;
alter table public.su_order_lines enable row level security;
drop policy if exists su_orders_select on public.su_orders;
create policy su_orders_select on public.su_orders for select to authenticated using (true);
drop policy if exists su_order_lines_select on public.su_order_lines;
create policy su_order_lines_select on public.su_order_lines for select to authenticated using (true);
grant select on public.su_orders, public.su_order_lines to authenticated;      -- เขียนทาง RPC เท่านั้น
revoke all on public.su_orders, public.su_order_lines from anon;
do $$ declare t text; begin
  foreach t in array array['su_orders', 'su_order_lines'] loop
    execute format('drop trigger if exists trg_audit on public.%I', t);
    execute format('create trigger trg_audit after insert or delete or update on public.%I for each row execute function fn_audit()', t);
  end loop;
end $$;
alter table public.su_txns drop constraint if exists su_txns_ref_kind_check, drop constraint if exists su_txns_kind_check;
alter table public.su_txns add constraint su_txns_ref_kind_check check (ref_kind is null or ref_kind in ('booking', 'request', 'order'));
-- short = หน่วยงานรับไม่ครบ (หักออกจากหน่วยงาน พักไว้ในเคส) · short_back = เคลียร์แล้วของยังอยู่สโตร์ (คืนยอดสโตร์)
alter table public.su_txns add constraint su_txns_kind_check check (kind in ('receive', 'issue', 'use', 'count_store', 'count_cc', 'short', 'short_back'));

-- ── ④ RPC ────────────────────────────────────────────────────────────────────────────────────────────
-- สรุปหัวใบจองหลังตัดสิน/จ่าย (เรียกภายใน esm.wf_sync = on)
--   ตัดสินครบทุกบรรทัด → confirmed_at · จ่ายครบทุกบรรทัดที่ผ่าน → issued · ไม่เหลืออะไรให้จ่ายเลย → rejected (แก้แล้วส่งใหม่ได้)
create or replace function public.su_settle_booking(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare bk su_bookings%rowtype; n_wait int; n_back int; n_left int; tot numeric; nm text;
begin
  select * into bk from su_bookings where id = p_id for update;
  if bk.status <> 'approved' then return; end if;
  select count(*) filter (where decision is null), count(*) filter (where decision = 'returned'),
         count(*) filter (where decision in ('pass', 'reduced', 'over_ok') and issued_qty < qty_confirmed), coalesce(sum(issued_qty), 0)
    into n_wait, n_back, n_left, tot from su_booking_lines where booking_id = p_id and qty > 0;
  select full_name into nm from profiles where id = auth.uid();
  if n_wait + n_back > 0 then
    update su_bookings set confirmed_at = null, confirmed_by = null, confirmed_by_name = null where id = p_id and confirmed_at is not null;
  elsif n_left > 0 then
    update su_bookings set confirmed_at = coalesce(confirmed_at, now()), confirmed_by = coalesce(confirmed_by, auth.uid()), confirmed_by_name = coalesce(confirmed_by_name, nm) where id = p_id;
  elsif tot > 0 then
    update su_bookings set status = 'issued', issued_at = now(), confirmed_at = coalesce(confirmed_at, now()), confirmed_by = coalesce(confirmed_by, auth.uid()), confirmed_by_name = coalesce(confirmed_by_name, nm) where id = p_id;
  else
    update su_bookings set status = 'rejected', reject_reason = 'ไม่เหลือรายการที่ต้องจ่าย (ตีกลับ/ยกเลิกทุกรายการ)' where id = p_id;
  end if;
end $$;
revoke all on function public.su_settle_booking(uuid) from public, anon, authenticated;

-- ผู้ดูแลตัดสินรายบรรทัด (ข้ามใบได้) — p_lines = [{ id, action: pass|reduce|over|return, qty?, note? }]
--   เกิน MAX = คงเหลือปัจจุบันของหน่วยงาน + จำนวนที่ให้ > MAX (MAX ว่าง/0 = ไม่มีเพดาน · กฎเดียวกับ usageLineState)
create or replace function public.su_decide_lines(p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e jsonb; l su_booking_lines%rowtype; bk su_bookings%rowtype; ci su_cc_items%rowtype; it su_items%rowtype;
        act text; q numeric; note text; nm text; dec text; bid uuid; ids uuid[] := '{}'; n int := 0; back text[];
begin
  if not su_is_keeper() then raise exception 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ คลัง › MAX/MIN + งบ › ผู้ดูแล)'; end if;
  if jsonb_array_length(coalesce(p_lines, '[]')) = 0 then raise exception 'ยังไม่ได้เลือกรายการ'; end if;
  select full_name into nm from profiles where id = auth.uid();
  -- ล็อกหัวใบตามลำดับ id ก่อน (กันผู้ดูแล 2 คนตัดสินพร้อมกันแล้วติดกันเอง)
  perform 1 from su_bookings where id in (select b.booking_id from su_booking_lines b where b.id in (select (x->>'id')::uuid from jsonb_array_elements(p_lines) x)) order by id for update;
  perform set_config('esm.wf_sync', 'on', true);
  for e in select * from jsonb_array_elements(p_lines) loop
    act := e->>'action'; note := nullif(trim(coalesce(e->>'note', '')), '');
    select * into l from su_booking_lines where id = (e->>'id')::uuid for update;
    if not found then raise exception 'ไม่พบรายการนี้ในใบจอง'; end if;
    select * into bk from su_bookings where id = l.booking_id;
    select * into it from su_items where id = l.item_id;
    if bk.status <> 'approved' then raise exception 'ใบจองของ CC % ยังไม่ได้ส่ง หรือเตรียมของครบแล้ว', bk.cost_center; end if;
    if bk.created_by = auth.uid() then raise exception 'ตัดสินใบจองที่ตัวเองเปิดไม่ได้ — ให้ผู้ดูแลอีกคนตัดสิน (CC %)', bk.cost_center; end if;
    if l.decision = 'dropped' then raise exception '% ของ CC % หน่วยงานยกเลิกแล้ว', it.name, bk.cost_center; end if;
    select * into ci from su_cc_items where cost_center = bk.cost_center and item_id = l.item_id;
    if act = 'return' then
      if note is null then raise exception 'ตีกลับต้องใส่เหตุผล (%)', it.name; end if;
      if l.issued_qty > 0 then raise exception '% จ่ายไปแล้ว % — ตีกลับไม่ได้ ใช้ลดจำนวนแทน', it.name, l.issued_qty; end if;
      q := null; dec := 'returned';
    elsif act in ('pass', 'reduce', 'over') then
      q := case when act = 'reduce' then (e->>'qty')::numeric else l.qty end;
      if q is null or q <= 0 or q > l.qty then raise exception 'จำนวนของ % ต้องมากกว่า 0 และไม่เกินที่จอง (%)', it.name, l.qty; end if;
      if q < l.issued_qty then raise exception '% จ่ายไปแล้ว % — ลดต่ำกว่านี้ไม่ได้', it.name, l.issued_qty; end if;
      if act = 'reduce' and q < l.qty and note is null then raise exception 'ลดจำนวนต้องใส่เหตุผล (%)', it.name; end if;
      -- ของที่จ่ายจากบรรทัดนี้ไปแล้วอยู่ใน on_hand แล้ว จึงบวกเฉพาะส่วนที่ยังไม่จ่าย
      if coalesce(ci.max_qty, 0) > 0 and coalesce(ci.on_hand, 0) + (q - l.issued_qty) > ci.max_qty then
        if act <> 'over' then raise exception '% ของ CC % รวมแล้ว % เกิน MAX % — ตีกลับ ลดจำนวน หรืออนุมัติเกิน MAX พร้อมเหตุผล', it.name, bk.cost_center, coalesce(ci.on_hand, 0) + (q - l.issued_qty), ci.max_qty; end if;
        if note is null then raise exception 'อนุมัติเกิน MAX ต้องใส่เหตุผล (%)', it.name; end if;
        dec := 'over_ok';
      else dec := case when q < l.qty then 'reduced' else 'pass' end; end if;
    else raise exception 'คำสั่งไม่รู้จัก: %', act;
    end if;
    update su_booking_lines set decision = dec, qty_confirmed = q, confirm_note = note, decided_at = now(), decided_by_name = nm where id = l.id;
    if not bk.id = any(ids) then ids := ids || bk.id; end if;
    n := n + 1;
  end loop;
  foreach bid in array ids loop
    perform su_settle_booking(bid);
    select * into bk from su_bookings where id = bid;
    select array_agg(case x.decision when 'returned' then '↩ ตีกลับ ' else '✂ ลดเหลือ ' || x.qty_confirmed || '/' || x.qty || ' ' end || i.name || ' · ' || coalesce(x.confirm_note, '-')) into back
      from su_booking_lines x join su_items i on i.id = x.item_id
     where x.booking_id = bid and x.decision in ('returned', 'reduced') and x.id in (select (y->>'id')::uuid from jsonb_array_elements(p_lines) y);
    if back is not null then
      perform su_notify('su_flow_returned', '↩ ใบจอง CC ' || bk.cost_center || ' ' || bk.month || ' — ผู้ดูแลตีกลับ/ลดจำนวน ' || array_length(back, 1) || ' รายการ',
        back[1:10], array[bk.created_by], '/store-usage?tab=issue&sec=docs&cc=' || bk.cost_center, 'su_bookings', bid);
    end if;
  end loop;
  perform set_config('esm.wf_sync', 'off', true);
  return jsonb_build_object('ok', true, 'lines', n);
end $$;
revoke all on function public.su_decide_lines(jsonb) from public, anon;
grant execute on function public.su_decide_lines(jsonb) to authenticated;

-- หน่วยงานแก้รายการที่ถูกตีกลับ: qty > 0 = ส่งให้ผู้ดูแลใหม่ (ห้ามเกินจำนวนที่ส่งจองไว้) · 0 = ยกเลิกรายการ
create or replace function public.su_resubmit_line(p_line uuid, p_qty numeric, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l su_booking_lines%rowtype; bk su_bookings%rowtype; bid uuid; nm text; fits boolean := false;
begin
  select booking_id into bid from su_booking_lines where id = p_line;
  if bid is null then raise exception 'ไม่พบรายการนี้'; end if;
  select * into bk from su_bookings where id = bid for update;
  select * into l from su_booking_lines where id = p_line for update;
  if not has_perm('su:book') or not su_can_write_cc(bk.cost_center) then raise exception 'คุณไม่มีสิทธิ์จองของ CC %', bk.cost_center; end if;
  if bk.status <> 'approved' or l.decision is distinct from 'returned' then raise exception 'แก้ได้เฉพาะรายการที่ถูกตีกลับ'; end if;
  if p_qty is null or p_qty < 0 or p_qty > l.qty then raise exception 'จำนวนใหม่ต้องอยู่ระหว่าง 0 ถึง % (จำนวนที่ส่งจองไว้)', l.qty; end if;
  select full_name into nm from profiles where id = auth.uid();
  perform set_config('esm.wf_sync', 'on', true);
  if p_qty = 0 then
    update su_booking_lines set decision = 'dropped', qty_confirmed = 0, confirm_note = coalesce(nullif(trim(p_reason), ''), 'หน่วยงานยกเลิกรายการที่ถูกตีกลับ'), decided_at = now(), decided_by_name = nm where id = l.id;
  else
    update su_booking_lines set qty = p_qty, over_reason = coalesce(nullif(trim(p_reason), ''), over_reason), decision = null, qty_confirmed = null, confirm_note = null, decided_at = null, decided_by_name = null where id = l.id;
    select coalesce(c.max_qty, 0) <= 0 or c.on_hand + p_qty <= c.max_qty into fits from su_cc_items c where c.cost_center = bk.cost_center and c.item_id = l.item_id;
    if fits then update su_booking_lines set decision = 'pass', qty_confirmed = qty, decided_at = now(), decided_by_name = 'ไม่เกิน MAX' where id = l.id; end if;
  end if;
  perform su_settle_booking(bid);
  perform set_config('esm.wf_sync', 'off', true);
  if p_qty > 0 and fits is not true then
    perform su_notify('su_flow_approved', '📦 CC ' || bk.cost_center || ' แก้รายการที่ตีกลับแล้ว รอตรวจ MAX', array['ผู้แก้: ' || coalesce(nm, '-')], su_keeper_ids(), '/store-usage?tab=receive&sec=order', 'su_bookings', bid);
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.su_resubmit_line(uuid, numeric, text) from public, anon;
grant execute on function public.su_resubmit_line(uuid, numeric, text) to authenticated;

-- เปิดใบสั่งซื้อ — p_lines = [{ item_id, qty, need?, seen_on_order }] · seen_on_order = ยอดค้างรับที่จอเห็น (ไม่ตรง = มีคนเพิ่งสั่ง → หยุด กันสั่งซ้ำ)
create or replace function public.su_open_order(p_month text, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e jsonb; oid uuid; no text; nm text; oo numeric; it su_items%rowtype; k int := 0; ym text := to_char(now() at time zone 'Asia/Bangkok', 'YYMM');
begin
  if not su_is_keeper() then raise exception 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ คลัง › MAX/MIN + งบ › ผู้ดูแล)'; end if;
  if jsonb_array_length(coalesce(p_lines, '[]')) = 0 then raise exception 'ไม่มีรายการที่ต้องสั่งซื้อ'; end if;
  perform pg_advisory_xact_lock(hashtext('su_open_order'));
  select full_name into nm from profiles where id = auth.uid();
  select 'SUO-' || ym || '-' || lpad((coalesce(max(regexp_replace(order_no, '^.*-', '')::int), 0) + 1)::text, 3, '0') into no from su_orders where order_no like 'SUO-' || ym || '-%';
  insert into su_orders (order_no, month, created_by, created_by_name) values (no, p_month, auth.uid(), nm) returning id into oid;
  for e in select * from jsonb_array_elements(p_lines) loop
    select * into it from su_items where id = (e->>'item_id')::uuid;
    if not found then raise exception 'ไม่พบรายการในทะเบียน'; end if;
    select coalesce(sum(ol.qty - ol.received_qty - ol.closed_qty), 0) into oo from su_order_lines ol join su_orders o on o.id = ol.order_id where o.status = 'open' and ol.item_id = it.id;
    if oo <> coalesce((e->>'seen_on_order')::numeric, 0) then raise exception '% มีใบสั่งซื้อค้างรับเปลี่ยนไปแล้ว (%) — โหลดใหม่ก่อนสั่ง', it.name, oo; end if;
    insert into su_order_lines (order_id, item_id, need_qty, qty, price_snap) values (oid, it.id, (e->>'need')::numeric, (e->>'qty')::numeric, it.unit_price);
    k := k + 1;
  end loop;
  return jsonb_build_object('ok', true, 'id', oid, 'order_no', no, 'lines', k);
end $$;
revoke all on function public.su_open_order(text, jsonb) from public, anon;
grant execute on function public.su_open_order(text, jsonb) to authenticated;

-- รับของเข้าสโตร์ตามใบสั่ง (รับบางส่วนได้ ห้ามเกินที่ค้าง) — p_lines = [{ id, qty }]
create or replace function public.su_receive_order(p_id uuid, p_lines jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o su_orders%rowtype; e jsonb; l su_order_lines%rowtype; q numeric; k int := 0; got uuid[] := '{}'; r record; left_n int;
begin
  if not su_is_keeper() then raise exception 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ คลัง › MAX/MIN + งบ › ผู้ดูแล)'; end if;
  select * into o from su_orders where id = p_id for update;
  if not found or o.status <> 'open' then raise exception 'ใบสั่งซื้อนี้รับครบหรือปิดไปแล้ว'; end if;
  for e in select x from jsonb_array_elements(coalesce(p_lines, '[]')) x order by x->>'id' loop
    q := (e->>'qty')::numeric;
    if q is null or q < 0 then raise exception 'จำนวนรับไม่ถูกต้อง'; end if;
    continue when q = 0;
    select * into l from su_order_lines where id = (e->>'id')::uuid and order_id = o.id for update;
    if not found then raise exception 'ไม่พบรายการนี้ในใบสั่งซื้อ'; end if;
    if q > l.qty - l.received_qty - l.closed_qty then raise exception 'รับเกินที่ค้างรับ (ค้าง %)', l.qty - l.received_qty - l.closed_qty; end if;
    perform su_move('receive', l.item_id, q, null, 'order', o.id, concat_ws(' · ', 'รับตามใบสั่ง ' || o.order_no, nullif(trim(p_note), '')));
    update su_order_lines set received_qty = received_qty + q where id = l.id;
    got := got || l.item_id; k := k + 1;
  end loop;
  if k = 0 then raise exception 'ใส่จำนวนที่รับอย่างน้อย 1 รายการ'; end if;
  select count(*) into left_n from su_order_lines where order_id = o.id and received_qty + closed_qty < qty;
  update su_orders set status = case when left_n = 0 then 'received' else 'open' end, updated_at = now() where id = o.id;
  -- บอกหน่วยงานที่รอของที่เพิ่งเข้า
  for r in select b.id, b.cost_center, b.created_by, array_agg(i.name || ' ค้างจ่าย ' || (l2.qty_confirmed - l2.issued_qty) || ' ' || i.uom) t
             from su_booking_lines l2 join su_bookings b on b.id = l2.booking_id join su_items i on i.id = l2.item_id
            where b.status = 'approved' and l2.decision in ('pass', 'reduced', 'over_ok') and l2.issued_qty < l2.qty_confirmed and l2.item_id = any(got)
            group by b.id, b.cost_center, b.created_by loop
    perform su_notify('su_flow_arrived', '🚚 ของเข้าสโตร์แล้ว — CC ' || r.cost_center, r.t[1:10], array[r.created_by], '/store-usage?tab=issue&sec=docs&cc=' || r.cost_center, 'su_bookings', r.id);
  end loop;
  return jsonb_build_object('ok', true, 'lines', k, 'left', left_n);
end $$;
revoke all on function public.su_receive_order(uuid, jsonb, text) from public, anon;
grant execute on function public.su_receive_order(uuid, jsonb, text) to authenticated;

-- เลิกรอของที่ค้างรับ 1 รายการ (ผู้ขายส่งไม่ได้ ฯลฯ) — ยอดที่เลิกรอกลับไปนับเป็น "ต้องสั่งซื้อ" เอง
create or replace function public.su_close_order_line(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare oid uuid; n int;
begin
  if not su_is_keeper() then raise exception 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ คลัง › MAX/MIN + งบ › ผู้ดูแล)'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'เลิกรอของต้องใส่เหตุผล'; end if;
  select order_id into oid from su_order_lines where id = p_id;
  perform 1 from su_orders where id = oid and status = 'open' for update;
  if not found then raise exception 'รายการนี้รับครบหรือเลิกรอไปแล้ว — โหลดใหม่'; end if;
  update su_order_lines set closed_qty = qty - received_qty, close_reason = trim(p_reason) where id = p_id and received_qty + closed_qty < qty;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'รายการนี้รับครบหรือเลิกรอไปแล้ว — โหลดใหม่'; end if;
  if not exists (select 1 from su_order_lines where order_id = oid and received_qty + closed_qty < qty) then
    update su_orders set status = 'closed', close_reason = trim(p_reason), updated_at = now() where id = oid;
  end if;
end $$;
revoke all on function public.su_close_order_line(uuid, text) from public, anon;
grant execute on function public.su_close_order_line(uuid, text) to authenticated;

-- ปรับสต๊อก: บันทึกยอดนับจริงทั้งชุดครั้งเดียว (ล้มรายการเดียว = ไม่บันทึกทั้งชุด) — p_cc ว่าง = สโตร์กลาง
--   p_lines = [{ item_id, qty, seen }] · seen = ยอดในระบบที่จอเห็นตอนนับ (ไม่ตรง = มีของเข้าออกระหว่างนับ → หยุดให้นับใหม่)
create or replace function public.su_count(p_cc text, p_lines jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e record; cc text := nullif(trim(p_cc), ''); now_qty numeric; nm text; k int := 0;
begin
  for e in select (x->>'item_id')::uuid as item, (x->>'qty')::numeric as qty, (x->>'seen')::numeric as seen from jsonb_array_elements(coalesce(p_lines, '[]')) x order by 1 loop
    select name into nm from su_items where id = e.item for update;
    if not found then raise exception 'ไม่พบรายการนี้ในทะเบียน'; end if;
    if cc is null then select store_qty into now_qty from su_items where id = e.item;
    else select on_hand into now_qty from su_cc_items where cost_center = cc and item_id = e.item for update; end if;
    if e.seen is not null and coalesce(now_qty, 0) <> e.seen then raise exception '% ยอดในระบบเปลี่ยนจาก % เป็น % ระหว่างนับ — โหลดใหม่แล้วตรวจอีกครั้ง', nm, e.seen, coalesce(now_qty, 0); end if;
    perform su_move(case when cc is null then 'count_store' else 'count_cc' end, e.item, e.qty, cc, null, null, coalesce(nullif(trim(p_note), ''), 'ปรับสต๊อก'));
    k := k + 1;
  end loop;
  if k = 0 then raise exception 'ยังไม่ได้ใส่ยอดนับ'; end if;
  return jsonb_build_object('ok', true, 'lines', k);
end $$;
revoke all on function public.su_count(text, jsonb, text) from public, anon;
grant execute on function public.su_count(text, jsonb, text) to authenticated;

-- สโตร์ยืนยันเตรียมของ = ตัดยอดทันที (สโตร์ − · หน่วยงาน + · เหมือนเบิกชิ้นงาน) · บางส่วนได้ — p_kind booking|request · p_lines = [{ id, qty }] · null = จ่ายที่ค้างทั้งหมด
create or replace function public.su_issue_lines(p_kind text, p_id uuid, p_lines jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare st text; cc text; mon text; r record; q numeric; k int := 0; left_n int; nm text; done boolean := false;
begin
  if not su_is_keeper() then raise exception 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ คลัง › MAX/MIN + งบ › ผู้ดูแล)'; end if;
  if p_kind = 'booking' then select status, cost_center, month into st, cc, mon from su_bookings where id = p_id for update;
  elsif p_kind = 'request' then select status, cost_center, null into st, cc, mon from su_requests where id = p_id for update;
  else raise exception 'ชนิดใบไม่รู้จัก: %', p_kind; end if;
  if st is distinct from 'approved' then raise exception 'เตรียมของได้เฉพาะใบที่ส่งแล้วและยังเตรียมไม่ครบ'; end if;
  if p_lines is not null and exists (select 1 from jsonb_array_elements(p_lines) x where not exists (
       select 1 from su_booking_lines b where p_kind = 'booking' and b.booking_id = p_id and b.id = (x->>'id')::uuid
       union all select 1 from su_request_lines b where p_kind = 'request' and b.request_id = p_id and b.id = (x->>'id')::uuid)) then
    raise exception 'มีรายการที่ไม่อยู่ในใบนี้ — โหลดใหม่';
  end if;
  select full_name into nm from profiles where id = auth.uid();
  for r in
    select b.id, b.item_id, coalesce(b.qty_confirmed, 0) as qty, b.issued_qty, b.decision in ('pass', 'reduced', 'over_ok') as ok, i.name, i.uom from su_booking_lines b join su_items i on i.id = b.item_id where p_kind = 'booking' and b.booking_id = p_id and b.qty > 0
    union all
    select b.id, b.item_id, b.qty, b.issued_qty, true, i.name, i.uom from su_request_lines b join su_items i on i.id = b.item_id where p_kind = 'request' and b.request_id = p_id
    order by 2
  loop
    if p_lines is null then
      if r.ok is not true then continue; end if;
      q := r.qty - r.issued_qty;
    else
      select sum((x->>'qty')::numeric) into q from jsonb_array_elements(p_lines) x where (x->>'id')::uuid = r.id;
    end if;
    continue when q is null or q = 0;
    if q < 0 then raise exception 'จำนวนจ่ายไม่ถูกต้อง (%)', r.name; end if;
    if r.ok is not true then raise exception '% ยังไม่ผ่านการตรวจ MAX ของผู้ดูแล', r.name; end if;
    if q > r.qty - r.issued_qty then raise exception '% ค้างจ่าย % — จ่าย % ไม่ได้', r.name, r.qty - r.issued_qty, q; end if;
    perform su_move('issue', r.item_id, q, cc, p_kind, p_id, case when p_kind = 'booking' then 'จ่ายตามใบจอง ' || mon else 'จ่ายตามใบขอเบิก' end);
    perform set_config('esm.wf_sync', 'on', true);
    if p_kind = 'booking' then update su_booking_lines set issued_qty = issued_qty + q where id = r.id;
    else update su_request_lines set issued_qty = issued_qty + q where id = r.id; end if;
    perform set_config('esm.wf_sync', 'off', true);
    k := k + 1;
  end loop;
  if k = 0 then raise exception 'ไม่มีรายการที่จ่ายได้'; end if;
  perform set_config('esm.wf_sync', 'on', true);
  if p_kind = 'booking' then
    perform su_settle_booking(p_id);
    select status = 'issued' into done from su_bookings where id = p_id;
  else
    select count(*) into left_n from su_request_lines where request_id = p_id and issued_qty < qty;
    if left_n = 0 then update su_requests set status = 'issued', issued_at = now(), issued_by_name = nm where id = p_id; done := true; end if;
  end if;
  perform set_config('esm.wf_sync', 'off', true);
  return jsonb_build_object('ok', true, 'lines', k, 'done', done);
end $$;
revoke all on function public.su_issue_lines(text, uuid, jsonb) from public, anon;
grant execute on function public.su_issue_lines(text, uuid, jsonb) to authenticated;

-- ผู้ดูแลตีกลับใบเบิกด่วนทั้งใบ (ยังไม่ได้เตรียมของ) — ผู้เบิกแก้แล้วส่งใหม่ได้
create or replace function public.su_return_request(p_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rq su_requests%rowtype;
begin
  if not su_is_keeper() then raise exception 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ คลัง › MAX/MIN + งบ › ผู้ดูแล)'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'ตีกลับต้องใส่เหตุผล'; end if;
  select * into rq from su_requests where id = p_id for update;
  if not found or rq.status <> 'approved' then raise exception 'ตีกลับได้เฉพาะใบเบิกที่รอสโตร์เตรียมของ'; end if;
  if exists (select 1 from su_request_lines where request_id = p_id and issued_qty > 0) then raise exception 'ใบนี้เตรียมของและตัดยอดไปแล้วบางส่วน — ตีกลับไม่ได้'; end if;
  perform set_config('esm.wf_sync', 'on', true);
  update su_requests set status = 'rejected', reject_reason = trim(p_reason) where id = p_id;
  perform set_config('esm.wf_sync', 'off', true);
  perform su_notify('su_flow_returned', '↩ ใบเบิกด่วน ' || coalesce(rq.doc_no, '') || ' CC ' || rq.cost_center || ' ถูกตีกลับ', array[trim(p_reason)], array[rq.created_by], '/store-usage?tab=issue&sec=docs&cc=' || rq.cost_center, 'su_requests', p_id);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.su_return_request(uuid, text) from public, anon;
grant execute on function public.su_return_request(uuid, text) to authenticated;

-- สโตร์ส่งของที่เตรียมแล้วถึงหน่วยงาน (ทุกบรรทัดที่เตรียมไว้และยังไม่ส่ง)
create or replace function public.su_deliver(p_kind text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cc text; maker uuid; no text; nm text; sent text[];
begin
  if not su_is_keeper() then raise exception 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ คลัง › MAX/MIN + งบ › ผู้ดูแล)'; end if;
  if p_kind = 'booking' then select cost_center, created_by, doc_no into cc, maker, no from su_bookings where id = p_id for update;
  elsif p_kind = 'request' then select cost_center, created_by, doc_no into cc, maker, no from su_requests where id = p_id for update;
  else raise exception 'ชนิดใบไม่รู้จัก: %', p_kind; end if;
  if cc is null then raise exception 'ไม่พบใบนี้'; end if;
  select array_agg(i.name || ' ' || (x.issued_qty - x.delivered_qty) || ' ' || i.uom order by i.name) into sent
    from (select item_id, issued_qty, delivered_qty from su_booking_lines where p_kind = 'booking' and booking_id = p_id
          union all select item_id, issued_qty, delivered_qty from su_request_lines where p_kind = 'request' and request_id = p_id) x
    join su_items i on i.id = x.item_id where x.issued_qty > x.delivered_qty;
  if sent is null then raise exception 'ไม่มีของที่เตรียมไว้รอส่ง — อาจมีคนกดส่งไปแล้ว'; end if;
  select full_name into nm from profiles where id = auth.uid();
  perform set_config('esm.wf_sync', 'on', true);
  if p_kind = 'booking' then
    update su_booking_lines set delivered_qty = issued_qty where booking_id = p_id and issued_qty > delivered_qty;
    update su_bookings set delivered_at = now(), delivered_by_name = nm where id = p_id;
  else
    update su_request_lines set delivered_qty = issued_qty where request_id = p_id and issued_qty > delivered_qty;
    update su_requests set delivered_at = now(), delivered_by_name = nm where id = p_id;
  end if;
  perform set_config('esm.wf_sync', 'off', true);
  perform su_notify('su_flow_issued', '🚚 สโตร์ส่งของแล้ว ' || coalesce(no, '') || ' — CC ' || cc || ' กดรับของ', sent[1:10], array[maker],
    '/store-usage?tab=issue&sec=docs&cc=' || cc, case when p_kind = 'booking' then 'su_bookings' else 'su_requests' end, p_id);
  return jsonb_build_object('ok', true, 'lines', array_length(sent, 1));
end $$;
revoke all on function public.su_deliver(text, uuid) from public, anon;
grant execute on function public.su_deliver(text, uuid) to authenticated;

-- ⑤ ตัวเดิม (จอรุ่นก่อน) = เรียกตัวใหม่
create or replace function public.su_issue_booking(p_id uuid)
returns jsonb language sql security definer set search_path = public as $$ select su_issue_lines('booking', p_id, null); select su_deliver('booking', p_id); $$;
create or replace function public.su_issue_request(p_id uuid)
returns jsonb language sql security definer set search_path = public as $$ select su_issue_lines('request', p_id, null); select su_deliver('request', p_id); $$;
--   จอเดิม: ลด/ตัดรายบรรทัด + เหตุผล · บรรทัดที่ไม่ส่งมา = ตามที่จอง (เกิน MAX ใช้เหตุผลที่หน่วยงานใส่ไว้) · ตัดเป็น 0 = ตีกลับ
create or replace function public.su_confirm_booking(p_id uuid, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare j jsonb; k int; adj int;
begin
  select jsonb_agg(jsonb_build_object('id', l.id,
           'action', case when e.x is null or (e.x->>'qty')::numeric = l.qty then 'over' when (e.x->>'qty')::numeric = 0 then 'return' else 'reduce' end,
           'qty', e.x->'qty', 'note', coalesce(nullif(trim(e.x->>'note'), ''), l.over_reason))), count(*), count(e.x)
    into j, k, adj
    from su_booking_lines l left join lateral (select x from jsonb_array_elements(coalesce(p_lines, '[]')) x where x->>'id' = l.id::text limit 1) e on true
   where l.booking_id = p_id and l.qty > 0;
  perform su_decide_lines(j);
  return jsonb_build_object('ok', true, 'lines', k, 'adjusted', adj);
end $$;

-- ผลต่างรับ-ส่ง: ส่วนที่ขาดไม่หาย — ออกจากยอดหน่วยงานมาพักในเคส · ฝ่ายหนึ่งเสนอ อีกฝ่าย (คนละคน) ยืนยัน (กติกาเดียวกับ stock_discrepancies)
create table if not exists public.su_shorts (
  id            uuid primary key default gen_random_uuid(),
  ref_kind      text not null check (ref_kind in ('booking', 'request')),
  ref_id        uuid not null,
  doc_no        text,
  cost_center   text not null,
  item_id       uuid not null references public.su_items(id) on delete restrict,
  sent_qty      numeric not null,
  short_qty     numeric not null check (short_qty > 0),
  note          text,
  status        text not null default 'open' check (status in ('open', 'proposed', 'returned', 'written_off')),
  outcome       text check (outcome is null or outcome in ('returned', 'written_off')),
  reported_by_name text,
  proposed_side text check (proposed_side is null or proposed_side in ('store', 'dept')),
  proposed_by   uuid,
  proposed_by_name text,
  resolved_by_name text,
  resolved_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists su_shorts_status_idx on public.su_shorts (status, created_at desc);
create index if not exists su_shorts_item_idx on public.su_shorts (item_id);
alter table public.su_shorts enable row level security;
drop policy if exists su_shorts_select on public.su_shorts;
create policy su_shorts_select on public.su_shorts for select to authenticated using (true);
grant select on public.su_shorts to authenticated;                              -- เขียนทาง RPC เท่านั้น
revoke all on public.su_shorts from anon;
drop trigger if exists trg_audit on public.su_shorts;
create trigger trg_audit after insert or delete or update on public.su_shorts for each row execute function fn_audit();

-- ผู้รับกดรับของที่ส่งมาแล้ว — p_lines = [{ id, qty }] เฉพาะบรรทัดที่รับไม่ครบ (qty = รับจริง) · null = ครบทุกบรรทัด
create or replace function public.su_confirm_receipt(p_kind text, p_id uuid, p_lines jsonb default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cc text; st text; no text; nm text; ok boolean; r record; got numeric; lack numeric; k int := 0; nshort int := 0; have numeric; sbal numeric; price numeric; lst text[] := '{}'; done boolean;
begin
  if p_kind = 'booking' then select cost_center, status, doc_no into cc, st, no from su_bookings where id = p_id for update;
  elsif p_kind = 'request' then select cost_center, status, doc_no into cc, st, no from su_requests where id = p_id for update;
  else raise exception 'ชนิดใบไม่รู้จัก: %', p_kind; end if;
  if cc is null then raise exception 'ไม่พบใบนี้'; end if;
  ok := has_perm('su:book') and su_can_write_cc(cc);
  if not ok then raise exception 'กดรับของได้เฉพาะผู้เบิกของ CC %', cc; end if;
  select full_name into nm from profiles where id = auth.uid();
  for r in
    select b.id, b.item_id, b.delivered_qty - b.received_qty - b.short_qty as wait, i.name, i.uom from su_booking_lines b join su_items i on i.id = b.item_id where p_kind = 'booking' and b.booking_id = p_id
    union all
    select b.id, b.item_id, b.delivered_qty - b.received_qty - b.short_qty, i.name, i.uom from su_request_lines b join su_items i on i.id = b.item_id where p_kind = 'request' and b.request_id = p_id
    order by 2
  loop
    continue when r.wait <= 0;
    select (x->>'qty')::numeric into got from jsonb_array_elements(coalesce(p_lines, '[]')) x where (x->>'id')::uuid = r.id limit 1;
    got := coalesce(got, r.wait);
    if got < 0 or got > r.wait then raise exception '% ส่งมา % — รับ % ไม่ได้', r.name, r.wait, got; end if;
    lack := r.wait - got;
    if lack > 0 then
      if nullif(trim(p_note), '') is null then raise exception 'รับไม่ครบ ต้องใส่รายละเอียด (%)', r.name; end if;
      select store_qty, unit_price into sbal, price from su_items where id = r.item_id for update;
      select on_hand into have from su_cc_items where cost_center = cc and item_id = r.item_id for update;
      if coalesce(have, 0) < lack then raise exception '% ในระบบของหน่วยงานเหลือ % น้อยกว่าส่วนที่ขาด % — ตรวจนับก่อน', r.name, coalesce(have, 0), lack; end if;
      perform set_config('esm.su_move', 'on', true);
      update su_cc_items set on_hand = on_hand - lack where cost_center = cc and item_id = r.item_id;
      perform set_config('esm.su_move', 'off', true);
      insert into su_txns (item_id, kind, cost_center, store_delta, cc_delta, store_bal, cc_bal, unit_price, value, ref_kind, ref_id, note, by_id, by_name)
        values (r.item_id, 'short', cc, 0, -lack, sbal, have - lack, price, -lack * price, p_kind, p_id, 'รับไม่ครบ ' || coalesce(no, '') || ' · ' || trim(p_note), auth.uid(), nm);
      insert into su_shorts (ref_kind, ref_id, doc_no, cost_center, item_id, sent_qty, short_qty, note, reported_by_name) values (p_kind, p_id, no, cc, r.item_id, r.wait, lack, trim(p_note), nm);
      lst := lst || (r.name || ' ขาด ' || lack || '/' || r.wait || ' ' || r.uom); nshort := nshort + 1;
    end if;
    perform set_config('esm.wf_sync', 'on', true);
    if p_kind = 'booking' then update su_booking_lines set received_qty = received_qty + got, short_qty = short_qty + lack where id = r.id;
    else update su_request_lines set received_qty = received_qty + got, short_qty = short_qty + lack where id = r.id; end if;
    perform set_config('esm.wf_sync', 'off', true);
    k := k + 1;
  end loop;
  if k = 0 then raise exception 'ไม่มีของรอรับ — สโตร์ยังไม่ได้ส่ง หรือกดรับไปแล้ว'; end if;
  done := st = 'issued' and not exists (select 1 from su_booking_lines where p_kind = 'booking' and booking_id = p_id and issued_qty > received_qty + short_qty)
    and not exists (select 1 from su_request_lines where p_kind = 'request' and request_id = p_id and issued_qty > received_qty + short_qty);
  if done then
    perform set_config('esm.wf_sync', 'on', true);
    if p_kind = 'booking' then update su_bookings set received_at = now(), received_by_name = nm where id = p_id;
    else update su_requests set received_at = now(), received_by_name = nm where id = p_id; end if;
    perform set_config('esm.wf_sync', 'off', true);
  end if;
  if nshort > 0 then
    perform su_notify('su_flow_short', '⚠️ CC ' || cc || ' รับของไม่ครบ ' || coalesce(no, '') || ' · ' || nshort || ' รายการ', lst[1:10], su_keeper_ids(), '/store-usage?tab=issue&sec=docs', case when p_kind = 'booking' then 'su_bookings' else 'su_requests' end, p_id);
  end if;
  return jsonb_build_object('ok', true, 'lines', k, 'short', nshort, 'done', done);
end $$;
revoke all on function public.su_confirm_receipt(text, uuid, jsonb, text) from public, anon;
grant execute on function public.su_confirm_receipt(text, uuid, jsonb, text) to authenticated;

create or replace function public.su_short_side_ok(p_side text, p_cc text)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_side when 'store' then su_is_keeper()
    when 'dept' then has_perm('su:book') and su_can_write_cc(p_cc) else false end;
$$;
revoke all on function public.su_short_side_ok(text, text) from public, anon, authenticated;

create or replace function public.su_short_propose(p_id uuid, p_side text, p_outcome text)
returns void language plpgsql security definer set search_path = public as $$
declare c su_shorts%rowtype; nm text;
begin
  select * into c from su_shorts where id = p_id for update;
  if not found or c.status <> 'open' then raise exception 'เคสนี้ไม่ได้รอเสนอแล้ว — โหลดใหม่'; end if;
  if p_outcome is null or p_outcome not in ('returned', 'written_off') then raise exception 'เลือกผล: คืนสโตร์ หรือ ตัดหาย'; end if;
  if su_short_side_ok(p_side, c.cost_center) is not true then raise exception 'คุณเสนอในนามฝ่ายนี้ไม่ได้'; end if;
  select full_name into nm from profiles where id = auth.uid();
  update su_shorts set status = 'proposed', outcome = p_outcome, proposed_side = p_side, proposed_by = auth.uid(), proposed_by_name = nm where id = p_id;
end $$;
revoke all on function public.su_short_propose(uuid, text, text) from public, anon;
grant execute on function public.su_short_propose(uuid, text, text) to authenticated;

-- อีกฝ่ายยืนยัน (p_ok = true) หรือไม่เห็นด้วย (false = กลับไปรอเสนอใหม่)
create or replace function public.su_short_confirm(p_id uuid, p_ok boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare c su_shorts%rowtype; nm text; bal numeric;
begin
  select * into c from su_shorts where id = p_id for update;
  if not found or c.status <> 'proposed' then raise exception 'เคสนี้ไม่ได้รอยืนยันแล้ว — โหลดใหม่'; end if;
  if c.proposed_by = auth.uid() then raise exception 'ผู้เสนอยืนยันเองไม่ได้ — ให้อีกฝ่ายยืนยัน'; end if;
  if su_short_side_ok(case c.proposed_side when 'store' then 'dept' else 'store' end, c.cost_center) is not true then raise exception 'ต้องให้อีกฝ่ายยืนยัน (ผู้เสนอเป็นฝ่าย%)', case c.proposed_side when 'store' then 'สโตร์' else 'หน่วยงาน' end; end if;
  if p_ok is not true then
    update su_shorts set status = 'open', outcome = null, proposed_side = null, proposed_by = null, proposed_by_name = null where id = p_id; return;
  end if;
  select full_name into nm from profiles where id = auth.uid();
  if c.outcome = 'returned' then
    perform set_config('esm.su_move', 'on', true);
    update su_items set store_qty = store_qty + c.short_qty where id = c.item_id returning store_qty into bal;
    perform set_config('esm.su_move', 'off', true);
    insert into su_txns (item_id, kind, cost_center, store_delta, cc_delta, store_bal, ref_kind, ref_id, note, by_id, by_name)
      values (c.item_id, 'short_back', c.cost_center, c.short_qty, 0, bal, c.ref_kind, c.ref_id, 'เคลียร์ผลต่าง ' || coalesce(c.doc_no, '') || ' — ของยังอยู่สโตร์', auth.uid(), nm);
  end if;
  update su_shorts set status = c.outcome, resolved_by_name = nm, resolved_at = now() where id = p_id;
end $$;
revoke all on function public.su_short_confirm(uuid, boolean) from public, anon;
grant execute on function public.su_short_confirm(uuid, boolean) to authenticated;

-- ── ⑥ กติกาแจ้งเตือน + เตือนใกล้ปิดรอบจอง (วันที่ 4 และ 7 เวลา 08:30 ไทย · เฉพาะ CC ที่มีรายการวัสดุและยังไม่ส่งใบ · แจ้งหัวหน้ากลุ่มขึ้นไปที่ตั้ง CC นั้นไว้ในความรับผิดชอบ) ──
insert into public.notification_rules
  (event_key, label, category, is_enabled, sort_order, channel_ids, inapp_roles, inapp_sections, inapp_depts, inapp_match_section, link, inapp_cast, can_mute)
values
  ('su_flow_approved', '📦 Store Usage: มีใบส่งมารอผู้ดูแล', 'stock', true, 366, '{}', array['planner_store'], '{}', '{}', false, '/store-usage?tab=receive&sec=order', 'fallback', false),
  ('su_flow_returned', '📦 Store Usage: ผู้ดูแลตีกลับ/ลดจำนวน (แจ้งผู้จอง)', 'stock', true, 367, '{}', '{}', '{}', '{}', false, '/store-usage?tab=issue&sec=docs', 'fallback', false),
  ('su_flow_arrived',  '📦 Store Usage: ของที่จองเข้าสโตร์แล้ว (แจ้งผู้จอง)', 'stock', true, 368, '{}', '{}', '{}', '{}', false, '/store-usage?tab=issue&sec=docs', 'fallback', true),
  ('su_flow_issued',   '📦 Store Usage: สโตร์ส่งของแล้ว รอกดรับ (แจ้งผู้ขอ)', 'stock', true, 369, '{}', '{}', '{}', '{}', false, '/store-usage?tab=issue&sec=docs', 'fallback', true),
  ('su_flow_short',    '📦 Store Usage: รับของไม่ครบ รอเคลียร์ (แจ้งผู้ดูแล)', 'stock', true, 371, '{}', array['planner_store'], '{}', '{}', false, '/store-usage?tab=issue&sec=docs', 'fallback', false),
  ('su_flow_cutoff',   '📦 Store Usage: ใกล้ปิดรอบจอง (แจ้งผู้จองของหน่วยงาน)', 'stock', true, 370, '{}', '{}', '{}', '{}', false, '/store-usage?tab=receive&sec=booking', 'fallback', true)
on conflict (event_key) do nothing;

create or replace function public.su_cutoff_scan(p_today date default (now() at time zone 'Asia/Bangkok')::date)
returns int language plpgsql security definer set search_path = public as $$
declare mon text := to_char(p_today + interval '1 month', 'YYYY-MM'); r record; n int := 0;
begin
  if extract(day from p_today) not in (4, 7) then return 0; end if;
  for r in
    with cc as (
      select distinct trim(c.cost_center) as code from su_cc_items c
       where not exists (select 1 from su_bookings b where b.cost_center = c.cost_center and b.month = mon and b.status <> 'draft')
    ), nd as (
      select cc.code, (select n.id from org_nodes n where n.is_active and trim(n.cost_center) = cc.code
        order by array_position(array['section','department','line','team'], n.kind::text) nulls last limit 1) as node from cc
    )
    select nd.code as cc, array_agg(distinct p.id) as uids
      from nd
      join profiles p on p.role::text <> 'admin' and coalesce(array_length(p.resp_cost_centers, 1), 0) > 0
        and (nd.code = any(p.resp_cost_centers) or (nd.node is not null and app_cc_covers(nd.node, p.resp_cost_centers) = 'yes'))
      join role_permissions rp on rp.role = p.role and rp.permission_key = 'su:book' and rp.allowed
     group by nd.code
  loop
    perform su_notify('su_flow_cutoff', '⏰ CC ' || r.cc || ' ยังไม่ส่งใบจองรอบ ' || mon, array['ปิดรับจองวันที่ 7'], r.uids, '/store-usage?tab=receive&sec=booking&cc=' || r.cc, 'su_bookings', null);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.su_cutoff_scan(date) from public, anon, authenticated;
select cron.unschedule('su-booking-cutoff') where exists (select 1 from cron.job where jobname = 'su-booking-cutoff');
select cron.schedule('su-booking-cutoff', '30 1 4,7 * *', $cron$ select public.su_cutoff_scan(); $cron$);

insert into public.doc_forms (doc_key, title, form_code) values
  ('su_flow_print', 'Store Usage — ใบจอง/ใบเบิก/ใบจ่ายของ (พิมพ์)', null)
on conflict (doc_key) do nothing;

notify pgrst, 'reload schema';

-- ตรวจผล:
--   select proname from pg_proc where proname in ('su_is_keeper','su_decide_lines','su_resubmit_line','su_open_order','su_receive_order','su_close_order_line','su_count','su_issue_lines','su_confirm_receipt','su_return_request','su_deliver','su_short_propose','su_short_confirm');  -- 13
--   select position('su_is_keeper()' in prosrc) > 0 from pg_proc where proname = 'su_move';   -- t
--   select count(*) from notification_rules where event_key like 'su\_flow\_%';                -- 6
--   select jobname, schedule from cron.job where jobname = 'su-booking-cutoff';                -- 1
