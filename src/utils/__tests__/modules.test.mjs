/* ด่านโมดูลต่อไซต์ (ระบบกรุ๊ป · ขั้น E3 · 16/12) — 📄 src/utils/modules.js · inet/migrations/group/20261216a_grp_site_modules_main.sql
   ① ทะเบียนฝั่งจอ (MODULES) = ทะเบียนฝั่งฐาน (grp.modules) ตัวต่อตัว — ไม่ตรง = จอซ่อนอย่าง ฐานกันอีกอย่าง
   ② หน้าในทะเบียนต้องมีจริงใน App.jsx · หน้า/คีย์อยู่ได้โมดูลเดียว · หน้าแกนระบบห้ามอยู่ในโมดูล (ปิดแล้วไซต์ใช้งานไม่ได้)
   ③ ระบบเดิม (ไม่มีใครเรียก setModulesOff) = เปิดทุกอย่าง · ด่านโมดูลอยู่ก่อน admin bypass ทั้ง canAccessPage/hasPermission */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODULES, moduleOn, permModuleOn, setModulesOff, moduleKeyOfPath, moduleKeyOfPerm } from '../modules.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (...p) => readFileSync(join(root, ...p), 'utf8');

test('modules: ทะเบียนจอตรงกับ grp.modules ใน 16a', () => {
  const mig = read('inet', 'migrations', 'group', '20261216a_grp_site_modules_main.sql');
  const sec = mig.slice(mig.indexOf('insert into _grp_mod_seed values'), mig.indexOf('-- โมดูลที่ถอดจากทะเบียน'));
  const rows = [...sec.matchAll(/\('([a-z_]+)',\s*'([^']*)',\s*'\{([^}]*)\}',\s*'\{([^}]*)\}',\s*(\d+)\)/g)]
    .sort((a, b) => Number(a[5]) - Number(b[5]))
    .map((m) => ({ key: m[1], label: m[2], pages: m[3].split(',').filter(Boolean), perms: m[4].split(',').filter(Boolean) }));
  assert.ok(rows.length >= 5, 'อ่านทะเบียนจาก migration ไม่ได้');
  assert.deepEqual(MODULES.map((m) => ({ ...m })), rows, 'แก้ทะเบียนโมดูล ต้องแก้ทั้ง src/utils/modules.js และ grp.modules ใน 16a (ลำดับเดียวกัน)');
});

test('modules: หน้ามีจริง · ไม่ซ้ำโมดูล · หน้าแกนไม่อยู่ในโมดูล', () => {
  const app = read('src', 'App.jsx');
  const pages = MODULES.flatMap((m) => m.pages);
  const perms = MODULES.flatMap((m) => m.perms);
  for (const p of pages) {
    assert.ok(app.includes(`to: '${p}'`) || app.includes(`path="${p}"`), `หน้า ${p} ในทะเบียนโมดูลไม่มีใน App.jsx (เปลี่ยนชื่อ route แล้วลืมแก้ทะเบียน?)`);
  }
  assert.equal(new Set(pages).size, pages.length, 'หน้าหนึ่งอยู่ได้โมดูลเดียว');
  assert.equal(new Set(perms).size, perms.length, 'คีย์สิทธิ์หนึ่งอยู่ได้โมดูลเดียว');
  const CORE = ['/workflows', '/workflow-designer', '/wi-builder', '/production-plan', '/', '/dashboard', '/checkin', '/daily-report', '/operator', '/permissions', '/add-user', '/org-setup', '/group-admin', '/products', '/doc-forms', '/program-update'];
  for (const p of CORE) assert.equal(moduleKeyOfPath(p), null, `${p} เป็นแกนระบบ ห้ามอยู่ในโมดูลที่ปิดได้`);
  for (const k of ['qa', 'wf', 'wi', 'daily_report', 'checkin', 'permissions', 'users', 'org', 'employees', 'products']) {
    assert.ok(!perms.includes(k), `คีย์ ${k}:* ใช้ในจอแกนระบบ ห้ามผูกโมดูล`);
  }
});

test('modules: ปิด/เปิด + ระบบเดิมเปิดทุกอย่าง', () => {
  assert.ok(MODULES.length <= 8, 'สวิตช์ต้องเป็นกลุ่มตาม business flow ไม่ใช่รายหน้า (user 16/12 · ตอนนี้ 7 กลุ่ม)');
  assert.ok(MODULES.every((m) => moduleOn(m.pages[0]) && permModuleOn(`${m.perms[0] || 'x'}:y`)), 'ยังไม่ตั้งชุดปิด = เปิดทุกอย่าง');
  setModulesOff(['maintenance']);   // TPM อยู่กลุ่มซ่อมบำรุง & TPM
  assert.equal(moduleOn('/tpm?tab=x'), false);
  assert.equal(moduleOn('/tpm/'), false);
  assert.equal(permModuleOn('tpm:assess'), false);
  assert.equal(permModuleOn('page:/tpm'), false);
  assert.equal(permModuleOn('tpm_x:y'), true, 'ส่วนหน้าต้องตรงตัว');
  assert.equal(moduleOn('/daily-report'), true);
  assert.equal(moduleKeyOfPerm('qa:bin_decide'), null);
  setModulesOff(undefined);
  assert.equal(moduleOn('/tpm'), false, 'อ่านไม่ได้ (ไม่ใช่ array) = คงชุดเดิม');
  setModulesOff([]);
  assert.equal(moduleOn('/tpm'), true);
});

test('modules: ด่านอยู่ก่อน admin bypass · ตั้งชุดปิดเฉพาะใน IS_GROUP', () => {
  const src = read('src', 'utils', 'permissions.js');
  const body = (name) => src.slice(src.indexOf(`export function ${name}(`), src.indexOf('\n}', src.indexOf(`export function ${name}(`)));
  const hp = body('hasPermission');
  assert.ok(hp.indexOf('permModuleOn(permissionKey)') > 0 && hp.indexOf('permModuleOn(permissionKey)') < hp.indexOf('roleHas('), 'hasPermission: ด่านโมดูลต้องอยู่ก่อนสิทธิ์ตำแหน่งงาน (admin) และการแต่งตั้ง');
  const cap = body('canAccessPage');
  assert.ok(cap.indexOf('moduleOn(path)') > cap.indexOf('inEdition(path)') && cap.indexOf('moduleOn(path)') < cap.indexOf('split('), 'canAccessPage: ด่านโมดูลต้องต่อจาก edition (ก่อนทางลัดใดๆ)');
  for (const fn of ['canSeeded', 'canDelete']) {
    const b = body(fn);
    assert.ok(b.includes('permModuleOn(') && b.indexOf('permModuleOn(') < b.indexOf("role === 'admin'"), `${fn}: ด่านโมดูลต้องอยู่ก่อน admin`);
  }
  const grp = src.slice(src.indexOf('if (IS_GROUP) {'), src.indexOf("rpc('grp_my_permissions')"));
  assert.ok(grp.includes("rpc('grp_my_modules')") && grp.includes('setModulesOff('), 'โหลดชุดโมดูลที่ปิดในทาง IS_GROUP เท่านั้น');
  assert.equal(src.split('setModulesOff(').length - 1, 1, 'setModulesOff เรียกได้ที่เดียว (ทาง IS_GROUP)');
});
