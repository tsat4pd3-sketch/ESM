// ด่าน: YAML ของ Job ชุด INET ที่ user วางในหน้าเว็บ INET ต้องเป็นรูปแบบเดียวกับ Job 12 (23/12/2026)
// หน้า INET ปฏิเสธ YAML ที่มี command substitution $( ) · pipe | ในคำสั่ง · while read · heredoc · สคริปต์ยาว
// (ปฏิเสธซ้ำหลายรอบ: Job 13 รอบแรก/รอบสอง · user "จำสิ หลายรอบละ") ⇒ ตรรกะต้องอยู่ใน runner .sh บน GitHub
// 📄 docs/modules/inet-migration.md §14 · §16
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const DIR = 'inet/stack/openshift/';
// Job ที่ยังใช้งาน (8 ระบบกรุ๊ป · 11 ล้าง TSAT4 · 12 รวมฐาน · 13 บริการฐานรวม · dump สำเนาใหม่จาก Supabase)
const JOBS = ['db-setup-job/8-group-plant-scope.yaml', 'db-setup-job/11-blank-tsat4.yaml', 'db-setup-job/12-merge-dr.yaml',
  'db-setup-job/13-merged-services.yaml', 'dump-job/4-run-from-git.yaml',
  'db-setup-job/16-refresh-from-dump.yaml',
  'db-setup-job/17-storage-urls.yaml', 'storage-job/4-copy-from-git.yaml', 'db-setup-job/18-storage-main.yaml'];

// เนื้อสคริปต์ใน YAML = บรรทัดหลัง "- |" ที่เยื้องลึกกว่า
function scriptBlocks(y) {
  const out = [];
  const lines = y.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*)- \|\s*$/);
    if (!m) continue;
    const ind = m[1].length;
    const body = [];
    for (i++; i < lines.length && (lines[i].trim() === '' || lines[i].search(/\S/) > ind); i++) body.push(lines[i]);
    i--;
    out.push(body);
  }
  return out;
}

for (const f of JOBS) {
  test(`INET Job YAML ${f}: รูปแบบที่หน้า INET รับ`, { skip: !existsSync(join(root, DIR + f)) }, () => {
    const y = readFileSync(join(root, DIR + f), 'utf8').replace(/\r\n/g, '\n');
    const code = y.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    assert.doesNotMatch(code, /\$\(/, 'ห้าม command substitution $( ) — ย้ายไป runner .sh');
    assert.doesNotMatch(code, /\bwhile\s+read\b/, 'ห้าม while read — ใช้ plainpg/fetch_verified.sh');
    assert.doesNotMatch(code, /<</, 'ห้าม heredoc');
    for (const body of scriptBlocks(code)) {
      for (const l of body) {
        assert.doesNotMatch(l.replace(/"[^"]*"|'[^']*'/g, ''), /\|/, `ห้าม pipe ในสคริปต์ YAML: ${l.trim()}`);
      }
      assert.ok(body.filter((l) => l.trim()).length <= 15, `สคริปต์ใน YAML ยาว ${body.length} บรรทัด (เกิน 15) — ย้ายไป runner .sh`);
    }
    assert.match(y, /value: "[0-9a-f]{40}"/, 'REF ต้องตรึงเป็น commit sha เต็ม');
    assert.match(code, /sha256sum -c/, 'ต้องเช็ค sha256 ก่อนแตะฐาน');
  });
}

test('fetch_verified.sh: busybox sh · เช็ค REF · ตรวจ sha ทุกไฟล์', () => {
  const s = readFileSync(join(root, 'inet/stack/plainpg/fetch_verified.sh'), 'utf8');
  assert.ok(!s.includes('\r'), 'ต้องเป็น LF (sh ในคอนเทนเนอร์)');
  assert.match(s, /^#!\/bin\/sh/);
  assert.match(s, /set -eu/);
  assert.match(s, /REF:-/);
  assert.match(s, /sha256sum -c \/tmp\/sums\.all/);
});
