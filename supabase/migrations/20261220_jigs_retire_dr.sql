-- 🗄️ ปลดระวางจิ๊ก แทนการลบ (2026-12-20 · smf01) — ฝั่ง DR ("Product DB" · eyhclzkifitbhbljgoav)
-- เหตุ: inspections.jig_id เป็น ON DELETE CASCADE ⇒ ลบจิ๊ก = ประวัติตรวจ + inspection_results หายถาวร
--      และใบแจ้งซ่อมที่เปิดจากการตรวจ (mtn_orders.source_inspection_id) หลุดลิงก์เงียบ
-- ที่เพิ่ม: (1) jigs.retired_at — ว่าง = ใช้งานอยู่ (ค่าเดิมทุกแถว = ว่าง ⇒ พฤติกรรมเดิมเป๊ะ)
--          (2) trigger กันลบจิ๊กที่มีประวัติตรวจ (ด่านชั้นสอง หลังด่านในจอ `src/utils/jigRetire.js`)
-- ย้อนกลับ: ดูท้ายไฟล์

alter table public.jigs add column if not exists retired_at timestamptz;
comment on column public.jigs.retired_at is
  'ปลดระวางเมื่อ — ว่าง = ใช้งานอยู่ · ปลดแล้วซ่อนจากลิสต์ตั้งค่า/ตรวจ แต่ประวัติตรวจเก็บไว้ (src/utils/jigRetire.js)';

create or replace function public.fn_jig_delete_guard()
returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.inspections i where i.jig_id = old.id) then
    raise exception 'ลบไม่ได้: "%" มีประวัติตรวจแล้ว — ใช้ "ปลดระวาง" แทน (ประวัติจะหายถาวรถ้าลบ)', old.name
      using errcode = '23503';
  end if;
  return old;
end $$;

drop trigger if exists trg_jig_delete_guard on public.jigs;
create trigger trg_jig_delete_guard before delete on public.jigs
  for each row execute function public.fn_jig_delete_guard();

-- ── ย้อนกลับ (revert โค้ดก่อน แล้วค่อยรัน) ──
-- drop trigger if exists trg_jig_delete_guard on public.jigs;
-- drop function if exists public.fn_jig_delete_guard();
-- alter table public.jigs drop column if exists retired_at;
