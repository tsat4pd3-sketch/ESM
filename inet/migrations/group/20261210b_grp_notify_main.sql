-- ══ ระบบกรุ๊ป ขั้น B++ — แจ้งเตือนไม่ข้ามโรงงาน · ฐาน Main INET (thai_summit_esm) · 2026-12-10 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261210a · รันซ้ำได้ · ย้อน = 20261210_grp_notify.rollback_main.sql
-- 📄 docs/modules/group-platform.md §ขั้น B++
--
-- ① ตัวหาผู้รับรับ "โรงงานของเรื่อง" เพิ่ม (overload ตัวที่มี p_plant) — edge function send-event-notification
--    ส่ง p_plant มาเฉพาะเมื่อตั้ง env GRP_MODE=1 (INET) · ไม่ส่ง = เรียกตัวเดิม 4 ช่อง = พฤติกรรมเดิมเป๊ะ
--    ตัวกรองอยู่ที่นี่ที่เดียว (กฎ CLAUDE.md: กรองผู้รับใน DB ห้ามกรองในหน้า/ใน edge)
--    ข้อจำกัดนำร่อง: profile ของ director ที่ผูกเหนือโรงงาน อยู่แถวโรงงานเดิม ⇒ ได้แจ้งเตือนของโรงงานเดิมเท่านั้น
-- ② แถว notifications ที่ service_role เขียน (ไม่มีบัตร = ลงโรงงานเดิม) ⇒ คนโรงงาน 2 มองไม่เห็นกระดิ่งตัวเอง
--    ⇒ trigger ตั้ง plant_node_id = โรงงานของ "ผู้รับ" เสมอ (คนกดเขียนให้คนต่างโรงงาน = ด่าน INSERT ตีกลับ ถูกต้องแล้ว)
-- ③ ตัวส่งแจ้งเตือนฝั่ง edge (service_role) เลือกผู้รับตาม role ทั้งฐาน ⇒ ข้ามโรงงาน
--    ⇒ "โรงงานของเรื่อง" = header `x-esm-plant` (edge ใส่เมื่อ GRP_MODE · service key เท่านั้นที่ส่งมาถึงตรงนี้ได้)
--      ไม่มี header = โรงงานเดิม (fail-closed: ไม่หลุดไปโรงงาน 2 · แต่คนโรงงาน 2 ยังไม่ได้แจ้งเตือนจากตัวส่งที่ยังไม่ใส่ header)
--    ⇒ แถวที่ผู้รับอยู่คนละโรงงานกับเรื่อง = ไม่เขียน (ตัดผู้รับผิดโรงงาน ไม่ใช่ล้มทั้งก้อน)
--    คน login เขียนเอง / งานในฐาน (cron · trigger) = ไม่เข้าข้อนี้ (ด่าน RLS + บัตรรอบนั้นคุมอยู่แล้ว)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.fn_backup') is null then raise exception 'ต้องรัน 20261210a ก่อน'; end if;
end $$;

-- ── ① ตัวหาผู้รับแบบระบุโรงงาน ──
do $do$
begin
  if to_regprocedure('public.notify_recipients(text,text,text,text)') is not null then
    execute $q$
create or replace function public.notify_recipients(p_event text, p_section text, p_team text, p_line text, p_plant uuid)
returns setof uuid language sql stable set search_path = '' as $f$
  select r from public.notify_recipients(p_event, p_section, p_team, p_line) r
  where p_plant is null
     or exists (select 1 from public.profiles p where p.id = r and p.plant_node_id = p_plant)
$f$
$q$;
    execute 'revoke all on function public.notify_recipients(text,text,text,text,uuid) from public, anon, authenticated';
    execute 'grant execute on function public.notify_recipients(text,text,text,text,uuid) to service_role';
  else
    raise warning 'ไม่มี notify_recipients(text,text,text,text) — ข้าม';
  end if;
  if to_regprocedure('public.qa_line_recipients(text,text,text)') is not null then
    execute $q$
create or replace function public.qa_line_recipients(p_event text, p_section text, p_line text, p_plant uuid)
returns setof uuid language sql stable set search_path = '' as $f$
  select r from public.qa_line_recipients(p_event, p_section, p_line) r
  where p_plant is null
     or exists (select 1 from public.profiles p where p.id = r and p.plant_node_id = p_plant)
$f$
$q$;
    execute 'revoke all on function public.qa_line_recipients(text,text,text,uuid) from public, anon, authenticated';
    execute 'grant execute on function public.qa_line_recipients(text,text,text,uuid) to service_role';
  end if;
end $do$;

-- ── ②③ แถวแจ้งเตือนอยู่โรงงานของผู้รับ · service_role ตัดผู้รับที่อยู่คนละโรงงานกับเรื่อง ──
create or replace function grp.service_event_plant() returns uuid
language sql stable set search_path = '' as $$
  select case
    when coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role' then
      coalesce((select h::uuid from (select nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-esm-plant' as h) x
                 where h ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
               grp.legacy_plant())
  end
$$;
revoke all on function grp.service_event_plant() from public, anon, authenticated;

create or replace function grp.stamp_plant_from_recipient() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ev uuid := grp.service_event_plant();
begin
  new.plant_node_id := coalesce((select p.plant_node_id from public.profiles p where p.id = new.user_id), new.plant_node_id);
  if v_ev is not null and new.plant_node_id is distinct from v_ev then
    return null;                                   -- ผู้รับอยู่คนละโรงงานกับเรื่อง = ไม่ใช่ผู้รับของเรื่องนี้
  end if;
  return new;
end $$;
revoke all on function grp.stamp_plant_from_recipient() from public, anon, authenticated;

do $$
begin
  if to_regclass('public.notifications') is null then raise warning 'ไม่มีตาราง notifications — ข้าม'; return; end if;
  if not exists (select 1 from pg_attribute where attrelid = 'public.notifications'::regclass and attname = 'plant_node_id' and not attisdropped) then
    raise exception 'notifications ยังไม่มี plant_node_id — ต้องรัน 20261208c ก่อน';
  end if;
  drop trigger if exists grp_stamp_recipient on public.notifications;
  create trigger grp_stamp_recipient before insert on public.notifications
    for each row execute function grp.stamp_plant_from_recipient();
  -- แถวเดิมที่ลงผิดโรงงาน (ถ้ามี) ให้ตรงกับผู้รับ
  update public.notifications n set plant_node_id = p.plant_node_id
    from public.profiles p
   where p.id = n.user_id and p.plant_node_id is not null and n.plant_node_id is distinct from p.plant_node_id;
end $$;

select
  to_regprocedure('public.notify_recipients(text,text,text,text,uuid)') is not null  as "ผู้รับแบบระบุโรงงาน",
  to_regprocedure('public.qa_line_recipients(text,text,text,uuid)') is not null      as "QC ประจำไลน์แบบระบุโรงงาน",
  exists (select 1 from pg_trigger where tgname = 'grp_stamp_recipient')            as "แจ้งเตือนลงโรงงานผู้รับ";
