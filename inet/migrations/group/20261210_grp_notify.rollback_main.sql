-- ══ ย้อน 20261210b (แจ้งเตือนไม่ข้ามโรงงาน) · ฐาน Main INET · รันซ้ำได้ ══
-- ถอด env GRP_MODE ออกจาก esm-functions ก่อน (ไม่ถอด = edge เรียกตัวที่มี p_plant แล้วไม่เจอ = แจ้งเตือนในแอปล้ม)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main INET เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;
drop trigger if exists grp_stamp_recipient on public.notifications;
drop function if exists grp.stamp_plant_from_recipient();
drop function if exists grp.service_event_plant();
drop function if exists public.notify_recipients(text, text, text, text, uuid);
drop function if exists public.qa_line_recipients(text, text, text, uuid);
select count(*) as "ของ 10b ที่เหลือ (ต้อง 0)" from pg_proc
where oid in (to_regprocedure('public.notify_recipients(text,text,text,text,uuid)'), to_regprocedure('public.qa_line_recipients(text,text,text,uuid)'));
