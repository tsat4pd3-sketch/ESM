/* ✅ `?fx=chk` — ฉากตรวจประเมินกลาง + ทีมกิจกรรม (26/12) · ชื่อคน/หัวข้อ = ตัวอย่างทั้งหมด
   `&chkrole=manage|audit|owner|none` = มองด้วยสิทธิ์ตามทีม (ค่าตั้งต้น manage) · การเขียนจดไว้ที่ `window.__su` */
const P = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')
export const CHK_FX = P.get('fx') === 'chk'
const Y = new Date().getFullYear()
const A = [['A01', 'HDF'], ['A02', 'SHOP DIE'], ['A03', 'SHOP MTN'], ['A04', 'SHOP JIG'], ['A05', 'WH,DEL'], ['A06', 'RACK'], ['A08', 'QA IQA'], ['A11', 'LINE C,D,E PD1'], ['A14', 'ASSY PD2'], ['A15', 'ASSY PD3'], ['B02', 'HRM'], ['B04', 'PE']]
  .map(([area_code, act_area_name]) => ({ act_area: `ar-${area_code}`, area_code, act_area_name, area_type: area_code[0] === 'A' ? 'factory' : 'office', status: 'Active' }))
/* 26/12 user: Safety = 6 Hazard · Lean = 8 Waste — ชื่อหัวข้อ/ข้อตรวจในนี้ = ตัวอย่าง */
const TOPICS = { act11: [['A ถูกหนีบ ถูกดึง', ['เครื่องจักรมีการ์ดป้องกันครบ', 'ปุ่มหยุดฉุกเฉินใช้งานได้', 'หยุดเครื่องก่อนเอามือเข้าทุกครั้ง']],
  ['B ของหนักทับ', ['ของหนักวางไม่เกินความสูงที่กำหนด', 'สลิงและโซ่มีบันทึกตรวจของเดือนนี้', 'ไม่มีคนอยู่ใต้ของที่ยก', 'พื้นที่ยกของกั้นเขตชัดเจน มองเห็นได้จากทุกทางเดินรอบจุดยก และไม่มีพาเลทหรือชั้นวางบังแนวสายตาของผู้บังคับเครน']],
  ['C รถชน', ['ทางเดินคนแยกจากทางรถยก', 'รถยกหยุดและบีบแตรที่ทางแยก']], ['D ตกจากที่สูง', ['งานสูงเกิน 2 เมตรใช้สายรัดนิรภัย']], ['E ไฟฟ้าดูด', ['ตู้ไฟปิดสนิทและมีป้ายเตือน', 'สายไฟไม่ชำรุด']], ['F ความร้อน ไฟไหม้', ['ถังดับเพลิงอยู่ตามจุดและไม่มีของวางขวาง']]],
act07: [['ของเสีย', ['ของเสียแยกและติดป้าย', 'มีการวิเคราะห์สาเหตุ']], ['ผลิตเกิน', ['ผลิตตามคัมบัง', 'ไม่มีของเกินมาตรฐาน']], ...['รอคอย', 'ใช้คนไม่เต็มความสามารถ', 'ขนย้าย', 'สต็อกเกิน', 'เคลื่อนไหวเกินจำเป็น', 'ขั้นตอนเกินจำเป็น'].map(t => [t, [`ตัวอย่างข้อตรวจเรื่อง ${t}`]])] }
const topics = [], items = []
Object.entries(TOPICS).forEach(([activity, ts]) => ts.forEach(([topic_name, list], t) => {
  const chk_topic = `${activity}-t${t + 1}`; const chk_topic_row = { activity, year: Y }
  topics.push({ chk_topic, activity, year: Y, topic_no: t + 1, topic_name, is_open: true })
  list.forEach((item_name, i) => items.push({ chk_item: `${chk_topic}-i${i + 1}`, chk_topic, chk_topic_row, item_no: i + 1, item_name, score_max: 5, is_open: true }))
}))
const T = (activity, employee_code, role, unit = null, act_area = null, n = employee_code.slice(-1)) => ({ team_key: [activity, Y, employee_code, role, unit || '-', ...(act_area ? [act_area] : [])].join('|'), act_team: `${activity}-${employee_code}-${role}-${act_area || ''}`, activity, year: Y, employee_code, employee_name: `ตัวอย่าง ${n}`, role, unit, act_area, department: null, status: 'Active' })
const U = 'ทีมตรวจประเมิน'
const mo = String(new Date().getMonth() + 1).padStart(2, '0')
const audits = [], scores = [], parts = []
const audit = (n, activity, area, m, d, tp, sc, who) => {
  const chk_audit = `au${n}`; const its = items.filter(i => tp.includes(i.chk_topic)); const s = its.map((i, k) => sc[k % sc.length]); const got = s.reduce((a, b) => a + b, 0); const pct = Math.round(got / its.length / 5 * 10000) / 100
  audits.push({ chk_audit, audit_no: `${activity === 'act11' ? 'SAFETY' : 'LEAN'}-${String(Y).slice(2)}${m}-${String(n).padStart(3, '0')}`, activity, year: Y, act_area: area, topics: tp, audited_on: `${Y}-${m}-${d}`, auditors: who, percent_score: pct, pass_percent: 80, result: pct >= 80 ? 'PASS' : 'NEED_IMPROVE' })
  its.forEach((i, k) => scores.push({ chk_audit, chk_item: i.chk_item, chk_topic: i.chk_topic, item_no: i.item_no, item_name: i.item_name, score_max: 5, score: s[k] }))
  tp.forEach(t => { const r = its.map((i, k) => [i, s[k]]).filter(([i]) => i.chk_topic === t); parts.push({ activity, year: Y, audited_on: `${Y}-${m}-${d}`, act_area: area, chk_audit, chk_topic: t, topic_name: topics.find(x => x.chk_topic === t).topic_name, score: r.reduce((a, [, v]) => a + v, 0), score_max: r.length * 5 }) })
}
const w1 = [{ code: '1000002', name: 'ตัวอย่าง 2' }], w2 = [{ code: '1000003', name: 'ตัวอย่าง 3' }]
audit(1, 'act11', 'ar-A01', mo, '03', ['act11-t1', 'act11-t2'], [5, 4, 5, 4], w1); audit(2, 'act11', 'ar-A02', mo, '05', ['act11-t1'], [5, 2, 3], w2)
audit(3, 'act11', 'ar-A04', mo, '08', ['act11-t1', 'act11-t3'], [5, 5, 4], w1); audit(4, 'act11', 'ar-A08', mo, '10', ['act11-t2'], [4, 5], w2)
if (mo !== '01') ['09', '10', '11'].filter(m => m < mo).forEach((m, i) => { audit(10 + i, 'act11', 'ar-A03', m, '12', ['act11-t1', 'act11-t2'], [3 + (i % 2), 4, 5 - (i % 2)], w1); audit(20 + i, 'act11', 'ar-B02', m, '14', ['act11-t3'], [4, 3 + i % 3], w2) })
const px = (c, t) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="${c}"/><text x="160" y="96" text-anchor="middle" font-size="20" fill="#333">${t}</text></svg>`)
const day = (n) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10)
const iss = (n, au, item, area, score, description, due, status, o = {}) => ({ chk_issue: `is${n}`, issue_no: `SAFETY-${String(Y).slice(2)}${mo}-00${au}-1.${n}`, chk_audit: `au${au}`, chk_item: item, activity: 'act11', year: Y, act_area: area, item_name: items.find(i => i.chk_item === item).item_name, score, description, photo_before: px('#e9d5d5', 'รูปปัญหา (ตัวอย่าง)'), owners: [{ code: '1000005', name: 'ตัวอย่าง 5' }], due_date: due, status, action_description: null, photo_after: null, action_date: null, verify_note: null, verified_at: null, ...o })
const MON = (n) => { const d = new Date(Date.now() + 7 * 3600e3); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + n * 7); return d.toISOString().slice(0, 10) }
export const CHK_ROWS = {
  act_activity: [['act01', '100P'], ['act02', '5S'], ['act03', 'Smart Factory'], ['act04', 'KYT'], ['act05', 'Kaizen'], ['act06', 'QCC'], ['act07', 'Lean'], ['act08', 'CFO'], ['act09', 'CFP'], ['act10', 'Energy'], ['act11', 'Safety'], ['act90', 'แผน-สโตร์']].map(([code, name], i) => ({ code, name, sort_order: i + 1, is_active: true })),
  employees: Array.from({ length: 12 }, (_, i) => ({ id: i + 1, employee_id_code: String(1000001 + i), name: `ตัวอย่าง ${i + 1}`, is_active: true, staff_kind: 'production' })),
  act02_area: A, chk_topic: topics, chk_item: items, chk_audit: audits, chk_score: scores, chk_audit_topic: parts,
  chk_config: ['act07', 'act11'].flatMap(activity => [{ activity, year: Y, pass_percent: 80, issue_score: 3, due_days: 14 }, { activity, year: Y - 1, pass_percent: 75, issue_score: 3, due_days: 14 }]),
  act_strategy: ['act07', 'act11'].map(activity => ({ activity, year: Y, url: 'about:blank', file_path: 'x.pdf', file_name: 'กลยุทธ์ (ตัวอย่าง).pdf', pages: 3, updated_at: `${Y}-01-05T03:00:00Z`, updated_by_name: 'ตัวอย่าง 1' })),
  chk_issue: [iss(2, 2, 'act11-t1-i2', 'ar-A02', 2, 'แว่นตานิรภัยเลนส์เป็นรอย 2 อัน และถุงมือกันบาดขาดที่ปลายนิ้วเกือบทุกคู่ในตู้เบิกของพื้นที่', day(-2), 'OPEN'),
    iss(3, 2, 'act11-t1-i3', 'ar-A02', 3, 'ป้าย PPE หน้าเครื่องกลึงซีดจนอ่านไม่ออก', day(9), 'WAIT_VERIFY', { action_description: 'เปลี่ยนป้ายใหม่ ขนาด A3 ติดหน้าเครื่อง', photo_after: px('#d5e9da', 'รูปหลังแก้ (ตัวอย่าง)'), action_date: day(-1), action_by_name: 'ตัวอย่าง 5' })],
  act_team: [...['act07', 'act11'].flatMap(a => [T(a, '1000001', 'chairman'), T(a, '1000004', 'admin'), T(a, '1000002', 'chairman', U), T(a, '1000002', 'auditor', U), T(a, '1000003', 'auditor', U), T(a, '1000005', 'owner', U, 'ar-A02'), T(a, '1000006', 'owner', U, 'ar-A03')]), T('act06', '1000004', 'vice')],
  act02_team: [T('act02', '1000005', 'owner', 'audit', 'ar-A02'), T('act02', '1000001', 'vice'), T('act02', '1000007', 'auditor', 'audit')], act03_team: [T('act03', '1000008', 'member', 'oee')], act08_team: [T('act08', '1000004', 'admin')],
}
/* 🛡️ KYT ใน Safety (26/12) — ทีม 3 ทีม · ส่งบางเดือน (ตัวอย่างทั้งหมด) */
const G = [['Production 1', 'Line A', 'ทีมปลอดภัย A'], ['Production 1', 'Line B', 'ทีมระวังภัย B'], ['Maintenance', 'MTN', 'ทีมช่าง']].map(([section, department, name], i) => ({ id: i + 1, year: Y, section, department, name, sort_no: i + 1, status: 'Active', remark: '', updated_at: `${Y}-01-05T03:00:00Z`, updated_by_name: 'ตัวอย่าง 1' }))
CHK_ROWS.act04_group = G
CHK_ROWS.act04_member = G.flatMap(g => [1, 2, 3].map(n => ({ id: g.id * 10 + n, group_id: g.id, employee_code: String(1000000 + g.id * 3 + n - 3), employee_name: `ตัวอย่าง ${g.id * 3 + n - 3}`, role: n === 1 ? 'leader' : 'member' })))
CHK_ROWS.act04_kyt = G.flatMap(g => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter(m => (m + g.id) % 4 && m <= Number(mo)).map(m => ({ id: g.id * 100 + m, group_id: g.id, year: Y, month: m, kyt_date: `${Y}-${String(m).padStart(2, '0')}-10`, attendees: [{ code: '1000001', name: 'ตัวอย่าง 1' }], photo_path: null, r1_problem: 'มือเข้าใกล้จุดหนีบตอนหยิบชิ้นงาน', r2_fix: 'ใช้คีมหยิบชิ้นงานแทนมือ', r3_keyword: 'หยุด ดู แล้วค่อยหยิบ', video_path: null, video_bytes: null, remark: '', created_by: null, updated_at: `${Y}-01-10T03:00:00Z`, updated_by_name: 'ตัวอย่าง 1' })))
const R = P.get('chkrole') || 'manage'
const RPC = { chk_rights: () => ({ code: { manage: '1000001', audit: '1000002', owner: '1000005' }[R] || null, manage: R === 'manage', audit: R === 'manage' || R === 'audit', owner_areas: R === 'owner' ? ['ar-A02'] : [] }), chk_save_audit: () => ({ audit_no: 'ตัวอย่าง-001' }), chk_copy_year: () => ({ topics: 3, items: 9 }) }
export const chkRpc = (name, args) => { if (name !== 'chk_rights') (window.__su ||= []).push({ rpc: name, args }); return Promise.resolve({ data: RPC[name]?.() ?? {}, error: null }) }
/* 📅 แผนงาน 5S แยกทีม (26/12) — ใช้ตรวจสิทธิ์หัวหน้าทีมย่อย (?appoint=act02:lead=standard) */
const T5 = [['standard', 'ด้านมาตรฐาน', 'ทบทวนมาตรฐานพื้นที่'], ['pr', 'ด้านประชาสัมพันธ์', 'บอร์ดประกาศผลคะแนน']].flatMap(([unit, title, kid], i) => {
  const row = (o) => ({ act_task: `t5-${unit}-${o.parent_id ? 1 : 0}`, activity: 'act02', year: Y, parent_id: null, unit: null, owner_code: null, owner_name: 'ตัวอย่าง 1', start_date: `${Y}-0${3 + i}-02`, end_date: `${Y}-1${i}-30`, progress: 60, done_on: null, note: null, ...o })
  return [row({ title, unit, sort_no: i + 1 }), row({ title: kid, parent_id: `t5-${unit}-0`, sort_no: 1, owner_code: unit === 'pr' ? '1000002' : null })]
})
/* 📝 อัพเดทแผนงานเป็นช่วงเวลา (26/12) */
CHK_ROWS.act_task_update = [
  { act_task_update: 'u1', activity: 'act02', year: Y, act_task: 't5-standard-1', on_date: `${Y}-06-03`, progress: 30, detail: 'ทบทวนมาตรฐานพื้นที่ผลิตแล้ว 4 จาก 12 พื้นที่', photos: [px('#d5e9da', 'รูปตัวอย่าง 1')], created_at: `${Y}-06-03T03:00:00Z`, created_by_name: 'ตัวอย่าง 1' },
  { act_task_update: 'u2', activity: 'act02', year: Y, act_task: 't5-standard-1', on_date: `${Y}-09-10`, progress: 60, detail: 'ครบ 8 พื้นที่ เหลือคลังสินค้าและสำนักงาน รออนุมัติป้ายแบบใหม่', photos: [px('#d8e4f3', 'รูปตัวอย่าง 2'), px('#f3ead2', 'รูปตัวอย่าง 3')], created_at: `${Y}-09-10T03:00:00Z`, created_by_name: 'ตัวอย่าง 2' },
]
/* 27/12 รวมแผนเป็น act_task ตารางเดียว: แผน 5S + โครงการ Smart Factory + แผนงาน/แผนตรวจ Lean·Safety */
const TK = (activity, id, title, a, b, progress, o = {}) => ({ act_task: `${activity}-${id}`, activity, year: Y, parent_id: null, unit: null, sort_no: 1, title, start_date: a && `${Y}-${a}`, end_date: b && `${Y}-${b}`, progress, done_on: progress >= 100 ? `${Y}-${b}` : null, owner_code: null, owner_name: null, note: null, ...o })
const WK = P.get('noplan') ? [] : ['act07', 'act11'].flatMap(activity => { const n = TOPICS[activity].length; return [-7, -6, -5, -4, -3, -2, -1, 0].map((w, i) => ({ act_task: `wk-${activity}-${i}`, activity, year: Y, week_start: MON(w), chk_topic: `${activity}-t${((i + 3) % n) + 1}` })) })
CHK_ROWS.act_task = [...T5, ...WK, ...['act07', 'act11'].flatMap(a => [TK(a, 'h1', 'อบรมและสื่อสาร', null, null, 0), TK(a, 'k1', 'อบรมพนักงานใหม่', '01-12', '02-20', 100, { parent_id: `${a}-h1`, owner_name: 'ตัวอย่าง 4' }), TK(a, 'k2', 'ปรับปรุงจุดเสี่ยง', '06-01', '12-28', 70, { parent_id: `${a}-h1`, sort_no: 2, owner_name: 'ตัวอย่าง 5' })]),
  TK('act03', 'h1', 'ติดตั้ง Smart OEE', '02-01', '06-30', 100, { unit: 'oee' }), TK('act03', 'h2', 'ขยายไลน์ที่ 2', '07-01', '12-20', 60, { unit: 'oee', sort_no: 2 })]
CHK_ROWS.act02_setting = [['pass_self', 'factory', 85], ['pass_self', 'office', 90], ['pass_committee', 'factory', 85], ['pass_committee', 'office', 90]].map(([k, p, v]) => ({ setting_key: `${k}:${Y}:${p}`, setting_value: String(v) }))
