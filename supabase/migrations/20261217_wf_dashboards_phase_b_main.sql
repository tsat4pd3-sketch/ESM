-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 📊 แดชบอร์ดลากวาง เฟส B แบบ Power BI — Main project `ewhdfqwfwofivojtsizn` (จอ Supabase "MAIN")
-- 2026-12-17 · user: "เริ่มเฟส B" (แผน 20 ข้อ ข้อ 10–16 · เฟส B = "เพิ่มช่องในตารางแดชบอร์ด (migration 1 ไฟล์)")
--
-- เพิ่ม 2 คอลัมน์ใน `wf_dashboards` (ของเดิมไม่แตะ — แถวเก่าได้ค่าว่าง = หน้าตาเท่าเดิม):
--   settings    jsonb   = { pages:[{id,name}], defaults:{...ค่าตัวกรองใน URL}, bookmarks:[{id,name,params}], theme, mobile:{order,hidden} }
--                         รูปข้างใน/ค่าที่ใช้ได้ = src/utils/wfDashLayout.js (normSettings)
--   share_users uuid[]  = แชร์ให้รายคน (profiles.id) — เพิ่มจาก role/ส่วนงาน
-- เปลี่ยน `wf_dash_can_see` เป็น 4 อาร์กิวเมนต์ (+ p_users) แล้วสร้าง policy select ใหม่ · ตัว 3 อาร์กิวเมนต์เดิมลบทิ้ง
--   ใครเห็น: ผู้สร้าง · admin · มีสิทธิ์ wf:dash_design · role อยู่ใน share_roles · ส่วนงานบ้านอยู่ใน share_sections · **id อยู่ใน share_users (ใหม่)**
--   ใครแก้/ลบ/สร้าง = เหมือนเดิม (ไม่แตะ policy insert/update/delete) · ทำสำเนา = insert แถวใหม่ (ต้องมี wf:dash_design เหมือนสร้าง)
--   🔴 แชร์ "ผังการ์ด" ไม่ได้แปลว่าเห็นใบเพิ่ม — เลขในการ์ดนับเฉพาะใบที่คนดูเห็นอยู่แล้ว (wf_can_see) เหมือนเดิม
--
-- ROLLBACK (ย้อนโค้ดก่อน แล้วค่อยรัน):
--   create or replace function public.wf_dash_can_see(p_roles text[], p_sections text[], p_owner uuid) ... (ตัวเดิมใน 20261204b_wf_dashboards_main.sql)
--   drop policy if exists wf_dashboards_select on public.wf_dashboards;
--   create policy wf_dashboards_select on public.wf_dashboards for select to authenticated
--     using ((select public.wf_dash_can_see(share_roles, share_sections, created_by)));
--   drop function if exists public.wf_dash_can_see(text[], text[], uuid, uuid[]);
--   alter table public.wf_dashboards drop column if exists settings, drop column if exists share_users;
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

alter table public.wf_dashboards
  add column if not exists settings jsonb not null default '{}'::jsonb,
  add column if not exists share_users uuid[] not null default '{}';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'wf_dashboards_settings_object') then
    alter table public.wf_dashboards add constraint wf_dashboards_settings_object check (jsonb_typeof(settings) = 'object');
  end if;
end $$;

-- ใครเห็นผังนี้ (security definer เพื่ออ่าน profiles ของผู้ดูเอง)
create or replace function public.wf_dash_can_see(p_roles text[], p_sections text[], p_owner uuid, p_users uuid[])
returns boolean language sql stable security definer set search_path to 'public' as $$
  select p_owner = auth.uid()
      or auth.uid() = any(coalesce(p_users, '{}'))
      or has_perm('wf:dash_design')
      or exists (select 1 from profiles p where p.id = auth.uid() and (
           p.role = 'admin'::user_role
           or p.role::text = any(coalesce(p_roles, '{}'))
           or (nullif(btrim(p.section), '') is not null and btrim(p.section) = any(coalesce(p_sections, '{}')))));
$$;
revoke all on function public.wf_dash_can_see(text[], text[], uuid, uuid[]) from public, anon;
grant execute on function public.wf_dash_can_see(text[], text[], uuid, uuid[]) to authenticated;

drop policy if exists wf_dashboards_select on public.wf_dashboards;
create policy wf_dashboards_select on public.wf_dashboards for select to authenticated
  using ((select public.wf_dash_can_see(share_roles, share_sections, created_by, share_users)));

-- ตัวเดิม 3 อาร์กิวเมนต์ไม่มีใครใช้แล้ว (policy ย้ายไปตัวใหม่ข้างบน)
drop function if exists public.wf_dash_can_see(text[], text[], uuid);

-- ตรวจหลังลง:
-- select column_name, data_type, column_default from information_schema.columns where table_name = 'wf_dashboards' and column_name in ('settings','share_users');  -- 2 แถว
-- select pg_get_expr(polqual, polrelid) from pg_policy where polname = 'wf_dashboards_select';   -- มี share_users
-- select count(*) from pg_proc where proname = 'wf_dash_can_see';                                -- 1
-- select count(*) from pg_policies where tablename = 'wf_dashboards';                            -- 4
