-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 📘 WI การใช้โปรแกรม (`/wi-builder`) — Main project `ewhdfqwfwofivojtsizn` (จอ Supabase "MAIN")
-- 2026-12-01 · คำสั่ง user: "ทำแบบฟอร์มนี้ไว้สร้าง WI การใช้โปรแกรมแต่ละฟังก์ชัน" → mockup ผ่าน → "ทำต่อเลย ช่องเซ็นใช้ e-workflow"
--   เคาะ: สร้าง/แก้ = admin + manager + supervisor · เมนูหมวดภาพรวม · ผู้ตรวจสอบ/ผู้อนุมัติ = ตามผังองค์กร (หัวหน้า 1 ชั้น / 2 ชั้น)
--
-- โครง:
--   ① wi_documents — 1 แถว = 1 เล่ม 1 Rev · ขั้นตอนเก็บเป็น jsonb (`steps`) ⇒ กล่องภาพ + แถวตาราง มาจากแหล่งเดียว
--      สถานะ draft → in_review (ส่งเซ็น) → approved | rejected (แก้แล้วส่งใหม่) · ออก Rev ใหม่ = แถวใหม่ (prev_id)
--      🔒 เนื้อหาแก้ได้เฉพาะ draft/rejected · สถานะเปลี่ยนได้ทาง RPC/engine เท่านั้น (trigger wi_documents_guard)
--   ② bucket `wi-images` (public read เหมือน pe-images · เขียน = has_perm('wi:edit'))
--   ③ ใบงานระบบ e-Workflow `wi_doc` (record) 2 ขั้น check → approve · ผู้จัดทำ = ผู้กดส่ง (created_by ของใบงาน)
--   ④ wf_request_publish: ด่านใบผูกระเบียนรู้จัก wi_doc (โครง 2 ขั้นตายตัว ปรับได้เฉพาะผู้อนุมัติ) — 4M เหมือนเดิมเป๊ะ
--   ⑤ RPC wi_submit · ⑥ trigger wf_wi_sync (ผล engine → wi_documents · CAS ไม่ตรง = ล้มทั้งก้อน)
--   ⑦ สิทธิ์ page:/wi-builder + wi:edit · ⑧ ทะเบียนเอกสาร doc_forms 'wi_program'
--
-- ROLLBACK (ไม่มีข้อมูลเดิมถูกแตะ · ย้อนได้ทั้งก้อน):
--   drop trigger if exists trg_wf_wi_sync on public.wf_instances; drop function if exists public.wf_wi_sync();
--   drop function if exists public.wi_submit(uuid, timestamptz);
--   คืน wf_request_publish จาก archive.bk_fn_20261201b_wi (คอลัมน์ def — รันทั้งแถว)
--   update wf_defs set status='retired' where key='wi_doc';  (ห้าม delete — wf_instances อ้างอยู่)
--   drop table if exists public.wi_documents;  (ถ้ายังไม่มีข้อมูลจริง)
--   delete from role_permissions where permission_key in ('page:/wi-builder','wi:edit');
--   delete from permission_catalog where resource='wi' and action='edit';
--   delete from doc_forms where doc_key='wi_program';
--   drop policy wi_images_* on storage.objects; delete from storage.buckets where id='wi-images' (ต้องว่างก่อน)
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

-- ── สำรองฟังก์ชันที่จะแก้ ────────────────────────────────────────────────────────────────────────
create schema if not exists archive;
create table if not exists archive.bk_fn_20261201b_wi as
  select p.proname::text as name, pg_get_functiondef(p.oid) as def, now() as saved_at
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'wf_request_publish';

-- ── ① ตาราง ───────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.wi_documents (
  id              uuid primary key default gen_random_uuid(),
  title           text not null check (btrim(title) <> ''),
  wi_code         text,                                   -- เลขที่ WI (ฝ่ายเอกสารออก) — ไม่บังคับ
  rev             integer not null default 0 check (rev >= 0),
  prev_id         uuid references public.wi_documents(id) on delete set null,
  section         text,                                   -- ส่วนงานเจ้าของ (ขอบเขตการแก้)
  unit            text,                                   -- แผนก (ข้อความบนหัวใบ · ว่าง = ใช้ส่วนงาน)
  steps           jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array'),
  status          text not null default 'draft' check (status in ('draft', 'in_review', 'approved', 'rejected')),
  reject_reason   text,
  wf_instance_id  uuid,
  created_by      uuid default auth.uid() references public.profiles(id) on delete set null,
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  approved_at     timestamptz
);
create index if not exists wi_documents_status_idx on public.wi_documents (status, updated_at desc);

alter table public.wi_documents enable row level security;
drop policy if exists wi_documents_select on public.wi_documents;
drop policy if exists wi_documents_insert on public.wi_documents;
drop policy if exists wi_documents_update on public.wi_documents;
drop policy if exists wi_documents_delete on public.wi_documents;
-- อ่าน: ทุกคนที่ login (WI = คู่มือของทุกคน)
create policy wi_documents_select on public.wi_documents for select to authenticated using (true);
-- เขียน: ถือ wi:edit + เป็นเจ้าของ/admin/ส่วนงานอยู่ในขอบเขตที่แก้ได้ (ชั้น ③ — app_write_units = บ้านจริง ∪ หน่วยที่มอบหมาย)
create policy wi_documents_insert on public.wi_documents for insert to authenticated
  with check (has_perm('wi:edit') and created_by = auth.uid() and status = 'draft'
              and (section is null or section = any(app_write_units()) or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'::user_role)));
create policy wi_documents_update on public.wi_documents for update to authenticated
  using (has_perm('wi:edit') and (created_by = auth.uid() or section = any(app_write_units())
         or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'::user_role)))
  with check (has_perm('wi:edit') and (section is null or section = any(app_write_units()) or created_by = auth.uid()
         or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'::user_role)));
-- ลบ: เฉพาะร่างที่ยังไม่เคยส่ง (ไม่มีใบงาน) — ใบที่เคยเข้าสายเซ็นแล้วห้ามลบ (ประวัติลายเซ็นอ้างอยู่)
create policy wi_documents_delete on public.wi_documents for delete to authenticated
  using (has_perm('wi:edit') and status = 'draft' and wf_instance_id is null
         and (created_by = auth.uid() or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'::user_role)));
grant select, insert, update, delete on public.wi_documents to authenticated;

drop trigger if exists trg_audit on public.wi_documents;
create trigger trg_audit after insert or delete or update on public.wi_documents for each row execute function fn_audit();

-- 🔒 ด่าน: เนื้อหาแก้ได้เฉพาะ draft/rejected · สถานะ/ช่องสายเซ็นเปลี่ยนได้ทาง RPC/engine เท่านั้น (esm.wf_sync)
create or replace function public.wi_documents_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if current_setting('esm.wf_sync', true) is distinct from 'on' then
      new.status := 'draft'; new.wf_instance_id := null; new.approved_at := null; new.reject_reason := null;
    end if;
    select full_name into new.created_by_name from profiles where id = new.created_by;
    return new;
  end if;
  if current_setting('esm.wf_sync', true) = 'on' then new.updated_at := now(); return new; end if;
  if old.status not in ('draft', 'rejected') then
    raise exception 'WI นี้อยู่ระหว่างเซ็น/อนุมัติแล้ว — แก้ไม่ได้ (อนุมัติแล้วให้กด "ออก Rev ใหม่")';
  end if;
  if new.status is distinct from old.status or new.wf_instance_id is distinct from old.wf_instance_id
     or new.approved_at is distinct from old.approved_at or new.created_by is distinct from old.created_by
     or new.rev is distinct from old.rev or new.prev_id is distinct from old.prev_id then
    raise exception 'สถานะ/Rev ของ WI เปลี่ยนได้ผ่านปุ่มส่งเซ็นเท่านั้น';
  end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists trg_wi_documents_guard on public.wi_documents;
create trigger trg_wi_documents_guard before insert or update on public.wi_documents
  for each row execute function wi_documents_guard();

-- ── ② bucket รูปหน้าจอ ─────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public) values ('wi-images', 'wi-images', true) on conflict (id) do nothing;
drop policy if exists wi_images_read on storage.objects;
drop policy if exists wi_images_write on storage.objects;
drop policy if exists wi_images_update on storage.objects;
create policy wi_images_read on storage.objects for select using (bucket_id = 'wi-images');
create policy wi_images_write on storage.objects for insert to authenticated with check (bucket_id = 'wi-images' and has_perm('wi:edit'));
create policy wi_images_update on storage.objects for update to authenticated using (bucket_id = 'wi-images' and has_perm('wi:edit'));
-- ไม่มี policy DELETE โดยตั้งใจ — Rev เก่าที่อนุมัติแล้วอ้างรูปเดิมอยู่ (ลบรูป = ใบอนุมัติแล้วรูปหาย)

-- ── ③ ใบงานระบบ wi_doc ────────────────────────────────────────────────────────────────────────────
--   owner_section 'ระบบ' = ไม่มีส่วนงานไหนตรง ⇒ แก้ผู้อนุมัติที่ /workflow-designer ได้เฉพาะ admin (wf_can_own)
do $$
declare did uuid; vid uuid;
begin
  if exists (select 1 from wf_defs where key = 'wi_doc') then return; end if;
  insert into wf_defs (key, name, description, owner_section, number_prefix, status)
  values ('wi_doc', 'WI การใช้โปรแกรม — ตรวจสอบ/อนุมัติ', 'ใบงานระบบ: สายเซ็นของ WI การใช้โปรแกรม (ตัวเอกสารอยู่ที่ /wi-builder) · ปรับได้เฉพาะผู้ตรวจสอบ/ผู้อนุมัติ', 'ระบบ', 'WI', 'draft')
  returning id into did;
  insert into wf_versions (def_id, version_no, form_schema, flow_schema, start_roles, status, published_at)
  values (did, 1, '{"fields": []}'::jsonb,
    '{"record": "wi_doc", "onReturn": "first", "steps": [
       {"key": "check", "label": "ผู้ตรวจสอบ", "kind": "approve", "sig_label": "ผู้ตรวจสอบ",
        "assignee": {"rule": "creator_head", "levels": 1}},
       {"key": "approve", "label": "ผู้อนุมัติ", "kind": "approve", "sig_label": "ผู้อนุมัติ",
        "assignee": {"rule": "creator_head", "levels": 2}}]}'::jsonb,
    '{}', 'published', now())
  returning id into vid;
  update wf_defs set current_version_id = vid, status = 'active' where id = did;
end $$;

-- ── ④ wf_request_publish: ใบผูกระเบียนรู้จัก wi_doc (ส่วน 4M / ใบอื่น เหมือนเดิมเป๊ะ) ─────────────────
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
  -- 🔒 ใบผูกระเบียน: ใบงานระบบเท่านั้น (key = ชนิดเอกสาร) · โครงขั้นตายตัว
  if (d.key in ('four_m', 'wi_doc') or rec is not null) and rec is distinct from d.key then
    raise exception 'ใบงานระบบ "%" ต้องผูกเอกสารชนิดเดียวกัน (และใบอื่นผูกเอกสารระบบไม่ได้)', d.key;
  end if;
  if rec is not null and rec not in ('four_m', 'wi_doc') then raise exception 'เอกสารที่ผูก "%" ระบบไม่รู้จัก', rec; end if;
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
  if rec = 'wi_doc' then
    if b is not null then raise exception 'ใบ WI ผูกรอบเอกสารซ้อนไม่ได้'; end if;
    if n <> 2 or v.flow_schema->'steps'->0->>'key' <> 'check' or v.flow_schema->'steps'->1->>'key' <> 'approve' then
      raise exception 'ใบ WI ต้องมี 2 ขั้นตามลำดับ ผู้ตรวจสอบ → ผู้อนุมัติ (ปรับได้เฉพาะผู้เซ็น)';
    end if;
    if coalesce(v.flow_schema->'steps'->0->>'kind', 'approve') <> 'approve' or coalesce(v.flow_schema->'steps'->1->>'kind', 'approve') <> 'approve'
       or (v.flow_schema->'steps'->0) ? 'skip_if' or (v.flow_schema->'steps'->1) ? 'skip_if' then
      raise exception 'ขั้นของใบ WI ต้องเป็นขั้นอนุมัติ (ไม่มีเงื่อนไขข้ามขั้น)';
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
    if st->'assignee'->>'rule' = 'perm_in_line' and b is null and rec is distinct from 'four_m' then
      raise exception 'ขั้น "%" ใช้กฎ "ตามไลน์" ได้เฉพาะใบที่ผูกไลน์', coalesce(st->>'label', st->>'key');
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

-- ── ⑤ ส่งเซ็น: ผู้กดส่ง = ผู้จัดทำ (created_by ของใบงาน ⇒ กฎ creator_head ไล่หัวหน้าของคนนี้) ─────────────
create or replace function public.wi_submit(p_id uuid, p_expected_updated timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare w wi_documents%rowtype; d wf_defs%rowtype; v wf_versions%rowtype; me profiles%rowtype;
        pre text; ym text; seq int; no text; iid uuid; uids uuid[]; sec text; blocked text;
begin
  if not has_perm('wi:edit') then raise exception 'คุณไม่มีสิทธิ์ส่ง WI (wi:edit)'; end if;
  select * into me from profiles where id = auth.uid();
  select * into w from wi_documents where id = p_id for update;
  if not found then raise exception 'ไม่พบ WI นี้'; end if;
  if w.status not in ('draft', 'rejected') then raise exception 'WI นี้ส่งเซ็นไปแล้ว'; end if;
  if p_expected_updated is not null and w.updated_at <> p_expected_updated then
    raise exception 'มีคนแก้ WI นี้ระหว่างที่คุณเปิดอยู่ — โหลดใหม่ก่อนส่ง';
  end if;
  if not (w.created_by = me.id or me.role = 'admin'::user_role or w.section = any(app_write_units())) then
    raise exception 'WI นี้อยู่นอกขอบเขตส่วนงานที่คุณแก้ได้';
  end if;
  if jsonb_array_length(w.steps) = 0 then raise exception 'ยังไม่มีขั้นตอน — เพิ่มอย่างน้อย 1 ขั้นก่อนส่ง'; end if;
  select * into d from wf_defs where key = 'wi_doc';
  if not found or d.status <> 'active' or d.current_version_id is null then raise exception 'ใบงานเซ็น WI ยังไม่เปิดใช้ (แจ้ง admin ที่ /workflow-designer)'; end if;
  select * into v from wf_versions where id = d.current_version_id;
  sec := coalesce(nullif(btrim(w.section), ''), nullif(btrim(me.section), ''));
  pre := upper(coalesce(d.number_prefix, d.key));
  ym := to_char(now() at time zone 'Asia/Bangkok', 'YYMM');
  perform pg_advisory_xact_lock(hashtext('wf_doc_no:' || pre || ym));
  select coalesce(max(nullif(regexp_replace(doc_no, '^.*-', ''), '')::int), 0) + 1 into seq
    from wf_instances where doc_no like pre || '-' || ym || '-%' and doc_no ~ '-[0-9]+$';
  no := pre || '-' || ym || '-' || lpad(seq::text, 3, '0');
  insert into wf_instances (def_id, version_id, doc_no, title, data, status, current_step, section, created_by, created_by_name, subject_kind, subject_key)
  values (d.id, v.id, no, 'WI ' || coalesce(w.wi_code || ' ', '') || 'Rev.' || w.rev || ' · ' || left(w.title, 80),
          jsonb_build_object('wi_id', w.id, 'title', w.title, 'rev', w.rev, 'wi_code', w.wi_code),
          'in_progress', 0, sec, me.id, me.full_name, 'wi_doc', w.id::text)
  returning id into iid;
  insert into wf_actions (instance_id, step_index, action, actor_id, actor_name, comment)
  values (iid, null, 'submit', me.id, me.full_name, case when w.status = 'rejected' then 'แก้แล้วส่งใหม่' else 'ส่งเซ็น WI' end);
  perform set_config('esm.wf_sync', 'on', true);
  update wi_documents set status = 'in_review', wf_instance_id = iid, reject_reason = null where id = w.id;
  perform set_config('esm.wf_sync', 'off', true);
  uids := wf_open_step(iid);
  select blocked_reason into blocked from wf_instances where id = iid;
  return jsonb_build_object('id', iid, 'doc_no', no, 'blocked', blocked,
    'notify', jsonb_build_array(jsonb_build_object('event', 'wf.task_assigned', 'users', to_jsonb(coalesce(uids, '{}')),
      'text', format('WI "%s" Rev.%s รอคุณตรวจสอบ (%s)', left(w.title, 60), w.rev, no))));
end $$;
revoke all on function public.wi_submit(uuid, timestamptz) from public, anon;
grant execute on function public.wi_submit(uuid, timestamptz) to authenticated;

-- ── ⑥ ผลของ engine → wi_documents ───────────────────────────────────────────────────────────────────
create or replace function public.wf_wi_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare a record; wid uuid := new.subject_key::uuid; n int := 0;
begin
  if new.status is not distinct from old.status then return null; end if;
  select actor_id, acted_at, comment into a from wf_actions
   where instance_id = new.id and action in ('approve', 'reject', 'cancel', 'revoke') order by id desc limit 1;
  perform set_config('esm.wf_sync', 'on', true);
  if new.status = 'approved' then
    update wi_documents set status = 'approved', approved_at = coalesce(a.acted_at, now())
     where id = wid and status = 'in_review' and wf_instance_id = new.id;
  elsif new.status = 'rejected' then
    update wi_documents set status = 'rejected', reject_reason = a.comment
     where id = wid and status = 'in_review' and wf_instance_id = new.id;
  elsif new.status in ('cancelled', 'revoked') then
    -- ผู้จัดทำยกเลิกการส่ง (ก่อนมีคนเซ็น) / เพิกถอน = กลับเป็นร่างแก้ต่อได้
    update wi_documents set status = 'draft'
     where id = wid and status in ('in_review', 'approved') and wf_instance_id = new.id;
  else
    perform set_config('esm.wf_sync', 'off', true);
    return null;
  end if;
  get diagnostics n = row_count;
  perform set_config('esm.wf_sync', 'off', true);
  if n = 0 then raise exception 'WI ไม่อยู่ในสถานะที่ใบงานคาดไว้ (มีคนแก้ทางอื่น) — โหลดใหม่'; end if;
  return null;
end $$;
drop trigger if exists trg_wf_wi_sync on public.wf_instances;
create trigger trg_wf_wi_sync after update on public.wf_instances
  for each row when (new.subject_kind = 'wi_doc') execute function wf_wi_sync();

-- ── ⑦ สิทธิ์ ──────────────────────────────────────────────────────────────────────────────────────
insert into permission_catalog (resource, action, label, group_name, sort)
select 'wi', 'edit', 'WI การใช้โปรแกรม: สร้าง/แก้/ส่งเซ็น', 'ภาพรวม', 142
where not exists (select 1 from permission_catalog where resource = 'wi' and action = 'edit');

insert into role_permissions (role, permission_key, allowed)
select r::user_role, k, true
from unnest(array['admin', 'manager', 'supervisor']) r, unnest(array['page:/wi-builder', 'wi:edit']) k
where not exists (select 1 from role_permissions x where x.role = r::user_role and x.permission_key = k);

-- ── ⑧ ทะเบียนเอกสาร (เลขฟอร์ม/Rev ของ "แบบฟอร์ม WI" ตั้งที่ /doc-forms · ยังไม่มีเลขทางการ = null) ─────────
insert into doc_forms (doc_key, form_code, title, paper_size, orientation, paper_basis, paper_unit, used_route)
select 'wi_program', null, 'WORK INSTRUCTION (การใช้โปรแกรม)', 'A4', 'landscape', 'document', 'เล่ม', '/wi-builder'
where not exists (select 1 from doc_forms where doc_key = 'wi_program');
