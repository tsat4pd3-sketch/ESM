-- 🛠️ TPM — ผลตรวจรับรอง "ขั้น AM" รายเครื่อง (Jishu Hozen 7 ขั้น)
-- Project: DR ("Product DB" · eyhclzkifitbhbljgoav) · 2026-12-09 · คำสั่ง user "ทำที่เก็บข้อมูลเลย" (ขั้น AM 3/7)
-- 📄 docs/modules/tpm.md §ขั้น AM · กฎ "เครื่องนี้อยู่ขั้นไหน" ตัดสินที่ src/utils/tpmPillars.js amStepOf() ที่เดียว
--
-- 1 แถว = 1 ครั้งที่กรรมการ TPM ตรวจรับรองขั้นของเครื่อง (ผ่าน/ไม่ผ่าน) — ฐานเก็บ "ข้อเท็จจริง" ไม่เก็บ "ขั้นปัจจุบัน"
--   ⇒ ขั้นปัจจุบัน = ขั้นสูงสุดที่ผ่านต่อเนื่องจากขั้น 1 (คิดสดในจอ) · ตรวจไม่ผ่าน = ประวัติ ไม่ลดขั้น
-- 🔴 DR = anon เสมอ (กฎเหล็ก supabaseDR) ⇒ RLS เปิด anon แบบตาราง tpm_* เดิม · สิทธิ์จริง = can('tpm','am_audit') ฝั่งจอ (known gap)
-- 🔴 ไม่มี DELETE ให้ client — บันทึกผิด = "ยกเลิก" พร้อมเหตุผล (CHECK)
-- additive ล้วน · ย้อน: ท้ายไฟล์

create table if not exists public.tpm_am_steps (
  id              uuid primary key default gen_random_uuid(),
  machine_id      uuid references public.machines(id) on delete set null,
  machine_no      text not null,                 -- สำเนาตอนตรวจ (ทะเบียนเปลี่ยน/ลบ ก็ยังอ่านประวัติออก)
  line_name       text,
  step            smallint not null check (step between 1 and 7),
  result          text not null check (result in ('pass', 'fail')),
  audited_on      date not null,
  auditor_name    text,
  note            text,
  cancelled_at    timestamptz,
  cancel_reason   text,
  updated_by_name text,
  updated_by_uid  uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- ไม่ผ่านต้องบอกว่าขาดอะไร (ไม่งั้นทีมไม่รู้ต้องแก้อะไรก่อนตรวจใหม่) · ยกเลิกต้องมีเหตุผล
  constraint tpm_am_steps_fail_note check (result <> 'fail' or length(btrim(coalesce(note, ''))) >= 5),
  constraint tpm_am_steps_cancel_reason check (cancelled_at is null or length(btrim(coalesce(cancel_reason, ''))) >= 5)
);
create index if not exists tpm_am_steps_machine_idx on public.tpm_am_steps (machine_id, step);
create index if not exists tpm_am_steps_date_idx on public.tpm_am_steps (audited_on desc);

drop trigger if exists trg_tpm_am_steps_touch on public.tpm_am_steps;
create trigger trg_tpm_am_steps_touch before update on public.tpm_am_steps
  for each row execute function public.fn_tpm_touch();   -- มีแล้วจาก 20261127_tpm_criticality_ftag_dr

alter table public.tpm_am_steps enable row level security;
drop policy if exists tpm_am_steps_sel on public.tpm_am_steps;
drop policy if exists tpm_am_steps_ins on public.tpm_am_steps;
drop policy if exists tpm_am_steps_upd on public.tpm_am_steps;
create policy tpm_am_steps_sel on public.tpm_am_steps for select to anon, authenticated using (true);
create policy tpm_am_steps_ins on public.tpm_am_steps for insert to anon, authenticated with check (true);
create policy tpm_am_steps_upd on public.tpm_am_steps for update to anon, authenticated using (true) with check (true);
revoke all on public.tpm_am_steps from anon, authenticated;
grant select, insert, update on public.tpm_am_steps to anon, authenticated;

do $$ begin
  if exists (select 1 from pg_proc where proname = 'fn_audit') then
    drop trigger if exists trg_audit on public.tpm_am_steps;
    create trigger trg_audit after insert or update or delete on public.tpm_am_steps
      for each row execute function public.fn_audit();
  end if;
end $$;

comment on table public.tpm_am_steps is 'TPM ผลตรวจรับรองขั้น AM (1–7) รายเครื่อง · ขั้นปัจจุบันคิดสดที่ src/utils/tpmPillars.js amStepOf() · ไม่มี delete (ยกเลิก + เหตุผล)';

-- ตรวจ:
--   select has_table_privilege('anon','public.tpm_am_steps','delete');   -- false
--   select count(*) from pg_policies where tablename = 'tpm_am_steps';  -- 3
--
-- ย้อน (โค้ดต้อง revert ก่อน · มีข้อมูลแล้วให้ย้าย archive แทน drop):
--   create schema if not exists archive;
--   alter table public.tpm_am_steps set schema archive;
