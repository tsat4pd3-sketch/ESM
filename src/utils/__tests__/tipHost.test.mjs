/* 💬 24/12: เปลี่ยน title= → data-tip ทั้งระบบ แต่ไม่มีตัววาด ⇒ ข้อความ ~300 จุดหายเงียบ — ด่านกันตัววาดหาย */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rd = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const src = rd('../../components/TipHost.jsx');
const pick = re => src.match(re)[0].replace('export ', '');
const { tipTextOf, placeTip } = new Function(`const GAP = 6, EDGE = 8;
${pick(/export const tipTextOf[\s\S]*?\n};/)}
${pick(/export function placeTip[\s\S]*?\n}\n/)}
return { tipTextOf, placeTip };`)();

test('App ต้อง mount <TipHost> และ index.css ต้องมี .app-tip', () => {
  assert.match(rd('../../App.jsx'), /<TipHost \/>/);
  assert.match(rd('../../index.css'), /\.app-tip \{/);
});

test('ปุ่ม Tool Bar มีป้ายของตัวเอง — ต้องข้าม ไม่งั้นขึ้น 2 ใบ', () => {
  assert.match(src, /classList\.contains\('tool-tip-host'\)/);
});

test('ค่าว่าง/บูลีน = ไม่มีป้าย', () => {
  for (const v of [null, undefined, '', '  ', 'false', 'true', 'null', 'undefined']) assert.equal(tipTextOf(v), '');
  assert.equal(tipTextOf(' 0 '), '0');
});

test('ตำแหน่ง: ใต้ของ · พลิกบนเมื่อชนล่าง · ไม่ล้นซ้ายขวา · แถวกว้างอิงเมาส์', () => {
  const view = { width: 1000, height: 600 }, tip = { width: 200, height: 40 };
  const at = (left, top, width = 40, height = 20) => ({ left, top, width, height, right: left + width, bottom: top + height });
  assert.deepEqual(placeTip(at(480, 100), tip, view), { left: 400, top: 126 });
  assert.equal(placeTip(at(480, 570), tip, view).top, 524);
  assert.equal(placeTip(at(0, 100), tip, view).left, 8);
  assert.equal(placeTip(at(980, 100), tip, view).left, 792);
  assert.equal(placeTip(at(0, 100, 1000), tip, view, 300).left, 200);
});

test('✂️ ตาราง .tbl-line: ช่องที่ถูกตัดเท่านั้นที่มีป้ายเต็ม (UI §6.71)', () => {
  const clippedTextOf = new Function(`${pick(/export const clippedTextOf[\s\S]*?: '';\n/)} return clippedTextOf;`)();
  const td = (sw, cw, kids = []) => ({ scrollWidth: sw, clientWidth: cw, innerText: ' ยาว ', querySelectorAll: () => kids });
  assert.equal(clippedTextOf(td(300, 200)), 'ยาว');
  assert.equal(clippedTextOf(td(200, 200)), '');
  assert.equal(clippedTextOf(td(200, 200, [td(300, 180)])), 'ยาว');
  assert.match(rd('../../index.css'), /table:is\(\.tbl-line, \.rec-list, \.mo-list\):not\(\.tbl-wrap\) > tbody > tr > td[^{]*\{[^}]*white-space: nowrap[^}]*text-overflow: ellipsis/);
});

test('◀ ▶ แท็บหัวเพจแถวเดียว มีลูกศรเสมอ (UI §6.72)', () => {
  const ph = rd('../../components/PageHeader.jsx');
  assert.match(ph, /arrows: CORE_SHELL \? 'always'/);
  assert.match(ph, /oneRow\(liftView\(\)\)/);
});
