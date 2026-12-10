-- เกณฑ์ Rank อะไหล่ "แยกรายทีม" — DR project (eyhclzkifitbhbljgoav · ชื่อในจอ "Product DB")
-- 2026-12-08 · คำสั่ง user: "spare part แยกตั้ง rank เอง เกณฑ์ไม่เท่ากัน
--   อย่าง jig mtn rank a >45วัน แต่ mtn >60วัน"
--
-- ก่อนแก้: เกณฑ์อยู่ใน `RANK_RULE` ก้อนเดียวในโค้ด (WI-JIG-010 Rev.00 · ของทีม JIG)
--   usageHigh 10 · usageLow 3 · ltShort 15 · ltLong 45 · windowMonths 6
--   ⇒ ทุกทีมถูกตัดสินด้วย WI ของ JIG
--
-- วัดผลกระทบจริงก่อนลง (08/12 · `mtn_spare_parts` ที่ is_active):
--   maintenance 219 ตัว (ตั้ง leadtime ไว้ 97) · production 102 ตัว (ไม่ตั้ง leadtime เลย)
--   jig_maintenance / die_maintenance = **ยังไม่มีอะไหล่ในระบบ** (ใช้ค่าตั้งต้น WI ต่อไป)
--   🎯 ตัวที่ผลเปลี่ยน = maintenance ที่ leadtime **46–60 วัน จำนวน 26 ตัว**
--      (เดิม LT>45 ⇒ Rank A ทันที · เกณฑ์ใหม่ของ MTN คือ >60 ⇒ หลุดขอบ A ไปตัดสินด้วย 2 แกน)
--      ตัวที่ LT>60 อีก 24 ตัวยังเป็น A เหมือนเดิม
--
-- ทำไมเก็บที่ `mtn_teams` ไม่สร้างตารางใหม่:
--   เกณฑ์เป็น "คุณสมบัติของทีม" และ `mtn_teams` เป็นทะเบียนทีมอยู่แล้ว · `pmTeams.js` โหลดด้วย
--   `select('*')` ⇒ คอลัมน์ใหม่มาถึงจอเองไม่ต้องแก้ loader · และไม่เพิ่มพื้นที่ RLS ใหม่ฝั่ง DR
--   (ฝั่ง DR วิ่งด้วย role `anon` — ตารางใหม่ทุกตารางคือ policy เปิดเพิ่มอีกใบ)
--
-- 🔴 ทุกคอลัมน์ **nullable ไม่มี default** = "ทีมนี้ไม่ได้ตั้ง" ⇒ ถอยไปค่าตั้งต้น WI ทีละช่อง
--    (ห้ามใส่ default เป็นเลข WI — จะแยกไม่ออกว่า "ตั้งเท่า WI" กับ "ไม่ได้ตั้ง")
-- 🔴 ค่า ≤ 0 ถือว่าไม่ได้ตั้ง (ตัวอ่าน `rankRuleFor()` ใน src/utils/spareRank.js) — CHECK กันไว้ด้วย
-- 🔴 ไม่แตะ `mtn_spare_parts` และไม่ backfill `rank_override` ของใครเลย
--    Rank คำนวณสดทุกครั้ง (ไม่ได้เก็บลงแถว) ⇒ ลงคอลัมน์นี้แล้วจอคิดใหม่เอง ไม่ต้องไล่อัพเดท
--
-- ย้อนกลับ (rollback) — ถอดคอลัมน์ = โค้ดถอยไป WI เองทุกทีม (rankRuleFor คืนค่าตั้งต้น):
--   alter table public.mtn_teams
--     drop column if exists rank_usage_high, drop column if exists rank_usage_low,
--     drop column if exists rank_lt_short,   drop column if exists rank_lt_long,
--     drop column if exists rank_window_months;
--   (ถอดแค่ค่า ไม่ถอดคอลัมน์: update public.mtn_teams set rank_lt_long = null where key = 'maintenance';)

alter table public.mtn_teams
  add column if not exists rank_usage_high    integer,
  add column if not exists rank_usage_low     integer,
  add column if not exists rank_lt_short      integer,
  add column if not exists rank_lt_long       integer,
  add column if not exists rank_window_months integer;

comment on column public.mtn_teams.rank_usage_high    is 'เกณฑ์ Rank อะไหล่: ใช้ > n ชิ้น/เดือน = A (ว่าง = WI-JIG-010 = 10)';
comment on column public.mtn_teams.rank_usage_low     is 'เกณฑ์ Rank อะไหล่: ใช้ < n ชิ้น/เดือน = แถวล่าง (ว่าง = WI = 3)';
comment on column public.mtn_teams.rank_lt_short      is 'เกณฑ์ Rank อะไหล่: leadtime < n วัน = คอลัมน์ซ้าย (ว่าง = WI = 15)';
comment on column public.mtn_teams.rank_lt_long       is 'เกณฑ์ Rank อะไหล่: leadtime > n วัน = A (ว่าง = WI = 45)';
comment on column public.mtn_teams.rank_window_months is 'เกณฑ์ Rank อะไหล่: หน้าต่างเฉลี่ยการใช้ (เดือน · ว่าง = WI = 6)';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'mtn_teams_rank_rule_positive') then
    alter table public.mtn_teams add constraint mtn_teams_rank_rule_positive check (
      coalesce(rank_usage_high, 1)    > 0 and
      coalesce(rank_usage_low, 1)     > 0 and
      coalesce(rank_lt_short, 1)      > 0 and
      coalesce(rank_lt_long, 1)       > 0 and
      coalesce(rank_window_months, 1) > 0
    );
  end if;
end $$;

-- เกณฑ์ที่ user ระบุมา: MTN (ทีมซ่อมบำรุง) Rank A เมื่อ leadtime > 60 วัน (JIG คง WI 45 วัน)
-- ช่องอื่นปล่อยว่าง = ใช้ WI ตามเดิม (user ระบุมาแค่แกน leadtime)
update public.mtn_teams set rank_lt_long = 60 where key = 'maintenance' and rank_lt_long is null;
