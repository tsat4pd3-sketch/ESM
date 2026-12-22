-- ═══ DR ("Product DB" eyhclzkifitbhbljgoav) · 2026-12-22 · แก้ด่วน (user สั่ง "เร่งแก้ด่วน") ═══
-- ถอด FK `fk_seta_prod_orders_carry_from` ที่ชุด A (20261220b_fk_set_a_dr.sql) เพิ่มไว้
--
-- 🔴 อาการ: ทุกไลน์ปิดกะไม่ได้ ("โหลด ยอดค้างกะก่อน ไม่สำเร็จ") ตั้งแต่อย่างน้อย 21/12 09:16
--    FK ตัวนี้ทำให้ prod_orders → production_sessions มี 2 เส้น ⇒ คิวรี embed
--    `production_sessions!inner(...)` (~33 จุดในโค้ด · เช่น lib/carryDebtOps.js) ได้ HTTP 300
--    (PGRST201 · เลือกเส้นไม่ได้) แทนข้อมูล
-- 🔴 จะผูกกลับ: ต้องแก้ทุกจุดให้ระบุเส้น `production_sessions!prod_orders_session_id_fkey(...)` ก่อน
--    แล้วค่อยเพิ่ม FK — ไม่งั้นพังแบบเดียวกันอีก (index ix_seta_prod_orders_carry_from ยังอยู่)
-- รันแล้วบน DR 22/12 09:07 (ไทย) · เช็คผล: เหลือ FK prod_orders → production_sessions แค่ prod_orders_session_id_fkey
alter table public.prod_orders drop constraint if exists fk_seta_prod_orders_carry_from;
notify pgrst, 'reload schema';

-- select conname from pg_constraint
-- where conrelid = 'public.prod_orders'::regclass and contype = 'f'
--   and confrelid = 'public.production_sessions'::regclass;
