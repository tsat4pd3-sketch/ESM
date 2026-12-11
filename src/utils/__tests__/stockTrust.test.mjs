// เทส stockTrust — ยอดติดลบ = "ยอดยังไม่ตรง ต้องนับ" ไม่ใช่ "ขาด/หมด" (2026-12-11 · คำสั่ง user ก่อน TCM 14/12)
// เคสจริง 11/12: 115 คู่ไลน์+พาร์ท ติดลบรวม −325,018 ชิ้น ทั้งที่ของจริงบนชั้นไม่ได้หมด
import test from 'node:test'
import assert from 'node:assert/strict'
import { isUnreconciled, UNRECONCILED } from '../stockTrust.js'
import { forecastRunout, RUNOUT_REASON } from '../wipRunout.js'
import { minAlerts, refillNeed, minAlertSummary } from '../replenish.js'
import { zoneFill, zoneHealth } from '../storageZones.js'
import { splitLevels } from '../partRefStock.js'

test('isUnreconciled — ติดลบเท่านั้น · 0/บวก/อ่านไม่ออก = false', () => {
  assert.equal(isUnreconciled(-1), true)
  assert.equal(isUnreconciled('-2077'), true)
  assert.equal(isUnreconciled(0), false)
  assert.equal(isUnreconciled(5), false)
  assert.equal(isUnreconciled(null), false)
  assert.equal(isUnreconciled(''), false)
  assert.equal(UNRECONCILED.tone, 'muted')
})

test('wipRunout — WIP ติดลบ ไม่ใช่ "ขาดแล้ว" แต่เป็น unreconciled (ไม่พลอตเวลา)', () => {
  const r = forecastRunout({
    orders: [{ matNo: 'FG1', qty: 100, qtyActual: 0, openedAt: '2026-12-11T01:00:00Z' }],
    bomOf: () => [{ mat_no: 'C1', qty_per_unit: 1 }, { mat_no: 'C2', qty_per_unit: 1 }],
    wipOf: (m) => (m === 'C1' ? -2077 : 0),
    ctOf: () => 10,
    nowMs: Date.parse('2026-12-11T02:00:00Z'),
  })
  const c1 = r.parts.find(p => p.mat_no === 'C1')
  const c2 = r.parts.find(p => p.mat_no === 'C2')
  assert.equal(c1.reason, 'unreconciled')
  assert.equal(c1.runoutMs, null)
  assert.equal(RUNOUT_REASON.unreconciled.tone, 'muted')
  assert.equal(c2.reason, 'out')            // 0 พอดียังเป็นสัญญาณเดิม
  assert.equal(r.counts.unreconciled, 1)
})

test('replenish — ติดลบเข้ากองตอบไม่ได้ + ธง · refillNeed ไม่เสนอเติมเกิน', () => {
  const rows = minAlerts(
    [{ line_name: 'Line 60', mat_no: 'C1', min_qty: 100, max_qty: 300 }, { line_name: 'Line 60', mat_no: 'C2', min_qty: 100, max_qty: 300 }],
    (l, m) => (m === 'C1' ? -500 : 50),
  )
  const c1 = rows.find(r => r.mat_no === 'C1')
  assert.equal(c1.state, 'unknown')
  assert.equal(c1.unreconciled, true)
  assert.equal(rows.find(r => r.mat_no === 'C2').state, 'at_min')
  assert.equal(minAlertSummary(rows).unreconciled, 1)
  const n = refillNeed({ onHand: -500, max: 300, lastMoveAt: '2026-12-10T00:00:00Z', now: '2026-12-11T00:00:00Z' })
  assert.equal(n.state, 'unknown')
  assert.equal(n.unreconciled, true)
  assert.equal(n.pcs, null)
})

test('storageZones — ติดลบไม่นับเป็น "ต่ำกว่า Min" · โซนไม่แดงเพราะยอดติดลบ', () => {
  const f = zoneFill({ mat_nos: ['A', 'B'] }, { A: -300, B: 500 }, () => null, () => ({ min_qty: 100 }))
  assert.equal(f.shortCount, 0)
  assert.equal(f.unreconciledCount, 1)
  assert.notEqual(zoneHealth(f), 'bad')
})

test('splitLevels — ของที่ผลิตเองยอดติดลบ ไม่ขึ้น "หมดแล้ว" ในกองต้องผลิตเติม', () => {
  const ctx = {
    lineName: 'Line 60',
    products: [{ mat_no: 'X1', line_name: 'Line 60' }],
    rules: [{ match_type: 'mat', match_value: 'X1', dest_line_name: 'FG WAREHOUSE', is_active: true }],
    stds: new Map([['X1', { min_qty: 100, max_qty: 300 }]]),
  }
  const out = splitLevels([], ctx, () => -40)
  assert.equal(out.produceDue.length, 0)
  assert.equal(out.produceUnknown.length, 1)
  assert.equal(out.produceUnknown[0].unreconciled, true)
  assert.equal(splitLevels([], ctx, () => 0).produceDue.length, 1)   // 0 พอดียังเป็นสัญญาณเดิม
})
