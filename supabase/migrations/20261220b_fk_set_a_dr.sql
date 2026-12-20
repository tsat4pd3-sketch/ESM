-- ══ 🔗 ผูก FK ที่ขาด ชุด A — ฝั่ง DR (Supabase "Product DB" · eyhclzkifitbhbljgoav) · 2026-12-20 ══
-- ที่มา: ตรวจโครงสร้าง 20/12 — คอลัมน์ *_id ที่ชี้ตารางในฐานเดียวกันแต่ไม่มี FK ⇒ ลบต้นทางแล้วปลายทางชี้ของที่ไม่มีอยู่เงียบๆ
--   (วัดจริง: stock_receipts.prod_order_id 242 แถว · mtn_orders.source_downtime_id 69 แถว)
-- 🔴 ไม่แก้/ไม่ลบข้อมูลเลย — เพิ่มแค่ constraint + index
--    ตัวที่มีแถวกำพร้าอยู่แล้ว = `NOT VALID` (กันแถวใหม่ · ของเก่าคงไว้ตามเดิม)
-- พฤติกรรมตอนลบต้นทาง (ไล่โค้ดทุกจุดที่ลบต้นทางแล้ว):
--   set null = ใบประวัติ/บัญชี (ใบยังอยู่ ช่องอ้างอิงว่าง = พฤติกรรมเดิมของจอ ไม่มีปุ่มไหนพัง)
--     · ลบใบผลิต (DailyReport.handleDeleteProdOrder) · ถอยใบผลิตลบรายการ issue (DailyReport) · ลบใบของเสีย (ScrapReport ปลดถังเองอยู่แล้ว)
--     · ลบใบ downtime (DailyReport) · ลบใบตรวจ (PMCheckData/AmStationSheet) · ลบรายการตรวจ (pmChecklists/PMSetup)
--   cascade  = แถวตั้งค่าที่เป็นลูกของต้นทาง (ลิงก์เครื่อง↔ระบบสาธารณูปโภค · ใบเลื่อน PM)
--   no action = กะผลิต (ไม่เคยลบ ใช้ "โมฆะ" · ตั้งค่าว่างใน prod_orders จะปลุก trigger ปิดใบ ⇒ ห้าม)
-- ย้อนกลับ: alter table <t> drop constraint <ชื่อ fk> (ทุกตัวขึ้นต้น fk_seta_) · index ทิ้งได้ (ขึ้นต้น ix_seta_)

begin;

-- ── index ของคอลัมน์ที่ยังไม่มี (ตอนลบต้นทาง Postgres ต้องหาแถวลูก — ไม่มี index = สแกนทั้งตาราง) ──
create index if not exists ix_seta_stock_receipts_ref_session on public.stock_receipts (ref_session_id);
create index if not exists ix_seta_stock_receipts_stock_txn   on public.stock_receipts (stock_txn_id);
create index if not exists ix_seta_mtn_orders_src_downtime    on public.mtn_orders (source_downtime_id);
create index if not exists ix_seta_prod_orders_carry_from     on public.prod_orders (carry_over_from_session_id);
create index if not exists ix_seta_kanban_scans_session       on public.kanban_scans (session_id);
create index if not exists ix_seta_pm_coord_pm_plan           on public.pm_coordination_plans (pm_plan_id);
create index if not exists ix_seta_pm_deferrals_checklist     on public.pm_plan_deferrals (checklist_id);
create index if not exists ix_seta_raw_wd_delivered_point     on public.raw_withdrawal_requests (delivered_point_id);
create index if not exists ix_seta_tpm_ftags_src_inspection   on public.tpm_ftags (source_inspection_id);

-- ── มีแถวกำพร้าอยู่แล้ว ⇒ NOT VALID ──
alter table public.stock_receipts add constraint fk_seta_stock_receipts_prod_order
  foreign key (prod_order_id) references public.prod_orders(id) on delete set null not valid;
alter table public.mtn_orders add constraint fk_seta_mtn_orders_src_downtime
  foreign key (source_downtime_id) references public.downtime_logs(id) on delete set null not valid;

-- ── ข้อมูลถูกต้องครบ (กำพร้า 0) ──
alter table public.stock_receipts add constraint fk_seta_stock_receipts_ref_session
  foreign key (ref_session_id) references public.production_sessions(id);
alter table public.stock_receipts add constraint fk_seta_stock_receipts_stock_txn
  foreign key (stock_txn_id) references public.line_stock_transactions(id) on delete set null;
alter table public.stock_receipts add constraint fk_seta_stock_receipts_quality_bin
  foreign key (quality_bin_id) references public.quality_bin_records(id) on delete set null;
alter table public.prod_orders add constraint fk_seta_prod_orders_carry_from
  foreign key (carry_over_from_session_id) references public.production_sessions(id);
alter table public.kanban_scans add constraint fk_seta_kanban_scans_session
  foreign key (session_id) references public.production_sessions(id);
alter table public.quality_bin_records add constraint fk_seta_qbin_scrap_report
  foreign key (scrap_report_id) references public.scrap_reports(id) on delete set null;
alter table public.raw_withdrawal_requests add constraint fk_seta_raw_wd_delivered_point
  foreign key (delivered_point_id) references public.line_delivery_points(id) on delete set null;
alter table public.tpm_ftags add constraint fk_seta_tpm_ftags_src_inspection
  foreign key (source_inspection_id) references public.inspections(id) on delete set null;
alter table public.mtn_stock_txns add constraint fk_seta_mtn_stock_txns_ref_checklist
  foreign key (ref_checklist_id) references public.checklists(id) on delete set null;
alter table public.production_plan_lots add constraint fk_seta_plan_lots_prod_order
  foreign key (prod_order_id) references public.prod_orders(id) on delete set null;
alter table public.pm_coordination_plans add constraint fk_seta_pm_coord_machine
  foreign key (machine_id) references public.machines(id) on delete set null;
alter table public.pm_coordination_plans add constraint fk_seta_pm_coord_pm_plan
  foreign key (pm_plan_id) references public.pm_plans(id) on delete set null;
alter table public.pm_plan_deferrals add constraint fk_seta_pm_deferrals_plan
  foreign key (plan_id) references public.pm_plans(id) on delete cascade;
alter table public.pm_plan_deferrals add constraint fk_seta_pm_deferrals_checklist
  foreign key (checklist_id) references public.checklists(id) on delete cascade;
alter table public.facility_supply_links add constraint fk_seta_facility_links_machine
  foreign key (machine_id) references public.machines(id) on delete cascade;

commit;

-- ── คิวรีเช็คผล (ต้องได้ fk 17 · not_valid 2 · ix 9) ──
-- select count(*) filter (where contype='f') fk, count(*) filter (where contype='f' and not convalidated) not_valid
--   from pg_constraint where conname like 'fk_seta_%';
-- select count(*) ix from pg_indexes where schemaname='public' and indexname like 'ix_seta_%';
