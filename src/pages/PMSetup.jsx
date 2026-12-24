import { useContext, useMemo, useCallback, useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMergeParams } from '../utils/useTabParam';
import { AnimatePresence } from 'framer-motion';
import { supabaseDR } from '../supabaseClient';
import { invalidateTable } from '../utils/masterInvalidate';
import { UserContext } from '../App';
import { can } from '../utils/permissions';
import { toast } from '../components/Toast';
import { DEPT_LABEL } from '../lib/pmSchedule';
import { pmTeamsSync, teamKindOf, clearPmTeamsCache, loadPmTeams, isAmTeam, teamKind } from '../utils/pmTeams';
import { useProductionLinesState } from '../utils/useProductionLines';
import { pmTeamsForUser, canWriteTeam, teamBlockText } from '../utils/mtnTeams';
import { findChecklist } from '../lib/pmChecklists';
import { fetchCategories, fetchCheckingMethods } from '../lib/pmTaxonomy';
import TaxonomyManagerModal from '../components/TaxonomyManagerModal';
import { checkWrite } from '../utils/dbWrite';
import { orphanImagePaths } from '../utils/jigImageRefs';   // 🖼️ นับผู้อ้างรูปก่อนลบ (รูปจุดตรวจถูกแชร์ตอนคัดลอกแผน PM)
import { fetchAllPages, fetchByIds } from '../utils/fetchByIds';
import SearchInput from '../components/SearchInput';   // ช่องกรองลิสต์ = ของกลาง (UI-STANDARD §4)
import { lineKnownSet, equipStatusOf, filterEquipRows, groupEquipRowsByLine } from '../utils/pmEquipList';
import LineScopeSelect from '../components/LineScopeSelect';
import Segmented from '../components/Segmented';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import SearchSelect from '../components/SearchSelect';
import OverflowMenu from '../components/OverflowMenu';
import { tr } from '../utils/i18n';
import InfoMore from '../components/InfoMore';   // ⋯ ปุ่มตายตัว ≤2 (UI §6.35)
import { askConfirm } from '../utils/askConfirm';
import { loadDeptFrames, ownsFrame } from '../utils/jigFrames';
import { deleteMode } from '../utils/sharedEquipment';
import { isRetiredJig, jigDeleteDecision, countJigInspections, retireJig } from '../utils/jigRetire';   // 🗄️ เคยตรวจแล้ว = ปลดระวาง ห้ามลบ (20/12)
import { S } from './pmSetup/shared';
import { EquipmentTable } from './pmSetup/EquipmentTable';
import { EquipmentModal } from './pmSetup/EquipmentModal';
import Icon from '../components/Icon';
// picker กลาง (single-source audit 2026-09-07) — ไลน์/เครื่อง/พาร์ท/กระบวนการ อ่านจากทะเบียน ไม่พิมพ์เอง
// 🧩 ชิ้นส่วนกลางของ "ตั้งค่าจุดตรวจ" — ใช้ร่วมกับ QA /qa-setup (ระบบเดียว เรียนครั้งเดียว · 15/10)

// ─── PMSetup (main) ───────────────────────────────────────────────────────────
export default function PMSetup() {
  const { role, mtnTeams: userMtnTeams, sections: scopeSecs, allUnits } = useContext(UserContext)
  const canSetup = can('pm', 'setup', role)
  // ทีมช่างของ user — ใช้ล็อกไม่ให้แก้ master ของทีมอื่น (ดู CLAUDE.md "ใครเป็นเจ้าของ คนนั้นแก้")
  const pmUserTeams = useMemo(() => pmTeamsForUser(userMtnTeams, scopeSecs), [userMtnTeams, scopeSecs])   // + ทีม PM อย่างเดียว (PD TECH · 22/12)
  const [searchParams] = useSearchParams()
  const setParams = useMergeParams()
  const department = searchParams.get('dept') || 'maintenance'
  /* 🔐 ชั้นที่ 3 ฝั่งช่าง — ทีมที่เปิดอยู่มาจาก `?dept=` ตรงๆ ⇒ เดิมสลับ URL แล้วแก้อุปกรณ์/
     แผน PM/ชนิดทีม ของทีมอื่นได้ (audit 15/10) · `pmUserTeams` คำนวณไว้แล้วแต่ส่งเข้าแค่ modal taxonomy
     🔴 ไม่ผูกทีม = ไม่บล็อก (ไม่รู้ ≠ ปฏิเสธ) */
  const deptWrite = useMemo(() => canWriteTeam(pmUserTeams, department, { allUnits, role }),
    [pmUserTeams, department, allUnits, role])
  /* 🔴 ย้าย/คัดลอกรายการตรวจ = **เขียนลงทีมปลายทาง** ⇒ ต้องถามด่านของทีมนั้นด้วย ไม่ใช่แค่ทีมที่เปิดอยู่
     (เดิมเช็คแค่ต้นทาง: ช่างทีมเราย้ายรายการตรวจ + ประวัติการตรวจทั้งก้อนเข้าไปในทีมอื่นได้) */
  const teamWriteOf = useCallback((key) => canWriteTeam(pmUserTeams, key, { allUnits, role }),
    [pmUserTeams, allUnits, role])
  const [jigs, setJigs] = useState([])
  const [cpCounts, setCpCounts] = useState({})
  const [pinFlags, setPinFlags] = useState({})
  const [amRegistered, setAmRegistered] = useState(null) // Set(jig_id) ที่ลงทะเบียน AM แล้ว (null = ไม่ใช่แท็บ AM)
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editJig, setEditJig] = useState(null)
  const [categories, setCategories] = useState([])
  const [methods, setMethods] = useState([])
  const [taxModal, setTaxModal] = useState(null) // 'category' | 'method' | null
  const [teams, setTeams] = useState(pmTeamsSync()) // ทีมช่าง data-driven (mtn_teams)

  /* สลับชนิดงานของทีม AM ⇄ PM — เก็บเป็น "ข้อมูล" (mtn_teams.kind) ไม่ใช่เงื่อนไขในโค้ด
     ผลทันที: สิทธิ์ที่ใช้บันทึกผลตรวจของทีมนี้สลับระหว่าง am:record / pm:record + คำอธิบายบนหน้าจอ
     ⚠️ mtn_teams อยู่ DR project → ต้องใช้ supabaseDR (กฎ 2 project ใน CLAUDE.md) */
  const toggleTeamKind = async () => {
    /* 🔴 เปลี่ยน AM⇄PM = ย้ายว่า "ทีมนี้ใช้คีย์ไหนบันทึกผลตรวจ" — แตะสิทธิ์ของทีมอื่นโดยตรง */
    if (!deptWrite.ok) { toast.info(teamBlockText(deptWrite, tr("ชนิดงานของทีมนี้"))); return }
    const cur = teamKindOf(department)
    const next = cur === 'am' ? 'pm' : 'am'
    const name = teams.find(t => t.key === department)?.label ?? department
    if (!await askConfirm(`${tr("เปลี่ยน")} "${name}" ${tr("จาก")} ${cur.toUpperCase()} → ${next.toUpperCase()}?\n\n`
      + (next === 'am' ? tr("AM = พนักงานหน้างานตรวจเองทุกต้นกะ") : tr("PM = ช่าง (technician/engineer) ตรวจตามรอบเวลา/ยอดผลิต/เงื่อนไข"))
      + `\n${tr("มีผลกับสิทธิ์ที่ใช้บันทึกผลตรวจของทีมนี้")} (${next}:record)`)) return
    const { error } = await supabaseDR.from('mtn_teams').update({ kind: next }).eq('key', department)
    if (error) return toast.error((tr('เปลี่ยนไม่สำเร็จ') + ': ') + error.message)
    clearPmTeamsCache()
    setTeams(await loadPmTeams())
    toast.success(`${tr("ตั้งเป็น")} ${next.toUpperCase()} ${tr("แล้ว")}`)
  }
  useEffect(() => { loadPmTeams().then(setTeams) }, [])

  const loadTaxonomy = () => {
    fetchCategories().then(setCategories)
    fetchCheckingMethods().then(setMethods)
  }
  useEffect(() => { loadTaxonomy() }, [])

  // ⚠️ ต้อง merge — เขียน setSearchParams({dept}) ตรงๆ จะล้าง ?tab= ของ PmHub แล้วจอเด้งไปแท็บแรก
  const setDept = (d) => setParams({ dept: d })

  /* 🔴 13/10 — เดิม select('*') + ไม่เช็ค error + `.in(clIds)` ยาว + ไม่มี paging (กฎเหล็ก DB ข้อ 1/5/11)
     ⇒ คิวรีล้ม = จอบอก "ยังไม่มีอุปกรณ์" (จอโกหก) · ตอนนี้: เลือกคอลัมน์ · แบ่งหน้า/ก้อน · ล้ม = เขียนบนจอ
     · reqRef กันคำตอบเก่ามาทับ (สลับแท็บทีมเร็วๆ — กฎข้อ 4) */
  const [loadErr, setLoadErr] = useState('')
  const [retiredN, setRetiredN] = useState(0)
  const reqRef = useRef(0)
  const fetchData = async () => {
    const req = ++reqRef.current
    setLoading(true)
    const errs = []
    const [jr, cr] = await Promise.all([
      fetchAllPages(() => supabaseDR.from('jigs')
        .select('id, name, description, image_path, module, jig_no, process, model, part_name, part_no, line_name, machine_no, equipment_type, machine_id, equipment_category, model_path, model_format, created_at, retired_at')
        .eq('module', 'mtn')),
      fetchAllPages(() => supabaseDR.from('checklists').select('id, equipment_id').eq('module', 'mtn').eq('department', department)),
    ])
    if (jr.error || jr.truncated) errs.push(`${tr("ทะเบียนอุปกรณ์")}: ${jr.error || tr('เกินเพดาน โหลดไม่ครบ')}`)
    if (cr.error || cr.truncated) errs.push(`checklist: ${cr.error || tr('เกินเพดาน โหลดไม่ครบ')}`)
    const clMap = {}, eqOfCl = {}
    cr.rows.forEach(c => { clMap[c.equipment_id] = c.id; eqOfCl[c.id] = c.equipment_id })

    const counts = {}, pins = {}
    const cpr = await fetchByIds(Object.values(clMap), part => supabaseDR.from('jig_checkpoints').select('id, checklist_id, x_pos').in('checklist_id', part))
    if (cpr.error || cpr.truncated) errs.push(`${tr("จำนวนจุดตรวจ")}: ${cpr.error || tr('เกินเพดาน โหลดไม่ครบ')}`)
    cpr.rows.forEach(c => {
      const eqId = eqOfCl[c.checklist_id]
      if (!eqId) return
      counts[eqId] = (counts[eqId] ?? 0) + 1
      if (c.x_pos != null) pins[eqId] = true
    })

    // แท็บ AM (ฝ่ายผลิต): เครื่องต้อง "ลงทะเบียน AM" (pm_daily_line_targets) ด้วย ถึงจะโผล่ให้ตรวจ
    // ที่หน้า PM ตรวจสอบ — ลงจุดตรวจอย่างเดียวไม่พอ · ดึงมาเพื่อเตือนบนแถว ไม่ให้ 2 หน้าดูขัดกัน
    let reg = null
    if (isAmTeam(department)) {   // ทีม AM ผ่าน mtn_teams.kind — ห้าม hardcode 'production' (08/10)
      const tg = await fetchAllPages(() => supabaseDR.from('pm_daily_line_targets').select('id, jig_id').eq('is_active', true))
      if (tg.error) errs.push(`${tr("ทะเบียน")} AM: ${tg.error} — ${tr("สถานะ \"ยังไม่ลงทะเบียน AM\" ไม่ได้ตรวจ")}`)
      else reg = new Set(tg.rows.map(t => t.jig_id))
    }
    if (req !== reqRef.current) return
    setAmRegistered(reg)

    // show only equipment that has a checklist in the selected department
    // (each dept tab = its own responsibility; equipment "belongs" via its checklist)
    // 🗄️ ปลดระวางแล้ว = ซ่อน แต่เขียนบอกจำนวนบนจอ (utils/jigRetire.js · 20/12)
    setJigs(jr.rows.filter(j => clMap[j.id] && !isRetiredJig(j)))
    setRetiredN(jr.rows.filter(j => clMap[j.id] && isRetiredJig(j)).length)
    setCpCounts(counts)
    setPinFlags(pins)
    setLoadErr(errs.join(' · '))
    setLoading(false)
  }

  useEffect(() => { fetchData() }, [department]) // eslint-disable-line react-hooks/exhaustive-deps

  /* 🗂️ ตัวกรอง (13/10) — ขอบเขตไลน์ (ส่วนงาน→กลุ่มไลน์→ไลน์ รวมไลน์ลูก) · สถานะ · ค้นหา
     ค้างไว้ตอนสลับแท็บทีม (ช่างหาอุปกรณ์ไลน์เดียวกันข้ามทีมได้) */
  const { rows: lineRows } = useProductionLinesState()
  // ชื่อไลน์ซ้ำในทะเบียน = option key ซ้ำในตัวเลือกขอบเขต ⇒ ยุบด้วยชื่อ (ตัวแรกชนะ)
  const lines = useMemo(() => {
    const seen = new Set()
    return (lineRows || []).filter(l => l?.name && !seen.has(l.name) && seen.add(l.name))
  }, [lineRows])
  const [fScope, setFScope] = useState({ section: '', line: '', names: null })
  const [fStatus, setFStatus] = useState('')
  const [fQ, setFQ] = useState('')
  const allRows = useMemo(() => {
    const known = lineKnownSet(lines)
    return jigs.map(j => {
      const cpCount = cpCounts[j.id] ?? 0, hasPins = !!pinFlags[j.id]
      return { jig: j, cpCount, hasPins, lineKnown: known.has(String(j.line_name ?? '').trim().toLowerCase()),
        status: equipStatusOf({ cpCount, amPending: amRegistered ? !amRegistered.has(j.id) : false }) }
    })
  }, [jigs, cpCounts, pinFlags, amRegistered, lines])
  const statusCount = useMemo(() => {
    const c = { no_cp: 0, am_pending: 0, ready: 0, no_line: 0 }
    allRows.forEach(r => { c[r.status || 'ready']++; if (!r.lineKnown) c.no_line++ })
    return c
  }, [allRows])
  const { rows: shownRows, droppedNoLine } = useMemo(
    () => filterEquipRows(allRows, { q: fQ, scopeNames: fScope.names, status: fStatus }),
    [allRows, fQ, fScope, fStatus])
  const shownGroups = useMemo(() => groupEquipRowsByLine(shownRows, lines), [shownRows, lines])
  const filtered = !!(fQ.trim() || fScope.names?.length || fStatus)
  const clearFilters = () => { setFQ(''); setFScope({ section: '', line: '', names: null }); setFStatus('') }
  const statusOptions = [
    { value: '', label: `${tr('ทั้งหมด')} (${allRows.length})` },
    { value: 'ready', label: `✓ ${tr('พร้อม')} (${statusCount.ready})` },
    { value: 'no_cp', label: `⚪ ${tr('ไม่มีจุดตรวจ')} (${statusCount.no_cp})` },
    amRegistered ? { value: 'am_pending', label: `⚠ ${tr('ยังไม่ลงทะเบียน AM')} (${statusCount.am_pending})` } : null,
    statusCount.no_line ? { value: 'no_line', label: `${tr('ไลน์นอกทะเบียน')} (${statusCount.no_line})`, title: 'ช่องไลน์ว่าง หรือชื่อไม่ตรงทะเบียนไลน์ผลิต — กรองตามไลน์ไม่ได้' } : null,
  ].filter(Boolean)

  const handleDelete = async (jig) => {
    if (!deptWrite.ok) { toast.info(teamBlockText(deptWrite, tr("อุปกรณ์ของทีมนี้"))); return }
    /* 🔗 ตัวตนใช้ร่วม · มุมมองแยก (26/11 · utils/sharedEquipment.js) — แผนกอื่นยังใช้เครื่องนี้ = ถอดแค่ใบตรวจของแผนกนี้
       เดิมลบแถว jigs ทั้งแถว ⇒ cascade ลบใบตรวจ/จุดตรวจ/แผน/รูป ของ "ทุกแผนก" ไปด้วย · นับไม่ได้ = ไม่ลบ */
    const rOther = await supabaseDR.from('checklists').select('department').eq('equipment_id', jig.id).neq('department', department)
    const mode = deleteMode(rOther.data?.length, rOther.error)
    if (mode === 'unknown') { toast.error(tr('ตรวจไม่ได้ว่าแผนกอื่นใช้เครื่องนี้อยู่ไหม — ยังไม่ลบ') + (rOther.error ? `: ${rOther.error.message}` : '')); return }
    if (mode === 'view') {
      const names = [...new Set(rOther.data.map(r => r.department))].map(d => pmTeamsSync().find(t => t.key === d)?.label ?? d).join(', ')
      if (!await askConfirm(`${tr("ถอด")} "${jig.name}" ${tr("ออกจากแผนกนี้")} ?\n\n${tr('เครื่องนี้ยังใช้อยู่ที่')} ${names} — ${tr('ตัวเครื่องและข้อมูลของแผนกนั้นไม่ถูกแตะ')}\n${tr('ที่หายคือจุดตรวจ/แผน/รูปของแผนกนี้เท่านั้น')}${isAmTeam(department) ? '\n' + tr('และปิดรายการ AM รายวัน + ถอดออกจากสถานี AM ของเครื่องนี้') : ''}`)) return
      const cl = await findChecklist(jig.id, 'mtn', department)
      if (cl) {
        const r = await supabaseDR.from('checklists').delete().eq('id', cl.id).select('id')
        if (!checkWrite(r, tr("ถอดใบตรวจของแผนกนี้"))) return
        if (!(r.data || []).length) { toast.error(tr('ถอดไม่สำเร็จ (0 แถว)')); return }
      }
      // รูปของแผนกนี้ — ลบตาม id ที่เป็นของแผนกนี้จริง (ownsFrame) ไม่ลบด้วยคีย์แม่
      const { rows: myFrames, error: eFr } = await loadDeptFrames([jig.id], department)
      const dropIds = eFr ? [] : myFrames.filter(r => ownsFrame(r, department)).map(r => r.id)
      const ri = dropIds.length ? await supabaseDR.from('jig_images').delete().in('id', dropIds) : { error: eFr }
      if (ri.error) toast.error(tr('ถอดใบตรวจแล้ว แต่ลบรูปของแผนกนี้ไม่สำเร็จ (รูปยังค้าง ไม่กระทบแผนกอื่น)') + `: ${ri.error.message || ri.error}`)
      /* 📋 ถอดฝั่ง AM ⇒ ปิดรายการ AM รายวันของเครื่องนี้ด้วย (user 26/11) — ไม่งั้นบอร์ด AM เตือน "ยังไม่มีจุดตรวจ" ค้าง
         ปิด = is_active false (ไม่ลบ · กติกาเดียวกับเอาออกที่ /daily-pm) · ล้ม = บอก ไม่ยกเลิกการถอด */
      let amNote = ''
      if (isAmTeam(department)) {
        const rt = await supabaseDR.from('pm_daily_line_targets').update({ is_active: false }).eq('jig_id', jig.id).eq('is_active', true).select('id')
        if (rt.error) toast.error(tr('ถอดแล้ว แต่ปิดรายการ AM รายวันไม่สำเร็จ — ไปเอาออกที่จอ AM รายวัน') + `: ${rt.error.message}`)
        else if ((rt.data || []).length) { invalidateTable('pm_daily_line_targets'); amNote = ` · ${tr('ปิดรายการ AM รายวัน')} ${rt.data.length} ${tr('รายการ')}` }
        /* 🧩 ถอดออกจากสถานี AM ด้วย (user 27/11) — สถานีต้องมี ≥2 อุปกรณ์ (`validateStation` · utils/amStations.js)
           เหลือไม่ถึง 2 ⇒ ปิดสถานีตามกติกาเดียวกับปุ่ม "ลบสถานี" (ตัวที่เหลือกลับไปตรวจทีละใบ) · ล้ม = บอก ไม่ยกเลิกการถอด */
        const rm = await supabaseDR.from('am_station_members').select('id, station_id').eq('jig_id', jig.id)
        if (rm.error) toast.error(tr('ถอดแล้ว แต่อ่านสถานี AM ไม่ได้ — ไปถอดเองที่ตั้งค่าสถานี AM') + `: ${rm.error.message}`)
        for (const m of rm.data || []) {
          const d = await supabaseDR.from('am_station_members').delete().eq('id', m.id).select('id')
          if (d.error || !(d.data || []).length) { toast.error(tr('ถอดออกจากสถานี AM ไม่สำเร็จ — ไปถอดเองที่ตั้งค่าสถานี AM') + (d.error ? `: ${d.error.message}` : '')); continue }
          amNote += ` · ${tr('ถอดจากสถานี AM')}`
          const left = await supabaseDR.from('am_station_members').select('id').eq('station_id', m.station_id)
          if (left.error) { toast.error(tr('ถอดจากสถานีแล้ว แต่นับอุปกรณ์ที่เหลือไม่ได้ — เช็คที่ตั้งค่าสถานี AM') + `: ${left.error.message}`); continue }
          if ((left.data || []).length < 2) {
            const ids = (left.data || []).map(r => r.id)
            const d2 = ids.length ? await supabaseDR.from('am_station_members').delete().in('id', ids).select('id') : { error: null }
            const off = d2.error ? d2 : await supabaseDR.from('am_stations').update({ is_active: false }).eq('id', m.station_id).select('id')
            if (off.error || !(off.data || []).length) toast.error(tr('สถานีเหลืออุปกรณ์ไม่ถึง 2 ตัว แต่ปิดสถานีไม่สำเร็จ — ลบสถานีเองที่ตั้งค่าสถานี AM') + (off.error ? `: ${off.error.message}` : ''))
            else amNote += ` (${tr('สถานีเหลือไม่ถึง 2 ตัว — ปิดสถานี ตัวที่เหลือกลับไปตรวจทีละใบ')})`
          }
        }
      }
      invalidateTable('checklists')
      toast.success(tr('ถอดออกจากแผนกนี้แล้ว') + amNote)
      fetchData()
      return
    }
    /* 🗄️ เคยตรวจแล้ว = ปลดระวาง ไม่ลบ (20/12) — inspections.jig_id cascade ⇒ ลบ = ประวัติตรวจหายถาวร
       นับไม่ได้ = ไม่ทำอะไรเลย · DB มี trigger กันชั้นสอง (trg_jig_delete_guard) */
    const decision = jigDeleteDecision(await countJigInspections(supabaseDR, jig.id))
    if (decision === 'unknown') { toast.error(tr('ตรวจไม่ได้ว่าอุปกรณ์นี้มีประวัติตรวจไหม — ยังไม่ลบ (ลองใหม่อีกครั้ง)')); return }
    if (decision === 'retire') {
      if (!await askConfirm(`${tr('ปลดระวาง')} "${jig.name}" ?\n\n${tr('อุปกรณ์นี้มีประวัติตรวจแล้ว จึงลบไม่ได้ (ประวัติจะหายถาวร)')}\n${tr('ปลดระวาง = ซ่อนจากลิสต์ + ปิดแผน PM และรายการ AM รายวัน · ประวัติตรวจเก็บไว้ครบ')}`)) return
      const rr = await retireJig(supabaseDR, jig)
      if (!rr.ok) { toast.error(`${tr('ปลดระวางไม่สำเร็จ')}: ${rr.error}`); return }
      invalidateTable('jigs'); invalidateTable('pm_daily_line_targets')
      if (rr.warnings.length) toast.error(`${tr('ปลดระวางแล้ว แต่')} ${rr.warnings.join(' · ')}`)
      else toast.success(`${tr('ปลดระวางแล้ว')} · ${tr('ปิดแผน PM')} ${rr.plans} · ${tr('ปิดรายการ AM')} ${rr.targets}`)
      fetchData()
      return
    }
    if (!await askConfirm(`${tr("ลบ")} "${jig.name}" ?`)) return
    /* 🔴 นับแถวก่อนแตะ storage (QC audit 06/10) — ไม่นับ = แถว jig ยังอยู่
       แต่รูปทั้งชุด (เฟรม + จุดตรวจ + โมเดล 3D) ถูกลบ ⇒ ทะเบียนจิ๊กเสียรูปถาวร */
    const dres = await supabaseDR.from('jigs').delete().eq('id', jig.id).select('id')
    if (!checkWrite(dres, tr("ลบจิ๊ก"))) return
    if (!(dres.data || []).length) { toast.error(tr("ลบไม่สำเร็จ (0 แถว) — รูปและประวัติยังอยู่ครบ")); return }
    invalidateTable('jigs')
    /* ยืนยันแถวหายจริงแล้ว เก็บกวาดรูปของ jig นี้ (เฟรมหมุน + จุดตรวจ อยู่ใต้ jigs/<id>/)
       🔴 ห้ามลบทั้งโฟลเดอร์ (QC audit 08/10) — `copyChecklistToEquipment/Dept` คัดลอกจุดตรวจไปเครื่องอื่น
          โดย **ใช้ image_path เดิมร่วมกัน** ⇒ ลบเครื่องต้นแบบ = รูปจุดตรวจของทุกเครื่องที่ก๊อปไป
          หายถาวร กู้ไม่ได้ และไม่มี error ฟ้อง · ต้องนับผู้อ้างจาก 3 ตารางก่อน (jigImageRefs.js)
       🔴 นับไม่ได้ = ไม่ลบเลย (ไฟล์กำพร้าค้าง = กินที่ · ลบผิด = ข้อมูลเสีย) + เขียนบอกบนจอ */
    let imgNote = ''
    try {
      const folder = `jigs/${jig.id}`
      const { data: files, error: eList } = await supabaseDR.storage.from('jig-images').list(folder, { limit: 1000 })
      if (eList) throw eList
      const paths = (files ?? []).map(f => `${folder}/${f.name}`)
      if (jig.image_path && !paths.includes(jig.image_path)) paths.push(jig.image_path) // เผื่อ path เก่านอกโฟลเดอร์ (legacy)
      if (jig.model_path && !paths.includes(jig.model_path)) paths.push(jig.model_path) // โมเดล 3D อยู่ที่ models/<id>.glb (นอกโฟลเดอร์ jigs/)
      if (paths.length) {
        const { orphan, stillUsed, error: eRef } = await orphanImagePaths(paths, { exceptJigId: jig.id })
        if (eRef) {
          imgNote = ' — แต่ตรวจไม่ได้ว่ารูปถูกเครื่องอื่นใช้อยู่ไหม จึงยังไม่ลบไฟล์รูป'
        } else {
          if (orphan.length) {
            const { error: eRm } = await supabaseDR.storage.from('jig-images').remove(orphan)
            if (eRm) imgNote = ' — แต่ลบไฟล์รูปไม่สำเร็จ (ไฟล์ยังค้างใน storage)'
          }
          if (stillUsed.length) imgNote = ` — ${tr("เก็บรูปไว้")} ${stillUsed.length} ${tr("ไฟล์ เพราะเครื่องอื่นที่คัดลอกจุดตรวจไปยังใช้อยู่")}`
        }
      }
    } catch { imgNote = ' — แต่เก็บกวาดไฟล์รูปไม่สำเร็จ (ไฟล์ยังค้างใน storage)' }
    toast.success(tr('ลบแล้ว') + imgNote)
    fetchData()
  }

  const openCreate = () => { setEditJig(null); setShowModal(true) }
  const openEdit = (jig) => { setEditJig(jig); setShowModal(true) }
  // warn = บันทึกจุดตรวจสำเร็จ แต่มีบางฟิลด์ที่ DB ไม่รับ (เช่นความถี่รายไตรมาสในฐานเก่า)
  // → รีเฟรชลิสต์ แต่ **ไม่ปิดโมดัล** เพื่อให้ข้อความอธิบายค้างอยู่บนจอ ไม่หายไปพร้อมโมดัล
  const handleSaved = (warn) => { if (!warn) setShowModal(false); fetchData() }

  return (
    <Page style={S.page}>
      <PageHeader title={tr('ตั้งจุดตรวจ PM — อุปกรณ์ & จุดตรวจ')}
        sub={<>
          <div>{allRows.length} {tr('อุปกรณ์ · แผนก')} {teams.find(t => t.key === department)?.label ?? DEPT_LABEL[department] ?? department}</div>
          {/* AM (ผลิตตรวจเอง) กับ PM (ช่าง) คนละงานกัน — บอกให้ชัดว่ากำลังตั้งค่าของใคร */}
          <div style={{ marginTop: 2 }}>
            <b>{teamKind(department).short} · {teamKind(department).full}</b> <InfoMore id="pm-team-kind" label={tr('ต่างจากอีกแบบยังไง')}>{teamKind(department).desc}</InfoMore>
            {canSetup && (
              <>
                {' '}
                <button onClick={toggleTeamKind} data-tip={tr('สลับว่าทีมนี้เป็นงาน AM หรือ PM (เก็บที่ mtn_teams.kind)')}
                  style={{ ...S.btnSm('var(--muted)'), padding: '1px 8px', fontSize: 11, marginLeft: 4 }}>
                  {tr('เปลี่ยนเป็น')} {teamKindOf(department) === 'am' ? 'PM' : 'AM'}
                </button>
              </>
            )}
          </div>
        </>}
        tools={[
          { key: 'refresh', onClick: fetchData, disabled: loading },
          ...(canSetup ? [{ key: 'add', label: 'เพิ่มอุปกรณ์', onClick: openCreate }] : []),
        ]}
        filters={<>
          {/* ทีม = ตัวเลือกแรกของแถบกรอง (13/10 · UI-STANDARD: ชื่อ → แท็บ → แถบกรอง → เนื้อหา — เดิมปุ่มทีมอยู่ใต้แถบกรอง) */}
          <Segmented label={tr('ทีม')} value={department} onChange={setDept}
            options={teams.map(d => ({ value: d.key, label: `${d.icon ? `` : ''}${d.label}` }))} />
          <LineScopeSelect lines={lines} section={fScope.section} line={fScope.line}
            onChange={(section, line, info) => setFScope({ section, line, names: info?.lines?.length ? info.lines : (section || line ? [line || section] : null) })} />
          <div style={{ width: 170 }}>
            <SearchSelect
              value={fStatus}
              options={statusOptions.map(o => ({ id: o.value, label: tr(o.label) }))}
              onChange={({ id, opt }) => { if (opt) setFStatus(id); }}
              placeholder={tr('สถานะ')}
            />
          </div>
          <SearchInput value={fQ} onChange={setFQ} fields={tr("ชื่อ / No. / เลขเครื่อง / ไลน์")} />
          <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>
            {tr("แสดง")} <b style={{ color: 'var(--text)' }}>{shownRows.length}</b> {tr('จาก')} {allRows.length}
          </span>
          {filtered && <button type="button" onClick={clearFilters} style={S.jumpBtn}>{tr('ล้างตัวกรอง')}</button>}
        </>}
        actions={canSetup && (
          <OverflowMenu items={[
            { key: 'cat', icon: '⚙️', label: tr("ทะเบียนประเภท"), onClick: () => setTaxModal('category') },
            { key: 'method', icon: '📋', label: tr("ทะเบียนวิธีตรวจ"), onClick: () => setTaxModal('method') },
          ]} />
        )} />

      {/* 🔴 โหลดไม่ครบต้องเขียนบนจอ — ห้ามปล่อยลิสต์ว่างแล้วอ่านว่า "ยังไม่มีอุปกรณ์" */}
      {loadErr && !loading && (
        <div style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 'var(--r-md)', border: '1px solid var(--red)', color: 'var(--red)', fontSize: 12.5 }}>
          ⚠ {tr("โหลดข้อมูลไม่ครบ — ตัวเลข/รายการด้านล่างอาจขาด")}: {loadErr}
          <button type="button" onClick={fetchData} style={{ ...S.jumpBtn, marginLeft: 8 }}>{tr('ลองใหม่')}</button>
        </div>
      )}
      {retiredN > 0 && (
        <div style={{ marginBottom: 10, fontSize: 12, color: 'var(--muted)' }}>
          <Icon glyph="🗄️" size="1em" /> {tr("ซ่อนอุปกรณ์ที่ปลดระวางแล้ว")} <b>{retiredN}</b> {tr("รายการ (ประวัติตรวจยังเก็บไว้)")}
        </div>
      )}
      {droppedNoLine > 0 && fStatus !== 'no_line' && (
        <div style={{ marginBottom: 10, fontSize: 12, color: 'var(--muted)' }}>
          <Icon glyph="ℹ️" size="1em" /> {tr("มีอีก")} <b>{droppedNoLine}</b> {tr("อุปกรณ์ที่ตรงคำค้น/สถานะ แต่ช่องไลน์ว่างหรือชื่อไม่ตรงทะเบียน จึงไม่อยู่ในผลกรองไลน์")} —
          <button type="button" onClick={() => setFStatus('no_line')} style={{ ...S.jumpBtn, marginLeft: 6 }}>{tr('ดูรายการนี้')}</button>
        </div>
      )}

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 60 }}>
          <div style={{ width: 32, height: 32, border: '2px solid var(--accent)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        </div>
      ) : jigs.length === 0 && !loadErr ? (
        <div style={S.empty}>
          <div style={{ fontSize: 40, marginBottom: 12 }}><Icon glyph="🔩" size="1em" /></div>
          <p style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>{tr('ยังไม่มีอุปกรณ์')}</p>
          <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 20 }}>{tr("กดปุ่ม \"เพิ่มอุปกรณ์\" เพื่อเริ่มต้น")}</p>
          {canSetup && <button onClick={openCreate} style={S.primaryBtn}>{tr('+ เพิ่มอุปกรณ์')}</button>}
        </div>
      ) : (
        shownRows.length === 0 ? (
          <div style={S.empty}>
            <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>{tr('ไม่พบอุปกรณ์ตามตัวกรอง')}</p>
            <p style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 14 }}>{tr('ทีมนี้มีทั้งหมด')} {allRows.length} {tr('อุปกรณ์')}</p>
            {filtered && <button type="button" onClick={clearFilters} style={S.jumpBtn}>{tr('ล้างตัวกรอง')}</button>}
          </div>
        ) : (
          <EquipmentTable groups={shownGroups} canSetup={canSetup} onEdit={openEdit} onDelete={handleDelete} />
        )
      )}

      <AnimatePresence>
        {showModal && <EquipmentModal onClose={() => setShowModal(false)} onSaved={handleSaved} editJig={editJig} department={department} categories={categories} methods={methods} deptWrite={deptWrite} teamWriteOf={teamWriteOf} />}
        {taxModal === 'category' && (
          <TaxonomyManagerModal teams={pmTeamsSync()} role={role} allUnits={allUnits} myTeams={pmUserTeams} table="pm_checkpoint_categories" title={tr('จัดการประเภทจุดตรวจ (Category)')} extraField="color" withEquipTypes
            onClose={() => setTaxModal(null)} onChanged={loadTaxonomy} />
        )}
        {taxModal === 'method' && (
          <TaxonomyManagerModal teams={pmTeamsSync()} role={role} allUnits={allUnits} myTeams={pmUserTeams} table="pm_checking_methods" title={tr('จัดการวิธีการตรวจสอบ')} extraField="icon"
            onClose={() => setTaxModal(null)} onChanged={loadTaxonomy} />
        )}
      </AnimatePresence>

    </Page>
  )
}
