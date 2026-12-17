/* 🏢 รหัสหน่วยธุรกิจบนเลขที่เอกสาร (TSAT4) ต้องผ่าน siteDocCode()/siteDocCodeReady() (ระบบกรุ๊ป · 19/12)
   เดิม 'TSAT4-PDX nnnn/MM-YY' + ช่องฝ่าย 'TSAT4' + 'BU TSAT4' ฝังในโค้ด ⇒ บน INET ทุกโรงงานออกเลขขึ้นต้น TSAT4
   และเลข running นับแยกโรงงาน ⇒ 2 โรงงานได้เลขที่ใบเดียวกัน
   · ระบบเดิม: siteDocCode('TSAT4') = 'TSAT4' เป๊ะ (ด่านข้อ 2) ⇒ ใบบน Render ไม่เปลี่ยน
   · กรุ๊ป: รหัสของไซต์ (grp.site_profile.doc_code · ห้ามซ้ำข้ามไซต์) · ยังไม่ตั้ง = ออกเลขไม่ได้ ห้ามถอยไป TSAT4 */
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
// เลขที่ใบ/ช่องฝ่าย/ท้ายใบที่เคยฝัง TSAT4
const CODE = /TSAT4-PDX|BU TSAT4|division[^\n]*['"`]TSAT4['"`]|\/TSAT4-/;

test('🛡️ site-doc-code — รหัส TSAT4 บนเลขเอกสารต้องผ่าน siteDocCode()', () => {
  const bad = [];
  for (const f of walk(join(ROOT, 'src'))) {
    const rel = relative(ROOT, f).replace(/\\/g, '/');
    if (rel === 'src/utils/docForms.js') continue;
    readFileSync(f, 'utf8').split('\n').forEach((ln, i) => {
      const t = ln.trim();
      if (!CODE.test(t) || /^(\/\/|\*|\/\*)/.test(t)) return;
      if (/siteDocCode(Ready)?\(/.test(t)) return;
      bad.push(`${rel}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, [], '\n\n❌ รหัส TSAT4 ฝังในเลขเอกสาร — ใช้ siteDocCode(\'TSAT4\') (ป้าย) / await siteDocCodeReady(\'TSAT4\') (ออกเลข) จาก utils/docForms\n'
    + bad.map(b => '   • ' + b).join('\n') + '\n');
});

test('siteDocCode: ระบบเดิมคืนค่าเดิมเป๊ะ · กรุ๊ปห้ามถอยไปค่าเดิม · ออกเลขอ่านสด + ไม่มีรหัส = throw', () => {
  const src = readFileSync(join(ROOT, 'src/utils/docForms.js'), 'utf8');
  const a = src.slice(src.indexOf('export function siteDocCode('));
  assert.match(a, /^export function siteDocCode\(legacy\) \{\s*if \(!IS_GROUP\) return legacy;/);
  assert.match(a, /\|\| null;\s*\}/, 'กรุ๊ปยังไม่ตั้งรหัส = null (ห้าม || legacy)');
  const b = src.slice(src.indexOf('export async function siteDocCodeReady('));
  assert.match(b, /^export async function siteDocCodeReady\(legacy\) \{\s*if \(!IS_GROUP\) return legacy;/);
  assert.match(b.slice(0, 900), /rpc\('grp_site_profile'/, 'ออกเลขต้องอ่านรหัสสด (admin เพิ่งเปลี่ยน)');
  assert.match(b.slice(0, 900), /if \(error\) throw/);
  assert.match(b.slice(0, 900), /if \(!code\) throw/);
});

test('ScrapReport: ออกเลขด้วย siteDocCodeReady + regex ของรหัสนั้น (ไม่นับเลขของรหัสอื่น)', () => {
  const src = readFileSync(join(ROOT, 'src/pages/ScrapReport.jsx'), 'utf8');
  const fn = src.slice(src.indexOf('const nextDocNo'), src.indexOf('const openNew'));
  assert.match(fn, /await siteDocCodeReady\('TSAT4'\)/);
  assert.match(fn, /return `\$\{code\}-PDX /);
  assert.doesNotMatch(fn, /TSAT4-PDX/);
  // regex จริงที่สร้าง: legacy ต้องจับเลขเดิมได้เหมือนเดิม · รหัสที่ลงท้ายเหมือนกันต้องไม่ปนกัน
  const mk = (code) => new RegExp(`(?:^|[^A-Z0-9])${code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-PDX\\s+(\\d+)`);
  assert.equal(mk('TSAT4').exec('TSAT4-PDX 0012/12-26')[1], '0012');
  assert.equal(mk('TSAT4').exec('ATSAT4-PDX 0099/12-26'), null);
  assert.equal(mk('TSAT4').exec('TSAT41-PDX 0099/12-26'), null);
});
