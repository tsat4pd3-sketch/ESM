-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- 🗓️ ปฏิทินวันหยุด "รายไลน์" ทับปฏิทินบริษัท (2026-12-07 · loop smf01)
-- user 07/12: "ปฏิทินวันหยุด ซึ่งบางไลน์หยุดบางไลน์ ไม่หยุด จะต้องออกแบบให้ซัพพอร์ต"
-- user เคาะ 07/12: ทับรายไลน์ ใช้กับผลิต/OEE ก่อน · ตั้งที่ Smart Factory › Setting
--   · ค่าแรง OT / เช็คชื่อ / แผนงานอื่น ยังใช้ `company_calendar` เหมือนเดิม (ตารางนี้ไม่แตะ company_calendar)
-- ความหมาย: 1 แถว = "ไลน์นี้ วันนี้ ต่างจากปฏิทินบริษัท"
--   day_type = 'off'     → ไลน์นี้หยุด ทั้งที่บริษัททำงาน
--   day_type = 'working' → ไลน์นี้เดิน ทั้งที่บริษัทหยุด
--   ไม่มีแถว = ตามปฏิทินบริษัท · ไลน์ลูกไม่มีแถว = ตามไลน์แม่ (ตัดสินที่ src/utils/lineCalendar.js ที่เดียว)
-- สิทธิ์เขียน = act_smf:manage (คีย์เดียวกับปุ่มบนจอ Smart Factory › Setting · มีใน permission_catalog แล้ว)
-- ตรวจผล:
--   select count(*) from pg_policies where tablename = 'line_calendar';                                                              -- 2
--   select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
--     where grantee = 'authenticated' and table_name = 'line_calendar';                                                              -- DELETE,INSERT,SELECT,UPDATE
--   select tgname from pg_trigger where tgrelid = 'public.line_calendar'::regclass and not tgisinternal order by 1;                    -- trg_audit, trg_set_updated_at
-- ย้อนกลับ (revert โค้ดก่อน): drop table if exists public.line_calendar;

create table if not exists public.line_calendar (
  id              uuid primary key default gen_random_uuid(),
  line_id         integer not null references public.production_lines(id) on delete cascade,
  work_date       date not null,
  day_type        text not null check (day_type in ('off', 'working')),
  note            text check (note is null or char_length(note) <= 200),
  updated_at      timestamptz not null default now(),
  updated_by      uuid default auth.uid(),
  updated_by_name text,
  unique (line_id, work_date)
);
create index if not exists line_calendar_date_idx on public.line_calendar (work_date);

do $$
declare t text := 'line_calendar';
begin
  execute format('alter table public.%I enable row level security', t);
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_select') then
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_select', t);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_write') then
    execute format('create policy %I on public.%I for all to authenticated using ((select public.has_perm(''act_smf:manage''))) with check ((select public.has_perm(''act_smf:manage'')))', t || '_write', t);
  end if;
  execute format('revoke all on public.%I from anon', t);
  execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  execute format('grant all on public.%I to service_role', t);
  if not exists (select 1 from pg_trigger where tgrelid = ('public.' || t)::regclass and tgname = 'trg_audit') then
    execute format('create trigger trg_audit after insert or update or delete on public.%I for each row execute function public.fn_audit()', t);
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = ('public.' || t)::regclass and tgname = 'trg_set_updated_at') then
    execute format('create trigger trg_set_updated_at before update on public.%I for each row execute function public.fn_set_updated_at()', t);
  end if;
end $$;
