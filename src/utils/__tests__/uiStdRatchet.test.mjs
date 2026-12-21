/* 📐 UI STD — ด่านเพดาน "ของเก่าห้ามเพิ่ม" (2026-12-20 · smf01 · มติ user ดู docs/UI-STANDARD.md §UI STD มติ)
   ของเก่ามีเยอะเกินแก้รวดเดียว (แก้อัตโนมัติไม่ปลอดภัย) ⇒ ล็อกจำนวนวันนี้เป็นเพดาน แล้วลดทีละหมวดหน้า
   🔴 เพดานลงได้อย่างเดียว — แก้แล้วจำนวนลด ให้ลดเลขในไฟล์นี้ตามในคอมมิทเดียวกัน · ห้ามขยับขึ้น
   ทางแทน: สี = token `var(--…)` · ช่องเลือก = `SearchSelect`/picker กลาง · คำอธิบายลอย = `data-tip` */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== '__tests__') walk(p, out); }
    else if (/\.(js|jsx)$/.test(name)) out.push(p);
  }
  return out;
}

const FILES = walk(join(ROOT, 'src'));
const count = (re, jsxOnly = false) => FILES
  .filter(f => !jsxOnly || f.endsWith('.jsx'))
  .reduce((n, f) => n + (readFileSync(f, 'utf8').match(re) || []).length, 0);

const CEILINGS = [
  { key: 'hex-in-js', max: 2007, re: /['"`]#[0-9a-fA-F]{3,8}['"`]/g, jsxOnly: false,
    fix: 'ใช้ token สี var(--…) แทนรหัส hex' },
  { key: 'raw-select', max: 571, re: /<select[ >]/g, jsxOnly: true,
    fix: 'ใช้ SearchSelect / picker กลาง แทน <select> ดิบ' },
  { key: 'title-attr', max: 2057, re: / title=[{"]/g, jsxOnly: true,
    fix: 'ใช้ data-tip แทน title=' },
];

for (const c of CEILINGS) {
  test(`📐 ui-std-ratchet ${c.key} ≤ ${c.max}`, () => {
    const n = count(c.re, c.jsxOnly);
    assert.ok(n <= c.max,
      `\n\n❌ ${c.key}: ${n} จุด เกินเพดาน ${c.max} — ${c.fix}\n`
      + '   (ด่านนี้กันของเก่าเพิ่ม · เพดานลงได้อย่างเดียว · docs/UI-STANDARD.md §UI STD มติ)\n');
  });
}
