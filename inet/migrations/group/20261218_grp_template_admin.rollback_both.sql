-- ══ ย้อน 20261218a (จอแม่แบบกรุ๊ป) · รันทั้ง 2 ฐาน INET · รันซ้ำได้ ══
-- ถอดเฉพาะ RPC ที่ไฟล์นั้นเพิ่ม · ไม่แตะค่ากรุ๊ป/ปฏิทินที่ตั้งไว้แล้ว · ประวัติ grp.template_log คงไว้ (รัน 18a ซ้ำแล้วใช้ต่อ)
-- 🔴 ลำดับ: ย้อนไฟล์นี้ก่อน 17 (Main) และก่อน 14 (ทั้ง 2 ฐาน) — 14 ปฏิเสธเองถ้ายังติดตั้งอยู่
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

drop function if exists public.grp_cfg_template_list();
drop function if exists public.grp_cfg_template_save(text, text, jsonb);
drop function if exists public.grp_cfg_template_log(int);
drop function if exists public.grp_calendar_template_info();
drop function if exists public.grp_calendar_template_set(uuid);
drop function if exists grp.rpc_cfg_template_list();
drop function if exists grp.rpc_cfg_template_save(text, text, jsonb);
drop function if exists grp.rpc_cfg_template_log(int);
drop function if exists grp.rpc_calendar_template_info();
drop function if exists grp.rpc_calendar_template_set(uuid);

select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and (p.proname like 'grp_cfg_template_%' or p.proname like 'grp_calendar_template_%'))
       or (n.nspname = 'grp' and (p.proname like 'rpc_cfg_template_%' or p.proname like 'rpc_calendar_template_%'))) as "RPC แม่แบบที่เหลือ (ต้อง 0)",
  (select count(*) from grp.template_log) as "ประวัติที่คงไว้";
