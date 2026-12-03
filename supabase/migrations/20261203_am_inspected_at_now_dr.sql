-- ═══════════════════════════════════════════════════════════════════════════════════════
-- 🔧 AM: เวลาตรวจ = เวลาบันทึกจริง (Daily Checker มาตรฐาน รอบ 4 · คำสั่ง user 03/12 "กันด้วย")
-- project: DR (eyhclzkifitbhbljgoav · จอ Supabase "Product DB") · 2026-12-03
--
-- `inspections.inspected_at` ของเครื่องที่ client เขียน (role anon/authenticated):
--   · INSERT  : บังคับ = now() เสมอ (ห้ามลงย้อนหลัง/ล่วงหน้า) — วัดแล้วปัจจุบัน client ไม่ส่งค่านี้ (default now()) ⇒ พฤติกรรมไม่เปลี่ยน
--   · UPDATE  : ห้ามเปลี่ยน inspected_at (อนุมัติ/ตีกลับ/ส่งออก แก้คอลัมน์อื่นได้ตามเดิม)
--   · SQL Editor / service_role / migration (current_user อื่น) = ผ่าน
-- supabaseDR ไม่ authenticate (anon เสมอ) ⇒ แยกด้วย current_user ไม่ใช่ auth.uid()
--
-- ↩️ ROLLBACK (SQL Editor "Product DB"):
--   drop trigger if exists trg_inspections_inspected_at_now on public.inspections;
--   drop function if exists public.inspections_inspected_at_now();
-- ═══════════════════════════════════════════════════════════════════════════════════════
create or replace function public.inspections_inspected_at_now()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if tg_op = 'INSERT' then
    new.inspected_at := now();
  elsif new.inspected_at is distinct from old.inspected_at then
    raise exception 'แก้เวลาตรวจ AM ย้อนหลังไม่ได้ — เวลาตรวจ = เวลาบันทึกจริง' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_inspections_inspected_at_now on public.inspections;
create trigger trg_inspections_inspected_at_now
  before insert or update on public.inspections
  for each row execute function public.inspections_inspected_at_now();

-- ── เช็คผล ──
-- select tgname from pg_trigger where tgrelid = 'public.inspections'::regclass and not tgisinternal;
