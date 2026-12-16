-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 🔗 ประวัติ "รวมป้ายที่ซ้ำ" — DR project `eyhclzkifitbhbljgoav` (จอ Supabase "Product DB")
-- 2026-12-16 · user: "แนะนำและทำอะไรต่อได้จะดีกว่าแค่แนะนำ" + เคาะ "ใบเก่าเปลี่ยนตาม (ดูย้อนได้)"
--
-- ทำไมต้องมี: `mtn_orders` / `downtime_logs` ไม่มี audit ตอน UPDATE (มีแค่ DELETE) ⇒ รวมป้ายแล้วแก้ใบเก่า
--   หลายร้อยใบจะไม่มีร่องรอยว่าใบไหนเคยเป็นชื่ออะไร · ตารางนี้จด id ทุกแถว + ค่าเดิม **ก่อน**เขียน ⇒ ย้อนได้ทั้งก้อน
--   changes = { orderCol, orders:[{from, to?, ids[]}], reg:[{id, before{}, after{}}], maps:[{id, from, to}] }
--   · registry 'mo_classify' = คนกดรับหมวดที่ AI เดาให้ใบซ่อมที่ตกหมวด (/mtn-analysis) — ใช้ตารางเดียวกันเพื่อย้อนได้แบบเดียวกัน
-- ตัวเขียน: src/lib/labelMerge.js (หน้า /ai-assist แท็บป้ายซ้ำ + แถบ AI ใน /mtn-analysis) · 📄 docs/modules/ai-assist.md §รวมป้าย
-- RLS: ฝั่ง DR client เป็น anon เสมอ (CLAUDE.md กฎเหล็ก supabaseDR) ⇒ policy to anon, authenticated · ไม่มี DELETE
--
-- ROLLBACK (ย้อนโค้ดก่อน แล้วค่อยรัน): drop table if exists public.label_merge_log;
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

create table if not exists public.label_merge_log (
  id             uuid primary key default gen_random_uuid(),
  registry       text not null check (registry in ('mtn_char', 'mtn_group', 'dt_type', 'mo_classify')),
  keep_label     text not null check (btrim(keep_label) <> ''),
  merged_labels  text[] not null default '{}',
  changes        jsonb not null default '{}'::jsonb,
  status         text not null default 'running' check (status in ('running', 'done', 'partial')),
  result         jsonb,
  by_name        text,
  by_uid         uuid,
  created_at     timestamptz not null default now(),
  undone_at      timestamptz,
  undone_by_name text,
  undo_result    jsonb
);
create index if not exists label_merge_log_created_idx on public.label_merge_log (created_at desc);

alter table public.label_merge_log enable row level security;
drop policy if exists label_merge_log_select on public.label_merge_log;
drop policy if exists label_merge_log_insert on public.label_merge_log;
drop policy if exists label_merge_log_update on public.label_merge_log;
create policy label_merge_log_select on public.label_merge_log for select to anon, authenticated using (true);
create policy label_merge_log_insert on public.label_merge_log for insert to anon, authenticated with check (true);
create policy label_merge_log_update on public.label_merge_log for update to anon, authenticated using (true) with check (true);

revoke all on public.label_merge_log from anon, authenticated;
grant select, insert, update on public.label_merge_log to anon, authenticated;

-- ตรวจหลังลง:
-- select count(*) from pg_policies where tablename = 'label_merge_log';   -- 3
-- select grantee, string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
--   where table_name = 'label_merge_log' and grantee in ('anon','authenticated') group by grantee;  -- INSERT,SELECT,UPDATE ทั้งคู่
