-- 30/11/2026 · loop smf01 · คำสั่ง user "ถ้าอัพปีถัดไปละ มันต้องเป็นประวัติไว้ด้วยสิว่าแต่ละปีกลยุทธ์เป็นยังไง · เพิ่ม แก้ไข ลบ ดาวน์โหลด อัพโหลด"
--   act_strategy เดิม 1 แถว/กิจกรรม → 1 แถว/กิจกรรม/ปี (ประวัติรายปี) · แถวเดิมทั้งหมด = ปี 2026 (อัปโหลดปีนี้)
--   ไม่ลบข้อมูล: เพิ่มคอลัมน์ year + เปลี่ยนคีย์หลักเป็น (activity, year) · RLS/policy เดิมใช้ต่อได้ (ไม่อ้างคอลัมน์)
alter table public.act_strategy add column if not exists year int not null default 2026 check (year between 2000 and 2100);
alter table public.act_strategy alter column year drop default;
alter table public.act_strategy drop constraint if exists act_strategy_pkey;
alter table public.act_strategy add constraint act_strategy_pkey primary key (activity, year);
-- ตรวจ: select activity, year, file_name, pages from public.act_strategy order by activity, year;
