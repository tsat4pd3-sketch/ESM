/**
 * เทสโค้ดจริงของ src/utils/permissions.js — กติกาที่ห้าม regress:
 *   1. bucket dept_admin ปลดล็อกได้เฉพาะ action ห้ามปลดล็อก page:* (แม้ seed หลุดมา)
 *   2. pagination ของ loadPermissions ต้องได้ครบทุกหน้า (>1000 แถว + order ครบคีย์)
 *   3. fail-closed: role ที่ไม่มีแถว = เข้าไม่ได้ · admin bypass เสมอ
 *   4. canDelete fallback · Daily Checker piggyback
 * เคสอ้างอิงจริง: แอดมินหน่วยงาน MTN ตั้งกะหน่วยงานตัวเอง (feedback 2026-08-19)
 *
 * permissions.js import supabaseClient (พึ่ง import.meta.env) → เทสตรงใน node ไม่ได้
 * จึง bundle ด้วย rolldown + stub client ที่เสิร์ฟ matrix จำลองจาก globalThis.__FAKE_ROWS
 * (stub จำลองพฤติกรรม PostgREST: sort ตาม order แล้วตัดช่วงตาม range)
 * รัน: node --test src/utils/__tests__/permissions.test.mjs  (จาก root โปรเจค)
 */
import assert from 'node:assert/strict';
import test, { before } from 'node:test';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const STUB = `
export const supabase = {
  from(table) {
    if (table !== 'role_permissions') throw new Error('unexpected table: ' + table);
    const q = {
      _from: 0, _to: 999,
      select() { return q; },
      order() { return q; },
      range(from, to) { q._from = from; q._to = to; return q; },
      then(resolve) {
        const all = globalThis.__FAKE_ROWS || [];
        const sorted = [...all].sort((a, b) =>
          a.role.localeCompare(b.role) || a.permission_key.localeCompare(b.permission_key));
        resolve({ data: sorted.slice(q._from, q._to + 1), error: null });
      },
    };
    return q;
  },
};
export const supabaseDR = supabase;
`;

let mod;
before(async () => {
  const { rolldown } = await import('rolldown');
  const bundle = await rolldown({
    input: 'src/utils/permissions.js',
    plugins: [{
      name: 'stub-supabase',
      resolveId(id) { return /supabaseClient$/.test(id) ? '\0stub' : null; },
      load(id) { return id === '\0stub' ? STUB : null; },
    }],
  });
  const out = join(tmpdir(), `permissions-under-test-${process.pid}.mjs`);
  await bundle.write({ format: 'esm', file: out, codeSplitting: false });   // utils/i18n.js โหลดพจนานุกรมด้วย dynamic import (04/12) = ต้องรวมเป็นไฟล์เดียว

  // matrix จำลอง: สภาพหลัง apply 20260819_shift_organize_mtn_page_main
  const rows = [
    { role: 'admin',      permission_key: 'page:/shift-organize', allowed: true },
    { role: 'manager',    permission_key: 'page:/shift-organize', allowed: true },
    { role: 'supervisor', permission_key: 'page:/shift-organize', allowed: true },
    { role: 'mtn',        permission_key: 'page:/shift-organize', allowed: true },
    { role: 'qa',         permission_key: 'page:/shift-organize', allowed: false },
    { role: 'manager',    permission_key: 'shift_schedule:edit',   allowed: true },
    { role: 'mtn',        permission_key: 'shift_schedule:edit',   allowed: false },
    { role: 'dept_admin', permission_key: 'shift_schedule:edit',   allowed: true },
    { role: 'dept_admin', permission_key: 'shift_schedule:delete', allowed: true },
    { role: 'mtn',        permission_key: 'shift_schedule:delete', allowed: false },
    // page:* ที่ seed enum_range แจกหลุดเข้า bucket — โค้ดต้องบล็อกเอง
    { role: 'dept_admin', permission_key: 'page:/org-setup',       allowed: true },
    { role: 'mtn',        permission_key: 'page:/daily-pm',        allowed: true },
    { role: 'supervisor', permission_key: 'ai:assist_mtn',         allowed: true },
    { role: 'dept_admin', permission_key: 'ai:assist_mtn',         allowed: true },
  ];
  // แถวถ่วง 2300 แถว → pagination ต้องวิ่ง 3 หน้า · role 'display' เรียงกลางลิสต์
  // ทำให้แถว manager/mtn/qa/supervisor ถูกดันไปหน้า 2-3 — ถ้า pagination พังเทสล้มทันที
  for (let i = 0; i < 2300; i++) {
    rows.push({ role: 'display', permission_key: `zpad:${String(i).padStart(5, '0')}`, allowed: false });
  }
  globalThis.__FAKE_ROWS = rows;

  mod = await import(pathToFileURL(out).href);
  const m = await mod.loadPermissions();
  assert.ok(m.size > 2300, `cache ต้องได้ครบทุกหน้า (ได้ ${m.size})`);
});

test('mtn ธรรมดา: เข้าหน้าตารางกะได้ แต่แก้/ลบไม่ได้ (ดูอย่างเดียว)', () => {
  mod.setDeptAdmin(false);
  assert.equal(mod.canAccessPage('/shift-organize', 'mtn'), true);
  assert.equal(mod.can('shift_schedule', 'edit', 'mtn'), false);
  assert.equal(mod.canDelete('shift_schedule', 'edit', 'mtn'), false);
});

test('mtn + แอดมินหน่วยงาน: แก้/ลบกะได้ผ่าน bucket dept_admin', () => {
  mod.setDeptAdmin(true);
  assert.equal(mod.canAccessPage('/shift-organize', 'mtn'), true);
  assert.equal(mod.can('shift_schedule', 'edit', 'mtn'), true);
  assert.equal(mod.canDelete('shift_schedule', 'edit', 'mtn'), true);
  mod.setDeptAdmin(false);
});

test('ผู้ช่วย AI: หัวหน้าช่างได้แบบจำกัด · หน่วยอื่น/ช่างทั่วไป/บัญชีกลางไม่ได้', () => {
  const set = (sec, dept = false, shared = false, pos = 'engineer') => { mod.setHomeSection(sec, pos); mod.setDeptAdmin(dept); mod.setSharedAccount(shared); };
  const both = r => [mod.canAiAssist(r), mod.canAccessPage('/ai-assist', r), mod.canAiFull(r)];
  for (const s of ['Maintenance']) { set(s); assert.deepEqual(both('supervisor'), [true, true, false], s); }
  for (const s of ['JIG MTN', 'Tooling MTN', 'Maintenance']) { set(s, true); assert.deepEqual(both('mtn'), [true, true, false], s); }
  set('JIG MTN'); assert.deepEqual(both('mtn'), [false, false, false], 'ช่างทั่วไป');
  set('PD1'); assert.deepEqual(both('supervisor'), [false, false, false], 'หัวหน้าผลิต');
  set('QA', true); assert.deepEqual(both('mtn'), [false, false, false], 'แอดมินหน่วยอื่น');
  set('Maintenance', true, true); assert.deepEqual(both('supervisor'), [false, false, false], 'บัญชีกลาง');
  for (const p of ['clerk', 'technician', null, undefined]) {
    mod.setHomeSection('JIG MTN', p); mod.setDeptAdmin(true); mod.setSharedAccount(false);
    assert.deepEqual(both('mtn'), [false, false, false], `แอดมินหน่วยงานที่ไม่ใช่หัวหน้า: ${p}`);
  }
  set('JIG MTN', true, false, 'dept_head'); assert.deepEqual(both('mtn'), [true, true, false], 'หัวหน้าแผนก');
  set(null); assert.deepEqual(both('admin'), [true, true, true]);
  const sql = readFileSync(new URL('../../../supabase/migrations/20261221_ai_assist_mtn_heads_position_main.sql', import.meta.url), 'utf8');
  const src = readFileSync(new URL('../permissions.js', import.meta.url), 'utf8');
  const js = src.match(/MTN_HOME = \/(.+?)\/i/)[1];
  const pos = src.match(/MTN_HEAD_POS = \[(.+?)\]/)[1];
  assert.ok(sql.includes(`p.position in (${pos})`), 'ลิสต์ตำแหน่งฝั่งจอต้องตรงกับฝั่งฐาน');
  assert.ok(sql.includes(`p.section ~* '${js}'`), 'กฎหน่วยช่างฝั่งจอต้องตรงกับฝั่งฐาน');
});

test('bucket ห้ามปลดล็อกหน้า — page:* ที่หลุดเข้า bucket ต้องถูกบล็อกในโค้ด', () => {
  mod.setDeptAdmin(true);
  assert.equal(mod.canAccessPage('/org-setup', 'mtn'), false);
  mod.setDeptAdmin(false);
});

test('fail-closed: role ที่ปิด/ไม่มีแถว เข้าไม่ได้ · admin bypass เสมอ', () => {
  assert.equal(mod.canAccessPage('/shift-organize', 'qa'), false);
  assert.equal(mod.canAccessPage('/shift-organize', 'planner_store'), false);
  assert.equal(mod.canAccessPage('/shift-organize', 'admin'), true);
  assert.equal(mod.can('shift_schedule', 'edit', 'admin'), true);
});

test('Daily Checker piggyback: เข้าได้ผ่านสิทธิ์แท็บใดแท็บหนึ่ง', () => {
  assert.equal(mod.canAccessPage('/daily-checker', 'mtn'), true);
});

test('Store เมนูเดียว: ใครเคยเข้าหน้าใดหน้าหนึ่งของเดิมได้ ยังเข้า /line-stock ได้ · คนที่ไม่มีเลยเข้าไม่ได้ (27/12)', () => {
  assert.equal(mod.canAccessPage('/line-stock', 'admin'), true);
  assert.equal(mod.canAccessPage('/line-stock', 'no_such_role'), mod.hasAnyPermission(['page:/line-stock', 'page:/monitoring', 'page:/heijunka', 'page:/store-monitor'], 'no_such_role'));
});

test('pagination: แถวที่ถูกดันไปหน้าท้ายๆ (>2000 แถว) ต้องไม่หลุดจาก cache', () => {
  assert.equal(mod.canAccessPage('/shift-organize', 'supervisor'), true);
});

/* ── 🖥️ บัญชีกลาง (account_kind='shared') ห้ามลบ (2026-10-13 · คำสั่ง user) ───────── */

test('บัญชีกลาง: canDelete เป็น false ทุก resource — แม้ role ถือคีย์ลบอยู่', () => {
  mod.setSharedAccount(true);
  assert.equal(mod.canDelete('shift_schedule', 'edit', 'mtn'), false);
  assert.equal(mod.canDelete('mtn_repair', 'manage_master', 'mtn'), false);
  mod.setSharedAccount(false);
});

test('🔴 บัญชีกลางที่ถือ role admin ก็ลบไม่ได้ (ด่านต้องอยู่ก่อน admin bypass)', () => {
  mod.setSharedAccount(true);
  assert.equal(mod.canDelete('shift_schedule', 'edit', 'admin'), false);
  assert.equal(mod.isSharedAccount(), true);
  // สิทธิ์อื่นของบัญชีกลางไม่ถูกแตะ — จอ TV ต้องอ่านได้ · บัญชีประจำเครื่องยังบันทึกงานได้
  assert.equal(mod.can('shift_schedule', 'edit', 'admin'), true);
  assert.equal(mod.canAccessPage('/shift-organize', 'admin'), true);
  mod.setSharedAccount(false);
});

test('บัญชีของคน: สิทธิ์ลบเดิมไม่เปลี่ยน (ไม่ใช่การปิดทั้งระบบ)', () => {
  mod.setSharedAccount(false);
  assert.equal(mod.canDelete('shift_schedule', 'edit', 'admin'), true);
  // mtn ลบกะได้ผ่าน bucket dept_admin (เหมือนเทสด้านบน) — เส้นทางนี้ต้องไม่ถูกแตะ
  mod.setDeptAdmin(true);
  assert.equal(mod.canDelete('shift_schedule', 'edit', 'mtn'), true);
  mod.setDeptAdmin(false);
});

test('🖥️ บัญชีกลาง + แอดมินหน่วยงาน ก็ยังลบไม่ได้ (bucket ข้ามด่านนี้ไม่ได้)', () => {
  mod.setSharedAccount(true); mod.setDeptAdmin(true);
  assert.equal(mod.canDelete('shift_schedule', 'edit', 'mtn'), false);
  mod.setSharedAccount(false); mod.setDeptAdmin(false);
});

test('🔔 ลิงก์แจ้งเตือนเมนูสโตร์เดิมยังกดได้ตามสิทธิ์เดิม (27/12)', () => {
  assert.equal(mod.canAccessPage('/store-raw?tab=in', 'no_such_role'), false);
  for (const r of ['admin', 'supervisor', 'store', 'manager']) {
    for (const p of ['/store-raw', '/store-semi', '/store-purchase', '/store-edp']) assert.equal(mod.canAccessPage(p, r), mod.hasPermission('page:/line-stock', r), `${p} ${r}`);
    assert.equal(mod.canAccessPage('/store-dashboard', r), mod.hasAnyPermission(['page:/heijunka', 'page:/store-monitor'], r));
  }
});
