import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trendSeries, trendDirection, bucketSpan, MIN_POINTS } from '../paretoTrend.js';

/* 📈 แนวโน้มของเรื่องที่เจาะจากพาเรโต — ทุกเคสตรึงวันที่เอง (ห้าม new Date() · รอบนาฬิกา +400 วัน) */

const rec = (date, value, baht = null) => ({ date, value, baht });

test('ช่วงปี (ตัดที่วันนี้ 21/12) รายเดือน: ครบ 12 ถัง · ธ.ค. = ไม่เต็มเดือน', () => {
  const { rows } = trendSeries([], { from: '2026-01-01', to: '2026-12-21', scale: 'month' });
  assert.equal(rows.length, 12);
  assert.equal(rows[0].key, '2026-01');
  assert.equal(rows[11].partial, true);
  assert.equal(rows.slice(0, 11).every(r => !r.partial), true);
});

test('ถังว่างถูกเติม 0 และรวมยอด/จำนวนครั้งถูกถัง', () => {
  const { rows } = trendSeries([rec('2026-09-03', 30), rec('2026-09-20', 15), rec('2026-11-07', 45)],
    { from: '2026-09-01', to: '2026-11-30', scale: 'month' });
  assert.deepEqual(rows.map(r => [r.key, r.value, r.count]),
    [['2026-09', 45, 2], ['2026-10', 0, 0], ['2026-11', 45, 1]]);
});

test('แถวไม่มีวันที่/นอกช่วง = นับแยก ไม่หายเงียบ · valOf คืน null = ข้าม', () => {
  const r = trendSeries([rec('', 10), rec('2026-08-31', 5), rec('2026-09-02', 7), rec('2026-09-03', 9, null)],
    { from: '2026-09-01', to: '2026-09-30', scale: 'month', valOf: x => (x.value === 9 ? null : x.value) });
  assert.deepEqual(r.outside, { count: 2, value: 15 });
  assert.equal(r.skipped, 1);
  assert.equal(r.rows[0].value, 7);
});

test('ถังไม่เต็มไม่ถูกนับในทิศทาง — เดือนที่ยังไม่จบห้ามทำให้อ่านเป็น "ลดลง"', () => {
  const rows = [
    { key: 'a', value: 100 }, { key: 'b', value: 100 }, { key: 'c', value: 100 },
    { key: 'd', value: 10, partial: true },
  ];
  assert.equal(trendDirection(rows).dir, 'flat');
});

test('จำลองเคสจอจริง: ราง Conveyor เพิ่มขึ้นทุกเดือน = up · ลดลง = down', () => {
  const up = trendDirection([{ key: '1', value: 200 }, { key: '2', value: 400 }, { key: '3', value: 700 }]);
  assert.equal(up.dir, 'up');
  assert.ok(up.changePct > 100);
  const down = trendDirection([{ key: '1', value: 700 }, { key: '2', value: 400 }, { key: '3', value: 200 }]);
  assert.equal(down.dir, 'down');
  assert.equal(down.fit.size, 3);
});

test(`ถังเต็มไม่ถึง ${MIN_POINTS} = unknown (ห้ามเดาทิศทาง) · ศูนย์ล้วน = ทรงตัว`, () => {
  assert.equal(trendDirection([{ key: '1', value: 5 }, { key: '2', value: 50 }]).dir, 'unknown');
  assert.equal(trendDirection([{ key: '1', value: 0 }, { key: '2', value: 0 }, { key: '3', value: 0 }]).dir, 'flat');
});

test('ขยับน้อยกว่า ±10% ของค่าเฉลี่ย = ทรงตัว', () => {
  assert.equal(trendDirection([{ key: '1', value: 100 }, { key: '2', value: 103 }, { key: '3', value: 105 }]).dir, 'flat');
});

test('bucketSpan สัปดาห์ = จันทร์–อาทิตย์ · ถังสัปดาห์ที่ช่วงตัดกลาง = partial', () => {
  assert.deepEqual(bucketSpan('2026-12-14', 'week'), { from: '2026-12-14', to: '2026-12-20' });
  const { rows } = trendSeries([], { from: '2026-12-01', to: '2026-12-21', scale: 'week' });
  assert.equal(rows[0].partial, true);              // สัปดาห์ 30/11–6/12 เริ่มก่อนช่วง
  assert.equal(rows[rows.length - 1].partial, true); // สัปดาห์ 21–27/12 ยังไม่จบ
  assert.equal(rows[1].partial, false);
});

test('🔴 ช่วงก่อนระบบมีข้อมูลไม่ใช่ 0 — เคสจำลอง 21/12: สไปก์เดียว ส.ค. ห้ามอ่านเป็น "เพิ่มขึ้น"', () => {
  const recs = [rec('2026-08-04', 42), rec('2026-08-04', 18)];
  // เดิม: ม.ค.–ก.ค. = 0 ⇒ เส้นชี้ขึ้น +200%
  const before = trendDirection(trendSeries(recs, { from: '2026-01-01', to: '2026-12-21', scale: 'month' }).rows);
  assert.equal(before.dir, 'unknown');                   // เกิดแค่ 1 เดือน = บอกไม่ได้ (ชั้นที่ 2)
  const s = trendSeries(recs, { from: '2026-01-01', to: '2026-12-21', scale: 'month', dataFrom: '2026-06-18' });
  assert.equal(s.rows[0].key, '2026-06');                // ม.ค.–พ.ค. ถูกตัดออกจากแกน
  assert.equal(s.rows[0].partial, true);                 // มิ.ย. เริ่มกลางเดือน = ไม่นับทิศทาง
  assert.equal(s.noDataBefore, '2026-06-18');
  const d = trendDirection(s.rows);
  assert.equal(d.dir, 'unknown');
  assert.equal(d.reason, 'sparse');
});

test('dataFrom ก่อน from = ไม่มีผล', () => {
  const s = trendSeries([], { from: '2026-09-01', to: '2026-11-30', scale: 'month', dataFrom: '2026-06-18' });
  assert.equal(s.rows.length, 3);
  assert.equal(s.noDataBefore, null);
});

test('ตารางสรุปรายถัง: เลือกเดือน = รวมทั้งเดือน (ชิ้น · บาท · ครั้ง) · ตีมูลค่าไม่ได้นับแยก', () => {
  const { rows } = trendSeries([rec('2026-11-03', 30, 1050), rec('2026-11-09', 28, 980), rec('2026-11-21', 21, null), rec('2026-10-03', 26, 910)],
    { from: '2026-10-01', to: '2026-11-30', scale: 'month' });
  assert.deepEqual(rows.map(r => [r.key, r.qty, r.baht, r.unpriced, r.recs]),
    [['2026-10', 26, 910, 0, 1], ['2026-11', 79, 2030, 1, 3]]);
  // แกนบาท: แถวที่ตีมูลค่าไม่ได้ไม่เข้ากราฟ แต่ยังอยู่ในยอดชิ้น/ครั้งของตาราง
  const m = trendSeries([rec('2026-11-03', 30, 1050), rec('2026-11-21', 21, null)],
    { from: '2026-11-01', to: '2026-11-30', scale: 'month', valOf: r => (r.baht == null ? null : r.baht) });
  assert.deepEqual([m.rows[0].value, m.rows[0].count, m.rows[0].qty, m.rows[0].recs, m.skipped], [1050, 1, 51, 2, 1]);
});

test('% บนป้าย = เทียบต้นเส้น · ขาลงไม่ติดลบเกิน 100% (เคสรูป 22/12: เดิมขึ้น −149%)', () => {
  const rows = [112, 73, 55, 41, 17].map((v, i) => ({ key: String(i), value: v }));
  const d = trendDirection(rows);
  assert.equal(d.dir, 'down');
  assert.ok(d.changePct < -100, 'ตัวตัดสินทิศทางเดิมไม่เปลี่ยน');
  assert.equal(Math.round(d.pctFromStart), -85);
  // ลดหนักจนเส้นชนพื้น = −100% พอดี ไม่ต่ำกว่า
  const hard = trendDirection([90, 40, 0, 0, 0].map((v, i) => ({ key: String(i), value: v })));
  assert.ok(hard.pctFromStart >= -100);
});

test('ต้นเส้น = 0 (เริ่มจากไม่เกิด) ⇒ pctFromStart = null ไม่ใช่ ∞', () => {
  const d = trendDirection([0, 0, 0, 40, 80].map((v, i) => ({ key: String(i), value: v })));
  assert.equal(d.dir, 'up');
  assert.equal(d.pctFromStart, null);
});
