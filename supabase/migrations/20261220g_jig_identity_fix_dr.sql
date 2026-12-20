-- ══ 🧰 ตัวตนจิ๊ก — เลขเครื่องตาม machines + ปลดแถวซ้ำ · ฝั่ง DR (Supabase "Product DB" · eyhclzkifitbhbljgoav) · 2026-12-20 ══
-- user สั่ง "จัดการได้เลยในแบบที่นายมองเป็น STD" · ทิศทางตาม docs/modules/equipment-shared-identity.md §ที่ยังเหลือ ข้อ 1
--   (ชื่อ/เลขเครื่อง อ่านจาก machines ที่เดียว)
-- ① jigs.machine_no ไม่ตรง machines 3 ตัว (HDF1): AUTOLOAD-03→LD-03 · AUTOLOAD-04→LD-04 · BD-03→(BD-03)-BLM-LH-HDF01
-- ② machine_id ซ้ำ 2 แถว (AB-01 · AB-02 Airbooster): แถวเดิม 04/08 มีประวัติตรวจ 17 ครั้ง/ตัว เก็บไว้ ·
--    แถว 26/08 ไม่มีประวัติตรวจ ไม่มีใบตรวจ ไม่มีเป้า AM ⇒ ปลดระวาง (retired_at · ไม่ลบอะไร · กติกาเดียวกับ utils/jigRetire.js)
--    + ย้ายเลข jig_no ไปแถวที่เก็บ (unique index jigs_jig_no_uniq ⇒ ล้างแถวที่ปลดก่อน)
-- ชื่อไลน์ไม่ตรง 41 เครื่อง = ยังรอทีมซ่อมเคาะ (user 08/12) ไม่แตะ
-- ย้อน: update public.jigs j set machine_no=b.machine_no, jig_no=b.jig_no, retired_at=b.retired_at
--        from archive.bk_20261220_jigs_identity b where j.id=b.id;

begin;

create table archive.bk_20261220_jigs_identity as
  select j.* from public.jigs j
  where j.id in ('569063ba-deab-402e-8577-1a9cf921fea4', '43746fcc-7f91-4da7-9bb1-df0e1fbf3531',
                 '77f2e4d8-5487-46eb-9219-7117576060a0', 'fe2434c6-4048-4a03-bf50-56e22df61cbb')
     or exists (select 1 from public.machines m where m.id = j.machine_id
                and coalesce(j.machine_no, '') <> coalesce(m.machine_no, '') and j.retired_at is null);

update public.jigs j set machine_no = m.machine_no
  from public.machines m
  where m.id = j.machine_id and j.retired_at is null
    and coalesce(j.machine_no, '') <> coalesce(m.machine_no, '');

-- ปลดแถวซ้ำ (กันพลาด: ต้องยังไม่มีประวัติตรวจจริง ณ ตอนรัน)
update public.jigs j set retired_at = now(), jig_no = null
  where j.id in ('569063ba-deab-402e-8577-1a9cf921fea4', '43746fcc-7f91-4da7-9bb1-df0e1fbf3531')
    and j.retired_at is null
    and not exists (select 1 from public.inspections i where i.jig_id = j.id);

update public.jigs set jig_no = 'AB-02' where id = '77f2e4d8-5487-46eb-9219-7117576060a0' and jig_no is null;
update public.jigs set jig_no = 'AB-01' where id = 'fe2434c6-4048-4a03-bf50-56e22df61cbb' and jig_no is null;

commit;

-- ── คิวรีเช็คผล (ต้องได้ bk 7 · no_mismatch 0 · dup 0 · retired 2 · kept_no 2) ──
-- select (select count(*) from archive.bk_20261220_jigs_identity) bk,
--   (select count(*) from public.jigs j join public.machines m on m.id=j.machine_id
--      where j.retired_at is null and coalesce(j.machine_no,'')<>coalesce(m.machine_no,'')) no_mismatch,
--   (select count(*) from (select machine_id from public.jigs where retired_at is null and machine_id is not null
--      group by machine_id having count(*)>1) x) dup,
--   (select count(*) from public.jigs where id in ('569063ba-deab-402e-8577-1a9cf921fea4','43746fcc-7f91-4da7-9bb1-df0e1fbf3531')
--      and retired_at is not null) retired,
--   (select count(*) from public.jigs where id in ('77f2e4d8-5487-46eb-9219-7117576060a0','fe2434c6-4048-4a03-bf50-56e22df61cbb')
--      and jig_no in ('AB-01','AB-02')) kept_no;
