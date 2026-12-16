-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 🌐 คำแปลเสริม (ชั้นบนของ src/i18n/en.js) — Main project `ewhdfqwfwofivojtsizn` (จอ Supabase "MAIN")
-- 2026-12-16 · user: "แปลคำ → ลงไฟล์ให้เลย" (เดิม AI แปลแล้วต้องคัดลอกไปวางในโค้ดเอง)
--
-- จอ /ai-assist แท็บแปลคำ: คนตรวจคำแปลแล้วกด "บันทึก" → แถวลงตารางนี้ → ทุกเครื่องที่เปิดโหมด EN
--   โหลดตารางนี้ต่อจาก en.js ทันที (ไม่ต้อง deploy) · `src/utils/i18n.js` loadEn()
--   🔴 ชั้นนี้ "เติมคำที่ขาด" เท่านั้น — คีย์ที่มีใน en.js แล้ว en.js ชนะ (คำแปลในโค้ดผ่านคนตรวจมาแล้ว)
--   · ย้ายลงไฟล์ถาวรเป็นระยะ = ปุ่ม "คัดลอกคำแปลเสริมทั้งหมดเป็นโค้ด en.js" ที่ /ai-assist แล้วลบแถวที่ย้ายแล้ว
-- อ่าน: anon + authenticated (ป้ายหน้าจอ ไม่ใช่ข้อมูลลับ · หน้า login ก็ใช้) · เขียน: `ai:assist`
--
-- ROLLBACK (ย้อนโค้ดก่อน แล้วค่อยรัน): drop table if exists public.i18n_overrides;
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

create table if not exists public.i18n_overrides (
  th              text primary key check (btrim(th) <> '' and length(th) <= 300),
  en              text not null check (btrim(en) <> '' and length(en) <= 600),
  source          text not null default 'ai' check (source in ('ai', 'manual')),
  created_by      uuid default auth.uid(),
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.i18n_overrides enable row level security;
drop policy if exists i18n_overrides_select on public.i18n_overrides;
drop policy if exists i18n_overrides_insert on public.i18n_overrides;
drop policy if exists i18n_overrides_update on public.i18n_overrides;
drop policy if exists i18n_overrides_delete on public.i18n_overrides;
create policy i18n_overrides_select on public.i18n_overrides for select to anon, authenticated using (true);
create policy i18n_overrides_insert on public.i18n_overrides for insert to authenticated with check ((select has_perm('ai:assist')));
create policy i18n_overrides_update on public.i18n_overrides for update to authenticated
  using ((select has_perm('ai:assist'))) with check ((select has_perm('ai:assist')));
create policy i18n_overrides_delete on public.i18n_overrides for delete to authenticated using ((select has_perm('ai:assist')));

revoke all on public.i18n_overrides from anon, authenticated;
grant select on public.i18n_overrides to anon;
grant select, insert, update, delete on public.i18n_overrides to authenticated;

-- updated_at + audit (กฎ traceability)
do $$
begin
  if exists (select 1 from pg_proc where proname = 'fn_set_updated_at') then
    drop trigger if exists trg_set_updated_at on public.i18n_overrides;
    create trigger trg_set_updated_at before update on public.i18n_overrides for each row execute function public.fn_set_updated_at();
  end if;
  if exists (select 1 from pg_proc where proname = 'fn_audit') then
    drop trigger if exists trg_audit on public.i18n_overrides;
    create trigger trg_audit after insert or update or delete on public.i18n_overrides for each row execute function public.fn_audit();
  end if;
end $$;

-- ตรวจหลังลง:
-- select count(*) from pg_policies where tablename = 'i18n_overrides';   -- 4
-- select grantee, string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
--   where table_name = 'i18n_overrides' and grantee in ('anon','authenticated') group by grantee;
--   -- anon: SELECT · authenticated: DELETE,INSERT,SELECT,UPDATE
