import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/* ══ 🔗 ด่าน fk-set-a (2026-12-20) — FK ที่ผูกเพิ่มต้องคงพฤติกรรมตอนลบตามที่ไล่โค้ดไว้ ══
   แก้ migration แล้วเปลี่ยน set null → no action = ปุ่มลบใบผลิต/ถอยใบ/ลบใบ downtime ในหน้ารายงานกะพังทันที
   เปลี่ยนเป็น set null บน prod_orders/wf = ปลุก trigger ปิดใบ/กันแก้ใบ (docs/modules/db-schema.md §FK ชุด A) */
const mig = (f) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../supabase/migrations', f), 'utf8');
const fk = (sql, name) => {
  const m = sql.match(new RegExp(`constraint ${name}\\s+foreign key[^;]*;`));
  assert.ok(m, `หา ${name} ไม่เจอ`);
  return m[0];
};

test('🔗 fk-set-a DR: ลบใบผลิต/รายการสต็อก/downtime/ใบของเสีย/ใบตรวจ ยังทำได้ (set null)', () => {
  const s = mig('20261220b_fk_set_a_dr.sql');
  for (const n of ['fk_seta_stock_receipts_prod_order', 'fk_seta_stock_receipts_stock_txn', 'fk_seta_mtn_orders_src_downtime',
    'fk_seta_qbin_scrap_report', 'fk_seta_tpm_ftags_src_inspection', 'fk_seta_plan_lots_prod_order'])
    assert.match(fk(s, n), /on delete set null/, n);
  for (const n of ['fk_seta_stock_receipts_prod_order', 'fk_seta_mtn_orders_src_downtime'])
    assert.match(fk(s, n), /not valid/, `${n} มีแถวกำพร้าเดิม ต้อง not valid`);
  for (const n of ['fk_seta_prod_orders_carry_from', 'fk_seta_stock_receipts_ref_session', 'fk_seta_kanban_scans_session'])
    assert.doesNotMatch(fk(s, n), /on delete/, `${n} ต้อง no action (กะผลิตไม่ลบ · set null ปลุก trigger ปิดใบ)`);
  assert.equal((s.match(/add constraint fk_seta_/g) || []).length, 17);
});

test('🔗 fk-set-a Main: คำถาม LPA ห้ามลบเมื่อมีคำตอบ · wf ไม่ set null', () => {
  const s = mig('20261220b_fk_set_a_main.sql');
  assert.match(fk(s, 'fk_seta_lpa_answers_question'), /not valid/);
  for (const n of ['fk_seta_lpa_answers_question', 'fk_seta_su_bookings_wf', 'fk_seta_su_requests_wf', 'fk_seta_wi_documents_wf'])
    assert.doesNotMatch(fk(s, n), /on delete/, n);
  assert.equal((s.match(/add constraint fk_seta_/g) || []).length, 5);
});

test('🔗 fk-set-b Main: ลบจุดงานแล้วตำแหน่งประจำหายตาม (cascade) · สำรองก่อนลบ', () => {
  const s = mig('20261220c_home_pos_station_fk_main.sql');
  assert.match(fk(s, 'fk_setb_home_pos_station'), /references public\.workstations\(id\) on delete cascade/);
  assert.ok(s.indexOf('create table archive.') < s.indexOf('delete from public.employee_home_positions'), 'ต้องสำรองใน archive ก่อนลบ');
});

test('🧹 set-c: ตารางที่ถอดแล้วห้ามมีโค้ดกลับมาอ้าง · migration สำรองก่อน drop', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
  const hits = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (f === '__tests__') continue;
    if (statSync(p).isDirectory()) walk(p); else if (/\.(jsx?|mjs|ts)$/.test(f)) {
      const s = readFileSync(p, 'utf8'); for (const t of ['mtn_mo_counter', 'pm_org_nodes', 'document_controls', 'document_control_revisions'])
        if (new RegExp(`['"\`]${t}['"\`]`).test(s)) hits.push(`${p}: ${t}`); } } };
  walk(root);
  assert.deepEqual(hits, [], 'ตารางถูก drop แล้ว (20261220d_drop_stale_tables_*)');
  for (const f of ['20261220d_drop_stale_tables_dr.sql', '20261220d_drop_stale_tables_main.sql']) {
    const s = mig(f);
    assert.ok(s.indexOf('create table archive.') < s.indexOf('drop table'), `${f}: สำรองก่อน drop`);
    assert.doesNotMatch(s, /drop table[^;]*cascade/i, `${f}: ห้าม drop cascade`);
  }
});

test('🧹 set-d: ตารางที่ไม่มีใครใช้ถูกถอดแล้ว ห้ามโค้ดกลับมาอ้าง · สำรองก่อน drop · ไม่ cascade', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
  /* profiles/notifications ฝั่ง DR ไม่อยู่ในลิสต์ — ชื่อเดียวกันยังใช้อยู่ฝั่ง Main (supabase ไม่ใช่ supabaseDR) */
  const GONE = ['kanban_scans', 'production_shots', 'user_signatures', 'guests', 'stock_outflow_rules',
    'act08_s3_assess', 'employee_photo_purge_log', 'kpi_items'];
  const hits = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (f === '__tests__') continue;
    if (statSync(p).isDirectory()) walk(p); else if (/\.(jsx?|mjs|ts)$/.test(f)) {
      const s = readFileSync(p, 'utf8'); for (const t of GONE) if (new RegExp(`['"\`]${t}['"\`]`).test(s)) hits.push(`${p}: ${t}`); } } };
  walk(root);
  assert.deepEqual(hits, [], 'ตารางถูก drop แล้ว (20261220e_drop_unused_tables_*)');
  for (const f of ['20261220e_drop_unused_tables_dr.sql', '20261220e_drop_unused_tables_main.sql']) {
    const s = mig(f);
    assert.ok(s.indexOf('create table archive.') < s.indexOf('drop table'), `${f}: สำรองก่อน drop`);
    assert.doesNotMatch(s, /drop (table|function)[^;]*cascade/i, `${f}: ห้าม cascade`);
  }
  const dr = mig('20261220e_drop_unused_tables_dr.sql');
  assert.ok(dr.indexOf('drop table public.profiles') < dr.indexOf('drop function public.current_user_is_admin'),
    'ลบ profiles (policy ที่เรียกฟังก์ชัน) ก่อนลบฟังก์ชัน');
  assert.match(dr, /lock_timeout[\s\S]*drop trigger if exists trg_post_shipment_outflow/, 'trigger บนตารางที่มีคนเขียนตลอดต้องมี lock_timeout');
});

test('🧹 set-e: คอลัมน์ที่ถอดแล้วห้ามโค้ดกลับมาอ้าง · ตารางใบส่งของต้องมี lock_timeout', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
  const GONE = ['overdue_notified_at', 'utility_kind', 'mat_group_id', 'checker_sig_url', 'packaging_no', 'packaging_type'];
  const hits = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (f === '__tests__') continue;
    if (statSync(p).isDirectory()) walk(p); else if (/\.(jsx?|mjs|ts)$/.test(f)) {
      const s = readFileSync(p, 'utf8'); for (const c of GONE) if (new RegExp(`(?<![A-Za-z0-9_])${c}(?![A-Za-z0-9_])`).test(s)) hits.push(`${p}: ${c}`); } } };
  walk(root);
  assert.deepEqual(hits, [], 'คอลัมน์ถูก drop แล้ว (20261220f_drop_unused_columns_*)');
  assert.match(mig('20261220f_drop_unused_columns_dr.sql'), /lock_timeout[^;]*;\s*alter table public\.customer_shipping_orders drop column/);
});
