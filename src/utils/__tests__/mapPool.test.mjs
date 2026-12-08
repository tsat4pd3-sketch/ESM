import test from 'node:test';
import assert from 'node:assert/strict';
import { mapPool } from '../mapPool.js';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

test('mapPool — ผลเรียงตามลำดับเดิม แม้ตัวหลังเสร็จก่อน', async () => {
  const out = await mapPool([30, 5, 15, 1], async (ms, i) => { await sleep(ms); return i * 10; }, 4);
  assert.deepEqual(out, [0, 10, 20, 30]);
});

test('mapPool — ไม่เกิน limit พร้อมกัน', async () => {
  let running = 0, peak = 0;
  await mapPool(Array.from({ length: 12 }, (_, i) => i), async () => {
    running++; peak = Math.max(peak, running);
    await sleep(3);
    running--;
  }, 3);
  assert.equal(peak, 3);
});

test('mapPool — error แรก = หยุดหยิบรายการใหม่ แล้วโยนออก', async () => {
  const seen = [];
  await assert.rejects(
    mapPool([1, 2, 3, 4, 5, 6, 7, 8], async (x) => {
      seen.push(x);
      await sleep(2);
      if (x === 2) throw new Error('boom');
    }, 2),
    /boom/,
  );
  assert.ok(seen.length < 8, `ไม่ควรเริ่มครบทุกตัว (เริ่มไป ${seen.length})`);
});

test('mapPool — รายการว่าง / null = []', async () => {
  assert.deepEqual(await mapPool([], async () => 1), []);
  assert.deepEqual(await mapPool(null, async () => 1), []);
});
