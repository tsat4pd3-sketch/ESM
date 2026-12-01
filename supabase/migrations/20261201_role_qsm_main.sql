-- ── Main project "MAIN" (ewhdfqwfwofivojtsizn) ──
-- 📋 role ใหม่ `qsm` — ระบบคุณภาพ · สิ่งแวดล้อม · ความปลอดภัย (QMR · EMR · Safety) (2026-12-01 · คำสั่ง user "เพิ่ม role QSM")
--
-- ที่มา: ส่วนงาน QSM (Steel Auto QSM Office Region #2 · CC 2100418020 · ลูก QMR 2100518124 / EMR 2100518224 / Safety 2100518324)
--   เข้าใช้ระบบ 3 คน (officer ทั้งหมด · staff_kind support) · ณัฐลองตั้ง role แล้วไม่ลงตัว:
--   "สิทธิ์ระดับส่วน" = พ่วงสิทธิ์ผลิตมาทั้งก้อน (เปิด/ปิดกะ · 4M · พนักงาน) · "งานเอกสาร" = เปิดใบแจ้งซ่อมไม่ได้ (ไม่มี mtn_repair:report)
--   ⇒ ไม่มี role ที่ตรงกับงาน QSM — เพิ่มตัวใหม่แบบเดียวกับ marketing/viewer/line_checker (enum + seed + roleMeta)
-- ชุดสิทธิ์ (ทุกคีย์มีใน permission_catalog แล้ว · ไม่ seed คีย์ใหม่):
--   · แจ้งซ่อม + ตรวจรับใบตัวเอง (mtn_repair:report — ขั้นตรวจรับของ "ใบตัวเอง" ทำได้เสมอใน mtnStepPerm)
--   · เอกสาร: doc_forms:manage · ความปลอดภัย: bbs:record · bbs:check · safety:record · สิ่งแวดล้อม/พลังงาน: energy:record
--   · ตรวจติดตาม: lpa:record · ทั่วไป: report:export · askbot:use
--   · ไม่มีสิทธิ์ฝั่งผลิตเลย (กะ · 4M · พนักงาน · แผน) · ขอบเขตแก้ = ส่วนงาน QSM ตามกฎชั้น ③ (บ้านจริง/CC) เหมือน role อื่น
-- ⚠️ `alter type … add value` ต้องรันแยกก้อนก่อน (ค่าใหม่ใช้ใน transaction เดียวกันไม่ได้ · 55P04) — ลงผ่าน MCP 2 ก้อน
-- ย้อนกลับ: delete from role_permissions where role::text='qsm'; update profiles set role='supervisor' where id='e22da9ac-f090-4015-b06d-fd3ea0ef484b';
--   delete from production_lines where name='QSM' and unit_kind='support';  (ค่า enum ลบไม่ได้ — ปล่อยไว้ ไม่มีผลเมื่อไม่มีใครใช้)

-- ก้อน 1
alter type public.user_role add value if not exists 'qsm';

-- ก้อน 2 ─────────────────────────────────────────────────────────────────────
insert into public.role_permissions (role, permission_key, allowed)
select 'qsm'::public.user_role, k, true
from unnest(array[
  'mtn_repair:report', 'doc_forms:manage', 'bbs:record', 'bbs:check', 'safety:record', 'energy:record',
  'lpa:record', 'report:export', 'askbot:use',
  'page:/', 'page:/dashboard', 'page:/dept-dashboard', 'page:/mtn-repair', 'page:/doc-forms', 'page:/bbs', 'page:/energy',
  'page:/lpa', 'page:/improvements', 'page:/qa', 'page:/obeya', 'page:/oee-analytics', 'page:/report', 'page:/scrap-report',
  'page:/pe-docs', 'page:/products', 'page:/program-update', 'page:/workflows', 'page:/morning-meeting',
  'page:/factory-map', 'page:/company-calendar', 'page:/activity-5s', 'page:/activity-cfo', 'page:/activity-kyt', 'page:/activity-kaizen'
]) as k
on conflict (role, permission_key) do update set allowed = excluded.allowed;

-- QSM = หน่วยสนับสนุนในทะเบียนไลน์ (เช็คชื่อ/จัดกะ/ยืมคน ทางเดียวกับ QA · STORE · Maintenance — กฎ 05/11)
insert into public.production_lines (name, unit_kind, section, cost_center, parent_line_name, description)
select 'QSM', 'support', 'QSM', '2100418020', null, 'หน่วยสนับสนุน — ระบบคุณภาพ/สิ่งแวดล้อม/ความปลอดภัย (QMR · EMR · Safety)'
where not exists (select 1 from public.production_lines where name = 'QSM');

-- บัญชี QSM ที่มีอยู่ (ธาดาพงศ์ · Safety officer) จาก supervisor → qsm · บ้าน/CC คงเดิม
update public.profiles set role = 'qsm'::public.user_role
 where id = 'e22da9ac-f090-4015-b06d-fd3ea0ef484b' and role::text = 'supervisor';

-- ตรวจผล:
-- select count(*) from role_permissions where role::text='qsm';            -- 34
-- select name, unit_kind, section from production_lines where name='QSM';  -- 1 แถว support
-- select full_name, role from profiles where section='QSM';                -- ธาดาพงศ์ qsm
