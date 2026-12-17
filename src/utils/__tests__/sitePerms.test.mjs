/* 🏛️ สิทธิ์ต่อไซต์ (ขั้น E2 · 13/12) — ตัวรวมแถวของจอ /permissions + ด่าน "ระบบเดิมไม่เปลี่ยน" */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSiteRows, RP_CONFLICT_GROUP } from '../sitePerms.js';

const P4 = 'a0000000-0000-4000-8000-000000002140';
const P5 = 'a0000000-0000-4000-8000-000000002150';

test('site-perms: ไซต์ทับแม่แบบรายคีย์ · ไม่ทับ = ตามแม่แบบ · ไซต์อื่นไม่ปน', () => {
  const raw = [
    { role: 'leader', permission_key: 'k:view', allowed: true, scope_node_id: null },
    { role: 'leader', permission_key: 'k:edit', allowed: false, scope_node_id: null },
    { role: 'leader', permission_key: 'k:edit', allowed: true, scope_node_id: P4 },
    { role: 'leader', permission_key: 'k:site_only', allowed: true, scope_node_id: P4 },
    { role: 'leader', permission_key: 'k:view', allowed: false, scope_node_id: P5 },
  ];
  const r = resolveSiteRows(raw, P4);
  const v = (k) => r.rows.find((x) => x.role === 'leader' && x.permission_key === k)?.allowed;
  assert.equal(v('k:view'), true, 'P5 ปิดไว้ แต่ไม่ใช่ไซต์ที่เลือก');
  assert.equal(v('k:edit'), true, 'P4 ทับ');
  assert.equal(v('k:site_only'), true, 'คีย์ที่มีแค่แถวไซต์');
  assert.equal(r.rows.filter((x) => x.permission_key === 'k:edit').length, 1, 'คีย์ละแถวเดียว');
  assert.deepEqual([...r.overridden].sort(), ['leader:k:edit', 'leader:k:site_only']);
  assert.equal(r.base.get('leader:k:edit'), false, 'จำค่าแม่แบบไว้คืน');
  assert.equal(r.base.has('leader:k:site_only'), false, 'ไม่มีแม่แบบ = คืนแล้วกลายเป็น "ยังไม่ตั้ง"');
});

test('site-perms: โหมดแม่แบบ (site = null) = แถวแม่แบบล้วน', () => {
  const r = resolveSiteRows([
    { role: 'a', permission_key: 'x', allowed: true, scope_node_id: null },
    { role: 'a', permission_key: 'x', allowed: false, scope_node_id: P4 },
  ], null);
  assert.deepEqual(r.rows, [{ role: 'a', permission_key: 'x', allowed: true }]);
  assert.equal(r.overridden.size, 0);
  assert.deepEqual(resolveSiteRows(null, P4).rows, [], 'ข้อมูลว่าง ไม่โยน error');
});

test('site-perms: คีย์ upsert ของระบบกรุ๊ป = คอลัมน์ล้วนตรงกับ unique ใน 20261213a', () => {
  assert.equal(RP_CONFLICT_GROUP, 'scope_key,role,permission_key');
  const sql = readFileSync(new URL('../../../inet/migrations/group/20261213a_grp_site_perms_main.sql', import.meta.url), 'utf8');
  assert.match(sql, /unique index if not exists role_permissions_scope_role_key on public\.role_permissions \(scope_key, role, permission_key\)/);
});

test('site-perms: ทุก upsert ของ role_permissions ใช้ RP_CONFLICT (ห้ามเขียนคีย์เดิมตรงๆ — INET = 42P10 ไม่เขียนเลย)', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const bad = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) { if (f !== '__tests__') walk(p); continue; }
      if (!/\.(jsx?|mjs)$/.test(f)) continue;
      const s = readFileSync(p, 'utf8');
      if (!s.includes("from('role_permissions')")) continue;
      if (/onConflict:\s*['"`]role,\s*permission_key['"`]/.test(s)) bad.push(p.slice(root.length));
    }
  };
  walk(root);
  assert.deepEqual(bad, [], 'ใช้ RP_CONFLICT จาก utils/permissions.js แทน');
});

test('site-perms: ระบบเดิมไม่เปลี่ยน — โค้ดชั้นไซต์อยู่หลัง IS_GROUP', () => {
  const perm = readFileSync(new URL('../permissions.js', import.meta.url), 'utf8');
  assert.match(perm, /export const RP_CONFLICT = IS_GROUP \? RP_CONFLICT_GROUP : 'role,permission_key'/);
  // ระหว่างทางมีบรรทัดโหลดโมดูลที่ปิด (E3 · ยังอยู่ในบล็อก IS_GROUP) — ห้ามมี `}` ปิดบล็อกก่อนถึงตัวอ่านสิทธิ์
  assert.match(perm, /if \(IS_GROUP\) \{[^}]*?const \{ data, error \} = await supabase\.rpc\('grp_my_permissions'\)/);
  const page = readFileSync(new URL('../../pages/PermissionsManagement.jsx', import.meta.url), 'utf8');
  assert.match(page, /\.select\(IS_GROUP \? 'role, permission_key, allowed, scope_node_id' : 'role, permission_key, allowed'\)/,
    'ระบบเดิมห้ามขอคอลัมน์ scope_node_id (ไม่มีบน Supabase)');
  assert.match(page, /const \[siteReady, setSiteReady\] = useState\(!IS_GROUP\)/);
  assert.match(page, /filters=\{IS_GROUP \?/);
});
