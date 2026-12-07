-- ═══════════════════════════════════════════════════════════════════════════
-- 🔒 คีย์ใหม่ `qa:dt_release` — QA ปล่อยดาวไทม์ประเภท "รอ QA ปล่อย" / รับทราบรายการที่ลงย้อนหลัง
--    project = Main "MAIN" (ewhdfqwfwofivojtsizn)   ·   2026-12-07 (เฟส 3)
-- ที่มา: คำสั่ง user 04/12 ข้อ 2 "ปล่อยได้แต่ QA ไม่มีคนแทน"
-- seed = role `qa` เท่านั้น (admin ผ่านเสมอใน canSeeded) · เพิ่ม role อื่นได้ที่ /permissions
-- ไม่แตะ RLS (`downtime_logs` อยู่ DR = anon-open — ด่านนี้คือชั้นจอ + trigger trg_dt_qa_hold ฝั่ง DR)
-- ย้อน: delete from role_permissions where permission_key='qa:dt_release';
--       delete from permission_catalog where resource='qa' and action='dt_release';
-- ═══════════════════════════════════════════════════════════════════════════

insert into permission_catalog (resource, action, label, group_name, sort)
values ('qa', 'dt_release', 'QA: ปล่อยดาวไทม์ที่รอ QA ปล่อย / รับทราบรายการลงย้อนหลัง', 'คุณภาพ & วิศวกรรม', 708)
on conflict (resource, action) do update
  set label = excluded.label, group_name = excluded.group_name, sort = excluded.sort;

insert into role_permissions (role, permission_key, allowed)
select 'qa'::user_role, 'qa:dt_release', true
where not exists (select 1 from role_permissions x where x.role = 'qa'::user_role and x.permission_key = 'qa:dt_release');

-- ตรวจหลังรัน:
--   select role, allowed from role_permissions where permission_key = 'qa:dt_release';
