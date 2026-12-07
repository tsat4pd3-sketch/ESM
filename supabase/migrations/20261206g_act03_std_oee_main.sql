-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- 📈 Smart Factory: จอ Std OEE (แบบ OEE 800Ton) + Setting › Layout + โครงการ Energy (2026-12-06 · loop smf01)
-- user 06/12: "Dashboard จะเป็น Layout โรงงาน คลิกเข้าไปจะเป็น OEE · กิจกรรมจะมี Smart : OEE, Energy, Vision
--             · หน้า Setting : Layout ซึ่งจะเพิ่มจุดสัญลักษณ์ OEE, Energy, Vision · เชื่อมต่อจาก PLC ผ่าน Node-RED, HTTP
--             · อยากสร้างหน้าที่เป็น Std OEE ก่อน (ใกล้เคียง OEE 800Ton เดิม)"
-- user เคาะ 06/12: ข้อมูลจากรายงานผลิตก่อน (PLC มาทีหลัง จอไม่เปลี่ยน) · อัปรูปไลน์ + ปักจุดเครื่องจาก Setting ·
--                  เพิ่มโครงการ Energy ปี 2026 · ย้ายการวางหมุดไป Setting › Layout
-- 1) act03_site + line_image (URL รูปไลน์ใน bucket act-public/smf/line/…) + smed_target_min (เป้านาทีเปลี่ยนแม่พิมพ์ · ว่าง = ไม่มีเป้า)
-- 2) act03_site_point = จุดเครื่องบนรูปไลน์ (Press/Robot) · machine_no = เลขเครื่องในทะเบียน DR machines (จับคู่ด้วยข้อความ ไม่ผูก FK — คนละ project)
--    x/y = % ของรูปไลน์ · สถานะไฟมาจาก downtime ที่ยังเปิด (ตอนนี้) / PLC (ทีหลัง) — ไม่เก็บสถานะในตารางนี้
-- 3) โครงการ Smart Energy ปี 2026 (code energy)
-- 4) storage act-public: เขียนใต้ smf/ ได้ด้วยสิทธิ์ act_smf:manage (เดิมเขียนได้เฉพาะ act_5s:manage ทั้ง bucket)
-- ตรวจผล:
--   select column_name from information_schema.columns where table_name = 'act03_site' and column_name in ('line_image','smed_target_min');   -- 2
--   select count(*) from pg_policies where tablename = 'act03_site_point';                                                                  -- 2
--   select table_name, string_agg(privilege_type, ',') from information_schema.role_table_grants where grantee = 'authenticated' and table_name = 'act03_site_point' group by 1;
--   select year, code, name from act03_project where code = 'energy';                                                                          -- 2026 energy Smart Energy
--   select policyname from pg_policies where schemaname = 'storage' and policyname like 'act_public_smf%';                                     -- 3
-- ย้อนกลับ (revert โค้ดก่อน):
--   drop table if exists public.act03_site_point;
--   alter table public.act03_site drop column if exists line_image, drop column if exists smed_target_min;
--   delete from public.act03_project where year = 2026 and code = 'energy';
--   drop policy if exists act_public_smf_write on storage.objects; drop policy if exists act_public_smf_update on storage.objects; drop policy if exists act_public_smf_delete on storage.objects;

alter table public.act03_site add column if not exists line_image text;
alter table public.act03_site add column if not exists smed_target_min numeric;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'act03_site_smed_target_chk') then
    alter table public.act03_site add constraint act03_site_smed_target_chk check (smed_target_min is null or (smed_target_min > 0 and smed_target_min <= 1440));
  end if;
end $$;

create table if not exists public.act03_site_point (
  act_point       uuid primary key default gen_random_uuid(),
  act_site        uuid not null references public.act03_site(act_site) on delete cascade,
  machine_no      text not null check (char_length(btrim(machine_no)) between 1 and 200),
  label           text check (label is null or char_length(label) <= 40),
  kind            text not null default 'press' check (kind in ('press', 'robot', 'other')),
  x               numeric(6,3) not null check (x >= 0 and x <= 100),
  y               numeric(6,3) not null check (y >= 0 and y <= 100),
  sort_no         int  not null default 1,
  updated_at      timestamptz not null default now(),
  updated_by      uuid default auth.uid(),
  updated_by_name text,
  unique (act_site, machine_no)
);

do $$
declare t text := 'act03_site_point';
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

insert into public.act03_project (year, code, name, sort_no, target_name, unit, team_type, target_type, target_count, updated_by_name)
values (2026, 'energy', 'Smart Energy', 4, 'Energy', 'kWh', 'team', 'plan', null, 'เพิ่มโครงการ Energy (06/12)')
on conflict (year, code) do nothing;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'act_public_smf_write') then
    create policy act_public_smf_write on storage.objects for insert to authenticated
      with check (bucket_id = 'act-public' and name like 'smf/%' and (select public.has_perm('act_smf:manage')));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'act_public_smf_update') then
    create policy act_public_smf_update on storage.objects for update to authenticated
      using (bucket_id = 'act-public' and name like 'smf/%' and (select public.has_perm('act_smf:manage')));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'act_public_smf_delete') then
    create policy act_public_smf_delete on storage.objects for delete to authenticated
      using (bucket_id = 'act-public' and name like 'smf/%' and (select public.has_perm('act_smf:manage')));
  end if;
end $$;

notify pgrst, 'reload schema';
