/* 🔔 ตัวสแกน SPC (edge `spc-equip-scan` · spcRun.js) ต้องตัดสินตรงกับจอ SPC อุปกรณ์ (src/utils/equipSpc.js + spcCalc.js)
   spcRun.js = ต้นฉบับ 2 ไฟล์ต่อกัน — เทียบทั้ง "เนื้อไฟล์" และ "ผลคำนวณ" (2026-12-11) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as edge from '../../../supabase/functions/spc-equip-scan/spcRun.js';
import * as app from '../equipSpc.js';

test('spcRun.js มีเนื้อต้นฉบับครบ (spcCalc.js + equipSpc.js ไม่มีบรรทัด import)', () => {
  const run = readFileSync(new URL('../../../supabase/functions/spc-equip-scan/spcRun.js', import.meta.url), 'utf8');
  const calc = readFileSync(new URL('../spcCalc.js', import.meta.url), 'utf8');
  const eq = readFileSync(new URL('../equipSpc.js', import.meta.url), 'utf8').replace("import { computeSPC } from './spcCalc.js'\n", '');
  assert.ok(run.includes(calc), 'spcRun.js ไม่ตรงกับ src/utils/spcCalc.js — สร้างใหม่ (ดูหัวไฟล์)');
  assert.ok(run.includes(eq), 'spcRun.js ไม่ตรงกับ src/utils/equipSpc.js — สร้างใหม่ (ดูหัวไฟล์)');
});

test('ผลคำนวณ + จุดหลุดของวัน ตรงกับจอ', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [type, n] of [['measure', 1], ['variable', 3]]) {
    const cp = { type, lsl: 0.2, usl: 0.4 };
    const raw = Array.from({ length: 30 }, (_, i) => ({ value_1: 0.3 + (rnd() - 0.5) * 0.04 + (i === 25 ? 0.2 : 0), value_2: n > 1 ? 0.3 + rnd() * 0.02 : null, value_3: n > 1 ? 0.3 + rnd() * 0.02 : null }));
    const rows = raw.map((r, i) => ({ readings: app.readingsOf(cp, r), work_date: `2026-11-${String(i + 1).padStart(2, '0')}` }));
    const a = app.equipSpc(cp, rows), b = edge.equipSpc(cp, rows);
    assert.deepEqual(b, a);
    for (const d of ['2026-11-26', '2026-11-05', '2026-11-30']) assert.deepEqual(edge.spcOocOn(b, d), app.spcOocOn(a, d));
    assert.deepEqual(edge.readingsOf(cp, raw[0]), app.readingsOf(cp, raw[0]));
  }
});
