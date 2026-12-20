-- ══ 🔗 ผูก FK ที่ขาด ชุด A — ฝั่ง Main (Supabase "MAIN" · ewhdfqwfwofivojtsizn) · 2026-12-20 ══
-- ที่มา: ตรวจโครงสร้าง 20/12 — lpa_audit_answers.question_id ชี้คำถามที่ถูกลบไปแล้ว 2,444 จาก 39,155 แถว
--   (ลบก่อนมีด่าน `loadLpaQuestionRefs` · ตอนนี้จอบล็อกการลบคำถามที่มีคำตอบแล้ว ⇒ FK แบบห้ามลบ = ด่านเดียวกันฝั่ง DB)
-- 🔴 ไม่แก้/ไม่ลบข้อมูล — เพิ่ม constraint + index · แถวกำพร้าเดิม = NOT VALID
-- no action ทุกตัว: คำถาม LPA (จอมีด่านแล้ว) · พนักงาน (ไม่มีการลบ ใช้ is_active) · wf_instances (ไม่มีการลบ ·
--   set null จะชน trigger กันแก้ใบที่ยืนยันแล้ว su_doc_guard/wi_documents_guard)
-- ย้อนกลับ: alter table <t> drop constraint <fk_seta_…> · drop index ix_seta_…

begin;

create index if not exists ix_seta_lpa_answers_question on public.lpa_audit_answers (question_id);
create index if not exists ix_seta_ojt_attendees_emp    on public.ojt_training_attendees (employee_id);
create index if not exists ix_seta_su_bookings_wf       on public.su_bookings (wf_instance_id);
create index if not exists ix_seta_su_requests_wf       on public.su_requests (wf_instance_id);
create index if not exists ix_seta_wi_documents_wf      on public.wi_documents (wf_instance_id);

alter table public.lpa_audit_answers add constraint fk_seta_lpa_answers_question
  foreign key (question_id) references public.lpa_questions(id) not valid;
alter table public.ojt_training_attendees add constraint fk_seta_ojt_attendees_emp
  foreign key (employee_id) references public.employees(id);
alter table public.su_bookings add constraint fk_seta_su_bookings_wf
  foreign key (wf_instance_id) references public.wf_instances(id);
alter table public.su_requests add constraint fk_seta_su_requests_wf
  foreign key (wf_instance_id) references public.wf_instances(id);
alter table public.wi_documents add constraint fk_seta_wi_documents_wf
  foreign key (wf_instance_id) references public.wf_instances(id);

commit;

-- ── คิวรีเช็คผล (ต้องได้ fk 5 · not_valid 1 · ix 5) ──
-- select count(*) filter (where contype='f') fk, count(*) filter (where contype='f' and not convalidated) not_valid
--   from pg_constraint where conname like 'fk_seta_%';
-- select count(*) ix from pg_indexes where schemaname='public' and indexname like 'ix_seta_%';
