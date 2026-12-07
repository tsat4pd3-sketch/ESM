-- ══ 💡 Kaizen (act05) รอบ 2 · 2026-12-06 · loop smf01 · คำสั่ง user "จัดการเลย" (ทำของที่ค้างจากรอบแรก) ══════════════
-- project: MAIN (ewhdfqwfwofivojtsizn) · ต่อจาก 20261206c_act05_kaizen_main.sql
--   ① ขั้นหัวหน้างานตรวจ (ฟอร์มกระดาษ: พนักงาน → หัวหน้างาน → ผจก.ต้นสังกัด) — สถานะใหม่ `checked`
--      submitted (รอหัวหน้างานตรวจ) → checked (รอ ผจก.ประเมิน) → approved | rejected | returned
--      · หัวหน้างาน = act_kaizen:check (seed supervisor) + ชั้น ③ ส่วนงานของใบ · ตัดสินได้: ผ่าน → checked / ไม่เข้าหลักเกณฑ์ / ส่งกลับแก้
--      · ผจก. (act_kaizen:approve) ประเมินได้ทั้งใบที่ตรวจแล้ว และใบที่ยังไม่ผ่านหัวหน้างาน (หน่วยที่ไม่มีหัวหน้างาน ห้ามค้าง)
--      · ผู้ส่งแก้ด้านหน้าได้เฉพาะ submitted/returned (ตรวจแล้ว = ล็อก)
--   ② แจ้งเตือนในแอป 3 เรื่อง (คิวที่รอคนลงมือ = ปิดเสียงไม่ได้ · ผู้รับปรับที่ /notification-config)
--   ③ ใบพิมพ์ FM-QSM-039 ลงทะเบียน /doc-forms (`kaizen_form`)
-- ย้อนกลับ: revert โค้ดก่อน แล้ว
--   delete from public.notification_rules where event_key in ('kaizen_check', 'kaizen_review', 'kaizen_result');
--   delete from public.doc_forms where doc_key = 'kaizen_form';
--   delete from public.role_permissions where permission_key = 'act_kaizen:check'; delete from public.permission_catalog where resource = 'act_kaizen' and action = 'check';
--   (สถานะ checked → update ... set status = 'submitted' where status = 'checked' ก่อนคืน CHECK เดิม) · คอลัมน์ check_* ปล่อยไว้ได้ (nullable)

alter table public.act05_kaizen add column if not exists check_ok boolean;            -- หัวหน้างาน: เข้าหลักเกณฑ์?
alter table public.act05_kaizen add column if not exists check_note text;            -- เพราะ / ความเห็นหัวหน้างาน
alter table public.act05_kaizen add column if not exists checked_by uuid;
alter table public.act05_kaizen add column if not exists checked_by_name text;
alter table public.act05_kaizen add column if not exists checked_at timestamptz;

alter table public.act05_kaizen drop constraint if exists act05_kaizen_status_check;
alter table public.act05_kaizen add constraint act05_kaizen_status_check
  check (status in ('submitted', 'checked', 'returned', 'approved', 'rejected'));

insert into public.permission_catalog (resource, action, label, group_name, sort)
select 'act_kaizen', 'check', 'Kaizen: หัวหน้างานตรวจใบ Kaizen ของส่วนงานตัวเอง ก่อนส่ง ผจก.', 'คุณภาพ & วิศวกรรม', 798
 where not exists (select 1 from public.permission_catalog where resource = 'act_kaizen' and action = 'check');
insert into public.role_permissions (role, permission_key, allowed)
values ('supervisor', 'act_kaizen:check', true), ('manager', 'act_kaizen:check', true)
on conflict (role, permission_key) do nothing;

create or replace function public.act05_can_write(p_section text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_perm('act_kaizen:manage')
      or ((public.has_perm('act_kaizen:submit') or public.has_perm('act_kaizen:check') or public.has_perm('act_kaizen:approve'))
          and (public.app_all_units() or p_section = any (public.app_write_units())));
$$;
create or replace function public.act05_can_check(p_section text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.act05_can_eval(p_section)
      or (public.has_perm('act_kaizen:check')
          and (public.app_all_units() or p_section = any (public.app_write_units())));
$$;
revoke all on function public.act05_can_check(text) from public;
grant execute on function public.act05_can_check(text) to authenticated;

create or replace function public.act05_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_abbr text; v_seq int; v_eval boolean; v_check boolean;
  v_grade_changed boolean; v_review_changed boolean; v_check_changed boolean;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'submitted' then raise exception 'ใบ Kaizen ใหม่ต้องเริ่มที่ "รอหัวหน้างานตรวจ"'; end if;
    new.eligible := null; new.ineligible_reasons := null; new.implemented_on := null; new.eval_method := null;
    new.hours_saved := null; new.baht_saved := null; new.scores := null; new.score_total := null; new.grade := null;
    new.reward_baht := null; new.review_note := null; new.reviewed_by := null; new.reviewed_by_name := null;
    new.reviewed_at := null; new.reg_no := null;
    new.check_ok := null; new.check_note := null; new.checked_by := null; new.checked_by_name := null; new.checked_at := null;
    return new;
  end if;
  if auth.uid() is null then return new; end if;   -- service_role / SQL Editor
  v_eval := public.act05_can_eval(old.section) and public.act05_can_eval(new.section);
  v_check := public.act05_can_check(old.section) and public.act05_can_check(new.section);
  v_grade_changed := (new.eval_method, new.hours_saved, new.baht_saved, new.scores, new.score_total, new.grade, new.reward_baht, new.reg_no)
                     is distinct from (old.eval_method, old.hours_saved, old.baht_saved, old.scores, old.score_total, old.grade, old.reward_baht, old.reg_no);
  v_review_changed := v_grade_changed
                      or (new.eligible, new.ineligible_reasons, new.implemented_on, new.review_note)
                         is distinct from (old.eligible, old.ineligible_reasons, old.implemented_on, old.review_note);
  v_check_changed := (new.check_ok, new.check_note) is distinct from (old.check_ok, old.check_note);

  if old.status in ('approved', 'rejected') and not v_eval then
    raise exception 'ใบ Kaizen ที่ประเมินแล้ว แก้ได้เฉพาะ ผจก.ต้นสังกัด (act_kaizen:approve) หรือผู้ดูแล';
  end if;

  if not v_eval then
    if not v_check then
      -- ผู้ส่ง: แก้ได้แค่ด้านหน้า ตอนรอตรวจ/ส่งกลับ · ส่งกลับแก้แล้ว ⇒ ส่งใหม่ได้ (returned → submitted)
      if v_review_changed or v_check_changed then raise exception 'ช่องผลตรวจ/ผลประเมิน แก้ได้เฉพาะหัวหน้างาน/ผจก.ต้นสังกัด'; end if;
      if old.status not in ('submitted', 'returned') then raise exception 'ใบนี้หัวหน้างานตรวจแล้ว — แก้ไม่ได้ (ขอให้ส่งกลับก่อน)'; end if;
      if new.status is distinct from old.status and not (old.status = 'returned' and new.status = 'submitted') then
        raise exception 'เปลี่ยนสถานะใบ Kaizen ได้เฉพาะหัวหน้างาน/ผจก.ต้นสังกัด';
      end if;
      return new;
    end if;
    -- หัวหน้างาน: ตัดสินใบที่รอตรวจ (ผ่าน → checked · ไม่เข้าหลักเกณฑ์ · ส่งกลับ) · ห้ามแตะช่องเกรด
    if v_grade_changed then raise exception 'เกรด/รางวัล ให้ได้เฉพาะ ผจก.ต้นสังกัด (act_kaizen:approve)'; end if;
    if new.status = 'approved' then raise exception 'อนุมัติได้เฉพาะ ผจก.ต้นสังกัด (act_kaizen:approve)'; end if;
    if new.status is distinct from old.status
       and not (old.status = 'submitted' and new.status in ('checked', 'rejected', 'returned'))
       and not (old.status = 'returned' and new.status = 'submitted') then
      raise exception 'หัวหน้างานตัดสินได้เฉพาะใบที่รอตรวจ';
    end if;
    if old.status = 'checked' and (v_review_changed or v_check_changed) then raise exception 'ใบนี้ตรวจแล้ว รอ ผจก.ประเมิน'; end if;
  end if;

  if (v_check_changed or new.status is distinct from old.status) and new.status in ('checked', 'rejected', 'returned')
     and old.status = 'submitted' and not v_eval then
    new.checked_by := auth.uid();
    new.checked_by_name := coalesce(new.checked_by_name, (select full_name from public.profiles where id = auth.uid()));
    new.checked_at := now();
  end if;
  if new.status in ('approved', 'rejected', 'returned') and (new.status is distinct from old.status or v_review_changed) then
    new.reviewed_by := auth.uid();
    new.reviewed_by_name := coalesce(new.reviewed_by_name, (select full_name from public.profiles where id = auth.uid()));
    new.reviewed_at := now();
  end if;
  if new.status = 'approved' and new.reg_no is null then
    -- "ตัวอักษรย่อส่วน/ฝ่าย - ปี ค.ศ. - ลำดับที่" (ฟอร์มเดิม) · ลำดับ = สูงสุดของส่วนงาน+ปี + 1 (ห้าม count()+1)
    v_abbr := upper(regexp_replace(new.section, '[^A-Za-z0-9]', '', 'g'));
    if v_abbr = '' then v_abbr := 'KZ'; end if;
    perform pg_advisory_xact_lock(hashtext('act05_reg|' || v_abbr || '|' || new.year));
    select coalesce(max(nullif(split_part(reg_no, '-', 3), '')::int), 0) + 1 into v_seq
      from public.act05_kaizen
     where reg_no like v_abbr || '-' || right(new.year::text, 2) || '-%'
       and split_part(reg_no, '-', 3) ~ '^[0-9]+$';
    new.reg_no := v_abbr || '-' || right(new.year::text, 2) || '-' || lpad(v_seq::text, 3, '0');
  end if;
  return new;
end $$;

-- ② แจ้งเตือนในแอป (ยิงจาก useEditKaizen/KaizenModal/ReviewModal ผ่าน notifyEvent · ส่ง section ทุกครั้ง)
insert into public.notification_rules
  (event_key, label, category, is_enabled, sort_order, channel_ids, inapp_roles, inapp_sections, inapp_depts,
   inapp_match_section, link, inapp_cast, can_mute)
values
  ('kaizen_check',  '💡 Kaizen รอหัวหน้างานตรวจ', 'quality', true, 431, '{}', array['supervisor'], '{}', '{}', true,
   '/activity-kaizen?tab=edit&sec=kaizen', 'always', false),
  ('kaizen_review', '💡 Kaizen รอ ผจก.ต้นสังกัดประเมิน', 'quality', true, 432, '{}', array['manager'], '{}', '{}', true,
   '/activity-kaizen?tab=edit&sec=kaizen', 'always', false),
  ('kaizen_result', '💡 ผลพิจารณา Kaizen (อนุมัติ / ไม่เข้าหลักเกณฑ์ / ส่งกลับแก้)', 'quality', true, 433, '{}', array['leader'], '{}', '{}', true,
   '/activity-kaizen?tab=edit&sec=kaizen', 'fallback', true)   -- ผู้รับหลัก = คนกรอกใบ (extra_user_ids) · ไม่รู้ตัวคน = leader ส่วนงาน
on conflict (event_key) do nothing;

-- ③ ใบพิมพ์ (เลขฟอร์ม/Rev/Effective ตามใบกระดาษเดิม · doc_control แก้ได้ที่ /doc-forms)
insert into public.doc_forms (doc_key, title, form_code, rev, effective_date, used_route, sig_blocks, is_active)
select 'kaizen_form', 'แบบฟอร์ม Kaizen', 'FM-QSM-039', 'Rev.01', '09/04/2021', '/activity-kaizen',
       '["พนักงาน", "หัวหน้างาน", "ผจก.ต้นสังกัด", "คณะกรรมการ"]'::jsonb, true
 where not exists (select 1 from public.doc_forms where doc_key = 'kaizen_form');

notify pgrst, 'reload schema';
