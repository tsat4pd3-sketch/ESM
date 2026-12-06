-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 🧰 Store Usage — Setting: ผู้เบิก + Admin ราย CC · รูปวัสดุ (2026-12-06 · คำสั่ง user)
-- Project: **Main** (`ewhdfqwfwofivojtsizn` · จอ Supabase "MAIN")
-- 📄 docs/modules/store-usage.md §Setting
--
-- กฎที่ user เคาะ (06/12):
--   · ผู้เบิก = "ตั้งรายชื่อต่อ CC" — ไม่อยู่ในรายชื่อ = เปิดใบจอง/ใบขอเบิกไม่ได้ แม้ role จะมี su:book
--       เปิดใช้ราย CC: CC ที่ยังไม่ตั้งรายชื่อเลย = พฤติกรรมเดิม (su:book + ขอบเขต CC) — จอเขียนบอกทุกครั้ง
--   · MAX/MIN = "ทีมจะแต่งตั้ง Admin งานนั้นๆ" — Admin ของ CC (+ สโตร์ su:store) แก้ MAX/MIN ของ CC นั้น
--       CC ที่ยังไม่แต่งตั้ง Admin = พฤติกรรมเดิม (su:book + ขอบเขต CC)
--   · แต่งตั้ง Admin / ผู้เบิก = คีย์ใหม่ `su:setting` · Admin ของ CC ตั้ง "ผู้เบิก" ของ CC ตัวเองได้
--   · รูปวัสดุ = su_items.image_path (bucket `su-public` อ่านสาธารณะ · เขียน su:store)
--
-- ตรวจผล:
--   select count(*) from pg_policies where tablename = 'su_members';                       -- 4
--   select proname from pg_proc where proname in ('su_is_cc_admin','su_can_request','su_can_minmax');  -- 3 แถว
--   select position('su_can_request' in prosrc) > 0 from pg_proc where proname in ('su_submit_booking','su_submit_request'); -- t,t
--   select column_name from information_schema.columns where table_name='su_items' and column_name='image_path';
--   select * from permission_catalog where resource='su' and action='setting';
--   select id, public from storage.buckets where id = 'su-public';
--
-- ROLLBACK (ย้อนโค้ดก่อน แล้วค่อยรันชุดนี้):
--   คืน su_submit_booking / su_submit_request จาก archive.bk_fn_20261206k_su (คอลัมน์ def — รันทั้งแถว)
--   คืน policy su_bookings_insert / su_requests_insert / su_cc_items_insert / su_cc_items_update ตามไฟล์ 20261204_store_usage_main.sql §⑧
--   drop table if exists public.su_members; drop function if exists public.su_is_cc_admin, public.su_can_request, public.su_can_minmax;
--   alter table public.su_items drop column if exists image_path;
--   delete from role_permissions where permission_key = 'su:setting'; delete from permission_catalog where resource='su' and action='setting';
--   (bucket su-public: ลบไฟล์ใน storage ก่อน แล้ว delete from storage.buckets where id='su-public')
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

create schema if not exists archive;
create table if not exists archive.bk_fn_20261206k_su as
  select p.proname::text as name, pg_get_functiondef(p.oid) as def, now() as saved_at
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('su_submit_booking', 'su_submit_request');

-- ── ① รูปวัสดุ ──────────────────────────────────────────────────────────────────────────────────────
alter table public.su_items add column if not exists image_path text;   -- path ใน bucket su-public · null = ยังไม่มีรูป

-- ── ② รายชื่อราย CC ─────────────────────────────────────────────────────────────────────────────────
create table if not exists public.su_members (
  id          uuid primary key default gen_random_uuid(),
  cost_center text not null check (trim(cost_center) <> ''),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  role        text not null check (role in ('requester', 'admin')),   -- requester = ผู้เบิก · admin = Admin งาน (MAX/MIN + ตั้งผู้เบิก)
  note        text,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (cost_center, user_id, role)
);
create index if not exists su_members_user_idx on public.su_members (user_id);

-- ── ③ ตัวตัดสิน (security definer — policy เรียกได้โดยไม่ติด RLS ของ su_members) ──────────────────
create or replace function public.su_is_cc_admin(p_cc text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from su_members m where m.cost_center = trim(p_cc) and m.user_id = auth.uid() and m.role = 'admin');
$$;

-- ผู้เบิก: CC ที่ตั้งรายชื่อแล้ว = ต้องอยู่ในรายชื่อ (ผู้เบิก หรือ Admin ของ CC) · ยังไม่ตั้ง = ตามเดิม
create or replace function public.su_can_request(p_cc text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return true; end if;                          -- service/edge
  if not exists (select 1 from su_members m where m.cost_center = trim(p_cc) and m.role = 'requester') then return true; end if;
  return exists (select 1 from su_members m where m.cost_center = trim(p_cc) and m.user_id = auth.uid());
end $$;

-- MAX/MIN: สโตร์ · Admin ของ CC · CC ที่ยังไม่แต่งตั้ง Admin = su:book + ขอบเขต CC (เดิม)
create or replace function public.su_can_minmax(p_cc text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return true; end if;
  if has_perm('su:store') then return true; end if;
  if su_is_cc_admin(p_cc) then return true; end if;
  if exists (select 1 from su_members m where m.cost_center = trim(p_cc) and m.role = 'admin') then return false; end if;
  return has_perm('su:book') and su_can_write_cc(p_cc);
end $$;

revoke all on function public.su_is_cc_admin(text), public.su_can_request(text), public.su_can_minmax(text) from public, anon;
grant execute on function public.su_is_cc_admin(text), public.su_can_request(text), public.su_can_minmax(text) to authenticated;

-- ── ④ RLS + GRANT su_members ────────────────────────────────────────────────────────────────────────
alter table public.su_members enable row level security;
drop policy if exists su_members_select on public.su_members;
drop policy if exists su_members_insert on public.su_members;
drop policy if exists su_members_update on public.su_members;
drop policy if exists su_members_delete on public.su_members;
create policy su_members_select on public.su_members for select to authenticated using (true);
create policy su_members_insert on public.su_members for insert to authenticated
  with check (has_perm('su:setting') or (role = 'requester' and su_is_cc_admin(cost_center)));
create policy su_members_update on public.su_members for update to authenticated
  using (has_perm('su:setting') or (role = 'requester' and su_is_cc_admin(cost_center)))
  with check (has_perm('su:setting') or (role = 'requester' and su_is_cc_admin(cost_center)));
create policy su_members_delete on public.su_members for delete to authenticated
  using (has_perm('su:setting') or (role = 'requester' and su_is_cc_admin(cost_center)));
grant select, insert, update, delete on public.su_members to authenticated;
revoke all on public.su_members from anon;
drop trigger if exists trg_audit on public.su_members;
create trigger trg_audit after insert or delete or update on public.su_members for each row execute function fn_audit();

-- ── ⑤ บังคับรายชื่อผู้เบิก + Admin MAX/MIN ที่ policy เดิม ─────────────────────────────────────────
drop policy if exists su_bookings_insert on public.su_bookings;
create policy su_bookings_insert on public.su_bookings for insert to authenticated
  with check (has_perm('su:book') and su_can_write_cc(cost_center) and su_can_request(cost_center) and created_by = auth.uid());
drop policy if exists su_requests_insert on public.su_requests;
create policy su_requests_insert on public.su_requests for insert to authenticated
  with check (has_perm('su:book') and su_can_write_cc(cost_center) and su_can_request(cost_center) and created_by = auth.uid());

-- su_cc_items: client แก้ตรงได้แค่ MAX/MIN/dept_label (ยอดคงเหลือมี trigger su_stock_guard กันอยู่)
drop policy if exists su_cc_items_insert on public.su_cc_items;
drop policy if exists su_cc_items_update on public.su_cc_items;
create policy su_cc_items_insert on public.su_cc_items for insert to authenticated with check (su_can_minmax(cost_center));
create policy su_cc_items_update on public.su_cc_items for update to authenticated
  using (su_can_minmax(cost_center)) with check (su_can_minmax(cost_center));

-- ── ⑥ ส่งเซ็น: แทรกด่านผู้เบิกต่อจากด่านขอบเขต CC (แพตช์ตัวจริงบน DB · anchor ต้องเจอ 1 ครั้งพอดี) ──
do $patch$
declare d text; r record; anchor text; extra text;
begin
  for r in select * from (values
      ('su_submit_booking', 'bk', 'ใบจอง'),
      ('su_submit_request', 'rq', 'ใบขอเบิก')) v(fn, a, label)
  loop
    select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = r.fn;
    if d is null then raise exception 'ไม่พบฟังก์ชัน %', r.fn; end if;
    if position('su_can_request' in d) > 0 then continue; end if;              -- ลงไปแล้ว
    anchor := format($a$if not su_can_write_cc(%s.cost_center) then raise exception 'Cost Center %% อยู่นอกขอบเขตที่คุณแก้ได้', %s.cost_center; end if;$a$, r.a, r.a);
    if (length(d) - length(replace(d, anchor, ''))) / length(anchor) <> 1 then
      raise exception 'anchor ใน % ไม่ตรง 1 ครั้ง — หยุด (ฟังก์ชันถูกแก้ไปจากไฟล์ 20261204)', r.fn;
    end if;
    extra := format($b$
  if not su_can_request(%s.cost_center) then raise exception 'คุณไม่อยู่ในรายชื่อผู้เบิกของ CC %% — ให้ Admin ของ CC เพิ่มชื่อที่ Store Usage › Setting › ผู้เบิก', %s.cost_center; end if;$b$, r.a, r.a);
    d := replace(d, anchor, anchor || extra);
    execute d;
  end loop;
end $patch$;

-- ── ⑦ สิทธิ์ใหม่ su:setting ─────────────────────────────────────────────────────────────────────────
insert into permission_catalog (resource, action, label, group_name, sort)
select 'su', 'setting', 'Store Usage: Setting (แต่งตั้ง Admin ราย CC · รายชื่อผู้เบิก)', 'Logistic - Planning & Store (แผนงาน + ป้อนของเข้าไลน์)', 364
where not exists (select 1 from permission_catalog c where c.resource = 'su' and c.action = 'setting');
insert into role_permissions (role, permission_key, allowed)
select x.r::user_role, 'su:setting', true
from (values ('admin'), ('planner_store')) x(r)
where not exists (select 1 from role_permissions rp where rp.role = x.r::user_role and rp.permission_key = 'su:setting');

-- ── ⑧ รูปวัสดุ (อ่านสาธารณะ · เขียน su:store) ───────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('su-public', 'su-public', true, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'su_public_read') then
    create policy su_public_read on storage.objects for select using (bucket_id = 'su-public');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'su_public_write') then
    create policy su_public_write on storage.objects for insert to authenticated with check (bucket_id = 'su-public' and (select public.has_perm('su:store')));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'su_public_update') then
    create policy su_public_update on storage.objects for update to authenticated using (bucket_id = 'su-public' and (select public.has_perm('su:store')));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'su_public_delete') then
    create policy su_public_delete on storage.objects for delete to authenticated using (bucket_id = 'su-public' and (select public.has_perm('su:store')));
  end if;
end $$;

notify pgrst, 'reload schema';
