import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/* ══ 🧾 ด่าน defect-types-single-registry (2026-12-20) ══
   ประเภทของเสียเหลือทะเบียนเดียว = dr_defect_types (code/grp P/A) · scrap_defect_types = view
   ของเก่าห้ามหลุด: ทุกชื่อเดิมต้องจับคู่รหัสได้ · ห้ามลบแถว (defect_logs ผูก id) · ใบของเสียเก่าเก็บรหัส ⇒ รหัสเดิมต้องอยู่ครบ */
const here = dirname(fileURLToPath(import.meta.url));
const mig = (f) => readFileSync(join(here, '../../../supabase/migrations', f), 'utf8');
const sql = mig('20261220h_defect_types_unify_dr.sql');
const body = sql.split('\n').filter(l => !/^\s*--/.test(l)).join('\n');

test('🧾 รวมประเภทของเสีย: จับคู่ชื่อเดิมครบ 32 · ข้อที่ user เคาะ 5 ข้อ', () => {
  const pairs = [...body.matchAll(/\('([^']+)', '([PA]\d+)'\)/g)].map(m => [m[1], m[2]]);
  assert.equal(pairs.length, 32, 'ประเภทเดิมของรายงานกะมี 32 — ทุกตัวต้องได้รหัส');
  const by = Object.fromEntries(pairs);
  assert.equal(by['รอยร้าว/แตก'], 'P3');                       // ①
  assert.equal(by['งานทดลอง / ปรับตั้งเครื่อง (Try-out)'], 'P8'); // ②
  assert.equal(by['ชิ้นงานเป็นรอย'], 'P10');                    // ③
  assert.equal(by['แนวเชื่อมไม่ซึม'], 'A10');                    // ④
  const codes = pairs.map(p => p[1]);
  assert.equal(new Set(codes).size, codes.length, 'รหัสห้ามซ้ำ');
  for (const c of ['P21', 'P28', 'A19', 'A22']) assert.ok(codes.includes(c), `⑤ ${c}`);
  assert.match(body, /when 'A6' then[^\n]*Try-out/, '② A6 งานทดลองฝั่งประกอบ-เชื่อม');
  assert.match(body, /s\.code = 'A6'/, '② A6 ต้องติดธงงานทดลอง (excl_from_q) เหมือน P8');
});

test('🧾 รวมประเภทของเสีย: ไม่ลบของเก่า · หยุดถ้าจับคู่ไม่ครบ · ชื่อ/รหัสห้ามซ้ำ · ใบของเสียอ่าน view', () => {
  assert.doesNotMatch(body, /delete from public\.dr_defect_types/i, 'ห้ามลบประเภท (defect_logs ผูก id)');
  assert.doesNotMatch(body, /drop table/i, 'ตารางเดิมย้ายเข้า archive ไม่ drop');
  assert.ok(body.indexOf('create table archive.bk_20261220_dr_defect_types') < body.indexOf('alter table public.dr_defect_types add column'));
  assert.match(body, /raise exception/, 'จับคู่ไม่ครบต้องหยุดทั้งก้อน');
  assert.match(body, /unique index dr_defect_types_code_uniq/);
  assert.match(body, /unique index dr_defect_types_name_uniq on public\.dr_defect_types \(lower\(btrim\(name_th\)\)\)/);
  assert.match(body, /create view public\.scrap_defect_types with \(security_invoker = true\)/);
  assert.match(body, /grant select on public\.scrap_defect_types to anon/, 'supabaseDR = anon เสมอ');
  assert.match(body, /trg_defect_type_autocode before insert/, 'จอตั้งค่าเพิ่มแถวใหม่ได้รหัสเอง');
});

test('🧾 ห้ามมีโค้ดเขียนลง scrap_defect_types (เป็น view แล้ว)', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const hits = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (f === '__tests__') continue;
    if (statSync(p).isDirectory()) walk(p); else if (/\.(jsx?|mjs|ts)$/.test(f)) {
      const s = readFileSync(p, 'utf8');
      if (/from\(['"`]scrap_defect_types['"`]\)\s*\.(insert|update|upsert|delete)/.test(s)) hits.push(p); } } };
  walk(join(here, '../..'));
  assert.deepEqual(hits, [], 'แก้ประเภทของเสียที่ dr_defect_types (/daily-report › ตั้งค่า) ที่เดียว');
});

test('🧰 ตัวตนจิ๊ก: ปลดแถวซ้ำเฉพาะที่ไม่มีประวัติตรวจ · สำรองก่อนแก้ · ไม่ลบ', () => {
  const j = mig('20261220g_jig_identity_fix_dr.sql').split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
  assert.ok(j.indexOf('create table archive.') < j.indexOf('update public.jigs'));
  assert.match(j, /set retired_at = now\(\)[\s\S]*not exists \(select 1 from public\.inspections i where i\.jig_id = j\.id\)/);
  assert.doesNotMatch(j, /delete from/i);
});
