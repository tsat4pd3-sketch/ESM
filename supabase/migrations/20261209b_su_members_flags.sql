-- ══ 👥 Store Usage — สมาชิกผู้เบิก แยกสิทธิ์ "เบิก" / "จอง" ราย CC (2026-12-09 · คำสั่ง user) ══════════════
-- project: MAIN (ewhdfqwfwofivojtsizn)
-- user: "usage จะต้องเพิ่ม เจ้าหน้าที่ดูแล, สมาชิก ผู้เบิก · รายการสมาชิกผู้เบิกอาจตั้งสิทธิ์ให้ เบิก จอง หลาย Costcenter ได้"
-- เคาะกับ user: "เจ้าหน้าที่ดูแล" = เปลี่ยนชื่อ role 'admin' เดิม (ป้ายบนจอเท่านั้น — ค่าในฐานยังเป็น 'admin')
--               ผู้เบิกแยกติ๊ก เบิก ☑ / จอง ☑ ราย CC · เพิ่มหลาย CC ทีเดียว (= หลายแถว — โครงตารางเดิมรองรับอยู่แล้ว)
--
-- ย้อนได้: คอลัมน์ใหม่ not null default true = แถวเดิมทุกแถว "เบิก+จอง" = พฤติกรรมเดิมเป๊ะ
--   ย้อน = revert โค้ดก่อน → คืน policy su_bookings_insert เป็น su_can_request (20261206k)
--        → คืน su_submit_booking จาก archive.bk_fn_20261209b_su (execute คอลัมน์ def) → drop function su_can_book
--        → คืน su_can_request จาก 20261206k → drop column
-- พฤติกรรมเดิมที่คงไว้: CC ที่ยังไม่มีผู้เบิกในรายชื่อเลย = ทุกคนที่มี su:book + ขอบเขต CC เบิก/จองได้ (ตามเดิม)
--                      เจ้าหน้าที่ดูแล (admin) ของ CC = เบิก + จอง ได้เสมอ

alter table public.su_members
  add column if not exists can_request boolean not null default true,   -- เบิก = ใบขอเบิก / ตะกร้า Issuing
  add column if not exists can_book    boolean not null default true;   -- จอง = ใบจองรายเดือน (Receiving)

-- ผู้เบิก: CC ที่ตั้งรายชื่อแล้ว = ต้องเป็นเจ้าหน้าที่ดูแลของ CC หรือผู้เบิกที่ติ๊ก "เบิก"
create or replace function public.su_can_request(p_cc text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return true; end if;                          -- service/edge
  if not exists (select 1 from su_members m where m.cost_center = trim(p_cc) and m.role = 'requester') then return true; end if;
  return exists (select 1 from su_members m where m.cost_center = trim(p_cc) and m.user_id = auth.uid()
                  and (m.role = 'admin' or m.can_request));
end $$;

-- ผู้จอง: เหมือนกันแต่ดูช่อง "จอง"
create or replace function public.su_can_book(p_cc text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return true; end if;
  if not exists (select 1 from su_members m where m.cost_center = trim(p_cc) and m.role = 'requester') then return true; end if;
  return exists (select 1 from su_members m where m.cost_center = trim(p_cc) and m.user_id = auth.uid()
                  and (m.role = 'admin' or m.can_book));
end $$;
revoke all on function public.su_can_book(text) from public, anon;
grant execute on function public.su_can_book(text) to authenticated;

drop policy if exists su_bookings_insert on public.su_bookings;
create policy su_bookings_insert on public.su_bookings for insert to authenticated
  with check (has_perm('su:book') and su_can_write_cc(cost_center) and su_can_book(cost_center) and created_by = auth.uid());
-- su_requests_insert ใช้ su_can_request ตัวเดิม (ตอนนี้ดูช่อง "เบิก") — ไม่ต้องสร้าง policy ใหม่

-- ส่งเซ็นใบจอง: ด่านใน su_submit_booking (แพตช์ 20261206k) เดิมเรียก su_can_request ⇒ ผู้เบิกที่ติ๊กแค่ "จอง" ส่งไม่ได้
--   สลับเป็น su_can_book (สำรองตัวเดิมก่อน · anchor ต้องเจอ 1 ครั้งพอดี · ลงซ้ำได้)
create schema if not exists archive;
create table if not exists archive.bk_fn_20261209b_su as
  select p.proname::text as name, pg_get_functiondef(p.oid) as def, now() as saved_at
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'su_submit_booking';
do $patch$
declare d text; anchor text := 'if not su_can_request(bk.cost_center) then';
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'su_submit_booking';
  if d is null then raise exception 'ไม่พบฟังก์ชัน su_submit_booking'; end if;
  if position('su_can_book(bk.cost_center)' in d) > 0 then return; end if;          -- ลงไปแล้ว
  if (length(d) - length(replace(d, anchor, ''))) / length(anchor) <> 1 then
    raise exception 'anchor ใน su_submit_booking ไม่ตรง 1 ครั้ง — หยุด';
  end if;
  d := replace(d, anchor, 'if not su_can_book(bk.cost_center) then');
  d := replace(d, 'คุณไม่อยู่ในรายชื่อผู้เบิกของ CC', 'คุณไม่มีสิทธิ์ "จอง" ของ CC');
  execute d;
end $patch$;

-- ตรวจผล:
--   select column_name, column_default from information_schema.columns where table_schema='public' and table_name='su_members' and column_name in ('can_request','can_book');
--   select proname from pg_proc where proname in ('su_can_request','su_can_book');
--   select pg_get_expr(polwithcheck, polrelid) from pg_policy where polname = 'su_bookings_insert';   -- มี su_can_book
--   select position('su_can_book(bk.cost_center)' in prosrc) > 0 as ok from pg_proc where proname = 'su_submit_booking';   -- t
--   select count(*) filter (where not can_request) as no_req, count(*) filter (where not can_book) as no_book from su_members;   -- หลังลงต้องเป็น 0 · 0
