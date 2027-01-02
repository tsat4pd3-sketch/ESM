/* 📦 HistoryModal ของหน้า /pm-check (แยกจาก `src/pages/PMCheckData.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับมุมมองอยู่ที่ไฟล์เดิม */
import { useState, useContext, useEffect, useRef } from 'react';
import Modal from '../../components/Modal';
import EmptyState from '../../components/EmptyState';
import { supabaseDR, supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { can, isActionSeeded } from '../../utils/permissions';
import { positionRank } from '../../utils/positions';
import { amApprovalVerdict, pmConfirmVerdict, amApprovalText, pmConfirmText, amApproveAllowed, amApprovalAssumptionText } from '../../utils/amApproval';
import { toast } from '../../components/Toast';
import { getSpcStatus, STATUS_COLOR } from '../../lib/spc';
import { createNotification } from '../../lib/pmNotify';
import { exportInspectionExcel } from '../../lib/pmExportExcel';
import { resolveSignatureDataUrl, exportInspectionPDF } from '../../lib/pmExportPDF';
import { getDocForm } from '../../utils/docForms';
import { fetchCategories, fetchCheckingMethods } from '../../lib/pmTaxonomy';
import { PointThumb } from '../../components/inspect/PointZoom';
import { writeBlockText } from '../../utils/writeScope';
import { teamBlockText } from '../../utils/mtnTeams';
import { checkWriteRows } from '../../utils/dbWrite';
import { tr } from '../../utils/i18n';
import { loadEmployeeSigners, signatureOfPerson, resolveEmployeeSigner, inspectorForExport } from '../../utils/employeeSignature';
import { confirmSign } from '../../utils/signConfirm';
import { cpReadingsAvg, cpReadingsFilled, readingSlotsOf, isXyCp } from '../../utils/cpReadings';   // 📏 ①②③ / X,Y (15/12)
import { S, SafetyDeviceChip, fmt, formatDate, getPublicUrl, inspNotifLink, measureStdText } from './shared';
import BusyButton from '../../components/BusyButton';

/* ─── NG Recheck Panel ────────────────────────────────────────────────────────
   🔐 แผงนี้เขียน `inspection_results` (action ที่แก้ไข + ค่าวัดใหม่ + final_status)
      = ผลตรวจของ **ทีมนั้น** ⇒ ต้องผ่านด่านเดียวกับการลงผลตรวจ (`canRecord` จากหน้าแม่
      = สิทธิ์ตามชนิดงาน AM/PM **และ** แกนทีม `canWriteTeam`) — เดิมไม่มีด่านเลย
      ใครเปิดประวัติของทีมอื่นได้ ก็เขียน action ทับได้ (audit ข้อ 5 · 19/10)
   🔴 ซ่อนฟอร์มได้ ห้ามซ่อนความจริงว่า "ใบนี้ NG และยังไม่มี action" (UI §6.9) */
function NgRecheckPanel({ result, cp, onSaved, canRecord = false, deptWrite = null }) {
  const [action, setAction] = useState(result.action_text ?? '')
  const [rv1, setRv1] = useState(result.recheck_value_1 ?? '')
  const [rv2, setRv2] = useState(result.recheck_value_2 ?? '')
  const [rv3, setRv3] = useState(result.recheck_value_3 ?? '')
  const [saving, setSaving] = useState(false)
  const done = result.recheck_at != null
  const rvRow = { v1: String(rv1), v2: String(rv2), v3: String(rv3) }
  const recheckAvg = cpReadingsAvg(cp, rvRow)   // 📏 XY = เฉลี่ย 2 แกน
  const finalStatus = recheckAvg != null ? (getSpcStatus(recheckAvg, cp) ?? 'pass') : null

  const submit = async () => {
    // ด่านชั้น 2 — ปุ่มถูกซ่อนอยู่แล้ว แต่โมดัลอาจเปิดค้างไว้ตอนสลับทีม/สิทธิ์เปลี่ยน (fail-closed)
    if (!canRecord) {
      return toast.info(deptWrite && !deptWrite.ok
        ? teamBlockText(deptWrite, tr("ผลตรวจของทีมนี้"))
        : tr("ไม่มีสิทธิ์บันทึก action / ค่าวัดใหม่ของผลตรวจนี้"))
    }
    // กรอกค่าวัดใหม่ไม่ครบ = ห้ามบันทึกเงียบ (ค่าที่กรอกหาย แต่ใบขึ้นว่าวัดซ้ำแล้ว) · ไม่กรอกเลย = ลง action อย่างเดียวได้ (01/01/2027)
    if (cp.type === 'variable' && !cpReadingsFilled(cp, rvRow) && [rv1, rv2, isXyCp(cp) ? '' : rv3].some(v => String(v).trim() !== '')) {
      return toast.error(tr("กรอกค่าวัดใหม่ให้ครบทุกช่อง หรือเว้นว่างทั้งหมด"))
    }
    setSaving(true)
    try {
      const patch = { action_text: action.trim() || null, recheck_at: new Date().toISOString() }
      if (cp.type === 'variable' && cpReadingsFilled(cp, rvRow)) {
        patch.recheck_value_1 = Number(rv1); patch.recheck_value_2 = Number(rv2); patch.recheck_value_3 = isXyCp(cp) ? null : Number(rv3)
        patch.recheck_avg = recheckAvg; patch.final_status = finalStatus
      }
      // นับแถวที่เขียนจริง (กฎเขียน DB ข้อ 2) — เขียน 0 แถวแล้วขึ้นสำเร็จ = action หายทั้งที่คนกรอกแล้ว
      const ok = checkWriteRows(await supabaseDR.from('inspection_results').update(patch).eq('id', result.id).select('id'), tr("บันทึก action / ค่าวัดใหม่"))
      if (!ok) return
      onSaved()
    } catch (err) { toast.error(err.message) }
    finally { setSaving(false) }
  }

  if (done) {
    return (
      <div style={{ marginTop: 6, borderRadius: 'var(--r-md)', background: 'var(--bg3-surf)', border: '1px solid var(--border)', padding: '8px 12px' }}>
        <p style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase', margin: 0 }}>Action taken</p>
        {result.action_text && <p style={{ fontSize: 12, color: 'var(--text)', margin: '2px 0' }}>{result.action_text}</p>}
        {cp.type === 'variable' && result.recheck_avg != null && (
          <p style={{ fontSize: 12, color: 'var(--text2)', fontFamily: 'monospace', margin: 0 }}>
            Re-check: {isXyCp(cp) ? <>X {fmt(result.recheck_value_1)} / Y {fmt(result.recheck_value_2)}</> : <>{fmt(result.recheck_value_1)} / {fmt(result.recheck_value_2)} / {fmt(result.recheck_value_3)}</>} → Avg: <strong>{fmt(result.recheck_avg)}</strong>{' '}
            <span style={{ color: result.final_status === 'pass' ? 'var(--accent)' : '#e05c4a', fontWeight: 700 }}>{result.final_status?.toUpperCase()}</span>
          </p>
        )}
      </div>
    )
  }

  if (!canRecord) {
    return (
      <div style={{ marginTop: 6, borderRadius: 'var(--r-md)', background: 'rgba(224,92,74,0.06)', border: '1px solid rgba(224,92,74,0.25)', padding: '8px 12px' }}>
        <p style={{ fontSize: 11, color: 'var(--red)', fontWeight: 700, textTransform: 'uppercase', margin: 0 }}>{tr('NG — ยังไม่มี action')}</p>
        <p style={{ fontSize: 11.5, color: 'var(--muted)', margin: '2px 0 0', lineHeight: 1.45 }}>
          {deptWrite && !deptWrite.ok
            ? teamBlockText(deptWrite, tr("ผลตรวจของทีมนี้"))
            : tr("บันทึก action / ค่าวัดใหม่ได้เฉพาะผู้มีสิทธิ์ลงผลตรวจของทีมนี้")}
        </p>
      </div>
    )
  }

  return (
    <div style={{ marginTop: 6, borderRadius: 'var(--r-md)', background: 'rgba(224,92,74,0.06)', border: '1px solid rgba(224,92,74,0.25)', padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <p style={{ fontSize: 11, color: 'var(--red)', fontWeight: 700, textTransform: 'uppercase', margin: 0 }}>{tr('NG — ต้องการ action')}</p>
      <textarea value={action} onChange={e => setAction(e.target.value)} rows={2} placeholder={tr('อธิบายการแก้ไข...')} />
      {cp.type === 'variable' && (
        <div>
          <p style={{ fontSize: 11, color: 'var(--muted)', margin: '0 0 4px' }}>{isXyCp(cp) ? tr('วัดใหม่ X, Y') : tr('วัดใหม่ 3 ครั้ง')}</p>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {[[rv1, setRv1], [rv2, setRv2], [rv3, setRv3]].slice(0, readingSlotsOf(cp).length).map(([v, set], i) => [v, set, readingSlotsOf(cp)[i].label]).map(([v, set, label], i) => (
              <div key={i}><div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>{label}</div>
                <input type="number" value={v} onChange={e => set(e.target.value)} placeholder="—" style={S.input} /></div>
            ))}
            <div><div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>Avg</div>
              <div style={{ ...S.input, padding: '6px 0', color: finalStatus === 'pass' ? 'var(--accent)' : '#e05c4a', fontWeight: 700 }}>{recheckAvg != null ? fmt(recheckAvg) : '—'}</div></div>
          </div>
        </div>
      )}
      <BusyButton bare onClick={submit} busy={saving} busyLabel={tr('กำลังบันทึก...')} disabled={!action.trim()} style={{ padding: '6px 0', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', cursor: 'pointer', opacity: saving || !action.trim() ? 0.5 : 1 }}>
        {tr('บันทึก Action')}
      </BusyButton>
    </div>
  )
}

export function HistoryModal({ inspection, checkpoints: cpsFromPage, jig, onClose, userId, userRole, deptWrite, lineWrite = null, canRecord = false,
  isAm = false, deptKey = null, inspectorPosition = null, myPosition = null, inspectorIsSelf = null, isShared = false }) {
  const [results, setResults] = useState([])
  const [approving, setApproving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [insp, setInsp] = useState(inspection)
  const { fullName: myFullName } = useContext(UserContext)
  const [rejecting, setRejecting] = useState(false)
  const [rejectReason, setRejectReason] = useState('')

  /* อ่านผลตรวจไม่ได้ = ห้ามอนุมัติ (ข้อ 120) — เดิมจอว่างแล้วยังกดเซ็นรับได้ทั้งที่ไม่เห็นผล */
  const [resState, setResState] = useState({ id: null, err: '' })   // id = ใบที่โหลดผลเสร็จแล้ว
  const resReqRef = useRef(0)
  const fetchResults = () => {
    const req = ++resReqRef.current, id = inspection.id
    return supabaseDR.from('inspection_results').select('*').eq('inspection_id', id).then(({ data, error }) => {
      if (req !== resReqRef.current) return
      if (error) { setResState(s => ({ id: s.id === id ? id : null, err: error.message })); return }
      setResults(data ?? []); setResState({ id, err: '' })
    })
  }
  const resReady = resState.id === inspection.id && !resState.err
  useEffect(() => { setResults([]); setResState({ id: null, err: '' }); fetchResults(); return () => { resReqRef.current++ } }, [inspection.id]) // eslint-disable-line react-hooks/exhaustive-deps

  /* 🔴 จุดตรวจของ "ใบนี้" ต้องโหลดจากผลตรวจของใบเอง (20/10 · user: PDF PM JIG ออกมาไม่มีตารางเลย)
     เดิมใช้ checkpoints ของหน้าแม่ = รายการของ "ทีมที่กำลังเปิดดูอยู่" — เปิดประวัติจากแท็บทีมอื่น
     (ใบตรวจของ production แต่หน้าเปิดแท็บช่าง) ⇒ จับคู่ไม่ได้สักจุด ⇒ ใบพิมพ์/Excel ไม่มีตาราง + จอขึ้นแต่ id
     ⇒ โหลดตาม checkpoint_id ที่ใบนี้บันทึกไว้จริง · ล้ม = ถอยไปใช้ของหน้าแม่ + บอกบนจอ */
  const [ownCps, setOwnCps] = useState(null)
  const cpIdsKey = results.map(r => r.checkpoint_id).filter(Boolean).sort().join(',')
  useEffect(() => {
    if (!cpIdsKey) return undefined
    let alive = true
    supabaseDR.from('jig_checkpoints').select('*').in('id', cpIdsKey.split(',')).order('sort_order').then(({ data, error }) => {
      if (!alive) return
      if (error) { toast.error(tr("โหลดจุดตรวจของใบนี้ไม่สำเร็จ — ใช้รายการของหน้าที่เปิดอยู่แทน (อาจไม่ครบ)")); setOwnCps(null); return }
      setOwnCps(data ?? [])
    })
    return () => { alive = false }
  }, [cpIdsKey])
  const checkpoints = ownCps && ownCps.length ? ownCps : cpsFromPage
  const cpMap = Object.fromEntries(checkpoints.map(c => [c.id, c]))
  /* 🔐 อนุมัติ/ตีกลับผลตรวจ = ตัดสินงานของทีมนั้น ⇒ ต้องเป็นทีมของเรา (ส่งมาจากหน้าแม่) */
  /* ✍️ B2 (02/11) — ใบ AM: ผู้อนุมัติ = ชั้นถัดไปเหนือคนตรวจเท่านั้น (ห้ามข้ามไปผู้จัดการ) · กฎอยู่ `utils/amApproval.js`
     ใบ PM ของช่าง = พฤติกรรมเดิม (`pm:approve` + ทีม) */
  /* ✍️ 11/11 — ใบ PM ของช่าง: ขั้น 2 "หัวหน้าผู้ตรวจ ตรวจสอบและยืนยัน" (`pmConfirmVerdict` · utils/amApproval.js)
     ใช้ตัวแปร `amVerdict` ชุดเดียวกัน (ด่านซ้ำตอนเขียนจริงใน handleApprove/handleReject ทำงานทั้ง 2 สาย)
     `amApprovalText`/`amApprovalAssumptionText` ของใบ PM ใช้ `pmConfirmText` แทน (ดู verdictText) */
  const verdictArgs = {
    inspectorRank: positionRank(inspectorPosition), approverRank: positionRank(myPosition),
    // 🪪 B4 — ใบที่มีรหัสบัตร: "ใบตัวเอง" = บัตรเป็นของเรา (หน้าแม่คิดผ่าน amInspectorIdentity) ไม่ใช่บัญชีที่บันทึก
    isSelf: inspectorIsSelf ?? (!!userId && insp.inspector_id === userId),
  }
  const amVerdict = isAm ? amApprovalVerdict(verdictArgs) : pmConfirmVerdict({ ...verdictArgs, isShared })
  const verdictText = (v) => (isAm ? amApprovalText(v) : pmConfirmText(v))
  const canApprove = (isAm
    ? amApproveAllowed({ can: (r, a) => can(r, a, userRole), isSeeded: isActionSeeded }) && !!amVerdict?.ok
    : can('pm', 'approve', userRole) && !!amVerdict?.ok) && (deptWrite?.ok !== false) && (lineWrite?.ok !== false)

  /** หลัง CAS ไม่ผ่าน — ดึงสถานะจริงของใบมาแสดง (อ่านไม่ได้ = บอก ไม่เงียบ) */
  const reloadInspStatus = async () => {
    const { data, error } = await supabaseDR.from('inspections').select('*').eq('id', insp.id).maybeSingle()
    if (error) { toast.error((tr('โหลดสถานะใบล่าสุดไม่สำเร็จ') + ': ') + error.message); return }
    if (data) setInsp(data)
  }

  const handleApprove = async () => {
    if (!resReady) { toast.error(tr("ยังอ่านผลตรวจของใบนี้ไม่ได้ — ยังอนุมัติไม่ได้ กดลองใหม่ก่อน")); return }
    if (deptWrite && !deptWrite.ok) { toast.info(teamBlockText(deptWrite, tr("ผลตรวจของทีมนี้"))); return }
    if (lineWrite && !lineWrite.ok) { toast.info(writeBlockText(lineWrite, { what: `${tr("ใบตรวจ AM ของไลน์")} ${jig?.line_name || ''}` })); return }   // A4
    if (amVerdict && !amVerdict.ok) { toast.info(verdictText(amVerdict)); return }   // ด่านซ้ำตอนเขียนจริง (ปุ่มซ่อนอย่างเดียวไม่พอ)
    /* 🔴 A2 (23/11): อนุมัติ = เซ็นรับ ⇒ ถามยืนยันผ่านของกลางก่อนเขียน DB (CLAUDE.md §4M · signConfirm.js)
       ตีกลับไม่ต้องถาม — มีด่าน "ต้องพิมพ์เหตุผล" อยู่แล้ว (ห้ามถามพร่ำเพรื่อ) */
    if (!await confirmSign({
      what: isAm ? tr("อนุมัติผลตรวจ AM") : tr("ยืนยันผลตรวจ"),
      docLabel: tr("ใบตรวจ"), orderNo: [jig?.name, formatDate(insp.inspected_at)].filter(Boolean).join(' — '),
      actor: myFullName, as: isAm ? tr("ผู้อนุมัติ") : tr("หัวหน้าผู้ยืนยัน"),
      effect: tr("ใบเปลี่ยนเป็น \"อนุมัติแล้ว\" · ลายเซ็นคุณขึ้นช่องผู้อนุมัติในใบพิมพ์"),
      warn: tr("⚠️ อนุมัติแล้ว ยกเลิกหรือเปลี่ยนเป็นตีกลับในระบบไม่ได้"),
    })) return
    setApproving(true)
    /* 🔴 A3 (23/11): compare-and-swap — เขียนได้เฉพาะใบที่ยัง "รออนุมัติ" อยู่จริง
       (อีกคนตีกลับ/อนุมัติไปแล้วระหว่างที่จอนี้เปิดค้าง = 0 แถว ⇒ ไม่ทับผลของเขา แล้วโหลดสถานะจริงมาโชว์) */
    const { data, error } = await supabaseDR.from('inspections').update({
      approval_status: 'approved', approved_by: userId, approved_at: new Date().toISOString(), reject_reason: null,
    }).eq('id', insp.id).eq('approval_status', 'pending').select().maybeSingle()
    if (!error && !data) { toast.error(tr('ใบนี้ถูกอนุมัติหรือตีกลับไปแล้วโดยคนอื่น — โหลดสถานะล่าสุดให้แล้ว')); await reloadInspStatus(); setApproving(false); return }
    if (error) toast.error((tr('อนุมัติไม่สำเร็จ') + ': ') + error.message)
    if (!error && data) {
      setInsp(data)
      if (data.inspector_id !== userId) {
        createNotification(data.inspector_id, { title: 'ผลการตรวจได้รับการอนุมัติ', body: jig?.name ? `${jig.name} — ${formatDate(data.inspected_at)}` : undefined, type: 'success', refTable: 'inspections', refId: data.id, link: inspNotifLink(deptKey, jig?.id) }).catch(() => {})
      }
    }
    setApproving(false)
  }

  const handleReject = async () => {
    if (!rejectReason.trim()) return
    if (deptWrite && !deptWrite.ok) { toast.info(teamBlockText(deptWrite, tr("ผลตรวจของทีมนี้"))); return }
    if (lineWrite && !lineWrite.ok) { toast.info(writeBlockText(lineWrite, { what: `${tr("ใบตรวจ AM ของไลน์")} ${jig?.line_name || ''}` })); return }   // A4
    if (amVerdict && !amVerdict.ok) { toast.info(verdictText(amVerdict)); return }
    setApproving(true)
    const { data, error } = await supabaseDR.from('inspections').update({
      approval_status: 'rejected', approved_by: userId, approved_at: new Date().toISOString(), reject_reason: rejectReason.trim(),
    }).eq('id', insp.id).eq('approval_status', 'pending').select().maybeSingle()   // A3: CAS เหมือนปุ่มอนุมัติ
    if (!error && !data) { toast.error(tr('ใบนี้ถูกอนุมัติหรือตีกลับไปแล้วโดยคนอื่น — โหลดสถานะล่าสุดให้แล้ว')); setRejecting(false); await reloadInspStatus(); setApproving(false); return }
    if (error) toast.error((tr('ตีกลับไม่สำเร็จ') + ': ') + error.message)
    if (!error && data) {
      setInsp(data); setRejecting(false); setRejectReason('')
      if (data.inspector_id !== userId) {
        createNotification(data.inspector_id, { title: 'ผลการตรวจถูกตีกลับ', body: rejectReason.trim(), type: 'error', refTable: 'inspections', refId: data.id, link: inspNotifLink(deptKey, jig?.id) }).catch(() => {})
      }
    }
    setApproving(false)
  }

  const buildExportArgs = async (currentUserEmail) => {
    const resultMap = Object.fromEntries(results.map(r => [r.checkpoint_id, r]))
    const userIds = [insp.inspector_id, insp.approved_by, userId].filter(Boolean)
    /* 🔴 ห้าม select `email` — `profiles` ไม่มีคอลัมน์นี้ (มีแต่ notify_email ที่ไม่เคยถูกใช้ส่งอะไร)
       เดิม select('id, email, signature_url') = 42703 ทั้งคิวรี → profMap ว่าง
       → **ลายเซ็นผู้ตรวจ/ผู้อนุมัติหายจากใบพิมพ์ PM ทุกใบ** และชื่อกลายเป็น "Inspector"/"Approver"
       โดยไม่มี error เพราะรับแค่ `{ data }` (supabase-js คืน {data,error} ไม่ throw) — audit 2026-09-03
       คลาสเดียวกับ fn_audit ที่อ่าน coalesce(full_name, email) แล้วไม่บันทึกผู้แก้ทั้งระบบ */
    const { data: profs, error: profErr } = await supabase
      .from('profiles').select('id, full_name, signature_url, employee_id').in('id', userIds)
    if (profErr) { console.warn('[buildExportArgs] profiles', profErr.message); toast.error(tr("โหลดชื่อ/ลายเซ็นผู้ตรวจไม่สำเร็จ — ใบที่พิมพ์จะไม่มีลายเซ็น")) }
    const profMap = Object.fromEntries((profs ?? []).map(p => [p.id, p]))
    /* ✍️ C1 (03/11): บัญชีที่ยังไม่ตั้งลายเซ็นในโปรไฟล์ → ถอยไปใช้ลายเซ็นในฐานพนักงานที่ผูกไว้
       (ลำดับอยู่ที่ signatureOfPerson() ที่เดียว · โปรไฟล์ชนะเสมอ) · อ่านไม่ได้ = บอก ไม่เงียบ */
    const needEmp = (profs ?? []).filter(p => !p.signature_url && p.employee_id).map(p => p.employee_id)
    const empSig = {}
    if (needEmp.length) {
      const er = await loadEmployeeSigners(supabase, { ids: needEmp })
      if (er.error) toast.error(`${tr("โหลดลายเซ็นจากฐานพนักงานไม่สำเร็จ — ช่องที่ไม่มีลายเซ็นโปรไฟล์จะเว้นว่าง")} (${er.error})`)
      else if (er.sigColumnMissing) toast.info(tr("ฐานพนักงานยังไม่เปิดช่องลายเซ็น — ผู้ที่ไม่มีลายเซ็นในโปรไฟล์จะเว้นช่องให้เซ็นมือ"))
      for (const e of er.rows) empSig[e.id] = e.signature_url || null
    }
    const sigCache = {}
    const getSig = async (uid) => {
      if (!uid) return null
      if (sigCache[uid] !== undefined) return sigCache[uid]
      const p = profMap[uid]
      const url = signatureOfPerson({ profileSig: p?.signature_url, employeeSig: p?.employee_id ? empSig[p.employee_id] : null })
      sigCache[uid] = url ? await resolveSignatureDataUrl(url) : null
      return sigCache[uid]
    }
    /* ✍️ C1 (05/11): ใบที่บันทึกรหัสผู้ตรวจไว้ = คนตามรหัสเซ็น (เครื่องหน้างานใช้บัญชีกลาง)
       หาลายเซ็นไม่ได้ = เว้นช่อง + บอกเหตุผล · ห้ามถอยไปใช้ลายเซ็นบัญชีที่ login (inspectorForExport) */
    let inspector
    if (insp.inspector_code) {
      const signer = await resolveEmployeeSigner(supabase, insp.inspector_code)
      const who = inspectorForExport({ code: insp.inspector_code, signer })
      if (who.note) toast.info(`${tr("ผู้ตรวจรหัส")} ${insp.inspector_code}: ${who.note}`)
      inspector = { email: who.name ?? 'Inspector', signature_data: who.signatureUrl ? await resolveSignatureDataUrl(who.signatureUrl) : null }
    } else {
      inspector = { email: profMap[insp.inspector_id]?.full_name ?? 'Inspector', signature_data: await getSig(insp.inspector_id) }
    }
    /* 🔴 A1 (23/11): `approved_by` ถูกเขียนทั้งตอนอนุมัติและตอน "ตีกลับ" (= คนที่ตีกลับ)
       ⇒ ช่องผู้อนุมัติในใบพิมพ์ต้องดูสถานะด้วย — ใบตีกลับ/รออนุมัติ ห้ามมีลายเซ็นผู้อนุมัติ */
    const approver = (insp.approval_status === 'approved' && insp.approved_by) ? { email: profMap[insp.approved_by]?.full_name ?? 'Approver', signature_data: await getSig(insp.approved_by) } : null
    // ชื่อใต้ลายเซ็น = ชื่อจริง (profiles.full_name) ไม่ใช่อีเมล — เดิมช่อง APPROVED ขึ้น "tsat4pd3" (20/10)
    const exporter = { email: profMap[userId]?.full_name ?? currentUserEmail ?? 'Exporter', signature_data: await getSig(userId) }
    const categories = await fetchCategories({ includeInactive: true })
    // วิธีตรวจ (มอง/สัมผัส/วัด) → ป้ายในคอลัมน์ Checking ของใบพิมพ์ (เดิมช่องนี้ว่างทุกแถว · 20/10)
    const methods = Object.fromEntries((await fetchCheckingMethods({ includeInactive: true })).map(m => [m.code, m.label || m.code]))
    // เลขฟอร์ม/Rev/Effective อ่านจาก Document Master กลาง (doc_control แก้ได้ที่ /doc-forms) · fallback ค่าเดิม
    const docForm = await getDocForm('pm_jig', { form_code: 'FM-JIG-003', rev: 'Rev.00', effective_date: '01/07/2020' })
    checkWriteRows(await supabaseDR.from('inspections').update({ exported_by: userId, exported_at: new Date().toISOString() }).eq('id', insp.id).select('id'), tr("บันทึกว่า export แล้ว"));
    // 🔴 ใบที่มีผลตรวจแต่จับคู่จุดตรวจไม่ได้เลย = ใบพิมพ์ไม่มีตาราง — หยุดแล้วบอก ห้ามออกใบเปล่าเงียบๆ
    if (results.length && !checkpoints.some(c => resultMap[c.id])) throw new Error('ยังโหลดจุดตรวจของใบนี้ไม่เสร็จ/ไม่พบ — รอสักครู่แล้วกด export อีกครั้ง')
    return { jig, inspection: insp, checkpoints, results: resultMap, inspector, approver, exporter, categories, docForm, methods }
  }

  const handleExport = async (kind) => {
    setExporting(kind)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const args = await buildExportArgs(user?.email)
      if (kind === 'pdf') await exportInspectionPDF(args)
      else await exportInspectionExcel(args)
    } catch (err) { toast.error(err.message) }
    finally { setExporting(false) }
  }

  return (
    /* ตั้งใจไม่ปิดเมื่อคลิกพื้นหลัง — ข้างในมีฟอร์ม NG action/re-check กันเผลอกดแล้วหาย */
    <Modal title={formatDate(insp.inspected_at)} onClose={onClose}
      sub={<span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-md)', background: insp.status === 'pass' ? 'var(--accent-dim)' : insp.status === 'fail' ? 'rgba(224,92,74,0.12)' : 'var(--bg3)', color: insp.status === 'pass' ? 'var(--accent)' : insp.status === 'fail' ? '#e05c4a' : 'var(--muted)' }}>{insp.status?.toUpperCase()}</span>
              {insp.approval_status === 'approved' && <span style={{ fontSize: 11, color: 'var(--accent)', border: '1px solid var(--accent)', padding: '2px 6px', borderRadius: 'var(--r-md)' }}>{tr('✓ อนุมัติแล้ว')}</span>}
              {insp.approval_status === 'rejected' && <span style={{ fontSize: 11, color: 'var(--red)', border: '1px solid #e05c4a', padding: '2px 6px', borderRadius: 'var(--r-md)' }}>{tr('✕ ตีกลับ')}</span>}
      </span>}
      footer={<div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* ✍️ B2 — ใบ AM ต้องบอกว่ารอใคร + ทำไมคุณกดไม่ได้ (ซ่อนปุ่มได้ ห้ามซ่อนเหตุผล) */}
          {insp.approval_status === 'pending' && amVerdict && (
            <div style={{ fontSize: 12, color: amVerdict.ok ? 'var(--text2)' : 'var(--amber)', lineHeight: 1.6 }}>
              {amVerdict.need ? <>{tr('รอ')} <b>{tr(amVerdict.need.label)}</b> {amVerdict.need.action}</> : tr("รอผู้จัดการรับทราบ")}
              {!amVerdict.ok && <div>{verdictText(amVerdict)}</div>}
              {amApprovalAssumptionText(amVerdict.assumed) && <div style={{ color: 'var(--amber)' }}>{amApprovalAssumptionText(amVerdict.assumed)}</div>}
            </div>
          )}
          {canApprove && insp.approval_status === 'pending' && !rejecting && (
            <div style={{ display: 'flex', gap: 8 }}>
              <BusyButton bare onClick={handleApprove} busy={approving} disabled={!resReady} busyLabel={tr('กำลังบันทึก...')} style={{ flex: 1, padding: '8px 0', borderRadius: 'var(--r-md)', border: '1px solid var(--accent)', background: 'var(--accent-dim)', color: 'var(--accent)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{(isAm ? tr('อนุมัติ') : tr('ยืนยันผลตรวจ'))}</BusyButton>
              <button onClick={() => setRejecting(true)} disabled={approving} style={{ padding: '8px 14px', borderRadius: 'var(--r-md)', border: '1px solid #e05c4a', background: 'rgba(224,92,74,0.08)', color: 'var(--red)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{tr('ตีกลับ')}</button>
            </div>
          )}
          {rejecting && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <textarea value={rejectReason} onChange={e => setRejectReason(e.target.value)} rows={2} placeholder={tr('ระบุเหตุผลที่ตีกลับ...')} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => { setRejecting(false); setRejectReason('') }} style={{ padding: '8px 14px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--muted)', fontSize: 12, cursor: 'pointer' }}>{tr('ยกเลิก')}</button>
                <BusyButton bare onClick={handleReject} busy={approving} busyLabel={tr('กำลังบันทึก...')} disabled={!rejectReason.trim()} style={{ flex: 1, padding: '8px 0', borderRadius: 'var(--r-md)', border: '1px solid #e05c4a', background: 'rgba(224,92,74,0.08)', color: 'var(--red)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{tr('ยืนยันตีกลับ')}</BusyButton>
              </div>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <BusyButton bare onClick={() => handleExport('pdf')} busy={exporting === 'pdf'} busyLabel={tr('กำลัง export...')} disabled={!!exporting} style={{ flex: 1, padding: '8px 0', borderRadius: 'var(--r-md)', border: '1px solid rgba(224,92,74,0.4)', background: 'rgba(224,92,74,0.1)', color: 'var(--red)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{'PDF'}</BusyButton>
            <BusyButton bare onClick={() => handleExport('excel')} busy={exporting === 'excel'} busyLabel={tr('กำลัง export...')} disabled={!!exporting} style={{ flex: 1, padding: '8px 0', borderRadius: 'var(--r-md)', border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{'Excel'}</BusyButton>
          </div>
      </div>}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {resState.err && <EmptyState kind="error" error={resState.err} onRetry={fetchResults} />}
          {results.map(r => {
            const cp = cpMap[r.checkpoint_id]
            if (!cp) return null
            const isNG = (cp.type === 'variable' || cp.type === 'measure') ? r.status === 'fail' : r.value_attribute === 'ng'
            const c = r.status ? STATUS_COLOR[r.status] : null
            return (
              <div key={r.id}>
                <div style={{ borderRadius: 'var(--r-md)', border: `1px solid ${c?.border ?? 'var(--border)'}`, background: c?.bg ?? 'var(--card)', padding: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <div>
                      <p style={{ fontSize: 13, color: 'var(--text)', fontWeight: 600, margin: 0 }}>{cp.name}{cp.axis && <span style={{ marginLeft: 4, fontSize: 11, color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 'var(--r-xs)', padding: '0 3px' }}>{cp.axis}</span>}<SafetyDeviceChip cp={cp} /></p>
                      {cp.type === 'variable' ? (
                        <p style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace', margin: '2px 0 0' }}>
                          {isXyCp(cp) ? <>X {fmt(r.value_1)} / Y {fmt(r.value_2)}</> : <>{fmt(r.value_1)} / {fmt(r.value_2)} / {fmt(r.value_3)}</>}
                          {r.avg_value != null && <span style={{ color: 'var(--text2)' }}> → Avg: <strong>{fmt(r.avg_value)}</strong></span>}
                          {cp.unit && <span style={{ marginLeft: 4 }}>{cp.unit}</span>}
                        </p>
                      ) : cp.type === 'measure' ? (
                        <p style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace', margin: '2px 0 0' }}>
                          {tr("อ่านค่า")}: <strong style={{ color: 'var(--text2)' }}>{fmt(r.value_1)}</strong>{cp.unit ? ` ${cp.unit}` : ''}
                          <span style={{ marginLeft: 6 }}>{tr('เกณฑ์')} {measureStdText(cp)}</span>
                        </p>
                      ) : (
                        <>
                          {cp.description && <p style={{ fontSize: 11, color: 'var(--muted)', whiteSpace: 'pre-line', margin: '2px 0 0' }}>{cp.description}</p>}
                          <p style={{ fontSize: 12, color: 'var(--muted)', margin: '2px 0 0' }}>{r.value_attribute?.toUpperCase()}</p>
                        </>
                      )}
                    </div>
                    {c && <span style={{ fontSize: 11, fontWeight: 700, color: c.text }}>{tr(c.label)}</span>}
                  </div>
                  {/* 📎 รูปหลักฐาน — แตะ = ซูมในแอป (A7 · 03/11) · เดิม <a target=_blank> เด้งออกจากใบที่เปิดอยู่
                      และรูปกว้างเต็มแถว (maxWidth 100%) ⇒ ใช้กล่องรูปย่อของกลางแบบเดียวกับรูปจุดตรวจ */}
                  {r.evidence_path && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                      <PointThumb url={getPublicUrl(r.evidence_path)} height={90} mobileMax={90} label={null} color="var(--red)"
                        name={`${tr("หลักฐานสภาพจริง")} · ${cp.name}`} />
                      <span style={{ fontSize: 11, color: 'var(--red)', fontWeight: 700 }}>{tr('หลักฐานสภาพจริง (แตะเพื่อซูม)')}</span>
                    </div>
                  )}
                </div>
                {isNG && <NgRecheckPanel result={r} cp={cp} onSaved={fetchResults} canRecord={canRecord} deptWrite={deptWrite} />}
              </div>
            )
          })}
          {insp.notes && <div style={{ borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--card-surf)', padding: 10 }}><p style={{ fontSize: 11, color: 'var(--muted)', margin: 0 }}>{tr('หมายเหตุ')}</p><p style={{ fontSize: 13, color: 'var(--text)', margin: '2px 0 0' }}>{insp.notes}</p></div>}
          {insp.approval_status === 'rejected' && insp.reject_reason && <div style={{ borderRadius: 'var(--r-md)', border: '1px solid rgba(224,92,74,0.3)', background: 'rgba(224,92,74,0.06)', padding: 10 }}><p style={{ fontSize: 11, color: 'var(--red)', margin: 0 }}>{tr('เหตุผลที่ตีกลับ')}</p><p style={{ fontSize: 13, color: 'var(--text)', margin: '2px 0 0' }}>{insp.reject_reason}</p></div>}
        </div>
    </Modal>
  )
}
