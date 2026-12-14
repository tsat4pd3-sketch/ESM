/* ด่านค่าตั้งต่อไซต์ (ระบบกรุ๊ป · ขั้น E4 · 14/12) — 📄 src/utils/siteConfig.js · inet/migrations/group/20261214a_grp_site_config_both.sql
   ① ทะเบียนฝั่งจอ = ทะเบียนฝั่ง DB (grp.config_tables) ตัวต่อตัว + ฐานตรงกัน
   ② ทุกไฟล์ใน src ที่ "เขียน" ตารางในทะเบียน ต้องผ่าน saveSiteConfig(…, '<ตาราง>', …) — update ตรงบน INET ไปโดนแถวค่ากรุ๊ป / upsert onConflict id = 42P10
   ③ ระบบเดิม (IS_GROUP false) = เรียกคิวรีเดิมที่ส่งมาแล้วคืนผลมันตรงๆ (ไม่แตะ ไม่ห่อ) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_CONFIG_TABLES, saveSiteConfig, resetSiteConfig, siteConfigState, siteConfigLabel } from '../siteConfig.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const mig = readFileSync(join(root, 'inet', 'migrations', 'group', '20261214a_grp_site_config_both.sql'), 'utf8');

test('siteConfig: ทะเบียนจอตรงกับ grp.config_tables ใน 14a', () => {
  const sec = mig.slice(mig.indexOf('insert into grp.config_tables'), mig.indexOf('on conflict (db_name, table_name)'));
  const reg = Object.fromEntries([...sec.matchAll(/\('thai_summit_(esm|2)',\s*'([a-z0-9_]+)'/g)].map((m) => [m[2], m[1] === 'esm' ? 'main' : 'dr']));
  assert.ok(Object.keys(reg).length >= 5, 'อ่านทะเบียนจาก migration ไม่ได้');
  assert.deepEqual({ ...SITE_CONFIG_TABLES }, reg, 'เพิ่ม/ถอดตารางค่าตั้งต่อไซต์ ต้องแก้ทั้ง 14a และ SITE_CONFIG_TABLES');
});

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { if (n !== '__tests__') walk(p, out); }
    else if (/\.(jsx?|mjs)$/.test(n)) out.push(p);
  }
  return out;
}

test('siteConfig: ทุกจุดที่เขียนตารางค่าตั้งต่อไซต์ ต้องผ่าน saveSiteConfig', () => {
  const bad = [];
  for (const f of walk(join(root, 'src'))) {
    const s = readFileSync(f, 'utf8');
    for (const t of Object.keys(SITE_CONFIG_TABLES)) {
      const re = new RegExp(`from\\(\\s*'${t}'\\s*\\)[\\s\\S]{0,40}?\\.(update|upsert|insert|delete)\\(`, 'g');
      if (!re.test(s)) continue;
      const via = new RegExp(`saveSiteConfig\\([^,]+,\\s*'${t}'`);
      if (!via.test(s)) bad.push(`${relative(root, f)} เขียน ${t} ตรง — ห่อด้วย saveSiteConfig(client, '${t}', id, patch, () => <คิวรีเดิม>)`);
    }
  }
  assert.deepEqual(bad, []);
});

test('siteConfig: ระบบเดิม = คิวรีเดิมเป๊ะ · ไม่เรียก RPC กรุ๊ป', async () => {
  const sentinel = { data: [{ id: 1 }], error: null };
  let rpc = 0;
  const client = { rpc: () => { rpc++; return Promise.resolve({ data: null, error: null }); } };
  assert.equal(await saveSiteConfig(client, 'qa_fme_config', 1, { x: 1 }, () => sentinel), sentinel);
  assert.equal(await siteConfigState(client, 'qa_fme_config', 1), null);
  assert.ok((await resetSiteConfig(client, 'qa_fme_config', 1)).error, 'ระบบเดิมไม่มีการคืนค่ากรุ๊ป');
  assert.equal(rpc, 0);
  assert.equal(siteConfigLabel(null), null);
  assert.ok(siteConfigLabel({ from: 'site' }) && siteConfigLabel({ from: 'group' }) && siteConfigLabel({ from: 'none' }));
});
