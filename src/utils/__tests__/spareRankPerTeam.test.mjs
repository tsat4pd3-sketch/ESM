/* เทสเกณฑ์ Rank อะไหล่ "แยกรายทีม" (2026-12-08 · คำสั่ง user)
   โจทย์: "spare part แยกตั้ง rank เอง เกณฑ์ไม่เท่ากัน อย่าง jig mtn rank a >45วัน แต่ mtn >60วัน"
   ทะเบียน = `mtn_teams.rank_*` (DR) · ว่าง = ค่าตั้งต้น WI-JIG-010 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RANK_RULE, RANK_RULE_COLS, rankRuleFor, rankRuleIsCustom, spareRankRules,
  rankFromMatrix, computeSpareRank,
} from '../spareRank.js';

/* ทะเบียนจำลองตามของจริงหลัง migration 20261208g: MTN ตั้ง LT>60 · ทีมอื่นว่าง */
const TEAM_ROWS = [
  { key: 'maintenance', dept_name: 'MTN', rank_lt_long: 60 },
  { key: 'jig_maintenance', dept_name: 'JIG MTN' },
  { key: 'die_maintenance', dept_name: 'DIE MTN' },
  { key: 'production', dept_name: 'PRODUCTION' },
];
const RULES = spareRankRules(TEAM_ROWS);

test('ไม่ส่งทะเบียน = ค่าตั้งต้น WI ทุกช่อง (พฤติกรรมเดิมเป๊ะ)', () => {
  for (const rules of [null, undefined, {}]) {
    const r = rankRuleFor('maintenance', rules);
    for (const f of Object.values(RANK_RULE_COLS)) assert.equal(r[f], RANK_RULE[f], f);
    assert.equal(rankRuleIsCustom(r), false);
  }
});

test('ทะเบียนทับ "ทีละช่อง" — ช่องที่ไม่ได้ตั้งยังเป็น WI', () => {
  const r = rankRuleFor('maintenance', RULES);
  assert.equal(r.ltLong, 60, 'MTN ตั้ง LT>60');
  assert.equal(r.usageHigh, RANK_RULE.usageHigh);
  assert.equal(r.usageLow, RANK_RULE.usageLow);
  assert.equal(r.ltShort, RANK_RULE.ltShort);
  assert.equal(r.windowMonths, RANK_RULE.windowMonths);
  assert.deepEqual(r._custom, ['ltLong']);
  assert.equal(rankRuleIsCustom(r), true);
});

test('JIG MTN คงเกณฑ์ WI (LT>45) — ไม่ถูกเกณฑ์ MTN ลากไป', () => {
  const r = rankRuleFor('jig_maintenance', RULES);
  assert.equal(r.ltLong, 45);
  assert.equal(rankRuleIsCustom(r), false);
});

test('ทีมไม่รู้จัก / ว่าง = WI (ไม่ throw ไม่เดาทีมอื่น)', () => {
  for (const t of ['', null, undefined, 'ไม่มีทีมนี้', 'QA']) {
    const r = rankRuleFor(t, RULES);
    assert.equal(r.ltLong, RANK_RULE.ltLong, JSON.stringify(t));
  }
});

test('ชื่อทีมต่าง case / มีช่องว่าง ต้องจับได้ (ข้อมูลเก่ากรอกมือ)', () => {
  for (const t of ['MAINTENANCE', ' Maintenance ', 'maintenance']) {
    assert.equal(rankRuleFor(t, RULES).ltLong, 60, JSON.stringify(t));
  }
});

test('🔴 ค่า ≤ 0 / แกะไม่ออก = "ไม่ได้ตั้ง" ไม่ใช่ 0 — 0 จะทำให้ทุกตัวเป็น A ทั้งคลัง', () => {
  for (const bad of [0, -5, '', null, undefined, 'abc', NaN]) {
    const r = rankRuleFor('x', spareRankRules([{ key: 'x', rank_lt_long: bad, rank_usage_high: bad }]));
    assert.equal(r.ltLong, RANK_RULE.ltLong, `ltLong ${JSON.stringify(bad)}`);
    assert.equal(r.usageHigh, RANK_RULE.usageHigh, `usageHigh ${JSON.stringify(bad)}`);
    assert.equal(rankRuleIsCustom(r), false, JSON.stringify(bad));
  }
});

test('ตั้งเท่าค่าตั้งต้น = ไม่นับว่า custom (จอไม่ควรขึ้นป้าย "ใช้เกณฑ์ของทีมเอง")', () => {
  const r = rankRuleFor('x', spareRankRules([{ key: 'x', rank_lt_long: RANK_RULE.ltLong }]));
  assert.equal(rankRuleIsCustom(r), false);
});

test('🎯 เคสจริงที่ผลเปลี่ยน — MTN leadtime 46-60 วัน หลุดขอบ A', () => {
  const mtn = rankRuleFor('maintenance', RULES);
  const jig = rankRuleFor('jig_maintenance', RULES);
  /* LT 50: JIG = A ทันที (ขอบ WI 45) · MTN ไม่ถึง 60 ⇒ ต้องรู้ 2 แกน ⇒ null เมื่อไม่มีประวัติใช้ */
  assert.equal(rankFromMatrix(null, 50, jig), 'A');
  assert.equal(rankFromMatrix(null, 50, mtn), null);
  /* LT 50 + ใช้ 1 ชิ้น/เดือน: JIG = A (ขอบ LT) · MTN = B (LT 50 ไม่ < 15) */
  assert.equal(rankFromMatrix(1, 50, jig), 'A');
  assert.equal(rankFromMatrix(1, 50, mtn), 'B');
  /* LT 70: A ทั้งคู่ */
  assert.equal(rankFromMatrix(null, 70, jig), 'A');
  assert.equal(rankFromMatrix(null, 70, mtn), 'A');
  /* แกนจำนวนไม่ถูกแตะ — ใช้ >10 ชิ้น/เดือน ยัง A ทั้งคู่ */
  assert.equal(rankFromMatrix(11, 5, mtn), 'A');
});

test('computeSpareRank เลือกเกณฑ์จาก part.team + คืนธงให้จอเขียนบอก', () => {
  const usage = [{ month_key: '2026-11', qty_out: 1, source: 'system' }];
  const ref = new Date('2026-12-08T03:00:00Z');
  const mk = (team) => computeSpareRank(
    { team, lead_time_days: 50, created_at: '2026-01-01' }, usage, { rules: RULES, ref });

  const mtn = mk('maintenance');
  const jig = mk('jig_maintenance');
  assert.equal(jig.calcRank, 'A', 'JIG ขอบ WI 45');
  assert.equal(mtn.calcRank, 'B', 'MTN ขอบ 60 ⇒ ไม่ใช่ A');
  assert.equal(mtn.ruleCustom, true);
  assert.equal(jig.ruleCustom, false);
  assert.equal(mtn.rule.ltLong, 60);
  /* 🔴 อ่านทะเบียนไม่ได้ = คืนค่าตั้งต้นเหมือนเดิม แต่ติดธงให้จอเขียน ห้ามเงียบ */
  const blind = computeSpareRank({ team: 'maintenance', lead_time_days: 50, created_at: '2026-01-01' },
    usage, { rules: null, rulesLoadFail: true, ref });
  assert.equal(blind.ruleUnknown, true);
  assert.equal(blind.calcRank, 'A', 'ไม่รู้เกณฑ์ = ค่าตั้งต้น WI (พฤติกรรมเดิม)');
  assert.equal(mk('maintenance').ruleUnknown, false);
});

test('หน้าต่างเฉลี่ยการใช้ตามเกณฑ์ของทีม (ไม่ใช่ WI ตายตัว)', () => {
  const ref = new Date('2026-12-08T03:00:00Z');
  const rules = spareRankRules([{ key: 'x', rank_window_months: 2 }]);
  const usage = [
    { month_key: '2026-07', qty_out: 100, source: 'system' },   // อยู่นอกหน้าต่าง 2 เดือน
    { month_key: '2026-12', qty_out: 4, source: 'system' },
  ];
  const r = computeSpareRank({ team: 'x', lead_time_days: 10, created_at: '2026-01-01' }, usage, { rules, ref });
  assert.equal(r.rule.windowMonths, 2);
  assert.equal(r.totalUsed, 4, 'ยอดเดือน 07 ต้องไม่ถูกนับ');
});

test('spareRankRules: แถวไม่มี key ต้องถูกข้าม ไม่ล้มทั้งแมป', () => {
  const m = spareRankRules([{ dept_name: 'ไม่มี key' }, null, undefined, { key: ' A ', rank_lt_long: 7 }]);
  assert.deepEqual(Object.keys(m), ['a']);
  assert.equal(rankRuleFor('A', m).ltLong, 7);
});
