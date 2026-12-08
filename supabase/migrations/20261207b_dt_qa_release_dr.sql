-- ══ 🔒 ดาวไทม์ "รอ QA ปล่อย" — เฟส 3 ══  2026-12-07
-- Project: DR (ชื่อในจอ Supabase = "Product DB" · eyhclzkifitbhbljgoav)
-- คำสั่ง user (04/12 + 07/12):
--   · ประเภทที่ตั้ง `qa_policy='hold'` → ปิดดาวไทม์ไม่ได้จนกว่า QA กดปล่อยพร้อมหมายเหตุ (ปล่อยได้แต่ QA)
--   · ลงย้อนหลังแบบ "ปิดแล้ว" ได้ — แต่แถวนั้นเข้าคิว QA ตรวจย้อนหลังจนกว่า QA รับทราบพร้อมหมายเหตุ
--   · ปิดกะ: แถวรอปล่อยเลือกได้แค่ "ส่งต่อกะถัดไป" — แถวต่อเนื่องยังรอ QA ปล่อยต่อ
--
-- คอลัมน์ใหม่ (nullable ทั้งหมด · แถวเดิม = null = ไม่ล็อก = พฤติกรรมเดิม · ไม่ backfill ของเก่า):
--   qa_policy_snap  นโยบาย QA ของประเภท "ตอนลงแถวนี้" (ตรึงรายแถว · trigger เป็นคน stamp ไม่ใช่ client)
--   qa_release_at / _by / _uid / _note  QA ปล่อย/รับทราบ เมื่อไหร่ ใคร หมายเหตุ (บังคับหมายเหตุ+ชื่อ)
--   qa_release_kind  'release' = ปล่อยก่อนปิด · 'retro' = รับทราบย้อนหลัง (แถวที่ปิดไปแล้วโดยไม่มีการปล่อย)
--
-- trigger `trg_dt_qa_hold` (BEFORE INSERT/UPDATE):
--   · INSERT แถวต่อเนื่อง (carried_from_id) = รับนโยบาย+ผลปล่อยจากแถวแม่ · INSERT อื่น = อ่านทะเบียนประเภท
--     และล้างช่องปล่อย (ปล่อยได้ทาง UPDATE เท่านั้น)
--   · UPDATE เปลี่ยนประเภท = อ่านทะเบียนใหม่ · ไม่เปลี่ยน = คงค่าเดิม (client เขียนทับไม่ได้)
--   · 🔒 แถว hold ที่ยังเปิด → จะปิด (ใส่ ended_at/duration_min) ต้องมี qa_release_at หรือเป็นการตัดยอดข้ามกะ (carry_over)
-- ผลกับของเดิม ณ วันลง: ยังไม่มีประเภทไหนตั้ง hold (นับ 07/12 = 0) ⇒ ไม่มีแถวไหนถูกล็อก
-- RLS/GRANT: ตารางเดิม (anon/authenticated มี INSERT/UPDATE อยู่แล้ว) ไม่ต้องเพิ่ม
-- เจ้าของกฎฝั่งจอ: src/utils/dtQaPolicy.js
--
-- ย้อนกลับ (revert โค้ดก่อน แล้วค่อยรัน):
--   drop trigger if exists trg_dt_qa_hold on public.downtime_logs;
--   drop function if exists public.fn_dt_qa_hold();
--   alter table public.downtime_logs drop constraint if exists downtime_logs_qa_policy_snap_chk,
--     drop constraint if exists downtime_logs_qa_release_kind_chk, drop constraint if exists downtime_logs_qa_release_complete_chk,
--     drop column if exists qa_policy_snap, drop column if exists qa_release_at, drop column if exists qa_release_by,
--     drop column if exists qa_release_uid, drop column if exists qa_release_note, drop column if exists qa_release_kind;

alter table public.downtime_logs
  add column if not exists qa_policy_snap  text,
  add column if not exists qa_release_at   timestamptz,
  add column if not exists qa_release_by   text,
  add column if not exists qa_release_uid  uuid,
  add column if not exists qa_release_note text,
  add column if not exists qa_release_kind text;

alter table public.downtime_logs drop constraint if exists downtime_logs_qa_policy_snap_chk;
alter table public.downtime_logs add constraint downtime_logs_qa_policy_snap_chk
  check (qa_policy_snap is null or qa_policy_snap in ('none', 'notify', 'hold'));
alter table public.downtime_logs drop constraint if exists downtime_logs_qa_release_kind_chk;
alter table public.downtime_logs add constraint downtime_logs_qa_release_kind_chk
  check (qa_release_kind is null or qa_release_kind in ('release', 'retro'));
alter table public.downtime_logs drop constraint if exists downtime_logs_qa_release_complete_chk;
alter table public.downtime_logs add constraint downtime_logs_qa_release_complete_chk
  check (qa_release_at is null or (
    qa_release_kind is not null
    and nullif(btrim(coalesce(qa_release_note, '')), '') is not null
    and nullif(btrim(coalesce(qa_release_by, '')), '') is not null));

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
    return new;
  end if;

  -- UPDATE
  if new.downtime_type_id is distinct from old.downtime_type_id then
    new.qa_policy_snap := (select qa_policy from public.dr_downtime_types where id = new.downtime_type_id);
  else
    new.qa_policy_snap := old.qa_policy_snap;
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

drop trigger if exists trg_dt_qa_hold on public.downtime_logs;
create trigger trg_dt_qa_hold
  before insert or update on public.downtime_logs
  for each row execute function public.fn_dt_qa_hold();

comment on column public.downtime_logs.qa_policy_snap is
  'นโยบาย QA ของประเภท ณ ตอนลงแถว (trigger trg_dt_qa_hold stamp) · hold = ปิดไม่ได้จนกว่า QA ปล่อย · null = แถวก่อน 07/12 (ไม่ล็อก) · อ่านผ่าน src/utils/dtQaPolicy.js';
comment on column public.downtime_logs.qa_release_kind is
  'release = QA ปล่อยก่อนปิด · retro = QA รับทราบย้อนหลัง (แถวที่ลง/ปิดไปแล้วโดยไม่มีการปล่อย)';
