-- สิทธิ์ "เพิ่ม/แก้เครื่องจักร + ทะเบียนประเภทเครื่องจักร" — MAIN project (ewhdfqwfwofivojtsizn)
-- 2026-12-08 · คำสั่ง user: "ประเภทเครื่องจักร ตอนนี้ใครก็เพิ่มได้และกลายเป็นเพิ่มมั่ว ·
--   แยก equip ออกจาก machine เฉพาะ admin กับทีมซ่อมบำรุงเท่านั้นที่จะเพิ่มเครื่องจักรของตัวเองได้
--   แต่พวก equipment ที่แผนกอื่นเพิ่ม จะไม่สามารถลงไปเครื่องจักรได้"
--
-- วัดของจริงก่อนแก้ (08/12):
--   `machines:create` / `machines:edit` แจกถึง admin · dept_admin · manager · mtn · supervisor
--     ⇒ หัวหน้า/ผู้จัดการ **ทุกแผนก** เพิ่มเครื่องจักรและแก้ทะเบียนประเภทได้
--   ทะเบียน `machine_types` (DR) 41 แถว มีของที่ไม่ใช่ประเภทเครื่องจักรปนอยู่
--     ("QA ตรวจชิ้นงาน" · "Die Change" · "ทั่วไป" · "Tools" · "Gripper" · "PAN") ·
--     พิมพ์ผิด ("Tranformer" · "Tranfer") · ทับแกนอื่น ("Jig fixture" = ชนิด jig) · sort_order ซ้ำ 3 คู่
--
-- คีย์ใหม่ **ตัวเดียว** `machines:kind_machine` — คุมทั้ง 2 เรื่องที่เป็นของเดียวกัน:
--   ① เพิ่ม/แก้แถว `machines` ที่ `equipment_kind='machine'`  ② แก้ทะเบียน `machine_types`
--   เจ้าของกฎฝั่งจอ = `src/utils/equipWriteGate.js` (ห้ามเขียนเงื่อนไข role/ทีมซ้ำในหน้า)
--
-- 🔴 ไม่แตะ `machines:create` / `machines:edit` / `machines:delete` เลย
--    ⇒ ชนิด die / jig / facility และแผนกอื่น **พฤติกรรมเดิมเป๊ะ** ไม่มีใครเสียทางเพิ่มของเดิม
-- 🔴 ด่านนี้อยู่ฝั่งจอเท่านั้น — `machines`/`machine_types` อยู่ DR ที่วิ่งด้วย role `anon`
--    (policy จริงวันนี้ = `using(true) / check(true)` ต่อ `public`) ⇒ RLS เช็คสิทธิ์ไม่ได้
--    จะคุมฝั่ง server ต้องผ่าน Edge Function — **ยังไม่ได้ทำ เป็น known gap**
-- 🔴 คีย์ใหม่ต้องลง `permission_catalog` ด้วย ไม่งั้นจอ /permissions ไม่ขึ้น
--    (ด่าน `permissionCatalogCoverage.test.mjs`)
--
-- ย้อนกลับ (rollback) — ถอดคีย์ออก = จอถอยไปใช้สิทธิ์เดิมเอง (`mayWriteMachineKind` seeded=false):
--   delete from public.role_permissions   where permission_key = 'machines:kind_machine';
--   delete from public.permission_catalog where resource = 'machines' and action = 'kind_machine';

insert into public.permission_catalog (resource, action, label, group_name, sort)
values ('machines', 'kind_machine',
        'เครื่องจักร: เพิ่ม/แก้ชนิด "เครื่องจักร" + ทะเบียนประเภท (ทีมซ่อมบำรุง)',
        'ตั้งค่าโปรแกรม,ฐานข้อมูล', 923)
on conflict (resource, action) do update
  set label = excluded.label, group_name = excluded.group_name, sort = excluded.sort;

insert into public.role_permissions (role, permission_key, allowed)
select r::public.user_role, 'machines:kind_machine', true
  from unnest(array['admin', 'mtn']) as r
on conflict (role, permission_key) do update set allowed = true;
