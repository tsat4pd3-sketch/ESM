-- 2026-12-08 · smf01 · DR (Product DB · eyhclzkifitbhbljgoav)
-- ใบเบิกวัตถุดิบของใบล็อต (raw_withdrawal_requests) ทำงาน 3 ขั้นเหมือน "ใบเบิก-ส่งเข้าไลน์" (wip_replenish_requests)
--   pending → (สแกนพาร์ท · ตัดสต็อก) status='issued' + picked_* → (สแกนจุดส่ง) delivered_* → (ไลน์กดรับ) received_*
-- 🔴 status ยังเป็นชุดเดิม pending / issued / cancelled — คนอ่านเดิม (FlowTower · ปิดล็อต · fn_raw_lot_owned · OrderTrace)
--    ตีความเหมือนเดิม: issued = "สโตร์จ่าย+ตัดสต็อกแล้ว" · ขั้นย่อยดูจาก timestamp
--    ใบ issued เก่าที่ไม่มี picked_at = จ่ายจบแล้ว (ไม่เข้าคิวส่ง/รับ)
-- คอลัมน์ใหม่ทั้งหมด nullable ไม่มี default ⇒ ย้อนได้ ไม่กระทบแถวเดิม

alter table public.raw_withdrawal_requests
  add column if not exists picked_gate               text,
  add column if not exists picked_qty                numeric,
  add column if not exists picked_scan_raw           text,
  add column if not exists picked_override_reason    text,
  add column if not exists picked_override_by_name   text,
  add column if not exists picked_at                 timestamptz,
  add column if not exists picked_by_name            text,
  add column if not exists delivered_gate            text,
  add column if not exists delivered_point_id        uuid,
  add column if not exists delivered_point_name      text,
  add column if not exists delivered_override_reason text,
  add column if not exists delivered_override_by_name text,
  add column if not exists delivered_at              timestamptz,
  add column if not exists delivered_by              text,
  add column if not exists sap_pending_qty           numeric,
  add column if not exists sap_pending_note          text,
  add column if not exists sap_pending_at            timestamptz,
  add column if not exists sap_pending_by_name       text,
  add column if not exists received_at               timestamptz,
  add column if not exists received_by_name          text,
  add column if not exists received_qty              numeric,
  add column if not exists received_note             text,
  add column if not exists cancel_reason             text,
  add column if not exists cancelled_at              timestamptz,
  add column if not exists cancelled_by_name         text;

-- คิว "ส่งแล้ว รอไลน์รับ" / "กำลังเตรียม" โหลดทุกรอบ poll
create index if not exists raw_withdrawal_requests_inflight_idx
  on public.raw_withdrawal_requests (picked_at)
  where status = 'issued' and picked_at is not null and received_at is null;

-- ROLLBACK (revert โค้ดก่อน แล้วค่อยรัน):
-- drop index if exists public.raw_withdrawal_requests_inflight_idx;
-- alter table public.raw_withdrawal_requests
--   drop column if exists picked_gate, drop column if exists picked_qty, drop column if exists picked_scan_raw,
--   drop column if exists picked_override_reason, drop column if exists picked_override_by_name,
--   drop column if exists picked_at, drop column if exists picked_by_name,
--   drop column if exists delivered_gate, drop column if exists delivered_point_id, drop column if exists delivered_point_name,
--   drop column if exists delivered_override_reason, drop column if exists delivered_override_by_name,
--   drop column if exists delivered_at, drop column if exists delivered_by,
--   drop column if exists sap_pending_qty, drop column if exists sap_pending_note, drop column if exists sap_pending_at, drop column if exists sap_pending_by_name,
--   drop column if exists received_at, drop column if exists received_by_name, drop column if exists received_qty, drop column if exists received_note,
--   drop column if exists cancel_reason, drop column if exists cancelled_at, drop column if exists cancelled_by_name;
