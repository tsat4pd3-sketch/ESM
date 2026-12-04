-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 🔀 e-Workflow: แตกทางตามเงื่อนไข (ขั้นมี `when`) — Main project `ewhdfqwfwofivojtsizn` (จอ Supabase "MAIN")
-- 2026-12-03 · user: "อยากให้ e-workflow สร้าง workflow ใหม่ๆ ง่ายๆ แบบ Mendix" → เลือก "A + แตกทางตามเงื่อนไข" → "ทำชิ้น ① ต่อเลย"
--
-- แบบ: ผังที่จอวาดเป็น "แยกทาง" เก็บเป็นขั้นเส้นตรงเดิม + `when` ต่อขั้น (ไม่เพิ่มตาราง/คอลัมน์)
--   step.when = { "field": "<คีย์ช่อง select/yesno>", "op": "eq"|"ne", "value": "<ค่า>" }
--   ขั้นที่เงื่อนไขไม่ผ่าน = ข้าม (ไม่สร้างงาน) · `skip_if` เดิม (ใบ 4M ข้าม QA) ทำงานเหมือนเดิมเป๊ะ
--   ① wf_step_applies(step, data) · ② wf_next_step(flow, data, from) — ตัวเลือกขั้นถัดไปตัวเดียวของ engine
--   ③ wf_check_when(form, flow) — ด่านก่อนเผยแพร่ (ตรงกับ `validateDefDetailed` ฝั่งจอ · utils/wfSchema.js)
--   ④ wf_act: เดินขั้นถัดไปผ่าน wf_next_step (เดิม: ลูป skip_if ในตัว — ผลเท่าเดิมกับใบที่ไม่มี when)
--   ⑤ wf_start: ขั้นแรก = ขั้นแรกที่เงื่อนไขผ่าน · ไม่มีเลย = ไม่ให้เปิดใบ (fail-closed · ห้ามอนุมัติเองโดยไม่มีคนตรวจ)
--   ⑥ wf_resubmit: ส่งใหม่หาขั้นที่เงื่อนไขผ่าน · 🔴 ค่าช่องเงื่อนไขเปลี่ยน = เริ่มขั้นแรกเสมอ (กันเปลี่ยนทางหนีขั้นที่ส่งกลับ)
--   ⑦ wf_request_publish: เรียก wf_check_when (นอกนั้นเหมือนเดิมเป๊ะ)
--
-- ผลกับของเดิม: ใบที่ไม่มี `when` (ทุกใบที่มีอยู่วันนี้) เดินเหมือนเดิมทุกขั้น — ไม่มีข้อมูลถูกแตะ
-- ROLLBACK: คืน 4 ฟังก์ชันจาก archive.bk_fn_20261203_wf_branch (คอลัมน์ def — รันทั้งแถว) แล้ว
--   drop function if exists public.wf_check_when(jsonb, jsonb), public.wf_next_step(jsonb, jsonb, int), public.wf_step_applies(jsonb, jsonb);
--   (ถ้ามีใบงานที่ใช้ when เผยแพร่ไปแล้ว ให้เลิกใช้ใบนั้นก่อน — ฟังก์ชันเดิมไม่รู้จัก when จะเดินทุกขั้น)
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

-- ── สำรองฟังก์ชันที่จะแก้ ────────────────────────────────────────────────────────────────────────
create schema if not exists archive;
create table if not exists archive.bk_fn_20261203_wf_branch as
  select p.proname::text as name, pg_get_functiondef(p.oid) as def, now() as saved_at
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('wf_act', 'wf_start', 'wf_resubmit', 'wf_request_publish');

-- ── ① ขั้นนี้ต้องทำไหม (ตามข้อมูลใบ) ─────────────────────────────────────────────────────────────
create or replace function public.wf_step_applies(p_step jsonb, p_data jsonb)
returns boolean language plpgsql immutable set search_path = public as $$
declare w jsonb; v text;
begin
  if p_step is null then return false; end if;
  -- skip_if เดิม (ใบ 4M): ค่าตรง = ข้าม — เทียบแบบ jsonb เหมือน wf_act เดิมเป๊ะ
  if p_step ? 'skip_if' and (p_data->(p_step->'skip_if'->>'field')) is not distinct from (p_step->'skip_if'->'eq') then return false; end if;
  w := p_step->'when';
  if w is null or jsonb_typeof(w) = 'null' then return true; end if;
  v := coalesce(btrim(p_data->>(w->>'field')), '');
  if w->>'op' = 'ne' then return v <> coalesce(w->>'value', ''); end if;
  if w->>'op' = 'eq' then return v = coalesce(w->>'value', ''); end if;
  return false;   -- ตัวดำเนินการไม่รู้จัก = ไม่ทำขั้นนี้ (ด่านเผยแพร่กันไว้แล้ว)
end $$;

-- ── ② ขั้นถัดไปที่ต้องทำ ตั้งแต่ตำแหน่ง p_from (null = ไม่เหลือขั้น) ──────────────────────────────
create or replace function public.wf_next_step(p_flow jsonb, p_data jsonb, p_from int)
returns int language plpgsql immutable set search_path = public as $$
declare k int := greatest(coalesce(p_from, 0), 0); n int := jsonb_array_length(coalesce(p_flow->'steps', '[]'::jsonb));
begin
  while k < n loop
    if wf_step_applies(p_flow->'steps'->k, coalesce(p_data, '{}'::jsonb)) then return k; end if;
    k := k + 1;
  end loop;
  return null;
end $$;

-- ── ③ ด่านเงื่อนไขก่อนเผยแพร่ (คืนข้อความผิดข้อแรก / null) ────────────────────────────────────────
create or replace function public.wf_check_when(p_form jsonb, p_flow jsonb)
returns text language plpgsql immutable set search_path = public as $$
declare st jsonb; w jsonb; f jsonb; nm text; plain int := 0; has_when boolean := false;
begin
  for st in select * from jsonb_array_elements(coalesce(p_flow->'steps', '[]'::jsonb)) loop
    nm := coalesce(nullif(st->>'label', ''), st->>'key');
    w := st->'when';
    if w is null or jsonb_typeof(w) = 'null' then
      if not (st ? 'skip_if') then plain := plain + 1; end if;
      continue;
    end if;
    has_when := true;
    if p_flow ? 'binding' or p_flow ? 'record' then return format('ขั้น "%s" — ตั้งเงื่อนไขแยกทางได้เฉพาะใบฟอร์มทั่วไป', nm); end if;
    select x into f from jsonb_array_elements(coalesce(p_form->'fields', '[]'::jsonb)) x where x->>'key' = w->>'field' limit 1;
    if f is null then return format('ขั้น "%s" — เงื่อนไขอ้างช่องที่ไม่มีในฟอร์ม', nm); end if;
    if f->>'type' not in ('select', 'yesno') then return format('ขั้น "%s" — เงื่อนไขใช้ได้กับช่อง "ตัวเลือก" หรือ "ใช่/ไม่ใช่" เท่านั้น', nm); end if;
    if coalesce(w->>'op', '') not in ('eq', 'ne') then return format('ขั้น "%s" — รูปแบบเงื่อนไขไม่ถูกต้อง', nm); end if;
    if nullif(btrim(coalesce(w->>'value', '')), '') is null then return format('ขั้น "%s" — ยังไม่ได้เลือกค่าของเงื่อนไข', nm); end if;
    if f->>'type' = 'yesno' and w->>'value' not in ('yes', 'no') then return format('ขั้น "%s" — ค่าเงื่อนไขต้องเป็น ใช่/ไม่ใช่', nm); end if;
    if f->>'type' = 'select' and not exists (select 1 from jsonb_array_elements_text(coalesce(f->'options', '[]'::jsonb)) o where o = w->>'value') then
      return format('ขั้น "%s" — ค่าเงื่อนไข "%s" ไม่อยู่ในตัวเลือกของช่อง', nm, w->>'value');
    end if;
  end loop;
  if has_when and plain = 0 then return 'มีเงื่อนไขแยกทางแล้ว ต้องมีอย่างน้อย 1 ขั้นที่ไม่มีเงื่อนไข (ทุกใบต้องผ่านผู้อนุมัติอย่างน้อย 1 ขั้น)'; end if;
  return null;
end $$;

-- ── ④ wf_act — ขั้นถัดไปผ่าน wf_next_step (นอกนั้นเหมือนเดิมเป๊ะ) ──────────────────────────────────
create or replace function public.wf_act(p_task uuid, p_action text, p_comment text, p_expected_rev integer)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare t wf_tasks%rowtype; i wf_instances%rowtype; v wf_versions%rowtype; d wf_defs%rowtype; st jsonb; me profiles%rowtype; n int; uids uuid[]; notify jsonb := '[]'::jsonb;
        b jsonb; v_today date := (now() at time zone 'Asia/Bangkok')::date; k int;
begin
  if p_action not in ('approve', 'reject', 'return') then raise exception 'การกระทำไม่ถูกต้อง'; end if;
  select * into t from wf_tasks where id = p_task for update;
  if not found or t.status <> 'open' then raise exception 'งานนี้ปิดไปแล้ว — โหลดใหม่'; end if;
  if t.assignee_id <> auth.uid() then raise exception 'งานนี้ไม่ได้มอบให้คุณ'; end if;
  select * into i from wf_instances where id = t.instance_id for update;
  if i.step_rev <> p_expected_rev or i.status <> 'in_progress' or i.current_step is distinct from t.step_index then
    raise exception 'ใบนี้เปลี่ยนไปแล้ว (มีคนกดก่อน) — โหลดใหม่';
  end if;
  select * into v from wf_versions where id = i.version_id;
  select * into d from wf_defs where id = i.def_id;
  st := v.flow_schema->'steps'->t.step_index;
  n := jsonb_array_length(v.flow_schema->'steps');
  b := v.flow_schema->'binding';
  if b is not null and i.subject_key is not null then
    if p_action = 'return' then raise exception 'ใบรอบเอกสารส่งกลับแก้ไม่ได้ — ตีกลับพร้อมเหตุผลแทน (ผู้บันทึกแก้แล้วรอบใหม่จะเปิดเอง)'; end if;
    if p_action = 'approve' and coalesce(b->>'period', 'day') <> 'day' and i.period_to >= v_today then
      raise exception 'ยังไม่จบรอบ (ถึง %) — อนุมัติได้หลังจบรอบ', to_char(i.period_to, 'DD/MM/YYYY');
    end if;
  end if;
  if v.flow_schema ? 'record' and p_action = 'return' then
    raise exception 'ใบนี้ส่งกลับแก้ไม่ได้ — ตีกลับพร้อมเหตุผลแทน';
  end if;
  if p_action in ('reject', 'return') then
    if coalesce(st->>'kind', 'approve') = 'ack' then raise exception 'ขั้นรับทราบ ตีกลับ/ส่งกลับไม่ได้'; end if;
    if nullif(btrim(coalesce(p_comment, '')), '') is null then raise exception 'ต้องใส่เหตุผล'; end if;
  end if;
  select * into me from profiles where id = auth.uid();
  update wf_tasks set status = 'done', done_at = now() where id = t.id;
  update wf_tasks set status = 'cancelled', done_at = now() where instance_id = i.id and status = 'open' and id <> t.id;
  insert into wf_actions (instance_id, step_index, step_key, action, comment, actor_id, actor_name)
  values (i.id, t.step_index, t.step_key, p_action, nullif(btrim(p_comment), ''), me.id, me.full_name);
  if p_action = 'approve' then
    -- 🔀 ขั้นถัดไปที่ต้องทำตามข้อมูลใบ (skip_if เดิม + when ใหม่) · ไม่เหลือ = อนุมัติครบ
    k := wf_next_step(v.flow_schema, i.data, t.step_index + 1);
    if k is null then
      update wf_instances set status = 'approved', current_step = null, closed_at = now(), step_rev = step_rev + 1, updated_at = now() where id = i.id;
      notify := jsonb_build_array(jsonb_build_object('event', 'wf.closed', 'users', to_jsonb(array_remove(array[i.created_by], null)), 'text', format('%s %s อนุมัติครบแล้ว', d.name, i.doc_no)));
    else
      update wf_instances set current_step = k, step_rev = step_rev + 1, updated_at = now() where id = i.id;
      uids := wf_open_step(i.id);
      notify := jsonb_build_array(jsonb_build_object('event', 'wf.task_assigned', 'users', to_jsonb(uids), 'text', format('%s %s รอคุณ', d.name, i.doc_no)));
    end if;
  elsif p_action = 'reject' then
    update wf_instances set status = 'rejected', closed_at = now(), step_rev = step_rev + 1, updated_at = now() where id = i.id;
    notify := jsonb_build_array(jsonb_build_object('event', 'wf.closed', 'users', to_jsonb(array_remove(array[i.created_by], null)), 'text', format('%s %s ถูกตีกลับ: %s', d.name, i.doc_no, p_comment)));
  else
    update wf_instances set status = 'returned', step_rev = step_rev + 1, updated_at = now() where id = i.id;
    notify := jsonb_build_array(jsonb_build_object('event', 'wf.returned', 'users', to_jsonb(array_remove(array[i.created_by], null)), 'text', format('%s %s ส่งกลับให้แก้: %s', d.name, i.doc_no, p_comment)));
  end if;
  return jsonb_build_object('ok', true, 'notify', notify);
end $function$;

-- ── ⑤ wf_start — ขั้นแรก = ขั้นแรกที่เงื่อนไขผ่าน (นอกนั้นเหมือนเดิมเป๊ะ) ──────────────────────────
create or replace function public.wf_start(p_key text, p_title text, p_data jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare d wf_defs%rowtype; v wf_versions%rowtype; me profiles%rowtype; err text; pre text; ym text; seq int; no text; iid uuid; uids uuid[]; k0 int;
begin
  select * into d from wf_defs where key = p_key;
  if not found or d.status <> 'active' or d.current_version_id is null then raise exception 'ใบงานนี้ยังไม่เปิดใช้'; end if;
  select * into v from wf_versions where id = d.current_version_id;
  if v.flow_schema ? 'record' then raise exception 'ใบ "%" ระบบเปิดเองจากตัวเอกสาร — เปิดที่นี่ไม่ได้', d.name; end if;
  if not has_perm('wf:start:' || d.key) then raise exception 'คุณไม่มีสิทธิ์เปิดใบ "%"', d.name; end if;
  err := wf_check_data(v.form_schema, p_data);
  if err is not null then raise exception '%', err; end if;
  k0 := wf_next_step(v.flow_schema, p_data, 0);
  if k0 is null then raise exception 'ค่าที่กรอกไม่เข้าเงื่อนไขของขั้นอนุมัติใดเลย — แจ้งผู้ออกแบบใบ "%"', d.name; end if;
  select * into me from profiles where id = auth.uid();
  pre := upper(coalesce(d.number_prefix, d.key));
  ym := to_char(now() at time zone 'Asia/Bangkok', 'YYMM');
  perform pg_advisory_xact_lock(hashtext('wf_doc_no:' || pre || ym));
  select coalesce(max(nullif(regexp_replace(doc_no, '^.*-', ''), '')::int), 0) + 1 into seq
    from wf_instances where doc_no like pre || '-' || ym || '-%' and doc_no ~ '-[0-9]+$';
  no := pre || '-' || ym || '-' || lpad(seq::text, 3, '0');
  insert into wf_instances (def_id, version_id, doc_no, title, data, status, current_step, section, created_by, created_by_name)
  values (d.id, v.id, no, nullif(btrim(p_title), ''), p_data, 'in_progress', k0, nullif(btrim(me.section), ''), me.id, me.full_name)
  returning id into iid;
  insert into wf_actions (instance_id, step_index, action, actor_id, actor_name) values (iid, null, 'submit', me.id, me.full_name);
  uids := wf_open_step(iid);
  return jsonb_build_object('id', iid, 'doc_no', no,
    'notify', jsonb_build_array(jsonb_build_object('event', 'wf.task_assigned', 'users', to_jsonb(uids), 'text', format('%s %s รอคุณ', d.name, no))));
end $function$;

-- ── ⑥ wf_resubmit — ส่งใหม่หาขั้นที่เงื่อนไขผ่าน · ค่าช่องเงื่อนไขเปลี่ยน = เริ่มขั้นแรก ──────────────
create or replace function public.wf_resubmit(p_instance uuid, p_data jsonb, p_expected_rev integer)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare i wf_instances%rowtype; v wf_versions%rowtype; d wf_defs%rowtype; err text; uids uuid[]; k int; changed boolean;
begin
  select * into i from wf_instances where id = p_instance for update;
  if not found or i.created_by <> auth.uid() then raise exception 'แก้ได้เฉพาะผู้เปิดใบ'; end if;
  if i.status <> 'returned' or i.step_rev <> p_expected_rev then raise exception 'ใบนี้เปลี่ยนไปแล้ว — โหลดใหม่'; end if;
  select * into v from wf_versions where id = i.version_id;
  select * into d from wf_defs where id = i.def_id;
  err := wf_check_data(v.form_schema, p_data);
  if err is not null then raise exception '%', err; end if;
  -- 🔴 ช่องที่ใช้ตัดสินทาง (when) ถูกแก้ = เปลี่ยนทาง ⇒ อนุมัติใหม่ตั้งแต่ขั้นแรก (ห้ามใช้ "ส่งกลับแล้วแก้ค่า" หนีขั้น)
  select exists (select 1 from jsonb_array_elements(coalesce(v.flow_schema->'steps', '[]'::jsonb)) s
                  where s ? 'when' and coalesce(btrim(i.data->>(s->'when'->>'field')), '') <> coalesce(btrim(p_data->>(s->'when'->>'field')), ''))
    into changed;
  k := wf_next_step(v.flow_schema, p_data, case when v.flow_schema->>'onReturn' = 'same' and not changed then i.current_step else 0 end);
  if k is null then raise exception 'ค่าที่กรอกไม่เข้าเงื่อนไขของขั้นอนุมัติใดเลย — แจ้งผู้ออกแบบใบ "%"', d.name; end if;
  update wf_instances set data = p_data, status = 'in_progress', step_rev = step_rev + 1, updated_at = now(), current_step = k
   where id = i.id;
  insert into wf_actions (instance_id, step_index, action, actor_id, actor_name)
  select i.id, i.current_step, 'resubmit', p.id, p.full_name from profiles p where p.id = auth.uid();
  uids := wf_open_step(i.id);
  return jsonb_build_object('ok', true, 'notify', jsonb_build_array(jsonb_build_object('event', 'wf.task_assigned', 'users', to_jsonb(uids), 'text', format('%s %s (ส่งใหม่) รอคุณ', d.name, i.doc_no))));
end $function$;

-- ── ⑦ wf_request_publish — เพิ่มด่าน wf_check_when 1 บรรทัด (แก้จากตัวที่ลงอยู่จริง ⇒ นอกนั้นเหมือนเดิมเป๊ะ) ──
--    หาจุดยึดไม่เจอ = ล้มทั้ง migration (ไม่แก้เงียบ)
do $patch$
declare d text;
  anchor constant text := $a$if n = 0 then raise exception 'ต้องมีอย่างน้อย 1 ขั้น'; end if;$a$;
begin
  d := pg_get_functiondef('public.wf_request_publish(uuid)'::regprocedure);
  if position('wf_check_when' in d) > 0 then return; end if;
  if position(anchor in d) = 0 then raise exception 'wf_request_publish: ไม่พบจุดยึดสำหรับเพิ่มด่าน wf_check_when'; end if;
  d := replace(d, anchor, anchor || E'\n  if wf_check_when(v.form_schema, v.flow_schema) is not null then raise exception ''%'', wf_check_when(v.form_schema, v.flow_schema); end if;');
  execute d;
end $patch$;
