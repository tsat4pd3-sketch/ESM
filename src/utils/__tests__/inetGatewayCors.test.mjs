// ด่าน: ประตู DR บน INET (inet/stack/gateway/nginx.conf · server :8081) ตอบ CORS preflight เอง (`return 204`)
// ⇒ หัวทุกตัวที่ฟังก์ชัน edge อนุญาต (access-control-allow-headers) ต้องอยู่ในรายชื่อของประตูด้วย
// บน Supabase ตัวฟังก์ชันตอบ OPTIONS เอง เลยไม่เคยพัง · บน INET ขาดหัวเดียว = เบราว์เซอร์ไม่ยิงคำขอเลย
// ("Failed to send a request to the Edge Function" · 16/12/2026 — x-esm-token ของฟังก์ชัน DR 3 ตัว)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const conf = readFileSync(join(ROOT, 'inet/stack/gateway/nginx.conf'), 'utf8');

function drAllowHeaders() {
  const dr = conf.slice(conf.indexOf('listen 8081'));
  const m = dr.match(/add_header Access-Control-Allow-Headers "([^"]+)"/);
  assert.ok(m, 'หา Access-Control-Allow-Headers ของประตู DR ไม่เจอ');
  return new Set(m[1].split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
}

test('ประตู DR ยังตอบ OPTIONS เอง (ถ้าเลิก ด่านนี้ต้องคิดใหม่)', () => {
  const dr = conf.slice(conf.indexOf('listen 8081'));
  assert.match(dr, /if \(\$request_method = OPTIONS\) \{ return 204; \}/);
});

test('หัวที่ฟังก์ชัน edge อนุญาต ต้องอยู่ใน Allow-Headers ของประตู DR ครบ', () => {
  const allowed = drAllowHeaders();
  const fnDir = join(ROOT, 'supabase/functions');
  const missing = [];
  for (const name of readdirSync(fnDir)) {
    const f = join(fnDir, name, 'index.ts');
    if (!existsSync(f)) continue;
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/['"]access-control-allow-headers['"]\s*:\s*['"]([^'"]+)['"]/gi)) {
      for (const h of m[1].split(',').map(s => s.trim().toLowerCase()).filter(Boolean)) {
        if (!allowed.has(h)) missing.push(`${name}: ${h}`);
      }
    }
  }
  assert.deepEqual(missing, [], `เติมหัวเหล่านี้ใน nginx.conf (server :8081): ${missing.join(' · ')}`);
});

test('หัว x-esm-* ที่หน้าเว็บส่งไป supabaseDR.functions ต้องผ่านประตู DR', () => {
  const allowed = drAllowHeaders();
  const files = ['src/components/EnergyMeterSetup.jsx', 'src/components/DemandMailInbox.jsx', 'src/pages/Integrations.jsx'];
  for (const rel of files) {
    const src = readFileSync(join(ROOT, rel), 'utf8');
    assert.match(src, /supabaseDR\.functions\.invoke/, `${rel} ไม่ได้เรียก supabaseDR.functions แล้ว — อัปเดตรายชื่อไฟล์ในด่านนี้`);
    for (const m of src.matchAll(/'(x-esm-[a-z-]+)'\s*:/g)) {
      assert.ok(allowed.has(m[1]), `${rel} ส่งหัว ${m[1]} แต่ประตู DR ไม่อนุญาต`);
    }
  }
});
