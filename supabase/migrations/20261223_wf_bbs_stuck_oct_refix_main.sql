-- 🔁 ใบ BBS ต.ค. ค้างซ้ำ (MAIN · ชื่อในจอ "MAIN" · ewhdfqwfwofivojtsizn · 2026-12-23 · user "Fix 3 stuck BBS forms")
--
-- อาการ: BBS-2612-018/019/020 ค้างขั้นแรก "ไม่พบไลน์ ASSEMBLY 1 / TSRA-1 / LINE ASSY TSRA ในทะเบียนไลน์" (เปิด 03/12)
-- ต้นเหตุ: migration 20261202b ③ คัดลอก bbs_sheets (ยังเป็นชื่อไลน์เก่า) → wf_grid_sheets
--         = สร้างใบตาราง ต.ค. 3 ใบที่แก้ 30/11 ย้ายออกไปแล้ว **กลับมาใหม่** (ช่องตรงกับ archive 307/6/16 เป๊ะ)
--         แล้ว wf_bound_scan เปิดรอบให้อีกรอบ
-- แก้ = ตามที่ user เคาะไว้ 30/11 (ข้อมูล ASSEMBLY 1 / LINE ASSY TSRA รวมเข้า Assembly Line D แล้ว · TSRA-1 เลิกใช้)
--   ยกเลิก 3 ใบ (ห้าม delete ใบ) + ย้ายใบตารางซ้ำ 3 ใบออกจาก public (สำรองใน archive)
-- จำลองใน transaction ก่อนลง: สำรอง 3 ใบ/329 ช่อง · ใบค้างที่เหลือ 0
-- ย้อน: insert กลับจาก archive.bk_wf_bbsfix_20261223_{sheets,cells} · ใบงานคืนสถานะจาก archive.bk_wf_bbsfix_20261223_inst
create table if not exists archive.bk_wf_bbsfix_20261223_sheets as
  select * from public.wf_grid_sheets where line_name in ('ASSEMBLY 1','TSRA-1','LINE ASSY TSRA') and period_from = '2026-10-01';
create table if not exists archive.bk_wf_bbsfix_20261223_cells as
  select c.* from public.wf_grid_cells c where c.sheet_id in (select id from archive.bk_wf_bbsfix_20261223_sheets);
create table if not exists archive.bk_wf_bbsfix_20261223_inst as
  select * from public.wf_instances where doc_no in ('BBS-2612-018','BBS-2612-019','BBS-2612-020');

insert into public.wf_actions (instance_id, step_index, action, comment, actor_id, actor_name, acted_at)
select i.id, 0, 'cancel',
  case when i.line_name = 'TSRA-1'
    then 'ไลน์ TSRA-1 เลิกใช้แล้ว (user ยืนยัน 30/11) · ใบตารางถูกคัดลอกกลับมาโดยการย้ายข้อมูล 02/12 · เก็บที่ archive.bk_wf_bbsfix_20261223_cells'
    else 'ไลน์นี้เปลี่ยนชื่อเป็น Assembly Line D - GWM&RA · ข้อมูล ต.ค. รวมเข้าใบชื่อใหม่แล้ว (30/11) · ใบตารางถูกคัดลอกกลับมาโดยการย้ายข้อมูล 02/12' end,
  null, 'ระบบ (แก้ข้อมูล 23/12 · ใบ BBS ต.ค. ค้างซ้ำ)', now()
from public.wf_instances i
where i.doc_no in ('BBS-2612-018','BBS-2612-019','BBS-2612-020') and i.status = 'in_progress';

update public.wf_instances set status = 'cancelled', closed_at = now(), updated_at = now()
 where doc_no in ('BBS-2612-018','BBS-2612-019','BBS-2612-020') and status = 'in_progress';

delete from public.wf_grid_cells  where sheet_id in (select id from archive.bk_wf_bbsfix_20261223_sheets);
delete from public.wf_grid_sheets where id       in (select id from archive.bk_wf_bbsfix_20261223_sheets);
