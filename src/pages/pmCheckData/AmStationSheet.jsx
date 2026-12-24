/* 📦 AmStationSheet ของหน้า /pm-check (แยกจาก `src/pages/PMCheckData.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับมุมมองอยู่ที่ไฟล์เดิม */
import { useState, useRef, useEffect } from 'react';
import { supabaseDR, supabase } from '../../supabaseClient';
import { loadDeptFrames } from '../../utils/jigFrames';   // รูปเครื่องแยกตามแผนก (26/11)
import { can, isActionSeeded } from '../../utils/permissions';
import { positionRank } from '../../utils/positions';
import { amBadgeGate, amOnSiteApproval, amApproveAllowed } from '../../utils/amApproval';
import { normBadgeCode, findByBadge } from '../../utils/badgeCheckin';   // 🪪 B4 — รหัสบัตร → พนักงาน (ตรงเป๊ะ · ซ้ำ = ไม่เดา)
import { toast } from '../../components/Toast';
import { pmCalcResults, calcOf, calcFormula } from '../../utils/inspectCalc';
import { findChecklist } from '../../lib/pmChecklists';
import { notifyDepartment } from '../../lib/pmNotify';
import { handleDailyPmSave } from '../../lib/pmDailyAlarm';
import { carryNgReason, okWhileMoOpen, ngReasonCheck } from '../../utils/ngReason';   // 🚩 NG ต้องมีเหตุผล (19/11)
import { loadNgHistory } from '../../lib/ngHistory';
import { teamBlockText, deptNameOf } from '../../utils/mtnTeams';
import EquipSpcModal from '../../components/EquipSpcModal';   // 📈 SPC อุปกรณ์ (26/11)
import { tr } from '../../utils/i18n';
import { loadAmCpLastDone } from '../../lib/dailyAmBoard';
import { splitDueCps } from '../../utils/amCheckFreq';
import { splitByChecker, techBadgeGate } from '../../utils/amChecker';
import { amSlotOf } from '../../lib/amMonthly';
import { loadDraft, useDraftAutosave, clearDraft } from '../../utils/formDraft';   // 📝 ร่างในเครื่อง (มือถือ · 22/10)
import DraftRestoreBar from '../../components/DraftRestoreBar';
import InspectorCodeField from '../../components/InspectorCodeField';   // ✍️ รหัสผู้ตรวจจริง (C1 · 05/11)   // ✍️ ลายเซ็นในฐานพนักงาน (C1 · 03/11)
import { AmNotDueBar, S, SAVE_WARN_INK, buildResultRows, cpFilledOf, formatDate, getPublicUrl, inspNotifLink, ngTopicsOf, overallOf, pmHasInput, stampPlansAfterCheck } from './shared';
import { AttrRow, MeasureRow, VariableRow } from './CheckRows';
import { JigSpinCheck } from './JigSpinCheck';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

/* ═══ 🧩 ใบตรวจ AM แบบสถานี — อุปกรณ์ที่ติดตั้งคู่กันตรวจในใบเดียว กดบันทึกครั้งเดียว (2026-11-23 · คำสั่ง user) ═══
   user: "robot + gripper (+ stationary + nut feeder) PM แยกทีม แต่ AM ที่ผลิตดูทั้งชุด — ไม่อยากเปิดทีละใบ"
   · จุดตรวจ = ใบ AM รายอุปกรณ์เดิม (ตั้งที่ PM Setup แท็บฝ่ายผลิต) ดึงมาเรียงเป็นหัวข้อต่ออุปกรณ์
   · บันทึก = 1 แถว inspections ต่ออุปกรณ์ (ตารางเดิม) ⇒ ประวัติ/รายงานรายเดือน/บอร์ด ใช้ของเดิมทั้งหมด
   · กฎเดียวกับใบเดี่ยวทุกข้อ: ตรวจไม่ครบ = บันทึกไม่ได้ + เด้งไปข้อที่ขาด · NG ต้องมีเหตุผล · บัตรผู้ตรวจ (สแกนครั้งเดียว) ·
     หัวหน้าบันทึกเอง = รับทราบรายวัน (B4) · NG → คิวเปิดใบซ่อมไป "ทีมเจ้าของ PM ของตัวนั้น" (B3)
   · สูตรตัดสิน/เขียนแถวใช้ของกลางชุดเดียวกับใบเดี่ยว (overallOf · buildResultRows · ngTopicsOf · stampPlansAfterCheck)
   · บันทึกล้มกลางทาง = ตัวที่บันทึกแล้วไม่บันทึกซ้ำ (savedIds) + บอกบนจอว่าล้มที่ตัวไหน
   📄 docs/modules/pm-hub-check-setup.md §🧩 สถานี AM */
export function AmStationSheet({ station, memberJigs, amDept, methodIndex, canRecord, deptWrite, amLineWrite = null, userId, userRole, fullName, myPosition,
  myEmployeeId, isSharedAccount, inspectorCode, setInspectorCode, checkedThisShift, ownerTeamOf, onSavedJig, onQueueMo, onOpenSingle, isMobileView = false,
  part = 'operator', amLineWriteOf = null, popup = false, onDirty = null }) {
  /* 🔧 part (01/12 · utils/amChecker.js): 'operator' = ใบสถานีของพนักงาน (ตัดข้อช่างออก) ·
     'tech' = ใบงานช่างแบบตามงาน (เฉพาะข้อช่างของเครื่องที่ช่างเลือก · บัตรต้องเป็นช่าง · ใบบันทึก `am_part='tech'`) */
  const isTechPart = part === 'tech'
  const [sec, setSec] = useState({ key: '', status: 'loading', list: [], err: '' })   // list: [{ jig, checklistId, cps, ngHist }]
  const [results, setResults] = useState({})
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedIds, setSavedIds] = useState(() => new Set())
  const rowRefs = useRef({})
  /* 🖼️ รูปเครื่อง + หมุดจุดตรวจ ต่อเครื่อง (25/11 · feedback หน้างาน "ใบรวมมองไม่เห็นรูปที่จะตรวจ")
     ตัววาดตัวเดียวกับใบเดี่ยว `JigSpinCheck` · เฟรม = jig_images (ไม่มี → image_path เป็นเฟรมเดียว)
     อ่านรูปไม่ได้ = ใบยังตรวจ/บันทึกได้ + เขียนบอกบนจอ (ไม่ล้มทั้งใบ) */
  const [framesByJig, setFramesByJig] = useState({ key: '', map: {}, err: '' })
  const [activeCp, setActiveCp] = useState(null)
  const [showNdJig, setShowNdJig] = useState(() => new Set())
  const [spcCp, setSpcCp] = useState(null)   // 📈 หน้าต่างกราฟ SPC ของข้อ (26/11)   // 🗓️ เครื่องที่กางข้อ "ยังไม่ถึงรอบ" มาตรวจเพิ่ม
  /* 🚫 ใบรวมสถานี = งาน AM ล้วน — ไม่มีจุดชิม (Shim Record) ไม่แตะ PM (26/11 · คำสั่ง user
     "สถานีจะใช้แค่กับ am ไม่ยุ่งกับ pm/shim record เพราะ shim record เป็นงานของส่วนช่าง") · ห้ามเติมกลับ (มีด่าน) */
  const [wideScreen, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1180px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1180px)')
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const wide = wideScreen && !popup   // อยู่ใน popup 560 = วางซ้อนกันเสมอ (24/12 · UI §6.73)
  const memberKey = memberJigs.map(j => j.id).join(',')
  const loadKey = `${station.id}|${memberKey}|${amDept}|${part}`
  /* 📝 ร่างในเครื่อง (มือถือ · 23/11 · ชุดเดียวกับใบเดี่ยว utils/formDraft.js) — คีย์ = สถานี|สมาชิก|ทีม|คนกรอก
     เก็บ savedIds ด้วย: บันทึกได้บางเครื่องแล้วแอปปิด → กู้คืนแล้วตัวที่บันทึกแล้วไม่บันทึกซ้ำ
     จอคอมไม่โหลด/ไม่วาดแถบ (pendingDraft ตั้งเฉพาะมือถือ) */
  const [pendingDraft, setPendingDraft] = useState(null)
  const draftKey = isMobileView && userId ? `amst:${loadKey}:${userId}` : null

  useEffect(() => {
    let alive = true
    setSec({ key: loadKey, status: 'loading', list: [], err: '' }); setResults({}); setSavedIds(new Set()); setShowNdJig(new Set())
    ;(async () => {
      try {
        const list = []
        for (const jig of memberJigs) {
          const cl = await findChecklist(jig.id, 'mtn', amDept)
          const { data, error } = cl
            ? await supabaseDR.from('jig_checkpoints').select('*').eq('checklist_id', cl.id).order('sort_order')
            : { data: [], error: null }
          if (error) throw error
          const ngHist = await loadNgHistory(jig).catch(e => ({ byCp: {}, machine: null, error: String(e?.message || e) }))
          // 🗓️ รอบตรวจรายหัวข้อ AM (26/11) — cps = ข้อที่ถึงรอบกะนี้ · allCps = ทั้งใบ · อ่านประวัติไม่ได้ = ทุกข้อถึงรอบ + บอก
          // 🔧 01/12 — แยกข้อพนักงาน/ข้อช่าง: ใบนี้เห็นเฉพาะส่วนของตัวเอง · ข้อช่างนับรอบจากใบช่างเท่านั้น
          const sp0 = splitByChecker(data ?? [])
          const all = isTechPart ? sp0.tech : sp0.operator
          const ld = all.length ? await loadAmCpLastDone(all, new Date(), { part: isTechPart ? 'tech' : null }) : { map: new Map(), error: null }
          const sp = splitDueCps(all, amSlotOf(new Date()), ld.map)
          list.push({ jig, checklistId: cl?.id ?? null, cps: sp.due, allCps: all, notDue: sp.notDue, freqErr: ld.error ? String(ld.error) : '', ngHist,
            otherN: isTechPart ? sp0.operator.length : sp0.tech.length })
        }
        // รูปแยกตามแผนก (26/11 · utils/jigFrames.js) — เห็นเฉพาะชุดรูปของทีม AM นี้
        const imgRes = await loadDeptFrames(memberJigs.map(j => j.id), amDept)
        if (!alive) return
        const fmap = {}
        for (const j of memberJigs) {
          let fr = (imgRes.rows ?? []).filter(im => im.jig_id === j.id).map(im => ({ id: im.id, url: getPublicUrl(im.image_path) }))
          if (!fr.length && j.image_path) fr = [{ id: 'legacy', url: getPublicUrl(j.image_path) }]
          fmap[j.id] = fr
        }
        setFramesByJig({ key: loadKey, map: fmap, err: imgRes.error ? (imgRes.error.message || String(imgRes.error)) : '' })
        const init = {}
        list.forEach(m => m.allCps.forEach(c => { init[c.id] = { v1: '', v2: '', v3: '', attr: '', note: '', mval: '', reason: '', reasonAccepted: false } }))
        setResults(init)
        setSec({ key: loadKey, status: 'ok', list, err: '' })
        const dr = draftKey ? loadDraft(draftKey) : null
        setPendingDraft(dr && (pmHasInput(dr.data?.results, dr.data?.notes) || dr.data?.savedIds?.length) ? dr : null)
      } catch (e) {
        if (alive) setSec({ key: loadKey, status: 'error', list: [], err: e?.message || String(e) })   // อ่านไม่ได้ ≠ ไม่มีจุดตรวจ
      }
    })()
    return () => { alive = false }
  }, [loadKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const carryOf = (m, cpId) => { const h = m.ngHist?.byCp?.[cpId]; return h ? carryNgReason({ prev: h.prev, mo: h.mo, machine: m.ngHist.machine }) : null }
  const okWarnOf = (m, cpId) => { const h = m.ngHist?.byCp?.[cpId]; return h ? okWhileMoOpen({ attr: 'ok', mo: h.mo, machine: m.ngHist.machine }) : null }
  const secList = sec.list.map(m => (showNdJig.has(m.jig.id) ? { ...m, cps: m.allCps } : m))   // 🗓️ กางข้อที่ยังไม่ถึงรอบ = ตรวจเพิ่ม
  const pendingAll = secList.filter(m => !savedIds.has(m.jig.id))
  const pending = pendingAll.filter(m => m.cps.length > 0)            // เครื่องที่ไม่มีข้อถึงรอบกะนี้ = ไม่ต้องบันทึกใบ
  const allCps = pending.flatMap(m => m.cps)
  const calcRes = pmCalcResults(allCps, results)
  const missingList = pending.flatMap(m => m.cps.map((cp, i) => (!cpFilledOf(cp, calcRes[cp.id]) ? { m, cp, no: i + 1 } : null)).filter(Boolean))
  const noCl = pendingAll.filter(m => !m.allCps.length)

  const allSavedNow = secList.length > 0 && pending.length === 0 && noCl.length === 0
  const liveDraftKey = draftKey && sec.status === 'ok' && sec.key === loadKey ? draftKey : null
  const stDirty = !!liveDraftKey && !pendingDraft && !allSavedNow && (pmHasInput(results, notes) || savedIds.size > 0)
  const hasEntry = !allSavedNow && pmHasInput(results, notes)
  useEffect(() => { onDirty?.(hasEntry) }, [hasEntry]) // eslint-disable-line react-hooks/exhaustive-deps
  useDraftAutosave(liveDraftKey, { results, notes, savedIds: [...savedIds] }, stDirty)
  const restoreDraft = () => {
    const d = pendingDraft?.data; if (!d) return
    // เติมเฉพาะจุดตรวจที่ยังมีอยู่ (จุดที่ถูกลบออกจากเช็คลิสต์ทีหลังไม่เอากลับ) · savedIds เฉพาะสมาชิกปัจจุบัน
    setResults(prev => { const n = { ...prev }; Object.entries(d.results || {}).forEach(([k, v]) => { if (k in n) n[k] = { ...n[k], ...v } }); return n })
    if (d.notes) setNotes(d.notes)
    const ids = new Set(secList.map(m => m.jig.id))
    const sv = (d.savedIds || []).filter(id => ids.has(id))
    if (sv.length) setSavedIds(new Set(sv))
    setPendingDraft(null)
  }
  const discardDraft = () => { if (draftKey) clearDraft(draftKey); setPendingDraft(null) }

  const jumpTo = (cpId) => { const el = rowRefs.current[cpId]; if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
  const shortName = (jig) => jig.machine_no || jig.jig_no || jig.name

  const save = async () => {
    if (sec.status !== 'ok' || sec.key !== loadKey) { toast.error(tr("ข้อมูลจุดตรวจยังโหลดไม่เสร็จ — รอสักครู่แล้วกดบันทึกใหม่")); return }
    if (!canRecord) { toast.error(tr("ไม่มีสิทธิ์บันทึกผลตรวจ AM")); return }
    if (deptWrite && !deptWrite.ok) { toast.info(teamBlockText(deptWrite, tr("งานตรวจของทีมนี้"))); return }
    if (noCl.length) { toast.error(`${tr("บันทึกไม่ได้ —")} ${noCl.map(m => m.jig.name).join(', ')} ${isTechPart ? tr("ไม่มีข้อช่างตรวจ (ตั้งที่ PM Setup แท็บฝ่ายผลิต)") : tr("ยังไม่มีจุดตรวจ AM (ตั้งที่ PM Setup แท็บฝ่ายผลิต)")}`); return }
    if (missingList.length) {
      const txt = missingList.slice(0, 8).map(x => `${shortName(x.m.jig)} ข้อ ${x.no}`).join(', ')
      toast.error(`${tr("บันทึกไม่ได้ — ยังไม่ได้ตรวจ")} ${missingList.length} ${tr("จุด (")}${txt}${missingList.length > 8 ? ' …' : ''}${tr(") — ตรวจให้ครบทุกข้อก่อน")}`)
      jumpTo(missingList[0].cp.id); return
    }
    {
      const bad = []
      pending.forEach(m => m.cps.forEach((cp, i) => {
        if (cp.type === 'variable' || cp.type === 'measure') return
        const r = calcRes[cp.id] ?? {}
        const chk = ngReasonCheck({ attr: r.attr, text: r.reason, carry: carryOf(m, cp.id), accepted: !!r.reasonAccepted })
        if (!chk.ok) bad.push({ cp, txt: `${shortName(m.jig)} ข้อ ${i + 1} ${cp.name}: ${chk.blockText}` })
      }))
      if (bad.length) { toast.error(`${tr('ยังบันทึกไม่ได้')} — ${bad.length} ${tr('ข้อที่ติ๊ก NG ไม่มีเหตุผล')}\n${bad.slice(0, 3).map(b => b.txt).join('\n')}`); jumpTo(bad[0].cp.id); return }
    }
    setSaving(true)
    try {
      // 🪪 บัตรผู้ตรวจ — สแกนครั้งเดียวใช้ทั้งใบ (กฎตัดสินชุดเดียวกับใบเดี่ยว `amBadgeGate`)
      const raw = inspectorCode.trim()
      let hits = 0, loadError = false, badgeEmp = null
      if (normBadgeCode(raw)) {
        const { data: rows, error: eEmp } = await supabase.from('employees')
          .select('id, employee_id_code, name, position, staff_kind').in('employee_id_code', [...new Set([raw, normBadgeCode(raw)])])
        loadError = !!eEmp
        hits = (rows ?? []).filter(e => normBadgeCode(e.employee_id_code) === normBadgeCode(raw)).length
        badgeEmp = findByBadge(rows ?? [], raw)
      }
      const gate = amBadgeGate({ code: raw, employee: badgeEmp, hits, loadError, kind: 'AM' })
      if (!gate.ok) { toast.error(gate.text); return }
      // 🔧 ใบงานช่าง: บัตรต้องเป็น "ช่าง" ในทะเบียนพนักงาน (01/12 · user เลือก) — พนักงานตรวจแทนไม่ได้อีก
      if (isTechPart) { const tg = techBadgeGate({ employee: badgeEmp, code: raw }); if (!tg.ok) { toast.error(tr(tg.text)); return } }
      // ใบงานช่างครอบหลายไลน์ได้ ⇒ รับทราบหน้าเครื่องได้เมื่อทุกเครื่องอยู่ในไลน์ที่เราแก้ได้ (ด่าน A4 ชุดเดียวกับใบเดี่ยว)
      const lineOk = amLineWriteOf ? pending.every(m => amLineWriteOf(m.jig.line_name)?.ok !== false) : amLineWrite?.ok !== false
      const onSite = amOnSiteApproval({
        inspectorRank: positionRank(badgeEmp.position), approverRank: positionRank(myPosition),
        isSelf: myEmployeeId === undefined ? null : (!!myEmployeeId && badgeEmp.id === myEmployeeId),
        canApprove: amApproveAllowed({ can: (r, a) => can(r, a, userRole), isSeeded: isActionSeeded }) && deptWrite?.ok !== false && lineOk,
        isShared: !!isSharedAccount,
      })
      const approvalPatch = onSite.approve ? { approval_status: 'approved', approved_by: userId, approved_at: new Date().toISOString() } : {}

      const done = []          // [{ m, insp, overall, ngTopics }]
      let failMsg = ''
      for (const m of pending) {
        const overall = overallOf(m.cps, calcRes)
        const { data: insp, error: e1 } = await supabaseDR.from('inspections').insert({
          jig_id: m.jig.id, checklist_id: m.checklistId, inspector_id: userId, status: overall,
          notes: [notes.trim(), isTechPart ? '[งานช่าง AM]' : `[สถานี AM: ${station.name}]`].filter(Boolean).join(' '),
          inspector_code: raw || null, ...approvalPatch, ...(isTechPart ? { am_part: 'tech' } : null),
        }).select().single()
        if (e1) { failMsg = `${m.jig.name}: ${e1.message}`; break }
        const { error: e2 } = await supabaseDR.from('inspection_results').insert(buildResultRows(insp.id, m.cps, calcRes, (id) => carryOf(m, id)?.text || ''))
        if (e2) {
          const { data: gone, error: eDel } = await supabaseDR.from('inspections').delete().eq('id', insp.id).select('id')
          failMsg = `${m.jig.name}: บันทึกผลรายจุดไม่สำเร็จ ${e2.message}${(eDel || !gone?.length) ? ' — ⚠️ และลบหัวใบค้างไม่สำเร็จ แจ้ง admin' : ''}`
          break
        }
        done.push({ m, insp, overall, ngTopics: ngTopicsOf(m.cps, calcRes) })
      }

      // ผลข้างเคียงรายอุปกรณ์ที่บันทึกสำเร็จ (ชุดเดียวกับใบเดี่ยว)
      const planErrs = []
      for (const d of done) {
        if (d.overall === 'fail') {
          notifyDepartment(amDept, {
            event: 'am_inspection_ng', title: 'พบผลตรวจไม่ผ่าน (NG)', body: `${d.m.jig.name} — ${formatDate(d.insp.inspected_at)} · สถานี ${station.name}`,
            type: 'error', refTable: 'inspections', refId: d.insp.id, link: inspNotifLink(amDept, d.m.jig.id), lineName: d.m.jig.line_name || null,
          }).catch(() => {})
        }
        if (!isTechPart && d.overall !== 'pending' && d.m.checklistId) {   // ใบช่างไม่เลื่อนรอบแผนของใบ AM (เฉพาะใบพนักงาน)
          const pe = await stampPlansAfterCheck(d.m.checklistId)
          if (pe) planErrs.push(`${shortName(d.m.jig)}: ${pe}`)
        }
        handleDailyPmSave({ jig: d.m.jig, department: amDept, overall: d.overall, ngTopics: d.ngTopics }).catch(() => {})
        onSavedJig?.(d.m.jig.id, d.overall)
      }
      if (planErrs.length) toast.error(`${tr('บันทึกผลตรวจสำเร็จ แต่เลื่อนรอบแผนไม่สำเร็จ')}: ${planErrs.join(' · ')}`)
      setSavedIds(prev => { const n = new Set(prev); done.forEach(d => n.add(d.m.jig.id)); return n })

      if (failMsg) {
        toast.error(`${tr('บันทึกแล้ว')} ${done.length}/${pending.length} ${tr('เครื่อง · ล้มที่')} ${failMsg} — ${tr('กดบันทึกอีกครั้งเพื่อบันทึกตัวที่เหลือ (ตัวที่บันทึกแล้วไม่ซ้ำ)')}`)
      } else {
        const what = isTechPart ? tr('บันทึกงานช่าง') : `${tr('บันทึกสถานี')} ${station.name}`
        toast.success(onSite.approve
          ? `${what} ${tr('ครบ')} ${done.length} ${tr('เครื่อง — ผู้ตรวจ')} ${badgeEmp?.name || raw} · ${fullName || tr('คุณ')} ${tr('ทวนสอบ/รับทราบแล้ว')}`
          : `${what} ${tr('ครบ')} ${done.length} ${tr('เครื่อง — ผู้ตรวจ')} ${badgeEmp?.name || raw}`)
        if (!onSite.approve && onSite.text) toast.info(onSite.text)
        setNotes('')
        if (draftKey) clearDraft(draftKey)
      }
      // 🔧 B3 — NG ทุกตัว ⇒ คิวเปิดใบซ่อม (หรือเขียนเหตุผล) ไปทีมเจ้าของ PM ของตัวนั้น
      const ngItems = done.filter(d => d.overall === 'fail' && d.ngTopics.length)
        .map(d => ({ insp: d.insp, ngTopics: d.ngTopics, jig: d.m.jig, team: ownerTeamOf(d.m.jig) }))
      if (ngItems.length) onQueueMo?.(ngItems)
    } catch (err) {
      toast.error(err?.message || String(err))
    } finally { setSaving(false) }
  }

  if (sec.status === 'loading' || sec.key !== loadKey) return <div style={{ padding: 24, color: 'var(--muted)', textAlign: 'center' }}>{tr('กำลังโหลดจุดตรวจของสถานี…')}</div>
  if (sec.status === 'error') return <div style={{ padding: 16, color: 'var(--amber)' }}>{tr('อ่านจุดตรวจของสถานีไม่ได้')}: {sec.err}</div>

  const totalCps = allCps.length
  const doneCps = totalCps - missingList.length
  const allSaved = secList.length > 0 && pending.length === 0 && noCl.length === 0
  return (
    <div>
      {spcCp && <EquipSpcModal cp={spcCp.cp} jigName={spcCp.jigName} onClose={() => setSpcCp(null)} />}
      <div style={{ marginBottom: 12, padding: '10px 12px', borderRadius: 'var(--r-md)', background: 'var(--accent-dim)', border: '1px solid var(--border2)' }}>
        {isTechPart ? (<>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}><Icon glyph="🔧" size="1em" /> {tr('งานช่าง AM')} · {secList.length} {tr('เครื่อง')}</div>
          <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>
            {tr('เฉพาะข้อช่างตรวจของเครื่องที่เลือก · สแกนบัตรช่างครั้งเดียว กดบันทึกครั้งเดียว — ระบบแยกเก็บผลรายเครื่อง (ใบช่าง)')}
          </div>
        </>) : (<>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}><Icon glyph="🧩" size="1em" /> {tr('สถานี')} {station.name}</div>
          <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>
            {station.line_name} · {secList.length} {tr('เครื่อง ตรวจในใบเดียว กดบันทึกครั้งเดียว — ระบบแยกเก็บผลรายเครื่อง')}
          </div>
        </>)}
      </div>
      <DraftRestoreBar draft={pendingDraft} what={`${tr('ใบสถานี')} ${station.name}`} onRestore={restoreDraft} onDiscard={discardDraft} />
      {framesByJig.key === loadKey && framesByJig.err && (
        <div style={{ fontSize: 12, color: 'var(--amber)', marginBottom: 8 }}>⚠ {tr('โหลดรูปเครื่องไม่สำเร็จ — ตรวจตามรายการได้ตามปกติ')} ({framesByJig.err})</div>
      )}
      {!allSaved && (
        <div style={{ position: 'sticky', top: 0, zIndex: 3, background: 'var(--card)', padding: '6px 0', marginBottom: 8, fontSize: 12.5, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <b>{tr('ตรวจแล้ว')} {doneCps}/{totalCps}</b>
          {missingList.length > 0 && <span style={{ color: 'var(--amber)' }}>· {tr('เหลือ')} {missingList.length}</span>}
          {missingList.slice(0, 10).map(x => (
            <button key={x.cp.id} type="button" onClick={() => jumpTo(x.cp.id)} title={x.cp.name}
              style={{ height: 22, padding: '0 8px', borderRadius: 11, border: '1px solid var(--border2)', background: 'var(--bg3)', color: 'var(--text2)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
              {shortName(x.m.jig)} · {x.no}
            </button>
          ))}
        </div>
      )}
      {secList.map((m, mi) => {
        const saved = savedIds.has(m.jig.id)
        const shift = checkedThisShift?.[m.jig.id]
        const owner = ownerTeamOf(m.jig)
        return (
          <section key={m.jig.id} style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 'var(--r-md)', background: 'var(--bg3-surf)', border: '1px solid var(--border)', marginBottom: 8, flexWrap: 'wrap' }}>
              <b style={{ fontSize: 13.5, color: 'var(--text)' }}>{mi + 1}. {m.jig.name}</b>
              {owner && <span style={{ fontSize: 11, color: 'var(--muted)' }}>· {tr('PM โดย')} {deptNameOf(owner) || owner}</span>}
              {isTechPart && m.jig.line_name && <span style={{ fontSize: 11, color: 'var(--muted)' }}>· {m.jig.line_name}</span>}
              {shift && <span style={{ fontSize: 11, fontWeight: 700, color: shift === 'fail' ? 'var(--red)' : shift === 'pass' ? 'var(--green)' : 'var(--amber)' }}>· {isTechPart ? tr('พนักงานกะนี้') : tr('กะนี้')} {shift === 'fail' ? 'NG' : shift === 'pass' ? tr('ตรวจแล้ว') : tr('ไม่ครบ')}</span>}
              {!isTechPart && m.otherN > 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}>· <Icon glyph="🔧" size="1em" /> {tr('ข้อช่าง')} {m.otherN} {tr('ข้อ (ช่างบันทึกที่แท็บงานช่าง)')}</span>}
              <span style={{ flex: 1 }} />
              {saved && <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--green)' }}>✓ {tr('บันทึกแล้ว')}</span>}
              {onOpenSingle && <button type="button" onClick={() => onOpenSingle(m.jig.id)} style={{ fontSize: 11.5, padding: '3px 9px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text2)', cursor: 'pointer' }}>{tr('ประวัติเครื่องนี้')}</button>}
            </div>
            {m.ngHist?.error && <div style={{ fontSize: 11.5, color: 'var(--amber)', margin: '0 0 6px' }}>⚠ {tr('อ่านประวัติการตรวจครั้งก่อนไม่ได้ — ต้องพิมพ์เหตุผล NG เอง')}</div>}
            {!saved && !m.allCps.length && <div style={{ fontSize: 12.5, color: 'var(--amber)' }}>{tr('เครื่องนี้ยังไม่มีจุดตรวจ AM — ตั้งที่ PM Setup แท็บฝ่ายผลิต')}</div>}
            {!saved && (m.notDue.length > 0 || m.freqErr) && (
              <AmNotDueBar notDue={m.notDue} err={m.freqErr} shown={showNdJig.has(m.jig.id)}
                onToggle={() => setShowNdJig(prev => { const n = new Set(prev); n.has(m.jig.id) ? n.delete(m.jig.id) : n.add(m.jig.id); return n })} />
            )}
            {!saved && m.allCps.length > 0 && !m.cps.length && <div style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 6px' }}>{tr('กะนี้ไม่มีข้อที่ถึงรอบตรวจของเครื่องนี้ — ไม่ต้องบันทึก')}</div>}
            {(() => {
            const frames = framesByJig.key === loadKey ? (framesByJig.map[m.jig.id] || []) : []
            const showPhoto = !saved && m.cps.length > 0 && frames.length > 0
            const rowsOnly = !saved && m.cps.map((cp, idx) => {
              const r = results[cp.id] ?? {}
              const row = cp.type === 'variable' ? (
                <VariableRow cp={cp} idx={idx} r={calcRes[cp.id] ?? { v1: '', v2: '', v3: '' }} onChange={v => setResults(p => ({ ...p, [cp.id]: v }))} methodIndex={methodIndex} onSpc={() => setSpcCp({ cp, jigName: m.jig.name })}
                  calcText={calcOf(cp) ? calcFormula(calcOf(cp), id => { const k = m.cps.findIndex(c => c.id === id); return k < 0 ? '?' : `${tr('ข้อ')} ${k + 1}` }) : null} />
              ) : cp.type === 'measure' ? (
                <MeasureRow cp={cp} idx={idx} r={r.mval !== undefined ? r : { mval: '' }} onChange={v => setResults(p => ({ ...p, [cp.id]: v }))} methodIndex={methodIndex} onSpc={() => setSpcCp({ cp, jigName: m.jig.name })} />
              ) : (
                <AttrRow cp={cp} idx={idx} methodIndex={methodIndex} value={r.attr ?? ''} note={r.note ?? ''}
                  onChangeAttr={v => setResults(p => ({ ...p, [cp.id]: { ...p[cp.id], attr: v } }))}
                  onChangeNote={v => setResults(p => ({ ...p, [cp.id]: { ...p[cp.id], note: v } }))}
                  reason={r.reason ?? ''} onChangeReason={v => setResults(p => ({ ...p, [cp.id]: { ...p[cp.id], reason: v } }))}
                  carry={carryOf(m, cp.id)} accepted={!!r.reasonAccepted}
                  onAccept={() => setResults(p => ({ ...p, [cp.id]: { ...p[cp.id], reasonAccepted: true, reason: carryOf(m, cp.id)?.text || '' } }))}
                  okWarn={okWarnOf(m, cp.id)} />
              )
              return <div key={cp.id} ref={el => { rowRefs.current[cp.id] = el }} onClickCapture={() => setActiveCp(cp.id)} style={{ scrollMarginTop: 60 }}>{row}</div>
            })
            const rows = rowsOnly
            if (!showPhoto) return rows
            const mine = activeCp && m.cps.some(c => c.id === activeCp) ? activeCp : null
            const viewer = (
              <JigSpinCheck frames={frames} checkpoints={m.cps} results={calcRes} activeCpId={mine}
                onPinClick={(id) => { setActiveCp(id); jumpTo(id) }} maxH={wide ? 480 : 300} compact={!wide} />
            )
            /* จอกว้าง = รูปซ้ายค้างไว้ระหว่างเลื่อนรายการของเครื่องนั้น · จอแคบ = รูปอยู่บนหัวรายการ (แบบใบเดี่ยว) */
            return wide ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 5fr) minmax(0, 6fr)', gap: 14, alignItems: 'start' }}>
                <div style={{ position: 'sticky', top: 44 }}>{viewer}</div>
                <div>{rows}</div>
              </div>
            ) : <>{viewer}{rows}</>
            })()}
          </section>
        )
      })}
      {allSaved ? (
        <div style={{ padding: 14, textAlign: 'center', color: 'var(--green)', fontWeight: 800 }}>✓ {isTechPart ? tr('บันทึกงานช่างครบทุกเครื่องที่เลือกแล้ว') : tr('บันทึกครบทุกเครื่องในสถานีแล้ว')}</div>
      ) : (<>
        <InspectorCodeField value={inspectorCode} onChange={setInspectorCode} required style={{ marginTop: 8 }} />
        <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder={tr('หมายเหตุ (ถ้ามี)...')} style={{ marginTop: 8 }} />
        <BusyButton bare onClick={save} busy={saving} busyLabel={tr('กำลังบันทึก...')} disabled={!canRecord}
          style={{ ...S.saveBtn, background: missingList.length ? 'var(--accent2)' : 'var(--accent)', color: missingList.length ? SAVE_WARN_INK : 'var(--accent-ink)', opacity: (saving || !canRecord) ? 0.6 : 1 }}>
          {!canRecord ? tr('ไม่มีสิทธิ์บันทึกผลตรวจ AM')
            : missingList.length ? `${tr('ยังบันทึกไม่ได้ — ยังไม่ตรวจ')} ${missingList.length} ${tr('จุด')}` : `${isTechPart ? tr('บันทึกงานช่าง') : tr('บันทึกทั้งสถานี')} (${pending.length} ${tr('เครื่อง')})`}
        </BusyButton>
      </>)}
    </div>
  )
}
