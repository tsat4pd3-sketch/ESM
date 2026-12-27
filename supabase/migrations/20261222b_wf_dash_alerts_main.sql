-- ══════════════════════════════════════════════════════════════════════════
-- แจ้งเตือนการ์ดแดชบอร์ดไม่ถึงเป้า (เฟส C ข้อ 20)   2026-12-22
-- Project: MAIN (ewhdfqwfwofivojtsizn)
--
-- วิธีที่ user เลือก (22/12 "ทำตามที่เสนอ"): เช็คเกณฑ์ฝั่งจอตอนมีคนเปิดแดชบอร์ด (สูตรกลางอยู่ฝั่งจอ)
--   + ฐานกันซ้ำ + ส่งผ่านระบบแจ้งเตือนเดิม (notifyEvent → send-event-notification → notification_rules)
--
-- 1) wf_dash_alerts      = บันทึก "ส่งแล้ว" 1 แถว/แดชบอร์ด/การ์ด/วันทำงาน (PK กันซ้ำ)
-- 2) wf_dash_alert_claim = จอขอสิทธิ์ส่ง → true ครั้งแรกของวันเท่านั้น (จอหลายเครื่อง = ส่งครั้งเดียว)
--      security invoker ⇒ RLS ของ wf_dashboards ทำงาน: เห็นแดชบอร์ดไม่ได้ = claim ไม่ได้
--      p_day = วันทำงานจากจอ (getWorkDate · ก่อน 08:00 = เมื่อวาน) — รับเฉพาะวันนี้/เมื่อวานตามเวลาไทย
-- 3) notification_rules  = เรื่อง wf_dash_threshold (หมวด workflow แบบเดียวกับ wf.*) — ผู้รับหลัก = ผู้สร้าง
--      แดชบอร์ด (ส่งเป็น extra_user_ids จากจอ) · admin เพิ่มห้อง Telegram/role ได้ที่ /notification-config
--      ไม่ทับถ้ามีแถวอยู่แล้ว · รันซ้ำได้ทั้งไฟล์
-- ══════════════════════════════════════════════════════════════════════════

create table if not exists public.wf_dash_alerts (
  dash_id   uuid not null references public.wf_dashboards(id) on delete cascade,
  card_id   text not null check (btrim(card_id) <> ''),
  day       date not null,
  value     numeric,
  target    numeric,
  fired_by  uuid not null default auth.uid(),
  fired_at  timestamptz not null default now(),
  primary key (dash_id, card_id, day)
);

alter table public.wf_dash_alerts enable row level security;
drop policy if exists wf_dash_alerts_insert on public.wf_dash_alerts;
create policy wf_dash_alerts_insert on public.wf_dash_alerts for insert to authenticated
  with check (fired_by = (select auth.uid())
              and exists (select 1 from public.wf_dashboards d where d.id = dash_id));
-- ไม่มี policy select/update/delete = อ่าน/แก้/ลบจากจอไม่ได้ (ดูผ่าน SQL editor เท่านั้น)
revoke all on public.wf_dash_alerts from public, anon, authenticated;
grant insert on public.wf_dash_alerts to authenticated;

create or replace function public.wf_dash_alert_claim(
  p_dash uuid, p_card text, p_day date, p_value numeric default null, p_target numeric default null)
returns boolean
language plpgsql volatile security invoker set search_path = pg_catalog, public
as $$
declare
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_n int;
begin
  if auth.uid() is null or p_dash is null or nullif(btrim(coalesce(p_card, '')), '') is null then return false; end if;
  if p_day is null or p_day < v_today - 1 or p_day > v_today then return false; end if;
  -- เห็นแดชบอร์ดไม่ได้ (RLS ของผู้เรียก) = ไม่ได้สิทธิ์ส่ง (ตอบ false ไม่ใช่ error)
  if not exists (select 1 from public.wf_dashboards d where d.id = p_dash) then return false; end if;
  insert into public.wf_dash_alerts (dash_id, card_id, day, value, target, fired_by)
  values (p_dash, btrim(p_card), p_day, p_value, p_target, auth.uid())
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n = 1;
end;
$$;
revoke all on function public.wf_dash_alert_claim(uuid, text, date, numeric, numeric) from public, anon;
grant execute on function public.wf_dash_alert_claim(uuid, text, date, numeric, numeric) to authenticated;

insert into public.notification_rules (event_key, label, category, is_enabled, sort_order)
values ('wf_dash_threshold', 'แดชบอร์ด: การ์ดไม่ถึงเป้า (การ์ดที่ติ๊กแจ้งเตือน · วันละครั้งต่อการ์ด)', 'workflow', true, 60)
on conflict (event_key) do nothing;

-- ตรวจผล:
--   select * from public.notification_rules where event_key = 'wf_dash_threshold';
--   select dash_id, card_id, day, value, target, fired_at from public.wf_dash_alerts order by fired_at desc limit 20;
-- Rollback:
--   delete from public.notification_rules where event_key = 'wf_dash_threshold';
--   drop function if exists public.wf_dash_alert_claim(uuid, text, date, numeric, numeric);
--   drop table if exists public.wf_dash_alerts;
