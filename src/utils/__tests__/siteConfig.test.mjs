/* ด่านค่าตั้งต่อไซต์ (ระบบกรุ๊ป · ขั้น E4 · 14/12) — 📄 src/utils/siteConfig.js · inet/migrations/group/20261214a_grp_site_config_both.sql
   ① ทะเบียนฝั่งจอ = ทะเบียนฝั่ง DB (grp.config_tables) ตัวต่อตัว + ฐานตรงกัน
   ② ทุกไฟล์ใน src ที่ "เขียน" ตารางในทะเบียน ต้องผ่าน saveSiteConfig(…, '<ตาราง>', …) — update ตรงบน INET ไปโดนแถวค่ากรุ๊ป / upsert onConflict id = 42P10
   ③ ระบบเดิม (IS_GROUP false) = เรียกคิวรีเดิมที่ส่งมาแล้วคืนผลมันตรงๆ (ไม่แตะ ไม่ห่อ) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_CONFIG_TABLES, saveSiteConfig, resetSiteConfig, siteConfigState, siteConfigLabel, pickDocLogo } from '../siteConfig.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const migOf = (f) => readFileSync(join(root, 'inet', 'migrations', 'group', f), 'utf8');
// ทะเบียนอยู่ 2 ไฟล์: ตารางค่าตั้งแถวเดียว (14a) + ทะเบียนเอกสาร (15a · E5)
const REG_FILES = ['20261214a_grp_site_config_both.sql', '20261215a_grp_site_docs_main.sql'];

test('siteConfig: ทะเบียนจอตรงกับ grp.config_tables ใน 14a + 15a', () => {
  const reg = {};
  for (const f of REG_FILES) {
    const mig = migOf(f);
    const sec = mig.slice(mig.indexOf('insert into grp.config_tables'), mig.indexOf('on conflict (db_name, table_name)'));
    // 22/12: ฐาน DR รวมเข้า thai_summit_esm ⇒ SQL ไม่แยกฐาน · ค่า main/dr ฝั่งจอ = client ที่ยิง ⇒ เทียบรายชื่อตาราง
    for (const m of sec.matchAll(/\('thai_summit_esm',\s*'([a-z0-9_]+)'/g)) reg[m[1]] = true;
  }
  assert.ok(Object.keys(reg).length >= 6 && reg.doc_forms, 'อ่านทะเบียนจาก migration ไม่ได้');
  assert.deepEqual(Object.keys(SITE_CONFIG_TABLES).sort(), Object.keys(reg).sort(), 'เพิ่ม/ถอดตารางค่าตั้งต่อไซต์ ต้องแก้ทั้ง migration (14a/15a) และ SITE_CONFIG_TABLES');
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

test('siteConfig: ลำดับโลโก้ใบพิมพ์ (E5) — ใบที่ไซต์ทับ → ไซต์ → แม่แบบ · ระบบเดิม = ค่าเดิมเป๊ะ', () => {
  // ระบบเดิม (ไม่มี scope_node_id · ไม่มีโลโก้ไซต์)
  assert.equal(pickDocLogo({ logo_url: 'a.png' }, null), 'a.png');
  assert.equal(pickDocLogo({ logo_url: null }, undefined), null);
  assert.equal(pickDocLogo(undefined, null), null);
  // ระบบกรุ๊ป
  assert.equal(pickDocLogo({ scope_node_id: 'S', logo_url: 'form.png' }, 'site.png'), 'form.png', 'ใบที่ไซต์ทับ + ตั้งโลโก้เฉพาะใบ ชนะ');
  assert.equal(pickDocLogo({ scope_node_id: 'S', logo_url: null }, 'site.png'), 'site.png', 'ใบที่ไซต์ทับไม่ตั้งโลโก้ = โลโก้ไซต์');
  assert.equal(pickDocLogo({ scope_node_id: null, logo_url: 'tmpl.png' }, 'site.png'), 'site.png', 'โลโก้ไซต์ชนะโลโก้แม่แบบ');
  assert.equal(pickDocLogo({ scope_node_id: null, logo_url: 'tmpl.png' }, null), 'tmpl.png', 'ไซต์ไม่มีโลโก้ = แม่แบบ');
  assert.equal(pickDocLogo({ scope_node_id: 'S', logo_url: null }, null), null, 'ไม่มีอะไรเลย = null (ใบพิมพ์ใช้โลโก้ในโค้ด)');
});

test('siteConfig: docForms.js ตัดสินโลโก้ผ่าน pickDocLogo เท่านั้น', () => {
  const src = readFileSync(join(root, 'src', 'utils', 'docForms.js'), 'utf8');
  assert.match(src, /logo_url:\s*pickDocLogo\(r,\s*siteProfile\?\.logo_url\)/);
  assert.doesNotMatch(src, /logo_url:\s*r\?\.logo_url/, 'ห้ามอ่านโลโก้ตรงจากแถว (ข้ามลำดับไซต์)');
});
