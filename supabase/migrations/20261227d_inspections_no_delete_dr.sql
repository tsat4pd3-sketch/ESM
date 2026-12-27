-- 🔒 DR ("Product DB" · eyhclzkifitbhbljgoav) — ผลตรวจ PM/AM ลบไม่ได้ (27/12 · คำสั่ง user "ไม่ให้ลบผลตรวจ PM/AM")
--    หน้าจอไม่มีปุ่มลบอยู่แล้ว · policy เดิมเปิดให้ลบตรงได้ (allow_all) จึงกันที่ฐาน · รันซ้ำได้
--    ยังลบได้ = หัวใบที่ไม่มีผลสักจุด (โค้ดเก็บกวาดเองเมื่อบันทึกผลรายจุดล้ม · PMCheckData / AmStationSheet)
--    ไม่แตะ: ลบจุดตรวจที่หน้าตั้งค่า (มีหน้าต่างเตือนเดิม) ยังลบผลของจุดนั้นตาม (cascade)
create or replace function public.fn_inspection_delete_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'inspections' then
    if exists (select 1 from public.inspection_results r where r.inspection_id = old.id) then
      raise exception 'ลบผลตรวจ PM/AM ไม่ได้' using errcode = '42501';
    end if;
  elsif pg_trigger_depth() = 1 then   -- ลบผลรายจุดตรงๆ (ไม่ใช่ cascade)
    raise exception 'ลบผลตรวจ PM/AM ไม่ได้' using errcode = '42501';
  end if;
  return old;
end $$;
drop trigger if exists trg_inspection_delete_guard on public.inspections;
create trigger trg_inspection_delete_guard before delete on public.inspections for each row execute function public.fn_inspection_delete_guard();
drop trigger if exists trg_inspection_delete_guard on public.inspection_results;
create trigger trg_inspection_delete_guard before delete on public.inspection_results for each row execute function public.fn_inspection_delete_guard();
-- ย้อนกลับ: drop trigger trg_inspection_delete_guard on public.inspections; drop trigger trg_inspection_delete_guard on public.inspection_results; drop function public.fn_inspection_delete_guard();
