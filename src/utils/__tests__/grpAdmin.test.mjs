/* 🏛️ ผู้ดูแลกรุ๊ป (ขั้น E1 · 12/12) — ตัวแกะบัตร + เมนูโปรไฟล์ + ระบบเดิมไม่เปลี่ยน */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grpAdminFromJwt, isGrpAdmin, GRP_ADMIN_NONE } from '../grpAdminClaims.js';
import { buildProfileMenu } from '../profileMenu.js';

const jwt = (payload) => `x.${Buffer.from(JSON.stringify(payload)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.y`;
const P4 = 'a0000000-0000-4000-8000-000000002140';

test('grp-admin: แกะบัตร v2 ได้ su/adm/central', () => {
  const g = grpAdminFromJwt(jwt({ sub: 'u', grp: { v: 2, home: P4, see: [P4], write: [P4], su: false, adm: [P4], central: true } }));
  assert.deepEqual(g, { su: false, adm: [P4], central: true });
  assert.equal(isGrpAdmin(g), true);
  assert.equal(isGrpAdmin(grpAdminFromJwt(jwt({ grp: { v: 2, su: true, adm: [] } }))), true, 'super user ไม่มีไซต์ก็เป็นผู้ดูแล');
});

test('grp-admin: บัตรเดิม (ระบบเดิม/ก่อน E1) · บัตรเพี้ยน = ไม่ใช่ผู้ดูแล', () => {
  for (const t of [null, '', 'abc', 'a.!!!.c', jwt({ sub: 'u' }), jwt({ grp: { v: 1, home: P4, see: [P4], write: [P4] } })]) {
    assert.equal(grpAdminFromJwt(t), GRP_ADMIN_NONE, String(t));
  }
  assert.equal(isGrpAdmin(grpAdminFromJwt(jwt({ grp: { su: 'true', adm: 'x' } }))), false, 'ชนิดผิด = ไม่นับ');
});

test('grp-admin: เมนูโปรไฟล์โชว์ลิงก์ /group-admin เฉพาะเมื่อส่ง groupAdmin', () => {
  const on = { logout: () => {} };
  assert.ok(!buildProfileMenu({ realRole: 'admin', on }).some(i => i.key === 'groupAdmin'), 'ค่าเริ่มต้น = ไม่มี (เมนูระบบเดิมเป๊ะ)');
  const it = buildProfileMenu({ realRole: 'leader', groupAdmin: true, on }).find(i => i.key === 'groupAdmin');
  assert.equal(it?.to, '/group-admin');
});

test('grp-admin: App/DeptHub ส่ง groupAdmin ผ่าน IS_GROUP เท่านั้น · route อยู่หลัง IS_GROUP', () => {
  const app = readFileSync(new URL('../../App.jsx', import.meta.url), 'utf8');
  const hub = readFileSync(new URL('../../pages/DeptHub.jsx', import.meta.url), 'utf8');
  for (const [name, s] of [['App.jsx', app], ['DeptHub.jsx', hub]]) {
    assert.match(s, /groupAdmin: IS_GROUP && isGrpAdmin\(grpAdm\)/, `${name}: ส่ง groupAdmin ต้องผ่าน IS_GROUP`);
  }
  assert.match(app, /const GroupAdmin = IS_GROUP \? lazy\(\(\) => import\('\.\/pages\/GroupAdmin'\)\) : null;/);
  assert.match(app, /\{IS_GROUP && <Route path="\/group-admin" element=\{<GroupAdmin \/>\} \/>\}/);
  assert.ok(!/to: '\/group-admin'/.test(app), '/group-admin ไม่อยู่ใน NAV_ITEMS (เข้าจากเมนูโปรไฟล์ · ระบบเดิมไม่มีเมนูใหม่)');
});
