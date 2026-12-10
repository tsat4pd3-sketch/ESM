-- MAIN (ewhdfqwfwofivojtsizn · จอ Supabase "MAIN") · 2026-12-08 · 🔗 100P & CR → KPI ตัวแปรฐาน cost_100p (ทั้งโรงงาน)
-- user 08/12: "เช็คเรื่อง 100P มันจะมีอยู่ใน kpi ค่าต้อง single source" → เลือก "ผสม":
--   · ยอดขาย = KPI ตัวเลขฐาน sale_product (บัญชีกรอกที่เดียว) — หน้า 100P อ่านไป ไม่เก็บเอง (ฝั่งโค้ด)
--   · ยอดลด 100P + CR = หน้า 100P เป็นต้นทาง ⇒ trigger นี้รวมเป็น kpi_base_inputs cost_100p ระดับ ทั้งโรงงาน (แบบเดียวกับ csat-rollup 24/11)
-- ค่า = Σ act01_saving.amount (ทุกโปรเจคของปี ทั้ง 100P และ CR ภายใน) + act01_month.cr_pur ของเดือนนั้น
--   · เขียนเฉพาะเดือนที่มี sale_product (ทั้งโรงงาน) — ตรงกับหน้า 100P "นับเฉพาะเดือนที่มียอดขาย" (ยอดลงล่วงหน้าไม่นับ)
--   · ไม่มียอด / ไม่มียอดขาย = ลบแถวที่ rollup เป็นเจ้าของ (ห้ามเขียน 0) · แถวของหน่วย (section ฯลฯ) ไม่แตะ
-- rollback (ย้อนได้หมด ไม่มี DDL กับตารางเดิม):
--   drop trigger if exists trg_act01_saving_kpi on public.act01_saving;
--   drop trigger if exists trg_act01_project_kpi on public.act01_project;
--   drop trigger if exists trg_act01_month_kpi on public.act01_month;
--   drop trigger if exists trg_kpi_sale_act01 on public.kpi_base_inputs;
--   drop function if exists public.trg_act01_kpi_rollup_all(); drop function if exists public.trg_kpi_sale_act01();
--   drop function if exists public.act01_kpi_rollup(int);
--   delete from public.kpi_base_inputs where var_key='cost_100p' and scope_kind='plant' and created_by_name='act01-rollup';

create or replace function public.act01_kpi_rollup(p_year int) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in
    select m.month,
      (select sum(s.amount) from public.act01_saving s join public.act01_project p on p.id = s.project_id
        where p.year = p_year and s.month = m.month) sav,
      (select am.cr_pur from public.act01_month am where am.year = p_year and am.month = m.month) pur,
      exists (select 1 from public.kpi_base_inputs k where k.year = p_year and k.month = m.month and k.scope_kind = 'plant'
              and coalesce(k.scope_value,'') = '' and k.var_key = 'sale_product' and k.value is not null) has_sales
    from generate_series(1,12) m(month)
  loop
    if not r.has_sales or (r.sav is null and r.pur is null) then
      delete from public.kpi_base_inputs b where b.year = p_year and b.month = r.month and b.scope_kind = 'plant'
        and coalesce(b.scope_value,'') = '' and b.var_key = 'cost_100p' and b.created_by_name = 'act01-rollup';
    else
      update public.kpi_base_inputs b set value = coalesce(r.sav,0) + coalesce(r.pur,0), updated_at = now(), created_by_name = 'act01-rollup'
        where b.year = p_year and b.month = r.month and b.scope_kind = 'plant' and coalesce(b.scope_value,'') = '' and b.var_key = 'cost_100p'
          and b.value is distinct from coalesce(r.sav,0) + coalesce(r.pur,0);
      if not exists (select 1 from public.kpi_base_inputs b where b.year = p_year and b.month = r.month and b.scope_kind = 'plant'
                     and coalesce(b.scope_value,'') = '' and b.var_key = 'cost_100p') then
        insert into public.kpi_base_inputs (year, month, scope_kind, scope_value, var_key, value, created_by_name)
          values (p_year, r.month, 'plant', '', 'cost_100p', coalesce(r.sav,0) + coalesce(r.pur,0), 'act01-rollup');
      end if;
    end if;
  end loop;
end $$;
revoke all on function public.act01_kpi_rollup(int) from public;
grant execute on function public.act01_kpi_rollup(int) to authenticated, service_role;

-- นำเข้าไฟล์ทีละหลายร้อยแถว ⇒ trigger ระดับ statement (รวมใหม่ทุกปีที่มีข้อมูล · ไม่กี่ปี = ถูก)
create or replace function public.trg_act01_kpi_rollup_all() returns trigger
language plpgsql security definer set search_path = public as $$
declare y int;
begin
  for y in select year from public.act01_project union select year from public.act01_month loop
    perform public.act01_kpi_rollup(y);
  end loop;
  return null;
end $$;

drop trigger if exists trg_act01_saving_kpi on public.act01_saving;
create trigger trg_act01_saving_kpi after insert or update or delete on public.act01_saving
  for each statement execute function public.trg_act01_kpi_rollup_all();
drop trigger if exists trg_act01_project_kpi on public.act01_project;
create trigger trg_act01_project_kpi after insert or update or delete on public.act01_project
  for each statement execute function public.trg_act01_kpi_rollup_all();
drop trigger if exists trg_act01_month_kpi on public.act01_month;
create trigger trg_act01_month_kpi after insert or update or delete on public.act01_month
  for each statement execute function public.trg_act01_kpi_rollup_all();

-- ยอดขายเปลี่ยน (เดือนใหม่ปิดบัญชี) ⇒ เดือนนั้นเข้า/ออกจากการนับ · กรองแค่ sale_product ทั้งโรงงาน ⇒ แถว cost_100p ที่ rollup เขียนไม่วนกลับมา
-- (กรองในฟังก์ชัน — WHEN ของ trigger insert/delete รวมกันอ้าง OLD/NEW พร้อมกันไม่ได้)
create or replace function public.trg_kpi_sale_act01() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'DELETE' and new.var_key = 'sale_product' and new.scope_kind = 'plant' then
    perform public.act01_kpi_rollup(new.year);
  end if;
  if tg_op = 'DELETE' and old.var_key = 'sale_product' and old.scope_kind = 'plant' then
    perform public.act01_kpi_rollup(old.year);
  end if;
  if tg_op = 'UPDATE' and (old.var_key = 'sale_product' and old.scope_kind = 'plant') and old.year <> new.year then
    perform public.act01_kpi_rollup(old.year);
  end if;
  return null;
end $$;
drop trigger if exists trg_kpi_sale_act01 on public.kpi_base_inputs;
create trigger trg_kpi_sale_act01 after insert or update or delete on public.kpi_base_inputs
  for each row execute function public.trg_kpi_sale_act01();

-- เติมของปีที่มีอยู่แล้ว
do $$ declare y int; begin
  for y in select year from public.act01_project union select year from public.act01_month loop perform public.act01_kpi_rollup(y); end loop;
end $$;

-- ตรวจผล (MAIN):
-- select k.month, k.value cost_100p, k.created_by_name from kpi_base_inputs k
--  where k.year=2026 and k.var_key='cost_100p' and k.scope_kind='plant' order by 1;
