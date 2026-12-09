-- 🏷️ กลุ่มลูกค้า (Sale & Marketing แบ่งหน่วยตามกลุ่มลูกค้า · 2026-12-09 · คำสั่ง user)
-- Project: DR ("Product DB" · eyhclzkifitbhbljgoav) · ย้อนกลับได้ (คอลัมน์ nullable · ไม่แตะคอลัมน์เดิม)
-- user เคาะกลุ่ม: FORD · FORD ARGENTINA · ในเครือ TSG · GWM · ISUZU · MYANMAR
-- ชื่อพาร์ท/ไลน์ที่หลุดเข้ามาในทะเบียน (1155B · ACS · Assy GOR297 · ASSY LWRBAR) = ไม่ใส่กลุ่ม (ไม่ลบ — ทะเบียนจับคู่ด้วยข้อความ)
-- rollback: alter table public.customers drop column customer_group;

alter table public.customers add column if not exists customer_group text;
comment on column public.customers.customer_group is 'กลุ่มลูกค้าของ Sale & Marketing (หน่วย) · ว่าง = ไม่เข้ากลุ่ม · utils/customerGroups.js';

update public.customers set customer_group = 'FORD'
 where code in ('FORD','FORD MY20 U704','P703 REDBACK 22B','FTM','AAT','FVL') and customer_group is null;
update public.customers set customer_group = 'FORD ARGENTINA'
 where code in ('ARGEN','ARGENTINA','ARG & SDC','FORD ARGENTINA','SOUTH ARFICA') and customer_group is null;
update public.customers set customer_group = 'ในเครือ TSG'
 where code in ('TSPK','TSESA','TSRA') and customer_group is null;
update public.customers set customer_group = 'GWM'
 where code in ('GWM','GWM ( B01 )') and customer_group is null;
update public.customers set customer_group = 'ISUZU' where code = 'ISUZU RT50' and customer_group is null;
update public.customers set customer_group = 'MYANMAR' where code = 'MYANMAR' and customer_group is null;

-- เช็คผล: select customer_group, string_agg(name, ', ') from public.customers group by 1 order by 1;
