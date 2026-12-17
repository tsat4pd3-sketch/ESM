-- ══ 🔧 อาการเสีย (failure mode) แบบเลือกจากทะเบียน — ช่างเลือกตอนลงผลซ่อม (2026-12-10 · คำสั่ง user) ══
-- project: DR ("Product DB" · eyhclzkifitbhbljgoav)
-- 1) ทะเบียน mtn_failure_modes — `key` เก็บลง mtn_orders.failure_mode (text เดิม · ไม่ผูก FK · ค่าเก่าที่พิมพ์มือยังโชว์ตามเดิม)
-- 2) mtn_repair_types.requires_failure_mode — ประเภทงานที่ "เครื่องเสีย" ต้องเลือกอาการ (ตั้งเองได้ที่แท็บ ตั้งค่า › ประเภทงานซ่อม)
-- 3) mtn_orders.failure_mode_note — หมายเหตุเมื่อเลือก "ระบุไม่ได้"
-- ย้อนได้: ทุกอย่างเป็นของใหม่/คอลัมน์ใหม่ที่มี default · ถอด = drop ตาราง/คอลัมน์ (หลัง revert โค้ด)
-- DR = anon เสมอ ⇒ RLS เปิด anon+authenticated (เหมือน mtn_repair_types) · สิทธิ์ปุ่มคุมที่จอ can('mtn_repair','manage_master')

create table if not exists public.mtn_failure_modes (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text not null,
  hint text,
  keywords text[] not null default '{}',
  sort_order int not null default 0,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by_name text,
  updated_by_uid uuid
);

alter table public.mtn_failure_modes enable row level security;
drop policy if exists mtn_failure_modes_sel on public.mtn_failure_modes;
drop policy if exists mtn_failure_modes_ins on public.mtn_failure_modes;
drop policy if exists mtn_failure_modes_upd on public.mtn_failure_modes;
create policy mtn_failure_modes_sel on public.mtn_failure_modes for select to anon, authenticated using (true);
create policy mtn_failure_modes_ins on public.mtn_failure_modes for insert to anon, authenticated with check (true);
create policy mtn_failure_modes_upd on public.mtn_failure_modes for update to anon, authenticated using (true) with check (true);
-- ไม่มี DELETE — รหัสถูกอ้างจากใบซ่อมด้วยข้อความ ⇒ เลิกใช้ = is_active=false
grant select, insert, update on public.mtn_failure_modes to anon, authenticated;

drop trigger if exists trg_audit on public.mtn_failure_modes;
create trigger trg_audit after insert or update or delete on public.mtn_failure_modes for each row execute function public.fn_audit();
drop trigger if exists trg_set_updated_at on public.mtn_failure_modes;
create trigger trg_set_updated_at before update on public.mtn_failure_modes for each row execute function public.fn_set_updated_at();

insert into public.mtn_failure_modes (key, label, hint, keywords, sort_order) values
  ('wear',      'สึกหรอ',              'ลูกปืน/บุช/ใบมีด/สายพาน สึกตามอายุ',        '{สึก,หมดอายุ,ลูกปืน,บุช,สายพาน,ยืด}', 10),
  ('broken',    'แตก / หัก / ขาด',      'ชิ้นส่วนแตก หัก ขาด',                        '{แตก,หัก,ขาด,ร้าว,บิ่น}', 20),
  ('loose',     'หลวม / คลอน',          'น็อต/ข้อต่อ/ตัวยึด หลวม',                     '{หลวม,คลอน,คลาย,โยก}', 30),
  ('leak',      'รั่ว',                 'ลม/น้ำมัน/น้ำ/ไฮดรอลิก รั่ว',                 '{รั่ว,ซึม,หยด}', 40),
  ('clog',      'อุดตัน / สกปรก',       'กรองตัน ฝุ่น เศษงาน สิ่งสกปรก',               '{ตัน,อุด,สกปรก,ฝุ่น,เศษ,คราบ}', 50),
  ('overheat',  'ร้อนเกิน',             'มอเตอร์/น้ำมัน/ชุดขับ ร้อนผิดปกติ',           '{ร้อน,ไหม้,ควัน}', 60),
  ('misadjust', 'ตั้งค่าเพี้ยน',        'ระยะ/แรงดัน/ตำแหน่ง/ศูนย์ เพี้ยน',            '{เพี้ยน,เยื้อง,ศูนย์,ปรับตั้ง,ระยะ,ตั้งใหม่}', 70),
  ('electric',  'ไฟฟ้าขาด / ลัด',       'สายไฟ คอนแทค ฟิวส์ เบรกเกอร์ ไฟลัด',          '{ไฟ,ฟิวส์,เบรกเกอร์,ลัด,ช็อต,สายไฟ,คอนแทค}', 80),
  ('sensor',    'เซนเซอร์ผิดพลาด',      'เซนเซอร์/ลิมิต/พร็อกซ์ ไม่จับ หรือจับผิด',    '{เซนเซอร์,เซ็นเซอร์,sensor,ลิมิต,limit,proximity,พร็อก}', 90),
  ('program',   'โปรแกรม / PLC',        'โปรแกรม PLC/หุ่นยนต์ ค้าง หรือผิด',           '{โปรแกรม,plc,program,robot,หุ่นยนต์,รีเซ็ต,reset}', 100),
  ('jam',       'ติดขัด',               'ชิ้นงาน/กลไก ติดค้าง เดินไม่สุด',             '{ติด,ขัด,ค้าง,ฝืด}', 110),
  ('unknown',   'ระบุไม่ได้',           'ต้องเขียนหมายเหตุว่าทำไมระบุไม่ได้',            '{}', 999)
on conflict (key) do nothing;

alter table public.mtn_repair_types add column if not exists requires_failure_mode boolean not null default false;
update public.mtn_repair_types set requires_failure_mode = true
 where prefix in ('BM', 'CM', 'QC') and requires_failure_mode = false;

alter table public.mtn_orders add column if not exists failure_mode_note text;

notify pgrst, 'reload schema';
