-- ══ 🧾 รวมประเภทของเสียเป็นทะเบียนเดียว · ฝั่ง DR (Supabase "Product DB" · eyhclzkifitbhbljgoav) · 2026-12-20 ══
-- เดิม 2 ทะเบียน: dr_defect_types (32 · รายงานกะ/OEE · defect_logs.defect_type_id) กับ scrap_defect_types (38 · ใบของเสีย P1–P20/A1–A18)
-- user เคาะ: เลือกกลุ่มก่อน (P งานปั๊ม / A ประกอบ-เชื่อม) · ห้ามชื่อซ้ำ · 5 ข้อตามที่ smf01 เสนอ (20/12 "จัดการได้เลยในแบบที่นายมองเป็น STD")
--   ① "รอยร้าว/แตก" เดิม (79 ครั้ง) = P3 แตก · ร้าวใหม่ใช้ P4   ② งานทดลอง = P8 (ปั๊ม) / A6 (ประกอบ-เชื่อม แถวใหม่ ธงงานทดลองเหมือนกัน)
--   ③ ชิ้นงานเป็นรอย = P10   ④ แนวเชื่อมไม่ซึม = A10   ⑤ รายการที่มีเฉพาะรายงานกะ = P21–P28 / A19–A22
-- ทางเลือก: ทะเบียนเดียว = dr_defect_types (มี FK/ธง OEE/ตรึงค่าตอนปิดกะอยู่แล้ว) + คอลัมน์ code/grp ·
--   scrap_defect_types กลายเป็น view อ่านจากทะเบียนเดียว (หน้าใบของเสียอ่านเหมือนเดิม ไม่ต้องแก้โค้ด) ·
--   scrap_report_items.defect_codes เก็บรหัสเหมือนเดิม — รหัสเดิมทุกตัวยังอยู่ ใบเก่าไม่หลุด
-- ของเก่าไม่แก้ทิ้ง: defect_logs ผูก id เดิมทุกแถว · เปลี่ยนชื่อแค่ 3 ประเภท (ข้อ ① ③ ④ · ③④ ยังไม่เคยถูกใช้)
-- แถวใหม่จาก /daily-report › ตั้งค่า ได้รหัสถัดไปของกลุ่มอัตโนมัติ (trigger) — ไม่ต้องแก้จอ
-- ย้อน: drop view public.scrap_defect_types; alter table archive.bk_20261220_scrap_defect_types set schema public;
--   + rename กลับ · delete แถวใหม่ (code ใน bk ไม่มี) · update ชื่อ 3 ตัวจาก archive.bk_20261220_dr_defect_types · drop column code, grp

begin;

create table archive.bk_20261220_dr_defect_types as select * from public.dr_defect_types;

alter table public.dr_defect_types add column code text, add column grp text;

-- ── จับคู่แถวเดิม → รหัส (ชื่อตรงตัว · ห้ามเดา) ──
update public.dr_defect_types d set code = m.code
  from (values
    ('ทับเศษ SCRAP', 'P1'), ('ย่น', 'P2'), ('รอยร้าว/แตก', 'P3'), ('เสียรูป', 'P5'), ('รูไม่ตรงตำแหน่ง', 'P6'),
    ('งานทดลอง / ปรับตั้งเครื่อง (Try-out)', 'P8'), ('งานเป็นครีบ', 'P9'), ('ชิ้นงานเป็นรอย', 'P10'),
    ('TRIMLINE ขาด', 'P13'), ('เจาะรูไม่ครบ', 'P14'), ('GAP OUT STD.', 'P15'), ('บุบดุ้ง', 'P17'), ('อื่นๆ', 'P20'),
    ('รอยเบียดลึก', 'P21'), ('งานไม่มีมาร์ค', 'P22'), ('รูเสียรูป', 'P23'), ('ตัดไม่ขาด / ไม่จบ process', 'P24'),
    ('ขึ้นรูป / ปั๊มไม่จบ process', 'P25'), ('งานยุบ', 'P26'), ('รู NOGO / ขนาดรูไม่ได้', 'P27'), ('มาร์คไม่ชัด / NG', 'P28'),
    ('ประกอบชิ้นงานไม่ครบ', 'A3'), ('ปัญหาเกลียว Nut/Bolt/Stud', 'A5'), ('แนวเชื่อมทะลุ', 'A7'), ('แนวเชื่อมไม่ซึม', 'A10'),
    ('จุด Spot ไม่ครบ', 'A12'), ('จุด Spot ไม่ติด', 'A14'), ('จุด Spot ไม่ตรงตำแหน่ง', 'A16'),
    ('แนวเชื่อมไม่ครบ', 'A19'), ('Nut ผิด Spec.', 'A20'), ('Nut เยื้อง', 'A21'), ('แนวเชื่อมไม่สมบูรณ์', 'A22')
  ) as m(name_th, code)
  where d.name_th = m.name_th;

do $$ begin
  if exists (select 1 from public.dr_defect_types where code is null) then
    raise exception 'ยังมีประเภทของเสียที่จับคู่รหัสไม่ได้ — หยุด (ทะเบียนเปลี่ยนไปจากวันที่ตรวจ 20/12)';
  end if;
end $$;

update public.dr_defect_types set name_th = 'แตก'                    where code = 'P3';
update public.dr_defect_types set name_th = 'รอยขูดขีด / ชิ้นงานเป็นรอย' where code = 'P10';
update public.dr_defect_types set name_th = 'แนวเชื่อมไม่ติด / ไม่ซึม'   where code = 'A10';

-- ── รหัสที่มีเฉพาะใบของเสีย → เพิ่มเป็นแถวใหม่ (ชื่อตามใบของเสีย) ──
insert into public.dr_defect_types (code, name_th, process_type, is_active, excl_from_q, sort_order)
select s.code,
       case s.code when 'A6' then 'งานทดลอง ประกอบ/เชื่อม (Try-out)'
                   when 'A18' then 'อื่นๆ (ประกอบ/เชื่อม)'
                   else s.label end,
       case s.grp when 'A' then 'welding_assembly' else 'common' end,
       s.is_active,
       s.code = 'A6',
       0
from public.scrap_defect_types s
where not exists (select 1 from public.dr_defect_types d where d.code = s.code);

update public.dr_defect_types set grp = left(code, 1);
update public.dr_defect_types
  set sort_order = (case grp when 'P' then 0 else 100 end) + substring(code from 2)::int
  where sort_order is distinct from (case grp when 'P' then 0 else 100 end) + substring(code from 2)::int
    and code <> 'P20';   -- "อื่นๆ" อยู่ท้ายลิสต์รายงานกะเหมือนเดิม (999)

alter table public.dr_defect_types
  alter column code set not null,
  alter column grp set not null,
  add constraint dr_defect_types_grp_check check (grp in ('P', 'A')),
  add constraint dr_defect_types_code_check check (code ~ '^[PA][0-9]+$' and left(code, 1) = grp);
create unique index dr_defect_types_code_uniq on public.dr_defect_types (code);
create unique index dr_defect_types_name_uniq on public.dr_defect_types (lower(btrim(name_th)));

-- ── แถวใหม่จากจอตั้งค่า: ให้รหัสถัดไปของกลุ่มเอง (กลุ่มตาม process_type) ──
create or replace function public.fn_defect_type_autocode() returns trigger
language plpgsql as $$
begin
  if new.code is null or btrim(new.code) = '' then
    new.grp := case when new.process_type = 'welding_assembly' then 'A' else 'P' end;
    perform pg_advisory_xact_lock(hashtext('dr_defect_types_code_' || new.grp));
    select new.grp || (coalesce(max(substring(code from 2)::int), 0) + 1)
      into new.code from public.dr_defect_types where grp = new.grp;
  else
    new.code := upper(btrim(new.code));
    new.grp := left(new.code, 1);
  end if;
  return new;
end $$;
create trigger trg_defect_type_autocode before insert on public.dr_defect_types
  for each row execute function public.fn_defect_type_autocode();

-- ── ใบของเสียอ่านทะเบียนเดียว: scrap_defect_types → view ──
alter table public.scrap_defect_types set schema archive;
alter table archive.scrap_defect_types rename to bk_20261220_scrap_defect_types;

create view public.scrap_defect_types with (security_invoker = true) as
  select code, grp, name_th as label, sort_order, is_active, updated_at, updated_by_name, updated_by_uid
  from public.dr_defect_types;
grant select on public.scrap_defect_types to anon, authenticated;

commit;

-- ── คิวรีเช็คผล (ต้องได้ total 50 · P 28 · A 22 · null_code 0 · dup_name 0 · scrap_view 50 · old_codes_missing 0 · logs_lost 0) ──
-- select (select count(*) from public.dr_defect_types) total,
--   (select count(*) from public.dr_defect_types where grp='P') p, (select count(*) from public.dr_defect_types where grp='A') a,
--   (select count(*) from public.dr_defect_types where code is null) null_code,
--   (select count(*) from (select lower(btrim(name_th)) from public.dr_defect_types group by 1 having count(*)>1) x) dup_name,
--   (select count(*) from public.scrap_defect_types) scrap_view,
--   (select count(*) from archive.bk_20261220_scrap_defect_types s where not exists (select 1 from public.dr_defect_types d where d.code=s.code)) old_codes_missing,
--   (select count(*) from public.defect_logs l where l.defect_type_id is not null and not exists (select 1 from public.dr_defect_types d where d.id=l.defect_type_id)) logs_lost;
