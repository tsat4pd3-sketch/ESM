-- ═══════════════════════════════════════════════════════════════════════════════════════
-- 🧩 e-Workflow — ปรับหน้าออกแบบให้ใช้ง่าย (Main · ewhdfqwfwofivojtsizn · จอ Supabase "MAIN") · 2026-11-30
-- คำสั่ง user 27/11 "user ที่ทดลองสร้างบอกว่าใช้งานยาก เข้าใจยาก" → "ทำทุกข้อเลย"
-- 📄 docs/modules/e-workflow.md §ปรับหน้าออกแบบ 30/11
--
-- 1) wf_check_data — รับช่องหลายค่า (array) เช่น "เครื่องจักร (หลายเครื่อง)"
--    เดิม: p_data->>key ของ array ว่าง = '[]' (ไม่ว่าง) ⇒ ช่องบังคับผ่านทั้งที่ไม่ได้เลือกอะไร
--    ใหม่: array ว่าง/มีแต่ค่าว่าง = ยังไม่กรอก · ช่องค่าเดียวพฤติกรรมเดิมเป๊ะ
-- 2) wf_preview_step (ใหม่) — "ขั้นนี้จะส่งถึงใคร กี่คน" ให้หน้าออกแบบโชว์ก่อนเผยแพร่
--    อ่านอย่างเดียว · ต้องถือ wf:design หรือ wf:publish · ตรรกะเดียวกับ wf_resolve (ใช้ส่วนงานตัวอย่างแทนผู้เปิดใบจริง)
--
-- ROLLBACK: รัน definition เดิมของ wf_check_data จาก 20261113b_e_workflow_phase1_main.sql
--           drop function if exists public.wf_preview_step(jsonb, text);
-- ═══════════════════════════════════════════════════════════════════════════════════════

create or replace function public.wf_check_data(p_form jsonb, p_data jsonb)
returns text language plpgsql immutable as $$
declare f jsonb; v text; t text; j jsonb;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then return 'ข้อมูลฟอร์มไม่ถูกต้อง'; end if;
  for f in select * from jsonb_array_elements(coalesce(p_form->'fields', '[]'::jsonb)) loop
    t := f->>'type';
    if t in ('heading','note','checkgrid') then continue; end if;
    j := p_data->(f->>'key');
    if j is not null and jsonb_typeof(j) = 'array' then
      -- ช่องหลายค่า: นับเฉพาะค่าที่ไม่ว่าง
      select nullif(string_agg(btrim(x), ','), '') into v
        from jsonb_array_elements_text(j) x where btrim(x) <> '';
    else
      v := nullif(btrim(coalesce(p_data->>(f->>'key'), '')), '');
    end if;
    if coalesce((f->>'required')::boolean, false) and v is null then
      return 'กรุณากรอก: ' || coalesce(f->>'label', f->>'key');
    end if;
    if v is not null and t = 'number' and v !~ '^-?[0-9]+(\.[0-9]+)?$' then
      return 'ต้องเป็นตัวเลข: ' || coalesce(f->>'label', f->>'key');
    end if;
    if v is not null and t = 'select' and not (coalesce(f->'options', '[]'::jsonb) ? v) then
      return 'ค่าที่เลือกไม่อยู่ในตัวเลือก: ' || coalesce(f->>'label', f->>'key');
    end if;
  end loop;
  return null;
end $$;

-- พรีวิวผู้รับงานของขั้น — p_section = ส่วนงานตัวอย่างของผู้เปิดใบ (หน้าออกแบบส่งส่วนงานเจ้าของใบ)
-- คืน { count, names[≤6], reason (ไม่มีใครรับ), note (คำอธิบายว่านับแบบไหน), total (เฉพาะ creator_head) }
create or replace function public.wf_preview_step(p_step jsonb, p_section text)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare
  r       jsonb := coalesce(p_step->'assignee', '{}'::jsonb);
  v_rule  text := r->>'rule';
  v_kind  text := coalesce(p_step->>'kind', 'approve');
  v_unit  text;
  v_lv    int := greatest(coalesce((r->>'levels')::int, 1), 1);
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_names text[];
  v_cnt   int;
  v_total int := 0;
  v_okp   int := 0;
  v_heads uuid[] := '{}';
  v_node  uuid; v_hits int; v_guard int; v_h uuid[];
  pr      record;
begin
  if not (has_perm('wf:design') or has_perm('wf:publish')) then raise exception 'ไม่มีสิทธิ์ออกแบบใบงาน'; end if;
  if v_rule is null or v_rule = '' then
    return jsonb_build_object('count', 0, 'names', '[]'::jsonb, 'reason', 'ยังไม่ได้เลือกว่าใครทำขั้นนี้');
  end if;
  if v_rule = 'creator' then
    if v_kind = 'approve' then return jsonb_build_object('count', 0, 'names', '[]'::jsonb, 'reason', 'ขั้นอนุมัติให้ผู้เปิดใบอนุมัติเองไม่ได้ — เปลี่ยนเป็น "รับทราบ" หรือเลือกผู้อนุมัติอื่น'); end if;
    return jsonb_build_object('count', 1, 'names', jsonb_build_array('ผู้เปิดใบ'), 'note', 'ส่งกลับไปให้ผู้เปิดใบกดรับทราบ');
  elsif v_rule = 'person' then
    select array_agg(p.full_name) into v_names from profiles p
     where p.id = nullif(r->>'profile_id', '')::uuid and coalesce(p.account_kind, '') <> 'shared';
    if v_names is null then return jsonb_build_object('count', 0, 'names', '[]'::jsonb, 'reason', 'ยังไม่ได้เลือกคน หรือบัญชีนี้ใช้ไม่ได้'); end if;
    return jsonb_build_object('count', 1, 'names', to_jsonb(v_names));
  elsif v_rule in ('perm_in_unit', 'perm_in_line') then
    if nullif(btrim(coalesce(r->>'perm', '')), '') is null then
      return jsonb_build_object('count', 0, 'names', '[]'::jsonb, 'reason', 'ยังไม่ได้เลือกผู้อนุมัติ');
    end if;
    v_unit := case when v_rule = 'perm_in_line' or coalesce(r->>'unit', 'instance') = 'instance' then p_section else r->>'unit' end;
    if nullif(btrim(coalesce(v_unit, '')), '') is null then
      return jsonb_build_object('count', 0, 'names', '[]'::jsonb, 'reason', 'ยังไม่ได้เลือกส่วนงาน');
    end if;
    select count(*), (array_agg(p.full_name order by p.full_name))[1:6] into v_cnt, v_names from profiles p
     where btrim(coalesce(p.section, '')) = btrim(v_unit) and coalesce(p.account_kind, '') <> 'shared'
       and wf_profile_has_perm(p.id, r->>'perm');
    if coalesce(v_cnt, 0) = 0 then
      return jsonb_build_object('count', 0, 'names', '[]'::jsonb, 'reason', format('ส่วนงาน %s ไม่มีใครถือสิทธิ์นี้ — ใบจะค้างที่ขั้นนี้', v_unit));
    end if;
    return jsonb_build_object('count', v_cnt, 'names', to_jsonb(v_names),
      'note', case when v_rule = 'perm_in_line' then format('ตัวอย่างส่วนงาน %s · ใบจริงแคบลงตามไลน์ของใบ', v_unit)
                   when coalesce(r->>'unit', 'instance') = 'instance' then format('ตัวอย่างเมื่อผู้เปิดใบอยู่ส่วนงาน %s · ใครกดก่อนก็ได้', v_unit)
                   else 'ใครกดก่อนก็ได้' end);
  elsif v_rule = 'creator_head' then
    if nullif(btrim(coalesce(p_section, '')), '') is null then
      return jsonb_build_object('count', 0, 'names', '[]'::jsonb, 'reason', 'ยังไม่ได้เลือกส่วนงานเจ้าของใบ');
    end if;
    -- ลองไล่ผังให้ทุกคนในส่วนงานตัวอย่าง: กี่คนจะหาหัวหน้าเจอ
    for pr in select p.id, p.org_node_id from profiles p
               where btrim(coalesce(p.section, '')) = btrim(p_section) and coalesce(p.account_kind, '') <> 'shared' loop
      v_total := v_total + 1;
      v_node := pr.org_node_id; v_hits := 0; v_guard := 0;
      while v_node is not null and v_guard < 20 loop
        v_guard := v_guard + 1;
        select array_agg(distinct a.profile_id) into v_h from org_assignments a join profiles p on p.id = a.profile_id
         where a.org_node_id = v_node and a.profile_id <> pr.id and coalesce(p.account_kind, '') <> 'shared'
           and a.kind in ('head', 'acting') and (a.starts_on is null or a.starts_on <= v_today)
           and (a.ends_on is null or a.ends_on >= v_today);
        if v_h is not null then
          v_hits := v_hits + 1;
          if v_hits >= v_lv then v_okp := v_okp + 1; v_heads := v_heads || v_h; exit; end if;
        end if;
        select n.parent_id into v_node from org_nodes n where n.id = v_node;
      end loop;
    end loop;
    select (array_agg(distinct p.full_name))[1:6] into v_names from profiles p where p.id = any(v_heads);
    if v_okp = 0 then
      return jsonb_build_object('count', 0, 'names', '[]'::jsonb, 'total', v_total,
        'reason', format('ผังองค์กรยังไม่ได้ตั้งหัวหน้าให้ส่วนงาน %s — ใบจะค้างที่ขั้นนี้ทุกใบ (ตั้งที่ /org-setup หรือเลือกผู้อนุมัติแบบอื่น)', p_section));
    end if;
    return jsonb_build_object('count', coalesce(array_length(v_names, 1), 0), 'names', to_jsonb(v_names), 'total', v_total, 'ok_people', v_okp,
      'note', case when v_okp < v_total then format('หาหัวหน้าเจอ %s จาก %s คนในส่วนงาน %s — คนที่เหลือเปิดใบแล้วจะค้าง', v_okp, v_total, p_section)
                   else format('ทุกคนในส่วนงาน %s หาหัวหน้าเจอ', p_section) end);
  end if;
  return jsonb_build_object('count', 0, 'names', '[]'::jsonb, 'reason', 'กฎหาผู้อนุมัติไม่รู้จัก');
end $$;

revoke all on function public.wf_preview_step(jsonb, text) from public, anon;
grant execute on function public.wf_preview_step(jsonb, text) to authenticated;

-- ── ตรวจผล ─────────────────────────────────────────────────────────────────────────────
-- select public.wf_check_data('{"fields":[{"key":"m","type":"machine_multi","label":"เครื่อง","required":true}]}', '{"m":[]}');    -- 'กรุณากรอก: เครื่อง'
-- select public.wf_check_data('{"fields":[{"key":"m","type":"machine_multi","label":"เครื่อง","required":true}]}', '{"m":["SP-10"]}'); -- null
