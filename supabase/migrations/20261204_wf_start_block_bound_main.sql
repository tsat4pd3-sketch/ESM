-- ═══════════════════════════════════════════════════════════════════════════════════════
-- wf_start: ใบรอบเอกสาร (flow_schema.binding) เปิดเองจาก /workflows ไม่ได้ — Main `ewhdfqwfwofivojtsizn` (จอ "MAIN") · 2026-12-04
-- ที่มา: user ถาม "หน้าในภาพรวมไม่เข้าใจว่าใช้งานยังไง" — แท็บ "เปิดใบใหม่" โชว์ Poka-Yoke/BBS/หน้าที่หัวหน้างาน
--   ให้ admin (has_perm ผ่านทุกคีย์) ⇒ กด "ยื่นใบ" = ได้ใบลอยที่ไม่ผูกรอบ/ไลน์ (วัด 04/12: ยังไม่มีใครสร้าง = 0 ใบ)
-- · ตัวฟังก์ชัน = ตัวปัจจุบันบนฐาน (มี wf_next_step) + เพิ่มบรรทัดเดียว: binding ⇒ raise · ใบอื่นเดิมเป๊ะ
-- ROLLBACK: รันตัวเดิมจาก archive.bk_fn_20261204_wf_start (คอลัมน์ def)
-- ═══════════════════════════════════════════════════════════════════════════════════════
create table if not exists archive.bk_fn_20261204_wf_start as
  select 'wf_start'::text proname, pg_get_functiondef('public.wf_start'::regproc) def, now() saved_at;

CREATE OR REPLACE FUNCTION public.wf_start(p_key text, p_title text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d wf_defs%rowtype; v wf_versions%rowtype; me profiles%rowtype; err text; pre text; ym text; seq int; no text; iid uuid; uids uuid[]; k0 int;
begin
  select * into d from wf_defs where key = p_key;
  if not found or d.status <> 'active' or d.current_version_id is null then raise exception 'ใบงานนี้ยังไม่เปิดใช้'; end if;
  select * into v from wf_versions where id = d.current_version_id;
  if v.flow_schema ? 'record' then raise exception 'ใบ "%" ระบบเปิดเองจากตัวเอกสาร — เปิดที่นี่ไม่ได้', d.name; end if;
  if v.flow_schema ? 'binding' then raise exception 'ใบ "%" เป็นใบรอบเอกสาร ระบบเปิดรอบเอง — เปิดที่นี่ไม่ได้', d.name; end if;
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
