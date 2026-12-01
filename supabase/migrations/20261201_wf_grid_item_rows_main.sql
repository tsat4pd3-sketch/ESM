-- ═══════════════════════════════════════════════════════════════════════════════════════
-- 📋 ใบตรวจแบบตาราง: แถว = "หัวข้อหน้าที่" แบ่งกลุ่มตามระดับ — Main `ewhdfqwfwofivojtsizn` (จอ Supabase "MAIN") · 2026-12-01
-- คำสั่ง user: ใบ "หน้าที่และความรับผิดชอบของหัวหน้างานประจำวัน" (APRON ASSY) ทำผ่าน e-Workflow
--   "ส่วนของตัวเองและทดแทนที่ต่ำกว่าได้กรณีที่ต่ำกว่าไม่มาทำงาน" · "เป็นแค่เอกสารบันทึกว่าทำรึยัง"
--
-- · ช่อง checkgrid ที่ `rows = 'items'` มี `groups[] = { key, title, tier, positions[], rows[] }`
-- · ติ๊กแถวของกลุ่มได้ = ตำแหน่ง (profiles.position) อยู่ในกลุ่มระดับ ≥ ระดับของกลุ่มนั้น · ไม่มี role ไหนข้าม (แม้ admin)
-- · ใบแถวพนักงาน (BBS ฯลฯ) = ไม่เปลี่ยน (ฟังก์ชันคืน true)
-- 🔴 ตรรกะต้องตรงกับ `canWriteGroup()` ใน src/utils/checkGrid.js
--
-- ROLLBACK: รัน policy 2 ตัวของ wf_grid_cells / wf_grid_row_notes จาก 20261126_wf_checkgrid_main.sql ซ้ำ
--           แล้ว drop function public.wf_grid_can_write_row(text, text);
-- ═══════════════════════════════════════════════════════════════════════════════════════

create or replace function public.wf_grid_can_write_row(p_def_key text, p_row_key text)
returns boolean language plpgsql stable security definer set search_path to 'public' as $$
declare f jsonb; gk text; g jsonb; my_pos text; my_tier int;
begin
  select x into f
    from wf_defs d join wf_versions v on v.id = d.current_version_id,
         jsonb_array_elements(coalesce(v.form_schema->'fields', '[]'::jsonb)) x
   where d.key = p_def_key and d.status = 'active' and x->>'type' = 'checkgrid'
   limit 1;
  if f is null or coalesce(f->>'rows', '') <> 'items' then return true; end if;   -- ใบแถวพนักงาน = พฤติกรรมเดิม
  gk := case when p_row_key like 'note:%' then substr(p_row_key, 6) else split_part(p_row_key, '.', 1) end;
  select x into g from jsonb_array_elements(coalesce(f->'groups', '[]'::jsonb)) x where x->>'key' = gk limit 1;
  if g is null then return false; end if;
  select position into my_pos from profiles where id = auth.uid();
  if my_pos is null then return false; end if;
  select max((x->>'tier')::int) into my_tier from jsonb_array_elements(coalesce(f->'groups', '[]'::jsonb)) x
   where coalesce(x->'positions', '[]'::jsonb) ? my_pos;
  return my_tier is not null and coalesce((g->>'tier')::int, 0) <= my_tier;
end $$;
revoke all on function public.wf_grid_can_write_row(text, text) from public, anon;
grant execute on function public.wf_grid_can_write_row(text, text) to authenticated;

drop policy if exists wf_grid_cells_write on public.wf_grid_cells;
create policy wf_grid_cells_write on public.wf_grid_cells for all to authenticated
  using (exists (select 1 from wf_grid_sheets s where s.id = sheet_id and wf_grid_can_write(s.def_key) and wf_grid_can_write_row(s.def_key, row_key)))
  with check (exists (select 1 from wf_grid_sheets s where s.id = sheet_id and wf_grid_can_write(s.def_key) and wf_grid_can_write_row(s.def_key, row_key)));
drop policy if exists wf_grid_notes_write on public.wf_grid_row_notes;
create policy wf_grid_notes_write on public.wf_grid_row_notes for all to authenticated
  using (exists (select 1 from wf_grid_sheets s where s.id = sheet_id and wf_grid_can_write(s.def_key) and wf_grid_can_write_row(s.def_key, row_key)))
  with check (exists (select 1 from wf_grid_sheets s where s.id = sheet_id and wf_grid_can_write(s.def_key) and wf_grid_can_write_row(s.def_key, row_key)));

-- ── ใบแรก: "หน้าที่และความรับผิดชอบของหัวหน้างานประจำวัน" (ใบกระดาษ APRON ASSY · user ส่งรูป 01/12) ─────────
--   กลุ่ม/ระดับ: หัวหน้ากลุ่ม (1 · ตำแหน่ง หัวหน้าไลน์/Head Shift) → หัวหน้าแผนก (2) → หัวหน้าส่วน (3)
--   สัญลักษณ์ตามใบ: / ปฏิบัติ · × ไม่ปฏิบัติ · สายเซ็นตามช่องท้ายใบ: จัดทำโดย → อนุมัติโดย (ปรับได้ที่หน้าออกแบบ)
--   ยกเลิก: update wf_defs set status = 'retired' where key = 'supv_duty_daily';
insert into public.doc_forms (doc_key, title, paper, paper_size, orientation, paper_basis, paper_unit, sig_blocks, used_route, footer_note, is_active)
values ('supv_duty_daily', 'หน้าที่และความรับผิดชอบของหัวหน้างานประจำวัน', 'A4 แนวตั้ง', 'A4', 'portrait', 'month', 'ไลน์ × เดือน',
        '["จัดทำโดย", "อนุมัติโดย"]'::jsonb, '/workflows?tab=grid&def=supv_duty_daily',
        'ในกรณีที่ไม่ปฏิบัติตาม 1. ทำการ OJT ตักเตือนด้วยวาจา 2. ให้ใบเตือนตามกฎบริษัท (ในกรณีหัวหน้าแผนก/หัวหน้ากลุ่มมีการลางาน สามารถทำหน้าที่ทดแทนกันได้)', true)
on conflict (doc_key) do nothing;

do $$
declare did uuid; vid uuid;
begin
  if exists (select 1 from wf_defs where key = 'supv_duty_daily') then return; end if;
  insert into wf_defs (key, name, description, owner_section, number_prefix, status)
  values ('supv_duty_daily', 'หน้าที่และความรับผิดชอบของหัวหน้างานประจำวัน',
          'บันทึกว่าหัวหน้างานทำหน้าที่ประจำวันแล้วหรือยัง (ใบกระดาษ APRON ASSY) · ติ๊กได้เฉพาะกลุ่มตัวเอง + กลุ่มที่ระดับต่ำกว่า', 'PD3', 'DUTY', 'draft')
  returning id into did;
  insert into wf_versions (def_id, version_no, form_schema, flow_schema, start_roles, status, published_at)
  values (did, 1,
    '{"fields": [{"key": "grid", "type": "checkgrid", "label": "หัวข้อบทบาทหน้าที่", "rows": "items", "recordPerm": "lpa:record",
       "docKey": "supv_duty_daily", "rowNote": false, "autofill": "", "alertEvent": "", "itemsTitle": "", "items": [],
       "marks": [{"key": "ok", "glyph": "/", "label": "ปฏิบัติตามหน้าที่ความรับผิดชอบ", "color": "green"},
                 {"key": "ng", "glyph": "×", "label": "ไม่ปฏิบัติตามหน้าที่ความรับผิดชอบ", "color": "red"}],
       "groups": [
         {"key": "dept", "title": "หัวหน้าแผนก", "tier": 2, "positions": ["dept_head"], "note": true, "rows": [
           {"key": "r1", "text": "ประชุมและตรวจเช็คคำสั่งการผลิต"},
           {"key": "r2", "text": "ตรวจสอบการจัดเตรียมข้อมูลการผลิต/เครื่องจักรอุปกรณ์และควบคุมการผลิตให้ได้เป้าหมาย"},
           {"key": "r3", "text": "ตรวจสอบเอกสารบันทึกคุณภาพ ที่ใช้ในการผลิต"},
           {"key": "r4", "text": "รายงานปัญหาคุณภาพประจำวัน"},
           {"key": "r5", "text": "ตรวจสอบเอกสารบันทึกการผลิต"},
           {"key": "r6", "text": "Up date บอร์ดควบคุมการเปลี่ยนแปลง (4M)"}]},
         {"key": "group", "title": "หัวหน้ากลุ่ม", "tier": 1, "positions": ["line_leader", "t1"], "note": true, "rows": [
           {"key": "r1", "text": "จัดเตรียมความพร้อม, วัสดุอุปกรณ์, ชิ้นงาน ให้พร้อมปฏิบัติงาน"},
           {"key": "r2", "text": "ตรวจสอบเอกสารบันทึกการผลิต (PPM M/C, SOP, K/B)"},
           {"key": "r3", "text": "ตรวจสอบเอกสารบันทึกคุณภาพที่ใช้ในการผลิต (Check Sheet)"},
           {"key": "r4", "text": "ตรวจสอบการเริ่มผลิตชิ้นงานตัวแรกยืนยันคุณภาพตาม STD."},
           {"key": "r5", "text": "ตรวจสอบ เครื่องจักร เครื่องมือ อุปกรณ์ (POKAYOKE)"},
           {"key": "r6", "text": "ตรวจสอบการสวมใส่อุปกรณ์ป้องกันส่วนบุคคลของพนักงาน"},
           {"key": "r7", "text": "ควบคุมดูแลการปฏิบัติงานของพนักงานและฝึกอบรมสอนงานแก่พนักงานอย่างสม่ำเสมอ ให้สามารถปฏิบัติหน้าที่ได้อย่างถูกต้องตามขั้นตอนตามทักษะการทำงาน SKILL หน้างาน"}]},
         {"key": "section", "title": "ตรวจสอบภาพรวมโดยหัวหน้าส่วน", "tier": 3, "positions": ["section_head"], "note": false, "rows": [
           {"key": "r1", "text": "ตรวจสอบภาพรวมโดยหัวหน้าส่วน"}]}]}]}'::jsonb,
    '{"onReturn": "first", "binding": {"subject": "grid", "period": "month", "perShift": false}, "steps": [
       {"key": "prepare", "label": "จัดทำโดย", "kind": "ack", "sig_label": "จัดทำโดย",
        "assignee": {"rule": "perm_in_line", "perm": "lpa:record", "match": "line"}},
       {"key": "approve", "label": "อนุมัติโดย", "kind": "approve", "sig_label": "อนุมัติโดย",
        "assignee": {"rule": "perm_in_line", "perm": "lpa:manage", "match": "section"}}]}'::jsonb,
    '{}', 'published', now())
  returning id into vid;
  update wf_defs set current_version_id = vid, status = 'active' where id = did;
end $$;
