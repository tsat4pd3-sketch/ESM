import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/* ══ 🔤 ด่าน text-contrast-floor — ตัวหนังสือรอง (`--muted`/`--text2`) ต้องอ่านออก (07/12/2026 · คำสั่ง user) ══
   ที่มา: impeccable audit ทุกหน้า — 429 จุดตัวหนังสือจางไม่ผ่าน WCAG AA มาจาก token เดียว `--muted`
     (มืด #6b7483 = 3.68:1 บนการ์ด · สว่าง #8a94a3 = 3.07:1 บนขาว) · ใช้ ~5,300 จุดทั้งแอป
   กฎ: `--muted` และ `--text2` ทั้ง 2 ธีม ต้องได้ ≥ 4.5:1 กับพื้นทุกระดับ (`--bg`/`--bg2`/`--bg3`/`--card`)
   🔴 ห้ามลดเพดาน · อยากให้จางลงเพื่อลำดับชั้น ให้ใช้น้ำหนัก/ขนาด ไม่ใช่ลดคอนทราสต์ (UI-CONVENTIONS §Design tokens)
   ═══════════════════════════════════════════════════════════════════════════════════════════════════ */
const MIN = 4.5;
const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../index.css'), 'utf8');

const block = (sel) => {
  const i = css.indexOf(sel + ' {');
  assert.ok(i >= 0, `หา ${sel} ใน index.css ไม่เจอ`);
  return css.slice(i, css.indexOf('\n}', i));
};
const tok = (src, name) => {
  const m = src.match(new RegExp(`\\s${name}:\\s*(#[0-9a-fA-F]{6})\\b`));
  assert.ok(m, `${name} ต้องเป็น hex 6 หลัก (ด่านนี้อ่านค่าได้เฉพาะ hex)`);
  return m[1];
};
const lum = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((s, v, k) => s + v * [0.2126, 0.7152, 0.0722][k], 0);
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

for (const [label, sel] of [['ธีมมืด', ':root'], ['ธีมสว่าง', '[data-theme="light"]']]) {
  test(`🔤 ${label}: --muted / --text2 ≥ ${MIN}:1 บนพื้นทุกระดับ`, () => {
    const src = block(sel);
    for (const fg of ['--muted', '--text2']) {
      for (const bg of ['--bg', '--bg2', '--bg3', '--card']) {
        const r = ratio(tok(src, fg), tok(src, bg));
        assert.ok(r >= MIN, `${label} ${fg} ${tok(src, fg)} บน ${bg} ${tok(src, bg)} = ${r.toFixed(2)}:1 (ต้อง ≥ ${MIN})`);
      }
    }
  });
}
