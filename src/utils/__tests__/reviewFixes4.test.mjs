/* 🐞 ข้อ 114-141 จากการตรวจโค้ดรอบ 02/01/2027 — กันบั๊กเดิมกลับมา */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sapNum } from '../sapBomImport.js'
import { subtractStartedOrders } from '../monitoringSheet.js'
import { buildStoreStockPlan, boardKeyOfSloc } from '../storeStockSheet.js'
import { pendingShipCuts } from '../stockCount.js'
import { layoutLots } from '../planTimeline.js'

const src = (p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8')

test('116 รายการของเสีย: ใส่ของใหม่ก่อน แล้วค่อยลบของเก่า', () => {
  assert.match(src('src/pages/ScrapReport.jsx'), /dropOldItems/)
})

test('124 ส่งต่อใบซ่อม: จองใบแม่ก่อนสร้างใบลูก', () => {
  assert.match(src('src/pages/MtnRepair.jsx'), /hoClaimRef/)
})

test('127/128 ปิด CAPA ต้องมี D5 · ปิด NCR ต้องมีมาตรการกักกัน', () => {
  assert.match(src('src/pages/qualityControl/CAPATab.jsx'), /attempt\(\['title', 'd5_corrective', 'effectiveness'/)
  assert.match(src('src/pages/qualityControl/NCRTab.jsx'), /attempt\(\['containment', \.\.\.\(detail\.disposition/)
})

test('129 ใบตรวจ AM ที่ถูกตีกลับ ไม่นับว่าตรวจแล้ว (2 จอ)', () => {
  for (const f of ['src/lib/dailyAmBoard.js', 'src/pages/PMCheckData.jsx']) {
    assert.match(src(f), /if \(i\.approval_status === 'rejected'\) continue/, f)
  }
})

test('134 SAP เขียนเครื่องหมายลบไว้ท้าย', () => {
  assert.equal(sapNum('12-'), -12)
  assert.equal(sapNum('1,234.50-'), -1234.5)
  assert.equal(sapNum('12'), 12)
  assert.equal(sapNum('-'), null)
  assert.equal(sapNum('1-2'), null)
})

test('135 แดชบอร์ดขาย: forecast ผ่านตัวยุบ 830/862 กลาง', () => {
  assert.match(src('src/components/SalesGroupDashboard.jsx'), /dedupeForecastRows\(f\.rows\)/)
})

test('137 วันส่งคิดสิ้นวันเวลาไทย', () => {
  const run = (countAt) => pendingShipCuts({ orders: [{ id: 1, mat_no: 'A', due_date: '2026-12-10' }], cutIds: new Set(), counted: { 'FG\u0000A': countAt }, fgLine: 'FG' })
  assert.equal(run('2026-12-10T18:00:00.123456+00:00').closedByCount.length, 1)   // นับตี 1 ของวันที่ 11 ไทย = หลังส่ง
  assert.equal(run('2026-12-10T10:00:00+00:00').open.length, 1)                   // นับ 17:00 วันเดียวกัน = ยังไม่รู้
})

test('138 ล็อตที่ตรึงเวลาไว้ก่อนหน้า ไม่ดึงคิวถอยหลัง', () => {
  const start = Date.parse('2027-01-02T01:00:00Z')
  const r = layoutLots({
    lots: [{ id: 1, mat_no: 'A', qty_plan: 60 }, { id: 2, mat_no: 'B', qty_plan: 5, start_offset_min: 10 }, { id: 3, mat_no: 'C', qty_plan: 5 }],
    startMs: start, endMs: start + 480 * 60000, ctOf: () => 60,
  })
  assert.ok(r.boxes[2].startMs >= r.boxes[0].endMs, 'ล็อต 3 ต้องไม่ทับล็อต 1')
})

test('139 MAT เดียว 2 ชีท: ค่าตรงกัน = แถวเดียว · ไม่ตรง = ไม่บันทึกและรายงาน', () => {
  const HEAD = ['Item', " Mat'l SAP", 'Part Name', 'Picture', 'STD/PC', 'MAX', 'MIN']
  const sheet = (name, max, min) => ({ name, rows: [[], HEAD, [1, 50027624, 'A', null, 90, max, min]] })
  const cur = { boards: ['R401', 'R402'].map(k => ({ id: k, board_key: boardKeyOfSloc(k) })), parts: [], ks: [{ mat_no: '50027624', min_qty: 1, max_qty: 2 }] }
  const same = buildStoreStockPlan([sheet('R401', 9, 3), sheet('R402', 9, 3)], cur)
  const diff = buildStoreStockPlan([sheet('R401', 9, 3), sheet('R402', 8, 3)], cur)
  assert.equal(same.minmax.length, 1)
  assert.equal(diff.minmax.length, 0)
  assert.equal(diff.minmaxDup.length, 1)
})

test('140 นำเข้า Monitoring ซ้ำ: ใบที่จัดส่งเริ่มแล้วไม่ใส่ซ้ำ', () => {
  const f = [{ mat_no: '10-1', due_date: '2027-01-05', customer: 'X', qty: 500 }, { mat_no: '102', due_date: '2027-01-05', customer: 'X', qty: 10 }]
  const r = subtractStartedOrders(f, [{ mat_no: '101', due_date: '2027-01-05', customer: 'X', qty: 200 }])
  assert.deepEqual(r.orders.map(o => o.qty), [300, 10])
  assert.equal(r.cutRows, 1)
  assert.equal(subtractStartedOrders(f, [{ mat_no: '101', due_date: '2027-01-05', customer: 'X', qty: 500 }]).orders.length, 1)
  assert.equal(subtractStartedOrders(f, []).orders.length, 2)
})

test('141 F-Tag ตามใบซ่อมที่ส่งต่อให้ทีมอื่น', () => {
  assert.match(src('src/pages/Tpm.jsx'), /mtn_order_handoffs/)
})
