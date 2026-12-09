-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- 🎯 5S ปี 2026 — เกณฑ์ผ่านแยกประเภทพื้นที่ (คำสั่ง user 09/12/2026): สำนักงาน 90% · โรงงาน 85% (ทั้ง Self และ Committee)
--   1) ตั้งค่า act02_setting `pass_self|pass_committee:2026:office|factory` (หน้า Dashboard/ฟอร์มอ่านผ่าน `passOf()` ใน src/pages/activity5s/dash.js อยู่แล้ว)
--   2) คะแนนตัวอย่างปี 2026 (ทุกใบเป็นข้อมูลนำเข้า/สุ่ม — updated_by_name 'นำเข้า 5S 2026 (smf01)' / 'สุ่มคะแนนตัวอย่าง 5S ธ.ค. (smf01)')
--      ใบที่ต่ำกว่าเกณฑ์ใหม่ → สุ่มเพิ่มคะแนนรายข้อ (ข้อต่ำสุดก่อน ทีละ 1) จนถึง เกณฑ์ + สุ่ม 0–4 คะแนน · ใบที่ผ่านอยู่แล้วไม่แตะ
--      ไม่มีใบปัญหา (act02_issue) ผูกอยู่ (เช็ค 09/12 = 0 แถว) ⇒ ไม่มีข้อที่ต้องคงคะแนนต่ำไว้
--   สำรองคะแนนเดิมไว้ใน schema archive ก่อนแก้
-- ตรวจ:
--   select ar.area_type, au.audit_type, count(*), min(au.percent_score), round(avg(au.percent_score),2)
--     from act02_audit au join act02_area ar using (act_area) where au.year = 2026 group by 1,2 order by 1,2;
-- ย้อนกลับ:
--   update act02_audit_score s set score = b.score from archive.act02_audit_score_20261209 b
--    where s.act_audit = b.act_audit and s.act_checklist = b.act_checklist;
--   update act02_audit a set total_score = b.total_score, percent_score = b.percent_score, result = b.result
--     from archive.act02_audit_20261209 b where a.act_audit = b.act_audit;
--   delete from act02_setting where setting_key in ('pass_self:2026:office','pass_committee:2026:office','pass_self:2026:factory','pass_committee:2026:factory');

create schema if not exists archive;

create table if not exists archive.act02_audit_score_20261209 as
  select s.* from act02_audit_score s join act02_audit a on a.act_audit = s.act_audit where a.year = 2026;
create table if not exists archive.act02_audit_20261209 as
  select act_audit, total_score, percent_score, result from act02_audit where year = 2026;

insert into act02_setting (setting_key, setting_value, updated_by_name) values
  ('pass_self:2026:office', '90', 'เกณฑ์ 5S แยกที่ (smf01)'),
  ('pass_committee:2026:office', '90', 'เกณฑ์ 5S แยกที่ (smf01)'),
  ('pass_self:2026:factory', '85', 'เกณฑ์ 5S แยกที่ (smf01)'),
  ('pass_committee:2026:factory', '85', 'เกณฑ์ 5S แยกที่ (smf01)')
on conflict (setting_key) do update set setting_value = excluded.setting_value, updated_by_name = excluded.updated_by_name, updated_at = now();

do $$
declare
  r record; v_max numeric; v_total numeric; v_goal numeric; v_fixed int := 0;
begin
  for r in
    select au.act_audit, case when ar.area_type = 'office' then 90 else 85 end as thr
      from act02_audit au join act02_area ar on ar.act_area = au.act_area
     where au.year = 2026
  loop
    select sum(c.score_max), sum(s.score) into v_max, v_total
      from act02_audit_score s join act02_checklist c on c.act_checklist = s.act_checklist
     where s.act_audit = r.act_audit;
    if v_max is null or v_max = 0 then continue; end if;
    if v_total * 100.0 / v_max >= r.thr then continue; end if;

    v_goal := least(v_max - 1, ceil(r.thr * v_max / 100.0) + floor(random() * 5));
    while v_total < v_goal loop
      update act02_audit_score s set score = s.score + 1
       where (s.act_audit, s.act_checklist) = (
         select s2.act_audit, s2.act_checklist
           from act02_audit_score s2 join act02_checklist c on c.act_checklist = s2.act_checklist
          where s2.act_audit = r.act_audit and s2.score < c.score_max
          order by s2.score, random() limit 1);
      if not found then exit; end if;
      v_total := v_total + 1;
    end loop;

    update act02_audit set total_score = v_total, percent_score = round(v_total * 100.0 / v_max, 2), result = 'PASS'
     where act_audit = r.act_audit;
    v_fixed := v_fixed + 1;
  end loop;
  raise notice 'ปรับคะแนน % ใบ', v_fixed;
end $$;
