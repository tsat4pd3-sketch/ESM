// ด่าน: ชุด INET หลังรวมฐาน DR เข้า thai_summit_esm (23/12/2026 · docs/modules/inet-migration.md §16)
// ① ประตู: ลิงก์ DR ส่งต่อบริการชุด Main (ฐานรวม) — ห้ามกลับไปชี้ esm-dr-* ที่อ่านฐานสำรอง thai_summit_2 โดยไม่ตั้งใจ
// ② bucket/policy DR ในฐานรวมเติมทีละชื่อ — ห้ามลบ policy ทั้งตาราง (ล้าง policy Main + ด่านโรงงานกรุ๊ป)
// ③ cron SQL ts2-* ย้ายด้วย alter_job ตาม jobid · ห้ามตั้งงานใหม่ซ้ำ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
const STACK = 'inet/stack/openshift/esm-stack.yaml';
const PG = 'inet/stack/plainpg/';

test('inet merged: ประตู DR ชี้บริการชุด Main · esm-dr-* replicas 0', { skip: !existsSync(join(root, STACK)) }, () => {
  const s = read(STACK);
  for (const [k, v] of [['DR_REST_HOST', 'esm-rest'], ['DR_REALTIME_HOST', 'esm-realtime'], ['DR_STORAGE_HOST', 'esm-storage'], ['DR_FUNCTIONS_HOST', 'esm-functions']]) {
    assert.match(s, new RegExp(`- \\{ name: ${k}, value: ${v} \\}`), `${k} ต้องเป็น ${v} (ฐานรวม)`);
  }
  for (const n of ['esm-dr-rest', 'esm-dr-realtime', 'esm-dr-storage', 'esm-dr-functions']) {
    const at = s.search(new RegExp(`kind: Deployment\\nmetadata:(?: \\{ name: ${n} \\}|\\n  name: ${n}\\n)`));
    assert.ok(at >= 0, `หา Deployment ${n} ไม่เจอ`);
    const block = s.slice(at, s.indexOf('\n---', at));
    assert.match(block, /\n  replicas: 0\b/, `${n} ต้อง replicas: 0 (ฐานรวม · ทางถอย)`);
  }
});

test('inet merged: 15_storage_dr_merged ไม่ลบ policy ทั้งตาราง · 03_storage_main ปฏิเสธฐานรวม', () => {
  const m = read(PG + '15_storage_dr_merged.sql');
  assert.match(m, /current_database\(\) <> 'thai_summit_esm'/);
  assert.doesNotMatch(m, /for\s+\w+\s+in\s+select\s+policyname/i, 'ห้ามลูปลบ policy ทั้งตาราง');
  const creates = [...m.matchAll(/^create policy (\w+) on storage\.objects/gm)].map(x => x[1]);
  const drops = [...m.matchAll(/^drop policy if exists (\w+) on storage\.objects;/gm)].map(x => x[1]);
  assert.equal(creates.length, 20, 'policy DR 20 ตัว');
  assert.deepEqual(drops, creates, 'ลบได้เฉพาะชื่อที่สร้างใหม่ทันทีถัดไป');
  // policy DR ต้องตรงของเดิม (03_storage_dr.sql = ลอกจาก Supabase จริง)
  const orig = read(PG + '03_storage_dr.sql').split('\n').filter(l => l.startsWith('create policy')).sort();
  const now = m.split('\n').filter(l => l.startsWith('create policy')).sort();
  assert.deepEqual(now, orig, 'เนื้อ policy ต้องตรง 03_storage_dr.sql');
  assert.match(read(PG + '03_storage_main.sql'), /to_regclass\('archive\.dr_merge_log'\) is not null then\s*raise exception/);
});

test('inet merged: cron ts2-* ย้ายด้วย alter_job (ไม่ตั้งงานใหม่) · rollback คืน thai_summit_2', () => {
  const c = read(PG + '14_cron_merged.sql');
  assert.match(c, /cron\.alter_job\(r\.jobid, database := 'thai_summit_esm'/);
  assert.doesNotMatch(c, /cron\.schedule(_in_database)?\s*\(/, 'ห้ามตั้งงานใหม่ (ซ้อน = รันซ้ำ)');
  assert.match(read(PG + '14_cron_merged.rollback.sql'), /cron\.alter_job\(r\.jobid, database := 'thai_summit_2', active := true\)/);
});
