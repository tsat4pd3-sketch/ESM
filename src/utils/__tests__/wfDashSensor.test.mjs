/* 📈 wfDashSensor — การ์ด Machine Parameter (07/12) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sensorPlan, sensorSeries, pointsOfKind, fmtSensor } from '../wfDashSensor.js';
import { newCard, cardError, isSensorCard, isProdCard, defKeysNeeded } from '../wfDash.js';

const NOW = Date.parse('2026-12-07T16:40:00+07:00');
const at = (minAgo) => new Date(NOW - minAgo * 60_000).toISOString();
const R = (point, minAgo, value, kind = 'temp') => ({ kind_key: kind, point, bucket_at: at(minAgo), value });

test('newCard การ์ดเซนเซอร์: ไม่ผูกใบงาน · ยังไม่เลือกชนิด = cardError · ไม่ทำให้โหลดใบงาน', () => {
  const c = newCard('sensor_trend', { def: 'x' });
  assert.equal(c.def, ''); assert.equal(c.kind, ''); assert.deepEqual(c.points, []); assert.equal(c.win, '8h');
  assert.ok(isSensorCard(c)); assert.ok(!isProdCard(c));
  assert.match(cardError(c, []), /ชนิดข้อมูล/);
  assert.equal(cardError({ ...c, kind: 'temp' }, []), null);
  assert.deepEqual(defKeysNeeded([c]), []);
});

test('sensorPlan: ชนิดที่ใช้ · นาทีย้อนหลังสูงสุด · ต้องโหลดรายวันไหม', () => {
  const a = { type: 'sensor_trend', kind: 'temp', win: '1h' };
  const b = { type: 'sensor_trend', kind: 'vibration', win: '24h' };
  const c = { type: 'sensor_trend', kind: 'temp', win: 'range' };
  assert.deepEqual(sensorPlan([a, b]), { kinds: ['temp', 'vibration'], minuteMin: 1440, daily: false });
  assert.deepEqual(sensorPlan([c]), { kinds: ['temp'], minuteMin: null, daily: true });
  assert.deepEqual(sensorPlan([{ type: 'sensor_trend', kind: '' }]), { kinds: [], minuteMin: null, daily: false });
});

test('sensorSeries รายนาที: กรองชนิด/จุด/ช่วง · ค่าล่าสุดต่อจุด · ไม่มีค่าใหม่ = stale', () => {
  const rows = [R('MD3', 1, 40), R('MD3', 2, 41), R('MD1', 10, 38), R('MD1', 600, 99), R('MD1', 1, 5, 'vibration')];
  const s = sensorSeries({ type: 'sensor_trend', kind: 'temp', win: '8h' }, { minuteRows: rows, nowMs: NOW });
  assert.equal(s.mode, 'minute');
  assert.deepEqual(s.points, ['MD1', 'MD3']);
  const md1 = s.latest.find(x => x.point === 'MD1'), md3 = s.latest.find(x => x.point === 'MD3');
  assert.equal(md3.value, 40); assert.equal(md3.stale, false);
  assert.equal(md1.value, 38); assert.equal(md1.staleMin, 10); assert.equal(md1.stale, true);   // นอกหน้าต่าง 8 ชม. (600 นาที) ไม่นับ
  assert.deepEqual(s.stat, { min: 38, max: 41, avg: (40 + 41 + 38) / 3 });
  assert.equal(s.chart.length, 3);
  const only = sensorSeries({ type: 'sensor_trend', kind: 'temp', win: '8h', points: ['MD3'] }, { minuteRows: rows, nowMs: NOW });
  assert.deepEqual(only.points, ['MD3']);
});

test('sensorSeries ไม่มีข้อมูล = stat null (ห้าม 0)', () => {
  const s = sensorSeries({ type: 'sensor_trend', kind: 'temp', win: '1h' }, { minuteRows: [], nowMs: NOW });
  assert.equal(s.stat, null); assert.equal(s.n, 0); assert.deepEqual(s.latest, []);
});

test('sensorSeries รายวัน: เฉลี่ย = v_sum ÷ n รวมทั้งช่วง (ไม่เฉลี่ยของค่าเฉลี่ย) · n=0 = null', () => {
  const daily = [
    { kind_key: 'temp', point: 'MD1', day: '2026-12-06', n: 10, v_sum: 400, v_min: 35, v_max: 45 },
    { kind_key: 'temp', point: 'MD1', day: '2026-12-07', n: 30, v_sum: 1500, v_min: 30, v_max: 60 },
    { kind_key: 'temp', point: 'MD3', day: '2026-12-07', n: 0, v_sum: 0, v_min: null, v_max: null },
  ];
  const s = sensorSeries({ type: 'sensor_trend', kind: 'temp', win: 'range' }, { dailyRows: daily, nowMs: NOW });
  assert.equal(s.mode, 'daily');
  assert.equal(s.stat.avg, 1900 / 40);
  assert.equal(s.stat.min, 30); assert.equal(s.stat.max, 60);
  assert.equal(s.chart.length, 2);
  assert.equal(s.chart[1].MD1, 50); assert.equal(s.chart[1].MD3, null);
});

test('sensorSeries รายวัน: วันที่ไม่มีค่า (วันหยุด) ลากเส้นต่อ ไม่ตัด · จุดเดี่ยวหลังวันหยุดต่อจากเส้นเดิม', () => {
  const daily = ['2026-12-10', '2026-12-11', '2026-12-14'].map((day, i) => ({ kind_key: 'temp', point: 'MD1', day, n: 10, v_sum: 500 + i * 10, v_min: 40, v_max: 60 }));
  const s = sensorSeries({ type: 'sensor_trend', kind: 'temp', win: 'range' }, { dailyRows: daily, nowMs: NOW });
  assert.deepEqual(s.lines[0].data.map(d => d.v), [50, 51, 52]);   // ไม่มี null แทรก = เส้นต่อจาก 11 → 14
});

test('pointsOfKind เรียงธรรมชาติ · fmtSensor', () => {
  const rows = [{ kind_key: 'temp', point: 'MD10' }, { kind_key: 'temp', point: 'MD2' }, { kind_key: 'vibration', point: 'MD1' }];
  assert.deepEqual(pointsOfKind(rows, 'temp'), ['MD2', 'MD10']);
  assert.equal(fmtSensor(null), '—'); assert.equal(fmtSensor(42.38), '42.4'); assert.equal(fmtSensor(1.2345), '1.23');
});

test('lines: จุดที่ส่งคนละนาทีได้เส้นของตัวเองไม่ขาด · เงียบเกิน SENSOR_GAP_MIN = แทรก null ตัดเส้น', () => {
  const rows = [R('MD1', 40, 38), R('MD1', 33, 39), R('MD1', 5, 40), R('MD2', 38, 41), R('MD2', 31, 42)];
  const s = sensorSeries({ type: 'sensor_trend', kind: 'temp', win: '1h' }, { minuteRows: rows, nowMs: NOW });
  const md1 = s.lines.find(l => l.point === 'MD1').data, md2 = s.lines.find(l => l.point === 'MD2').data;
  assert.deepEqual(md2.map(d => d.v), [41, 42]);                 // ไม่มี null คั่นจากนาทีของจุดอื่น
  assert.deepEqual(md1.map(d => d.v), [38, 39, null, 40]);       // 33→5 นาที = ช่องว่าง 28 นาที > 15 ⇒ ตัดเส้น
});

test('sensorLevel: ไม่ตั้งเกณฑ์ = null (ไม่ตัดสิน) · เกินแดง/เตือนเหลือง/ต่ำกว่าเกณฑ์ล่าง = แดง', async () => {
  const { sensorLevel, gaugeMax, hasLimits } = await import('../wfDashSensor.js');
  assert.equal(sensorLevel(50, {}), null); assert.equal(hasLimits({ warnHi: '' }), false);
  const c = { warnHi: '45', limHi: 60, limLo: '20' };
  assert.equal(sensorLevel(40, c), 'ok'); assert.equal(sensorLevel(50, c), 'warn');
  assert.equal(sensorLevel(61, c), 'alarm'); assert.equal(sensorLevel(10, c), 'alarm');
  assert.equal(sensorLevel(null, c), null);
  assert.equal(gaugeMax({ gMax: '100' }, null), 100);
  assert.equal(gaugeMax({ limHi: 60 }, { max: 42 }), 80);   // 75 → ปัดขึ้น 80
  assert.equal(gaugeMax({}, null), null);
});
