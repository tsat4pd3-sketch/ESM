-- ♻️ MAIN — ผู้รับผิดชอบพื้นที่บันทึก Self Audit ของ 5S เอง (27/12 · คำสั่ง user "ให้ผู้รับผิดชอบพื้นที่บันทึก Self Audit ของ 5ส เอง")
--    ลง/แก้ได้เฉพาะใบ SELF ของพื้นที่ตัวเอง ปีนี้ และมีชื่อตัวเองเป็นผู้ตรวจ · ลบใบไม่ได้ (คณะกรรมการเท่านั้น)
--    Issue ที่ได้จากใบ = ผู้ตรวจคนอื่นยืนยันปิดเหมือนเดิม (act02_issue_verify ห้ามปิดของพื้นที่ตัวเอง) · รันซ้ำได้
create or replace function public.act02_self_row(p_type text, p_year int, p_area uuid, p_auditors text[])
returns boolean language sql stable security definer set search_path = public as $$
  select p_type = 'SELF' and p_year = public.act_year() and public.act02_my_code() = any (p_auditors)
     and exists (select 1 from public.act_all_teams() t where t.activity = 'act02' and t.year = p_year
                    and t.role = 'owner' and t.act_area = p_area and t.code = public.act02_my_code())
$$;
create or replace function public.act02_is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select public.act02_my_code() is not null and exists (select 1 from public.act_all_teams() t where t.activity = 'act02'
     and t.year = public.act_year() and t.role = 'owner' and t.act_area is not null and t.code = public.act02_my_code())
$$;
drop policy if exists act02_audit_owner_insert on public.act02_audit;
create policy act02_audit_owner_insert on public.act02_audit for insert to authenticated
  with check (public.act02_self_row(audit_type, year, act_area, auditors));
drop policy if exists act02_audit_owner_update on public.act02_audit;
create policy act02_audit_owner_update on public.act02_audit for update to authenticated
  using (public.act02_self_row(audit_type, year, act_area, auditors)) with check (public.act02_self_row(audit_type, year, act_area, auditors));
-- คะแนนรายข้อ + Issue ของใบ: policy เดิมเรียกตัวนี้ (act02_audit_score_auditor_write · act02_issue_auditor_write)
create or replace function public.act02_auditor_of(p_audit uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.act02_audit a where a.act_audit = p_audit
    and (public.act02_auditor_row(a.audit_type, a.year, a.auditors) or public.act02_self_row(a.audit_type, a.year, a.act_area, a.auditors)))
$$;
drop policy if exists act_public_5s_owner_insert on storage.objects;
create policy act_public_5s_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'act-public' and name like '5s/issue/%' and (select public.act02_is_owner()));
revoke all on function public.act02_self_row(text, int, uuid, text[]), public.act02_is_owner() from public, anon;
grant execute on function public.act02_self_row(text, int, uuid, text[]), public.act02_is_owner() to authenticated;
-- ย้อนกลับ: drop policy act02_audit_owner_insert, act02_audit_owner_update on act02_audit · act_public_5s_owner_insert on storage.objects ·
--   act02_auditor_of กลับเป็นตัวใน 20261226c · drop function act02_self_row, act02_is_owner
