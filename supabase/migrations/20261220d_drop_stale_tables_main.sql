-- ══ 🧹 ชุด C — ถอดตารางค้าง · ฝั่ง Main (Supabase "MAIN" · ewhdfqwfwofivojtsizn) · 2026-12-20 ══
-- document_controls (1 แถว FM-PD-037 "Changing Point Control Record") + document_control_revisions (0 แถว)
--   = ทะเบียนเอกสารรุ่นแรก · ถูกแทนด้วย doc_forms แล้ว (แถว doc_key 'changing_point' · FM-PD-037 · rev 00 · legend ตรงกัน)
--   ไม่มีโค้ด/ฟังก์ชัน/view/FK ภายนอก/publication อ้าง
-- สำรองลง archive ก่อน · drop ไม่ cascade (มีอะไรผูก = ล้มทั้งก้อน)

begin;

create table archive.bk_20261220_document_controls          as select * from public.document_controls;
create table archive.bk_20261220_document_control_revisions as select * from public.document_control_revisions;

drop table public.document_control_revisions;
drop table public.document_controls;

commit;

-- ── คิวรีเช็คผล (ต้องได้ bk 1 · 0 · ตารางเดิม null null) ──
-- select (select count(*) from archive.bk_20261220_document_controls) bk_dc,
--   (select count(*) from archive.bk_20261220_document_control_revisions) bk_rev,
--   to_regclass('public.document_controls') dc, to_regclass('public.document_control_revisions') rev;
