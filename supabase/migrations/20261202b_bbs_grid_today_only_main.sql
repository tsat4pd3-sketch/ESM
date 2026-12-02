-- 🦺 BBS = Daily Checker มาตรฐาน รอบ 3 (MAIN · ชื่อในจอ "MAIN" · ewhdfqwfwofivojtsizn · 2026-12-02)
--
-- user เคาะ 02/12: ติ๊กมือ = วันนี้เท่านั้น · เติมจาก PPE = เติมย้อนได้ภายในเดือน · ผู้ตรวจสแกนบัตรก่อนติ๊ก
--                  · ย้ายข้อมูลเก่า (bbs_* ส.ค.–พ.ย.) เข้าจอใหม่ (wf_grid_*) ในรอบนี้
--
-- ① wf_grid_cells.updated_by_code = รหัสบัตรผู้ตรวจที่ติ๊กช่องนั้น (additive · nullable)
-- ② trigger `trg_wf_grid_cells_bbs_today` — เฉพาะใบ def_key = 'bbs_grid' (ใบตารางอื่นไม่โดน)
--    ตรรกะต้องตรงกับ `bbsCellGate()` (src/utils/checkGrid.js · มีเทส):
--      วันทำงาน = เวลาไทย − 8 ชม. · วันของช่อง = period_from + (col − 1)
--      · source = 'manual' (คนติ๊ก)  : วันของช่อง = วันนี้
--      · source อื่น (ตัวเติม PPE)    : เดือนเดียวกับวันนี้ AND ≤ วันนี้
--      · UPDATE: แถวเดิมที่ติ๊กมือของวันอื่น = แก้ไม่ได้ · DELETE: ได้เฉพาะช่องของวันนี้
--      · `auth.uid() is null` (SQL Editor / migration) = ผ่าน
-- ③ ย้ายข้อมูล bbs_sheets/bbs_observations/bbs_row_notes → wf_grid_* (copy · ของเดิมไม่แตะ)
--    · ช่องที่มีอยู่แล้วในตารางใหม่ไม่ทับ (on conflict do nothing — วัดแล้ว 0 ช่องขัดกัน)
--    · id ที่สร้างบันทึกใน archive.bbs_grid_migrated_20261202 (ไว้ย้อน)

-- ① ─────────────────────────────────────────────────────────────────────────
alter table public.wf_grid_cells add column if not exists updated_by_code text;
comment on column public.wf_grid_cells.updated_by_code is 'รหัสบัตรพนักงานผู้ตรวจที่ติ๊กช่องนี้ (สแกน) — BBS ตั้งแต่ 2026-12-02 · แถวเก่า/ตัวเติมอัตโนมัติ = null';

-- ② ─────────────────────────────────────────────────────────────────────────
create or replace function public.wf_grid_cells_bbs_today()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_today date := ((now() at time zone 'Asia/Bangkok') - interval '8 hours')::date;
  v_from  date;
  v_def   text;
  v_d     date;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select def_key, period_from into v_def, v_from from wf_grid_sheets
   where id = case when tg_op = 'DELETE' then old.sheet_id else new.sheet_id end;
  if v_def is distinct from 'bbs_grid' then return coalesce(new, old); end if;

  if tg_op in ('UPDATE', 'DELETE') then
    v_d := v_from + (old.col - 1);
    if (tg_op = 'DELETE' or old.source = 'manual') and v_d <> v_today then
      raise exception 'ช่อง BBS วันที่ % ปิดรับแล้ว — ติ๊ก/ล้างได้เฉพาะวันนี้ (%)', v_d, v_today using errcode = 'P0001';
    end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    select period_from into v_from from wf_grid_sheets where id = new.sheet_id;
    v_d := v_from + (new.col - 1);
    if new.source = 'manual' and v_d <> v_today then
      raise exception 'ติ๊ก BBS ได้เฉพาะวันนี้ (%) — ห้ามลงย้อนหลัง/ล่วงหน้า (%)', v_today, v_d using errcode = 'P0001';
    end if;
    if new.source <> 'manual' and (v_d > v_today or date_trunc('month', v_d) <> date_trunc('month', v_today)) then
      raise exception 'เติม BBS อัตโนมัติได้เฉพาะเดือนนี้ถึงวันนี้ (%) — ช่องวันที่ % อยู่นอกช่วง', v_today, v_d using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists trg_wf_grid_cells_bbs_today on public.wf_grid_cells;
create trigger trg_wf_grid_cells_bbs_today
  before insert or update or delete on public.wf_grid_cells
  for each row execute function public.wf_grid_cells_bbs_today();

-- ③ ─────────────────────────────────────────────────────────────────────────
create table if not exists archive.bbs_grid_migrated_20261202 (kind text not null, id uuid not null, primary key (kind, id));

with ins as (
  insert into public.wf_grid_sheets (def_key, line_name, section, period_from, period_to, header, updated_by_uid, updated_by_name, created_at, updated_at)
  select 'bbs_grid', s.line_name, s.section, (s.month_key || '-01')::date,
         ((s.month_key || '-01')::date + interval '1 month' - interval '1 day')::date,
         jsonb_strip_nulls(jsonb_build_object('legacy_sheet_id', s.id, 'inspector_uid', s.inspector_uid,
           'inspector_name', s.inspector_name, 'inspector_code', s.inspector_code,
           'inspector_sig_url', s.inspector_sig_url, 'migrated_from', 'bbs_sheets 2026-12-02')),
         s.updated_by_uid, s.updated_by_name, s.created_at, s.updated_at
    from public.bbs_sheets s
   where not exists (select 1 from public.wf_grid_sheets g
                      where g.def_key = 'bbs_grid' and g.line_name = s.line_name and g.period_from = (s.month_key || '-01')::date)
  returning id)
insert into archive.bbs_grid_migrated_20261202 select 'sheet', id from ins;

with ins as (
  insert into public.wf_grid_cells (sheet_id, row_key, col, mark, item_seq, note, source, updated_by_uid, updated_by_name, created_at, updated_at)
  select g.id, o.employee_id::text, o.day, o.mark, o.agreement_seq, o.note, o.source, o.updated_by_uid, o.updated_by_name, o.created_at, o.updated_at
    from public.bbs_observations o
    join public.bbs_sheets s on s.id = o.sheet_id
    join public.wf_grid_sheets g on g.def_key = 'bbs_grid' and g.line_name = s.line_name and g.period_from = (s.month_key || '-01')::date
  on conflict (sheet_id, row_key, col) do nothing
  returning id)
insert into archive.bbs_grid_migrated_20261202 select 'cell', id from ins;

with ins as (
  insert into public.wf_grid_row_notes (sheet_id, row_key, note, updated_by_uid, updated_by_name, created_at, updated_at)
  select g.id, n.employee_id::text, n.note, n.updated_by_uid, n.updated_by_name, n.created_at, n.updated_at
    from public.bbs_row_notes n
    join public.bbs_sheets s on s.id = n.sheet_id
    join public.wf_grid_sheets g on g.def_key = 'bbs_grid' and g.line_name = s.line_name and g.period_from = (s.month_key || '-01')::date
  on conflict (sheet_id, row_key) do nothing
  returning id)
insert into archive.bbs_grid_migrated_20261202 select 'note', id from ins;

-- ── เช็คผล ──
-- select kind, count(*) from archive.bbs_grid_migrated_20261202 group by 1;
-- select to_char(g.period_from,'YYYY-MM') m, count(distinct g.id) sheets, count(c.id) cells
--   from wf_grid_sheets g left join wf_grid_cells c on c.sheet_id = g.id
--  where g.def_key = 'bbs_grid' group by 1 order by 1;
--
-- ── ⏪ rollback (ย้อนได้ทั้งหมด · ตาราง bbs_* เดิมไม่ถูกแตะ) ──
-- drop trigger if exists trg_wf_grid_cells_bbs_today on public.wf_grid_cells;
-- drop function if exists public.wf_grid_cells_bbs_today();
-- delete from public.wf_grid_row_notes where id in (select id from archive.bbs_grid_migrated_20261202 where kind = 'note');
-- delete from public.wf_grid_cells     where id in (select id from archive.bbs_grid_migrated_20261202 where kind = 'cell');
-- delete from public.wf_grid_sheets    where id in (select id from archive.bbs_grid_migrated_20261202 where kind = 'sheet');
-- (updated_by_code คงไว้ได้ — nullable ไม่กระทบใคร)
