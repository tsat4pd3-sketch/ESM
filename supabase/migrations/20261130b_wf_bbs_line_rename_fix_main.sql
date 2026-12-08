-- ═══════════════════════════════════════════════════════════════════════════════════════
-- 🔁 BBS/ใบงาน: ชื่อไลน์เก่าค้างหลังเปลี่ยนชื่อไลน์ (Main · ewhdfqwfwofivojtsizn · จอ Supabase "MAIN") · 2026-11-30
-- คำสั่ง user 30/11 "ไล่แก้ใบ BBS ที่ค้างก่อน" + เคาะทางแก้รายใบ (AskUserQuestion 30/11)
-- 📄 docs/modules/e-workflow.md §ชื่อไลน์เปลี่ยนแล้วใบรอบค้าง · docs/modules/org-hierarchy.md §กฎเหล็ก rename
--
-- ต้นเหตุ: `handleRenameLine` (LineSetup.jsx) ไล่แก้ line_name ~40 ตาราง แต่ไม่รวม bbs_sheets / wf_grid_sheets / wf_instances
--   ⇒ ใบรอบ ต.ค. ที่ระบบเปิดเอง 26/11 ใช้ชื่อไลน์เก่า → wf_line_candidates หาไลน์ไม่เจอ → ค้างที่ขั้นแรก 4 ใบ
--   (ไลน์ id 9: LINE ASSY TSRA → ASSEMBLY 1 → Assembly Line D - GWM&RA · id 54: TSRA-1 → Line D4 - BRK FRT BMPR ·
--    id 21: Rework - PD1 → Finishing - PD1)
--
-- 1) function ใหม่ wf_rename_line_refs(old, new) — LineSetup เรียกตอนเปลี่ยนชื่อไลน์ (กันเกิดซ้ำ)
--    · wf_grid_sheets: เปลี่ยนชื่อเฉพาะใบที่ยังไม่ถูกล็อก (ใบที่เซ็นแล้ว = บันทึก คงชื่อเดิม) · ชนใบชื่อใหม่รอบเดียวกัน = ข้าม + นับ
--    · wf_instances: เฉพาะใบที่ยังเดิน (in_progress/returned) · แก้ line_name/subject_key/title/data.line/section
--      ใบที่ค้างหาผู้อนุมัติไม่ได้ + ไม่มีงานเปิด ⇒ หาผู้อนุมัติใหม่ (wf_open_step)
--    · bbs_sheets (ข้อมูล BBS เดิม): เปลี่ยนชื่อทั้งหมด
-- 2) แก้ข้อมูลครั้งเดียว 4 ใบ (สำรองทุกแถวที่แตะไว้ใน schema archive ก่อน):
--    · Rework - PD1 ต.ค. → ย้ายเป็น Finishing - PD1 (ใบ ต.ค. ชื่อใหม่ไม่มี) ⇒ BBS-2611-009 เดินต่อ
--    · ASSEMBLY 1 / LINE ASSY TSRA ต.ค. → ช่องที่ใบ Assembly Line D ต.ค. ยังไม่มี (2 ช่อง) เติมเข้าไป · ช่องที่ต่างกัน
--      ใช้ค่าในใบ Assembly Line D (บันทึกทีหลัง) · ยกเลิก BBS-2611-012 / BBS-2611-001 · ย้ายใบตารางเก่าไป archive
--    · TSRA-1 ต.ค. → user: ไม่ใช่ไลน์เดียวกับ D4 ⇒ ยกเลิก BBS-2611-002 · ย้ายใบตารางไป archive
--    🔴 ทำไมต้องย้ายใบตารางเก่าออกจาก public: wf_bound_scan เปิดรอบใหม่ให้ใบตารางที่ "ไม่มีใบงานที่ยังเดิน"
--       (ยกเลิกไม่นับ) ทุกคืนจนครบ 40 วันหลังปิดรอบ ⇒ ถ้าทิ้งไว้ ใบค้างจะเกิดใหม่ทุกวันถึง ~10/12
--
-- ROLLBACK ข้อมูล (ย้อนได้ทั้งหมดจากตารางสำรอง):
--   insert into public.wf_grid_sheets select * from archive.bk_wf_bbsfix_20261130_sheets where id not in (select id from public.wf_grid_sheets);
--   insert into public.wf_grid_cells  select * from archive.bk_wf_bbsfix_20261130_cells  where id not in (select id from public.wf_grid_cells);
--   delete from public.wf_grid_cells where id in (select id from archive.bk_wf_bbsfix_20261130_added);
--   update public.wf_grid_sheets s set line_name = b.line_name from archive.bk_wf_bbsfix_20261130_sheets b where s.id = b.id;
--   update public.wf_instances i set status = b.status, closed_at = b.closed_at, line_name = b.line_name, subject_key = b.subject_key,
--          title = b.title, data = b.data, section = b.section, step_rev = b.step_rev, blocked_reason = b.blocked_reason
--     from archive.bk_wf_bbsfix_20261130_inst b where i.id = b.id;
--   drop function if exists public.wf_rename_line_refs(text, text);
-- ═══════════════════════════════════════════════════════════════════════════════════════

create or replace function public.wf_rename_line_refs(p_old text, p_new text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_old text := btrim(coalesce(p_old, '')); v_new text := btrim(coalesce(p_new, ''));
        s record; i record; n_sheet int := 0; n_sheet_skip int := 0; n_sheet_locked int := 0;
        n_inst int := 0; n_inst_skip int := 0; n_reopen int := 0; n_bbs int := 0; v_sec text; v_key text;
begin
  -- ปุ่มเปลี่ยนชื่อไลน์ = line_setup:edit (คีย์เดียวกับปุ่มบนจอ) · ไม่มี JWT (migration/service) = ผ่าน
  if auth.uid() is not null and not has_perm('line_setup:edit') then raise exception 'ไม่มีสิทธิ์แก้ทะเบียนไลน์ (line_setup:edit)'; end if;
  if v_old = '' or v_new = '' or v_old = v_new then return jsonb_build_object('skipped', true); end if;
  select section into v_sec from production_lines where name = v_new limit 1;

  for s in select id, def_key, period_from from wf_grid_sheets where line_name = v_old loop
    if wf_grid_locked(s.def_key, v_old, s.period_from) is not null then n_sheet_locked := n_sheet_locked + 1; continue; end if;
    if exists (select 1 from wf_grid_sheets x where x.def_key = s.def_key and x.line_name = v_new and x.period_from = s.period_from) then
      n_sheet_skip := n_sheet_skip + 1; continue;
    end if;
    update wf_grid_sheets set line_name = v_new, section = coalesce(v_sec, section) where id = s.id;
    n_sheet := n_sheet + 1;
  end loop;

  for i in select * from wf_instances where line_name = v_old and status in ('in_progress', 'returned') loop
    v_key := case when i.subject_key like v_old || '|%' then v_new || substr(i.subject_key, length(v_old) + 1) else i.subject_key end;
    if v_key is not null and exists (select 1 from wf_instances x where x.def_id = i.def_id and x.subject_key = v_key and x.id <> i.id
                                        and x.status in ('in_progress', 'returned', 'approved')) then
      n_inst_skip := n_inst_skip + 1; continue;
    end if;
    update wf_instances set line_name = v_new, subject_key = v_key, title = replace(title, v_old, v_new),
           data = case when data ? 'line' then jsonb_set(data, '{line}', to_jsonb(v_new)) else data end,
           section = coalesce(v_sec, section), updated_at = now()
     where id = i.id;
    n_inst := n_inst + 1;
    if i.status = 'in_progress' and i.blocked_reason is not null
       and not exists (select 1 from wf_tasks t where t.instance_id = i.id and t.status = 'open') then
      perform wf_open_step(i.id);
      n_reopen := n_reopen + 1;
    end if;
  end loop;

  update bbs_sheets set line_name = v_new where line_name = v_old;
  get diagnostics n_bbs = row_count;

  return jsonb_build_object('sheets', n_sheet, 'sheets_conflict', n_sheet_skip, 'sheets_locked', n_sheet_locked,
                            'instances', n_inst, 'instances_conflict', n_inst_skip, 'reassigned', n_reopen, 'bbs_sheets', n_bbs);
end $$;
revoke all on function public.wf_rename_line_refs(text, text) from public, anon;
grant execute on function public.wf_rename_line_refs(text, text) to authenticated;

-- ─── แก้ข้อมูลครั้งเดียว (idempotent: รันซ้ำแล้วไม่ทำซ้ำ) ───────────────────────────────────
do $$
declare
  asm_new uuid; old_ids uuid[]; inst_ids uuid[]; r jsonb;
  who text := 'ระบบ (แก้ข้อมูล 30/11 · ชื่อไลน์เปลี่ยนแล้วใบค้าง)';
begin
  if exists (select 1 from pg_tables where schemaname = 'archive' and tablename = 'bk_wf_bbsfix_20261130_sheets') then
    raise notice 'แก้ไปแล้ว — ข้าม'; return;
  end if;

  select array_agg(id) into old_ids from wf_grid_sheets
   where def_key = 'bbs_grid' and period_from = '2026-10-01' and line_name in ('LINE ASSY TSRA', 'ASSEMBLY 1', 'TSRA-1', 'Rework - PD1');
  select array_agg(id) into inst_ids from wf_instances where doc_no in ('BBS-2611-001', 'BBS-2611-002', 'BBS-2611-009', 'BBS-2611-012');
  select id into asm_new from wf_grid_sheets where def_key = 'bbs_grid' and period_from = '2026-10-01' and line_name = 'Assembly Line D - GWM&RA';

  -- สำรอง
  execute 'create table archive.bk_wf_bbsfix_20261130_sheets as select * from public.wf_grid_sheets where id = any($1)' using old_ids;
  execute 'create table archive.bk_wf_bbsfix_20261130_cells as select * from public.wf_grid_cells where sheet_id = any($1)' using old_ids;
  execute 'create table archive.bk_wf_bbsfix_20261130_inst as select * from public.wf_instances where id = any($1)' using inst_ids;

  -- ① Rework - PD1 → Finishing - PD1 (ฟังก์ชันเดียวกับที่ LineSetup จะใช้)
  r := wf_rename_line_refs('Rework - PD1', 'Finishing - PD1');
  raise notice 'rename Rework - PD1 → %', r;

  -- ② ช่องที่ใบ Assembly Line D ต.ค. ยังไม่มี → เติม (ค่าที่ต่างกันคงของใบใหม่)
  create table archive.bk_wf_bbsfix_20261130_added (id uuid);
  with ins as (
    insert into wf_grid_cells (sheet_id, row_key, col, mark, item_seq, note, source, updated_by_uid, updated_by_name, created_at, updated_at)
    select asm_new, c.row_key, c.col, c.mark, c.item_seq, c.note, c.source, c.updated_by_uid, c.updated_by_name, c.created_at, c.updated_at
      from wf_grid_cells c join wf_grid_sheets s on s.id = c.sheet_id
     where s.id = any(old_ids) and s.line_name in ('ASSEMBLY 1', 'LINE ASSY TSRA')
    on conflict (sheet_id, row_key, col) do nothing
    returning id)
  insert into archive.bk_wf_bbsfix_20261130_added select id from ins;

  -- ③ ยกเลิกใบที่ไม่ใช้แล้ว (มีเหตุผล · ไม่ลบใบ)
  update wf_tasks set status = 'cancelled', done_at = now()
   where instance_id in (select id from wf_instances where doc_no in ('BBS-2611-001', 'BBS-2611-002', 'BBS-2611-012')) and status = 'open';
  insert into wf_actions (instance_id, step_index, action, comment, actor_name)
  select i.id, i.current_step, 'cancel',
         case i.doc_no when 'BBS-2611-002' then 'ไลน์ TSRA-1 เลิกใช้แล้ว (ไม่ใช่ไลน์เดียวกับ Line D4 — user ยืนยัน 30/11) · ข้อมูลเก็บที่ archive.bk_wf_bbsfix_20261130_cells'
                       else 'ไลน์นี้เปลี่ยนชื่อเป็น Assembly Line D - GWM&RA · รวมข้อมูล ต.ค. เข้าใบชื่อใหม่แล้ว (30/11)' end,
         who
    from wf_instances i where i.doc_no in ('BBS-2611-001', 'BBS-2611-002', 'BBS-2611-012') and i.status = 'in_progress';
  update wf_instances set status = 'cancelled', closed_at = now(), step_rev = step_rev + 1, updated_at = now()
   where doc_no in ('BBS-2611-001', 'BBS-2611-002', 'BBS-2611-012') and status = 'in_progress';

  -- ④ ย้ายใบตารางเก่า 3 ใบออกจาก public (กันรอบสแกนเปิดใบค้างซ้ำ) — ข้อมูลอยู่ใน archive ครบ
  delete from wf_grid_sheets where id = any(old_ids) and line_name in ('ASSEMBLY 1', 'LINE ASSY TSRA', 'TSRA-1');
end $$;

-- ── ตรวจผล ──────────────────────────────────────────────────────────────────────────────
-- select doc_no, status, line_name, blocked_reason from wf_instances where doc_no in ('BBS-2611-001','BBS-2611-002','BBS-2611-009','BBS-2611-012');
-- select count(*) from wf_instances where status = 'in_progress' and blocked_reason is not null;   -- ต้อง 0
