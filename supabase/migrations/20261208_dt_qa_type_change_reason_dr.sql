-- ══ 🔒 ดาวไทม์ "รอ QA ปล่อย" — เปลี่ยนประเภทออกต้องมีเหตุผล ══  2026-12-08
-- Project: DR (ชื่อในจอ Supabase = "Product DB" · eyhclzkifitbhbljgoav)
-- คำตัดสิน user 08/12 (ข้อ 3 แบบ ข): แถวที่รอ QA ปล่อย **เปลี่ยนประเภทเป็นประเภทที่ไม่ต้องรอ QA ได้**
--   (เผื่อเลือกประเภทผิด) **แต่ต้องพิมพ์เหตุผล · ระบบเก็บไว้ · แจ้ง QA**
--   เดิม (เฟส 3) เปลี่ยนประเภทออกแล้วปิดได้เงียบๆ = ช่องเลี่ยงไม่ต้องรอ QA
--
-- คอลัมน์ใหม่ (nullable · แถวเดิม = null = ไม่มีประวัติเปลี่ยน · ไม่ backfill):
--   qa_type_change_note  เหตุผลที่เปลี่ยนประเภทออกจาก "รอ QA ปล่อย" (client ส่ง · บังคับ)
--   qa_type_change_by    ชื่อคนเปลี่ยน (client ส่ง)
--   qa_type_change_from  ประเภทเดิม (trigger stamp)
--   qa_type_change_at    เวลาเปลี่ยน (trigger stamp)
--
-- trigger `fn_dt_qa_hold` (เขียนทับทั้งตัว — ส่วนเดิมจาก 20261207b ไม่เปลี่ยน):
--   · UPDATE เปลี่ยนประเภท จากแถว hold ที่ยังไม่ปล่อย → ประเภทที่ไม่ใช่ hold
--     ⇒ ต้องมี note ใหม่ (ไม่ว่าง · ไม่ใช่ข้อความเดิมของแถว) ไม่งั้น raise 'DT_QA_TYPE_CHANGE'
--     ⇒ stamp from/at เอง
--   · UPDATE อื่นทุกแบบ ⇒ คงค่า 4 ช่องนี้ตามเดิม (client ปลอม/ลบประวัติไม่ได้)
--   · INSERT ⇒ ล้าง 4 ช่อง
-- เจ้าของกฎฝั่งจอ: src/utils/dtQaPolicy.js `qaTypeChangeNeedsReason()` (ตรงกับเงื่อนไขนี้)
-- ผลกับของเดิม ณ วันลง: นับประเภทที่ตั้ง hold ก่อนลง (ดูคิวรีตรวจผลท้ายไฟล์) · แถวอื่นไม่กระทบ
-- RLS/GRANT: ตารางเดิม ไม่ต้องเพิ่ม
--
-- ย้อนกลับ (revert โค้ดก่อน แล้วค่อยรัน):
--   รันนิยาม fn_dt_qa_hold() จาก 20261207b_dt_qa_release_dr.sql อีกครั้ง แล้ว
--   alter table public.downtime_logs drop column if exists qa_type_change_note, drop column if exists qa_type_change_by,
--     drop column if exists qa_type_change_from, drop column if exists qa_type_change_at;

alter table public.downtime_logs
  add column if not exists qa_type_change_note text,
  add column if not exists qa_type_change_by   text,
  add column if not exists qa_type_change_from uuid,
  add column if not exists qa_type_change_at   timestamptz;

create or replace function public.fn_dt_qa_hold()
returns trigger language plpgsql as $$
declare
  p record;
begin
  if tg_op = 'INSERT' then
    if new.carried_from_id is not null then
      select qa_policy_snap, qa_release_at, qa_release_by, qa_release_uid, qa_release_note, qa_release_kind
        into p from public.downtime_logs where id = new.carried_from_id;
      new.qa_policy_snap  := coalesce(p.qa_policy_snap,
        (select qa_policy from public.dr_downtime_types where id = new.downtime_type_id));
      new.qa_release_at   := p.qa_release_at;
      new.qa_release_by   := p.qa_release_by;
      new.qa_release_uid  := p.qa_release_uid;
      new.qa_release_note := p.qa_release_note;
      new.qa_release_kind := p.qa_release_kind;
    else
      new.qa_policy_snap  := (select qa_policy from public.dr_downtime_types where id = new.downtime_type_id);
      new.qa_release_at   := null; new.qa_release_by := null; new.qa_release_uid := null;
      new.qa_release_note := null; new.qa_release_kind := null;
    end if;
    new.qa_type_change_note := null; new.qa_type_change_by := null;
    new.qa_type_change_from := null; new.qa_type_change_at := null;
    return new;
  end if;

  -- UPDATE
  if new.downtime_type_id is distinct from old.downtime_type_id then
    new.qa_policy_snap := (select qa_policy from public.dr_downtime_types where id = new.downtime_type_id);
  else
    new.qa_policy_snap := old.qa_policy_snap;
  end if;

  -- 🔒 เปลี่ยนประเภทออกจาก "รอ QA ปล่อย" (ยังไม่ปล่อย) = ต้องมีเหตุผลใหม่ (08/12)
  if old.qa_policy_snap = 'hold' and old.qa_release_at is null
     and new.downtime_type_id is distinct from old.downtime_type_id
     and coalesce(new.qa_policy_snap, '') <> 'hold' then
    if nullif(btrim(coalesce(new.qa_type_change_note, '')), '') is null
       or new.qa_type_change_note is not distinct from old.qa_type_change_note then
      raise exception 'DT_QA_TYPE_CHANGE: เปลี่ยนประเภทของรายการที่รอ QA ปล่อย ต้องพิมพ์เหตุผล'
        using errcode = 'check_violation';
    end if;
    new.qa_type_change_from := old.downtime_type_id;
    new.qa_type_change_at   := now();
  else
    new.qa_type_change_note := old.qa_type_change_note;
    new.qa_type_change_by   := old.qa_type_change_by;
    new.qa_type_change_from := old.qa_type_change_from;
    new.qa_type_change_at   := old.qa_type_change_at;
  end if;

  if new.qa_policy_snap = 'hold'
     and old.ended_at is null and old.duration_min is null
     and (new.ended_at is not null or new.duration_min is not null)
     and not coalesce(new.carry_over, false)
     and new.qa_release_at is null then
    raise exception 'DT_QA_HOLD: ดาวไทม์ประเภทนี้ต้องรอ QA ปล่อยก่อนปิด (ส่งต่อกะถัดไปได้)'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

comment on column public.downtime_logs.qa_type_change_note is
  'เหตุผลที่เปลี่ยนประเภทออกจาก "รอ QA ปล่อย" ก่อน QA ปล่อย (บังคับ · trigger fn_dt_qa_hold) · คู่กับ _by/_from/_at · อ่านผ่าน src/utils/dtQaPolicy.js';

-- ตรวจผล:
-- select column_name from information_schema.columns where table_name='downtime_logs' and column_name like 'qa_type_change%';  -- 4 แถว
-- select count(*) from downtime_logs where qa_type_change_at is not null;   -- 0 (ของเดิมไม่กระทบ)
