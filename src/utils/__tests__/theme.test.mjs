import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { DEFAULT_THEME, resolveTheme, readTheme, saveChosenTheme, rememberAutoTheme, nextTheme } from '../theme.js';

/* ══ 🎨 ด่านธีมกลาง (24/12 · คำสั่ง user "ต้องการธีมกลาง ตั้งเป็น Std") ══
   STD = ธีมสว่างเป็นค่าตั้งต้น · ผู้ใช้เดิมที่ไม่เคยกดสลับเอง ต้องย้ายมาธีมกลาง · คนที่กดเองแล้วต้องจำ · จอ TV คงมืด */
const here = dirname(fileURLToPath(import.meta.url));
const mem = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

test('ค่าตั้งต้น = ธีมสว่างตาม STD', () => {
  assert.equal(DEFAULT_THEME, 'light');
  assert.equal(readTheme(mem()), 'light');
});

test('ผู้ใช้เดิม: แอปเก่าเขียน 4m-theme=dark ทุกครั้งที่เปิด (ไม่ได้เลือกเอง) ⇒ ย้ายมาธีมกลาง', () => {
  assert.equal(readTheme(mem({ '4m-theme': 'dark' })), 'light');
});

test('กดสลับเองแล้ว ⇒ จำค่าที่เลือก', () => {
  const ls = mem();
  saveChosenTheme(ls, 'dark');
  assert.equal(readTheme(ls), 'dark');
  assert.equal(readTheme(ls, 'display'), 'dark');
  saveChosenTheme(ls, 'light');
  assert.equal(readTheme(ls, 'display'), 'light', 'จอ TV ที่กดเลือกสว่างเอง ต้องได้สว่าง');
});

test('จอ TV (role display) ที่ไม่เคยเลือก ⇒ ธีมมืด', () => {
  assert.equal(readTheme(mem({ '4m-theme': 'light' }), 'display'), 'dark');
});

test('ค่าเสียในเครื่อง ⇒ ค่าตั้งต้น · localStorage พัง ⇒ ไม่ throw', () => {
  assert.equal(resolveTheme({ saved: 'purple', chosen: true, role: 'leader' }), 'light');
  const boom = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(readTheme(boom), 'light');
  assert.equal(readTheme(boom, 'display'), 'dark');
  assert.doesNotThrow(() => saveChosenTheme(boom, 'dark'));
  assert.doesNotThrow(() => rememberAutoTheme(boom, 'dark'));
});

test('ธีมที่ระบบเลือกจำไว้ให้สคริปต์ก่อนวาดจอ · ไม่ทับค่าที่ผู้ใช้เลือก', () => {
  const ls = mem();
  rememberAutoTheme(ls, 'dark');
  assert.equal(ls.getItem('4m-theme-auto'), 'dark');
  saveChosenTheme(ls, 'light');
  rememberAutoTheme(ls, 'dark');
  assert.equal(ls.getItem('4m-theme'), 'light');
});

test('สลับ มืด ↔ สว่าง', () => {
  assert.equal(nextTheme('dark'), 'light');
  assert.equal(nextTheme('light'), 'dark');
});

test('index.html ก่อนวาดจอ: ตัดสินแบบเดียวกัน (ตั้งต้นสว่าง · อ่านธง chosen · ไม่ใช้ 4m-theme ตรงๆ)', () => {
  const html = readFileSync(join(here, '../../../index.html'), 'utf8');
  assert.match(html, /<html[^>]*data-theme="light"/, '<html> ตั้งต้นต้องเป็น light');
  const script = html.match(/<script>\(function\(\)\{[^<]*data-theme[^<]*<\/script>/)?.[0] || '';
  assert.ok(script.includes("'4m-theme-chosen'"), 'ต้องอ่านธง 4m-theme-chosen');
  assert.ok(script.includes("'4m-theme-auto'"), 'ต้องอ่านธีมที่ระบบเลือกรอบก่อน');
  assert.ok(!/getItem\('4m-theme'\)\|\|'dark'/.test(script), 'ห้ามถอยไปธีมมืดแบบเดิม');
});

test('App.jsx ใช้ที่ตัดสินธีมกลาง ไม่อ่าน 4m-theme เอง', () => {
  const app = readFileSync(join(here, '../../App.jsx'), 'utf8');
  assert.ok(app.includes("from './utils/theme'"), 'App ต้อง import จาก utils/theme');
  assert.ok(!app.includes("localStorage.getItem('4m-theme')"), 'ห้ามอ่าน 4m-theme ตรงๆ ใน App');
  assert.ok(!app.includes("localStorage.setItem('4m-theme'"), 'ห้ามเขียน 4m-theme ทุกครั้งที่เปิดแอป (แยกไม่ออกว่าใครเลือกเอง)');
});
