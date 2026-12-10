/* 🎯 หมวดกิจกรรม (25/11) — ทะเบียน activityPages.js ต้องตรงกับเมนู + ตารางสิทธิ์ (path คนละที่ = หน้าหาย/ตั้งสิทธิ์ไม่ได้) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACTIVITIES, ACTIVITY_TABS, ACTIVITY_GROUP } from '../activityPages.js';
import { NAV_SUB_TABS } from '../navSubTabs.js';

const app = readFileSync(new URL('../../App.jsx', import.meta.url), 'utf8');
const perm = readFileSync(new URL('../../pages/PermissionsManagement.jsx', import.meta.url), 'utf8');

test('กิจกรรมทุกตัวอยู่ใน NAV_ITEMS หมวดกิจกรรม + PAGE_GROUPS + มีข้อย่อย 3 ส่วน', () => {
  assert.equal(ACTIVITIES.length, 10);   // 29/11 + Energy
  for (const a of ACTIVITIES) {
    assert.match(app, new RegExp(`to: '${a.path}'[^\\n]*group: '${ACTIVITY_GROUP}'`), `${a.path} ไม่อยู่ใน NAV_ITEMS หมวด ${ACTIVITY_GROUP}`);
    assert.ok(perm.includes(`'page:${a.path}'`), `${a.path} ไม่มีแถวใน PAGE_GROUPS (/permissions)`);
    // Lean (10/12) = 3 ส่วนเดิม + เมนูย่อย VSM ต่อท้าย (`LEAN_TABS`)
    const want = [...ACTIVITY_TABS.map(t => t.key), ...(a.key === 'lean' ? ['vsm'] : [])];
    assert.deepEqual(NAV_SUB_TABS[a.path]?.tabs.map(t => t.key), want, `${a.path} ข้อย่อยไม่ครบ`);
  }
  assert.deepEqual(ACTIVITY_TABS.map(t => t.label), ['Dashboard', 'Edit Data', 'Setting']);
});

test('หมวดกิจกรรมอยู่ต่อจากคุณภาพ และหัวเพจค้างทั้งก้อน', () => {
  assert.match(app, /'คุณภาพ & วิศวกรรม', 'กิจกรรม'/, 'หมวดกิจกรรมต้องต่อจากคุณภาพ & วิศวกรรม ใน NAV_GROUP_ORDER');
  assert.match(app, /export const FULL_STICKY_GROUPS = \['กิจกรรม'\]/);
  assert.match(app, /export const STICKY_TAB_GROUPS = \[[^\]]*'กิจกรรม'/);
});

test('แท็บย้ายไปเมนู (tabsViaMenu) แล้ว Tool Bar ยังมีแถวให้อยู่ — ปุ่ม เพิ่ม/แก้ไข/ลบ ไม่หาย (05/12)', () => {
  /* เดิม emptyDetailRow เช็คแค่ !topTabs.length ⇒ หน้ากิจกรรมแท็บ Edit Data/Setting (ไม่มีรายการพื้นที่) ไม่มีแถวไหนวาด Tool Bar */
  const ph = readFileSync(new URL('../../components/PageHeader.jsx', import.meta.url), 'utf8');
  const m = ph.match(/const emptyDetailRow = ([^;]+);/);
  assert.ok(m, 'หา emptyDetailRow ใน PageHeader.jsx ไม่เจอ');
  assert.match(m[1], /tabsViaMenu/, 'id tools-not-orphaned-when-tabs-via-menu: emptyDetailRow ต้องนับ tabsViaMenu เป็น "ไม่มีแท็บในหน้า"');
});
