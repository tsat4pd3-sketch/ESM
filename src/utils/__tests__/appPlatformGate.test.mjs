// ด่านระบบกรุ๊ป (platform) — "ระบบเดิมบน Render + Supabase ต้องไม่เปลี่ยน" (คำสั่ง user 07/12/2026)
// 📄 docs/modules/group-platform.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

test('platform: ไม่ส่งค่า = supabase (build ของ Render) · ค่าแปลก = supabase', async () => {
  const src = read('src/appPlatform.js');
  // เลือกโหมดกรุ๊ปได้ทางเดียว: ค่า 'group' ตรงตัว
  assert.match(src, /RAW === 'group' \? 'group' : 'supabase'/);
  const mod = await import('../../appPlatform.js');
  assert.equal(mod.PLATFORM, 'supabase');
  assert.equal(mod.IS_GROUP, false);
});

test('platform: Render ไม่ส่ง VITE_ESM_PLATFORM', () => {
  const y = read('render.yaml');
  assert.ok(!/VITE_ESM_PLATFORM/.test(y), 'render.yaml ห้ามตั้ง VITE_ESM_PLATFORM — ระบบเดิมต้องเป็น supabase เสมอ');
});

test('platform: migration ของกรุ๊ปอยู่ inet/migrations/group เท่านั้น ห้ามหลุดเข้า supabase/migrations', () => {
  const dir = join(root, 'supabase', 'migrations');
  const bad = readdirSync(dir).filter((f) => /group_platform|_grp_|plant_node_id/i.test(f));
  assert.deepEqual(bad, [], 'ไฟล์ migration ของระบบกรุ๊ปต้องอยู่ inet/migrations/group/ (ลงเฉพาะฐาน INET)');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql'))) {
    const s = readFileSync(join(dir, f), 'utf8');
    assert.ok(!/\bplant_node_id\b/.test(s), `${f}: plant_node_id เป็นของระบบกรุ๊ป — ห้ามลง Supabase`);
  }
});

test('platform: โค้ดอ่าน VITE_ESM_PLATFORM ได้ที่ appPlatform.js ที่เดียว', () => {
  const hits = [];
  const walk = (d) => {
    for (const e of readdirSync(join(root, d), { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) { if (e.name !== '__tests__' && e.name !== 'node_modules') walk(p); continue; }
      if (!/\.(jsx?|mjs)$/.test(e.name)) continue;
      if (/VITE_ESM_PLATFORM/.test(readFileSync(join(root, p), 'utf8'))) hits.push(p.replace(/\\/g, '/'));
    }
  };
  walk('src');
  assert.deepEqual(hits, ['src/appPlatform.js'], 'ถามแพลตฟอร์มผ่าน IS_GROUP จาก src/appPlatform.js เท่านั้น');
});

test('platform: build ของ INET ส่ง group · Dockerfile รับ ARG', () => {
  const stack = 'inet/stack/openshift/esm-stack.yaml';
  if (existsSync(join(root, stack))) assert.match(read(stack), /VITE_ESM_PLATFORM,\s*value: "group"/);
  assert.match(read('Dockerfile'), /ARG VITE_ESM_PLATFORM/);
});

test('platform: DR ส่ง JWT ผู้ใช้ (accessToken) เฉพาะ IS_GROUP หรือเมื่อตั้ง VITE_DR_USER_TOKEN=1 — ไม่ตั้ง = DR ยัง anon เสมอ', () => {
  const s = read('src/supabaseClient.js');
  assert.match(s, /import \{ IS_GROUP \} from '\.\/appPlatform'/);
  // ตัวเปิด = IS_GROUP หรือค่า build ที่ต้องเป็น '1' ตรงตัว (ค่าอื่น/ไม่ตั้ง = ปิด)
  assert.match(s, /const DR_USER_TOKEN = IS_GROUP \|\| import\.meta\.env\.VITE_DR_USER_TOKEN === '1'/);
  // accessToken ต้องอยู่ในกิ่งของตัวเปิดเท่านั้น — กิ่งเท็จต้องเป็น {} (ตัวเลือกเดิมเป๊ะ)
  assert.match(s, /const drGroupAuth = DR_USER_TOKEN\s*\?\s*\{ accessToken:[\s\S]*?\}\s*:\s*\{\}/);
  assert.equal((s.match(/accessToken/g) || []).length, 1 + (s.match(/\/\*[\s\S]*?\*\//g) || []).join('').split('accessToken').length - 1,
    'accessToken ใน supabaseClient.js ต้องมีที่ drGroupAuth ที่เดียว');
});

test('platform: /notification-config บนกรุ๊ปไม่วาด/ไม่เรียกส่วน Telegram (11/12 · ฐาน INET ถอด set_bot_token แล้ว — 20261210f)', () => {
  const s = read('src/pages/NotificationConfig.jsx');
  assert.match(s, /const TG_ON = !IS_GROUP/, 'ตัวสลับส่วน Telegram ต้องมาจาก IS_GROUP');
  // ตัวโหลด: ห้อง + สถานะ token ยิงเฉพาะ TG_ON
  assert.match(s, /TG_ON \? supabase\.from\('telegram_channels'\)/);
  assert.match(s, /TG_ON \? supabase\.rpc\('bot_token_status'\)/);
  // ช่อง token + ส่วนห้อง ต้องอยู่ในกิ่ง TG_ON (ไม่งั้นบนกรุ๊ปเห็นปุ่มที่กดแล้ว error)
  assert.match(s, /\{TG_ON && \(<>\s*<div[^>]*>Bot Token<\/div>/);
  assert.match(s, /\{TG_ON && \(<>\s*<div[^>]*>\{tr\('ห้องแจ้งเตือน'\)\}/);
});

test('platform: SQL ของกรุ๊ปทุกไฟล์ต้องมีด่านชื่อฐาน INET — รันผิดฐาน (เช่น Supabase) ต้องหยุดเอง', () => {
  const dir = join(root, 'inet', 'migrations', 'group');
  if (!existsSync(dir)) return;
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql'));
  assert.ok(files.length > 0);
  for (const f of files) {
    const s = readFileSync(join(dir, f), 'utf8');
    assert.match(s, /current_database\(\)[\s\S]{0,120}thai_summit_(esm|2)/, `${f}: ต้องตรวจ current_database() เป็นฐาน INET ก่อนทำอะไร`);
  }
});

test('platform: 22/12 ฐาน DR รวมเข้า thai_summit_esm แล้ว — ไฟล์กรุ๊ปห้ามรับ/ลงทะเบียนฐาน thai_summit_2 อีก', () => {
  // thai_summit_2 = สำเนาเก่าเก็บเป็นทางถอย · รันไฟล์กรุ๊ปที่นั่น = ของครึ่งๆ สองที่ · ทะเบียนที่ db_name = thai_summit_2 = ลูปในฐานรวมข้ามตาราง DR เงียบ
  // 📄 docs/modules/group-platform.md §ฐานเดียว · ยกเว้นไฟล์ขั้น A เดิม (20261207_*) ที่เลิกใช้แล้ว
  const dir = join(root, 'inet', 'migrations', 'group');
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql') && !x.startsWith('20261207_'))) {
    const s = readFileSync(join(dir, f), 'utf8');
    assert.ok(!/in\s*\(\s*'thai_summit_esm'\s*,\s*'thai_summit_2'\s*\)/.test(s), `${f}: ด่านยังรับฐาน thai_summit_2 — ต้องรับเฉพาะ thai_summit_esm`);
    assert.ok(!/\(\s*'thai_summit_2'\s*,/.test(s), `${f}: แถวทะเบียนยังใช้ db_name = thai_summit_2 — ตาราง DR อยู่ฐานรวมแล้ว ใช้ thai_summit_esm`);
  }
  const blank = readFileSync(join(root, 'inet', 'stack', 'plainpg', '10_blank_plant.sql'), 'utf8');
  assert.match(blank, /if db = 'thai_summit_2' then\s*raise exception/, '10_blank_plant.sql ต้องปฏิเสธฐานเก่า thai_summit_2 (ทางถอยของการรวม)');
});
