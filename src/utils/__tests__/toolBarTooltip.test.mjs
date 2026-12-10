/* 🔴 10/12 หน้างานแจ้ง 2 เรื่องจากสาเหตุเดียวกัน — "ของอยู่ตรงนั้นแต่หาไม่เจอ":
     ① ปุ่มอัพโหลด e-SMART เป็นไอคอนเปล่า (อัพไฟล์ไม่ได้ทั้งเช้า)
     ② ปุ่ม 🔍 โผล่ในหน้าที่ไม่มีอะไรให้ค้นหา (กดแล้วไม่เกิดอะไร)
   user เลือก "เอาให้สะอาด": คงไอคอนล้วน แต่ต้องมี tooltip ที่เห็นทันทีตอนชี้ค้าง
   ด่านนี้กันกลไกทั้ง 3 ตัวหาย — grep โครงจริงในไฟล์ (ไม่ได้เทียบข้อความเฉยๆ) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ph = readFileSync(new URL('../../components/PageHeader.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
const icon = readFileSync(new URL('../../components/Icon.jsx', import.meta.url), 'utf8');
const reg = readFileSync(new URL('../importRegistry.js', import.meta.url), 'utf8');

test('🔴 ปุ่ม Tool Bar โหมดไอคอน ต้องส่ง data-tip + มี CSS ที่โชว์ตอน hover', () => {
  assert.match(ph, /data-tip=\{iconOnly \?/, 'ToolBar ต้องส่ง data-tip เมื่อเป็นไอคอนล้วน');
  assert.match(ph, /className=\{iconOnly \? 'tool-tip-host'/, 'ต้องติดคลาส tool-tip-host');
  assert.match(css, /\.tool-tip-host::after/, 'index.css ต้องมีกฎ .tool-tip-host::after');
  assert.match(css, /content: attr\(data-tip\)/, 'tooltip ต้องอ่านข้อความจาก data-tip');
  assert.match(css, /\.tool-tip-host:hover::after/, 'ต้องโชว์ตอน hover');
  assert.ok(!/color-mix\(/.test(css.slice(css.indexOf('.tool-tip-host'))), 'ห้าม color-mix() (เพดาน Chromium 94)');
});

test('🔎 ปุ่ม 🔍 ต้องวาดเฉพาะตอนมีช่องให้ค้นจริง (ห้ามวาดปุ่มหลอก)', () => {
  assert.match(ph, /function useHasSearchTarget/, 'ต้องมีตัวถามว่าหน้ามีช่องค้นไหม');
  assert.match(ph, /MutationObserver/, 'ช่องอาจมาทีหลัง — ต้องเฝ้าดู DOM ไม่ใช่เช็คครั้งเดียว');
  assert.match(ph, /&& hasTarget \? <HeaderSearch/, 'ไม่มีช่อง = ไม่วาดปุ่ม 🔍');
});

test('🔼 ไอคอน/คำของอัพโหลด-ดาวน์โหลด = มุมของคนใช้ (ห้ามสลับกลับโดยไม่ถาม user)', () => {
  assert.match(ph, /export: '⬇️', import: '⬆️'/, 'TOOL_GLYPH: อัพโหลด ⬆️ · ดาวน์โหลด ⬇️');
  assert.match(icon, /'⬆️': Upload, '⬇️': Download/, 'Icon.jsx ต้องแมปลูกศรใหม่');
  assert.match(reg, /`อัพโหลด \$\{IMPORTS\[k\]\?\.name/, 'ป้ายปุ่มต้องใช้คำว่า "อัพโหลด"');
});
