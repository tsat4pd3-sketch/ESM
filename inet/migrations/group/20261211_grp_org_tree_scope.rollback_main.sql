-- ══ ย้อน ขั้น C (20261211a) — ผังองค์กรกลับเป็น "อ่านร่วมทั้งกลุ่ม" · ฐาน Main INET (thai_summit_esm) ══
-- 🔴 ห้ามรันกับ Supabase · รันซ้ำได้ · ไม่แตะข้อมูล (ถอดแค่ด่านอ่าน 2 ตัว · คงฟังก์ชันไว้ ไม่มีใครเรียกก็ไม่มีผล)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

drop policy if exists grp_node_sel on public.org_nodes;
drop policy if exists grp_asg_sel on public.org_assignments;

select (select count(*) from pg_policies where schemaname = 'public' and policyname in ('grp_node_sel', 'grp_asg_sel'))
  as "ด่านอ่านผังที่เหลือ (ต้อง 0)";
