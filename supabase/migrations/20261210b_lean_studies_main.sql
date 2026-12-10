-- ✅ apply แล้ว 2026-12-10 (MAIN · ผ่าน MCP · ตรวจกลับ: policy 4 · trigger 2 · GRANT ครบ)
-- ══ 🧰 งานศึกษา Lean (Lean › VSM › เครื่องมือ Lean) · 2026-12-10 · loop หลัก ═══════════════════════════════════
-- project: MAIN — ชื่อในจอ Supabase "MAIN" (ewhdfqwfwofivojtsizn)
-- คำสั่ง user 10/12: "ย้ายหน้า VSM เข้าไปอยู่ใน activity lean · ดู excel LEANTOOLS ทุกชีท แล้วสร้างเครื่องมือ lean tools ใน sub menu ของ vsm"
--   + เลือก "บันทึกลงฐานข้อมูล" — 1 งานศึกษา = 1 แถว · ตัวเลขดิบ (job/demand/จับเวลา/OEE ต่อ process) เก็บใน `data` jsonb
--   · ผลคำนวณ (Takt/Line balance/Yamazumi/…) **ไม่เก็บ** — คิดสดจาก `data` ผ่าน src/lib/leanTools.js ที่เดียว
-- สิทธิ์: อ่าน = ผู้ใช้ที่ login · เขียน = has_perm('vsm:manage') (คีย์เดียวกับปุ่มบนจอ · มีใน permission_catalog แล้ว ไม่ seed ใหม่)
-- ย้อนกลับ: drop table public.lean_studies;   (ตารางใหม่ ไม่มีใครพึ่ง)

create table if not exists public.lean_studies (
  id              uuid primary key default gen_random_uuid(),
  title           text not null check (char_length(title) between 1 and 120),
  mat_no          text,                                   -- FG ที่ศึกษา (ไม่ผูก FK — Product Master อยู่ DR)
  part_no         text,
  line_name       text,
  data            jsonb not null default '{}'::jsonb,
  created_by      uuid default auth.uid(),
  created_by_name text,
  updated_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists lean_studies_updated_idx on public.lean_studies (updated_at desc);
create index if not exists lean_studies_mat_idx on public.lean_studies (mat_no);

alter table public.lean_studies enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'lean_studies' and policyname = 'lean_studies_select') then
    create policy lean_studies_select on public.lean_studies for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'lean_studies' and policyname = 'lean_studies_insert') then
    create policy lean_studies_insert on public.lean_studies for insert to authenticated with check ((select public.has_perm('vsm:manage')));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'lean_studies' and policyname = 'lean_studies_update') then
    create policy lean_studies_update on public.lean_studies for update to authenticated using ((select public.has_perm('vsm:manage'))) with check ((select public.has_perm('vsm:manage')));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'lean_studies' and policyname = 'lean_studies_delete') then
    create policy lean_studies_delete on public.lean_studies for delete to authenticated using ((select public.has_perm('vsm:manage')));
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.lean_studies'::regclass and tgname = 'trg_audit') then
    create trigger trg_audit after insert or update or delete on public.lean_studies for each row execute function public.fn_audit();
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.lean_studies'::regclass and tgname = 'trg_set_updated_at') then
    create trigger trg_set_updated_at before update on public.lean_studies for each row execute function public.fn_set_updated_at();
  end if;
end $$;
grant select, insert, update, delete on public.lean_studies to authenticated;
grant all on public.lean_studies to service_role;

notify pgrst, 'reload schema';
