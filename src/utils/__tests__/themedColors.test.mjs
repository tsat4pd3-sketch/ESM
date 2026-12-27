/* 🎨 ตารางป้ายสีตามธีม (24/12 · ธีมกลางขั้น 2) — ป้ายต้องอ่านออกทั้ง 2 ธีม + ไม่มี DOM ได้ค่าเดิม */
import test from 'node:test';
import assert from 'node:assert/strict';
import { themed, themeHex, readableOn } from '../statusTone.js';

const LIGHT = { '--bg3': '#eef2ef', '--green': '#1a5c38', '--amber': '#b45309', '--red': '#c53030', '--blue': '#1758ab', '--muted': '#5f6b63' };
const DARK = { '--bg3': '#1c211d', '--green': '#3ecf8e', '--amber': '#f5a524', '--red': '#f06565', '--blue': '#5ea6ff', '--muted': '#8f8f8f' };

const withTheme = (name, vars, fn) => {
  const oldDoc = globalThis.document;
  const oldGcs = globalThis.getComputedStyle;
  globalThis.document = { documentElement: { getAttribute: () => name } };
  globalThis.getComputedStyle = () => ({ getPropertyValue: (k) => vars[k] || '' });
  try { return fn(); } finally { globalThis.document = oldDoc; globalThis.getComputedStyle = oldGcs; }
};

const lum = (h) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
    .map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('ไม่มี DOM = ค่า hex เดิมเป๊ะ', () => {
  const make = () => ({ a: { label: 'x', color: '#22c55e', bg: 'rgba(1,2,3,0.1)' }, b: { color: 'var(--red)' } });
  assert.deepEqual(JSON.parse(JSON.stringify(themed(make()))), make());
});

test('สลับธีมแล้วค่าเปลี่ยนตาม token และคืน hex เสมอ', () => {
  const t = themed([{ color: '#22c55e' }, { color: '#ef4444' }]);
  assert.equal(withTheme('light', LIGHT, () => t[0].color), '#1a5c38');
  assert.equal(withTheme('dark', DARK, () => t[0].color), '#3ecf8e');
  assert.equal(withTheme('light', LIGHT, () => t[1].color), '#c53030');
});

test('CSS ยังไม่โหลด = ค่าเดิม และไม่จำค่านั้นไว้', () => {
  assert.equal(withTheme('late', {}, () => themeHex('#22c55e')), '#22c55e');
  assert.equal(withTheme('late', LIGHT, () => themeHex('#22c55e')), '#1a5c38');
});

test('เฉดแยกหมวด (ม่วง/ส้ม/ฟ้า/เหลือง) อ่านออก 4.5:1 ทั้งพื้นสว่างและมืด', () => {
  for (const c of ['#a855f7', '#f97316', '#0ea5e9', '#eab308', '#84cc16', '#f472b6', '#3d3d3d']) {
    for (const bg of [LIGHT['--bg3'], DARK['--bg3']]) assert.ok(ratio(readableOn(c, bg), bg) >= 4.5, `${c} บน ${bg}`);
  }
});
