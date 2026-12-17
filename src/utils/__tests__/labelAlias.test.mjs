import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aliasMap, canonLabel, planAliases, dropResolvedGroups } from '../labelAlias.js'

test('aliasMap: ไล่ต่อทอด · ข้ามแถวยกเลิก · วนกลับ = ไม่จับคู่ · ตัดช่องว่าง', () => {
  const m = aliasMap([
    { alias: ' โลเคเตอร์ ชำรุด ', main: 'โลเคเตอร์/พินกำหนดตำแหน่ง ชำรุด' },
    { alias: 'พินชำรุด', main: 'โลเคเตอร์ ชำรุด' },
    { alias: 'ก', main: 'ข' }, { alias: 'ข', main: 'ก' },
    { alias: 'ลมรั่ว', main: 'ระบบลม', removed_at: '2026-12-17' },
    { alias: 'ซ้ำ', main: 'ซ้ำ' }, null,
  ])
  assert.equal(m.get('โลเคเตอร์ ชำรุด'), 'โลเคเตอร์/พินกำหนดตำแหน่ง ชำรุด')
  assert.equal(m.get('พินชำรุด'), 'โลเคเตอร์/พินกำหนดตำแหน่ง ชำรุด')
  assert.equal(m.has('ก'), false); assert.equal(m.has('ลมรั่ว'), false); assert.equal(m.has('ซ้ำ'), false)
})

test('canonLabel: ไม่มีคู่ = ชื่อเดิม · ว่าง = ว่าง · ไม่มี map ก็ใช้ได้', () => {
  const m = aliasMap([{ alias: 'BALANCE AIR PRESSURE LOW', main: 'แรงดันลมต่ำ' }])
  assert.equal(canonLabel(m, 'BALANCE AIR PRESSURE LOW '), 'แรงดันลมต่ำ')
  assert.equal(canonLabel(m, 'อื่นๆ'), 'อื่นๆ')
  assert.equal(canonLabel(m, null), '')
  assert.equal(canonLabel(null, ' x '), 'x')
})

test('planAliases: ชื่อหลัก = ปลายทางของป้ายที่เก็บ · ข้ามที่นับรวมแล้ว · กันวนกลับ', () => {
  const m = aliasMap([{ alias: 'B', main: 'A' }])
  assert.deepEqual(planAliases('B', ['C', 'B', 'A', 'C'], m), { main: 'A', add: ['C'], skip: [{ label: 'A', why: 'เป็นชื่อหลักอยู่แล้ว' }] })
  assert.deepEqual(planAliases('A', ['B'], m).skip, [{ label: 'B', why: 'นับรวมกันอยู่แล้ว' }])
  assert.deepEqual(planAliases('X', ['B'], m).add, ['B'])   // B เคยชี้ A → ย้ายมาชี้ X (lib ยกเลิกแถวเก่า)
})

test('dropResolvedGroups: กลุ่มที่นับรวมกันหมดแล้วไม่ต้องโชว์', () => {
  const m = aliasMap([{ alias: 'B', main: 'A' }])
  const g = dropResolvedGroups([{ labels: ['A', 'B'] }, { labels: ['A', 'B', 'C'] }, { labels: ['D', 'E'] }], m)
  assert.deepEqual(g.map(x => x.labels), [['A', 'B', 'C'], ['D', 'E']])
  assert.deepEqual(dropResolvedGroups(null, m), [])
})
