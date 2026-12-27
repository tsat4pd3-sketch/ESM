-- 🔐 กันผู้ใช้แก้ตำแหน่งของบัญชีตัวเอง · Project: MAIN ("MAIN" · ewhdfqwfwofivojtsizn)
-- 2026-12-21 · คำสั่ง user "ปิดช่องโหว่แก้ตำแหน่งตัวเองเลย"
-- profiles.position ใช้ตัดสินสิทธิ์แล้ว (เซ็นใบ MO · อนุมัติใบตรวจ · can_ai_assist) แต่ไม่อยู่ในด่าน ⇒ ยิง API ตรงตั้งเองได้
-- คัดลอกของเดิม (20261113) ครบ + เติมบล็อกเดียว · จอที่แก้ตำแหน่งมีที่ /add-user (admin) ที่เดียว · idempotent
create or replace function public.protect_profile_role()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  v_is_admin boolean;
begin
  if auth.uid() is null then return new; end if;
  v_is_admin := current_user_role() is not distinct from 'admin'::user_role;
  if v_is_admin then return new; end if;
  if new.id is distinct from auth.uid() then raise exception 'Only admin can edit another user profile'; end if;
  if new.role is distinct from old.role then raise exception 'Only admin can change a user role'; end if;
  if new.is_dept_admin is distinct from old.is_dept_admin then raise exception 'Only admin can change dept-admin flag'; end if;
  if new.sections is distinct from old.sections then raise exception 'Only admin can change section scope'; end if;
  if new.section is distinct from old.section then raise exception 'Only admin can change section'; end if;
  if new.line_id is distinct from old.line_id then raise exception 'Only admin can change line scope'; end if;
  if new.team is distinct from old.team then raise exception 'Only admin can change team'; end if;
  if new.mtn_teams is distinct from old.mtn_teams then raise exception 'Only admin can change maintenance teams'; end if;
  if new.employee_id is distinct from old.employee_id then raise exception 'Only admin can link a profile to an employee'; end if;
  if new.scope_depth is distinct from old.scope_depth then raise exception 'Only admin can change scope depth'; end if;
  if new.scope_depth_src is distinct from old.scope_depth_src then raise exception 'Only admin can change scope-depth source'; end if;
  if new.account_kind is distinct from old.account_kind then raise exception 'Only admin can change account kind'; end if;
  if new.org_node_id is distinct from old.org_node_id then raise exception 'Only admin can change org affiliation'; end if;
  if new.resp_cost_centers is distinct from old.resp_cost_centers then raise exception 'Only admin can change responsible cost centers'; end if;
  if new.all_units is distinct from old.all_units then raise exception 'Only admin can change cross-unit pass'; end if;
  if new.position is distinct from old.position then raise exception 'Only admin can change position'; end if;
  return new;
end;
$function$;

-- ── ตรวจหลังรัน (MAIN) — ต้องได้ true ──
-- select prosrc like '%new.position is distinct from old.position%' from pg_proc where proname = 'protect_profile_role';
-- ── Rollback (MAIN): รัน create function protect_profile_role ใน 20261113_role_scope_p1_main.sql ซ้ำ
