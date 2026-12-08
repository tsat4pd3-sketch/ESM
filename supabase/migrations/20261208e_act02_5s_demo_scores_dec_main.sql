-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- ♻️ 5S — สุ่มคะแนนตัวอย่าง Self + Committee ทุกพื้นที่ (Active) ช่วง 1–5/12/2026 · ผ่านเป้าทุกใบ (คำสั่ง user 08/12)
--   Self ≥ 85% (pass_self:2026) · Committee ≥ 80% (pass_committee:2026) — คะแนนรายข้อ 4 หรือ 5 เท่านั้น (ไม่มีข้อต่ำ ⇒ ไม่ต้องมีใบปัญหา)
--   Self: ผู้ตรวจคนเดิมของใบ Self พ.ย. ของพื้นที่นั้น · Committee: ทีม/ผู้ตรวจ/ผู้รับตรวจ เดิมของรอบ ก.ย.
--   Committee ต้องผูกแผน ⇒ สร้างแผนรอบ 4 (เดือน 12 · สัปดาห์ 1) ทีมเดียวกับรอบ 3
--   🏷️ ทุกแถวติด updated_by_name = 'สุ่มคะแนนตัวอย่าง 5S ธ.ค. (smf01)' — แยก/ลบทิ้งได้
-- รันซ้ำได้ (เลขใบ/แผนซ้ำ = ข้าม)
-- ตรวจ: select audit_type, count(*), min(percent_score), max(percent_score) from act02_audit where updated_by_name = 'สุ่มคะแนนตัวอย่าง 5S ธ.ค. (smf01)' group by 1;
-- ย้อนกลับ:
--   delete from act02_audit where updated_by_name = 'สุ่มคะแนนตัวอย่าง 5S ธ.ค. (smf01)';   -- คะแนนรายข้อลบตาม (cascade)
--   delete from act02_audit_plan where updated_by_name = 'สุ่มคะแนนตัวอย่าง 5S ธ.ค. (smf01)';

do $$
declare
  TAG constant text := 'สุ่มคะแนนตัวอย่าง 5S ธ.ค. (smf01)';
  a record; prev record; v_plan uuid; v_id uuid; v_at timestamptz; v_no text;
  v_type text; v_drop int; v_total numeric; v_items int; v_max numeric;
begin
  select count(*), sum(score_max) into v_items, v_max from act02_checklist where year = 2026 and status = 'Active';
  if v_items is null or v_items = 0 then raise exception 'ไม่มีหัวข้อตรวจปี 2026'; end if;

  for a in select * from act02_area where status = 'Active' order by area_code loop
    foreach v_type in array array['SELF', 'COMMITTEE'] loop
      -- วัน 1–5 ธ.ค. · 08:30–16:30 เวลาไทย
      v_at := (date '2026-12-01' + floor(random() * 5)::int + time '08:30' + (floor(random() * 480) || ' minutes')::interval) at time zone 'Asia/Bangkok';
      v_no := case when v_type = 'SELF' then 'S-' else 'C-' end || a.area_code || '-' || to_char(v_at at time zone 'Asia/Bangkok', 'DDMMYY') || '-01';
      if exists (select 1 from act02_audit where audit_no = v_no)
         or exists (select 1 from act02_audit where act_area = a.act_area and audit_type = v_type and updated_by_name = TAG) then
        continue;
      end if;

      v_plan := null;
      if v_type = 'COMMITTEE' then
        select team, auditors, receivers into prev from act02_audit
         where act_area = a.act_area and audit_type = 'COMMITTEE' and year = 2026 order by audited_at desc limit 1;
        insert into act02_audit_plan (year, act_area, month, week, round, team, updated_by_name)
          select 2026, a.act_area, 12, 1, 4, coalesce(prev.team, p.team), TAG
            from (select team from act02_audit_plan where year = 2026 and act_area = a.act_area order by month desc limit 1) p
        on conflict (year, act_area, month, week) do nothing;
        select act_audit_plan into v_plan from act02_audit_plan where year = 2026 and act_area = a.act_area and month = 12 and week = 1;
      else
        select null::text as team, auditors, receivers into prev from act02_audit
         where act_area = a.act_area and audit_type = 'SELF' and year = 2026 order by audited_at desc limit 1;
      end if;

      -- จำนวนข้อที่ได้ 4 (ที่เหลือ 5) — Self 86–96% · Committee 81–94%
      v_drop := case when v_type = 'SELF' then 5 + floor(random() * 13)::int else 8 + floor(random() * 16)::int end;

      insert into act02_audit (audit_no, year, audit_type, act_area, act_audit_plan, team, auditors, receivers,
                               audited_at, status, updated_by_name)
        values (v_no, 2026, v_type, a.act_area, v_plan,
                case when v_plan is null then null else (select team from act02_audit_plan where act_audit_plan = v_plan) end, coalesce(prev.auditors, '{}'), coalesce(prev.receivers, '{}'),
                v_at, 'COMPLETED', TAG)
      returning act_audit into v_id;

      insert into act02_audit_score (act_audit, act_checklist, score)
        select v_id, c.act_checklist, case when c.rn <= v_drop then c.score_max - 1 else c.score_max end
          from (select act_checklist, score_max, row_number() over (order by random()) rn
                  from act02_checklist where year = 2026 and status = 'Active') c;

      select sum(score) into v_total from act02_audit_score where act_audit = v_id;
      update act02_audit set total_score = v_total, percent_score = round(v_total * 100.0 / v_max, 2), result = 'PASS'
       where act_audit = v_id;
    end loop;
  end loop;
end $$;
