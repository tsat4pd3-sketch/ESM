-- 29/11/2026 · loop smf01 · คำสั่ง user "กิจกรรมมีสร้างเพิ่ม Energy · แผน-สโตร์ เพิ่ม กลยุทธ์ ก่อน Sale & Marketing"
--   act10 = กิจกรรม Energy (/activity-energy · utils/activityPages.js)
--   act90 = แผน-สโตร์ (ไม่ใช่กิจกรรม) — มีแถวไว้ให้ act_strategy อ้าง FK ได้ (หน้า /logistic-strategy)
insert into public.act_activity (code, menu_key, name, sort_order) values
  ('act10', 'energy', 'Energy', 10),
  ('act90', 'logistic-strategy', 'แผน-สโตร์', 90)
on conflict (code) do nothing;
-- ตรวจ: select code, menu_key, name, sort_order from public.act_activity order by sort_order;
