import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/* ══ 📐 ด่าน std-bridge — ชั้นแปลงสี UI STD (`src/styles/stdBridge.css` · 2026-12-20) ══
   ไฟล์นี้ทับค่าสีของ index.css ⇒ ด่านที่ตรวจ index.css (textContrastFloor · gradientDeltaCap) มองไม่เห็นค่าที่ใช้จริง
   ⇒ ตรวจที่นี่ด้วยเกณฑ์เดียวกัน + ต้อง import ต่อจาก index.css ทั้งแอปจริงและ harness (ไม่งั้นสวีปถ่ายสีเก่า)
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, '../../styles/stdBridge.css'), 'utf8');
const DARK = ':root:not([data-theme="light"]):not([data-theme="hmi"])';

const block = (sel) => {
  const i = css.indexOf(sel + ' {');
  assert.ok(i >= 0, `หา ${sel} ใน stdBridge.css ไม่เจอ`);
  return css.slice(i, css.indexOf('\n}', i));
};
const tok = (src, name) => {
  const m = src.match(new RegExp(`\\s${name}:\\s*(#[0-9a-fA-F]{6})\\b`));
  return m ? m[1] : null;
};
const lum = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((s, v, k) => s + v * [0.2126, 0.7152, 0.0722][k], 0);
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const lightL = (hex) => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255); return (Math.max(...c) + Math.min(...c)) / 2 * 100; };

/* ค่าพื้นที่ไฟล์นี้ไม่ทับ = ค่าเดิมของ index.css (ธีมสว่าง) */
const LIGHT_BASE = { '--bg': '#f3f5f3', '--bg2': '#ffffff', '--card': '#ffffff' };

test('📐 std-bridge: import ต่อจาก index.css ทั้งแอปจริง + harness', () => {
  for (const [f, a, b] of [['../../main.jsx', "'./index.css'", "'./styles/stdBridge.css'"],
                           ['../../../audit/main.jsx', "'../src/index.css'", "'../src/styles/stdBridge.css'"]]) {
    const src = readFileSync(join(here, f), 'utf8');
    const i = src.indexOf(`import ${a}`), j = src.indexOf(`import ${b}`);
    assert.ok(i >= 0 && j > i, `${f}: ต้อง import ${b} ต่อจาก ${a}`);
  }
});

test('📐 std-bridge: ไม่ใช้ CSS ที่จอ TV (Chromium 94) อ่านไม่ได้', () => {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const bad of ['color-mix(', '@container', ':has(', 'dvh', 'svh']) assert.ok(!code.includes(bad), `ห้าม ${bad}`);
});

for (const [label, sel, base] of [['ธีมมืด', DARK, {}], ['ธีมสว่าง', '[data-theme="light"]', LIGHT_BASE]]) {
  test(`📐 std-bridge ${label}: --muted / --text2 ≥ 4.5:1 บนพื้นทุกระดับ`, () => {
    const src = block(sel);
    const get = (n) => tok(src, n) || base[n];
    for (const fg of ['--muted', '--text2']) for (const bg of ['--bg', '--bg2', '--bg3', '--card']) {
      const r = ratio(get(fg), get(bg));
      assert.ok(r >= 4.5, `${label} ${fg} ${get(fg)} บน ${bg} ${get(bg)} = ${r.toFixed(2)}:1`);
    }
  });
}

test('📐 std-bridge: คู่ไล่เฉด --x-top/--x-bot ΔL ≤ 5%', () => {
  let pairs = 0;
  for (const sel of [DARK, '[data-theme="light"]', '[data-theme="hmi"]']) {
    const src = block(sel);
    for (const m of src.matchAll(/--([\w-]+)-(top|from):\s*(#[0-9a-fA-F]{6})/g)) {
      const other = tok(src, `--${m[1]}-${m[2] === 'top' ? 'bot' : 'to'}`);
      assert.ok(other, `${sel}: --${m[1]}-${m[2]} ไม่มีคู่`);
      const d = Math.abs(lightL(m[3]) - lightL(other));
      assert.ok(d <= 5, `${sel}: --${m[1]} ΔL=${d.toFixed(1)}%`);
      pairs++;
    }
  }
  assert.ok(pairs >= 9, `เจอคู่แค่ ${pairs}`);
});

test('ป๊อปอัปสีเดียวกับ STD ทั้ง 3 ธีม: ตัวกล่องสีเดียว + แถบล่าง/ช่องกรอก = --panel-2 (27/12)', () => {
  const css = readFileSync(join(here, '../../styles/stdBridge.css'), 'utf8');
  const got = [...css.matchAll(/--modal-top:\s*(#\w+);\s*--modal-bot:\s*(#\w+);\s*--panel-2:\s*(#\w+);/g)].map(m => m.slice(1));
  assert.deepEqual(got, [['#171b18', '#171b18', '#1c211d'], ['#ffffff', '#ffffff', '#f7f9f7'], ['#111a2b', '#111a2b', '#172338']]);
  assert.match(css, /\.modal-foot \{ background: var\(--panel-2\); \}/);
});
