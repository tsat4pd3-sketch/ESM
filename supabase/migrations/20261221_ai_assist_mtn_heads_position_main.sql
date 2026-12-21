-- 🤖 ผู้ช่วย AI หัวหน้าช่าง — เพิ่มเงื่อนไขตำแหน่ง · Project: MAIN ("MAIN" · ewhdfqwfwofivojtsizn)
-- 2026-12-21 · คำสั่ง user "เอาคนที่ไม่ใช่หัวหน้าออก" — ธุรการ/ช่างที่ได้มาเพราะเป็นแอดมินหน่วยงาน
-- ใช้ profiles.position (ตำแหน่งที่ปฏิบัติงานจริง) · ว่าง = ไม่ได้ · กฎฝั่งจอ: src/utils/permissions.js MTN_HEAD_POS (มีเทส)
-- idempotent · ไม่แตะ RLS / has_perm / สิทธิ์อื่นของแอดมินหน่วยงาน
create or replace function public.can_ai_assist()
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select has_perm('ai:assist') or (
    has_perm('ai:assist_mtn')
    and exists (select 1 from profiles p where p.id = auth.uid()
      and p.section ~* '(mtn|maint|ซ่อม)' and p.account_kind is distinct from 'shared'
      and p.position in ('engineer', 'line_leader', 'dept_head', 'section_head', 'manager')));
$$;

-- ── ตรวจหลังรัน (MAIN) — ต้องได้ 7 ──
-- select count(*) from profiles p where p.role <> 'admin' and p.section ~* '(mtn|maint|ซ่อม)'
--   and p.account_kind is distinct from 'shared' and (p.role = 'supervisor' or p.is_dept_admin)
--   and p.position in ('engineer', 'line_leader', 'dept_head', 'section_head', 'manager');
-- ── Rollback (MAIN): รัน create function ใน 20261221_ai_assist_mtn_heads_main.sql ซ้ำ
