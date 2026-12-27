import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  AI_TASKS, asList, classifyBatches, mergeClassify, translateQueue, enLines, duplicateInput, fillEmptyWhys, aiErrorText,
  isBroadLabel, splitBroadGroups,
} from '../aiAssist.js'

const EDGE = readFileSync(new URL('../../../supabase/functions/ai-assist/index.ts', import.meta.url), 'utf8')

test('ชื่องานฝั่งจอ = ฝั่ง edge (เพิ่มงานต้องแก้ 2 ที่)', () => {
  const m = EDGE.match(/const TASKS = \[([^\]]+)\]/)
  assert.ok(m, 'หา TASKS ใน edge ไม่เจอ')
  const edge = m[1].match(/'([a-z0-9_]+)'/g).map(s => s.slice(1, -1))
  assert.deepEqual(edge, AI_TASKS)
  for (const t of AI_TASKS) assert.ok(EDGE.includes(`  ${t}: {`), `edge ไม่มี spec ของ ${t}`)
})

test('edge: ตรวจสิทธิ์ผ่าน can_ai_assist + ไม่อ่าน/เขียน DB', () => {
  assert.match(EDGE, /rpc\/can_ai_assist`/)
  assert.doesNotMatch(EDGE, /\.from\(|rest\/v1\/(?!rpc\/can_ai_assist)/)
})

test('classifyBatches: ข้ามแถวไม่มีข้อความ · แบ่งชุด', () => {
  const rows = Array.from({ length: 45 }, (_, i) => ({ id: i, t: i === 3 ? ' ' : `อาการ ${i}` }))
  const { batches, skipped } = classifyBatches(rows, { textOf: r => r.t })
  assert.equal(skipped, 1)
  assert.deepEqual(batches.map(b => b.length), [40, 4])
  assert.equal(batches[0][0].id, '0')
})

test('mergeClassify: ต่ำกว่าเกณฑ์/ไม่มีหมวด = ไม่แน่ใจ (ไม่โชว์)', () => {
  const { map, unsure } = mergeClassify([
    { id: '1', category: 'ไฟฟ้า', confidence: 0.9 },
    { id: '2', category: 'ลม', confidence: 0.3 },
    { id: '3', category: null, confidence: 0.9 },
  ])
  assert.deepEqual([...map.keys()], ['1'])
  assert.equal(unsure, 2)
})

test('translateQueue: เฉพาะที่มีอักษรไทย ไม่ซ้ำ', () => {
  assert.deepEqual(translateQueue(['บันทึก', 'บันทึก', 'OK', '', null, 'ลบ']), ['บันทึก', 'ลบ'])
})

test("enLines: escape ' และ \\", () => {
  assert.equal(enLines([{ th: "ป้าย 'ก'", en: "Tag 'A' \\" }]), "  'ป้าย \\'ก\\'': 'Tag \\'A\\' \\\\',")
  assert.equal(enLines([{ th: 'ก', en: '' }]), '')
})

test('duplicateInput: ตัดซ้ำ/ว่าง', () => {
  assert.deepEqual(duplicateInput([' ลม ', 'ลม', '', 'ไฟ']), ['ไฟ', 'ลม'])
})

test('fillEmptyWhys: ห้ามทับช่องที่คนเขียนแล้ว', () => {
  assert.deepEqual(fillEmptyWhys(['คนเขียน', '', ''], ['a1', 'a2', 'a3']), ['คนเขียน', 'a2', 'a3'])
  assert.deepEqual(fillEmptyWhys([], ['a1', 'a2']), ['a1', 'a2'])
})

test('ผลผิดรูปจาก AI ต้องไม่ทำให้พัง (16/12)', () => {
  assert.deepEqual(asList({ results: [] }), [])
  assert.deepEqual(asList(null), [])
  assert.equal(mergeClassify({ results: [] }).map.size, 0)
  assert.equal(enLines({ x: 1 }), '')
})

test('aiErrorText: แปลข้อความที่พบบ่อย', () => {
  assert.match(aiErrorText('ยังไม่ได้ตั้งค่า GEMINI_API_KEY'), /คีย์ AI/)
  assert.match(aiErrorText('ไม่มีสิทธิ์ใช้ผู้ช่วย AI (ai:assist)'), /สิทธิ์/)
  assert.match(aiErrorText(''), /ใช้ไม่ได้/)
})

test('isBroadLabel: คำกว้าง (มีปัญหา/อื่นๆ/ไม่ระบุ/ผิดปกติลอยๆ) vs อาการที่ระบุชัด', () => {
  for (const l of ['ระบบ Hydraulic มีปัญหา', 'ระบบลมมีปัญหา', 'ราง Conveyor มีปํญหา', 'หัว Mendel มัปัญหา', 'อื่นๆ', 'Alarm อื่นๆ โปรดระบุ',
    'เครื่องแจ้งเตือน Alarm (ไม่ระบุสาเหตุ)', 'ระบบหล่อลื่น ผิดปกติ', 'เกียร์ / ชุดส่งกำลัง ทำงานผิดปกติ']) assert.ok(isBroadLabel(l), l)
  for (const l of ['ระบบ Hydraulic รั่วซึม', 'ระบบหล่อลื่น ไม่จ่าย/รั่ว', 'ความร้อนสูงผิดปกติ', 'ปั๊มเสียงดัง / สั่นผิดปกติ',
    'แก้ไขปัญหาคุณภาพ', 'BALANCE AIR PRESSURE LOW', '', null]) assert.ok(!isBroadLabel(l), String(l))
})

test('splitBroadGroups: กลุ่มที่ปนป้ายกว้างกับป้ายชัด → ตัดป้ายกว้างออกไปอีกรายการ (เคสจากจอจริง 17/12)', () => {
  const { groups, broad } = splitBroadGroups([
    { labels: ['แรงดันลมต่ำว่าที่กำหนด [ Air Pressure Low ]', 'BALANCE AIR PRESSURE LOW'], reason: 'ลมต่ำ' },
    { labels: ['ระบบหล่อลื่น ผิดปกติ', 'ระบบหล่อลื่น ไม่จ่าย/รั่ว'] },
    { labels: ['ระบบ Hydraulic มีปัญหา', 'ระบบ Hydraulic รั่วซึม'] },
    { labels: ['โลเคเตอร์ ชำรุด', 'โลเคเตอร์/พินกำหนดตำแหน่ง ชำรุด'] },
  ])
  assert.deepEqual(groups.map(g => g.labels[0]), ['แรงดันลมต่ำว่าที่กำหนด [ Air Pressure Low ]', 'โลเคเตอร์ ชำรุด'])
  assert.equal(groups[0].reason, 'ลมต่ำ')
  assert.deepEqual(broad, [
    { label: 'ระบบ Hydraulic มีปัญหา', near: ['ระบบ Hydraulic รั่วซึม'] },
    { label: 'ระบบหล่อลื่น ผิดปกติ', near: ['ระบบหล่อลื่น ไม่จ่าย/รั่ว'] },
  ].sort((a, b) => a.label.localeCompare(b.label, 'th')))
})

test('splitBroadGroups: เหลือป้ายชัด ≥2 = คงกลุ่ม · กว้างล้วน = คงไว้ · ป้ายกว้างเดียวกันหลายกลุ่ม = รวม near', () => {
  const { groups, broad } = splitBroadGroups([
    { labels: ['ระบบลมมีปัญหา', 'ลมรั่ว', 'กระบอกลม ชำรุด'] },
    { labels: ['ระบบลมมีปัญหา', 'ระบบน้ำ / ลม / ไฟ มีปัญหา'] },
    { labels: ['ระบบลมมีปัญหา', 'CLUTCH AIR PRESSURE LOW'] },
  ])
  assert.deepEqual(groups.map(g => g.labels), [['ลมรั่ว', 'กระบอกลม ชำรุด'], ['ระบบลมมีปัญหา', 'ระบบน้ำ / ลม / ไฟ มีปัญหา']])
  assert.deepEqual(broad, [{ label: 'ระบบลมมีปัญหา', near: ['ลมรั่ว', 'กระบอกลม ชำรุด', 'CLUTCH AIR PRESSURE LOW'] }])
  assert.deepEqual(splitBroadGroups(null), { groups: [], broad: [] })
})
