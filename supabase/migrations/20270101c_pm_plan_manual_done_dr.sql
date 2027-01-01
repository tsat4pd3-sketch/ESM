-- DR ("Product DB" · eyhclzkifitbhbljgoav) — วันที่คนปิดงาน PM เองต้องไม่ถูกคำนวณทับ (01/01/2027)
-- เดิม: ปิดแผนประสาน PM แล้วเขียน last_done_at ตรงๆ · พอ pm_refresh_plan รันอีกครั้ง เอาวันของใบตรวจล่าสุดมาทับ
--       ⇒ วันทำล่าสุดย้อนกลับ แผนขึ้นเกินกำหนดทั้งที่ทำแล้ว
-- ใหม่: เก็บแยกที่ manual_done_at · ฟังก์ชันใช้วันที่ใหม่กว่าระหว่างใบตรวจกับวันที่คนปิด
-- ว่าง = พฤติกรรมเดิมทุกแผน · ย้อน: สร้างฟังก์ชันจาก 20261002_pm_cycle_basis_run_day.sql (ปล่อยคอลัมน์ไว้ได้)
begin;
alter table public.pm_plans add column if not exists manual_done_at timestamptz;
create or replace function public.pm_refresh_plan(p_checklist_id uuid)
returns void language plpgsql security definer as $$
declare
  v_type       text;
  v_basis      text;
  v_interval   int;
  v_threshold  numeric;
  v_line       text;
  v_last       timestamptz;
  v_last_id    uuid;
  v_last_date  date;
  v_time_due   date;
  v_usage_due  date;
  v_produced   numeric;
  v_days_since numeric;
  v_rate       numeric;
  v_health     numeric;
  v_next       date;
  v_reason     text;
begin
  select plan_type, cycle_basis, interval_days, usage_threshold, usage_source_line
    into v_type, v_basis, v_interval, v_threshold, v_line
    from public.pm_plans where checklist_id = p_checklist_id;
  if not found then return; end if;

  select inspected_at, id into v_last, v_last_id
    from public.inspections
    where checklist_id = p_checklist_id
      and approval_status is distinct from 'rejected'
    order by inspected_at desc
    limit 1;
  -- คนปิดงานจากแผนประสาน PM (ไม่มีใบตรวจ) ใหม่กว่าใบตรวจล่าสุด = ใช้วันนั้น
  select greatest(v_last, manual_done_at) into v_last
    from public.pm_plans where checklist_id = p_checklist_id;
  v_last_date := case when v_last is not null then (v_last at time zone 'Asia/Bangkok')::date end;

  -- 🔴 run_day: "ครบกำหนด" เป็นเงื่อนไข (เดินครบ N วัน) ไม่ใช่วันที่ ⇒ เขียน null ไว้
  --    เขียนวันปฏิทินไว้ = จอที่ยังไม่รู้จัก basis จะอ่านว่าค้าง ทั้งที่เครื่องไม่ได้เดิน
  if v_basis = 'run_day' then
    update public.pm_plans
       set last_done_at       = v_last,
           last_inspection_id = v_last_id,
           next_due_date      = null,
           next_due_reason    = 'run_day',
           health_score       = null
     where checklist_id = p_checklist_id;
    return;
  end if;

  -- Time component (Preventive)
  if v_interval is not null and v_last_date is not null then
    v_time_due := v_last_date + v_interval;
  end if;

  -- Usage component (Predictive) — only for usage/hybrid plans with a threshold + line
  if v_type in ('usage','hybrid') and v_threshold is not null and v_threshold > 0 and v_line is not null then
    select coalesce(sum(po.qty), 0) into v_produced
      from public.prod_orders po
      join public.production_sessions ps on ps.id = po.session_id
      where ps.line_name = v_line
        and po.confirmed_at is not null
        and (v_last is null or po.confirmed_at > v_last);

    v_health := greatest(0, least(100, round(100 * (1 - v_produced / v_threshold))));

    if v_last_date is not null and v_produced > 0 then
      v_days_since := greatest(1, ((now() at time zone 'Asia/Bangkok')::date - v_last_date));
      v_rate := v_produced / v_days_since;
      v_usage_due := v_last_date + ceil(v_threshold / v_rate)::int;
    end if;
  end if;

  if v_type = 'usage' then
    v_next := v_usage_due; v_reason := 'usage';
  elsif v_type = 'hybrid' then
    if v_time_due is not null and v_usage_due is not null then
      if v_usage_due <= v_time_due then v_next := v_usage_due; v_reason := 'usage';
      else v_next := v_time_due; v_reason := 'time'; end if;
    else
      v_next   := coalesce(v_usage_due, v_time_due);
      v_reason := case when v_usage_due is not null then 'usage' else 'time' end;
    end if;
  else
    v_next := v_time_due; v_reason := 'time';
  end if;

  -- ⚠️ ท่อนนี้คัดมาจากฟังก์ชันตัวจริงใน DB แบบคำต่อคำ (pg_get_functiondef 02/10)
  --    `last_inspection_id` ไม่ใช่ `last_inspection` · `health_score = v_health` ไม่ใช่ coalesce
  --    · ไม่แตะ `updated_at` — ห้ามแก้ให้ "ดูดีขึ้น" ตรงนี้ มันคือพฤติกรรมเดิมที่ต้องคงไว้
  update public.pm_plans set
    last_done_at = v_last, last_inspection_id = v_last_id,
    next_due_date = coalesce(v_next, next_due_date),
    next_due_reason = coalesce(v_reason, next_due_reason),
    health_score = v_health
  where checklist_id = p_checklist_id;
end $$;
commit;
notify pgrst, 'reload schema';
