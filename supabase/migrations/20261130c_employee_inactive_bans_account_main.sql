-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- 🔒 พนักงานพ้นสภาพ = บัญชีถูกปิดอัตโนมัติ (2026-11-30 · คำสั่ง user "ทำข้อ 1" จากรายการรื้อสิทธิ์ตามมาตรฐาน)
--
-- ที่มา (ISO 27001 A.5.18 · วงจรชีวิตสิทธิ์ "พ้นสภาพ = ถอนทันที"): วัด 30/11 มี 3 บัญชีของพนักงานที่ HR ตั้ง
--   `employees.is_active=false` แล้วแต่ยัง login ได้ · ระบบไม่มีคอลัมน์ "ปิดบัญชี" (ปิด = ลบผ่าน edge delete-user เท่านั้น
--   ซึ่งลบไม่ได้ถ้ามีประวัติผูก) ⇒ ต้องมีทาง "ปิดแต่เก็บประวัติ"
-- กลไก: trigger บน `employees` เมื่อ `is_active` เปลี่ยน
--   · true→false: ตั้ง `auth.users.banned_until` = +100 ปี (GoTrue ปฏิเสธ login/refresh token) + ลบ `auth.sessions`
--     (ตัดเครื่องที่ยัง login ค้างทันที · refresh_tokens cascade) + ติดป้าย `raw_app_meta_data.esm_auto_ban`
--   · false→true: ปลดแบน **เฉพาะบัญชีที่ป้ายบอกว่าระบบแบนเอง** (แบนที่ตั้งมือ/ด้วยเหตุอื่นไม่แตะ)
--   · ห้ามทับการแบนที่มีอยู่แล้ว (`banned_until is null` เท่านั้น)
--   · ไม่แตะ `profiles` — trigger `protect_profile_role` บล็อกคนไม่ใช่ admin แก้ profiles ของคนอื่น (HR ที่ตั้ง is_active ไม่ใช่ admin)
--     ⇒ profiles/role/ขอบเขตคงเดิมทั้งหมด เปิดใช้พนักงานกลับ = สิทธิ์เดิมกลับมาครบ
--   · ล้ม = โยน error ให้ HR เห็น (ห้ามล้มเหลวเงียบ) · การเปลี่ยน is_active ถูก audit อยู่แล้วที่ trg_audit ของ employees
-- ⚠️ จอที่เช็ค "บัญชีปิดอยู่ไหม" อ่าน `auth.users.banned_until` ผ่าน RPC admin-only (`get_auth_users`) เท่านั้น ห้ามเพิ่มคอลัมน์สำเนาใน profiles
-- ย้อนกลับ: drop trigger trg_employee_inactive_ban on public.employees; drop function public.fn_employee_inactive_ban();
--   update auth.users set banned_until = null, raw_app_meta_data = raw_app_meta_data - 'esm_auto_ban' - 'esm_auto_ban_at'
--    where raw_app_meta_data->>'esm_auto_ban' = 'employee_inactive';

create or replace function public.fn_employee_inactive_ban()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid;
begin
  if tg_op <> 'UPDATE' or new.is_active is not distinct from old.is_active then
    return new;
  end if;
  for v_uid in select p.id from public.profiles p where p.employee_id = new.id loop
    if coalesce(new.is_active, true) = false then
      update auth.users
         set banned_until = now() + interval '100 years',
             raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
               || jsonb_build_object('esm_auto_ban', 'employee_inactive', 'esm_auto_ban_at', now())
       where id = v_uid and banned_until is null;
      delete from auth.sessions where user_id = v_uid;
    else
      update auth.users
         set banned_until = null,
             raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'esm_auto_ban' - 'esm_auto_ban_at'
       where id = v_uid and raw_app_meta_data->>'esm_auto_ban' = 'employee_inactive';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.fn_employee_inactive_ban() from public;

drop trigger if exists trg_employee_inactive_ban on public.employees;
create trigger trg_employee_inactive_ban
  after update of is_active on public.employees
  for each row execute function public.fn_employee_inactive_ban();

-- backfill: บัญชีที่พนักงานพ้นสภาพอยู่แล้ววันนี้ (วัด 30/11 = 3 บัญชี) ให้ผ่านกติกาเดียวกัน
do $$
declare v_uid uuid;
begin
  for v_uid in
    select p.id from public.profiles p join public.employees e on e.id = p.employee_id
     where coalesce(e.is_active, true) = false
  loop
    update auth.users
       set banned_until = now() + interval '100 years',
           raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
             || jsonb_build_object('esm_auto_ban', 'employee_inactive', 'esm_auto_ban_at', now())
     where id = v_uid and banned_until is null;
    delete from auth.sessions where user_id = v_uid;
  end loop;
end $$;

-- ตรวจผล:
-- select p.full_name, u.banned_until is not null as banned, u.raw_app_meta_data->>'esm_auto_ban' as tag
--   from profiles p join employees e on e.id=p.employee_id join auth.users u on u.id=p.id where coalesce(e.is_active,true)=false;  -- banned=true ทุกแถว
-- select count(*) from auth.users where banned_until is not null;  -- = จำนวนบัญชีพ้นสภาพ (วันนี้ 3)
