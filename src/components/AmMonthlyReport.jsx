/* ── 📅 รายงาน AM รายเดือน — แท็บ `?sub=monthly` ของ /daily-checker?tab=am (2026-11-03 · ประชุม 02/11 ข้อ C2) ──
   *"รายงาน AM ตอนนี้มีแค่รายวัน ต้องมีรายเดือนแบบ LPA"* — แถว = ไลน์ (กางเป็นรายเครื่องได้) · คอลัมน์ = วัน ·
   ช่อง = ตรวจแล้ว / ขาด / ไม่ได้ผลิต / ไม่มีแผน / ไม่รู้ · % ความครบ (ตัวหาร = ตรวจแล้ว + ขาด) · จำนวน NG

   · ข้อมูลทั้งหมดมาจาก `loadMonthlyAm()` (`lib/dailyAmBoard.js`) → `buildAmMonthly()` (`lib/amMonthly.js` · pure · มีเทส)
     **ห้ามคิวรี inspections / ตัดสินสถานะช่องเองในไฟล์นี้**
   · สัญลักษณ์สถานะวัน = `CHECK_DAY_META` · legend = `CHECK_DAY_LEGEND` (ห้ามแต่งเอง · UI §6.29)
     ผลตรวจในช่อง "ตรวจแล้ว" = `AM_RESULT_META` (OK/NG/!) — ตัวอักษรลอยไม่มีกรอบ ≠ สถานะวันที่เป็น chip มีกรอบ
   · ตาราง/สรุป = อ่านอย่างเดียว · ตัวกรองไลน์ = มุมมอง (ซ่อนแล้วบอกจำนวน)
   · Excel = ทะเบียน `/doc-forms` คีย์ `xlsx_am_monthly` (เลขฟอร์มอยู่ที่ชื่อไฟล์ · ห้ามแทรกแถวบนสุดของชีต)
   · ✍️ ลงนามทบทวนรายเดือน (ขั้น 3 ของสาย AM) = **e-Workflow ใบ `am_monthly`** (`<WfRoundPanel subject="am">` · 2026-12-03)
     — ต่อไลน์ × เดือน × กะ · ใครเซ็น/กี่ขั้น ตั้งที่ /workflow-designer · ตารางเดิม `am_monthly_signoffs` เลิกเขียนแล้ว (0 แถว)
     จอนี้ไม่เขียน DB เอง (เซ็น/ตีกลับ/เพิกถอนผ่าน RPC ใน WfRoundPanel) */
import { useEffect, useMemo, useState } from 'react'
import { toast } from './Toast'
import FilterBar from './FilterBar'
import Segmented from './Segmented'
import LineScopeSelect from './LineScopeSelect'
import LineSelect from './LineSelect'
import WfRoundPanel from './WfRoundPanel'
import { loadMonthlyAm } from '../lib/dailyAmBoard'
import { buildAmMonthly, amMonthlyAoa, amRowsSummary, AM_RESULT_META, amModeDaysNote, amModeDaysShort } from '../lib/amMonthly'
import { CHECK_DAY, CHECK_DAY_META, CHECK_DAY_LEGEND, checkDaysNote } from '../utils/dailyCheckDay'
import { loadCompanyCalendar } from '../utils/companyCalendar'
import { isWorkingDayFrom } from '../utils/workingDay'
import { getWorkDate } from '../utils/workDate'
import { loadDocForms } from '../utils/docForms'
import { xlsxDocName } from '../utils/csvDoc'

import { tr } from '../utils/i18n';
// กะเป็น "ส่วนหนึ่งของคีย์" (AM ตรวจต้นกะ) ⇒ ไม่มีตัวเลือก "ทุกกะ" (filterLabels.js: ห้ามใช้ SHIFT_OPTIONS กับจอแบบนี้)
const AM_SHIFT_OPTIONS = [
  { value: 'day', label: 'กะเช้า' },
  { value: 'night', label: 'กะดึก' },
]
const VIEW_OPTIONS = [
  { value: 'line', label: 'รายไลน์' },
  { value: 'machine', label: 'รายเครื่อง' },
]
const norm = (v) => String(v ?? '').trim().toLowerCase()
const HOLIDAY_BG = 'var(--green-dim)'   // สีหัวคอลัมน์วันหยุด — ชุดเดียวกับตาราง LPA

const cell = { border: '1px solid var(--border)', textAlign: 'center', fontSize: 11, minWidth: 26, padding: '2px 1px', whiteSpace: 'nowrap' }
const stickyCol = { position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1, textAlign: 'left', minWidth: 190, maxWidth: 240, padding: '3px 6px' }

function StateChip({ state }) {
  const m = CHECK_DAY_META[state]
  if (!m?.mark) return null
  return <span style={{ display: 'inline-block', padding: '0 3px', borderRadius: 'var(--r-xs)', border: `1px solid ${m.color}`, color: m.color, fontWeight: 700, lineHeight: '14px', fontSize: 11 }}>{tr(m.mark)}</span>
}

export default function AmMonthlyReport({ lines = [], scopedLines = [] }) {
  const [month, setMonth] = useState(() => getWorkDate().slice(0, 7))
  const [shift, setShift] = useState('day')
  const [view, setView] = useState('line')
  const [scope, setScope] = useState({ section: '', line: '', names: null })
  const [raw, setRaw] = useState(null)       // ผลของ loadMonthlyAm (ชุดล่าสุดที่ตรงกับเดือนที่เลือก)
  const [cal, setCal] = useState(null)       // Map ปฏิทินบริษัท · null = ยังไม่โหลด/โหลดไม่ได้
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [exporting, setExporting] = useState(false)

  useEffect(() => { loadDocForms().catch(() => {}) }, [])   // ชื่อไฟล์ Excel อ่านเลขฟอร์มแบบ sync — ต้อง warm cache เอง
  useEffect(() => {
    let alive = true
    loadCompanyCalendar().then(m => { if (alive) setCal(m) }).catch(() => { if (alive) setCal(null) })
    return () => { alive = false }
  }, [])

  // โหลดใหม่เมื่อเปลี่ยนเดือน (กะ/มุมมอง = คิดใหม่จากชุดเดิม ไม่ยิงฐาน) · คำตอบที่มาช้าของเดือนก่อนถูกทิ้ง
  useEffect(() => {
    let alive = true
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-change มาตรฐาน (แบบเดียวกับ DailyPM) · มี guard alive
    setLoading(true); setErr('')
    loadMonthlyAm({ month, lines: lines.length ? lines : null }).then(res => {
      if (!alive) return
      if (!res.ok) { setErr(res.error?.message || String(res.error)); setRaw(null) }
      else setRaw(res)
      setLoading(false)
    }).catch(e => { if (alive) { setErr(e?.message || String(e)); setRaw(null); setLoading(false) } })
    return () => { alive = false }
    // lines = ทะเบียนจากหน้าแม่ (โหลดครั้งเดียว) — ใช้แค่ความยาวเป็นตัวบอกว่ามาแล้ว (กฎเขียน DB ข้อ 9: ห้าม array ใน deps)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, lines.length])

  const rep = useMemo(() => {
    if (!raw || raw.month !== month) return null
    return buildAmMonthly({
      month, shift, targets: raw.targets, jigs: raw.jigs, amEquipIds: raw.amEquipIds,
      inspections: raw.inspections, runsByKey: raw.runsByKey, lines: raw.lines,
      ordersByKey: raw.ordersByKey, amStations: raw.amStations,   // ⚙️ รายเครื่อง + 🧩 สถานี (23/11)
      techCpsByJig: raw.techCpsByJig, techDoneByCp: raw.techDoneByCp,   // 🔧 ข้อช่างตรวจ (01/12 · utils/amChecker.js)
      isWorkingDay: cal ? (d => isWorkingDayFrom(cal, d)) : null,
    })
  }, [raw, month, shift, cal])

  const shown = useMemo(() => {
    if (!rep) return []
    if (!scope.names?.length) return rep.rows
    const keep = new Set(scope.names.map(norm))
    return rep.rows.filter(r => keep.has(norm(r.line_name)))
  }, [rep, scope.names])
  const hiddenN = rep ? rep.rows.length - shown.length : 0
  const sum = useMemo(() => amRowsSummary(shown), [shown])
  const pct = sum.pct

  const holiday = (d) => (cal ? !isWorkingDayFrom(cal, d) : false)

  /* ── ✍️ ลงนามทบทวนรายเดือน (ขั้น 3) = e-Workflow ใบ am_monthly · เลือกทีละไลน์ (ใบละไลน์ × เดือน × กะ) ── */
  const [signLine, setSignLine] = useState('')
  const signable = useMemo(() => shown.filter(r => r.line_name !== '—'), [shown])
  const signLineEff = signable.some(r => r.line_name === signLine) ? signLine : (signable.length === 1 ? signable[0].line_name : '')
  const signRow = signable.find(r => r.line_name === signLineEff) || null
  const signLineRows = useMemo(() => {
    const keep = new Set(signable.map(r => norm(r.line_name)))
    return lines.filter(l => keep.has(norm(l.name)))
  }, [lines, signable])

  const exportXlsx = async () => {
    if (!rep) return
    setExporting(true)
    try {
      const XLSX = await import('xlsx')
      const sub = { ...rep, rows: shown }
      const ws = XLSX.utils.aoa_to_sheet(amMonthlyAoa(sub, s => CHECK_DAY_META[s]))
      ws['!cols'] = [{ wch: 18 }, { wch: 26 }, { wch: 12 }, ...rep.days.map(() => ({ wch: 5 })), ...Array(7).fill({ wch: 9 })]
      // คำอธิบาย/ข้อจำกัดอยู่ชีตที่ 2 — ชีตแรกต้องเริ่มที่หัวตาราง (ตัวอ่านของผู้ใช้ยึดแถวแรก = หัว)
      const notes = [
        ['รายงาน AM รายเดือน', `${month} · ${shift === 'day' ? tr('กะเช้า') : tr('กะดึก')}`],
        ['สรุป', checkDaysNote(sum) + (sum.pct != null ? ` · ${tr("ความครบ")} ${sum.pct}%` : '')],
        ['ความครบ (%)', 'เครื่อง-วันที่ตรวจแล้ว ÷ (ตรวจแล้ว + ขาด) — ไม่นับวันไม่ได้ผลิต/ไม่มีแผน/ไม่รู้'],
        [],
        ['ผลตรวจในช่อง', 'ความหมาย'],
        ...Object.values(AM_RESULT_META).map(m => [m.mark, m.label]),
        [],
        ['สถานะวัน', 'ความหมาย'],
        ...CHECK_DAY_LEGEND.map(k => [CHECK_DAY_META[k].mark, CHECK_DAY_META[k].label]),
        ['(ว่าง)', 'วันหยุดโรงงาน / ยังไม่ถึงกะ'],
        ['เครื่องไหนต้องตรวจ', 'ใบผลิตลงเลขเครื่องครบ = รายเครื่อง (ไม่มีใบผลิต และเพื่อนร่วมสถานี AM ก็ไม่มี = NP) · ไม่ลงเลขเครื่อง = ทั้งไลน์'],
        ...shown.map(r => [r.line_name, amModeDaysNote(r.modeDays) || '—']),
        ...(raw?.ordersError ? [['⚠', `อ่านใบผลิตไม่สำเร็จ (${raw.ordersError}) — ตัดสินทั้งไลน์ทุกวัน`]] : []),
        ...(raw?.amStationsError ? [['⚠', `อ่านสถานี AM ไม่สำเร็จ (${raw.amStationsError}) — robot ที่ไม่อยู่บนใบผลิตนับเป็น NP`]] : []),
        ...(raw?.runsError ? [[], ['⚠', `${tr("อ่านตารางเปิดกะไม่สำเร็จ")} (${raw.runsError}) — ${tr("วันที่ไม่ได้ตรวจแสดงเป็น \"?\" ไม่ใช่ \"ขาด")}"`]] : []),
        ...(hiddenN ? [[], ['ตัวกรอง', `${tr("ไฟล์นี้มีเฉพาะไลน์ที่เลือก — ซ่อน")} ${hiddenN} ${tr("ไลน์")}`]] : []),
        [],
        ['ลงนามทบทวน', 'เซ็นผ่าน e-Workflow (ใบ AM รายเดือน ต่อไลน์ × เดือน × กะ) — ดูผู้เซ็นที่จอรายงาน/หน้า e-Workflow'],
      ]
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'AM รายเดือน')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(notes), 'คำอธิบาย')
      XLSX.writeFile(wb, xlsxDocName('xlsx_am_monthly', `AM_Monthly_${month}_${shift}`))
    } catch (e) {
      toast.error(`${tr("ส่งออก Excel ไม่สำเร็จ")}: ${e?.message || e}`)
    } finally { setExporting(false) }
  }

  const ngN = shown.reduce((a, r) => a + r.ngN, 0)
  const unknownN = shown.reduce((a, r) => a + r.sum.unknown, 0)

  return (
    <div>
      <FilterBar style={{ marginBottom: 12 }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--muted)' }}>
          {tr('เดือน')} <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
        </label>
        <Segmented label={tr('กะ')} value={shift} onChange={setShift} options={AM_SHIFT_OPTIONS} />
        <LineScopeSelect lines={scopedLines} section={scope.section} line={scope.line}
          onChange={(section, line, info) => setScope({ section, line, names: info?.lines?.length ? info.lines : (section || line ? [line || section] : null) })} />
        <Segmented label={tr('แสดง')} value={view} onChange={setView} options={VIEW_OPTIONS} />
        <span className="spacer" />
        {rep && <span className="filter-count">{shown.length} {tr('ไลน์ ·')} {shown.reduce((a, r) => a + r.machines.length, 0)} {tr('เครื่อง')}</span>}
        <button type="button" onClick={exportXlsx} disabled={!rep || exporting || !shown.length}
          style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border)', color: 'var(--text2)', borderRadius: 'var(--r-md)', padding: '5px 12px', fontSize: 12, fontWeight: 700 }}>
          {exporting ? tr('⏳ กำลังส่งออก…') : '📥 Excel'}
        </button>
      </FilterBar>

      {err && (
        <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 'var(--r-md)', border: '1px solid var(--red-line)', color: 'var(--red)', fontSize: 12, fontWeight: 700 }}>
          ⚠ {tr("โหลดรายงาน AM ไม่สำเร็จ")}: {err} — {tr("ตารางไม่แสดง (ไม่ได้แปลว่าไม่มีใครตรวจ) · ลองเปลี่ยนเดือนหรือรีเฟรช")}
        </div>
      )}
      {loading && !rep && <div style={{ color: 'var(--muted)', textAlign: 'center', padding: 40 }}>{tr('กำลังโหลด...')}</div>}

      {rep && (
        <div className="card" style={{ padding: 16, opacity: loading ? 0.6 : 1 }}>
          {/* 🔴 ตัวเลข "ตรวจแล้ว N" ลอยๆ ไม่พอ — ต้องมีตัวหาร (utils/dailyCheckDay.js) */}
          <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 8 }}>
            <span style={{ color: sum.missed ? 'var(--red)' : 'var(--text2)' }}>{checkDaysNote(sum)}</span>
            {pct != null && <> {tr('· ความครบ')} <b style={{ color: 'var(--text)' }}>{pct}%</b></>}
            {' · '}<span style={{ color: ngN ? 'var(--red)' : 'var(--muted)', fontWeight: ngN ? 800 : 500 }}>{tr('พบผิดปกติ (NG)')} {ngN} {tr('ครั้ง')}</span>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>
              {tr("นับเป็น \"เครื่อง-วัน\" · ความครบ = ตรวจแล้ว ÷ (ตรวจแล้ว + ขาด) — ไม่นับวันไม่ได้ผลิต/ไม่มีแผน/ไม่รู้ · กะที่กำลังเดินอยู่ยังไม่ตัดสิน (ดูแท็บ 📊 สถานะวันนี้) · เครื่องที่เอาออกจากทะเบียนแล้วไม่แสดงย้อนหลัง")}
            </div>
            {raw?.runsError && (
              <div style={{ marginTop: 3, fontSize: 11.5, color: 'var(--amber)', fontWeight: 700 }}>
                ❔ {tr("อ่านตารางเปิดกะไม่สำเร็จ")} ({raw.runsError}) — {tr("วันที่ยังไม่ได้ตรวจแสดงเป็น “?” ไม่ใช่ “ขาด” · ตัวเลขขาดตรวจอาจต่ำกว่าจริง")}
              </div>
            )}
            {!raw?.runsError && unknownN > 0 && (
              <div style={{ marginTop: 3, fontSize: 11.5, color: 'var(--amber)' }}>{tr('❔ ไม่รู้ว่าผลิตหรือไม่')} {unknownN} {tr('เครื่อง-วัน')}</div>
            )}
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>
              {tr('ไลน์เปิดกะแล้ว — เครื่องไหนต้องตรวจ: ใบผลิตลงเลขเครื่องครบ = ตัดสินรายเครื่อง (เครื่องที่ไม่มีใบผลิต และเพื่อนร่วมสถานี AM ก็ไม่มี = NP) · ใบผลิตไม่ลงเลขเครื่อง = ทั้งไลน์ (ทุกเครื่องต้องตรวจ) · ไม่ครบ = ใบผลิตลงเลขเครื่องบางใบ (เครื่องที่ไม่อยู่บนใบยังนับต้องตรวจ) — ป้ายใต้ชื่อไลน์ = นับกี่วันแบบไหน')}
            </div>
            {raw?.ordersError && (
              <div style={{ marginTop: 3, fontSize: 11.5, color: 'var(--amber)', fontWeight: 700 }}>
                ⚠ {tr('อ่านใบผลิตไม่สำเร็จ')} ({raw.ordersError}) — {tr('ตัดสินทั้งไลน์ทุกวัน (ทุกเครื่องในทะเบียนต้องตรวจ)')}
              </div>
            )}
            {raw?.amStationsError && (
              <div style={{ marginTop: 3, fontSize: 11.5, color: 'var(--amber)', fontWeight: 700 }}>
                ⚠ {tr('อ่านสถานี AM ไม่สำเร็จ')} ({raw.amStationsError}) — {tr('robot/อุปกรณ์ที่ไม่อยู่บนใบผลิตจะนับเป็นไม่เดิน (NP) แม้เพื่อนร่วมสถานีเดิน')}
              </div>
            )}
            {raw?.techError && (
              <div style={{ marginTop: 3, fontSize: 11.5, color: 'var(--amber)', fontWeight: 700 }}>
                ⚠ {tr('อ่านข้อช่างตรวจไม่สำเร็จ')} ({raw.techError}) — {tr('เครื่องที่มีข้อช่างนับว่ารอช่างทุกช่อง (🔧)')}
              </div>
            )}
            {raw?.techCpsByJig?.size > 0 && (
              <div style={{ marginTop: 3, fontSize: 11, color: 'var(--muted)' }}>
                🔧 {tr('= พนักงานตรวจแล้ว แต่ข้อช่างของรอบนั้นยังไม่ได้ตรวจ — นับว่ายังไม่ครบ')} ({raw.techCpsByJig.size} {tr('เครื่องมีข้อช่าง')})
              </div>
            )}
            {!cal && <div style={{ marginTop: 3, fontSize: 11, color: 'var(--muted)' }}>{tr('ยังโหลดปฏิทินบริษัทไม่ได้ — ยังไม่ระบายวันหยุด')}</div>}
            {hiddenN > 0 && <div style={{ marginTop: 3, fontSize: 11, color: 'var(--muted)' }}>{tr('ซ่อน')} {hiddenN} {tr('ไลน์ตามตัวกรอง')}</div>}
          </div>

          {/* คำอธิบาย 2 ชุดแยกกัน (แบบเดียวกับ LPA): ผลตรวจ = ไปตรวจแล้วเจออะไร · สถานะวัน = ต้องตรวจไหม/มีใครตรวจไหม */}
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: 11.5, color: 'var(--muted)', marginBottom: 8 }}>
            <span>
              <b style={{ color: 'var(--text2)' }}>{tr('ผลตรวจในช่อง:')}</b>{' '}
              {Object.values(AM_RESULT_META).map(m => (
                <span key={m.mark} style={{ marginRight: 8 }}><b style={{ color: m.color }}>{m.mark}</b> {tr(m.label)}</span>
              ))}
              {view === 'line' && <span style={{ marginRight: 8 }}><b style={{ color: 'var(--green)' }}>n/n</b> {tr('ตรวจครบทุกเครื่อง')}</span>}
            </span>
            <span style={{ borderLeft: '1px solid var(--border)', paddingLeft: 14 }}>
              <b style={{ color: 'var(--text2)' }}>{tr('สถานะวัน:')}</b>{' '}
              {CHECK_DAY_LEGEND.map(k => (
                <span key={k} style={{ marginRight: 8 }}><StateChip state={k} /> {tr(CHECK_DAY_META[k].label)}</span>
              ))}
              · <span style={{ display: 'inline-block', width: 11, height: 11, background: HOLIDAY_BG, border: '1px solid var(--border)', verticalAlign: -1 }} /> {tr("วันหยุดโรงงาน")}
            </span>
          </div>

          {rep.rows.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>
              {tr("ยังไม่มีเครื่องที่ลงทะเบียนตรวจ")} AM {shift === 'day' ? tr("กะเช้า") : tr("กะดึก")} — {tr("ไปที่แท็บ “⚙️ ลงทะเบียนเครื่องตรวจ” ก่อน")}
            </div>
          ) : shown.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>{tr('ไม่มีไลน์ที่ตรงกับตัวกรอง (ซ่อน')} {hiddenN} {tr("ไลน์")})</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ ...cell, ...stickyCol, zIndex: 2 }}>{view === 'line' ? tr('ไลน์') : tr('ไลน์ / เครื่อง')}</th>
                    {rep.days.map(d => <th key={d} style={{ ...cell, background: holiday(d) ? HOLIDAY_BG : undefined }}>{Number(d.slice(8))}</th>)}
                    <th style={cell} title={tr('ตรวจแล้ว / ต้องตรวจ (เครื่อง-วัน)')}>{tr('ตรวจ/ต้อง')}</th>
                    <th style={cell}>{tr('ขาด')}</th>
                    <th style={cell} title={tr('ไม่ได้เปิดกะ/ไม่ได้ผลิต')}>NP</th>
                    <th style={cell}>{tr('%ครบ')}</th>
                    <th style={cell}>NG</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.flatMap(r => {
                    const lineRow = (
                      <tr key={r.line_name}>
                        <td style={{ ...cell, ...stickyCol, fontWeight: 800, fontSize: 12, color: 'var(--text)', background: view === 'machine' ? 'var(--bg3)' : 'var(--card)' }}>
                          {r.line_name === '—' ? tr("⚠ ยังไม่ระบุไลน์") : r.line_name}
                          <span style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 11 }}> · {r.machines.length} {tr('เครื่อง')}</span>
                          {amModeDaysShort(r.modeDays) && <div title={tr(amModeDaysNote(r.modeDays))} style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 11, lineHeight: 1.35 }}>{tr(amModeDaysShort(r.modeDays))}</div>}
                        </td>
                        {r.cells.map(c => {
                          const m = CHECK_DAY_META[c.state]
                          return (
                            <td key={c.date} title={`${c.date} · ${tr(m.label)}${c.due ? ` · ${tr("ตรวจ")} ${c.checked}/${c.due} ${tr("เครื่อง")}` : ''}${c.ng ? ` · NG ${c.ng}` : ''}`}
                              style={{ ...cell, background: m.tint || undefined }}>
                              {c.state === CHECK_DAY.done
                                ? <b style={{ color: c.ng ? 'var(--red)' : 'var(--green)' }}>{c.ng ? `NG${c.ng > 1 ? c.ng : ''}` : `${c.checked}/${c.due}`}</b>
                                : <>
                                    <StateChip state={c.state} />
                                    {c.state === CHECK_DAY.missed && c.checked > 0 && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{c.checked}/{c.due}</div>}
                                  </>}
                            </td>
                          )
                        })}
                        <SumTds s={r.sum} ngN={r.ngN} bold />
                      </tr>
                    )
                    if (view !== 'machine') return [lineRow]
                    return [lineRow, ...r.machines.map(mc => (
                      <tr key={`${r.line_name}::${mc.jig_id}`}>
                        <td style={{ ...cell, ...stickyCol, fontSize: 11, color: 'var(--text2)', paddingLeft: 16, whiteSpace: 'normal' }} title={mc.since ? `${tr("ลงทะเบียนตั้งแต่")} ${mc.since}` : undefined}>
                          {mc.machine_no ? <b>{mc.machine_no} · </b> : null}{mc.name}
                        </td>
                        {mc.cells.map(c => {
                          const m = CHECK_DAY_META[c.state]
                          const res = c.state === CHECK_DAY.done ? AM_RESULT_META[c.result] : null
                          return (
                            <td key={c.date} title={`${c.date} · ${res ? res.label : tr(m.label)}${c.techWait ? ` · 🔧 ${tr('รอช่าง')}${c.techWait.length ? `: ${c.techWait.join(', ')}` : ''}` : ''}`} style={{ ...cell, background: m.tint || undefined }}>
                              {c.state === CHECK_DAY.done
                                ? <b style={{ color: res?.color || 'var(--text)' }}>{res?.mark || 'OK'}</b>
                                : <StateChip state={c.state} />}
                              {c.techWait && <span style={{ fontSize: 11 }}>🔧</span>}
                            </td>
                          )
                        })}
                        <SumTds s={mc.sum} ngN={mc.ngN} />
                      </tr>
                    ))]
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ✍️ ขั้น 3 ของสาย AM — หัวหน้าแผนก/ส่วนทบทวนรายเดือน = e-Workflow (ต่อไลน์ × เดือน × กะที่เลือก) */}
      {rep && signable.length > 0 && (
        <div className="card" style={{ padding: 16, marginTop: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{tr('✍️ ลงนามทบทวนรายเดือน — หัวหน้าแผนก/ส่วน')}</div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2, marginBottom: 8 }}>
            {tr("ขั้นที่ 3 ของสาย AM: พนักงานตรวจทุกต้นกะ → หัวหน้ากลุ่มรับทราบรายวัน → หัวหน้าแผนก/ส่วนทบทวนรายเดือน · ลงนามต่อไลน์ของเดือน")} {month} {shift === 'day' ? tr("กะเช้า") : tr("กะดึก")} · {tr("เซ็นได้หลังจบเดือน · เซ็นแล้วล็อกตามสายเซ็น e-Workflow")}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('ไลน์ที่จะดู/เซ็น')}</span>
            <LineSelect lines={signLineRows} value={signLineEff} onChange={setSignLine} placeholder={tr('— เลือกไลน์ —')} includeSupport />
            {signRow && (
              <span style={{ fontSize: 12, color: 'var(--text2)' }}>
                {checkDaysNote(signRow.sum)}{signRow.sum.pct != null ? ` · ${tr("ความครบ")} ${signRow.sum.pct}%` : ''} · NG {signRow.ngN}
              </span>
            )}
          </div>
          {signLineEff
            ? <WfRoundPanel subject="am" line={signLineEff} date={`${month}-01`} shift={shift}
                hasData={signRow ? signRow.sum.done > 0 : null} openOnlyWithData
                summary={signRow ? `${checkDaysNote(signRow.sum)} · NG ${signRow.ngN}` : ''} />
            : <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('เลือกไลน์เพื่อดูสถานะการเซ็น')}</div>}
        </div>
      )}
    </div>
  )
}

function SumTds({ s, ngN, bold }) {
  const w = bold ? 800 : 600
  return (
    <>
      <td style={{ ...cell, fontWeight: w }}>{s.done}/{s.due}</td>
      <td style={{ ...cell, fontWeight: w, color: s.missed ? 'var(--red)' : 'var(--muted)' }}>{s.missed}</td>
      <td style={{ ...cell, color: 'var(--muted)' }}>{s.no_run}</td>
      {/* ไม่มีวันที่ต้องตรวจ = "–" ห้ามขึ้น 0% หรือ 100% */}
      <td style={{ ...cell, fontWeight: w }}>{s.pct == null ? '–' : `${s.pct}%`}</td>
      <td style={{ ...cell, fontWeight: w, color: ngN ? 'var(--red)' : 'var(--muted)' }}>{ngN}</td>
    </>
  )
}
