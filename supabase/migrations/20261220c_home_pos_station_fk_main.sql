-- ══ 🔗 FK ชุด B — ตำแหน่งประจำ (employee_home_positions) · Supabase "MAIN" (ewhdfqwfwofivojtsizn) · 2026-12-20 ══
-- ปัญหา: station_id ไม่มี FK ⇒ ลบจุดงานใน /line-setup (LineSetup.jsx ปุ่มลบจุดงาน · บันทึกผัง · ลบไลน์)
--   แล้วตำแหน่งประจำของคนที่อยู่จุดนั้นชี้จุดงานที่ไม่มีอยู่ — วัด 20/12: 42 แถว
--   (Assembly Line D - GWM&RA 38 · Assy  LWR 2 · LASER EXPORT 2 · ไลน์ยังอยู่ แต่จุดงานถูกลบ/สร้างใหม่ 25/05–06/08)
--   ตารางนี้ 1 คน = 1 แถว (pk employee_id) ⇒ 42 คนนี้ไม่มีตำแหน่งที่ใช้ได้อยู่แล้ว ลบแถว = จอแสดงตามจริงว่า "ยังไม่มีตำแหน่ง"
-- + ชื่อไลน์ค้าง 1 แถว: 'Assy GOR' → 'GOR' (ไลน์ id 10 เปลี่ยนชื่อก่อนมีโค้ดตามแก้ตารางนี้)
-- กันซ้ำ: FK station_id → workstations on delete cascade (ลบจุดงาน = ตำแหน่งประจำของจุดนั้นหายตาม)
-- สำรองก่อนลบ: archive.bk_20261220_home_pos_orphan (ย้อน = insert กลับจากตารางนี้)

begin;

create table archive.bk_20261220_home_pos_orphan as
  select h.* from public.employee_home_positions h
  where not exists (select 1 from public.workstations w where w.id = h.station_id);

delete from public.employee_home_positions h
  where not exists (select 1 from public.workstations w where w.id = h.station_id);

update public.employee_home_positions set line_name = 'GOR'
  where line_id = 10 and line_name = 'Assy GOR';

create index if not exists ix_setb_home_pos_station on public.employee_home_positions (station_id);
alter table public.employee_home_positions add constraint fk_setb_home_pos_station
  foreign key (station_id) references public.workstations(id) on delete cascade;

commit;

-- ── คิวรีเช็คผล (ต้องได้ backup 42 · orphan 0 · drift 0 · fk 1) ──
-- select (select count(*) from archive.bk_20261220_home_pos_orphan) backup,
--   (select count(*) from public.employee_home_positions h where not exists (select 1 from public.workstations w where w.id=h.station_id)) orphan,
--   (select count(*) from public.employee_home_positions h join public.production_lines l on l.id=h.line_id where h.line_name is distinct from l.name) drift,
--   (select count(*) from pg_constraint where conname='fk_setb_home_pos_station') fk;
