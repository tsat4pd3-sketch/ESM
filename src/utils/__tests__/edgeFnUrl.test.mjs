// ด่าน URL ของ edge ที่หน้าเว็บยิงตรง (2026-12-16) — ระบบเดิมต้องได้ URL เดิมเป๊ะ · ระบบกรุ๊ปห้ามยิง cloud
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { edgeFnUrl, edgeFnBase, CLOUD_MAIN_URL } from '../edgeFnUrl.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('edgeFnUrl: ระบบเดิม (Render) = URL cloud เดิมตัวต่อตัว', () => {
  assert.equal(edgeFnUrl('send-notification', false, 'https://x.example'),
    'https://ewhdfqwfwofivojtsizn.supabase.co/functions/v1/send-notification');
  assert.equal(edgeFnUrl('send-mtn-notification'), `${CLOUD_MAIN_URL}/functions/v1/send-mtn-notification`);
});

test('edgeFnUrl: ระบบกรุ๊ป = ประตู INET · ตัด / ท้าย · ไม่ตั้งค่า = path ตัวเอง ไม่ถอยไป cloud', () => {
  assert.equal(edgeFnUrl('send-notification', true, 'https://esm-gateway.inet.example/'),
    'https://esm-gateway.inet.example/functions/v1/send-notification');
  assert.equal(edgeFnBase(true, undefined), '');
  assert.ok(!edgeFnUrl('send-notification', true, '').includes('supabase.co'));
});

test('edgeFnUrl: หน้าเว็บห้ามเขียน URL edge ของ cloud ตายตัว (ใช้ edgeFnUrl)', () => {
  const hits = [];
  const walk = (d) => {
    for (const e of readdirSync(join(root, d), { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) { if (e.name !== '__tests__' && e.name !== 'node_modules') walk(p); continue; }
      if (!/\.(jsx?|mjs)$/.test(e.name)) continue;
      if (/\.supabase\.co\/functions\/v1\//.test(readFileSync(join(root, p), 'utf8'))) hits.push(p);
    }
  };
  walk('src');
  assert.deepEqual(hits, []);
});
