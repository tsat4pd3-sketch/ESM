import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  detectType, rowCt, demandCalc, otCheck, processNames, processDetail, analyze, yamazumi, fixFirst,
  standardWork, swKind, problems, oeeOf, emptyStudyData, swPages,
} from '../leanTools.js';

/* ข้อมูลชุดจริงจาก LEANTOOLS.xlsm ของ user — ค่าคาดหวังทุกตัวด้านล่างถอดจากเซลล์ในไฟล์ (Line Balancing / Dashboard+ / Detail+ / standardwork) */
const fx = JSON.parse(readFileSync(new URL('./fixtures/leanToolsSample.json', import.meta.url), 'utf8'));
const near = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);

function study() {
  const d = emptyStudyData();
  d.demand = { ...d.demand, basis: 'week', value: 1200, mode: 'ot', workDaysMonth: 21 };
  d.rows = fx.rows.map(({ process, step, element, times, cls }) => ({ process, step, element, times, cls }));
  d.procs = Object.fromEntries(Object.entries(fx.oee).map(([k, v]) => [k, { a: v.a * 100, p: v.p * 100, q: v.q * 100 }]));
  return d;
}

test('ประเภทจากคำสำคัญ = คอลัมน์ TYPE ของ Excel ทุกแถว', () => {
  for (const r of fx.rows) assert.equal(detectType(r.element), r.xlType, r.element);
  assert.equal(detectType('พนักงาน3 ทำการตรวจเช็ค'), 'Man');
  assert.equal(detectType(''), '');
});

test('CT แถว = เฉลี่ยรอบที่แสดง (รอบที่ 6 ที่ซ่อนไม่นับ) — ตรงคอลัมน์ N ทุกแถว', () => {
  for (const r of fx.rows) if (r.xlCt != null) near(rowCt(r, 5), r.xlCt, 1e-9);
  assert.equal(rowCt({ times: [null, '', null] }, 5), null);
});

test('Demand & Takt: 1200/สัปดาห์ → 240/วัน · TT 240 s (ปกติ) / 300 s (OT)', () => {
  const dc = demandCalc({ basis: 'week', value: 1200, mode: 'ot' });
  assert.equal(dc.perDay, 240);
  assert.equal(dc.normal.atSec, 57600);
  assert.equal(dc.normal.taktSec, 240);
  assert.equal(dc.ot.atSec, 72000);
  assert.equal(dc.taktSec, 300);
  assert.equal(dc.perShift, 120);
  assert.equal(demandCalc({ basis: 'year', value: 62400 }).perDay, 240);
  assert.equal(demandCalc({ basis: 'day', value: 240 }).perWeek, 1200);
  assert.equal(demandCalc({ basis: 'week', value: null }).taktSec, null);   // ไม่กรอก = ไม่มี TT (ห้าม 0)
});

test('OT check: CT คอขวด 456.67 > 300 → ผลิตไม่ทัน 2 สถานี', () => {
  const r = otCheck(demandCalc({ basis: 'week', value: 1200 }), 456.67);
  assert.equal(r.state, 'late');
  assert.equal(r.stations, 2);
  assert.equal(otCheck(demandCalc({ basis: 'week', value: 1200 }), 200).state, 'ok');
  assert.equal(otCheck(demandCalc({ basis: 'week', value: 1200 }), 260).state, 'ot');
});

test('กฎขั้นขนาน: Leser = 456.67 (บวกทุกแถว 488.25) · VA/NNVA/NVA ตรงหน้า Line Balancing', () => {
  const d = study();
  const exp = {
    Bending: [59.5733, 29.71, 29.8633, 0], Preform: [29.7867, 8.7233, 11.7267, 9.3367],
    Hydroform: [64.1733, 30.0833, 5.6967, 28.3933], Leser: [456.67, 172.667, 284.003, 0],
    Marking: [57.28, 0, 57.28, 0], Auto: [157.1767, 71.8067, 51.2633, 34.1067], Man: [106.8467, 33.1067, 58.1967, 15.5433],
  };
  assert.deepEqual(processNames(d.rows, { line: true }), Object.keys(exp));
  for (const [n, [ct, va, nnva, nva]] of Object.entries(exp)) {
    const p = processDetail(d.rows, n, 5);
    near(p.ct, ct, 0.001); near(p.va, va, 0.001); near(p.nnva, nnva, 0.001); near(p.nva, nva, 0.001);
  }
  near(processDetail(d.rows, 'Leser', 5).rawSum, 488.2533, 0.001);
});

test('ภาพรวม: Line balance 29.1% · capacity 157.7 ชิ้น/วัน · สถานีขั้นต่ำ 4 · VA 37.2%', () => {
  const a = analyze(study());
  near(a.sumCt, 931.5067, 0.001);
  assert.equal(a.bottleneck.name, 'Leser');
  near(a.efficiency, 29.14, 0.01);
  near(a.capacityDay, 157.66, 0.01);
  assert.equal(a.minStations, 4);
  near(a.sumVa, 346.097, 0.001);
  near(a.vaPct, 37.15, 0.01);
  near(a.procs[0].oee, 0.0108, 1e-6);          // Bending 3%×3%×12%
  near(a.oeeAvg, (0.0108 + 600) / 7, 1e-6);     // ทุก process กรอกครบ 7 ตัว
  assert.equal(a.nOver, 1);
});

test('OEE ที่ไม่กรอก = null ไม่ใช่ 100%', () => {
  assert.equal(oeeOf({}), null);
  assert.equal(oeeOf({ a: 90, p: 95 }), null);
  assert.equal(oeeOf({ oeePct: 72.5, a: 1, p: 1, q: 1 }), 72.5);
  const d = study(); d.procs = {};
  assert.equal(analyze(d).oeeAvg, null);
});

test('Lead time: WIP ชิ้น ÷ Demand/วัน → วัน · %VA = PT ÷ (PT + PLT×AT) (สูตรเดียวกับ VSM)', () => {
  const d = study();
  for (const n of ['Preform', 'Hydroform', 'Leser', 'Marking', 'Auto', 'Man']) d.procs[n].wipBefore = 1;
  const a = analyze(d);
  assert.equal(a.wipTotal, 6);
  near(a.pltDays, 6 / 240, 1e-9);
  near(a.leadVaPct, 931.5067 / (931.5067 + (6 / 240) * 72000) * 100, 1e-6);
  assert.equal(a.wipMissing, 1);
  assert.equal(analyze(study()).pltDays, null);   // ไม่กรอก WIP เลย = ไม่รู้ ไม่ใช่ 0 วัน
});

test('Yamazumi: แท่งรวม = CT · พาเรโต NVA อันดับ 1 = ตรวจเช็ค 13 ตำแหน่ง 33.107 s', () => {
  const y = yamazumi(study());
  for (const s of y.stacks) near(s.segs.reduce((t, g) => t + g.sec, 0), s.ct, 1e-9);
  assert.equal(y.pareto[0].name, 'พนักงาน3 ทำการตรวจเช็ค 13 ตำแหน่ง');
  near(y.pareto[0].value, 33.107, 0.001);
  near(y.pareto.reduce((t, x) => t + x.value, 0), 87.38, 0.001);
});

test('แก้ตรงนี้ก่อน (Bending): ขั้น 3 Robot NNVA คะแนน 12.98 · CT ใหม่ 50.30', () => {
  const a = analyze(study());
  const f = fixFirst(a.procs[0], a.tt);
  assert.equal(String(f.row.step), '3');
  near(f.score, 12.9803, 0.001);
  near(f.newCt, 50.3017, 0.001);
  assert.equal(f.meetsTakt, true);
  assert.match(f.advice, /path หุ่นยนต์/);
});

test('Standard Work: Bending = MOVE 11.32 · AUTO 29.71 · MOVE 18.54 · รวมทั้งงาน 74 ขั้น 931.5 s', () => {
  const sw = standardWork(study(), 'Bending');
  assert.deepEqual(sw.items.map(i => i.kind), ['move', 'auto', 'move']);
  near(sw.totals.auto, 29.71, 1e-9);
  near(sw.totals.move, 29.8633, 0.001);
  near(sw.cycle, 59.5733, 0.001);
  assert.equal(swKind('พนักงาน เดินไปหยิบชิ้นงาน', 'Man'), 'walk');
  assert.equal(swKind('พนักงาน ขันน็อต', 'Man'), 'man');
  assert.equal(swKind('สายพานลำเลียงทำงาน', 'Conveyor'), 'auto');
});

test('ปัญหาที่พบ: เรียงร้ายแรงก่อน · คอขวด Leser ขึ้นก่อน', () => {
  const p = problems(analyze(study()));
  assert.equal(p[0].sev, 3);
  assert.match(p[0].text, /คอขวด Leser/);
  for (let i = 1; i < p.length; i++) assert.ok(p[i - 1].sev >= p[i].sev);
});

test('ใบงานมาตรฐาน: หน้าละ ≤10 ขั้น · กลุ่มขนานไม่ถูกตัดข้ามหน้า', () => {
  const mk = (nos) => nos.map(no => ({ no }));
  assert.deepEqual(swPages([]), []);
  const p1 = swPages(mk(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10a', '10b', '11']));
  assert.deepEqual(p1.map(p => p.map(x => x.no)), [['1', '2', '3', '4', '5', '6', '7', '8', '9'], ['10a', '10b', '11']]);
  const big = swPages(mk(Array.from({ length: 12 }, (_, i) => `1${String.fromCharCode(97 + i)}`)));
  assert.deepEqual(big.map(p => p.length), [10, 2]);
  // ชุดจริงจาก Excel: ทุกหน้าของทุก process ≤ 10 และไม่หายสักแถว
  const d = study();
  for (const p of analyze(d).procs) {
    const sw = standardWork(d, p.name), pages = swPages(sw.items);
    assert.ok(pages.every(pg => pg.length <= 10), p.name);
    assert.equal(pages.flat().length, sw.items.length, p.name);
  }
});
