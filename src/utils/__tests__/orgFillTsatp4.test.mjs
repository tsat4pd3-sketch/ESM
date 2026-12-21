import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/* ══ 🏢 ด่าน org-fill-tsatp4 (2026-12-20) — เติมผังองค์กรตามผัง HR ต้อง "เพิ่มอย่างเดียว" ══
   ผังองค์กร/ทะเบียน CC ถูกอ้างด้วยข้อความหลายตาราง (kpi_definitions.scope_value · production_lines.cost_center ·
   profiles.resp_cost_centers) ⇒ แก้/ลบแถวเดิมในไฟล์นี้ = KPI/ขอบเขตผู้ใช้หลุดเงียบ
   · JIG MTN เปลี่ยนรหัสต้องเป็นงานแยกที่ไล่ทุกปลายทาง · PD1 user เก็บ BIG/SMALL PRESS เป็นกองคน (docs/modules/db-schema.md) */
const sql = readFileSync(join(dirname(fileURLToPath(import.meta.url)),
  '../../../supabase/migrations/20261220i_org_fill_tsatp4_main.sql'), 'utf8');
const body = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

test('🏢 org-fill: insert ล้วน — ไม่ update/delete/drop แถวเดิม', () => {
  assert.doesNotMatch(body, /\b(update|delete|drop|truncate)\b/i);
  assert.match(body, /on conflict \(code\) do nothing/);
  assert.equal((body.match(/where not exists/g) || []).length, 2, 'หน่วยย่อย + ส่วนสนับสนุน ต้องกันซ้ำ (รันซ้ำได้)');
});

test('🏢 org-fill: ผังต้นทางไม่ครบ = หยุดทั้งก้อน', () => {
  assert.match(body, /raise exception 'ผังต้นทางไม่ครบ/);
});

test('🏢 org-fill: ไม่แตะรหัส JIG MTN เดิม และ PD1 Line A–E', () => {
  for (const cc of ['2140563100', '2140562300', '2140561100', '2140561200', '2140561300', '2140561400', '2140561500'])
    assert.ok(!body.includes(cc), `${cc} ต้องไม่อยู่ในคำสั่ง`);
});

test('🏢 org-fill: ครบ 19 หน่วย + 23 รหัส ตามที่ตรวจผลไว้', () => {
  const units = ['2140428000', '2140426000', '2140427000', '2140528010', '2140526110', '2140526120', '2140527210', '2140527220',
    '2140527100', '2140522200', '2140522100', '2140521100', '2140521200', '2140524400',
    '2100413500', '2100413600', '2100415024', '2100414300', '2100416124'];
  const block = body.slice(body.indexOf('do $$'));
  for (const cc of units) assert.ok(block.includes(`'${cc}'`), `หน่วย ${cc} หาย`);
  const ccRows = body.slice(body.indexOf('insert into public.cost_centers'), body.indexOf('on conflict (code)'));
  assert.equal((ccRows.match(/\('\d{10}'/g) || []).length, 23);
  // หน่วยใหม่ฝั่งคลัง/จัดส่ง = สายวางแผน-คลัง · ส่วนสนับสนุน = สายสำนักงาน (ป้ายนี้ตัดสินขอบเขต derivedScope.js)
  assert.match(block, /'WH&DEL', v_plant, '2140428000', 'logistic'/);
  assert.match(block, /v_plant, v\.cc, 'office'/);
});
