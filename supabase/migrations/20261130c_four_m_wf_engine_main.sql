-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 4M เข้า e-Workflow (โหมดผสม · engine คุมผู้อนุมัติ) — Main project `ewhdfqwfwofivojtsizn` (จอ Supabase "MAIN")
-- 2026-11-30 · คำสั่ง user "ทำ 4M เข้า e-workflow ต่อเลย" + เคาะ 4 ข้อ:
--   ① ปรับได้เฉพาะ "ใครอนุมัติ" 2 ขั้นคงที่ SV → QA (สถานะ four_m_logs ที่ทุกจอนับ = เหมือนเดิมเป๊ะ)
--   ② แจ้งเตือน = ในแอปอย่างเดียว (ส่วนงานที่เปิดสวิตช์ — edge send-notification ข้าม Telegram ของใบที่มีใบงาน)
--   ③ เปิดทีละส่วนงาน (`wf_engine_rollout`) — ยังไม่เปิด = พฤติกรรมเดิมทุกอย่าง · ใบที่ค้างคิวก่อนเปิด เดินแบบเดิมจนจบ
--   ④ pending_doc ไม่เข้า engine — สายอนุมัติเริ่มเมื่อใบเข้า `pending` (แนบเอกสารแล้ว / ใบใหม่ / รีเซ็ต)
--
-- โครง: four_m_logs ยังเป็นตัวจริง (สถานะ/ลายเซ็น/รูป) · wf_instances 1 ใบต่อ 1 ใบ 4M (subject_kind='four_m',
--       subject_key = four_m_logs.id) · engine ตัดสิน "ใครกดได้" แล้ว trigger เขียนผลกลับ four_m_logs
--       (ผ่าน esm.wf_sync — trigger ด่าน `protect_four_m_status` ปล่อยเฉพาะทางนี้ + บล็อกปุ่มเดิมเมื่อมีใบงานเปิดอยู่)
--
-- ROLLBACK (ย้อนได้ทีละชั้น · ปิดสวิตช์ก่อนเสมอ):
--   ชั้น 1 (ปลอดภัยสุด — กลับพฤติกรรมเดิมทันทีสำหรับใบใหม่): delete from wf_engine_rollout where subject = 'four_m';
--   ชั้น 2 (ใบ 4M ที่ค้างอยู่ใน engine กลับไปเดินปุ่มเดิม):
--     update wf_tasks set status='cancelled', done_at=now() where status='open'
--       and instance_id in (select id from wf_instances where subject_kind='four_m' and status='in_progress');
--     update wf_instances set status='cancelled', closed_at=now(), step_rev=step_rev+1
--       where subject_kind='four_m' and status='in_progress';
--   ชั้น 3 (ถอดโค้ด): drop trigger trg_four_m_wf_on_status on four_m_logs; drop trigger trg_wf_four_m_sync on wf_instances;
--     แล้วคืนฟังก์ชันเดิม 5 ตัว (protect_four_m_status / wf_act / wf_start / wf_request_publish / wf_line_candidates)
--     จากสำเนาที่เก็บก่อน apply: `archive.bk_fn_20261130c_four_m_wf` (คอลัมน์ def = create or replace เต็ม — รันทีละแถว)
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

-- ── ① สวิตช์รายส่วนงาน ───────────────────────────────────────────────────────────────────────────
create table if not exists public.wf_engine_rollout (
  subject         text not null check (subject in ('four_m')),
  section         text not null check (btrim(section) <> ''),
  enabled_by      uuid,
  enabled_by_name text,
  enabled_at      timestamptz not null default now(),
  primary key (subject, section)
);
alter table public.wf_engine_rollout enable row level security;
drop policy if exists wf_engine_rollout_select on public.wf_engine_rollout;
create policy wf_engine_rollout_select on public.wf_engine_rollout for select to authenticated using (true);
-- เขียนผ่าน RPC `wf_set_rollout` เท่านั้น (ไม่มี policy เขียน = REST ตรงเขียนไม่ได้)
grant select on public.wf_engine_rollout to authenticated;
drop trigger if exists trg_audit on public.wf_engine_rollout;
create trigger trg_audit after insert or delete or update on public.wf_engine_rollout for each row execute function fn_audit();

create or replace function public.wf_set_rollout(p_subject text, p_section text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles%rowtype; sec text := btrim(coalesce(p_section, ''));
begin
  if not has_perm('wf:publish') then raise exception 'เปิด/ปิดสวิตช์ได้เฉพาะผู้ถือสิทธิ์เผยแพร่ใบงาน (wf:publish)'; end if;
  if p_subject is distinct from 'four_m' then raise exception 'เอกสาร "%" ยังไม่รองรับสวิตช์', p_subject; end if;
  if sec = '' or not exists (select 1 from production_lines where btrim(coalesce(section, '')) = sec) then
    raise exception 'ไม่พบส่วนงาน "%" ในทะเบียนไลน์', sec;
  end if;
  select * into me from profiles where id = auth.uid();
  if p_on then
    insert into wf_engine_rollout (subject, section, enabled_by, enabled_by_name) values (p_subject, sec, me.id, me.full_name)
    on conflict (subject, section) do nothing;
  else
    delete from wf_engine_rollout where subject = p_subject and section = sec;
  end if;
  return jsonb_build_object('ok', true, 'section', sec, 'on', p_on);
end $$;
revoke all on function public.wf_set_rollout(text, text, boolean) from public, anon;
grant execute on function public.wf_set_rollout(text, text, boolean) to authenticated;

-- ── ② ใบงานระบบ `four_m` (เวอร์ชัน 1 = ผู้อนุมัติเท่าเดิม) ──────────────────────────────────────
--   SV  = ผู้ถือ four_m:approve_sv ในไลน์นั้น + หัวหน้าระดับส่วนงาน (บัญชีที่ไม่ผูกไลน์) ของส่วนงานไลน์ — ใกล้ปุ่มเดิม (canWriteLine)
--   QA  = ผู้ถือ four_m:approve_qa ในส่วนงาน QA · ข้ามเมื่อใบ requires_qa = false
do $$
declare did uuid; vid uuid;
begin
  if exists (select 1 from wf_defs where key = 'four_m') then return; end if;
  insert into wf_defs (key, name, description, owner_section, number_prefix, status)
  values ('four_m', '4M Change — อนุมัติ', 'ใบงานระบบ: สายอนุมัติใบ 4M (ตัวใบอยู่ที่ /report แท็บ 4M) · ปรับได้เฉพาะผู้อนุมัติ 2 ขั้น', 'QA', '4M', 'draft')
  returning id into did;
  insert into wf_versions (def_id, version_no, form_schema, flow_schema, start_roles, status, published_at)
  values (did, 1, '{"fields": []}'::jsonb,
    '{"record": "four_m", "onReturn": "first", "steps": [
       {"key": "sv", "label": "หัวหน้างาน (SV) อนุมัติ", "kind": "approve", "sig_label": "SV",
        "assignee": {"rule": "perm_in_line", "perm": "four_m:approve_sv", "match": "scope"}},
       {"key": "qa", "label": "QA อนุมัติ", "kind": "approve", "sig_label": "QA",
        "skip_if": {"field": "requires_qa", "eq": false},
        "assignee": {"rule": "perm_in_unit", "perm": "four_m:approve_qa", "unit": "QA"}}]}'::jsonb,
    '{}', 'published', now())
  returning id into vid;
  update wf_defs set current_version_id = vid, status = 'active' where id = did;
end $$;

-- ── ③ wf_line_candidates: เพิ่ม match 'scope' (ไลน์ ∪ หัวหน้าระดับส่วนงาน) — 'line' / อื่นๆ เหมือนเดิมเป๊ะ ──
create or replace function public.wf_line_candidates(p_line text, p_perm text, p_match text)
returns jsonb language plpgsql stable security definer set search_path = public as $function$
declare l record; v_uids uuid[]; v_via text;
begin
  select pl.id, pl.section, (select x.id from production_lines x where x.name = pl.parent_line_name limit 1) as parent_id
    into l from production_lines pl where pl.name = p_line limit 1;
  if l.id is null then return jsonb_build_object('uids', '[]'::jsonb, 'reason', format('ไม่พบไลน์ "%s" ในทะเบียนไลน์', p_line)); end if;
  if coalesce(p_match, 'line') = 'scope' then
    select array_agg(p.id order by p.full_name) into v_uids from profiles p
     where coalesce(p.account_kind, '') <> 'shared' and wf_profile_has_perm(p.id, p_perm)
       and (p.line_id in (l.id, l.parent_id)
            or (p.line_id is null and nullif(btrim(coalesce(l.section, '')), '') is not null and btrim(coalesce(p.section, '')) = btrim(l.section)));
    if v_uids is null then
      return jsonb_build_object('uids', '[]'::jsonb, 'reason', format('ไม่มีใครในไลน์ %s หรือหัวหน้าระดับส่วนงาน %s ถือสิทธิ์ %s', p_line, coalesce(l.section, '(ไม่ได้ตั้ง)'), p_perm));
    end if;
    return jsonb_build_object('uids', to_jsonb(v_uids), 'via', 'scope');
  end if;
  if coalesce(p_match, 'line') = 'line' then
    select array_agg(p.id order by p.full_name) into v_uids from profiles p
     where p.line_id in (l.id, l.parent_id) and coalesce(p.account_kind, '') <> 'shared' and wf_profile_has_perm(p.id, p_perm);
    v_via := 'line';
  end if;
  if v_uids is null then
    if nullif(btrim(coalesce(l.section, '')), '') is null then
      return jsonb_build_object('uids', '[]'::jsonb, 'reason', format('ไลน์ %s ยังไม่ได้ตั้งส่วนงาน', p_line));
    end if;
    select array_agg(p.id order by p.full_name) into v_uids from profiles p
     where btrim(coalesce(p.section, '')) = btrim(l.section) and coalesce(p.account_kind, '') <> 'shared' and wf_profile_has_perm(p.id, p_perm);
    v_via := 'section';
  end if;
  if v_uids is null then
    return jsonb_build_object('uids', '[]'::jsonb, 'reason', format('ไม่มีใครในไลน์/ส่วนงานของ %s ถือสิทธิ์ %s', p_line, p_perm));
  end if;
  return jsonb_build_object('uids', to_jsonb(v_uids), 'via', v_via);
end $function$;

-- ── ④ wf_act: ขั้นที่มี skip_if ข้ามได้ · ใบผูกระเบียน (record) ส่งกลับแก้ไม่ได้ — นอกนั้นเหมือนเดิมเป๊ะ ──
create or replace function public.wf_act(p_task uuid, p_action text, p_comment text, p_expected_rev integer)
returns jsonb language plpgsql security definer set search_path = public as $function$
declare t wf_tasks%rowtype; i wf_instances%rowtype; v wf_versions%rowtype; d wf_defs%rowtype; st jsonb; me profiles%rowtype; n int; uids uuid[]; notify jsonb := '[]'::jsonb;
        b jsonb; v_today date := (now() at time zone 'Asia/Bangkok')::date; k int; sk jsonb;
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
    -- ข้ามขั้นที่ skip_if ตรงกับข้อมูลใบ (เช่น 4M ที่ไม่ต้องผ่าน QA) · ไม่มี skip_if = เดินขั้นถัดไปเหมือนเดิม
    k := t.step_index + 1;
    while k < n loop
      sk := v.flow_schema->'steps'->k->'skip_if';
      exit when sk is null or (i.data->(sk->>'field')) is distinct from (sk->'eq');
      k := k + 1;
    end loop;
    if k >= n then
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

-- ── ⑤ wf_start: ใบงานผูกระเบียน (record) เปิดเองจาก /workflows ไม่ได้ (ระบบเปิดเมื่อใบ 4M เข้าคิว) ──
create or replace function public.wf_start(p_key text, p_title text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $function$
declare d wf_defs%rowtype; v wf_versions%rowtype; me profiles%rowtype; err text; pre text; ym text; seq int; no text; iid uuid; uids uuid[];
begin
  select * into d from wf_defs where key = p_key;
  if not found or d.status <> 'active' or d.current_version_id is null then raise exception 'ใบงานนี้ยังไม่เปิดใช้'; end if;
  select * into v from wf_versions where id = d.current_version_id;
  if v.flow_schema ? 'record' then raise exception 'ใบ "%" ระบบเปิดเองจากตัวเอกสาร — เปิดที่นี่ไม่ได้', d.name; end if;
  if not has_perm('wf:start:' || d.key) then raise exception 'คุณไม่มีสิทธิ์เปิดใบ "%"', d.name; end if;
  err := wf_check_data(v.form_schema, p_data);
  if err is not null then raise exception '%', err; end if;
  select * into me from profiles where id = auth.uid();
  pre := upper(coalesce(d.number_prefix, d.key));
  ym := to_char(now() at time zone 'Asia/Bangkok', 'YYMM');
  perform pg_advisory_xact_lock(hashtext('wf_doc_no:' || pre || ym));
  select coalesce(max(nullif(regexp_replace(doc_no, '^.*-', ''), '')::int), 0) + 1 into seq
    from wf_instances where doc_no like pre || '-' || ym || '-%' and doc_no ~ '-[0-9]+$';
  no := pre || '-' || ym || '-' || lpad(seq::text, 3, '0');
  insert into wf_instances (def_id, version_id, doc_no, title, data, status, current_step, section, created_by, created_by_name)
  values (d.id, v.id, no, nullif(btrim(p_title), ''), p_data, 'in_progress', 0, nullif(btrim(me.section), ''), me.id, me.full_name)
  returning id into iid;
  insert into wf_actions (instance_id, step_index, action, actor_id, actor_name) values (iid, null, 'submit', me.id, me.full_name);
  uids := wf_open_step(iid);
  return jsonb_build_object('id', iid, 'doc_no', no,
    'notify', jsonb_build_array(jsonb_build_object('event', 'wf.task_assigned', 'users', to_jsonb(uids), 'text', format('%s %s รอคุณ', d.name, no))));
end $function$;

-- ── ⑥ wf_request_publish: ด่านของใบผูกระเบียน (ห้ามเพิ่ม/ลบ/สลับขั้น · คง skip_if) — ใบอื่นเหมือนเดิมเป๊ะ ──
create or replace function public.wf_request_publish(p_version uuid)
returns jsonb language plpgsql security definer set search_path = public as $function$
declare v wf_versions%rowtype; d wf_defs%rowtype; st jsonb; n int; admins uuid[]; b jsonb; ng int; rec text;
begin
  if not has_perm('wf:design') then raise exception 'ไม่มีสิทธิ์ออกแบบใบงาน (wf:design)'; end if;
  select * into v from wf_versions where id = p_version for update;
  if not found or v.status <> 'draft' then raise exception 'ส่งได้เฉพาะเวอร์ชันร่าง'; end if;
  select * into d from wf_defs where id = v.def_id;
  if not wf_can_own(d.owner_section) then raise exception 'ใบงานนี้เป็นของส่วนงาน % — คุณส่งไม่ได้', d.owner_section; end if;
  b := v.flow_schema->'binding';
  rec := v.flow_schema->>'record';
  n := jsonb_array_length(coalesce(v.flow_schema->'steps', '[]'::jsonb));
  if n = 0 then raise exception 'ต้องมีอย่างน้อย 1 ขั้น'; end if;
  -- 🔒 ใบผูกระเบียน: ใบงานระบบเท่านั้น · โครงขั้นตายตัว (สถานะของตัวเอกสารผูกกับลำดับขั้น)
  if (d.key = 'four_m') is distinct from (rec = 'four_m') or (rec is not null and rec <> 'four_m') then
    raise exception 'ใบงานระบบ 4M ต้องผูกเอกสาร 4M (และใบอื่นผูกเอกสาร 4M ไม่ได้)';
  end if;
  if rec = 'four_m' then
    if b is not null then raise exception 'ใบ 4M ผูกรอบเอกสารซ้อนไม่ได้'; end if;
    if n <> 2 or v.flow_schema->'steps'->0->>'key' <> 'sv' or v.flow_schema->'steps'->1->>'key' <> 'qa' then
      raise exception 'ใบ 4M ต้องมี 2 ขั้นตามลำดับ SV → QA (ปรับได้เฉพาะผู้อนุมัติ)';
    end if;
    if coalesce(v.flow_schema->'steps'->0->>'kind', 'approve') <> 'approve' or coalesce(v.flow_schema->'steps'->1->>'kind', 'approve') <> 'approve' then
      raise exception 'ขั้นของใบ 4M ต้องเป็นขั้นอนุมัติ';
    end if;
    if (v.flow_schema->'steps'->0) ? 'skip_if'
       or (v.flow_schema->'steps'->1->'skip_if') is distinct from '{"field": "requires_qa", "eq": false}'::jsonb then
      raise exception 'เงื่อนไขข้ามขั้น QA (ใบไม่ต้องผ่าน QA) ต้องคงไว้ตามเดิม';
    end if;
  end if;
  select count(*) into ng from jsonb_array_elements(coalesce(v.form_schema->'fields', '[]'::jsonb)) f where f->>'type' = 'checkgrid';
  if b is not null then
    if wf_bound_subjects()->(b->>'subject') is null then raise exception 'เอกสารที่ผูก "%" ระบบไม่รู้จัก', b->>'subject'; end if;
    if coalesce(b->>'period', '') not in ('day','week','month','quarter') then raise exception 'ยังไม่ได้เลือกความถี่การเซ็น'; end if;
    if b->>'subject' = 'grid' then
      if ng <> 1 then raise exception 'ใบตรวจแบบตารางต้องมีช่อง "ตารางตรวจ" 1 ช่องพอดี (ตอนนี้ % ช่อง)', ng; end if;
      if not exists (select 1 from jsonb_array_elements(v.form_schema->'fields') f where f->>'type' = 'checkgrid' and nullif(f->>'recordPerm', '') is not null) then
        raise exception 'ช่อง "ตารางตรวจ" ยังไม่ได้เลือกคีย์สิทธิ์บันทึก';
      end if;
      if coalesce((b->>'perShift')::boolean, false) then raise exception 'ใบตรวจแบบตารางยังไม่รองรับแยกกะ'; end if;
    end if;
  end if;
  if ng > 0 and coalesce(b->>'subject', '') <> 'grid' then raise exception 'ช่อง "ตารางตรวจ" ใช้ได้เฉพาะใบที่ผูกเอกสาร "ใบตรวจแบบตาราง"'; end if;
  for st in select * from jsonb_array_elements(v.flow_schema->'steps') loop
    if coalesce(st->'assignee'->>'rule', '') not in ('creator_head','perm_in_unit','perm_in_line','person','creator') then
      raise exception 'ขั้น "%" ยังไม่ได้ตั้งผู้อนุมัติ', coalesce(st->>'label', st->>'key');
    end if;
    if st->'assignee'->>'rule' = 'creator' and coalesce(st->>'kind', 'approve') = 'approve' then
      raise exception 'ขั้น "%" เป็นขั้นอนุมัติ — ให้ผู้เปิดใบอนุมัติเองไม่ได้', coalesce(st->>'label', st->>'key');
    end if;
    if st->'assignee'->>'rule' = 'perm_in_line' and b is null and rec is null then
      raise exception 'ขั้น "%" ใช้กฎ "ตามไลน์" ได้เฉพาะใบที่ผูกเอกสาร', coalesce(st->>'label', st->>'key');
    end if;
    if b is not null and st->'assignee'->>'rule' in ('creator', 'creator_head') then
      raise exception 'ขั้น "%" — ใบรอบเอกสารระบบเปิดเอง ไม่มีผู้เปิดใบ ใช้กฎ "ตามไลน์"/"ตามส่วนงาน"/"ระบุคน"', coalesce(st->>'label', st->>'key');
    end if;
  end loop;
  if b is null and rec is null then
    if coalesce(array_length(v.start_roles, 1), 0) = 0 then raise exception 'ยังไม่ได้เลือกว่า role ไหนเปิดใบได้'; end if;
    if jsonb_array_length(coalesce(v.form_schema->'fields', '[]'::jsonb)) = 0 then raise exception 'ฟอร์มยังไม่มีช่องกรอก'; end if;
  end if;
  update wf_versions set status = 'pending_publish', submitted_by = auth.uid(), submitted_at = now(), review_note = null, updated_at = now() where id = v.id;
  select array_agg(id) into admins from (select id from profiles where role = 'admin'::user_role and coalesce(account_kind,'') <> 'shared' limit 20) a;
  return jsonb_build_object('notify', jsonb_build_array(jsonb_build_object('event', 'wf.publish_requested', 'users', to_jsonb(coalesce(admins, '{}')),
    'text', format('ขอเผยแพร่ใบงาน "%s" (v%s)', d.name, v.version_no))));
end $function$;

-- ── ⑦ ส่วนงานของใบ 4M (line_id ก่อน · ถอยไปชื่อไลน์) ──────────────────────────────────────────
create or replace function public.four_m_section(p_line_id integer, p_line_name text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nullif(btrim(section), '') from production_lines where id = p_line_id),
    (select nullif(btrim(section), '') from production_lines where name = btrim(coalesce(p_line_name, '')) limit 1));
$$;

-- ── ⑧ แจ้งเตือนในแอป (pg_net → send-event-notification · ส่งหลัง commit · ล้ม = ไม่ลากใบ 4M ล้ม) ──
create or replace function public.four_m_wf_notify(p_uids uuid[], p_text text, p_log uuid, p_work_date date, p_line text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(array_length(p_uids, 1), 0) = 0 then return; end if;
  perform net.http_post(
    url     := 'https://ewhdfqwfwofivojtsizn.supabase.co/functions/v1/send-event-notification',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body    := jsonb_build_object(
      'event', 'wf.task_assigned', 'lines', to_jsonb(array[p_text]), 'type', 'info',
      'line_name', p_line, 'extra_user_ids', to_jsonb(p_uids[1:20]),
      'ref_table', 'four_m_logs', 'ref_id', p_log,
      'link', '/report?tab=4&from=' || coalesce(to_char(p_work_date, 'YYYY-MM-DD'), '') || '&focus=' || p_log));
exception when others then
  raise warning 'four_m_wf_notify %: %', p_log, sqlerrm;
end $$;

-- ── ⑨ เปิดใบงานของใบ 4M ─────────────────────────────────────────────────────────────────────
create or replace function public.four_m_wf_open(p_log uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l four_m_logs%rowtype; d wf_defs%rowtype; v wf_versions%rowtype; sec text; pre text; ym text; seq int; no text; iid uuid; uids uuid[]; cname text;
begin
  select * into l from four_m_logs where id = p_log;
  if not found or l.status <> 'pending' then return jsonb_build_object('opened', false, 'why', 'not_pending'); end if;
  sec := four_m_section(l.line_id, l.line_name);
  if sec is null or not exists (select 1 from wf_engine_rollout where subject = 'four_m' and section = sec) then
    return jsonb_build_object('opened', false, 'why', 'section_off');
  end if;
  select * into d from wf_defs where key = 'four_m';
  if not found or d.status <> 'active' or d.current_version_id is null then return jsonb_build_object('opened', false, 'why', 'def_off'); end if;
  select * into v from wf_versions where id = d.current_version_id;
  select full_name into cname from profiles where id = l.created_by;
  pre := upper(coalesce(d.number_prefix, d.key));
  ym := to_char(now() at time zone 'Asia/Bangkok', 'YYMM');
  perform pg_advisory_xact_lock(hashtext('wf_doc_no:' || pre || ym));
  select coalesce(max(nullif(regexp_replace(doc_no, '^.*-', ''), '')::int), 0) + 1 into seq
    from wf_instances where doc_no like pre || '-' || ym || '-%' and doc_no ~ '-[0-9]+$';
  no := pre || '-' || ym || '-' || lpad(seq::text, 3, '0');
  insert into wf_instances (def_id, version_id, doc_no, title, data, status, current_step, section, created_by, created_by_name,
                            subject_kind, subject_key, line_name)
  values (d.id, v.id, no, '4M ' || coalesce(l.category, '') || ' · ' || coalesce(l.line_name, '-') || ' · ' || left(coalesce(l.description, ''), 60),
          jsonb_build_object('log_id', l.id, 'category', l.category, 'line', l.line_name, 'work_date', l.work_date,
                             'description', l.description, 'requires_qa', (l.requires_qa is distinct from false)),
          'in_progress', 0, sec, l.created_by, coalesce(cname, 'ระบบ'), 'four_m', l.id::text, l.line_name)
  returning id into iid;
  insert into wf_actions (instance_id, step_index, action, actor_id, actor_name, comment)
  values (iid, null, 'submit', l.created_by, coalesce(cname, 'ระบบ'), 'ใบ 4M เข้าคิวอนุมัติ');
  uids := wf_open_step(iid);
  perform four_m_wf_notify(uids, format('4M %s · %s รอคุณอนุมัติ (%s)', coalesce(l.category, ''), coalesce(l.line_name, '-'), no), l.id, l.work_date, l.line_name);
  return jsonb_build_object('opened', true, 'id', iid, 'doc_no', no, 'assignees', coalesce(array_length(uids, 1), 0));
end $$;
revoke all on function public.four_m_wf_open(uuid) from public, anon, authenticated;

-- ── ⑩ trigger บน four_m_logs: ใบเข้า pending = ปิดใบงานเก่า (ถ้ามี) แล้วเปิดใบงานใหม่ ──────────────
create or replace function public.four_m_wf_on_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record; actor uuid := auth.uid(); aname text;
begin
  if current_setting('esm.wf_sync', true) = 'on' then return null; end if;
  if new.status <> 'pending' or (tg_op = 'UPDATE' and old.status = 'pending') then return null; end if;
  select full_name into aname from profiles where id = actor;
  for r in select id, status from wf_instances where subject_kind = 'four_m' and subject_key = new.id::text
            and status in ('in_progress', 'returned', 'approved') loop
    update wf_tasks set status = 'cancelled', done_at = now() where instance_id = r.id and status = 'open';
    update wf_instances set status = case when r.status = 'approved' then 'revoked' else 'cancelled' end,
           closed_at = now(), current_step = null, step_rev = step_rev + 1, updated_at = now() where id = r.id;
    insert into wf_actions (instance_id, step_index, action, actor_id, actor_name, comment)
    values (r.id, null, case when r.status = 'approved' then 'revoke' else 'cancel' end, actor, coalesce(aname, 'ระบบ'), 'รีเซ็ตใบ 4M กลับเข้าคิว');
  end loop;
  begin
    perform four_m_wf_open(new.id);
  exception when others then
    -- เปิดใบงานไม่ได้ = ใบ 4M ยังเดินปุ่มเดิม (ไม่มีใบงาน = ด่านไม่บล็อก) · ห้ามลากการบันทึก 4M ล้ม
    raise warning 'four_m_wf_open %: %', new.id, sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists trg_four_m_wf_on_status on public.four_m_logs;
create trigger trg_four_m_wf_on_status after insert or update of status on public.four_m_logs
  for each row execute function four_m_wf_on_status();

-- ── ⑪ trigger บน wf_instances: ผลของ engine → four_m_logs (CAS · ไม่ตรงสถานะ = ล้มทั้งก้อน ห้ามเงียบ) ──
create or replace function public.wf_four_m_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare a record; lid uuid := new.subject_key::uuid; n int := 0;
begin
  if new.status is not distinct from old.status and new.current_step is not distinct from old.current_step then return null; end if;
  if new.status in ('cancelled', 'revoked') then return null; end if;
  select actor_id, acted_at, comment into a from wf_actions
   where instance_id = new.id and action in ('approve', 'reject') order by id desc limit 1;
  perform set_config('esm.wf_sync', 'on', true);
  if new.status = 'in_progress' and old.current_step = 0 and new.current_step = 1 then
    update four_m_logs set status = 'pending_qa', sv_approved_by = a.actor_id, sv_approved_at = a.acted_at
     where id = lid and status = 'pending';
    get diagnostics n = row_count;
  elsif new.status = 'approved' and old.status = 'in_progress' and old.current_step = 0 then
    update four_m_logs set status = 'approved', sv_approved_by = a.actor_id, sv_approved_at = a.acted_at,
           approved_by = a.actor_id, approved_at = a.acted_at, reject_reason = null
     where id = lid and status = 'pending';
    get diagnostics n = row_count;
  elsif new.status = 'approved' and old.status = 'in_progress' then
    update four_m_logs set status = 'approved', approved_by = a.actor_id, approved_at = a.acted_at, reject_reason = null
     where id = lid and status = 'pending_qa';
    get diagnostics n = row_count;
  elsif new.status = 'rejected' and old.status = 'in_progress' then
    update four_m_logs set status = 'rejected', approved_by = a.actor_id, approved_at = a.acted_at, reject_reason = a.comment
     where id = lid and status in ('pending', 'pending_qa');
    get diagnostics n = row_count;
  else
    perform set_config('esm.wf_sync', 'off', true);
    return null;
  end if;
  perform set_config('esm.wf_sync', 'off', true);
  if n = 0 then raise exception 'ใบ 4M ไม่อยู่ในสถานะที่ใบงานคาดไว้ (มีคนแก้ใบนี้ทางอื่น) — โหลดใหม่'; end if;
  return null;
end $$;
drop trigger if exists trg_wf_four_m_sync on public.wf_instances;
create trigger trg_wf_four_m_sync after update on public.wf_instances
  for each row when (new.subject_kind = 'four_m') execute function wf_four_m_sync();

-- ── ⑫ ด่านเดิม protect_four_m_status: ปล่อยทาง engine · บล็อกปุ่มเดิมเมื่อใบมีใบงานเปิดอยู่ ──
create or replace function public.protect_four_m_status()
returns trigger language plpgsql security definer set search_path = public as $function$
declare
  v_appr_touched boolean;
begin
  -- ไม่มี JWT = service role / pg_cron / edge function (daily-4m-summary, send-notification) / migration
  if auth.uid() is null then
    return new;
  end if;
  -- ผลของ e-Workflow (wf_four_m_sync / four_m_wf_act) — engine ตัดสินสิทธิ์แล้ว
  if current_setting('esm.wf_sync', true) = 'on' then
    return new;
  end if;

  -- "คอลัมน์ของการอนุมัติ" — ห้ามแตะถ้าไม่มีคีย์ แม้สถานะไม่ขยับ (กันย้อนวันอนุมัติ/สวมชื่อผู้อนุมัติ)
  v_appr_touched :=
       new.sv_approved_by is distinct from old.sv_approved_by
    or new.sv_approved_at is distinct from old.sv_approved_at
    or new.approved_by    is distinct from old.approved_by
    or new.approved_at    is distinct from old.approved_at
    or new.reject_reason  is distinct from old.reject_reason
    or new.qa_image_url   is distinct from old.qa_image_url;

  -- 🔗 ใบที่เดินอนุมัติใน e-Workflow อยู่ — ปุ่มเดิมห้ามเดินสถานะ/ลงลายเซ็น (ยกเว้นรีเซ็ตกลับคิวด้วยคีย์ reset)
  --    ใส่ก่อน admin bypass: admin กดทางเดิม = ใบงานกับใบ 4M ไม่ตรงกัน
  if (new.status is distinct from old.status or v_appr_touched)
     and exists (select 1 from wf_instances w where w.subject_kind = 'four_m' and w.subject_key = old.id::text and w.status = 'in_progress')
     and not (new.status = 'pending' and new.status is distinct from old.status and (select public.has_perm('four_m:reset'))) then
    raise exception '4M: this log is approved through e-Workflow — act on your assigned task instead';
  end if;

  if current_user_role() is not distinct from 'admin'::user_role then
    return new;
  end if;

  -- แก้เนื้อใบอย่างเดียว (คำบรรยาย/รูปคำขอ) = ปล่อย — ไม่ใช่การเดินสถานะ
  if new.status is not distinct from old.status and not v_appr_touched then
    return new;
  end if;

  -- ① แนบเอกสารแล้วส่งเข้าคิว (pending_doc → pending) = "ยื่นเรื่อง" ไม่ใช่ "อนุมัติ"
  if old.status = 'pending_doc' and new.status = 'pending' then
    if v_appr_touched then
      raise exception '4M: attaching a document cannot set approval fields';
    end if;
    return new;
  end if;

  -- ② ขั้นหัวหน้า: pending → pending_qa (ต้องส่ง QA) หรือ → approved (ใบที่ไม่ต้อง QA)
  if old.status = 'pending' and new.status in ('pending_qa', 'approved') then
    if not (select public.has_perm('four_m:approve_sv')) then
      raise exception '4M: supervisor approval requires four_m:approve_sv';
    end if;
    if old.created_by is not null and old.created_by = auth.uid() then
      raise exception '4M: cannot approve a 4M log you created';
    end if;
    return new;
  end if;

  -- ③ ขั้น QA: pending_qa → approved
  if old.status = 'pending_qa' and new.status = 'approved' then
    if not (select public.has_perm('four_m:approve_qa')) then
      raise exception '4M: QA approval requires four_m:approve_qa';
    end if;
    if old.created_by is not null and old.created_by = auth.uid() then
      raise exception '4M: cannot approve a 4M log you created';
    end if;
    if old.sv_approved_by is not null and old.sv_approved_by = auth.uid() then
      raise exception '4M: the supervisor who approved this log cannot also approve it as QA';
    end if;
    return new;
  end if;

  -- ④ ปฏิเสธ — ขั้นไหนก็ได้ที่ผู้อนุมัติขั้นนั้นถืออยู่
  if new.status = 'rejected' then
    if not ((select public.has_perm('four_m:approve_sv')) or (select public.has_perm('four_m:approve_qa'))) then
      raise exception '4M: reject requires four_m:approve_sv or four_m:approve_qa';
    end if;
    return new;
  end if;

  -- ⑤ รีเซ็ตกลับเข้าคิว (approved/rejected/pending_qa → pending) = คีย์ reset เท่านั้น
  if new.status = 'pending' then
    if not (select public.has_perm('four_m:reset')) then
      raise exception '4M: reset to pending requires four_m:reset';
    end if;
    return new;
  end if;

  raise exception '4M: status change % -> % is not an allowed transition', old.status, new.status;
end;
$function$;

-- ── ⑬ ปุ่มในหน้า /report: อนุมัติ/ตีกลับผ่าน engine + แนบรูป QA ในธุรกรรมเดียว ──────────────────
create or replace function public.four_m_wf_act(p_task uuid, p_action text, p_comment text, p_expected_rev integer, p_qa_image_url text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t wf_tasks%rowtype; i wf_instances%rowtype;
begin
  select * into t from wf_tasks where id = p_task;
  if not found or t.assignee_id is distinct from auth.uid() then raise exception 'งานนี้ไม่ได้มอบให้คุณ'; end if;
  select * into i from wf_instances where id = t.instance_id;
  if i.subject_kind is distinct from 'four_m' then raise exception 'งานนี้ไม่ใช่ใบ 4M'; end if;
  if nullif(btrim(coalesce(p_qa_image_url, '')), '') is not null then
    if p_action <> 'approve' or t.step_key <> 'qa' then raise exception 'รูปยืนยัน QA แนบได้เฉพาะตอน QA อนุมัติ'; end if;
    if p_qa_image_url !~ '^https://ewhdfqwfwofivojtsizn\.supabase\.co/storage/v1/object/public/four-m-images/' then
      raise exception 'ที่อยู่รูปไม่ถูกต้อง';
    end if;
    perform set_config('esm.wf_sync', 'on', true);
    update four_m_logs set qa_image_url = p_qa_image_url where id = i.subject_key::uuid and status = 'pending_qa';
    perform set_config('esm.wf_sync', 'off', true);
  end if;
  return wf_act(p_task, p_action, p_comment, p_expected_rev);
end $$;
revoke all on function public.four_m_wf_act(uuid, text, text, integer, text) from public, anon;
grant execute on function public.four_m_wf_act(uuid, text, text, integer, text) to authenticated;
