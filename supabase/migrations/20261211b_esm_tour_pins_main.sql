-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 🎈 หมุดจุดนำเสนอบนผังโรงงาน (`/esm-overview?tab=tour`) — Main project `ewhdfqwfwofivojtsizn` (จอ Supabase "MAIN")
-- 2026-12-11 · คำสั่ง user: "เรื่องจุดนำเสนอ เดี๋ยวเราปักหมุดเอง ทำระบบปักหมุดแบบบอลลูน · ใช้คล้ายๆ หน้าผังโรงงานก็ได้"
--
-- ① esm_tour_pins — 1 แถว = 1 จุดนำเสนอ · x/y = % ของรูปผังรวมโรงงาน (factory_map ชุดเดียวกับ /factory-map)
--    x/y ว่าง = ยังไม่ได้ปักบนผัง (จอต้องเขียนบอก ห้ามเดาตำแหน่ง) · pages = [{to,label}] จอที่เปิดโชว์ที่จุดนั้น
-- ② seed 6 จุดจาก Run of Show TCM 14/12 (ยังไม่ปัก — user ปักเอง)
-- ③ สิทธิ์: อ่าน = คนที่เข้า /esm-overview ได้ (piggyback 2 หน้าเดิม เหมือน permissions.js)
--           แก้/ปัก/ลบ = has_perm('esm_overview:tour_edit') · seed admin + manager
--
-- ROLLBACK (ไม่มีข้อมูลเดิมถูกแตะ · ย้อนได้ทั้งก้อน):
--   drop table if exists public.esm_tour_pins;
--   delete from role_permissions where permission_key = 'esm_overview:tour_edit';
--   delete from permission_catalog where resource = 'esm_overview' and action = 'tour_edit';
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

create table if not exists public.esm_tour_pins (
  id          uuid primary key default gen_random_uuid(),
  sort_order  integer not null default 0,
  label       text not null default '' ,               -- เลขบนหัวบอลลูน (เช่น 1, 2, B) · ว่าง = ใช้ลำดับ
  title       text not null check (btrim(title) <> ''),
  note        text,                                    -- จะพูด/โชว์อะไรที่จุดนี้
  pages       jsonb not null default '[]'::jsonb check (jsonb_typeof(pages) = 'array'),
  minutes     integer check (minutes is null or minutes between 0 and 240),
  is_alt      boolean not null default false,          -- ทางเลือก (เช่น สโตร์แทน QA) — วาดเส้นประ
  x           numeric check (x is null or (x >= 0 and x <= 100)),
  y           numeric check (y is null or (y >= 0 and y <= 100)),
  updated_by  uuid default auth.uid(),
  updated_by_name text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint esm_tour_pins_xy_pair check ((x is null) = (y is null))
);
create index if not exists esm_tour_pins_sort_idx on public.esm_tour_pins (sort_order, created_at);

alter table public.esm_tour_pins enable row level security;
drop policy if exists esm_tour_pins_select on public.esm_tour_pins;
drop policy if exists esm_tour_pins_insert on public.esm_tour_pins;
drop policy if exists esm_tour_pins_update on public.esm_tour_pins;
drop policy if exists esm_tour_pins_delete on public.esm_tour_pins;
create policy esm_tour_pins_select on public.esm_tour_pins for select to authenticated
  using (has_perm('page:/esm-overview') or has_perm('page:/live-benefits') or has_perm('page:/group-overview'));
create policy esm_tour_pins_insert on public.esm_tour_pins for insert to authenticated
  with check (has_perm('esm_overview:tour_edit'));
create policy esm_tour_pins_update on public.esm_tour_pins for update to authenticated
  using (has_perm('esm_overview:tour_edit')) with check (has_perm('esm_overview:tour_edit'));
create policy esm_tour_pins_delete on public.esm_tour_pins for delete to authenticated
  using (has_perm('esm_overview:tour_edit'));
grant select, insert, update, delete on public.esm_tour_pins to authenticated;

drop trigger if exists trg_audit on public.esm_tour_pins;
create trigger trg_audit after insert or delete or update on public.esm_tour_pins for each row execute function fn_audit();

-- ② จุดตั้งต้น (Run of Show TCM Smart Factory 14/12) — ยังไม่ปัก · รันซ้ำไม่เพิ่มซ้ำ
insert into public.esm_tour_pins (sort_order, label, title, note, pages, minutes, is_alt)
select v.s, v.l, v.t, v.n, v.p::jsonb, v.m, v.a
from (values
  (10, '0', 'ห้องประชุม — ภาพรวม Smart Factory', 'ผังจริงของโรงงาน ทุกกรอบคือไลน์ สีบอกว่าตอนนี้ปกติหรือผิดปกติ · ยอดผลิตเทียบที่ควรได้ ณ นาทีนี้ · OEE / Downtime ตัวเลขเดียวกับที่หน้างานบันทึก', '[{"to":"/factory-map","label":"ผังรวมโรงงาน (Live)"}]', 8, false),
  (20, '1', 'Line 60/61 — Golden thread', 'สแกนใบงานครั้งเดียว ยอดผลิต · OEE · สต็อกในไลน์อัปเดตเอง → Timeline ทุกไลน์บนจอเดียว → เครื่องหยุดกลายเป็นใบซ่อมถึงมือช่าง', '[{"to":"/daily-report","label":"รายงานผลิตรายวัน (Live)"},{"to":"/dashboard","label":"Production Timeline"},{"to":"/mtn-repair","label":"ใบแจ้งซ่อม MO"}]', 8, false),
  (30, '2', 'เครื่องที่ Line 60/61 — ตรวจเครื่องต้นกะ (AM)', 'พนักงานตรวจเครื่องบนแท็บเล็ต ระบุตัวด้วยรหัสบัตร · หัวหน้าเห็นทันทีว่าเครื่องไหนยังไม่ตรวจ · เครื่องเดินแล้วยังไม่ตรวจ ระบบเตือนเอง · เจอผิดปกติ เปิดใบซ่อมต่อได้ทันที', '[{"to":"/daily-checker","label":"Daily Checker → AM"}]', 6, false),
  (40, '3', 'จุดตรวจ QA — ใบตรวจคุณภาพ', 'ตรวจตามแบบงานบนจอ ค่าเกินเกณฑ์ขึ้นสีทันที · ไม่ผ่านลงถังเหลือง/แดง ไลน์กับ QA เห็นเรื่องเดียวกัน · ของสงสัยยังไม่นับเป็นของเสียจนกว่า QA ตัดสิน · ต้องการเอกสาร = พิมพ์ได้ทันที', '[{"to":"/qa","label":"Quality Control Center"}]', 6, false),
  (50, 'B', 'ทางเลือก B — สโตร์ / บอร์ดคัมบัง (แทนจุดที่ 3)', 'ไลน์เรียกของบนจอ สโตร์เห็นพร้อมเสียงเตือน → กดเตรียม → ไลน์รับ · ตัดสต็อกตาม BOM เอง ไม่ต้องเดินไปถาม', '[{"to":"/store-dashboard","label":"Store / Kanban Board"}]', 6, true),
  (60, '4', 'เดินกลับห้องประชุม — สรุป', 'ที่เห็นคือข้อมูลจริงของวันนี้ทั้งหมด · มีคำถามเรื่องกระดาษ/เวลาที่ลด ตอบด้วยตัวเลขสดในขั้น ② ผลลัพธ์', '[]', 4, false)
) v(s, l, t, n, p, m, a)
where not exists (select 1 from public.esm_tour_pins);

-- ③ สิทธิ์
insert into permission_catalog (resource, action, label, group_name, sort)
select 'esm_overview', 'tour_edit', 'ESM Overview: ปัก/แก้หมุดจุดนำเสนอบนผังโรงงาน', 'ภาพรวม', 143
where not exists (select 1 from permission_catalog where resource = 'esm_overview' and action = 'tour_edit');

insert into role_permissions (role, permission_key, allowed)
select r::user_role, 'esm_overview:tour_edit', true
from unnest(array['admin', 'manager']) r
where not exists (select 1 from role_permissions x where x.role = r::user_role and x.permission_key = 'esm_overview:tour_edit');
