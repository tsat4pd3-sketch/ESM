/* 🧩 ด่านกันก๊อปซ้ำ (21/12) — ตัวช่วยที่รวมเป็นที่เดียวแล้ว ห้ามประกาศใหม่ในไฟล์อื่น */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { esc, urlToDataUrl } from '../../lib/printHelpers.js';
import { median } from '../median.js';
import { fmtHourMin } from '../duration.js';

const SRC = fileURLToPath(new URL('../../', import.meta.url));
const files = readdirSync(SRC, { recursive: true }).map(f => String(f).replaceAll(path.sep, '/'))
  .filter(f => /\.jsx?$/.test(f) && !f.includes('__tests__') && !f.startsWith('i18n/'));
const RULES = [
  { re: /function urlToDataUrl\(/, home: 'lib/printHelpers.js',
    // ค้าง 3 ไฟล์ — loop หลักจองอยู่ตอนรวม · แก้แล้วลบออกจากลิสต์นี้ ห้ามเพิ่ม
    wait: ['lib/scrapPrint.js', 'lib/materialRequestPrint.js', 'components/MonthlyReviewExport.jsx'] },
  { re: /const esc = .*&amp;/, home: 'lib/printHelpers.js', wait: ['lib/scrapPrint.js', 'lib/materialRequestPrint.js'] },
  { re: /(function median\(|const median = \(?\w*\)? =>)/, home: 'utils/median.js', wait: [] },
  { re: /const plannerChips = \(/, home: 'utils/plannerChips.js', wait: [] },
];

test('ตัวช่วยกลางมีที่เดียว', () => {
  const bad = [];
  for (const f of files) {
    const src = readFileSync(SRC + f, 'utf8');
    for (const r of RULES) if (f !== r.home && !r.wait.includes(f) && r.re.test(src)) bad.push(`${f} → ใช้ของกลาง ${r.home}`);
  }
  assert.deepEqual(bad, []);
});

test('esc กันครบ 5 ตัว · null = ว่าง', () => {
  assert.equal(esc(`<a b="1">'&`), '&lt;a b=&quot;1&quot;&gt;&#39;&amp;');
  assert.equal(esc(null), '');
});

test('urlToDataUrl: ไม่มี url / ตอบ 404 / เน็ตล่ม = ว่าง (ห้ามฝังหน้า error เป็นรูป)', async () => {
  const old = globalThis.fetch;
  try {
    assert.equal(await urlToDataUrl(null), '');
    assert.equal(await urlToDataUrl('data:image/png;base64,AA'), 'data:image/png;base64,AA');
    globalThis.fetch = async () => ({ ok: false, blob: async () => { throw new Error('ห้ามอ่านเนื้อ'); } });
    assert.equal(await urlToDataUrl('x.png'), '');
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.equal(await urlToDataUrl('x.png'), '');
  } finally { globalThis.fetch = old; }
});

test('median / fmtHourMin', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, null, 3, 2]), 2.5);
  assert.equal(median([]), null);
  assert.equal(fmtHourMin(90), '1 ชม. 30 น.');
  assert.equal(fmtHourMin(60), '1 ชม.');
  assert.equal(fmtHourMin(1815), '30 ชม. 15 น.');
  assert.equal(fmtHourMin(null), '—');
});
