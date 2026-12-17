-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 🔗 จับคู่ชื่อป้าย "นับรวมเฉพาะในกราฟ" — DR project `eyhclzkifitbhbljgoav` (จอ Supabase "Product DB")
-- 2026-12-17 · user เลือก "รวมเฉพาะในกราฟ": ใบซ่อมและช่องเลือกคงชื่อเดิมที่คนแจ้งเลือก
--   กราฟ/พาเรโต/สรุป นับชื่อรอง (alias) รวมกับชื่อหลัก (main) · เจาะดูยังเห็นชื่อเดิม + คนแจ้ง
--
-- ไม่แตะ mtn_orders / mtn_problem_types เลย (ต่างจาก label_merge_log ที่เปลี่ยนชื่อจริง)
-- ยกเลิกการจับคู่ = ใส่ removed_at (ไม่ลบแถว · เก็บร่องรอยว่าใครจับคู่/ยกเลิกเมื่อไร)
-- ตัวอ่าน/เขียน: src/lib/labelAlias.js · กติกา: src/utils/labelAlias.js · 📄 docs/modules/ai-assist.md §นับรวมในกราฟ
-- RLS: ฝั่ง DR client เป็น anon เสมอ (CLAUDE.md กฎเหล็ก supabaseDR) ⇒ policy to anon, authenticated · ไม่มี DELETE
--   (แบบเดียวกับ label_merge_log · ปุ่มอยู่หน้า /ai-assist ซึ่งเปิดเฉพาะสิทธิ์ ai:assist)
--
-- ROLLBACK (ย้อนโค้ดก่อน แล้วค่อยรัน): drop table if exists public.label_alias;
--   ไม่มีตารางนี้ = จอทุกจุดนับเหมือนเดิม (โค้ดอ่านไม่ได้ = ไม่จับคู่)
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

create table if not exists public.label_alias (
  id              uuid primary key default gen_random_uuid(),
  registry        text not null check (registry in ('mtn_char')),
  alias           text not null check (btrim(alias) <> ''),
  main            text not null check (btrim(main) <> ''),
  by_name         text,
  created_at      timestamptz not null default now(),
  removed_at      timestamptz,
  removed_by_name text,
  check (btrim(alias) <> btrim(main))
);
-- ชื่อรอง 1 ชื่อ มีชื่อหลักที่ใช้งานอยู่ได้ชื่อเดียว
create unique index if not exists label_alias_active_uq on public.label_alias (registry, btrim(alias)) where removed_at is null;
create index if not exists label_alias_created_idx on public.label_alias (created_at desc);

alter table public.label_alias enable row level security;
drop policy if exists label_alias_select on public.label_alias;
drop policy if exists label_alias_insert on public.label_alias;
drop policy if exists label_alias_update on public.label_alias;
create policy label_alias_select on public.label_alias for select to anon, authenticated using (true);
create policy label_alias_insert on public.label_alias for insert to anon, authenticated with check (true);
create policy label_alias_update on public.label_alias for update to anon, authenticated using (true) with check (true);

revoke all on public.label_alias from anon, authenticated;
grant select, insert, update on public.label_alias to anon, authenticated;

-- ตรวจหลังลง:
-- select count(*) from pg_policies where tablename = 'label_alias';   -- 3
-- select grantee, string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
--   where table_name = 'label_alias' and grantee in ('anon','authenticated') group by grantee;  -- INSERT,SELECT,UPDATE ทั้งคู่
