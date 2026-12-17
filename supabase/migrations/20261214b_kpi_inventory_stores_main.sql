-- MAIN (ewhdfqwfwofivojtsizn · จอ Supabase "MAIN") · 2026-12-14 · 📦 สต็อกรายคลัง (Sloc SAP) → ตัวแปรฐาน inventory_baht รายหน่วย
-- user: "inventory จากไฟล์ monthly report ก็ดึงรายละเอียดให้ครบ" · "ลงแยกตามพื้นที่"
-- ชีท "8.1 Inventory by Store" = แถวละคลัง (Manager · Sloc SAP · Name Sloc · Commit · Target · Jan..Dec) · แต่ละคลังเป็นของคนละหน่วย
-- ⇒ 3 ตาราง: ทะเบียนคลัง (sloc → หน่วยในผัง) · ค่ารายเดือน (บาท) · เป้าต่อปี (Commit/Target)
-- ⇒ trigger `kpi_inv_store_rollup(year)` รวมเป็น kpi_base_inputs.inventory_baht ของ "หน่วยที่ผูก + หน่วยแม่ในผัง + ทั้งโรงงาน"
--    (แบบเดียวกับ csat-rollup 24/11 · act01-rollup 08/12) · แถวที่ rollup เขียน = created_by_name 'inv-store-rollup'
--    · เดือนที่ไม่มีค่าคลังเลย = ลบเฉพาะแถวที่ rollup เป็นเจ้าของ (ค่าที่คนกรอกมือเดือนอื่นไม่แตะ · ห้ามเขียน 0)
--    · คลังที่ยังไม่ผูกหน่วย = เข้าแค่ยอดรวมโรงงาน (จอต้องเขียนว่าค้างกี่คลัง)
--    · ขอบเขตเก็บแบบ canonical เดียวกับ fn_kpi_scope_canon (scope_value = coalesce(org_nodes.code, name))
-- สิทธิ์: อ่านทุกคน · เขียน has_perm('kpi:manage') (คีย์เดียวกับตัวเลขฐาน) · ชั้น ③ ขอบเขต = ฝั่งจอ writeScope
-- rollback (ย้อนได้หมด ไม่มี DDL กับตารางเดิม):
--   drop trigger if exists trg_kpi_inv_values_rollup on public.kpi_inventory_store_values;
--   drop trigger if exists trg_kpi_inv_stores_rollup on public.kpi_inventory_stores;
--   drop function if exists public.trg_kpi_inv_store_rollup_all(); drop function if exists public.kpi_inv_store_rollup(int);
--   drop table if exists public.kpi_inventory_store_values; drop table if exists public.kpi_inventory_store_targets; drop table if exists public.kpi_inventory_stores;
--   delete from public.kpi_base_inputs where var_key='inventory_baht' and created_by_name='inv-store-rollup';
--   (⚠️ แถว inventory_baht ที่คนกรอกไว้ก่อนแล้ว rollup ทับ (ม.ค. 2026: plant · PD1 · PD2 · BIG/SMALL PRESS) จะหายไปด้วย — ค่าเดิมอยู่ใน audit_log)

create table if not exists public.kpi_inventory_stores (
  id              uuid primary key default gen_random_uuid(),
  sloc            text not null unique,              -- รหัสคลัง SAP (P401 · S408 · Maker)
  name            text not null,                     -- ชื่อคลังตามชีท
  manager_name    text,                              -- ผู้ดูแลตามชีท (text · ไม่ผูก employees)
  scope_kind      text,                              -- หน่วยในผังที่คลังนี้เป็นของ (section/department) · null = ยังไม่ผูก
  scope_value     text,
  sort_order      int  not null default 0,
  is_active       boolean not null default true,
  note            text,
  created_by      uuid,
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((scope_kind is null) = (scope_value is null)),
  check (scope_kind is null or scope_kind in ('section','department'))
);
comment on table public.kpi_inventory_stores is 'ทะเบียนคลัง SAP (Sloc) จากชีท 8.1 Inventory by Store → ผูกหน่วยในผัง · trigger รวมเป็น kpi_base_inputs.inventory_baht';

create table if not exists public.kpi_inventory_store_values (
  id              uuid primary key default gen_random_uuid(),
  year            int  not null,
  month           int  not null check (month between 1 and 12),
  sloc            text not null references public.kpi_inventory_stores(sloc) on update cascade on delete cascade,
  amount          numeric not null,                  -- มูลค่าสต็อกสิ้นเดือน (บาท) · ไม่มีค่า = ไม่มีแถว (ห้าม 0 แทนว่าง)
  source          text not null default 'manual',    -- manual | import
  source_file     text,
  created_by      uuid,
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (year, month, sloc)                         -- คอลัมน์ล้วน ⇒ upsert ได้ (กฎ DB ข้อ 3)
);
comment on table public.kpi_inventory_store_values is 'มูลค่าสต็อกรายคลัง × เดือน (บาท) — ต้นทางของ inventory_baht รายหน่วย';

create table if not exists public.kpi_inventory_store_targets (
  id              uuid primary key default gen_random_uuid(),
  year            int  not null,
  sloc            text not null references public.kpi_inventory_stores(sloc) on update cascade on delete cascade,
  commit_amount   numeric,
  commit_days     numeric,
  target_amount   numeric,
  target_days     numeric,
  created_by      uuid,
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (year, sloc)
);
comment on table public.kpi_inventory_store_targets is 'Commit/Target สต็อกรายคลังต่อปี ตามชีท 8.1 (บาท + วัน ที่ชีทคิด — อ้างอิง ไม่ใช่ตัวตัดสิน KPI)';

do $$ declare t text; begin
  foreach t in array array['kpi_inventory_stores','kpi_inventory_store_values','kpi_inventory_store_targets'] loop
    execute format('alter table public.%I enable row level security', t);
    begin execute format('create policy %I on public.%I for select using (true)', t||'_read', t); exception when duplicate_object then null; end;
    begin execute format('create policy %I on public.%I for all using (has_perm(''kpi:manage'')) with check (has_perm(''kpi:manage''))', t||'_write', t); exception when duplicate_object then null; end;
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop trigger if exists trg_updated on public.%I', t);
    execute format('create trigger trg_updated before update on public.%I for each row execute function public.fn_set_updated_at()', t);
    if exists (select 1 from pg_proc where proname='fn_audit') then
      execute format('drop trigger if exists trg_audit on public.%I', t);
      execute format('create trigger trg_audit after insert or update or delete on public.%I for each row execute function public.fn_audit()', t);
    end if;
  end loop;
end $$;

-- 🔁 รวมสต็อกรายคลัง → kpi_base_inputs.inventory_baht ของปีนั้น
--   หน่วยที่ผูก (+ หน่วยแม่ไล่ขึ้นตามผัง จนถึง section) = Σ คลังที่อยู่ใต้ · ทั้งโรงงาน = Σ ทุกคลัง (รวมที่ยังไม่ผูก)
--   เดือนที่ไม่มีค่าคลังเลย = ลบเฉพาะแถว 'inv-store-rollup' · ขอบเขตที่เคยเขียนแล้วไม่อยู่ในชุดใหม่ (เปลี่ยนลิงก์คลัง) = ลบเฉพาะแถวของ rollup
create or replace function public.kpi_inv_store_rollup(p_year int) returns void
language plpgsql security definer set search_path = public as $$
declare m int; r record; done text[];
begin
  for m in 1..12 loop
    if not exists (select 1 from public.kpi_inventory_store_values v where v.year = p_year and v.month = m) then
      delete from public.kpi_base_inputs b where b.year = p_year and b.month = m and b.var_key = 'inventory_baht' and b.created_by_name = 'inv-store-rollup';
      continue;
    end if;
    done := array[]::text[];
    for r in
      with recursive linked as (
        select s.scope_kind, s.scope_value, v.amount
          from public.kpi_inventory_store_values v
          join public.kpi_inventory_stores s on s.sloc = v.sloc
         where v.year = p_year and v.month = m and s.is_active and s.scope_kind is not null and s.scope_value is not null
      ), node as (
        select l.amount, o.id, o.kind, coalesce(o.code, o.name) val, o.parent_id, 0 depth
          from linked l
          join public.org_nodes o on o.is_active and o.kind = l.scope_kind and (coalesce(o.code, o.name) = l.scope_value or o.name = l.scope_value)
        union all
        select n.amount, p.id, p.kind, coalesce(p.code, p.name), p.parent_id, n.depth + 1
          from node n join public.org_nodes p on p.id = n.parent_id and p.is_active and p.kind in ('section','department')
         where n.depth < 6
      )
      select kind, val, sum(amount) amt from node group by 1, 2
      union all
      select 'plant', '', sum(v.amount) from public.kpi_inventory_store_values v where v.year = p_year and v.month = m
    loop
      done := done || (r.kind || '|' || r.val);
      update public.kpi_base_inputs b set value = r.amt, updated_at = now(), created_by_name = 'inv-store-rollup'
       where b.year = p_year and b.month = m and b.var_key = 'inventory_baht' and b.scope_kind = r.kind and coalesce(b.scope_value,'') = r.val
         and b.value is distinct from r.amt;
      if not exists (select 1 from public.kpi_base_inputs b where b.year = p_year and b.month = m and b.var_key = 'inventory_baht'
                     and b.scope_kind = r.kind and coalesce(b.scope_value,'') = r.val) then
        insert into public.kpi_base_inputs (year, month, scope_kind, scope_value, var_key, value, created_by_name)
          values (p_year, m, r.kind, r.val, 'inventory_baht', r.amt, 'inv-store-rollup');
      end if;
    end loop;
    delete from public.kpi_base_inputs b where b.year = p_year and b.month = m and b.var_key = 'inventory_baht' and b.created_by_name = 'inv-store-rollup'
      and not ((b.scope_kind || '|' || coalesce(b.scope_value,'')) = any (done));
  end loop;
end $$;
revoke all on function public.kpi_inv_store_rollup(int) from public;
grant execute on function public.kpi_inv_store_rollup(int) to authenticated, service_role;

-- นำเข้าทีละหลายสิบแถว ⇒ trigger ระดับ statement · รวมใหม่ทุกปีที่มีค่า (ไม่กี่ปี = ถูก) · เปลี่ยนลิงก์คลังก็รวมใหม่
create or replace function public.trg_kpi_inv_store_rollup_all() returns trigger
language plpgsql security definer set search_path = public as $$
declare y int;
begin
  for y in select distinct year from public.kpi_inventory_store_values loop perform public.kpi_inv_store_rollup(y); end loop;
  return null;
end $$;
drop trigger if exists trg_kpi_inv_values_rollup on public.kpi_inventory_store_values;
create trigger trg_kpi_inv_values_rollup after insert or update or delete on public.kpi_inventory_store_values
  for each statement execute function public.trg_kpi_inv_store_rollup_all();
drop trigger if exists trg_kpi_inv_stores_rollup on public.kpi_inventory_stores;
create trigger trg_kpi_inv_stores_rollup after insert or update or delete on public.kpi_inventory_stores
  for each statement execute function public.trg_kpi_inv_store_rollup_all();


-- ═══ seed ทะเบียนคลัง 30 รหัส จากชีท 8.1 ที่ user วางมา 14/12 · ลิงก์คลัง→หน่วย ตั้งต้นให้ (เปลี่ยนได้ที่จอ) ═══
-- (ตัวเลข Commit/Target/รายเดือน = ข้อมูล ไม่อยู่ใน migration — ลงผ่าน SQL/จอนำเข้า · 📄 docs/modules/obeya-kpi-board.md §สต็อกรายคลัง)
-- ที่มาของลิงก์: PD1 แยก BIG/SMALL PRESS ตรงกับยอดที่หน่วยกรอกไว้ ม.ค. 2026 (241,444 / 841,380) · PD3 = P409+P411 · PD4 = P410+P412
--   ตรงกับ Commit DSI ที่ตั้งไว้ (0.35 / 0.05 วัน) · PD2 แยกไลน์ตามชื่อลูกค้า (P413 TSRA ชี้แผนกไม่ได้ = ระดับส่วนงาน) · คลังของ
--   คุณปราโมช (Maker · S410 · W40x) ไม่พบในทะเบียนพนักงาน ⇒ ชี้ที่ Planning&Store ระดับส่วนงาน · Q401 = QA
-- scope_value = canonical (coalesce(code,name) ของโหนด) · โหนดไม่พบ = ปล่อยว่าง (ยังไม่ผูก) ไม่เดา
insert into public.kpi_inventory_stores (sloc, name, manager_name, scope_kind, scope_value, sort_order, created_by_name)
select x.sloc, x.name, x.mgr,
       case when o.id is null then null else x.kind end,
       case when o.id is null then null else coalesce(o.code, o.name) end,
       x.ord, 'seed 14/12'
from (values
  ('P401','งานปั๊ม200T','คุณศักดา กะลาศรี','department','SMALL PRESS',0),
  ('P405','งานปั้ม 110/300T','คุณศักดา กะลาศรี','department','SMALL PRESS',1),
  ('P406','งานปั้ม600T','คุณศักดา กะลาศรี','department','BIG PRESS',2),
  ('P407','งานปั้ม800T','คุณศักดา กะลาศรี','department','BIG PRESS',3),
  ('P408','งานปั้ม3200T','คุณศักดา กะลาศรี','department','BIG PRESS',4),
  ('P402','Assy 1 GMI','คุณศิริพร แซ่ก๊วย','department','Assembly Line A - GM',5),
  ('P403','Assy 2 Suzuki','คุณศิริพร แซ่ก๊วย','department','Assembly Line C - Suzuki',6),
  ('P404','Assy 3 FTM/AAT','คุณศิริพร แซ่ก๊วย','department','Assembly Line B - FORD',7),
  ('P413','ASSY TSRA','คุณศิริพร แซ่ก๊วย','section','PD2',8),
  ('P409','HYD#1-2/LSC#1-7','คุณดุลยทรรศน์ ลาภธนสารสมบัติ','department','HYDROFORM',9),
  ('P410','LSC#8-9','คุณดุลยทรรศน์ ลาภธนสารสมบัติ','section','PD4',10),
  ('P411','ASSYAPRON-E50','คุณดุลยทรรศน์ ลาภธนสารสมบัติ','department','LINE APRON ASSY',11),
  ('P412','ASSYGOR-LWRBAR','คุณดุลยทรรศน์ ลาภธนสารสมบัติ','section','PD4',12),
  ('R401','RAW MATERIAL','คุณวิทยา คำสุขุม','department','STORE',13),
  ('R402','RM Ford','คุณวิทยา คำสุขุม','department','STORE',14),
  ('S401','ชิ้นส่วนภายใน','คุณวิทยา คำสุขุม','department','STORE',15),
  ('S402','ชิ้นส่วนภายนอก','คุณวิทยา คำสุขุม','department','STORE',16),
  ('S403','สโตร์ก่อนชุบ','คุณวิทยา คำสุขุม','department','STORE',17),
  ('S404','Supply (CKD)','คุณวิทยา คำสุขุม','department','STORE',18),
  ('S405','สโตร์หลังชุบ','คุณวิทยา คำสุขุม','department','STORE',19),
  ('S406','Semi Ford','คุณวิทยา คำสุขุม','department','STORE',20),
  ('S407','Purchase Ford','คุณวิทยา คำสุขุม','department','STORE',21),
  ('S408','สโตร์งาน Blank','คุณวิทยา คำสุขุม','department','STORE',22),
  ('Maker','Maker','คุณปราโมช ดอยลอม','section','Planning&Store',23),
  ('S410','สโตร์ก่อนแพ็ค','คุณปราโมช ดอยลอม','section','Planning&Store',24),
  ('W401','GMI-Steel','คุณปราโมช ดอยลอม','section','Planning&Store',25),
  ('W402','Suzuki-Steel','คุณปราโมช ดอยลอม','section','Planning&Store',26),
  ('W403','FTM/AAT Steel','คุณปราโมช ดอยลอม','section','Planning&Store',27),
  ('W404','FG TSG STEEL','คุณปราโมช ดอยลอม','section','Planning&Store',28),
  ('Q401','รอตรวจสอบ FQA','คุณเด่นดวง ดวงธนู','section','QA',29)
) x(sloc, name, mgr, kind, node, ord)
left join public.org_nodes o on o.is_active and o.kind = x.kind and o.name = x.node
on conflict (sloc) do nothing;

-- ตรวจผล (MAIN): select sloc, name, scope_kind, scope_value from kpi_inventory_stores order by sort_order;  -- scope ว่าง = โหนดในผังไม่มีจริง
