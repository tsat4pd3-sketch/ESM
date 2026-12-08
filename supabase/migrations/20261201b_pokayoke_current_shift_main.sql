-- 🛡️ Poka-Yoke = ต้นแบบมาตรฐาน Daily Checker (MAIN · ชื่อในจอ "MAIN" · ewhdfqwfwofivojtsizn · 2026-12-01)
--
-- user เคาะ 01/12: *"ห้ามย้อนวันเลย"* (กันทั้งจอ + ฐานข้อมูล) · *"ผู้ตรวจสแกนบัตรพนักงาน"*
-- วัดก่อนลง: ผล 2,069 แถว — ลงในวันเดียวกัน 1,674 · ช้า 1 วัน 199 · 2-3 วัน 147 · เกิน 3 วัน 49
--   ⇒ หลังลง ผลที่เคยลงช้าแบบนี้จะกลายเป็น "ขาด" ในตารางรายเดือนแทน (ตั้งใจ — user เลือกเอง)
--
-- ① checker_code = รหัสบัตรผู้ตรวจ (คนตรวจจริง · บัญชีกลาง PDA บอกไม่ได้ว่าใครตรวจ) — additive · nullable (แถวเก่าไม่มี)
-- ② trigger: เขียน/แก้ได้เฉพาะ "วันทำงาน + กะปัจจุบัน" ตามเวลาไทย
--    ตรรกะต้องตรงกับ `pokayokeShiftGate()` (src/lib/pokayokeMonthly.js · มีเทส):
--      วันทำงาน = เวลาไทย − 8 ชม. · กะเช้า 08:00–19:59 · กะดึก 20:00–07:59
--    · UPDATE เช็คทั้งแถวเดิม (OLD) และค่าใหม่ (NEW) — กันทั้งแก้ผลเก่า และย้ายแถวไปวันอื่น
--    · `auth.uid() is null` (SQL Editor / service role) = ผ่าน — ทางแก้ข้อมูลของ admin (แบบเดียวกับ protect_profile_role)
-- ③ ทะเบียนเอกสาร Excel รายเดือน (form_code ว่างโดยตั้งใจ — doc_control ตั้งที่ /doc-forms)

-- ① ─────────────────────────────────────────────────────────────────────────
alter table public.pokayoke_checks add column if not exists checker_code text;
comment on column public.pokayoke_checks.checker_code is 'รหัสบัตรพนักงานผู้ตรวจ (สแกน) — ตั้งแต่ 2026-12-01 · แถวเก่า = null';

-- ② ─────────────────────────────────────────────────────────────────────────
create or replace function public.pokayoke_checks_current_shift()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_now   timestamp := now() at time zone 'Asia/Bangkok';
  v_date  date      := (v_now - interval '8 hours')::date;
  v_shift text      := case when extract(hour from v_now) >= 8 and extract(hour from v_now) < 20 then 'day' else 'night' end;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and (old.check_date <> v_date or old.shift <> v_shift) then
    raise exception 'ลงผล Poka-Yoke ได้เฉพาะกะปัจจุบัน (% %) — ผลของ % % ปิดรับแล้ว แก้ย้อนหลังไม่ได้',
      v_date, v_shift, old.check_date, old.shift using errcode = 'P0001';
  end if;
  if new.check_date <> v_date or new.shift <> v_shift then
    raise exception 'ลงผล Poka-Yoke ได้เฉพาะกะปัจจุบัน (% %) — ห้ามลงย้อนหลัง/ล่วงหน้า (% %)',
      v_date, v_shift, new.check_date, new.shift using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_pokayoke_checks_current_shift on public.pokayoke_checks;
create trigger trg_pokayoke_checks_current_shift
  before insert or update on public.pokayoke_checks
  for each row execute function public.pokayoke_checks_current_shift();

-- ③ ─────────────────────────────────────────────────────────────────────────
insert into public.doc_forms (doc_key, title, form_code, layout_locked, paper_basis, paper_unit)
select 'xlsx_pokayoke_monthly', 'รายงาน Poka-Yoke รายเดือน (Excel)', null, true, 'month', 'อุปกรณ์ × กะ'
where not exists (select 1 from public.doc_forms where doc_key = 'xlsx_pokayoke_monthly');

-- ── เช็คผล ──
-- select column_name from information_schema.columns where table_name='pokayoke_checks' and column_name='checker_code';
-- select tgname from pg_trigger where tgrelid='public.pokayoke_checks'::regclass and not tgisinternal;
-- select doc_key, title from doc_forms where doc_key='xlsx_pokayoke_monthly';
--
-- ── ⏪ rollback (ย้อนได้ทั้งหมด · ไม่มีข้อมูลหาย) ──
-- drop trigger if exists trg_pokayoke_checks_current_shift on public.pokayoke_checks;
-- drop function if exists public.pokayoke_checks_current_shift();
-- delete from public.doc_forms where doc_key = 'xlsx_pokayoke_monthly';
-- (คอลัมน์ checker_code คงไว้ได้ — nullable ไม่กระทบใคร · ถ้าจะลบ: alter table public.pokayoke_checks drop column checker_code;)
