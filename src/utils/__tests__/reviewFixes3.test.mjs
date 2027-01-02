/* 🐞 ข้อ 106-113 จากการตรวจโค้ดรอบ 02/01/2027 — กันบั๊กเดิมกลับมา */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { firstWarnLevel } from '../qaFmeLineWarn.js'
import { orderPlanQty } from '../oee.js'

const src = (p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8')

test('106/107 KPI ปิด MO ตามกำหนด: ตัวล่าสุดเทียบเป็นวัน + นับเฉพาะ BM', () => {
  const dir = 'supabase/migrations/'
  const last = readdirSync(new URL(`../../../${dir}`, import.meta.url)).sort()
    .filter(f => /create or replace function public\.kpi_mtn_rollup/i.test(src(dir + f))).at(-1)
  const sql = src(dir + last)
  assert.match(sql, /done_day <= x\.due_day/, `${last}: ต้องเทียบเป็นวัน (กำหนดเสร็จเก็บเป็น 07:00)`)
  assert.match(sql, /= 'BM'/, `${last}: ต้องนับเฉพาะใบเสีย (คำสั่ง user 14/10)`)
  assert.match(sql, /closed_all/, `${last}: ต้องคืนยอดทุกประเภทให้จอบอก`)
})

test('108 วันเดินเครื่องของ PM ต้องอ่านครบทุกหน้า', () => {
  assert.match(src('src/pages/PMSchedule.jsx'), /fetchAllPages\(\(\) => supabaseDR\.rpc\('pm_usage_daily'/)
})

test('109 เป้าของกะ: ใบที่ยกไปกะอื่นนับเท่าที่ทำ · ใบปิดไม่ครบใช้เป้าเดิม', () => {
  assert.equal(orderPlanQty({ status: 'imported', qty: 100, qty_actual: 5 }), 5)
  assert.equal(orderPlanQty({ status: 'confirmed', qty: 60, qty_target: 100 }), 100)
  assert.doesNotMatch(src('src/pages/DailyReport.jsx'), /const target\s*= orders\.reduce\(\(s, o\) => s \+ o\.qty/)
})

test('110 ใบซ่อมที่ปิดแล้วแต่ยังไม่เปิด PR ต้องอยู่ในรายการรอเปิด PR', () => {
  assert.match(src('src/components/MtnPurchase.jsx'), /NEEDS_PR_PATHS\(\)\)\.not\('status', 'in', `\(\$\{MO_DONE_STATUSES\.filter\(s => s !== 'closed'\)/)
})

test('112 ชิ้นแรกตกจนต้องหยุดแก้ = ไม่ผ่าน จนกว่าใบตรวจจะถูกยอมรับ', () => {
  const ob = (sheet) => ({ stage: 'first', status: 'acked', due_at: null, sheet })
  assert.equal(firstWarnLevel(ob({ status: 'open', seq_state: 'await_action', alarm_count: 1 })), 'ng')
  assert.equal(firstWarnLevel(ob({ status: 'open', seq_state: 'inspecting', alarm_count: 1 })), 'ng')
  assert.equal(firstWarnLevel(ob({ status: 'open', seq_state: 'inspecting', alarm_count: 0 })), 'wait')
  assert.equal(firstWarnLevel(ob({ status: 'done', seq_state: 'accepted', alarm_count: 1 })), 'wait')
  assert.equal(firstWarnLevel({ ...ob({ status: 'done', seq_state: 'accepted', alarm_count: 1 }), status: 'done_ok' }), null)
})

test('113 ด่านหน่วยงานของล็อต/ใบขอซื้อต้องส่งช่องไลน์ที่ตารางมีจริง', () => {
  const s = src('src/pages/HeijunkaKanban.jsx')
  assert.doesNotMatch(s, /okToOperate\((lot|g)\?\.line_name/)
  assert.match(s, /okToOperate\(pr\.dest_line/)
  assert.match(src('src/components/PurchaseBulkModal.jsx'), /okToOperate && !\[/)
})
