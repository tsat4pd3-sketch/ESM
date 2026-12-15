/* 🏢 ชื่อบริษัทบนหัวเอกสารต้องผ่าน siteCompanyName() (ระบบกรุ๊ป ④ · 16/12)
   ระบบกรุ๊ปมีหลายบริษัท/โรงงาน — ชื่อที่ฝังในโค้ด = ใบพิมพ์ของโรงงานอื่นขึ้นชื่อ TSAT
   ⇒ ข้อความชื่อบริษัทในโค้ด (นอกคอมเมนต์/ไฟล์แปลภาษา) ต้องอยู่บรรทัดเดียวกับ siteCompanyName(
      ระบบเดิม: siteCompanyName คืนค่าที่ส่งเข้าไปเป๊ะ (ด่านข้อ 2) ⇒ ใบพิมพ์บน Render ไม่เปลี่ยนแม้ตัวอักษรเดียว
   ข้อยกเว้นที่ตั้งใจ: peExcelExport.js ใช้ตัวแปร coName (ไฟล์นี้ import docForms แบบ dynamic ให้เทสนอกเบราว์เซอร์ได้) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const walk = (d) => readdirSync(d).flatMap(n => {
  const p = join(d, n);
  if (statSync(p).isDirectory()) return n === '__tests__' || n === 'i18n' ? [] : walk(p);
  return /\.(jsx?|mjs)$/.test(n) ? [p] : [];
});
const CO = /ไทยซัมมิท|Thai Summit +Automotive/;
const ALLOW = { 'src/lib/peExcelExport.js': /coName \|\| /, 'src/utils/docForms.js': /./ };

test('🛡️ site-company-name — ชื่อบริษัทในโค้ดต้องผ่าน siteCompanyName()', () => {
  const bad = [];
  for (const f of walk(join(ROOT, 'src'))) {
    const rel = relative(ROOT, f).replace(/\\/g, '/');
    readFileSync(f, 'utf8').split('\n').forEach((ln, i) => {
      const t = ln.trim();
      if (!CO.test(t) || /^(\/\/|\*|\/\*)/.test(t)) return;
      if (/siteCompanyName\(/.test(t) || ALLOW[rel]?.test(t)) return;
      bad.push(`${rel}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, [], '\n\n❌ ชื่อบริษัทฝังในโค้ด — ครอบด้วย siteCompanyName(\'<ชื่อเดิม>\') จาก utils/docForms\n'
    + '   (ระบบเดิมได้ชื่อเดิมเป๊ะ · ระบบกรุ๊ปได้ชื่อของไซต์จาก /group-admin)\n'
    + bad.map(b => '   • ' + b).join('\n') + '\n');
});

test('siteCompanyName: ระบบเดิม (!IS_GROUP) คืนค่าเดิมเป๊ะ · ว่าง = ค่าเดิม', () => {
  const src = readFileSync(join(ROOT, 'src/utils/docForms.js'), 'utf8');
  const body = src.slice(src.indexOf('export function siteCompanyName'));
  assert.match(body, /^export function siteCompanyName\(legacy, lang = 'th'\) \{\s*if \(!IS_GROUP \|\| !siteProfile\) return legacy;/);
  assert.match(body, /\|\| legacy;\s*\}/);
});
