-- 🔍 LPA = Daily Checker มาตรฐาน รอบ 2 (MAIN · ชื่อในจอ "MAIN" · ewhdfqwfwofivojtsizn · 2026-12-02)
--
-- user เคาะ 02/12: Leader ห้ามย้อน (กะปัจจุบันเท่านั้น) · SV/Manager/GM ย้อนได้ภายในรอบของตัวเอง ห้ามล่วงหน้า
--   · ผู้ตรวจสแกนบัตร (ชื่อ+ลายเซ็นจากทะเบียนพนักงานตามบัตร)
-- วัดก่อนลง (1,578 ใบ): Leader 1,271 — วันเดียวกัน 982 · ช้า 1-3 วัน 179 · เกิน 3 วัน 109
--                     Supervisor 305 — วันเดียวกัน 114 · ช้า 1-3 วัน 81 · เกิน 3 วัน 108 · Manager 2
--
-- ① auditor_code = รหัสบัตรผู้ตรวจ (additive · nullable — ใบเก่าไม่มี)
-- ② trigger: เขียน/แก้ได้เมื่อ (วัน, กะ) อยู่ในหน้าต่างของชั้นนั้น ตามเวลาไทย
--    ตรรกะต้องตรงกับ `lpaAuditGate()` (src/lib/lpaGate.js · มีเทส) + รอบจาก `lpaPeriodRange()`:
--      วันทำงาน = เวลาไทย − 8 ชม. · กะเช้า 08:00–19:59 · กะดึก 20:00–07:59
--      leader     : audit_date = วันนี้ AND shift = กะปัจจุบัน
--      supervisor : เดือนเดียวกับวันนี้ AND บล็อกสัปดาห์เดียวกัน (1-7/8-14/15-21/22+) AND ≤ วันนี้
--      manager    : เดือนเดียวกัน AND ≤ วันนี้ · gm : ไตรมาสเดียวกัน AND ≤ วันนี้
--    · UPDATE เช็คทั้งแถวเดิม (OLD) และค่าใหม่ (NEW) · `auth.uid() is null` (SQL Editor) = ผ่าน
--    · DELETE ไม่แตะ (สิทธิ์ลบคุมด้วย lpa:delete เดิม)

-- ① ─────────────────────────────────────────────────────────────────────────
alter table public.lpa_audits add column if not exists auditor_code text;
comment on column public.lpa_audits.auditor_code is 'รหัสบัตรพนักงานผู้ตรวจ (สแกน) — ตั้งแต่ 2026-12-02 · ใบเก่า = null';

-- ② ─────────────────────────────────────────────────────────────────────────
create or replace function public.lpa_audit_in_window(p_layer text, p_date date, p_shift text)
returns boolean
language sql
stable
set search_path = public
as $$
  with c as (
    select ((now() at time zone 'Asia/Bangkok') - interval '8 hours')::date as d,
           case when extract(hour from now() at time zone 'Asia/Bangkok') >= 8
                 and extract(hour from now() at time zone 'Asia/Bangkok') < 20 then 'day' else 'night' end as sh
  )
  select case p_layer
    when 'leader' then p_date = c.d and p_shift = c.sh
    when 'supervisor' then p_date <= c.d
      and date_trunc('month', p_date) = date_trunc('month', c.d)
      and least(4, ceil(extract(day from p_date) / 7.0)) = least(4, ceil(extract(day from c.d) / 7.0))
    when 'manager' then p_date <= c.d and date_trunc('month', p_date) = date_trunc('month', c.d)
    when 'gm' then p_date <= c.d and date_trunc('quarter', p_date) = date_trunc('quarter', c.d)
    else false
  end
  from c
$$;

create or replace function public.lpa_audits_period_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and not public.lpa_audit_in_window(old.layer, old.audit_date, old.shift) then
    raise exception 'ใบ LPA % (%) วันที่ % ปิดรับแล้ว — Leader แก้ได้เฉพาะกะปัจจุบัน · ชั้นอื่นแก้ได้ในรอบของตัวเอง',
      old.layer, old.shift, old.audit_date using errcode = 'P0001';
  end if;
  if not public.lpa_audit_in_window(new.layer, new.audit_date, new.shift) then
    raise exception 'ลง LPA ชั้น % วันที่ % (%) ไม่ได้ — Leader ลงได้เฉพาะกะปัจจุบัน · ชั้นอื่นย้อนได้ในรอบของตัวเอง ห้ามล่วงหน้า',
      new.layer, new.audit_date, new.shift using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_lpa_audits_period on public.lpa_audits;
create trigger trg_lpa_audits_period
  before insert or update on public.lpa_audits
  for each row execute function public.lpa_audits_period_guard();

-- ── เช็คผล ──
-- select column_name from information_schema.columns where table_name='lpa_audits' and column_name='auditor_code';
-- select tgname from pg_trigger where tgrelid='public.lpa_audits'::regclass and not tgisinternal;
--
-- ── ⏪ rollback (ย้อนได้ทั้งหมด · ไม่มีข้อมูลหาย) ──
-- drop trigger if exists trg_lpa_audits_period on public.lpa_audits;
-- drop function if exists public.lpa_audits_period_guard();
-- drop function if exists public.lpa_audit_in_window(text, date, text);
-- (auditor_code คงไว้ได้ — nullable ไม่กระทบใคร)
