-- ════════════════════════════════════════════════════════════════════════════════════════
-- 📸 snapshot ที่ 4 (ต่อจาก 20261201d) — ให้ RPC rollup อ่าน "ค่าที่ตรึง" ก่อนทะเบียนสด (DR · 01/12)
--
-- ทำไม: `kpi_mtn_rollup` + `obeya_year_rollup` คิดฝั่ง DB ⇒ ถ้ายังอ่าน `dr_downtime_types.category`
--   / `dr_defect_types.excl_from_q` สด **โหมดปีจะตอบคนละเลขกับโหมดเดือน** (ที่คิดใน JS ผ่าน
--   `dtCategoryOf`/`exclFromQOf` ซึ่งให้ค่าที่ตรึงชนะ) = ข้อมูลชุดเดียว 2 คำตอบ ซึ่งโปรเจคนี้ห้าม
--
-- วิธี: แก้เฉพาะบรรทัดที่ตัดสินหมวด/ธง ด้วย `coalesce(<ค่าที่ตรึง>, <ทะเบียนสด>)` โดยอ่านตัวฟังก์ชัน
--   เดิมมาแก้ข้อความแล้ว execute กลับ — **ไม่แตะ logic ส่วนอื่นเลย** (ย้อนได้ด้วย create or replace เดิม)
-- 🔴 หาไม่เจอ = `raise exception` (ห้ามเงียบ) — ถ้า body ถูกแก้โดย migration อื่นภายหลัง
--   ต้องมาแก้ migration นี้ให้ตรง ไม่ใช่ปล่อยให้ผ่านแบบไม่ได้ทำอะไร
-- ════════════════════════════════════════════════════════════════════════════════════════

do $mig$
declare
  d text;
  n int;
begin
  ---------------------------------------------------------------- kpi_mtn_rollup
  d := pg_get_functiondef('public.kpi_mtn_rollup(date,date)'::regprocedure);
  if position($o$coalesce(d.dt_category, t.category, '')$o$ in d) > 0 then
    raise notice 'kpi_mtn_rollup: ตรึงไว้แล้ว ข้าม';
  else
    n := 0;
    if position($o$and coalesce(t.category, '') <> 'planned'$o$ in d) > 0 then n := 1; end if;
    if n = 0 then
      raise exception 'kpi_mtn_rollup: ไม่พบบรรทัดที่ตัดสินหมวด downtime — body เปลี่ยนไปแล้ว ต้องแก้ migration นี้ใหม่';
    end if;
    d := replace(d,
      $o$and coalesce(t.category, '') <> 'planned'$o$,
      $o$and coalesce(d.dt_category, t.category, '') <> 'planned'$o$);
    execute d;
  end if;

  ---------------------------------------------------------------- obeya_year_rollup
  d := pg_get_functiondef('public.obeya_year_rollup(date,date)'::regprocedure);
  if position($o$coalesce(d.dt_category, t.category, '') as category$o$ in d) > 0 then
    raise notice 'obeya_year_rollup: ตรึงไว้แล้ว ข้าม';
  else
    if position($o$coalesce(t.category, '') as category$o$ in d) = 0
       or position($o$filter (where d.is_trial is true or t.excl_from_q is true) as trial_ng$o$ in d) = 0 then
      raise exception 'obeya_year_rollup: ไม่พบบรรทัดที่ตัดสินหมวด/ธงงานทดลอง — body เปลี่ยนไปแล้ว ต้องแก้ migration นี้ใหม่';
    end if;
    d := replace(d,
      $o$coalesce(t.category, '') as category$o$,
      $o$coalesce(d.dt_category, t.category, '') as category$o$);
    d := replace(d,
      $o$filter (where d.is_trial is true or t.excl_from_q is true) as trial_ng$o$,
      $o$filter (where d.is_trial is true or coalesce(d.excl_from_q, t.excl_from_q) is true) as trial_ng$o$);
    execute d;
  end if;
end $mig$;
