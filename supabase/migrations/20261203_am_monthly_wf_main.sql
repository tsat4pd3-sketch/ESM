-- ═══════════════════════════════════════════════════════════════════════════════════════
-- 🔧 AM ทบทวนรายเดือน ย้ายเข้า e-Workflow (Daily Checker มาตรฐาน รอบ 4 · คำสั่ง user 03/12 "ย้ายไป e-Workflow รอบนี้")
-- project: MAIN (ewhdfqwfwofivojtsizn · จอ Supabase "MAIN") · 2026-12-03
--
-- สิ่งที่เปลี่ยน:
--   1) `wf_bound_subjects()` เพิ่ม "am" (ฝั่งจอ = BOUND_SUBJECTS ใน src/utils/wfBound.js ต้องตรงกัน · มีเทส)
--   2) ใบงาน `am_monthly` (เผยแพร่แล้ว) — ต่อไลน์ × เดือน × กะ · 1 ขั้น "หัวหน้าแผนก/ส่วน ทบทวน"
--      ผู้เซ็น = ถือ `am:monthly_signoff` ในส่วนงานของไลน์ (คีย์เดิมของระบบลงนามเก่า — ไม่แจกสิทธิ์ใครเพิ่ม)
--   · ไม่มีตัวสแกนเปิดใบ + ไม่มี trigger ล็อก: ผล AM อยู่ DR (คนละ project) — ใบเปิดตอนผู้เซ็นเปิดจอ
--     (`wf_bound_ensure` · เดือนต้องจบก่อน = `period_open`) · ตารางเก่า `am_monthly_signoffs` (0 แถว) ไม่แตะ
--
-- ✅ backward-compatible: ไม่มีคอลัมน์ใหม่ · pokayoke/bbs/grid ใน wf_bound_subjects เหมือนเดิมเป๊ะ
-- ↩️ ROLLBACK (ย้อนโค้ดก่อน แล้วรันใน SQL Editor MAIN):
--   update public.wf_defs set status = 'retired' where key = 'am_monthly';
--   (wf_bound_subjects: รันส่วนนั้นของ 20261126_wf_checkgrid_main.sql ซ้ำเพื่อคืนของเดิม)
-- ═══════════════════════════════════════════════════════════════════════════════════════
begin;

create or replace function public.wf_bound_subjects()
returns jsonb language sql immutable as $$
  select '{"pokayoke": {"label": "Poka-Yoke Check", "record_perm": "pokayoke:record", "link": "/daily-checker?tab=pokayoke", "doc_key": null},
           "bbs":      {"label": "BBS — สังเกตพฤติกรรมความปลอดภัย", "record_perm": "bbs:record", "link": "/daily-checker?tab=bbs", "doc_key": "bbs_observation"},
           "grid":     {"label": "ใบตรวจแบบตาราง (ออกแบบในใบงานนี้)", "record_perm": null, "link": null, "doc_key": null},
           "am":       {"label": "AM — Autonomous Maintenance", "record_perm": "am:record", "link": "/daily-checker?tab=am&sub=monthly", "doc_key": null}}'::jsonb;
$$;

do $$
declare d1 uuid; v1 uuid;
begin
  if not exists (select 1 from wf_defs where key = 'am_monthly') then
    insert into wf_defs (key, name, description, owner_section, number_prefix, status)
    values ('am_monthly', 'AM · ทบทวนรายเดือน',
            'ใบรอบ: หัวหน้าแผนก/ส่วนทบทวนผลตรวจ AM รายเดือน · ต่อไลน์ × เดือน × กะ · เซ็นได้หลังจบเดือน (แทนแผงลงนามเดิม am_monthly_signoffs · 03/12)',
            null, 'AMM', 'draft')
    returning id into d1;
    insert into wf_versions (def_id, version_no, form_schema, flow_schema, start_roles, status, published_at, review_note)
    values (d1, 1, '{"fields":[]}'::jsonb,
      '{"binding":{"subject":"am","period":"month","perShift":true},"onReturn":"first",
        "steps":[
          {"key":"review","label":"หัวหน้าแผนก/ส่วน ทบทวนรายเดือน","sig_label":"ทบทวนโดย","kind":"approve","assignee":{"rule":"perm_in_line","perm":"am:monthly_signoff","match":"section"}}]}'::jsonb,
      '{}', 'published', now(), 'ตั้งต้นโดย migration 20261203_am_monthly_wf_main (คำสั่ง user 03/12)')
    returning id into v1;
    update wf_defs set current_version_id = v1, status = 'active' where id = d1;
  end if;
end $$;

commit;

-- ── เช็คผล ──
-- select public.wf_bound_subjects() ? 'am';
-- select d.key, d.status, v.flow_schema->'binding' from wf_defs d join wf_versions v on v.id = d.current_version_id where d.key = 'am_monthly';
