-- ══ 📅 แผนตรวจรายสัปดาห์ (สัปดาห์ไหนตรวจหัวข้อย่อยอะไร) + ทะเบียนเอกสารไฟล์ Excel แบบตรวจ/ทีม · 2026-12-26 ══
-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ── ต้องลงหลัง 20261226_chk_central_audit_main.sql และก่อนโค้ดขึ้นระบบ
-- คำสั่ง user 26/12: "Safety 6 Hazard ตามหัวข้อว่าสัปดาห์นั้นจะตรวจเรื่องอะไร · Lean จะเป็นหัวข้อ 8 Waste"
--   · 1 สัปดาห์ (จันทร์ถึงอาทิตย์) = 1 หัวข้อ · year = ปีของแบบตรวจ (สัปดาห์คาบเกี่ยวปีใหม่มีได้ทั้ง 2 ปี)
-- ตรวจ: select count(*) from public.chk_plan;  select doc_key from public.doc_forms where doc_key in ('xlsx_chk_form', 'xlsx_act_team');   -- 2
-- ย้อนกลับ: drop table public.chk_plan; delete from public.doc_forms where doc_key in ('xlsx_chk_form', 'xlsx_act_team');
create table if not exists public.chk_plan (
  activity        text not null references public.act_activity (code) on update cascade,
  year            int  not null check (year between 2000 and 2100),
  week_start      date not null check (extract(isodow from week_start) = 1),
  chk_topic       uuid not null references public.chk_topic (chk_topic) on delete cascade,   -- ลบหัวข้อ = สัปดาห์นั้นว่าง
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  updated_by_name text,
  primary key (activity, year, week_start),
  check (year in (extract(year from week_start)::int, extract(year from week_start + 6)::int))
);
create index if not exists chk_plan_topic_idx on public.chk_plan (chk_topic);

alter table public.chk_plan enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'chk_plan' and policyname = 'chk_plan_select') then
    create policy chk_plan_select on public.chk_plan for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'chk_plan' and policyname = 'chk_plan_write') then
    create policy chk_plan_write on public.chk_plan for all to authenticated
      using (public.chk_can_manage(activity, year))
      with check (public.chk_can_manage(activity, year)
        and exists (select 1 from public.chk_topic t where t.chk_topic = chk_plan.chk_topic and t.activity = chk_plan.activity and t.year = chk_plan.year));
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.chk_plan'::regclass and tgname = 'trg_audit') then
    create trigger trg_audit after insert or update or delete on public.chk_plan for each row execute function public.fn_audit();
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.chk_plan'::regclass and tgname = 'trg_set_updated_at') then
    create trigger trg_set_updated_at before update on public.chk_plan for each row execute function public.fn_set_updated_at();
  end if;
end $$;
revoke all on public.chk_plan from anon, authenticated;
grant select, insert, update, delete on public.chk_plan to authenticated;
grant all on public.chk_plan to service_role;

insert into public.doc_forms (doc_key, title, used_route, is_active)
select v.k, v.t, '/activity-safety', true
  from (values ('xlsx_chk_form', 'แบบตรวจประเมินของกิจกรรม (Excel)'),
               ('xlsx_act_team', 'ทีมกิจกรรม (Excel)')) v(k, t)
 where not exists (select 1 from public.doc_forms d where d.doc_key = v.k);

notify pgrst, 'reload schema';
-- ✅ ลงฐานจริงแล้ว 2026-12-26 18:17 (user ตอบ "จัดการ")
