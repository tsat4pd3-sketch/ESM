/* ด่านระบบกรุ๊ป "ห้ามซ้ำภายในโรงงาน" (10/12) — ทะเบียนฝั่งเว็บต้องตรงกับ migration + ตัวเติม on_conflict ต้องไม่แตะคำขออื่น
   📄 src/utils/grpPlantUnique.js · inet/migrations/group/20261210c_grp_plant_unique_both.sql */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLANT_UNIQUE, isPlantConflict, plantConflictUrl, withPlantConflict } from '../grpPlantUnique.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SQLS = ['inet/migrations/group/20261210c_grp_plant_unique_both.sql', 'inet/migrations/group/20261210g_grp_plant_pkey_both.sql'];

test('grp-plant-unique: ทะเบียนเว็บ = VALUES ใน migration (ทุกตัว ไม่ขาดไม่เกิน)', () => {
  const sql = SQLS.map((f) => readFileSync(join(root, f), 'utf8')).join('\n');
  // 22/12: ฐาน DR รวมเข้า thai_summit_esm ⇒ SQL ไม่แยกฐานแล้ว · ช่อง main/dr ฝั่งเว็บ = client ที่ยิง (supabase / supabaseDR) ⇒ เทียบแค่ ตาราง|index
  const fromSql = [...sql.matchAll(/\('thai_summit_esm', '([a-z0-9_]+)', '([a-z0-9_]+)'\)/g)].map((m) => `${m[1]}|${m[2]}`).sort();
  const fromJs = PLANT_UNIQUE.map((r) => r.split('|').slice(1, 3).join('|')).sort();
  assert.deepEqual(fromSql, fromJs, `${SQLS.join(' + ')} กับ src/utils/grpPlantUnique.js ต้องมีรายการเดียวกัน`);
});

test('grp-plant-unique: ชื่อตารางไม่ซ้ำข้าม 2 ฐาน (ตัวเติม on_conflict ไม่รู้ว่าคำขอไปฐานไหน)', () => {
  const byDb = { main: new Set(), dr: new Set() };
  for (const r of PLANT_UNIQUE) { const [db, t] = r.split('|'); byDb[db].add(t); }
  assert.deepEqual([...byDb.main].filter((t) => byDb.dr.has(t)), []);
});

test('grp-plant-unique: ตัวตนระดับโลกห้ามอยู่ในรายการ', () => {
  const tables = PLANT_UNIQUE.map((r) => r.split('|')[1]);
  for (const t of ['push_subscriptions', 'telegram_messages', 'demand_mail_tokens', 'demand_mail_inbox', 'role_permissions', 'permission_catalog'])
    assert.ok(!tables.includes(t), `${t} ต้อง unique ทั้งเครือ`);
});

test('grp-plant-unique: เติม plant_node_id เฉพาะคำขอที่ตรงรายการ (ลำดับคอลัมน์ไหนก็ได้)', () => {
  const base = 'https://x.example/rest/v1/';
  assert.equal(plantConflictUrl(`${base}parts_master?on_conflict=mat_no`), `${base}parts_master?on_conflict=plant_node_id%2Cmat_no`);
  assert.ok(plantConflictUrl(`${base}lpa_plans?columns=a&on_conflict=month_key,line_name,shift`).includes('on_conflict=plant_node_id%2Cmonth_key%2Cline_name%2Cshift'));
  assert.ok(isPlantConflict('su_items', 'mat_no'));
  assert.ok(!isPlantConflict('su_items', 'plant_node_id,mat_no'), 'มีแล้วห้ามเติมซ้ำ');
  // ไม่ตรงรายการ = URL เดิมเป๊ะ
  for (const u of [`${base}daily_production_logs?on_conflict=work_date,employee_id`, `${base}parts_master?select=*`,
    `${base}parts_master?on_conflict=id`, `${base}push_subscriptions?on_conflict=endpoint`, 'not a url on_conflict=mat_no',
    `${base}rpc/parts_master?on_conflict=mat_no`])
    assert.equal(plantConflictUrl(u), u);
  // index แบบ expression ไม่มีคอลัมน์ให้เทียบ = ไม่แตะ
  assert.ok(!isPlantConflict('kpi_base_inputs', 'year,month,scope_kind,var_key'));
});

test('grp-plant-unique: ตัวครอบ fetch ส่ง init/Request ผ่านไม่แตะ', async () => {
  const seen = [];
  const f = withPlantConflict(async (input, init) => { seen.push([String(input), init]); return 'ok'; });
  const init = { method: 'POST' };
  await f('https://x/rest/v1/su_items?on_conflict=mat_no', init);
  await f('https://x/rest/v1/foo', init);
  assert.equal(seen[0][0], 'https://x/rest/v1/su_items?on_conflict=plant_node_id%2Cmat_no');
  assert.equal(seen[0][1], init);
  assert.equal(seen[1][0], 'https://x/rest/v1/foo');
});

test('grp-plant-unique: ระบบเดิม (ไม่ใช่ IS_GROUP) ใช้ fetch ตัวเดิมเป๊ะ', () => {
  const s = readFileSync(join(root, 'src/supabaseClient.js'), 'utf8');
  assert.match(s, /const guardedFetch = IS_GROUP \? withPlantConflict\(connFetch\(dedupeFetch\)\) : connFetch\(dedupeFetch\)/);
});
