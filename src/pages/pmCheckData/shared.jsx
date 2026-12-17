/* 📦 ของกลางของหน้า /pm-check (แยกจาก `src/pages/PMCheckData.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ตัวช่วยที่ใช้มากกว่า 1 ไฟล์ — ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ */
import { supabaseDR } from '../../supabaseClient';
import { STATUS_COLOR, getSpcStatus } from '../../lib/spc';
import { isAmTeam } from '../../utils/pmTeams';
import { inspLink } from '../../utils/inspLink';
import NoticeBar from '../../components/NoticeBar';
import { dateLocale, tr } from '../../utils/i18n';
import { getWorkDate } from '../../utils/workDate';
import { AM_FREQ_META } from '../../utils/amCheckFreq';
import { tint } from '../../utils/statusTone';
import { isSafetyDevice, SAFETY_DEVICE_LABEL, SAFETY_DEVICE_HINT } from '../../utils/safetyDevice';
import { cpReadingsAvg, cpReadingsFilled, isXyCp } from '../../utils/cpReadings';   // 📏 ช่อง ①②③ / X,Y (15/12)
import Icon from '../../components/Icon';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)

/* 🔩 จุดชิมของ fixture บนใบตรวจ PM (2026-09-08 · คำสั่ง user "shim record กับการตรวจใช้กลไกเดียวกัน")
   ข้อมูลแยกตาราง (fixture_points/fixture_shim_events) แต่ "รูป + หมุด" ชุดเดียวกับจุดตรวจ PM:
   หมุดม่วงบนรูปเดียวกัน + แถวกรอก "ค่าชิมรวมที่วัดได้" ท้ายใบ · บันทึกผ่าน recordShimEvent ผูก inspection_id
   ไม่บังคับกรอก (จุดชิมมีความถี่ของตัวเอง — กฎเหล็ก 1 ของโมดูล fixture) · ไม่นับใน isFormReady */
export const SHIM_PIN_COLOR = 'var(--blue)'

export function getPublicUrl(path) {
  if (!path) return null
  return supabaseDR.storage.from('jig-images').getPublicUrl(path).data.publicUrl
}
export function fmt(v, digits = 3) {
  if (v === null || v === undefined || v === '') return '—'
  return Number(v).toFixed(digits).replace(/\.?0+$/, '')
}
export function formatDate(iso) {
  return new Date(iso).toLocaleString(dateLocale(), { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
export function computeAvg(v1, v2, v3) {
  if (v1 === '' || v2 === '' || v3 === '' || v1 == null || v2 == null || v3 == null) return null
  const a = Number(v1), b = Number(v2), c = Number(v3)
  if (isNaN(a) || isNaN(b) || isNaN(c)) return null
  return (a + b + c) / 3
}

export const S = {
  /* ⚠️ ห้ามใส่ `overflow` ให้ `main`/`body` (2026-09-02 · user ทัก "ยิ่งหัวข้อเยอะ ข้อหลังๆ มองไม่เห็นรูป")
     หน้านี้ถูก embed ใน `PmHub` ซึ่งไม่ได้กำหนดความสูง → `height:100%` ตกเป็น `auto`
     ⇒ `main{overflow:hidden}` + `body{overflowY:auto}` กลายเป็น **scroll container ที่ไม่มีวันเลื่อน**
       (เนื้อหาสูงเท่าไหร่กล่องก็สูงตาม) แต่มันยัง "ขัง" `position:sticky` ของรูปเครื่องไว้ข้างใน
       → เอกสารเลื่อน รูปเลื่อนตามหายไป **sticky ไม่เคยทำงานเลยสักครั้ง**
     ตอนนี้ปล่อยให้ document เป็นตัวเลื่อน → sticky เกาะ viewport จริง
     (flex child ล้นแนวนอนใช้ `minWidth:0` แก้ ไม่ใช่ `overflow:hidden` ซึ่งเป็นตัวขัง sticky)
     🔴 2026-09-08: แก้ตรงนี้แล้ว "ยังหาย" อยู่ดี (วิดีโอ user) — ต้นเหตุชั้นบนกว่า: `<main>` ใน App.jsx
     มี overflowY:auto ขัง sticky ไว้อีกชั้น (ทุกหน้า) → แก้ที่ App.jsx เป็น overflowX:'clip' แล้ว
     ห้ามคิดว่า sticky ในหน้านี้ทำงานเพราะโค้ดหน้านี้อย่างเดียว */
  page: { display: 'flex', minHeight: '100%', background: 'var(--bg)' },
  // จอกว้าง: ลิสต์เครื่องเกาะจอ + เลื่อนในตัวเอง (เดิมยาวตามหน้า เลื่อนเช็คข้อล่างๆ แล้วลิสต์หายไปทั้งแถบ)
  sidebar: { width: 280, borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'sticky', top: 0, alignSelf: 'flex-start', height: '100vh' },
  sidebarHead: { padding: '16px 16px 10px' },
  deptBar: { display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 16px 12px' },
  deptBtn: (active, color) => ({
    padding: '5px 10px', borderRadius: 16, fontSize: 11, fontWeight: 700, cursor: 'pointer',
    border: `1.5px solid ${active ? color : 'var(--border2)'}`,
    background: active ? `${tint(color, 'dim')}` : 'var(--bg3)', color: active ? color : 'var(--muted)',
  }),
  jigList: { flex: 1, overflowY: 'auto', padding: '0 10px 10px' },
  jigItem: (active, color) => ({
    padding: '10px 12px', borderRadius: 8, marginBottom: 6, cursor: 'pointer',
    border: `1.5px solid ${active ? color : 'var(--border)'}`,
    background: active ? `${tint(color, 'dim')}` : 'var(--card)',
  }),
  main: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' },
  header: { padding: '14px 52px 14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12 },
  tabBar: { display: 'flex', gap: 4, padding: 4, borderRadius: 8, background: 'var(--bg3)', border: '1px solid var(--border)' },
  tabBtn: (active) => ({
    padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: 'none',
    background: active ? 'var(--card)' : 'transparent', color: active ? 'var(--text)' : 'var(--muted)',
  }),
  body: { flex: 1, minWidth: 0, padding: 20 },
  cpRow: (status) => ({
    display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 12px', borderRadius: 8,
    border: `1px solid ${status ? STATUS_COLOR[status].border : 'var(--border)'}`,
    background: status ? STATUS_COLOR[status].bg : 'var(--card)', marginBottom: 8,
  }),
  input: { width: 70, textAlign: 'center', fontFamily: 'monospace' },
  navBtn: (off) => ({ padding: '6px 14px', borderRadius: 999, fontSize: 12, fontWeight: 700,
    cursor: off ? 'not-allowed' : 'pointer', opacity: off ? 0.45 : 1,
    border: '1px solid var(--border2)', background: 'var(--bg3)', color: 'var(--text2)' }),
  saveBtn: {
    width: '100%', padding: '12px 0', borderRadius: 10, fontSize: 14, fontWeight: 700,
    background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', cursor: 'pointer', marginTop: 12,
  },
}

// ค่าวัดเครื่องจักร (type 'measure') — อ่านค่าเดียวเทียบเกณฑ์ lsl(ต่ำสุด)/usl(สูงสุด) → pass/fail
// คืน 'pass' | 'fail' | null (ยังไม่กรอก) — comparator derive จากช่องที่ตั้ง (lsl only=≥, usl only=≤, ทั้งคู่=ช่วง)
export function measureStatus(val, cp) {
  if (val === '' || val == null) return null
  const v = Number(val); if (isNaN(v)) return null
  if (cp.lsl != null && v < cp.lsl) return 'fail'
  if (cp.usl != null && v > cp.usl) return 'fail'
  return 'pass'
}
export function measureStdText(cp) {
  const lo = cp.lsl != null, hi = cp.usl != null
  if (lo && hi) return `${fmt(cp.lsl)}–${fmt(cp.usl)}${cp.unit ? ' ' + cp.unit : ''}`
  if (lo) return `≥ ${fmt(cp.lsl)}${cp.unit ? ' ' + cp.unit : ''}`
  if (hi) return `≤ ${fmt(cp.usl)}${cp.unit ? ' ' + cp.unit : ''}`
  return '—'
}

// ─── History Detail Modal ─────────────────────────────────────────────────────
/* ═══ ของกลางของการบันทึกใบตรวจ (23/11 · ยกออกจาก handleSave ให้ "ใบรวมสถานี AM" ใช้สูตรเดียวกัน) ═══
   🔴 ห้ามแตกสูตรชุดที่ 2 ในใบสถานี — ใบเดี่ยวกับใบรวมต้องตัดสิน/เขียนแถวเหมือนกันเป๊ะ */
/** ข้อนี้กรอกครบหรือยัง (เกณฑ์เดียวกับปุ่มบันทึก + แถบความคืบหน้า) */
/** ตัวอักษรบนปุ่มบันทึกสีเหลือง (ยังไม่ครบ) — ใช้ร่วมใบเดี่ยว/ใบสถานี */
export const SAVE_WARN_INK = '#1a1a1a'
export function cpFilledOf(cp, r) {
  if (cp.type === 'variable') return cpReadingsFilled(cp, r)   // 📏 XY = 2 ช่อง (utils/cpReadings.js)
  if (cp.type === 'measure') return r?.mval !== '' && r?.mval != null
  return !!r?.attr
}
/** ผลรวมของใบ: 'fail' (มี NG) · 'pending' (ไม่ครบ) · 'pass' */
export function overallOf(checkpoints, results) {
  let hasFail = false, hasEmpty = false
  for (const cp of checkpoints) {
    const r = results[cp.id]
    if (!r) { hasEmpty = true; continue }
    if (cp.type === 'variable') {
      if (!cpReadingsFilled(cp, r)) { hasEmpty = true; continue }
      if (getSpcStatus(cpReadingsAvg(cp, r), cp) === 'fail') hasFail = true
    } else if (cp.type === 'measure') {
      const st = measureStatus(r.mval, cp)
      if (st == null) { hasEmpty = true; continue }
      if (st === 'fail') hasFail = true
    } else {
      if (!r.attr) { hasEmpty = true; continue }
      if (r.attr === 'ng') hasFail = true
    }
  }
  if (hasFail) return 'fail'
  if (hasEmpty) return 'pending'
  return 'pass'
}
/** แถว inspection_results ของใบ · carryTextOf(cpId) = เหตุผลเดิมที่ยกมา (กดยืนยันแล้ว) */
export function buildResultRows(inspectionId, checkpoints, results, carryTextOf = () => '') {
  return checkpoints.map(cp => {
    const r = results[cp.id] ?? {}
    if (cp.type === 'variable') {
      const v1 = r.v1 !== '' ? Number(r.v1) : null
      const v2 = r.v2 !== '' ? Number(r.v2) : null
      // 📏 ข้อ XY ไม่มีช่อง 3 — ห้ามเก็บค่าค้าง (จุดคำนวณเติม v3 ให้) ไม่งั้น SPC นับ 3 ค่า
      const v3 = !isXyCp(cp) && r.v3 !== '' && r.v3 != null ? Number(r.v3) : null
      const avg = cpReadingsAvg(cp, r)
      return { inspection_id: inspectionId, checkpoint_id: cp.id, value_1: v1, value_2: v2, value_3: v3, avg_value: avg, value_numeric: avg, status: getSpcStatus(avg, cp) ?? (avg != null ? 'pass' : null) }
    }
    if (cp.type === 'measure') {
      const mv = r.mval !== '' && r.mval != null ? Number(r.mval) : null
      return { inspection_id: inspectionId, checkpoint_id: cp.id, value_1: mv, value_numeric: mv, status: measureStatus(r.mval, cp) }
    }
    /* 🚩 เหตุผลที่ NG ลง `action_text` · ยกของเก่ามาแล้วกดยืนยัน = เก็บข้อความเดิมลงไปจริง */
    const ngText = r.attr === 'ng'
      ? (String(r.reason || '').trim() || (r.reasonAccepted ? (carryTextOf(cp.id) || '') : ''))
      : null
    return { inspection_id: inspectionId, checkpoint_id: cp.id, value_attribute: r.attr || null, action_text: ngText || null, status: r.attr === 'ng' ? 'fail' : r.attr === 'ok' ? 'pass' : null }
  })
}
/** ชื่อจุดที่ไม่ผ่าน (ใช้เปิดใบซ่อม/แจ้งเตือน) */
export function ngTopicsOf(checkpoints, results) {
  return checkpoints.filter(cp => {
    const r = results[cp.id]
    if (!r) return false
    return cp.type === 'variable' ? getSpcStatus(cpReadingsAvg(cp, r), cp) === 'fail'
      : cp.type === 'measure' ? measureStatus(r.mval, cp) === 'fail' : r.attr === 'ng'
  }).map(cp => cp.name)
}

/** ⭐ แผน PM "วิ่งตามผลตรวจ" (2026-08-17) — ตรวจครบ (pass/fail) = ทำจริงแล้ว ⇒ stamp last_done_at + เลื่อน next_due_date
 *  run_day ข้าม (trigger pm_refresh_plan ดูแล · 08/10) · วันนี้ stamp แล้วข้าม · วันที่ = วันทำงาน (getWorkDate)
 *  @returns {Promise<string|null>} ข้อความผิด (best-effort — ผู้เรียกต้องบอกบนจอ ห้ามเงียบ) */
export async function stampPlansAfterCheck(checklistId) {
  try {
    const { data: plans, error: pErr } = await supabaseDR.from('pm_plans')
      .select('id, plan_type, interval_days, last_done_at, cycle_basis').eq('checklist_id', checklistId).eq('is_active', true)
    if (pErr) throw pErr
    const done = getWorkDate()
    for (const pl of (plans || [])) {
      if (pl.cycle_basis === 'run_day') continue
      if (pl.last_done_at && String(pl.last_done_at).slice(0, 10) >= done) continue
      const patch = { last_done_at: done }
      if (pl.plan_type !== 'usage' && Number(pl.interval_days) > 0) {
        const d = new Date(done + 'T00:00:00'); d.setDate(d.getDate() + Number(pl.interval_days))
        patch.next_due_date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      }
      const { error: uErr } = await supabaseDR.from('pm_plans').update(patch).eq('id', pl.id)
      if (uErr) throw uErr
    }
    return null
  } catch (e) { return e?.message || String(e) }
}

/* 🔔 ลิงก์ของแจ้งเตือนใบตรวจ (20/11 · คำสั่ง user "แจ้งเตือนใบ AM ยังพาไปหน้า PM ช่าง")
   ใบ AM → หน้าบันทึกผลตรวจ AM ใน Daily Checker · ใบ PM → หน้าตรวจของช่าง · เปิดเครื่องนั้นให้เลย (?equip=)
   แยกด้วย isAmTeam() (mtn_teams.kind) เท่านั้น · ไม่รู้ทีม = ไม่ส่ง link (ถอยไป map ref_table เดิม) */
export function inspNotifLink(dept, jigId) {
  return inspLink(dept, jigId)   // 🔗 ของกลาง utils/inspLink.js (11/12) — รูปแบบลิงก์เดิมเป๊ะ
}

/* 🗓️ แถบ "ข้อที่ยังไม่ถึงรอบ" ของใบ AM (26/11 · utils/amCheckFreq.js) — ใช้ทั้งใบเดี่ยวและใบรวมสถานี
   notDue = [{ cp, freq, lastDate }] · err = อ่านประวัติไม่ได้ (ทุกข้อถึงรอบ) · กดกาง = ตรวจข้อพวกนี้เพิ่มในใบนี้ได้ (กลายเป็นข้อที่ต้องกรอก) */
export function AmNotDueBar({ notDue = [], err = '', shown = false, onToggle }) {
  if (err) return <NoticeBar tone="warn" style={{ marginBottom: 8 }}>{tr('อ่านประวัติรอบตรวจไม่ได้ — แสดงทุกข้อให้ตรวจ (ข้อรายสัปดาห์/รายเดือนอาจซ้ำ)')} ({err})</NoticeBar>
  if (!notDue.length) return null
  const fmt = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '—')
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '7px 12px', marginBottom: 8, borderRadius: 'var(--r-md)', background: 'var(--bg3-surf)', border: '1px solid var(--border)', fontSize: 12.5, color: 'var(--text2)' }}>
      <span><Icon glyph="🗓️" size="1em" /> <b>{tr('ยังไม่ถึงรอบ')} {notDue.length} {tr('ข้อ')}</b> — {notDue.slice(0, 4).map(x => `${x.cp.name} (${tr(AM_FREQ_META[x.freq]?.label || x.freq)} · ${tr('ตรวจแล้ว')} ${fmt(x.lastDate)})`).join(' · ')}{notDue.length > 4 ? ' …' : ''}</span>
      <span style={{ flex: 1 }} />
      <button type="button" onClick={onToggle} style={{ fontSize: 12, padding: '4px 10px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'var(--card)', color: 'var(--text)', cursor: 'pointer' }}>
        {shown ? tr('ซ่อนข้อที่ยังไม่ถึงรอบ') : tr('แสดงเพื่อตรวจเพิ่ม')}
      </button>
    </div>
  )
}

// ─── PMCheckData (main) ───────────────────────────────────────────────────────
/** มีช่องไหนในใบตรวจถูกกรอกไหม (ร่างในเครื่อง) — ค่าว่างทั้งใบ = ไม่ต้องเก็บ/ไม่ต้องถามกู้คืน */
/* 🛡️ ป้าย Safety device ต่อหัวข้อตรวจ (08/12 · utils/safetyDevice.js) — ป้ายอย่างเดียว ไม่เปลี่ยนวิธีตรวจ */
export function SafetyDeviceChip({ cp }) {
  if (!isSafetyDevice(cp)) return null
  return <span title={tr(SAFETY_DEVICE_HINT)} style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: 'var(--red)', background: 'var(--red-dim)', border: '1px solid var(--red-line)', borderRadius: 'var(--r-xs)', padding: '0 5px', whiteSpace: 'nowrap', verticalAlign: 'middle' }}><Icon glyph="🛡" size="1em" /> {SAFETY_DEVICE_LABEL}</span>
}

export const pmHasInput = (results, notes) => !!(notes && String(notes).trim())
  || Object.values(results || {}).some(r => r && ['v1', 'v2', 'v3', 'attr', 'note', 'mval'].some(f => r[f] !== '' && r[f] != null))
