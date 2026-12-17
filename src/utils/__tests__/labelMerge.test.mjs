// 🔗 รวมป้ายซ้ำ + บันทึกหมวดที่ AI เดา + คำแปลเสริม (16/12) — 📄 docs/modules/ai-assist.md
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { planMerge, planClassifyApply, mergeConfirmText, suggestKeep, chunkIds, MERGE_REGS } from '../labelMerge.js'
import { tr, loadEn, addEnEntries, trMissing, trMissingReset } from '../i18n.js'

const char = (id, characteristic, extra = {}) => ({ id, characteristic, group_name: 'ไฟฟ้า', detail: null, team: 'maintenance', is_active: true, ...extra })

test('ลักษณะปัญหา: แก้ทะเบียน + ใบซ่อมตามค่าเดิมตัวอักษร · แถวซ้ำเป๊ะกับที่เก็บ = ปิดใช้', () => {
  const regRows = [char('k1', 'มอเตอร์ไหม้'), char('d1', 'มอเตอร์ไหม้ '), char('d2', 'มอเตอร์ไหม้ ', { detail: 'ขดลวด' })]
  const orders = [{ id: 'o1', mtn_dept: 'maintenance', problem_characteristic: 'มอเตอร์ไหม้ ' }, { id: 'o2', mtn_dept: 'maintenance', problem_characteristic: 'อื่น' }]
  // ป้ายที่ AI ส่งมาเป็นแบบ trim แล้ว — ค่าในฐานมีช่องว่างท้ายก็ต้องเจอ
  const p = planMerge('mtn_char', 'มอเตอร์ไหม้', ['มอเตอร์ไหม้ '], { regRows, orders })
  // keep กับ merged เหมือนกันหลัง trim ⇒ ไม่มีอะไรให้รวม
  assert.ok(p.blocks.length)
  const p2 = planMerge('mtn_char', 'มอเตอร์ไหม้', ['มอเตอร์เสีย'], { regRows: [...regRows, char('d3', 'มอเตอร์เสีย')], orders: [{ id: 'o3', mtn_dept: 'maintenance', problem_characteristic: 'มอเตอร์เสีย' }] })
  assert.deepEqual(p2.blocks, [])
  assert.equal(p2.counts.orders, 1)
  assert.deepEqual(p2.orderChanges, [{ from: 'มอเตอร์เสีย', ids: ['o3'] }])
  const c = p2.regChanges.find(x => x.id === 'd3')
  assert.equal(c.after.characteristic, 'มอเตอร์ไหม้')
  assert.equal(c.after.is_active, false, 'ซ้ำเป๊ะกับแถวที่เก็บ (detail+team เดียวกัน) ⇒ ปิดใช้')
  assert.equal(c.before.characteristic, 'มอเตอร์เสีย')
})

test('แถว/ใบของทีมที่แก้ไม่ได้ = บล็อกทั้งก้อน (ห้ามรวมครึ่งเดียว)', () => {
  const regRows = [char('k1', 'A'), char('d1', 'B', { team: 'die_maintenance' })]
  const p = planMerge('mtn_char', 'A', ['B'], { regRows, orders: [] }, t => t === 'maintenance')
  assert.ok(p.blocks.some(b => b.includes('die_maintenance')))
  const p2 = planMerge('mtn_group', 'ไฟฟ้า', ['ไฟ'], { regRows: [char('k', 'x'), char('d', 'y', { group_name: 'ไฟ' })],
    orders: [{ id: 'o', mtn_dept: 'jig_maintenance', problem_group: 'ไฟ' }] }, t => t === 'maintenance')
  assert.ok(p2.blocks.some(b => b.includes('jig_maintenance')))
})

test('ไม่พบป้ายที่เก็บในทะเบียน = บล็อก', () => {
  const p = planMerge('mtn_group', 'ไม่มี', ['ไฟ'], { regRows: [char('d', 'y', { group_name: 'ไฟ' })], orders: [] })
  assert.ok(p.blocks.some(b => b.includes('ไม่พบป้าย')))
})

test('ประเภท downtime: ไม่แตะรายการ downtime · เปลี่ยนชื่อ+ปิดใช้ · ย้ายสัญญาณเครื่องตาม process', () => {
  const dt = (id, name_th, extra = {}) => ({ id, name_th, name_en: null, is_active: true, process_type: 'press', category: 'unplanned', ...extra })
  const regRows = [dt('k', 'เครื่องเสีย', { name_en: 'Breakdown' }), dt('d', 'เครื่องพัง', { category: 'planned' })]
  const p = planMerge('dt_type', 'เครื่องเสีย', ['เครื่องพัง'], { regRows, reasonMaps: [{ id: 'm1', downtime_type_id: 'd' }] })
  assert.deepEqual(p.blocks, [])
  assert.deepEqual(p.orderChanges, [], 'ประเภท downtime ไม่มีใบให้แก้')
  assert.deepEqual(p.regChanges[0].after, { name_th: 'เครื่องเสีย', name_en: 'Breakdown', is_active: false })
  assert.deepEqual(p.mapChanges, [{ id: 'm1', from: 'd', to: 'k' }])
  assert.ok(p.warns.some(w => w.includes('category')), 'ค่าตั้งต่างกันต้องเตือน')
  // สัญญาณเครื่องผูกอยู่ แต่ไม่มีแถวที่เก็บใน process เดียวกัน = บล็อก
  const p2 = planMerge('dt_type', 'เครื่องเสีย', ['เครื่องพัง'], { regRows: [dt('k', 'เครื่องเสีย', { process_type: 'weld' }), dt('d', 'เครื่องพัง')], reasonMaps: [{ id: 'm1', downtime_type_id: 'd' }] })
  assert.ok(p2.blocks.some(b => b.includes('ย้ายสัญญาณไม่ได้')))
})

test('ข้อความยืนยันบอกครบ: เก็บอะไร · รวมอะไร · กี่ใบ · แยกทีม', () => {
  const p = planMerge('mtn_char', 'A', ['B'], { regRows: [char('k', 'A'), char('d', 'B')], orders: [{ id: 'o', mtn_dept: 'maintenance', problem_characteristic: 'B' }] })
  const t = mergeConfirmText('ลักษณะปัญหา', 'A', ['B'], p)
  for (const s of ['"A"', '"B"', '1 ใบ', 'maintenance', 'ย้อนกลับได้']) assert.ok(t.includes(s), s)
  const t2 = mergeConfirmText('ลักษณะปัญหา', 'A', ['B'], p, { teamName: k => (k === 'maintenance' ? 'ทีม MTN' : k) })
  assert.ok(t2.includes('ทีม MTN 1 ใบ') && !t2.includes('maintenance'), 'ต้องโชว์ชื่อทีม ไม่ใช่คีย์')
})

test('บันทึกหมวดจาก AI: จัดก้อนตาม (ค่าเดิม→หมวด) · ค่าเดิม null แยกจาก "" · ทีมที่แก้ไม่ได้ข้าม', () => {
  const p = planClassifyApply([
    { id: 1, from: null, to: 'ไฟฟ้า', team: 'maintenance' },
    { id: 2, from: '', to: 'ไฟฟ้า', team: 'maintenance' },
    { id: 3, from: null, to: 'ไฟฟ้า', team: 'maintenance' },
    { id: 4, from: 'อื่นๆ', to: 'ลม', team: 'die_maintenance' },
    { id: 5, from: 'อื่นๆ', to: '', team: 'maintenance' },
  ], t => t === 'maintenance')
  assert.equal(p.count, 3)
  assert.equal(p.locked.length, 1)
  assert.deepEqual(p.orderChanges.find(c => c.from === null).ids, [1, 3])
  assert.deepEqual(p.orderChanges.find(c => c.from === '').ids, [2])
})

test('ทะเบียนที่รวมได้ห้ามใช้คีย์ table: (ด่าน realtime) และ mo_classify ย้อนได้ผ่าน undoMerge', () => {
  assert.ok(MERGE_REGS.mo_classify?.orderCol === 'problem_group')
  const lib = readFileSync(new URL('../../lib/labelMerge.js', import.meta.url), 'utf8')
  assert.ok(/c\.to \?\? keep/.test(lib), 'undoMerge ต้องรู้ปลายทางรายก้อน (mo_classify มีหลายหมวด)')
  // ลำดับเขียน: จดประวัติก่อนแก้อะไร
  const run = lib.slice(lib.indexOf('export async function runMerge'), lib.indexOf('export async function runClassifyApply'))
  assert.ok(run.indexOf("from('label_merge_log').insert") < run.indexOf("from('mtn_orders')"), 'ต้องจด label_merge_log ก่อนแก้ใบซ่อม')
})

test('suggestKeep เลือกตัวที่ใช้มากสุด · chunkIds แบ่งก้อน', () => {
  assert.equal(suggestKeep(['ก', 'ข'], { ข: 3, ก: 1 }), 'ข')
  assert.equal(suggestKeep(['ก', 'ข'], {}), 'ก')
  assert.deepEqual(chunkIds([1, 2, 3], 2), [[1, 2], [3]])
})

test('คำแปลเสริม: เติมเฉพาะคีย์ที่ en.js ไม่มี · en.js ชนะ · คำที่เติมแล้วไม่นับว่าขาด', async () => {
  assert.equal(await loadEn(), true)
  const KEY = 'คำทดสอบที่ไม่มีในพจนานุกรมแน่นอน๑๒๓'
  trMissingReset()
  assert.equal(tr(KEY, 'en'), KEY)
  assert.ok(trMissing().includes(KEY))
  addEnEntries({ [KEY]: 'Test word', 'บันทึก': 'SHOULD NOT WIN' })
  assert.equal(tr(KEY, 'en'), 'Test word')
  assert.equal(tr(`📋 ${KEY}`, 'en'), '📋 Test word')
  assert.notEqual(tr('บันทึก', 'en'), 'SHOULD NOT WIN')
  assert.ok(!trMissing().includes(KEY))
  assert.equal(tr(KEY, 'th'), KEY, 'โหมดไทยไม่แตะ')
})
