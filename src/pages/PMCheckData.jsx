import { useState, useContext, useMemo, useRef, useEffect } from 'react';
import { lineNameCompare } from '../utils/lineHierarchy';
import { MoreMark } from '../components/InfoMore';
import { useSearchParams, Navigate, Link } from 'react-router-dom';
import { useMergeParams } from '../utils/useTabParam';
import { AnimatePresence } from 'framer-motion';
import { supabaseDR, supabase } from '../supabaseClient';
import { loadDeptFrames } from '../utils/jigFrames';   // รูปเครื่องแยกตามแผนก (26/11)
import { UserContext } from '../App';
import { lineScope } from '../utils/sectionScope';   // 🔒 แท็บ AM เห็นเฉพาะไลน์ของตัวเอง (11/11)
import { can, isActionSeeded } from '../utils/permissions';
import { positionRank } from '../utils/positions';
import { amInspectorIdentity, amBadgeGate, amOnSiteApproval, amApproveAllowed, amApprovalAssumptionText, amNextApprover, PM_HEAD_STEP } from '../utils/amApproval';
import { normBadgeCode, findByBadge } from '../utils/badgeCheckin';   // 🪪 B4 — รหัสบัตร → พนักงาน (ตรงเป๊ะ · ซ้ำ = ไม่เดา)
import { moStatusLabel } from '../utils/mtnStepPerm';
import { amWaiverReasonValid, AM_WAIVER_MIN_LEN } from '../lib/pmDailyStatus';
import { toast } from '../components/Toast';
import { pmCalcResults, calcOf, calcFormula } from '../utils/inspectCalc';
import { findChecklist, listChecklistsByDept } from '../lib/pmChecklists';
import { notifyDepartment } from '../lib/pmNotify';
import { handleDailyPmSave } from '../lib/pmDailyAlarm';
import { fetchCategories, fetchCheckingMethods, indexByCode } from '../lib/pmTaxonomy';
import { pmTeamsSync, isAmTeam, recordPermFor, loadPmTeams, teamKind, splitInspByTeam, inspTeamLabel } from '../utils/pmTeams';
import { carryNgReason, okWhileMoOpen, ngReasonCheck } from '../utils/ngReason';   // 🚩 NG ต้องมีเหตุผล (19/11)
import { loadNgHistory } from '../lib/ngHistory';
import { buildStationIndex } from '../utils/amStations';   // 🧩 สถานี AM (23/11)
import { canWriteLine } from '../utils/writeScope';
import { pmTeamsForUser, canWriteTeam, teamForEquipmentKind, teamKeyOf, deptNameOf, teamBlockText, MTN_TEAMS } from '../utils/mtnTeams';
import { checkWriteRows } from '../utils/dbWrite';
import EquipSpcModal from '../components/EquipSpcModal';   // 📈 SPC อุปกรณ์ (26/11)
import { tr, dateLocale } from '../utils/i18n';
import { amShiftInfo, loadAmTechState, AM_MO_COLS, loadAmCpLastDone } from '../lib/dailyAmBoard';
import { lookbackStart, splitDueCps } from '../utils/amCheckFreq';
import { splitByChecker, isTechInsp, techPendingAt } from '../utils/amChecker';
import { amSlotOf } from '../lib/amMonthly';
import { DEFAULT_POINT_KINDS, deriveShimAction, pointPin } from '../utils/fixturePoints';
import { recordShimEvent } from '../utils/fixtureShimApi';
import Page from '../components/Page';
import StdFilterBar from '../components/StdFilterBar';
import Segmented from '../components/Segmented';
import ScrollRow from '../components/ScrollRow';
import { CORE_SHELL } from '../utils/coreShell';
import PageHeader from '../components/PageHeader';
import SearchInput from '../components/SearchInput';
import ScanModal from '../components/ScanModal';
import { resolveJig } from '../utils/qrCode';
import LineScopeSelect from '../components/LineScopeSelect';
import { useProductionLinesState } from '../utils/useProductionLines';
import { lineKnownSet, groupEquipRowsByLine } from '../utils/pmEquipList';
import { filterPlanRows } from '../utils/pmPlanFilter';
import useIsMobile from '../utils/useIsMobile';
import { useDraftAutosave, loadDraft, clearDraft } from '../utils/formDraft';   // 📝 ร่างในเครื่อง (มือถือ · 22/10)
import { isRetiredJig } from '../utils/jigRetire';   // 🗄️ ปลดระวางจิ๊ก (20/12)
import DraftRestoreBar from '../components/DraftRestoreBar';
import InspectorCodeField from '../components/InspectorCodeField';   // ✍️ รหัสผู้ตรวจจริง (C1 · 05/11)   // ✍️ ลายเซ็นในฐานพนักงาน (C1 · 03/11)
import { AmNotDueBar, S, SAVE_WARN_INK, SHIM_PIN_COLOR, buildResultRows, cpFilledOf, formatDate, getPublicUrl, inspNotifLink, ngTopicsOf, overallOf, pmHasInput, stampPlansAfterCheck } from './pmCheckData/shared';
import { AmStationSheet } from './pmCheckData/AmStationSheet';
import { JigSpinCheck } from './pmCheckData/JigSpinCheck';
import { AttrRow, MeasureRow, VariableRow } from './pmCheckData/CheckRows';
import { ShimRecordSection } from './pmCheckData/ShimRecordSection';
import { HistoryModal } from './pmCheckData/HistoryModal';
import Modal from '../components/Modal';
import { CheckListTable } from './pmCheckData/CheckListTable';
import { loadPmDueByJig } from '../lib/pmDueByJig';
import { STATUS_META } from '../lib/pmSchedule';
import Icon from '../components/Icon';
import BusyButton from '../components/BusyButton';
import { edgeFnUrl } from '../utils/edgeFnUrl';
// ✍️ B2 (02/11) — สายอนุมัติ AM ตามลำดับชั้น · B3 — ป้าย MO / เหตุผลที่ไม่เปิดใบ
// ชิปข้อที่ยังไม่ตรวจในแถบความคืบหน้า — เกินนี้พับไว้หลังปุ่ม "+N ▾" (แถบติดบน ห้ามกินจอมือถือ)
// คอลัมน์ jigs ที่หน้านี้ใช้จริง (ลิสต์ · หัวฟอร์ม · resolveJig · ใบซ่อม · Daily PM) — เพิ่มฟิลด์ใหม่ต้องเติมที่นี่
const JIG_COLS = 'id, name, jig_no, machine_no, machine_id, line_name, equipment_type, image_path, process, retired_at'

const DEPT_COLORS = {
  maintenance: 'var(--amber)', jig_maintenance: 'var(--green)', die_maintenance: 'var(--blue)',
  production: 'var(--accent)', qa: 'var(--purple)',
}

/* 🧭 mode (19/11 · คำสั่ง user "AM ต้องมีหน้าบันทึกของตัวเอง · ปนกับ PM ของช่าง")
   'pm' (ค่าเริ่ม · /pm?tab=check) = เฉพาะทีมช่าง — เปิดด้วยทีม AM จะถูกพาไป /daily-checker?tab=amcheck
   'am' (/daily-checker?tab=amcheck) = เฉพาะทีม AM — ?dept= ที่ไม่ใช่ทีม AM ถูกแทนด้วยทีม AM ตัวแรก
   แยกด้วย `isAmTeam()` (mtn_teams.kind) เท่านั้น ห้าม hardcode 'production' */
/* 🪟 ใบตรวจ: จอกว้าง = popup 560 (หน้าหลักเหลือแต่ตารางสถานะ · UI §6.73) · จอแคบ = เต็มหน้าเหมือนเดิม
   ⚠️ ต้องอยู่นอก component หลัก — นิยามข้างในแล้วฟอร์มจะถูกสร้างใหม่ทุกครั้งที่พิมพ์ */
function CheckShell({ popup, children, ...modal }) {
  return popup ? <Modal {...modal}>{children}</Modal> : children
}
/** 'YYYY-MM-DD' → วันที่อ่านง่าย (สตริงล้วน ไม่ผ่าน timezone) */
const dayOf = (ymd) => { const [y, m, d] = String(ymd).split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) }
/** สถานะรอบ PM → โทนป้าย (คำจาก STATUS_META ตัวกลาง) */
const DUE_TONE = { overdue: 'bad', due_soon: 'warn', deferred: 'info', never: 'warn', ok: 'ok' }

export default function PMCheckData({ mode = 'pm' }) {
  /* 🔧 'amtech' (01/12 · คำสั่ง user "ใบตรวจ base on job") = ใบงานช่าง AM — รายการเครื่องที่มีข้อช่างตรวจ ·
     ช่างติ๊กเลือกได้หลายเครื่อง → ใบเดียว (AmStationSheet part='tech') · กติกา src/utils/amChecker.js */
  const techMode = mode === 'amtech'
  const amMode = mode === 'am' || techMode
  const [searchParams] = useSearchParams()
  const setParams = useMergeParams()
  const rawDept = searchParams.get('dept')
  const firstAmTeam = pmTeamsSync().find(t => isAmTeam(t.key))?.key
  const department = amMode
    ? ((rawDept && isAmTeam(rawDept)) ? rawDept : (firstAmTeam || rawDept || 'maintenance'))
    : (rawDept || 'maintenance')
  const equipParam = searchParams.get('equip')

  const [userId, setUserId] = useState(null)
  /* 🔐 role/ชื่อ ต้องมาจาก `UserContext` เท่านั้น (QC audit รอบ 4 · 2026-10-09)
     เดิมหน้านี้ยิง `profiles` ของตัวเองซ้ำจาก DB — **ไฟล์เดียวในโปรเจคที่ทำ** ⇒ ผลเสีย 2 ข้อ:
       (ก) ได้แต่ `role` ดิบ **ไม่ได้ `sections`/`isDeptAdmin`** ที่ `effectiveSections()` ตีความให้
       (ข) 🎭 **โหมด "ดูแทน role อื่น" ไม่มีผลบนหน้านี้** — admin สวมเป็น mtn เพื่อทดสอบ
           แต่ `can()` ที่นี่ยังอ่าน role จริงจากฐาน ⇒ เห็นปุ่มครบ แล้วสรุปผลทดสอบผิด
     🔴 `userId` ยังต้องเป็น **auth uid จริง** เสมอ (คนตรวจ/คนอนุมัติ/คนสั่ง export ในใบ)
        ห้ามเอา role ที่ถูกสวมไปปนกับตัวตนคนเซ็น */
  const { role: userRole, fullName, mtnTeams: myMtnTeams, sections: mySections, allUnits, position: myPosition, isSharedAccount, lineId: myLineId, scopeIdx, section: homeSection, respCostCenters, writeUnits } = useContext(UserContext)
  /* ══ 🔐 "ทีมที่เปิดอยู่ (?dept=) เป็นทีมของเราไหม" (15/10 · คำสั่ง user) ══════════════════
     เดิมคีย์ที่ใช้ตัดสินมาจาก `?dept=` ตรงๆ ⇒ ช่างทีมหนึ่งสลับ URL ไปอีกทีม แล้วลงผลตรวจ /
     อนุมัติ / **เลื่อนรอบ PM** ของอุปกรณ์ทีมนั้นได้ (audit 15/10 · ระดับ A)
     🔴 ฝั่งช่างใช้ "ทีม" เป็นแกน ไม่ใช่ส่วนงาน — ช่างซ่อมข้ามไลน์เป็นงานปกติ
     🔴 ไม่ผูกทีม = ไม่บล็อก (ไม่รู้ ≠ ปฏิเสธ) — วัด 15/10 ช่าง 16/16 ตั้งทีมแล้ว ด่านกัดจริง */
  const myTeams = useMemo(() => pmTeamsForUser(myMtnTeams, mySections), [myMtnTeams, mySections])   // + ทีม PM อย่างเดียว (PD TECH · 22/12)
  const deptWrite = useMemo(() => canWriteTeam(myTeams, department, { allUnits, role: userRole, respCostCenters, scopeIdx }),   // แกนทีม (CC ไม่ใช้ในด่านนี้ — ส่ง ctx ชุดเดียวกับด่านไลน์)
    [myTeams, department, allUnits, userRole, respCostCenters, scopeIdx])
  /* 🔴 A4 (24/11 · คำสั่ง user "อนุมัติ AM ต้องอยู่ในไลน์/ส่วนงานตัวเอง"): ใบ AM เป็นของ "ไลน์" ไม่ใช่ทีมช่าง
     ⇒ แกนทีม (`canWriteTeam`) ปล่อยหัวหน้าฝ่ายผลิตที่ไม่มีทีม (no_team_anchor = ok) อนุมัติได้ทุกไลน์
     ⇒ ชั้น ③ ของใบ AM = `canWriteLine` (ctx ครบ 2 แกน respCostCenters + scopeIdx) · ไม่รู้ไลน์ = บล็อก
     · วัด 24/11: ใบ AM อนุมัติแล้ว 790 ใบ ผู้อนุมัติ 7 คน — ทุกใบอยู่ไลน์ในส่วนงานของผู้อนุมัติ (ไม่มีใครถูกตัด) */
  const amLineCtx = useMemo(() => ({ role: userRole, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx, writeUnits }),
    [userRole, homeSection, mySections, allUnits, respCostCenters, scopeIdx, writeUnits])
  /* 🔧 เจอ NG → เปิดใบแจ้งซ่อม MO ต่อได้เลย (2026-09-02 · feedback หน้างาน)
     ⚠️ **ระบบเสนอ คนกดยืนยัน** ห้ามเปิดใบให้อัตโนมัติ (กฎเดิมทั้งโปรเจค) —
        ใบซ่อมเป็นงานที่มีคนต้องรับผิดชอบจริง ไม่ใช่ผลข้างเคียงของการกดบันทึก */
  const [moPrompt, setMoPrompt] = useState(null)   // { insp, ngTopics } หลังบันทึกเจอ NG
  const [moTeam, setMoTeam] = useState('maintenance')
  const [moSaving, setMoSaving] = useState(false)
  const [moByInsp, setMoByInsp] = useState({})     // inspection_id → { id, mo_no } (กันเปิดซ้ำ + โชว์ในประวัติ)
  // 🔧 B3 — AM เจอ NG: "ไว้ก่อน" ต้องมีเหตุผล (เก็บที่ inspections.mo_waived_reason) — ห้ามปิดหน้าต่างเปล่าๆ
  const [moWaiving, setMoWaiving] = useState(false)
  const [moWaiveReason, setMoWaiveReason] = useState('')
  // ✍️ B2 — ใบในประวัติเป็นของทีม AM ไหม (ตาม checklist ของใบ ไม่ใช่แท็บที่เปิด) + ตำแหน่งคนตรวจ (สายอนุมัติ)
  const [clDeptById, setClDeptById] = useState({})
  /* 🔀 ประวัติของอุปกรณ์ที่ตรวจหลายทีม — ดู src/utils/pmTeams.js §1 อุปกรณ์ ตรวจได้หลายทีม */
  const [histOther, setHistOther] = useState([])       // ใบของทีมอื่นบนเครื่องเดียวกัน (โหลดเมื่อกดดู)
  const [histMeta, setHistMeta] = useState(null)       // { otherN, unknownN, otherTeams, teamsKnown }
  const [showOther, setShowOther] = useState(false)
  const [inspPosById, setInspPosById] = useState({})   // inspector_id → position · ไม่มีคีย์ = ไม่รู้
  // 🪪 B4 — ใบที่มีรหัสบัตร: ผู้ตรวจ = คนตามบัตร (normBadgeCode → { id, position }) · พนักงานของบัญชีที่ login (ใบตัวเอง)
  const [inspEmpByCode, setInspEmpByCode] = useState({})
  const [myEmployeeId, setMyEmployeeId] = useState(undefined)   // undefined = ยังไม่รู้ · null = บัญชีนี้ไม่ผูกพนักงาน
  // สิทธิ์บันทึกแยกแกน AM (พนักงานหน้างาน) / PM (ช่าง) ตามชนิดงานของทีมที่เปิดอยู่
  //   ห้าม hardcode 'pm' — ทีมไหนเป็น AM อ่านจาก mtn_teams.kind (ดู utils/pmTeams.js)
  const canRecord = useMemo(() => {
    const [res, act] = recordPermFor(department)
    return can(res, act, userRole) && deptWrite.ok
  }, [department, userRole, deptWrite])
  const [jigs, setJigs] = useState([])
  const [listErr, setListErr] = useState('')         // โหลดลิสต์ไม่ครบ — โชว์แถบเตือนเหนือรายการ
  const [selectedJig, setSelectedJig] = useState(null)
  const [checklistId, setChecklistId] = useState(null)
  const [loadedCps, setCheckpoints] = useState([])   // จุดตรวจทั้งใบที่โหลดมา
  /* 🗓️ รอบตรวจรายหัวข้อ AM (26/11 · utils/amCheckFreq.js) — ข้อรายวัน/สัปดาห์/เดือนที่ "ตรวจในรอบนี้แล้ว" ซ่อนไว้ + บอกจำนวน
     `checkpoints` ข้างล่าง = ข้อที่ต้องตรวจกะนี้ (ตัวตั้งของ "ครบ/ขาด" · แถวผลตรวจ · หมุด) · ใบ PM ของช่างไม่ใช้ (notDue ว่างเสมอ) */
  const [freqInfo, setFreqInfo] = useState({ key: '', notDue: new Map(), err: '' })
  const [showNotDue, setShowNotDue] = useState(false)
  const [spcCp, setSpcCp] = useState(null)   // 📈 หน้าต่างกราฟ SPC ของข้อ (26/11)
  /* 🔧 ข้อช่างตรวจ (01/12 · utils/amChecker.js) — ใบพนักงานไม่มีข้อช่าง (ช่างบันทึกที่แท็บงานช่าง) · ประวัติยังเห็นทุกข้อ (`loadedCps`) */
  const { opCps, techCpsOfSheet } = useMemo(() => {
    if (!isAmTeam(department)) return { opCps: loadedCps, techCpsOfSheet: [] }
    const sp = splitByChecker(loadedCps)
    return { opCps: sp.operator, techCpsOfSheet: sp.tech }
  }, [loadedCps, department])
  const checkpoints = useMemo(() => (showNotDue || !freqInfo.notDue.size ? opCps : opCps.filter(c => !freqInfo.notDue.has(c.id))),
    [opCps, freqInfo, showNotDue])
  const [otherDepts, setOtherDepts] = useState([])   // แผนกอื่นที่ลงจุดตรวจของเครื่องนี้ไว้ (โชว์เมื่อแผนกปัจจุบันยังไม่มี)
  /* 🔴 กันคำตอบเก่าทับเครื่องใหม่ (stale-response · 2026-10-19 audit PM)
     สลับเครื่องเร็วๆ = คิวรีของเครื่องก่อนตอบทีหลัง แล้วเขียน checklistId/จุดตรวจ/รูป ของเครื่องเก่าทับ
     ⇒ กดบันทึก = ผลตรวจลงผิดใบ (jig_id เครื่องใหม่ + checklist_id เครื่องเก่า) · หมุดขึ้นบนรูปผิดเครื่อง
     ทุก callback ต้องเทียบ `loadReqRef` · บันทึกได้เฉพาะเมื่อ `cpLoad` เป็นของเครื่อง+แผนกที่เปิดอยู่ */
  const loadReqRef = useRef(0)
  const curJigRef = useRef(null)
  const [cpLoad, setCpLoad] = useState({ key: null, status: 'idle', msg: '' }) // status: loading | ok | error
  /* 🚩 ประวัติ NG รายจุด + ใบซ่อม + สถานะเครื่อง (19/11) — ป้อนให้กฎ `carryNgReason()`
     🔴 อ่านไม่ได้ = ไม่ยก (fail-closed) แต่ต้องเขียนบนจอ ห้ามกลืนเป็น "ไม่เคย NG" */
  const [ngHist, setNgHist] = useState({ byCp: {}, machine: null, error: '' })
  const [cpReload, setCpReload] = useState(0)
  const [frames, setFrames] = useState([])          // jig_images (360° spin) ของอุปกรณ์ที่เลือก
  const [activeCpId, setActiveCpId] = useState(null) // จุดที่กำลังโฟกัส (sync รูป ↔ checklist)
  const [activeShimId, setActiveShimId] = useState(null) // จุดชิมที่กำลังโฟกัส (โหมดจิ้มหมุด)
  /* 📍 โหมดจิ้มหมุด (2026-09-23 · user: "ให้ขึ้นแค่ข้อที่จิ้มจุดนั้นเพื่อตรวจ ก็ดีนะ
     ได้ไม่รก ไม่ต้องเลื่อนหา") — แตะหมุดบนรูป = โชว์เฉพาะข้อนั้นข้างใต้ ไม่ต้องเลื่อนหา
     🔴 ซ่อนข้ออื่น "ได้เฉพาะเมื่อจอยังบอกความจริง" — แถบบนต้องบอกตลอดว่าตรวจไปกี่ข้อ
        เหลือกี่ข้อ + มีชิปข้อที่ยังไม่ตรวจให้กดข้าม และสลับกลับ "ดูทุกข้อ" ได้ตลอด
        (กฎความซื่อสัตย์ของจอ — ซ่อนแล้วคนลืมตรวจ = ใบตรวจผ่านทั้งที่ยังไม่ได้ตรวจ) */
  const [pinFocus, setPinFocus] = useState(true)
  const rowRefs = useRef({})                          // แถวเช็คแต่ละจุด (เลื่อนหาเมื่อคลิกหมุด)
  /* 📌 รูปเครื่องเป็น "แถบติดบน" ตอนจอแคบ — พับเก็บได้ (จำต่อเครื่อง)
     ⚠️ ต้อง **วัดความสูงจริง** ไม่ใช่เดา เพราะเอาไปตั้ง `scrollMarginTop` ของแถวเช็ค
        (กฎ §6.8) — เดาแล้วตอนคลิกหมุด แถวจะถูกเลื่อนไปซ่อนใต้รูปพอดี */
  const [viewerOpen, setViewerOpen] = useState(() => {
    try { return localStorage.getItem('pm_viewer_open') !== '0' } catch { return true }
  })
  const toggleViewer = () => setViewerOpen(v => {
    try { localStorage.setItem('pm_viewer_open', v ? '0' : '1') } catch { /* private mode */ }
    return !v
  })
  const viewerRef = useRef(null)
  const [viewerH, setViewerH] = useState(0)
  // ความสูงจริงของแถบความคืบหน้าที่ติดบน — บวกเข้า scrollMarginTop ของแถว (ไม่งั้นแถวที่เลื่อนไปหาจะนอนใต้แถบ)
  const progRef = useRef(null)
  const [progH, setProgH] = useState(0)
  // มือถือ/แท็บเล็ต: master-detail — โชว์ "ลิสต์อุปกรณ์" หรือ "ฟอร์มเช็ค" ทีละอัน (ไม่อัด 2 คอลัมน์)
  const [isNarrow, setIsNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 860px)').matches)
  const [isWide, setIsWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1180px)').matches)
  useEffect(() => {
    const mqN = window.matchMedia('(max-width: 860px)'), mqW = window.matchMedia('(min-width: 1180px)')
    const on = () => { setIsNarrow(mqN.matches); setIsWide(mqW.matches) }
    mqN.addEventListener('change', on); mqW.addEventListener('change', on)
    return () => { mqN.removeEventListener('change', on); mqW.removeEventListener('change', on) }
  }, [])
  const [tab, setTab] = useState('record')
  const openHistRef = useRef(false)   // กด "แก้ไข" บน Tool Bar = เปิดใบที่แท็บประวัติ (25/12)
  // 🔩 จุดชิมของ fixture ตัวที่เลือก (machines.id = jigs.machine_id) + ค่าที่กรอกในใบนี้ {pointId: {mm, note}}
  const [shimPoints, setShimPoints] = useState([])
  const [shimVals, setShimVals] = useState({})
  const [shimKinds, setShimKinds] = useState(DEFAULT_POINT_KINDS)
  /* 🔩 ใบ AM = ดูค่าชิมได้อย่างเดียว (26/11 · คำสั่ง user "shim record เป็นงานของส่วนช่าง")
     บันทึกค่าชิมได้เฉพาะใบ PM ของทีมช่าง — กันฝั่งผลิตไปแก้ค่าชิมในทะเบียนจุดชิมของ JIG MTN (คลาสเดียวกับบั๊กรูปปน 26/11) */
  const shimAmReadOnly = isAmTeam(department)
  const canShim = can('fixture_shim', 'record', userRole) && !shimAmReadOnly
  // 🔎 ค้นในลิสต์เครื่อง (feedback 2026-09-08: JIG MTN มี 60+ เครื่อง ไล่เลื่อนหาเอง) — เทียบเลขเครื่อง/ชื่อ/ไลน์
  const [jigQuery, setJigQuery] = useState('')
  /* 🗂️ ลิสต์ซ้ายแท็บช่าง (PM) — จัดกลุ่มตามไลน์ + กรองขอบเขตไลน์ (20/10 audit หน้า PM ข้อ 6)
     ⚠️ กรองการดูเท่านั้น ไม่ตัดตามส่วนงานของผู้ใช้ — ช่างซ่อมข้ามไลน์เป็นงานปกติ (แกนสิทธิ์ช่าง = ทีม) */
  const { rows: lineRows } = useProductionLinesState()
  const amLineWriteOf = (lineName) => canWriteLine(amLineCtx, lineName, lineRows, { unknownTarget: 'block' })
  const scopeLines = useMemo(() => {   // ชื่อไลน์ซ้ำในทะเบียน = key ซ้ำในตัวเลือก ⇒ ยุบด้วยชื่อ
    const seen = new Set()
    return (lineRows || []).filter(l => l?.name && !seen.has(l.name) && seen.add(l.name))
  }, [lineRows])
  const [jigScope, setJigScope] = useState({ section: '', line: '', names: null })
  /* 🔒 แท็บ AM (ผลิตตรวจเอง) = เห็นเฉพาะไลน์ของตัวเอง (11/11 · คำสั่ง user "ล็อกเห็นเฉพาะไลน์ตัวเอง")
     เดิมลิสต์ทุกไลน์ที่ลงทะเบียน AM ทั้งโรงงาน ⇒ พนักงานเห็นเครื่องข้ามไลน์ปนกัน
     แกนเดียวของ "บัญชีนี้เห็นไลน์ไหน" = `lineScope()` (utils/sectionScope.js) ห้ามคิดเองในหน้า
     · unlimited (admin / ขอบเขตไม่จำกัด) = เห็นทั้งโรงงานเหมือนเดิม · unsure = เขียนบนจอ
     · แท็บช่าง (PM) ไม่ล็อก — ช่างซ่อมข้ามไลน์เป็นงานปกติ (แกนสิทธิ์ช่าง = ทีม) */
  const amScope = useMemo(() => lineScope({ role: userRole, lineId: myLineId, sections: mySections, lines: scopeLines, scopeIdx }),
    [userRole, myLineId, mySections, scopeLines, scopeIdx])
  const amScopeSet = useMemo(() => (amScope.unlimited ? null : new Set(amScope.names)), [amScope])
  const [scanOpen, setScanOpen] = useState(false)   // 📷 สแกนป้ายเครื่อง → เลือกอุปกรณ์
  const [rawResults, setResults] = useState({})   // ที่คนกรอก
  /* 🧮 จุดคำนวณ (A − B) เติมค่า ①②③ จากจุด A/B ให้เอง — ทุกที่ที่อ่าน `results` (ตัดสิน/นับครบ/บันทึก) เห็นค่าชุดเดียวกัน */
  const results = useMemo(() => pmCalcResults(checkpoints, rawResults), [checkpoints, rawResults])
  const [notes, setNotes] = useState('')
  /* ✍️ รหัสผู้ตรวจจริง — คงค่าข้ามเครื่องในแท็บนี้ (คนเดียวไล่ตรวจหลายเครื่องติดกัน) · ล้างเมื่อปิดแท็บ */
  const [inspectorCode, setInspectorCodeRaw] = useState(() => { try { return sessionStorage.getItem('pm:inspector_code') || '' } catch { return '' } })
  const setInspectorCode = (v) => { setInspectorCodeRaw(v); try { v ? sessionStorage.setItem('pm:inspector_code', v) : sessionStorage.removeItem('pm:inspector_code') } catch { /* ไม่มี storage = จำไม่ได้ ไม่พัง */ } }
  /* 🪪 B4 (10/11) — ใบ AM: เปลี่ยนเครื่อง = ล้างรหัสบัตร · หัวหน้าเดินไล่ทีละเครื่องทีละคน
     จำข้ามเครื่อง = ลืมสแกนเครื่องถัดไปแล้วชื่อคนก่อนหน้าติดไปทั้งไลน์ (ชื่อผิดคน) · ใบ PM ช่าง = จำต่อเหมือนเดิม */
  useEffect(() => {
    if (isAmTeam(department)) setInspectorCode('')
  }, [selectedJig?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  /* ผู้ตรวจตัวจริงของใบในประวัติ — มีรหัสบัตร = คนตามบัตร (กฎใน amInspectorIdentity) */
  const inspectorOf = (insp) => amInspectorIdentity(insp, { empByCode: inspEmpByCode, posByUid: inspPosById, myUid: userId, myEmployeeId: myEmployeeId ?? null })
  const [saving, setSaving] = useState(false)
  /* 📝 ร่างในเครื่อง (มือถือ · 22/10 · audit handheld ข้อ 4) — ผลตรวจบันทึกทีเดียวตอนท้าย และ "เปลี่ยน/สแกนเครื่องอื่น"
     ล้างทุกช่องที่กรอกทันที ⇒ เก็บร่างต่อ เครื่อง|แผนก|คนกรอก แล้วถามกู้คืนเมื่อกลับมาเครื่องเดิม (utils/formDraft.js) */
  const isMobileView = useIsMobile()
  const [pendingDraft, setPendingDraft] = useState(null)
  const [inspections, setInspections] = useState([])
  const [viewInspection, setViewInspection] = useState(null)
  const [methodIndex, setMethodIndex] = useState({})
  const [teams, setTeams] = useState(pmTeamsSync())      // ทีมช่าง data-driven (mtn_teams)
  const [clDeptByJig, setClDeptByJig] = useState({})     // jig_id → Set(department) — ยึด department เป็นหลัก

  useEffect(() => { loadPmTeams().then(setTeams) }, [])
  // แผนกของแต่ละ jig จาก checklist ที่มีอยู่ (ยึด department เป็นหลักตามที่ user ยืนยัน)
  useEffect(() => {
    supabaseDR.from('checklists').select('equipment_id, department').eq('module', 'mtn').then(({ data, error }) => {
      if (error) setListErr(e => e || `${tr("รายการตรวจของแต่ละเครื่อง")}: ${error.message}`)
      const m = {}; (data ?? []).forEach(c => { (m[c.equipment_id] ||= new Set()).add(c.department) }); setClDeptByJig(m)
    })
  }, [])

  // ตัวตนคนกด (uid) — role/ชื่อ อ่านจาก context ข้างบนแล้ว ไม่ยิง `profiles` ซ้ำ
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data?.user?.id ?? null))
  }, [])
  // 🪪 B4 — บัญชีนี้ผูกพนักงานคนไหน (ตัดสิน "สแกนบัตรตัวเอง = ใบตัวเอง") · อ่านไม่ได้ = undefined (ไม่รู้ ห้ามเดาว่าไม่ใช่)
  useEffect(() => {
    if (!userId) return undefined
    let alive = true
    supabase.from('profiles').select('employee_id').eq('id', userId).maybeSingle().then(({ data, error }) => {
      if (alive) setMyEmployeeId(error ? undefined : (data?.employee_id ?? null))
    })
    return () => { alive = false }
  }, [userId])

  useEffect(() => {
    // เลือกเฉพาะคอลัมน์ที่จอใช้ (กฎ egress ข้อ 11) · อ่านไม่ได้ต้องบอก ห้ามขึ้น "ยังไม่มีอุปกรณ์"
    supabaseDR.from('jigs').select(JIG_COLS).eq('module', 'mtn').order('name').then(({ data, error }) => {
      if (error) setListErr(e => e || `${tr("ทะเบียนอุปกรณ์")}: ${error.message}`)
      setJigs(data ?? [])   // 🗄️ เก็บตัวที่ปลดระวางไว้ด้วย — ลิงก์ลึกไปดูประวัติยังเปิดได้ · ลิสต์ให้เลือกตรวจกรองออก (ล่าง)
    })
    fetchCategories() // primes the category color cache used by categoryColor()
    supabaseDR.from('fixture_point_kinds').select('*').eq('is_active', true).order('sort_order').then(({ data }) => { if (data?.length) setShimKinds(data) })
    fetchCheckingMethods().then(rows => setMethodIndex(indexByCode(rows)))
  }, [])

  // ── โหมดฝ่ายผลิต: รายการเครื่องซ้ายมือต้องเป็น "เครื่องที่ลงทะเบียน Daily PM" เท่านั้น ──
  // จัดกลุ่มตามไลน์ + สถานะว่ากะนี้ตรวจแล้วหรือยัง — ไม่ใช่เครื่องทุกตัวทุกแผนกแบบแท็บซ่อมบำรุง
  const [dailyLineByJig, setDailyLineByJig] = useState(null)   // jig_id -> [line_name] (null = แท็บอื่น)
  const [checkedThisShift, setCheckedThisShift] = useState({}) // jig_id -> 'pass' | 'fail'
  const [techInfo, setTechInfo] = useState(null)               // 🔧 ใบงานช่าง: { cpsByJig: Map, pendingByJig, error, unknown } · null = กำลังโหลด
  const [techSel, setTechSel] = useState(() => new Set())      // 🔧 เครื่องที่ช่างติ๊กเลือกจะไปตรวจ
  const [techReload, setTechReload] = useState(0)
  const [pmDue, setPmDue] = useState({ dept: '', byJig: {} })   // 📅 สถานะรอบ PM ต่อเครื่อง (ทีมช่าง) — dept ไม่ตรง = กำลังโหลด
  const [stSheetDirty, setStSheetDirty] = useState(false)      // ใบสถานี/งานช่างกรอกค้างอยู่ ⇒ ถามก่อนปิด popup
  const [techGo, setTechGo] = useState(false)                  // จอแคบ: กด "ตรวจเครื่องที่เลือก" แล้วไปหน้าใบ
  useEffect(() => {
    // 🔗 ทีม AM = `isAmTeam` (ห้าม hardcode 'production') · กะ/เวลาเริ่มกะ = `amShiftInfo` ชุดเดียวกับจอ AM/ผังรวมโรงงาน (08/10)
    if (!isAmTeam(department)) { setDailyLineByJig(null); setCheckedThisShift({}); return }
    let cancelled = false
    ;(async () => {
      const [{ data: tg, error: eTg }, { data: amCls, error: eCl }] = await Promise.all([
        supabaseDR.from('pm_daily_line_targets').select('jig_id, line_name').eq('is_active', true),
        supabaseDR.from('checklists').select('id, department').eq('module', 'mtn'),
      ])
      const ws = amShiftInfo().shiftStart
      const clIds = new Set((amCls ?? []).filter(c => isAmTeam(c.department)).map(c => c.id))
      const { data: insp, error: eIn } = await supabaseDR.from('inspections')
        .select('jig_id, status, checklist_id, am_part')
        .gte('inspected_at', ws.toISOString())
        .order('inspected_at', { ascending: false })
      if (cancelled) return
      // อ่านไม่ได้ = ป้าย "รอตรวจ/ยังไม่ลงทะเบียน" ในลิสต์ไม่จริง — ต้องเขียนบอก
      const eAm = eTg || eCl || eIn
      if (eAm) setListErr(e => e || `${tr("สถานะตรวจกะนี้")}: ${eAm.message}`)
      const st = {}
      for (const i of insp ?? []) {
        if (!clIds.has(i.checklist_id) || isTechInsp(i)) continue   // 🔧 ใบช่างไม่ใช่ใบพนักงาน (01/12)
        if (!st[i.jig_id]) st[i.jig_id] = i.status // ล่าสุดชนะ (เรียง desc แล้ว)
      }
      // 🔧 ใบงานช่าง: ข้อช่างต่อเครื่อง + ค้างกี่ข้อในรอบนี้ (อ่านไม่ได้ = ถือว่าค้าง + เขียนบอก)
      if (techMode) {
        const slot = amSlotOf(new Date())
        const ts = await loadAmTechState({ amClIds: [...clIds], fromDate: slot ? lookbackStart(slot.workDate) : null, toISO: null })
        if (cancelled) return
        const pend = {}
        for (const [jid, cps] of ts.cpsByJig) pend[jid] = techPendingAt(cps, slot, ts.doneByCp)
        setTechInfo({ cpsByJig: ts.cpsByJig, pendingByJig: pend, error: ts.error || '', unknown: !ts.doneByCp })
      }
      const byJig = {}
      ;(tg ?? []).forEach(t => { (byJig[t.jig_id] ||= []).push(t.line_name) })
      setDailyLineByJig(byJig)
      setCheckedThisShift(st)
    })()
    return () => { cancelled = true }
  }, [department, techMode, techReload])

  useEffect(() => {
    if (isAmTeam(department)) return
    let alive = true
    loadPmDueByJig(department).then(({ byJig, error }) => {
      if (!alive) return
      if (error) setListErr(e => e || `${tr('สถานะรอบ PM')}: ${error}`)
      setPmDue({ dept: department, byJig, error })
    })
    return () => { alive = false }
  }, [department, techReload])

  useEffect(() => {
    if (!equipParam || jigs.length === 0) { setSelectedJig(null); return }
    setSelectedJig(jigs.find(j => j.id === equipParam) ?? null)
  }, [equipParam, jigs])

  /* 🔗 ลิงก์ลึก `?insp=<id>` (11/12 · utils/inspLink.js) — มาจาก popup วันในแผน PM / สรุปรายเดือน
     เปิดประวัติใบนั้นทันทีหลังเลือกเครื่องแล้ว (ไม่ต้องไล่หาเครื่อง→แท็บประวัติเอง)
     · ใบต้องเป็นของเครื่องที่เลือก (`jig_id`) — ไม่ตรง/หาไม่เจอ = บอกบนจอ ห้ามเปิดใบผิดเครื่องเงียบๆ
     · ใช้ HistoryModal ตัวเดิม ⇒ ปุ่มอนุมัติ/แก้ไขคิดสิทธิ์ที่หน้านี้เหมือนกดจากแท็บประวัติ
     · เปิดแล้วล้าง `insp` ออกจาก URL กันปิดแล้วเด้งเปิดซ้ำ */
  const inspParam = searchParams.get('insp')
  const selJigId = selectedJig?.id ?? null
  useEffect(() => {
    if (!inspParam || !selJigId || selJigId !== equipParam) return
    let alive = true
    supabaseDR.from('inspections').select('*').eq('id', inspParam).maybeSingle().then(({ data, error }) => {
      if (!alive) return
      setParams({ insp: null })
      if (error) { toast.error(`${tr('เปิดใบตรวจไม่สำเร็จ')}: ${error.message}`); return }
      if (!data || data.jig_id !== selJigId) { toast.error(tr('ไม่พบใบตรวจนี้ในเครื่องที่เลือก — ดูในแท็บประวัติแทน')); setTab('history'); return }
      setTab('history')
      setViewInspection(data)
    })
    return () => { alive = false }
  }, [inspParam, selJigId, equipParam]) // eslint-disable-line react-hooks/exhaustive-deps

  // คง line filter (?line=) ไว้ตอนเลือกเครื่อง — มาจากปุ่ม "ไปหน้าตรวจ" ของ Daily PM รายไลน์
  const lineFilter = searchParams.get('line')
  /* ⚠️ ทุกตัวต้อง merge param เดิม — เขียน setSearchParams({...}) ตรงๆ จะล้าง ?tab= ของ PmHub
     แล้วจอเด้งออกจากแท็บที่ใช้อยู่ (บั๊กจริง 2026-09-16) · ล้าง param ตั้งใจด้วยค่า null */
  const pmDraftKey = isMobileView && selectedJig && userId && cpLoad.status === 'ok' && cpLoad.key === `${selectedJig.id}|${department}`
    ? `pm:${cpLoad.key}:${userId}` : null
  const pmDirty = !!pmDraftKey && !pendingDraft && pmHasInput(rawResults, notes)
  useDraftAutosave(pmDraftKey, { results: rawResults, notes }, pmDirty)
  const restorePmDraft = () => {
    const d = pendingDraft?.data; if (!d) return
    // เติมเฉพาะจุดตรวจที่ยังมีอยู่ในใบตอนนี้ (จุดที่ถูกลบออกจากเช็คลิสต์ทีหลัง ไม่เอากลับมา)
    setResults(prev => { const n = { ...prev }; Object.entries(d.results || {}).forEach(([k, v]) => { if (k in n) n[k] = { ...n[k], ...v } }); return n })
    if (d.notes) setNotes(d.notes)
    setPendingDraft(null)
  }
  const selectJigRaw = (jig) => setParams({ equip: jig.id })
  // มือถือ: เปลี่ยนเครื่องกลางฟอร์ม = บอกว่าเก็บร่างไว้แล้ว (เดิมล้างทุกช่องเงียบๆ) · ไม่ถาม/ไม่บล็อก — กลับมาเครื่องเดิมกู้คืนได้
  const selectJig = (jig) => {
    if (pmDirty && jig?.id !== selectedJig?.id) toast.info(`${tr("เก็บร่างผลตรวจ")} ${selectedJig?.name || ''} ${tr("ไว้ในเครื่องแล้ว — กลับมาเลือกเครื่องนี้เพื่อกู้คืน")}`)
    selectJigRaw(jig)
  }
  const clearJig = () => setParams({ equip: null })            // กลับไปลิสต์ (จอแคบ)
  const setDept = (d) => setParams({ dept: d, line: null })    // เปลี่ยนแผนก = ล้างตัวกรองไลน์ (พฤติกรรมเดิม)

  /* 📜 ประวัติการตรวจของเครื่องนี้ — **ของทีมที่กำลังดูเท่านั้น**  (แก้ 2026-11-10 · คำสั่ง user)

     🔴 เดิมดึงด้วย `.eq('jig_id', jigId)` ล้วน + `limit(30)` ⇒ เครื่องที่มี checklist ทั้ง AM และ PM
        (วัดจริง DR 6 เครื่อง / 112 ใบ) ได้ใบของทั้ง 2 ทีม **ปนกันในลิสต์เดียวโดยไม่มีอะไรบอกว่าใบไหนของใคร**
        และโควตา 30 ใบถูกใช้ร่วมกัน ⇒ ทีมที่ตรวจถี่กว่ากินช่องจนใบของอีกทีมหลุดหาย
        (PF-H101: AM 22 ใบ · DIE MTN 1 ใบ — ใบช่างมีสิทธิ์ไม่โผล่เลย)
     🔑 ลำดับสำคัญ: **ถามทีมของ checklist ก่อน แล้วจึงดึงใบ** — รู้ทีหลังแก้โควตาที่ถูกกินไปแล้วไม่ได้
     🔴 อ่านทีมไม่ได้ = ถอยไปพฤติกรรมเดิม (ดึงด้วย jig_id) + `teamsKnown:false` ให้จอเขียนว่าอาจปนทีม
        **ห้ามโชว์ลิสต์ว่างเงียบๆ** · ใบที่ชี้ทีมไม่ได้นับเป็น `unknownN` เขียนบนจอ ไม่กลืน   */
  const fetchHistory = async (jigId) => {
    setShowOther(false); setHistOther([])
    /* ① ทีมเจ้าของทุก checklist ของเครื่องนี้ (ไม่ใช่แค่ของใบที่ดึงมา) */
    const clRes = await supabaseDR.from('checklists').select('id, department').eq('equipment_id', jigId).eq('module', 'mtn')
    if (curJigRef.current !== jigId) return // เปลี่ยนเครื่องไปแล้ว — คำตอบนี้เป็นของเครื่องก่อน
    const teamsKnown = !clRes.error
    if (clRes.error) toast.error(`${tr("อ่านทีมของใบตรวจไม่สำเร็จ — ประวัติอาจปนทีมอื่น")}: ${clRes.error.message}`)
    const clRows = clRes.data ?? []
    setClDeptById(Object.fromEntries(clRows.map(c => [c.id, c.department])))
    const mineIds = clRows.filter(c => c.department === department).map(c => c.id)
    const otherIds = clRows.filter(c => c.department !== department).map(c => c.id)

    /* ② ใบของทีมนี้ (โควตา 30 ใบเป็นของทีมนี้คนเดียว) · อ่านทีมไม่ได้ = ถอยไปดึงทั้งเครื่องแบบเดิม */
    const base = () => supabaseDR.from('inspections').select('*').order('inspected_at', { ascending: false }).limit(30)
    let data = [], eH = null
    if (!teamsKnown) ({ data, error: eH } = await base().eq('jig_id', jigId))
    else if (mineIds.length) ({ data, error: eH } = await base().in('checklist_id', mineIds))
    if (curJigRef.current !== jigId) return
    if (eH) toast.error(`${tr("โหลดประวัติการตรวจไม่สำเร็จ")}: ${eH.message}`)
    setInspections(data ?? [])

    /* ③ นับใบของทีมอื่น + ใบที่ชี้ทีมไม่ได้ (ไม่ดึงเนื้อถ้าไม่กดดู) — ตัวเลขต้องขึ้นจอ ห้ามเงียบ
       นับไม่ได้ = `null` ให้จอเขียนว่าไม่รู้ **ห้ามแสดงเป็น 0** (0 = "ไม่มีใบของทีมอื่น" คนละเรื่อง) */
    if (!teamsKnown) setHistMeta({ otherN: null, unknownN: null, otherTeams: [], teamsKnown: false })
    else {
      const headCount = (ids) => (ids.length
        ? supabaseDR.from('inspections').select('id', { count: 'exact', head: true }).in('checklist_id', ids)
        : Promise.resolve({ count: 0, error: null }))
      const [oRes, mRes, allRes] = await Promise.all([
        headCount(otherIds), headCount(mineIds),
        supabaseDR.from('inspections').select('id', { count: 'exact', head: true }).eq('jig_id', jigId),
      ])
      if (curJigRef.current !== jigId) return
      const otherN = oRes.error ? null : (oRes.count ?? 0)
      const mineN = mRes.error ? null : (mRes.count ?? 0)
      /* ใบของเครื่องนี้ที่ไม่ได้ผูก checklist ของเครื่องนี้เลย = ชี้ทีมไม่ได้ (วัดจริง 10/11 = 0 ใบ) */
      const unknownN = (allRes.error || otherN === null || mineN === null)
        ? null : Math.max(0, (allRes.count ?? 0) - otherN - mineN)
      const oTeams = [...new Set(clRows.filter(c => c.department !== department).map(c => c.department).filter(Boolean))]
      setHistMeta({ otherN, unknownN, otherTeams: oTeams, otherIds, teamsKnown: true })
    }

    /* ✍️ B2 — ตำแหน่งคนตรวจ (Main) · อ่านไม่ได้ = ไม่รู้ ⇒ สายอนุมัติไม่บล็อกแต่เขียนบนจอ */
    const uids = [...new Set((data ?? []).map(i => i.inspector_id).filter(Boolean))]
    // 🪪 B4 — ใบที่มีรหัสบัตร ตำแหน่งผู้ตรวจ = ของคนตามบัตร (ค้นทั้งค่าดิบ + ค่าที่ปรับรูป แล้วตัดสินด้วย findByBadge)
    const codes = [...new Set((data ?? []).flatMap(i => i.inspector_code ? [i.inspector_code, normBadgeCode(i.inspector_code)] : []))]
    const [pRes, eRes] = await Promise.all([
      uids.length ? supabase.from('profiles').select('id, position').in('id', uids) : Promise.resolve({ data: [] }),
      codes.length ? supabase.from('employees').select('id, employee_id_code, position').in('employee_id_code', codes) : Promise.resolve({ data: [] }),
    ])
    if (curJigRef.current !== jigId) return
    if (pRes.error) toast.error(`${tr("อ่านตำแหน่งคนตรวจไม่สำเร็จ — ลำดับขั้นอนุมัติ AM จะไม่ถูกตรวจ")}: ${pRes.error.message}`)
    setInspPosById(Object.fromEntries((pRes.data ?? []).filter(p => p.position).map(p => [p.id, p.position])))
    if (eRes.error) toast.error(`${tr("อ่านตำแหน่งผู้ตรวจตามบัตรไม่สำเร็จ — ลำดับขั้นอนุมัติ AM จะไม่ถูกตรวจ")}: ${eRes.error.message}`)
    setInspEmpByCode(Object.fromEntries((data ?? []).filter(i => i.inspector_code).map(i => {
      const e = findByBadge(eRes.data ?? [], i.inspector_code)
      return [normBadgeCode(i.inspector_code), e ? { id: e.id, position: e.position || null } : null]
    }).filter(([, v]) => v)))
    /* ผลตรวจ NG ใบไหนเปิดใบซ่อมไปแล้วบ้าง — กันเปิดซ้ำ + ให้กลับมาเปิดทีหลังได้ถ้าตอนนั้นกด "ไว้ก่อน"
       (ไม่งั้นเป็นทางตัน: ข้ามครั้งเดียวแล้วไม่มีทางเปิดจากผลตรวจใบนั้นอีกเลย)
       ⚠️ tolerant กับ 42703 — ยังไม่ apply migration ต้องใช้หน้านี้ได้ตามปกติ */
    const failIds = (data ?? []).filter(i => i.status === 'fail').map(i => i.id)
    if (!failIds.length) { setMoByInsp({}); return }
    const { data: mos, error } = await supabaseDR.from('mtn_orders')
      .select(AM_MO_COLS).in('source_inspection_id', failIds)   // คอลัมน์ครบให้ moStatusLabel() ตัดสินได้
    if (curJigRef.current !== jigId) return
    if (error) { setMoByInsp({}); return }
    const m = {}; (mos ?? []).forEach(o => { m[o.source_inspection_id] = o })
    setMoByInsp(m)
  }

  /* 👀 กดดูใบของทีมอื่นบนเครื่องเดียวกัน — โหลดตอนกด ไม่ดึงมาเปล่าๆ (egress · กฎเขียน DB ข้อ 11)
     ปิดแล้วเปิดใหม่ไม่ดึงซ้ำ · ล้างทุกครั้งที่เปลี่ยนเครื่อง (fetchHistory) */
  const toggleOtherHist = async () => {
    if (showOther) { setShowOther(false); return }
    const ids = histMeta?.otherIds ?? []
    if (!ids.length) { setShowOther(true); return }
    if (histOther.length) { setShowOther(true); return }
    const jigId = curJigRef.current
    const { data, error } = await supabaseDR.from('inspections').select('*')
      .in('checklist_id', ids).order('inspected_at', { ascending: false }).limit(30)
    if (curJigRef.current !== jigId) return
    if (error) { toast.error(`${tr("โหลดใบของทีมอื่นไม่สำเร็จ")}: ${error.message}`); return }
    setHistOther(data ?? [])
    setShowOther(true)
  }

  /* ทีมช่างตั้งต้นของใบซ่อมที่จะเปิด
     ⚠️ AM = ผลิตตรวจเอง — เจอ NG แล้ว **ส่งกลับให้ผลิตซ่อมเองไม่ได้** ต้องเดาทีมช่างจากชนิดอุปกรณ์
        (jig → JIG MTN · die → DIE MTN · อื่น → MTN) แล้วให้คนเลือกทับได้เสมอ */
  const defaultMoTeam = () => (isAmTeam(department)
    ? (teamForEquipmentKind(selectedJig?.equipment_type) || 'maintenance')
    : (teamKeyOf(department) || 'maintenance'))

  /* 🧩 23/11 สถานี AM: ใบรวมบันทึกหลายอุปกรณ์ทีเดียว ⇒ prompt ต้องรู้ "อุปกรณ์ของใบนี้" (ไม่ใช่ selectedJig เสมอ)
     + ทีมเจ้าของ PM ของตัวนั้น (gripper → JIG MTN · robot → MTN) · NG หลายตัว = ต่อคิวเปิดทีละใบ */
  const [moQueue, setMoQueue] = useState([])
  /* 🧩 สถานี AM (23/11) — โหมด AM เท่านั้น · อ่านไม่ได้ = ใช้ใบเดี่ยวเหมือนเดิม + บอกบนจอ (ไม่บล็อกการตรวจ) */
  const [amSt, setAmSt] = useState({ stations: [], members: [], err: '' })
  const [singleJigId, setSingleJigId] = useState(null)   // กด "ประวัติเครื่องนี้" จากใบสถานี = ดูใบเดี่ยวของเครื่องนั้น
  useEffect(() => {
    if (!amMode) return undefined
    let alive = true
    Promise.all([
      supabaseDR.from('am_stations').select('id, name, line_name, is_active, sort_order').eq('is_active', true),
      supabaseDR.from('am_station_members').select('station_id, jig_id, sort_order'),
    ]).then(([a, b]) => {
      if (!alive) return
      if (a.error || b.error) { setAmSt(p => ({ ...p, err: (a.error || b.error).message })); return }
      setAmSt({ stations: a.data || [], members: b.data || [], err: '' })
    })
    return () => { alive = false }
  }, [amMode])
  const stationIx = useMemo(() => buildStationIndex(amSt.stations, amSt.members), [amSt])
  const station = (amMode && selectedJig && singleJigId !== selectedJig.id) ? (stationIx.byJig.get(selectedJig.id) || null) : null
  const stationJigs = useMemo(() => (station ? stationIx.membersOf(station.id).map(id => jigs.find(j => j.id === id)).filter(Boolean) : []),
    [station, stationIx, jigs])
  /** ทีมเจ้าของ PM ของอุปกรณ์ (ทีมช่างที่มีใบตรวจของตัวนี้) — ใบซ่อมจาก NG ในใบสถานีวิ่งไปทีมนี้ (gripper → JIG MTN) */
  const ownerTeamOf = (jig) => [...(clDeptByJig[jig?.id] || [])].find(d => !isAmTeam(d))
    || teamForEquipmentKind(jig?.equipment_type) || 'maintenance'
  const openMoPrompt = (insp, ngTopics, jig = null, team = null) => {
    setMoTeam(team || defaultMoTeam()); setMoWaiving(false); setMoWaiveReason('')
    setMoPrompt({ insp, ngTopics, jig: jig || selectedJig })
  }
  useEffect(() => {
    if (moPrompt || !moQueue.length) return
    const [next, ...rest] = moQueue
    setMoQueue(rest)
    openMoPrompt(next.insp, next.ngTopics, next.jig, next.team)
  }, [moPrompt, moQueue]) // eslint-disable-line react-hooks/exhaustive-deps

  /* 🔧 B3 (02/11) — AM เจอผิดปกติ ⇒ ต้องเปิด MO **หรือ** เขียนเหตุผลว่าทำไมไม่เปิด (บอร์ด AM เห็นทั้งคู่)
     🔴 ยังไม่ apply migration (ไม่มีคอลัมน์ mo_waived_reason) = ข้ามไม่ได้ ต้องเปิด MO (fail-closed + บอกบนจอ) */
  const isAmPrompt = moPrompt ? isAmTeam(clDeptById[moPrompt.insp?.checklist_id] ?? department) : false
  const waiveMo = async () => {
    if (!moPrompt) return
    const reason = moWaiveReason.trim()
    if (!amWaiverReasonValid(reason)) { toast.error(`${tr("เขียนเหตุผลอย่างน้อย")} ${AM_WAIVER_MIN_LEN} ${tr("ตัวอักษร")}`); return }
    setMoSaving(true)
    try {
      const res = await supabaseDR.from('inspections')
        .update({ mo_waived_reason: reason, mo_waived_by: userId || null, mo_waived_at: new Date().toISOString() })
        .eq('id', moPrompt.insp.id).select('id')
      if (res.error?.code === '42703' || res.error?.code === 'PGRST204') {
        toast.error(tr("ยังบันทึกเหตุผล \"ไม่เปิดใบซ่อม\" ไม่ได้ — ยังไม่ได้ apply migration 20261102_am_ng_mo_waiver_dr (แจ้ง admin) · ตอนนี้ต้องเปิดใบแจ้งซ่อม"))
        return
      }
      if (!checkWriteRows(res, tr("บันทึกเหตุผลที่ไม่เปิดใบซ่อม"))) return
      setInspections(prev => prev.map(i => (i.id === moPrompt.insp.id ? { ...i, mo_waived_reason: reason } : i)))
      setMoPrompt(null)
      toast.success(tr("บันทึกเหตุผลแล้ว — บอร์ด AM จะแสดงเหตุผลนี้แทนใบซ่อม"))
    } finally { setMoSaving(false) }
  }

  // เปิดจากแท็บประวัติ (เคสกด "ไว้ก่อน" ตอนบันทึก) — ต้องไปหาชื่อจุดที่ไม่ผ่านของใบนั้นมาก่อน
  const openMoFromHistory = async (insp) => {
    const { data } = await supabaseDR.from('inspection_results')
      .select('checkpoint_id').eq('inspection_id', insp.id).eq('status', 'fail')
    const names = (data ?? []).map(r => checkpoints.find(c => c.id === r.checkpoint_id)?.name).filter(Boolean)
    // จุดตรวจถูกลบ/ย้ายแผนกไปแล้ว = หาชื่อไม่เจอ — ยังเปิดใบได้ แต่ต้องบอกตรงๆ ว่าดูรายละเอียดที่ผลตรวจ
    openMoPrompt(insp, names.length ? names : ['(ดูรายละเอียดในผลตรวจ)'])
  }

  const createMoFromInspection = async () => {
    const moJig = moPrompt?.jig || selectedJig   // 🧩 ใบสถานี: อุปกรณ์ของใบนี้ ไม่ใช่ตัวที่เปิดอยู่
    if (!moPrompt || !moJig) return
    const { insp, ngTopics } = moPrompt
    setMoSaving(true)
    try {
      const now = new Date()
      // วันงาน (ตัด 08:00 ตามกะ) — ห้าม toISOString (UTC เพี้ยนช่วงเช้ามืด)
      const wd = new Date(now); if (wd.getHours() < 8) wd.setDate(wd.getDate() - 1)
      const workDate = `${wd.getFullYear()}-${String(wd.getMonth() + 1).padStart(2, '0')}-${String(wd.getDate()).padStart(2, '0')}`
      const payload = {
        status: 'pending', current_step: 1, report_at: now.toISOString(), work_date: workDate,
        repair_scope: 'in_line',
        line_name: moJig.line_name || null,
        mtn_dept: teamKeyOf(moTeam) || 'maintenance',
        machine_no: moJig.machine_no || moJig.jig_no || null,
        /* 🔴 อาการ/กลุ่ม = หัวข้อที่ตรวจไม่ผ่านจริง **ห้าม hardcode 'อื่นๆ'** (แก้ 2026-09-23)
           บั๊กคลาสเดียวกับใบที่เปิดจากดาวน์ไทม์ — เขียน 'อื่นๆ' ทับทั้งที่ `ngTopics`
           บอกอยู่แล้วว่าไม่ผ่านข้อไหน ⇒ ใบพวกนี้ไปกองรวมในถังขยะของพาเรโต
           มีด่าน regressionGuards กฎ no-hardcoded-other-category */
        problem_characteristic: ngTopics[0] || 'อื่นๆ',
        problem_group: 'ผลตรวจ PM/AM ไม่ผ่าน',
        report_note: `[${tr("จากผลตรวจ")} ${isAmTeam(department) ? 'AM' : 'PM'}] ${moJig.name} — ${tr("จุดที่ไม่ผ่าน")}: ${ngTopics.join(', ')}`,
        // reported_by_uid: ให้ edge แจ้งกลับ "ผู้แจ้ง" ได้ทุกขั้น — เดิมหน้านี้ไม่เคยส่ง ⇒ ใบที่เปิดจากผลตรวจ PM/AM
        //   ไม่มีใครถูกเด้งตอนใบถึงคิวตัวเอง (เหตุผลเดียวกับที่ MtnRepair แก้ไปแล้ว 2026-09-14)
        reporter_prod: fullName || null, reported_by_name: fullName || null, reported_by_uid: userId || null,
        source_inspection_id: insp.id,
      }
      let { data, error } = await supabaseDR.from('mtn_orders').insert(payload).select().single()
      // ยังไม่ apply migration = ไม่มีคอลัมน์ผูกที่มา → เปิดใบได้ แต่ต้องบอกว่าผูกกลับผลตรวจไม่ได้
      if (error?.code === '42703') {
        const { source_inspection_id: _drop, ...slim } = payload // eslint-disable-line no-unused-vars
        ;({ data, error } = await supabaseDR.from('mtn_orders').insert(slim).select().single())
        if (!error) toast.info(tr("เปิดใบซ่อมแล้ว แต่ยังผูกกลับผลตรวจไม่ได้ — ยังไม่ได้รัน migration 20260902_mtn_order_from_inspection (แจ้ง admin)"))
      }
      if (error) {
        toast.error(error.code === '23505' ? tr("ผลตรวจใบนี้มีใบแจ้งซ่อมอยู่แล้ว") : error.message)
        return
      }
      fetch(edgeFnUrl('send-mtn-notification'), {
        // ส่ง "ชื่อทีม" ในข้อความแจ้งเตือน (DB เก็บรหัส) — เหตุผลเดียวกับ notifyMtn ใน MtnRepair.jsx
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'mtn_reported', mo: { ...data, mtn_dept: deptNameOf(data.mtn_dept) } }),
      }).catch(() => {})
      setMoByInsp(prev => ({ ...prev, [insp.id]: data }))
      setMoPrompt(null)
      toast.success(`${tr("เปิดใบแจ้งซ่อมแล้ว → แจ้งถึงทีม")} ${deptNameOf(moTeam) || 'MTN'} — ${tr("ติดตามต่อที่หน้าแจ้งซ่อม")} MTN`)
    } finally {
      setMoSaving(false)
    }
  }

  useEffect(() => {
    curJigRef.current = selectedJig?.id ?? null
    if (!selectedJig || !userId) return
    const req = ++loadReqRef.current
    const live = () => req === loadReqRef.current
    const key = `${selectedJig.id}|${department}`
    setResults({}); setNotes(''); setTab(openHistRef.current ? 'history' : 'record'); openHistRef.current = false; setActiveCpId(null); setPendingDraft(null)
    setShimVals({})
    // ล้างของเครื่องก่อนทันที — ระหว่างโหลดห้ามโชว์/บันทึกด้วยจุดตรวจของเครื่องเก่า
    setChecklistId(null); setCheckpoints([]); setFrames([]); setOtherDepts([]); setInspections([]); setMoByInsp({})
    setCpLoad({ key, status: 'loading', msg: '' })
    // จุดชิมของ fixture นี้ (ทะเบียน /fixture) — ไม่มี machine_id = ไม่ใช่ fixture ที่ผูกกับ machines → ไม่มีจุด
    if (selectedJig.machine_id) {
      supabaseDR.from('fixture_points').select('*').eq('machine_id', selectedJig.machine_id).eq('is_active', true).order('sort_order')
        .then(({ data, error }) => { if (!live()) return; if (error) toast.error(`${tr("โหลดจุดชิมไม่สำเร็จ")}: ${error.message}`); setShimPoints(data ?? []) })
    } else setShimPoints([])
    // เฟรมรูป 360° (ถ้าไม่มี jig_images → ใช้รูปหลัก image_path เป็นเฟรมเดียว)
    // รูปแยกตามแผนก (26/11 · utils/jigFrames.js) — เห็นเฉพาะชุดรูปของแผนกที่กำลังตรวจ
    loadDeptFrames([selectedJig.id], department).then(({ rows: data, error }) => {
      if (!live()) return
      if (error) toast.error(`${tr("โหลดรูปเครื่องไม่สำเร็จ")}: ${error.message}`)
      let fr = (data ?? []).map(im => ({ id: im.id, url: getPublicUrl(im.image_path) }))
      if (!fr.length && selectedJig.image_path) fr = [{ id: 'legacy', url: getPublicUrl(selectedJig.image_path) }]
      setFrames(fr)
    })
    // ⚠️ อ่านอย่างเดียว — แค่เปิดดูเครื่องต้องไม่สร้าง checklist ของแผนกที่กำลังดูอยู่
    //    (เดิมใช้ getOrCreateChecklist ตรงนี้ → เกิด checklist เปล่าค้างในแท็บแผนกนั้นตลอดไป)
    //    ไม่มี checklist = ไม่มีจุดตรวจ → handleSave กันไว้แล้ว (checkpoints.length === 0 = บันทึกไม่ได้)
    ;(async () => {
      let cl, cps
      try {
        cl = await findChecklist(selectedJig.id, 'mtn', department)
        const { data, error } = cl
          ? await supabaseDR.from('jig_checkpoints').select('*').eq('checklist_id', cl.id).order('sort_order')
          : { data: [], error: null }
        if (error) throw error
        cps = data ?? []
      } catch (e) {
        // อ่านไม่ได้ ≠ "ยังไม่มีรายการตรวจ" — ต้องบอกตรงๆ ให้กดลองใหม่ (กฎความซื่อสัตย์ของจอ)
        if (live()) setCpLoad({ key, status: 'error', msg: e?.message || String(e) })
        return
      }
      // 🗓️ ใบ AM: ข้อไหนถึงรอบกะนี้ (อ่านประวัติไม่ได้ = ทุกข้อถึงรอบ + เขียนบอก)
      let fInfo = { key, notDue: new Map(), err: '' }
      if (isAmTeam(department) && cps.length) {
        const opOnly = splitByChecker(cps).operator   // 🔧 ข้อช่างไม่อยู่ในใบพนักงาน (01/12)
        const ld = await loadAmCpLastDone(opOnly)
        const sp = splitDueCps(opOnly, amSlotOf(new Date()), ld.map)
        fInfo = { key, notDue: new Map(sp.notDue.map(x => [x.cp.id, x])), err: ld.error ? String(ld.error) : '' }
      }
      if (!live()) return
      setFreqInfo(fInfo); setShowNotDue(false)
      setChecklistId(cl?.id ?? null)
      setCheckpoints(cps)
      setCpLoad({ key, status: 'ok', msg: '' })
      const init = {}
      cps.forEach(c => { init[c.id] = { v1: '', v2: '', v3: '', attr: '', note: '', mval: '', reason: '', reasonAccepted: false } })
      setResults(init)
      const saved = isMobileView ? loadDraft(`pm:${key}:${userId}`) : null
      setPendingDraft(saved && pmHasInput(saved.data?.results, saved.data?.notes) ? saved : null)
      // ไม่มีจุดตรวจของแผนกนี้ → หาให้เลยว่าแผนกอื่นลงไว้ไหม จะได้ไม่ต้องไล่กดทีละแท็บ
      if (!cps.length) {
        listChecklistsByDept(selectedJig.id, 'mtn')
          .then(rows => { if (live()) setOtherDepts(rows.filter(r => r.department !== department && r.checkpointCount > 0)) })
          .catch(() => { if (live()) setOtherDepts([]) })
      }
    })()
    fetchHistory(selectedJig.id)
  }, [selectedJig, department, userId, cpReload]) // eslint-disable-line react-hooks/exhaustive-deps

  /* วัดความสูงจริงของแถบรูปที่ติดบน (จอแคบ) — เอาไปเว้น `scrollMarginTop` ให้แถวเช็ค
     ไม่วัด/เดาเลข = คลิกหมุดแล้วแถวถูกเลื่อนไปนอนใต้รูปพอดี มองไม่เห็นสิ่งที่เพิ่งกด */
  useEffect(() => {
    const el = viewerRef.current
    if (!el || typeof ResizeObserver === 'undefined') { setViewerH(0); return }
    const ro = new ResizeObserver(() => setViewerH(el.getBoundingClientRect().height))
    ro.observe(el)
    setViewerH(el.getBoundingClientRect().height)
    return () => ro.disconnect()
  }, [selectedJig, checkpoints, frames, viewerOpen, isNarrow, isWide])
  useEffect(() => {
    const el = progRef.current
    if (!el || typeof ResizeObserver === 'undefined') { setProgH(0); return }
    const ro = new ResizeObserver(() => setProgH(el.getBoundingClientRect().height))
    ro.observe(el)
    setProgH(el.getBoundingClientRect().height)
    return () => ro.disconnect()
  }, [selectedJig, checkpoints, cpLoad.status, frames, isNarrow, isWide])

  // คลิกหมุดบนรูป → เลื่อนไปแถวเช็คของจุดนั้น (โหมดจิ้มหมุดไม่ต้องเลื่อน — ข้อโผล่ใต้รูปอยู่แล้ว)
  /* 🔴 เทียบ "โหมดจิ้มหมุดเปิดจริง" ไม่ใช่แค่ `pinFocus` (20/10) — pinFocus ค่าเริ่ม = true แม้เครื่องไม่มีรูป/ปักไม่ครบ
     ⇒ เดิมกดชิป/หมุดแล้วไม่เลื่อนไปแถวเลย · เงื่อนไขต้องตรงกับ `focusOn` ในส่วนวาด */
  const focusOnNow = pinFocus && frames.length > 0 && checkpoints.length > 0   // ต้องตรงกับ `focusOn` ในแท็บบันทึก
  useEffect(() => {
    if (focusOnNow) return
    if (activeCpId && rowRefs.current[activeCpId]) rowRefs.current[activeCpId].scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [activeCpId, focusOnNow])

  /* ข้อนี้กรอกครบหรือยัง — เกณฑ์เดียวกับที่ปุ่มบันทึกใช้นับ "ยังไม่ครบกี่จุด"
     ⚠️ แก้ที่นี่ต้องแก้ปุ่มบันทึกด้วย ไม่งั้นแถบความคืบหน้ากับปุ่มตอบคนละเลข */
  const cpFilled = (cp) => cpFilledOf(cp, results[cp.id])

  const computeOverall = () => overallOf(checkpoints, results)

  /* 🔴 ตรวจไม่ครบ = บันทึกไม่ได้ (19/11) — บอกเลขข้อที่ขาด (ลำดับเดียวกับชิป "ยังไม่ตรวจ") + พาไปข้อแรก */
  const blockIncomplete = () => {
    const miss = checkpoints.filter(cp => !cpFilled(cp))
    if (!miss.length) return false
    const nos = miss.map(cp => checkpoints.indexOf(cp) + 1)
    toast.error(`${tr("บันทึกไม่ได้ — ยังไม่ได้ตรวจ")} ${miss.length} ${tr("จุด (ข้อ")} ${nos.slice(0, 10).join(', ')}${nos.length > 10 ? ' …' : ''}) — ${tr("ตรวจให้ครบทุกข้อก่อน")}`)
    setActiveShimId(null); setActiveCpId(miss[0].id)
    return true
  }

  /* 🚩 โหลดประวัติ NG ของเครื่องที่เลือก — guard กัน stale (กฎเขียน DB ข้อ 4) */
  useEffect(() => {
    let alive = true
    if (!selectedJig?.id) { setNgHist({ byCp: {}, machine: null, error: '' }); return undefined }
    loadNgHistory(selectedJig).then(r => { if (alive) setNgHist(r) })
      .catch(e => { if (alive) setNgHist({ byCp: {}, machine: null, error: String(e?.message || e) }) })
    return () => { alive = false }
  }, [selectedJig?.id, selectedJig?.machine_id, selectedJig?.machine_no])   // eslint-disable-line react-hooks/exhaustive-deps

  /* ของเก่าที่ "ยกมาได้" ของจุดนี้ — null = ต้องพิมพ์เอง (กฎทั้งหมดอยู่ utils/ngReason.js) */
  const ngCarryOf = (cpId) => {
    const h = ngHist.byCp?.[cpId]
    return h ? carryNgReason({ prev: h.prev, mo: h.mo, machine: ngHist.machine }) : null
  }
  const okWarnOf = (cpId) => {
    const h = ngHist.byCp?.[cpId]
    return h ? okWhileMoOpen({ attr: 'ok', mo: h.mo, machine: ngHist.machine }) : null
  }

  const handleSave = async () => {
    if (checkpoints.length === 0) return
    if (blockIncomplete()) return   // ด่านซ้ำ — ปุ่มเช็คแล้วแต่ห้ามพึ่งปุ่มอย่างเดียว
    // 🔴 จุดตรวจ/ใบตรวจต้องเป็นของเครื่อง+แผนกที่เปิดอยู่จริง (กันคำตอบเก่าทับ — ดู loadReqRef)
    //    checklistId + checkpoints ถูก set คู่กันใน callback เดียวที่ผ่าน live() แล้ว ⇒ เช็ค key พอ
    if (cpLoad.status !== 'ok' || cpLoad.key !== `${selectedJig?.id}|${department}`) {
      toast.error(tr("ข้อมูลจุดตรวจยังโหลดไม่เสร็จหรือไม่ตรงกับเครื่องที่เปิดอยู่ — รอสักครู่แล้วกดบันทึกใหม่"))
      return
    }
    /* 🚩 ด่าน "NG ต้องมีเหตุผล" (19/11 · คำสั่ง user) — ตัดสินที่ `ngReasonCheck()` ที่เดียว
       🔴 เช็ค**ตอนกดบันทึกจริง** ไม่ใช่แค่ซ่อนปุ่ม — ช่องเหตุผลเป็นของรายจุด คนเลื่อนข้ามได้ */
    {
      const bad = []
      checkpoints.forEach((cp, i) => {
        if (cp.type === 'variable' || cp.type === 'measure') return   // ค่าที่วัดมา ตัวเลขคือคำอธิบาย
        const r = results[cp.id] ?? {}
        const chk = ngReasonCheck({ attr: r.attr, text: r.reason, carry: ngCarryOf(cp.id), accepted: !!r.reasonAccepted })
        if (!chk.ok) bad.push(`${tr("ข้อ")} ${i + 1} ${cp.name}: ${chk.blockText}`)
      })
      if (bad.length) { toast.error(`${tr("ยังบันทึกไม่ได้")} — ${bad.length} ${tr("ข้อที่ติ๊ก NG ไม่มีเหตุผล")}\n${bad.slice(0, 3).join('\n')}`); return }
    }
    setSaving(true)
    try {
      const overall = computeOverall()
      /* 🪪 B4 (10/11 · user) — ใบ AM: ต้องสแกนบัตรผู้ตรวจทุกใบ (มาตรฐานเดียว) + คนที่บันทึก = ผู้ทวนสอบหน้าเครื่อง
         ⇒ ผ่านสายอนุมัติ = "หัวหน้ากลุ่มรับทราบรายวัน" ไปพร้อมกันในแถวเดียว · กฎทั้งหมดอยู่ utils/amApproval.js
         อ่านพนักงาน "ตอนกด" (ไม่ใช่ค่าที่ช่องโชว์ไว้ก่อนหน้า) — ด่านตอนเขียนจริง */
      let approvalPatch = {}, onSite = null, badgeEmp = null
      /* 🪪 11/11 (คำสั่ง user "ใบ PM ของช่าง บังคับสแกนบัตรก่อน") — ด่านบัตรใช้กับ **ทุกใบ** ทั้ง AM และ PM
         กฎตัดสินบัตรตัวเดียวกัน (`amBadgeGate`) · ส่วน "บันทึกหน้าเครื่อง = รับทราบรายวัน" ยังเป็นของใบ AM เท่านั้น
         (ใบ PM อนุมัติขั้นเดียวเหมือนเดิม — ไม่แตะ) */
      {
        const raw = inspectorCode.trim()
        let hits = 0, loadError = false
        if (normBadgeCode(raw)) {
          const { data: rows, error: eEmp } = await supabase.from('employees')
            .select('id, employee_id_code, name, position').in('employee_id_code', [...new Set([raw, normBadgeCode(raw)])])
          loadError = !!eEmp
          hits = (rows ?? []).filter(e => normBadgeCode(e.employee_id_code) === normBadgeCode(raw)).length
          badgeEmp = findByBadge(rows ?? [], raw)
        }
        const gate = amBadgeGate({ code: raw, employee: badgeEmp, hits, loadError, kind: isAmTeam(department) ? 'AM' : 'PM' })
        if (!gate.ok) { toast.error(gate.text); return }
      }
      if (isAmTeam(department)) {
        onSite = amOnSiteApproval({
          inspectorRank: positionRank(badgeEmp.position), approverRank: positionRank(myPosition),
          isSelf: myEmployeeId === undefined ? null : (!!myEmployeeId && badgeEmp.id === myEmployeeId),
          canApprove: amApproveAllowed({ can: (r, a) => can(r, a, userRole), isSeeded: isActionSeeded }) && deptWrite?.ok !== false
            && amLineWriteOf(selectedJig?.line_name).ok,   // A4: อนุมัติหน้าเครื่อง = ไลน์ในขอบเขตเท่านั้น (ไม่ผ่าน = บันทึกเป็นรออนุมัติ)
          isShared: !!isSharedAccount,
        })
        if (onSite.approve) approvalPatch = { approval_status: 'approved', approved_by: userId, approved_at: new Date().toISOString() }
      }
      const { data: insp, error: e1 } = await supabaseDR.from('inspections').insert({
        jig_id: selectedJig.id, checklist_id: checklistId, inspector_id: userId, status: overall, notes: notes.trim() || null,
        inspector_code: inspectorCode.trim() || null,
        ...approvalPatch,
      }).select().single()
      if (e1) throw e1

      const rows = buildResultRows(insp.id, checkpoints, results, (id) => ngCarryOf(id)?.text || '')
      const { error: e2 } = await supabaseDR.from('inspection_results').insert(rows)
      if (e2) {
        /* 🔴 หัวใบตรวจถูกสร้างไปแล้วแต่ผลรายจุดเข้าไม่ได้ ⇒ ลบหัวใบทิ้ง (QC 05/10)
           ไม่ลบ = มีแถว inspections ที่ไม่มีผลสักจุด แต่ถูกนับว่า "ตรวจแล้ว" ในประวัติ/สรุปรายกะ/Dashboard
           ลบไม่ได้ต้องบอกบนจอ ห้ามเงียบ */
        const { data: gone, error: eDel } = await supabaseDR.from('inspections').delete().eq('id', insp.id).select('id')
        const orphan = eDel || !gone?.length
        throw new Error(`บันทึกผลรายจุดไม่สำเร็จ: ${e2.message}${orphan ? ' — ⚠️ และลบหัวใบตรวจที่สร้างค้างไม่สำเร็จ ใบนี้จะขึ้นในประวัติโดยไม่มีผล แจ้ง admin' : ' (ยกเลิกใบนี้แล้ว กดบันทึกใหม่ได้)'}`)
      }

      // 🔩 ค่าชิมที่กรอกมาด้วย → ประวัติชิมของจุด (ผูก inspection_id) — ล้มต้องบอก ห้ามให้ใบตรวจหลักล้มตาม
      const shimEntries = shimPoints.map(pt => [pt, shimVals[pt.id]]).filter(([, v]) => v && v.mm !== '' && v.mm != null && !Number.isNaN(Number(v.mm)))
      if (shimEntries.length) {
        if (!canShim) toast.error(tr("ค่าชิมไม่ถูกบันทึก — บัญชีนี้ไม่มีสิทธิ์ fixture_shim:record"))
        else {
          let okN = 0; const warns = []
          for (const [pt, v] of shimEntries) {
            const res = await recordShimEvent({ point: pt, afterMm: Number(v.mm), action: deriveShimAction(pt.current_shim_mm, Number(v.mm)), reason: 'wear', note: v.note, byName: fullName, shotAtEvent: null, inspectionId: insp.id })
            if (res.ok) okN++; else warns.push(`${pt.point_no}: ${res.error}`)
            if (res.warn) warns.push(res.warn)
          }
          if (okN) toast.success(`${tr("บันทึกค่าชิม")} ${okN} ${tr("จุดลงประวัติแล้ว")}`)
          if (warns.length) toast.error(`${tr("ชิมบางจุดไม่สำเร็จ")}: ${[...new Set(warns)].join(' · ')}`)
        }
      }

      if (overall === 'fail') {
        /* 🔕 ผู้รับ = ทีมเจ้าของอุปกรณ์ + หัวหน้าส่วนงานนั้น (09/11 · คำสั่ง user)
           เดิมยิง 83 คนข้าม 12 ส่วนงาน · คนกดเองถูกตัดออกที่ edge แล้ว (actor_id) ไม่ต้องส่ง excludeUserId
           🔴 ทีมใหญ่เกิน 20 คน = รายชื่อช่างถูกตัด ⇒ ต้องเขียนบนจอ ห้ามเงียบ */
        notifyDepartment(department, {
          /* 🔔 25/11 (คำสั่ง user "เพิ่ม leader ในการ์ด AM แดง"): ใบ AM แยกกติกาเป็น `am_inspection_ng`
             (ผู้รับ + leader) ⇒ ใบ PM ของช่างยังใช้ `pm_inspection_ng` ผู้รับเดิมเป๊ะ — ปรับ 2 เรื่องแยกกันได้ที่ /notification-config */
          event: isAmTeam(department) ? 'am_inspection_ng' : 'pm_inspection_ng',
          title: 'พบผลตรวจไม่ผ่าน (NG)',
          body: `${selectedJig.name} — ${formatDate(insp.inspected_at)}`,
          type: 'error', refTable: 'inspections', refId: insp.id,
          link: inspNotifLink(department, selectedJig.id),   // 🔔 20/11: ใบ AM → หน้า AM · ใบ PM → หน้าช่าง
          lineName: selectedJig.line_name || null,
        }).then(r => { if (r?.ownersCapped) toast.error(`⚠ ${tr("ทีม")} ${deptNameOf(department)} ${tr("มีช่าง")} ${r.owners} ${tr("คน — แจ้งเตือนส่งถึงได้ 20 คนแรกเท่านั้น")}`) })
          .catch(() => {})
      }

      // ⭐ แผน PM "วิ่งตามผลตรวจ" (feedback ทีมงาน 2026-08-17): ตรวจครบทุกจุด (pass/fail) = ทำ PM จริงแล้ว
      //   → stamp pm_plans.last_done_at + เลื่อน next_due_date (แผนตามรอบเวลา) — เดิมมีแค่ปิดแผนประสานงาน
      //   ที่ stamp ให้ ทำให้ PM Forecast/ผังเครื่องจักร/Dashboard เห็นแผนค้างทั้งที่ตรวจไปแล้ว
      //   'pending' (ตรวจไม่ครบ) ไม่นับว่าทำ PM จบ — ไม่เลื่อนรอบ · best-effort ห้ามทำ save หลักพัง แต่ห้ามเงียบ
      if (overall !== 'pending' && checklistId) {
        const pErr = await stampPlansAfterCheck(checklistId)
        if (pErr) toast.error((tr('บันทึกผลตรวจสำเร็จ แต่เลื่อนรอบแผน PM ไม่สำเร็จ') + ': ') + pErr)
      }

      // Daily PM line alarm (green when the line is complete & all pass, red on NG).
      const ngTopics = ngTopicsOf(checkpoints, results)
      handleDailyPmSave({ jig: selectedJig, department, overall, ngTopics }).catch(() => {})
      // อัปเดตป้าย "ตรวจแล้ว/รอตรวจ" ในรายการซ้ายทันที ไม่ต้องรอโหลดใหม่
      if (isAmTeam(department)) setCheckedThisShift(prev => ({ ...prev, [selectedJig.id]: overall }))
      else setTechReload(n => n + 1)   // รอบ PM เลื่อนแล้ว ⇒ สถานะในตารางโหลดใหม่

      if (onSite?.approve) {
        toast.success(`${tr("บันทึกแล้ว — ผู้ตรวจ")} ${badgeEmp?.name || inspectorCode.trim()} · ${fullName || tr('คุณ')} ${tr("ทวนสอบ/รับทราบแล้ว")}`)
        const note = amApprovalAssumptionText(onSite.verdict?.assumed)
        if (note) toast.info(note)
      } else {
        toast.success(badgeEmp ? `${tr("บันทึกผลการตรวจสำเร็จ — ผู้ตรวจ")} ${badgeEmp.name}` : tr("บันทึกผลการตรวจสำเร็จ"))
        if (onSite) toast.info(onSite.text)
      }
      if (pmDraftKey) clearDraft(pmDraftKey)
      const init = {}
      checkpoints.forEach(c => { init[c.id] = { v1: '', v2: '', v3: '', attr: '', note: '', mval: '', reason: '', reasonAccepted: false } })
      setResults(init); setNotes('')
      fetchHistory(selectedJig.id)
      setTab('history')
      /* 🔧 เจอ NG → เสนอเปิดใบแจ้งซ่อมทันที (ตอนนี้แหละที่คนยังอยู่หน้าเครื่องและรู้ว่าเสียยังไง)
         เสนอหลังบันทึกสำเร็จเท่านั้น — ต้องมี inspection id ก่อนถึงผูกที่มาได้
         ข้ามได้ ไม่บล็อก · กด "ไว้ก่อน" แล้วยังกลับมาเปิดจากแท็บประวัติได้ (ไม่เป็นทางตัน) */
      // 🔧 B3 — ใบ AM: เด้งเสมอ (คนที่ไม่มีสิทธิ์เปิด MO ก็ต้องเขียนเหตุผล/ส่งต่อหัวหน้า) · ใบ PM = เดิม
      if (overall === 'fail' && ngTopics.length && (can('mtn_repair', 'report', userRole) || isAmTeam(department))) {
        openMoPrompt(insp, ngTopics)
      }
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  /* 🔴 เกณฑ์ "กรอกครบ" ต้องมาจาก `cpFilled()` ตัวเดียว (06/10) — เดิมเขียนไว้ 3 ที่
     (cpFilled · isFormReady · นิพจน์ยาวในปุ่มบันทึก) และ **ตัวนี้เคยไม่ตรงกับอีก 2 ตัว**:
     ใช้ `r.attr !== ''` ⇒ จุดที่ยังไม่มีค่า `attr` เลย (undefined) นับว่า "ครบ"
     ⇒ แถบความคืบหน้าบอก "ยังไม่ตรวจ" แต่ปุ่มขึ้น "บันทึกผลการตรวจ" (เขียว) พร้อมกัน */
  const nMissing = checkpoints.filter(cp => !cpFilled(cp)).length
  const isFormReady = checkpoints.length > 0 && nMissing === 0

  const deptColor = teams.find(t => t.key === department)?.color || DEPT_COLORS[department] || 'var(--accent)'
  const jigImg = selectedJig ? getPublicUrl(selectedJig.image_path) : null
  // กรองอุปกรณ์ตามทีม — ยึด "department (checklist)" เป็นหลัก (คำสั่ง user 2026-07-22):
  //   โผล่ใต้ทีม D ถ้า (ก) มี checklist ของทีม D อยู่แล้ว (ตรงกับหน้า PMSchedule) หรือ
  //   (ข) ประเภทอุปกรณ์ = ประเภท default ของทีม (ให้เริ่ม checklist ใหม่ได้) · ผลิต = ทุกชนิด
  const teamEquip = (teams.find(t => t.key === department) || {}).equip_type
  const hasAmChecklist = (jigId) => [...(clDeptByJig[jigId] || [])].some(isAmTeam)
  const liveJigs = jigs.filter(j => !isRetiredJig(j))   // 🗄️ ปลดระวางแล้ว = ไม่อยู่ในลิสต์ให้เลือกตรวจ (jigRetire.js · 20/12)
  const deptJigsAll = isAmTeam(department)
    ? liveJigs
    : liveJigs.filter(j => (teamEquip && (j.equipment_type || 'machine') === teamEquip) || clDeptByJig[j.id]?.has(department))
  // คำค้นแยกเป็นคำ ทุกคำต้องเจอ (เช่น "laser 789" · "jhyd08") — เทียบกับ เลขเครื่อง+ชื่อ+ไลน์ รวมกัน
  const qWords = jigQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matchJig = (j) => {
    if (!qWords.length) return true
    const hay = `${j.machine_no || ''} ${j.name || ''} ${j.line_name || ''}`.toLowerCase()
    return qWords.every(w => hay.includes(w))
  }
  const deptJigsQ = deptJigsAll.filter(matchJig)
  const amTab = isAmTeam(department)
  const { rows: deptJigs, droppedNoLine: jigDropped } = amTab
    ? { rows: deptJigsQ, droppedNoLine: 0 }
    : filterPlanRows(deptJigsQ, { scopeNames: jigScope.names, known: lineKnownSet(scopeLines), getLine: j => j.line_name })
  const jigGroups = amTab ? [] : groupEquipRowsByLine(deptJigs.map(j => ({ jig: j })), scopeLines)

  // จอแคบ: โชว์ทีละคอลัมน์ (ยังไม่เลือก=ลิสต์ · เลือกแล้ว=ฟอร์ม) · desktop โชว์ทั้งคู่เหมือนเดิม
  // 24/12 (UI §6.73): จอกว้าง = ตารางสถานะเต็มจอ · ใบตรวจเปิดเป็น popup เมื่อกด +
  const popup = !isNarrow
  const stdRow = popup && CORE_SHELL && !isMobileView   // 25/12 (UI §6.74): แถวที่ 2 แบบมาตรฐาน แทนแถวทีม + แถวตัวกรองเดิม
  const showSidebar = popup || (techMode ? !techGo : !selectedJig)
  const showMain = !techMode && !!selectedJig
  const showTechMain = techMode && techGo
  // 🔧 ใบงานช่าง: เครื่องที่ติ๊ก เรียงตามรายการ (เฉพาะที่ยังอยู่ในรายการ — ตัวกรอง/ขอบเขตเปลี่ยนแล้วไม่ลากของที่มองไม่เห็นไปบันทึก)
  const techJigs = techMode ? jigs.filter(j => techSel.has(j.id) && techInfo?.cpsByJig?.has(j.id) && dailyLineByJig?.[j.id]
    && (!amScopeSet || dailyLineByJig[j.id].some(ln => amScopeSet.has(ln)))) : []

  /* 🧭 หน้าช่าง (mode pm) ถูกเปิดด้วยทีม AM (ลิงก์เก่า/ป้าย QR/แจ้งเตือน) → พาไปหน้าบันทึก AM ของตัวเอง */
  if (!amMode && isAmTeam(department)) {
    const q = new URLSearchParams({ tab: 'amcheck', dept: department })
    if (equipParam) q.set('equip', equipParam)
    if (searchParams.get('line')) q.set('line', searchParams.get('line'))
    return <Navigate to={`/daily-checker?${q.toString()}`} replace />
  }
  /* ปุ่มเลือกทีม = เฉพาะทีมของโหมดนี้ (AM ไม่ปนกับทีมช่าง) */
  const modeTeams = teams.filter(t => isAmTeam(t.key) === amMode)

  return (
    <Page width="full">
    {/* UI-STANDARD 2026-09-24 — หัวเพจมาตรฐาน (ใน PmHub/DailyChecker ชื่อถูกซ่อน เหลือหัวของ hub ชั้นเดียว) */}
    <PageHeader title={tr(techMode ? 'งานช่าง AM' : amMode ? 'บันทึกผลตรวจ AM' : 'บันทึกผลตรวจ PM')} />
    {/* 🔐 เปิดทีมอื่นอยู่ — ดูได้ แต่ลงผล/อนุมัติ/เลื่อนรอบไม่ได้ (ต้องเขียนบอก ห้ามปุ่มเทาเฉยๆ) */}
    {!deptWrite.ok && (
      <div style={{ margin: '0 0 10px', padding: '8px 10px', borderLeft: '4px solid var(--amber)',
        background: 'var(--card)', borderRadius: 'var(--r-md)', fontSize: 12.5 }}>
        {teamBlockText(deptWrite, `${tr("งานตรวจของทีม")} "${deptNameOf(department) || department}"`)}
      </div>
    )}
    <div style={S.page}>
      {/* Sidebar (จอแคบ = เต็มความกว้าง) */}
      {showSidebar && (
      <div style={{ ...S.sidebar, width: '100%', borderRight: 'none', position: 'static', height: 'auto' }}>
        {stdRow && (
          <StdFilterBar crumbs={[{ label: techMode ? 'งานช่าง AM' : amMode ? 'บันทึกผลตรวจ AM' : 'ตรวจอุปกรณ์' }]}>
            <SearchInput value={jigQuery} onChange={setJigQuery} fields={tr("เลขเครื่อง / ชื่อ / ไลน์")} ariaLabel={tr("ค้นหาเครื่อง")} />
            {modeTeams.length > 1 && <Segmented label={tr('ทีม')} value={department} onChange={setDept} options={modeTeams.map(d => ({ value: d.key, label: tr(d.label) }))} />}
            {!amTab && <LineScopeSelect lines={scopeLines} section={jigScope.section} line={jigScope.line}
              onChange={(section, line, info) => setJigScope({ section, line, names: info?.lines?.length ? info.lines : (section || line ? [line || section] : null) })} />}
            <button type="button" className="tbtn ctl-btn" style={{ minWidth: 40, minHeight: 34, padding: '0 10px', flexShrink: 0, border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', background: 'var(--card)' }} onClick={() => setScanOpen(true)} data-tip={tr('สแกน QR ที่ติดเครื่อง')} aria-label={tr('สแกน QR ที่ติดเครื่อง')}><Icon glyph="📷" size="1em" /></button>
          </StdFilterBar>
        )}
        {stdRow && jigDropped > 0 && <div style={{ fontSize: 11.5, color: 'var(--amber)', marginBottom: 8 }}>{tr('อีก')} {jigDropped} {tr('เครื่องไลน์ไม่ตรงทะเบียน (กรองตามไลน์ไม่ได้)')}</div>}
        {!stdRow && modeTeams.length > 1 && <div style={{ ...S.deptBar, paddingTop: 12 }}>
          {modeTeams.map(d => <button key={d.key} onClick={() => setDept(d.key)} style={S.deptBtn(department === d.key, d.color || DEPT_COLORS[d.key] || 'var(--accent)')}>{d.icon ? `` : ''}{tr(d.label)}</button>)}
        </div>}
        {!stdRow && <div style={popup ? { display: 'flex', flexWrap: 'wrap', alignItems: 'center' } : undefined}>
        {/* AM (ผลิตตรวจเอง) กับ PM (ช่าง) เป็นคนละงาน — บอกให้ชัดว่าแท็บที่เลือกอยู่คืออะไร */}
        <div style={{ padding: modeTeams.length > 1 ? '0 16px 10px' : '12px 16px 10px', fontSize: 11, color: 'var(--muted)', lineHeight: 1.5 }}>
          {/* ชื่อแท็บที่เลือกอยู่ต้องเห็นเสมอ · คำอธิบายว่าต่างจาก AM ยังไง → ⓘ (อ่านรอบเดียวพอ) · 19/11 */}
          <b style={{ color: deptColor }}>{teamKind(department).short} · {teamKind(department).full}</b>{' '}
          <MoreMark text={tr(teamKind(department).desc)} />
        </div>
        <div style={{ padding: '0 16px 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
          <SearchInput value={jigQuery} onChange={setJigQuery} fields={tr("เลขเครื่อง / ชื่อ / ไลน์")} ariaLabel={tr("ค้นหาเครื่อง")}
            style={{ flex: 1, minWidth: 0 }} />
          {/* 📷 สแกนป้ายที่ติดเครื่อง → เปิดใบตรวจของเครื่องนั้นเลย (2026-10-02 · คำสั่ง user)
              เดิมหน้าพิมพ์ป้ายโฆษณาว่า "สแกนเลือกอุปกรณ์ได้ทันทีใน … ตรวจ PM" แต่หน้านี้ไม่มีปุ่มสแกน
              ⚠️ ป้ายเครื่องจักรเข้ารหัสด้วย machines.id — resolveJig เด้งไป "แถวเงา" ใน jigs ให้เอง */}
          <button onClick={() => setScanOpen(true)} data-tip={tr('สแกน QR ที่ติดเครื่อง')}
            style={{ minWidth: 44, minHeight: 44, padding: 0, fontSize: 18, borderRadius: 'var(--r-md)',
              background: 'var(--bg3-surf)', border: '1px solid var(--border2)', cursor: 'pointer' }}><Icon glyph="📷" size="1em" /></button>
        </div>
        {!amTab && (
          <div style={{ padding: '0 16px 8px' }}>
            <LineScopeSelect lines={scopeLines} section={jigScope.section} line={jigScope.line}
              onChange={(section, line, info) => setJigScope({ section, line, names: info?.lines?.length ? info.lines : (section || line ? [line || section] : null) })} />
          </div>
        )}
        {!amTab && (qWords.length > 0 || jigScope.names?.length) && (
          <div style={{ padding: '0 16px 6px', fontSize: 11, color: 'var(--muted)' }}>
            {tr("พบ")} {deptJigs.length} {tr('จาก')} {deptJigsAll.length} {tr("เครื่อง")}
            {jigDropped > 0 && <span style={{ color: 'var(--amber)' }}> {tr('· อีก')} {jigDropped} {tr('เครื่องไลน์ไม่ตรงทะเบียน (กรองตามไลน์ไม่ได้)')}</span>}
          </div>
        )}
        </div>}
        {listErr && (
          <div role="alert" style={{ margin: '0 16px 8px', padding: '8px 10px', borderRadius: 'var(--r-md)', fontSize: 12, lineHeight: 1.5,
            background: 'rgba(224,92,74,0.12)', border: '1px solid rgba(224,92,74,0.4)', color: 'var(--text)' }}>
            ⚠️ {tr("โหลดข้อมูลไม่ครบ — รายการ/ป้ายสถานะด้านล่างอาจไม่จริง")}<br />
            <span style={{ color: 'var(--muted)' }}>{listErr}</span>{' '}
            <span onClick={() => window.location.reload()} style={{ color: 'var(--accent)', cursor: 'pointer', fontWeight: 700 }}>{tr('โหลดใหม่')}</span>
          </div>
        )}
        {techMode && techSel.size > 0 && !stdRow && (
          <div style={{ padding: '0 16px 8px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{tr('เลือกแล้ว')} {techSel.size} {tr('เครื่อง')}</span>
            {<button type="button" className="tbtn" onClick={() => setTechGo(true)} style={{ padding: '4px 12px', fontSize: 12.5, fontWeight: 800 }}><Icon glyph="🔧" size="1em" /> {tr('ตรวจเครื่องที่เลือก')}</button>}
            <button type="button" className="tbtn" onClick={() => setTechSel(new Set())} style={{ padding: '4px 10px', fontSize: 12 }}>{tr('ล้าง')}</button>
          </div>
        )}
        <div style={{ ...S.jigList, overflowY: 'visible', ...(stdRow ? { padding: 0 } : popup ? { padding: '0 16px 16px' } : null) }}>
          {isAmTeam(department) ? (() => {
            // แท็บฝ่ายผลิต: เฉพาะเครื่องที่ลงทะเบียน Daily PM จัดกลุ่มตามไลน์ + สถานะกะนี้
            if (dailyLineByJig == null || (techMode && !techInfo)) return <p style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', marginTop: 20 }}>{tr('กำลังโหลด...')}</p>
            // 🔧 ใบงานช่าง: ค้างกี่ข้อในรอบนี้ (null = อ่านประวัติไม่ได้ ⇒ ถือว่าค้างทุกข้อ)
            const techPendOf = (jid) => { const p = techInfo?.pendingByJig?.[jid]; return p === undefined ? [] : (p ?? techInfo.cpsByJig.get(jid) ?? []) }
            const lineParam = searchParams.get('line')
            const byLine = {}
            const hiddenLines = new Set()   // ไลน์ที่ลงทะเบียน AM แต่อยู่นอกขอบเขตของบัญชีนี้ — ต้องเขียนบนจอว่าซ่อนกี่ไลน์
            jigs.forEach(j => {
              const lns = dailyLineByJig[j.id]
              if (!lns || !matchJig(j)) return
              if (techMode && !techInfo?.cpsByJig?.has(j.id)) return   // 🔧 ใบงานช่าง = เฉพาะเครื่องที่มีข้อช่าง
              lns.forEach(ln => {
                if (amScopeSet && !amScopeSet.has(ln)) { hiddenLines.add(ln); return }
                if (lineParam && ln !== lineParam) return
                ;(byLine[ln] ||= []).push(j)
              })
            })
            const scopeNote = (amScopeSet || amScope.unsure) && (
              <div style={{ padding: '0 4px 6px', fontSize: 11, color: amScope.unsure ? 'var(--amber)' : 'var(--muted)', lineHeight: 1.5 }}>
                {amScope.unsure
                  ? tr("⚠ ตัดขอบเขตไลน์ของบัญชีนี้ไม่ได้ (ไลน์/ส่วนงานในโปรไฟล์ไม่ตรงทะเบียน) — ตรวจโปรไฟล์ที่ /add-user")
                  : `${tr("เฉพาะไลน์ในขอบเขตของคุณ")}${hiddenLines.size ? ` · ${tr("ซ่อนอีก")} ${hiddenLines.size} ${tr("ไลน์")}` : ''}`}
              </div>
            )
            const lineNames = Object.keys(byLine).sort(lineNameCompare)
            // ⚠️ ช่องว่างที่เคยทำให้ 2 หน้าไม่ตรงกัน: PM Setup ลิสต์เครื่องที่ "มีรายการตรวจ AM" (มี checklist
            //    department=production) แต่หน้านี้ลิสต์เฉพาะเครื่องที่ "ลงทะเบียน AM" (pm_daily_line_targets)
            //    → เครื่องที่ลงจุดตรวจไว้แล้วแต่ยังไม่ลงทะเบียน หายไปเงียบๆ (เจอจริง 21 จาก 27 เครื่อง)
            //    ไม่เดาลงทะเบียนให้เอง (เป็นการตัดสินใจว่าไลน์ไหนต้องตรวจอะไร) แต่ต้องไม่ซ่อน
            const pendingReg = techMode ? [] : jigs.filter(j => hasAmChecklist(j.id) && !dailyLineByJig[j.id])   // 🔧 ใบงานช่างไม่เกี่ยวกับการลงทะเบียน
            const pendingBlock = pendingReg.length > 0 && (
              <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 'var(--r-md)', border: '1px dashed var(--amber)55', background: 'var(--amber-dim)' }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--amber)' }}>{tr('⚠ มีรายการตรวจ AM แล้ว แต่ยังไม่ได้ลงทะเบียน ·')} {pendingReg.length} {tr('เครื่อง')}</div>
                <div style={{ fontSize: 11, color: 'var(--muted)', margin: '3px 0 6px', lineHeight: 1.5 }}>
                  {tr("ลงจุดตรวจไว้ที่ PM Setup แล้ว แต่ยังไม่ถูกติ๊กว่า “ต้องตรวจทุกต้นกะ” จึงยังไม่ขึ้นให้ตรวจที่นี่")}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text2)', lineHeight: 1.6, maxHeight: 120, overflowY: 'auto' }}>
                  {pendingReg.map(j => <div key={j.id}>· {j.machine_no || j.name}{j.line_name ? ` (${j.line_name})` : ''}</div>)}
                </div>
                <Link to="/daily-checker?tab=pm" style={{ display: 'inline-block', marginTop: 6, fontSize: 11.5, color: 'var(--amber)', fontWeight: 800 }}>
                  {tr("ไปลงทะเบียนที่แท็บ")} AM →
                </Link>
              </div>
            )
            const techNote = techMode && (techInfo?.error || techInfo?.unknown) ? (
              <div style={{ padding: '0 4px 6px', fontSize: 11, color: 'var(--amber)', lineHeight: 1.5 }}>
                ⚠ {tr('อ่านประวัติข้อช่างไม่ได้ — ถือว่าทุกข้อค้าง')}{techInfo.error ? ` (${techInfo.error})` : ''}
              </div>
            ) : null
            if (techMode && !lineNames.length) return (<>
              {scopeNote}{techNote}
              <p style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', marginTop: 20, lineHeight: 1.6 }}>
                {tr('ยังไม่มีเครื่องที่มีข้อ "ช่างตรวจ"')}{lineParam ? ` (${tr('ไลน์')} ${lineParam})` : ''}<br />
                <span style={{ fontSize: 11 }}>{tr('ตั้งที่ PM Setup แท็บฝ่ายผลิต → ปุ่มผู้ตรวจ ช่าง ของแต่ละข้อ')}</span>
              </p>
            </>)
            if (!lineNames.length) return (<>
              {scopeNote}
              <p style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', marginTop: 20, lineHeight: 1.6 }}>
                {lineParam ? `${tr("ไลน์")} ${lineParam} ${tr("ยังไม่ได้ลงทะเบียนเครื่องตรวจ")}${amScopeSet && !amScopeSet.has(lineParam) ? tr(' (หรืออยู่นอกขอบเขตของคุณ)') : ''}`
                  : hiddenLines.size ? tr("ไลน์ในขอบเขตของคุณยังไม่มีเครื่องที่ลงทะเบียน AM") : tr("ยังไม่มีเครื่องที่ลงทะเบียน AM")}<br />
                <Link to="/daily-checker?tab=pm" style={{ color: 'var(--accent)', fontWeight: 700 }}>{tr('ไปลงทะเบียนที่แท็บ AM →')}</Link>
              </p>
              {pendingBlock}
            </>)
            return (<>
              {scopeNote}{techNote}
              {lineParam && (
                <div style={{ fontSize: 11, color: 'var(--muted)', padding: '0 4px 6px' }}>
                  {tr("กรองเฉพาะไลน์")} {lineParam} · <span onClick={() => setParams({ line: null })} style={{ color: 'var(--accent)', cursor: 'pointer', fontWeight: 700 }}>{tr('ดูทุกไลน์')}</span>
                </div>
              )}
              {popup && (
                <CheckListTable infoHead={techMode ? tr('ข้อที่ค้าง') : tr('สถานี')}
                  onOpen={jig => { if (techMode) { setTechSel(new Set([jig.id])); setTechGo(true) } else selectJig(jig) }}
                  onEdit={techMode ? undefined : jig => { openHistRef.current = true; selectJig(jig) }} onGoSelected={() => setTechGo(true)}
                  select={techMode ? { has: id => techSel.has(id), toggle: id => setTechSel(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n }) } : null}
                  groups={lineNames.map(ln => ({ key: ln, label: ln,
                    sub: techMode ? `${tr('· ช่างตรวจครบรอบ')} ${byLine[ln].filter(j => !techPendOf(j.id).length).length}/${byLine[ln].length}`
                      : `${tr('· ตรวจแล้ว')} ${byLine[ln].filter(j => checkedThisShift[j.id]).length}/${byLine[ln].length}`,
                    rows: byLine[ln].map(jig => {
                      const st = checkedThisShift[jig.id]; const pend = techMode ? techPendOf(jig.id) : []
                      return { key: `${ln}-${jig.id}`, jig, done: techMode ? !pend.length : !!st,
                        info: techMode ? pend.map(c => c.name).join(' · ') : stationIx.byJig.get(jig.id)?.name,
                        status: techMode ? (pend.length ? { tone: 'warn', text: `${tr('ค้าง')} ${pend.length} ${tr('ข้อ')}` } : { tone: 'ok', text: tr('ครบรอบ') })
                          : st === 'fail' ? { tone: 'bad', text: 'NG' } : st ? { tone: 'ok', text: tr('ตรวจแล้ว') }
                            : !hasAmChecklist(jig.id) ? { tone: 'none', text: tr('ยังไม่มีจุดตรวจ AM') } : { tone: 'warn', text: tr('รอตรวจ') } }
                    }) }))} />
              )}
              {!popup && lineNames.map(ln => (
                <div key={ln} style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: deptColor, padding: '2px 4px 4px' }}>{ln} <span style={{ fontWeight: 600, color: 'var(--muted)' }}>{techMode
                    ? <>{tr('· ช่างตรวจครบรอบ')} {byLine[ln].filter(j => !techPendOf(j.id).length).length}/{byLine[ln].length}</>
                    : <>{tr('· ตรวจแล้ว')} {byLine[ln].filter(j => checkedThisShift[j.id]).length}/{byLine[ln].length}</>}</span></div>
                  {byLine[ln].map(jig => {
                    const st = checkedThisShift[jig.id]
                    if (techMode) {
                      // 🔧 แถวใบงานช่าง — ติ๊กเลือกหลายเครื่อง · บอกข้อที่ค้างของรอบนี้ (ชื่อข้อ = "ไปตรวจหัวข้ออะไร")
                      const pend = techPendOf(jig.id)
                      const on = techSel.has(jig.id)
                      return (
                        <label key={`${ln}-${jig.id}`} style={{ ...S.jigItem(on, deptColor), display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
                          <input type="checkbox" checked={on} style={{ marginTop: 3, flexShrink: 0 }}
                            onChange={() => setTechSel(prev => { const n = new Set(prev); n.has(jig.id) ? n.delete(jig.id) : n.add(jig.id); return n })} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                              <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', margin: 0, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{jig.name}</p>
                              <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 800, padding: '1px 7px', borderRadius: 'var(--r-pill)',
                                background: pend.length ? 'var(--amber-dim)' : 'var(--green-dim)', color: pend.length ? 'var(--amber)' : 'var(--green)' }}>
                                {pend.length ? `${tr('ค้าง')} ${pend.length} ${tr('ข้อ')}` : tr('✓ ครบรอบ')}
                              </span>
                            </div>
                            {jig.machine_no && <p style={{ fontSize: 11, color: 'var(--muted)', margin: '2px 0 0' }}>{jig.machine_no}</p>}
                            {pend.length > 0 && <p style={{ fontSize: 11, color: 'var(--text2)', margin: '2px 0 0', lineHeight: 1.45 }}>{pend.slice(0, 3).map(c => c.name).join(' · ')}{pend.length > 3 ? ` +${pend.length - 3}` : ''}</p>}
                          </div>
                        </label>
                      )
                    }
                    return (
                      <div key={`${ln}-${jig.id}`} onClick={() => selectJig(jig)} style={S.jigItem(selectedJig?.id === jig.id, deptColor)}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', margin: 0, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{jig.name}</p>
                          <span style={{
                            flexShrink: 0, fontSize: 11, fontWeight: 800, padding: '1px 7px', borderRadius: 'var(--r-pill)',
                            background: st === 'fail' ? 'var(--red-dim)' : st ? 'var(--green-dim)' : 'var(--amber-dim)',
                            color: st === 'fail' ? 'var(--red)' : st ? 'var(--green)' : 'var(--amber)',
                          }}>
                            {st === 'fail' ? '✗ NG' : st ? tr("✓ ตรวจแล้ว") : tr("รอตรวจ")}
                          </span>
                        </div>
                        {jig.machine_no && <p style={{ fontSize: 11, color: 'var(--muted)', margin: '2px 0 0' }}>{jig.machine_no}</p>}
                        {/* 🧩 อยู่สถานี AM — กดตัวไหนก็ได้ = ใบรวมทั้งชุด (23/11) */}
                        {stationIx.byJig.get(jig.id) && (
                          <p style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 700, margin: '2px 0 0' }}><Icon glyph="🧩" size="1em" /> {tr('สถานี')} {stationIx.byJig.get(jig.id).name}</p>
                        )}
                        {/* ลงทะเบียนไว้แต่ยังไม่มีจุดตรวจ AM — เปิดเข้าไปจะเจอฟอร์มเปล่า บอกไว้ตั้งแต่ในลิสต์ */}
                        {!hasAmChecklist(jig.id) && (
                          <p style={{ fontSize: 11, color: 'var(--amber)', fontWeight: 700, margin: '2px 0 0' }}>{tr('⚠ ยังไม่มีจุดตรวจ AM')}</p>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
              {pendingBlock}
            </>)
          })() : (<>
            {deptJigs.length === 0 && ((qWords.length || jigScope.names?.length)
              ? <p style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', marginTop: 20, lineHeight: 1.6 }}>{tr('ไม่พบเครื่องที่ตรงกับ')}{jigQuery.trim() ? ` “${jigQuery.trim()}”` : tr("ตัวกรอง")}<br /><span onClick={() => { setJigQuery(''); setJigScope({ section: '', line: '', names: null }) }} style={{ fontSize: 11, color: 'var(--accent)', cursor: 'pointer', fontWeight: 700 }}>{tr('ล้างตัวกรอง')}</span></p>
              : <p style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', marginTop: 20, lineHeight: 1.6 }}>{tr('ยังไม่มีอุปกรณ์ในทีมนี้')}<br /><span style={{ fontSize: 11 }}>({(teams.find(d => d.key === department) || {}).label})</span></p>)}
            {/* จัดกลุ่มตามไลน์ (ทะเบียน ส่วนงาน→แม่→ลูก · ไม่ระบุไลน์ท้ายสุด) — เดิมเรียงตามชื่อยาวเหยียดเป็นแถวเดียว */}
            {popup && deptJigs.length > 0 && (
              <CheckListTable infoHead={tr('กำหนดตรวจ')} onOpen={selectJig} onEdit={jig => { openHistRef.current = true; selectJig(jig) }}
                groups={jigGroups.map(g => ({ key: g.key, label: tr(g.label), rows: g.rows.map(({ jig }) => {
                  const d = pmDue.dept === department ? pmDue.byJig[jig.id] : null
                  return { key: jig.id, jig, done: d?.status === 'ok', info: d?.dueYmd ? dayOf(d.dueYmd) : '',
                    status: pmDue.dept !== department ? { tone: 'none', text: tr('กำลังโหลด...') }
                      : pmDue.error ? { tone: 'none', text: tr('อ่านสถานะไม่ได้') }
                        : d ? { tone: DUE_TONE[d.status] || 'none', text: d.status === 'run_day' ? tr('ตามวันเดินเครื่อง') : tr(STATUS_META[d.status]?.label || d.status) }
                          : { tone: 'none', text: tr('ยังไม่มีรายการตรวจ') } }
                }) }))} />
            )}
            {!popup && jigGroups.map(g => (
              <div key={g.key}>
                <div style={{ fontSize: 11, fontWeight: 800, color: g.known ? 'var(--text2)' : 'var(--amber)', margin: '8px 2px 5px', lineHeight: 1.4 }}>
                  {tr(g.label)} <span style={{ fontWeight: 600, color: 'var(--muted)' }}>· {g.rows.length}</span>
                </div>
                {g.rows.map(({ jig }) => (
                  <div key={jig.id} onClick={() => selectJig(jig)} style={S.jigItem(selectedJig?.id === jig.id, deptColor)}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', margin: 0 }}>{jig.name}</p>
                    {(jig.machine_no || jig.jig_no) && <p style={{ fontSize: 11, color: 'var(--muted)', margin: '2px 0 0' }}>{[jig.machine_no, jig.jig_no].filter(Boolean).join(' · ')}</p>}
                  </div>
                ))}
              </div>
            ))}
          </>)}
        </div>
      </div>
      )}

      {/* 🔧 ใบงานช่าง (01/12) — ใบเดียวของเครื่องที่ติ๊ก · ตัวบันทึกเดียวกับใบสถานี (part='tech') */}
      {showTechMain && (
        <CheckShell popup={popup} title={tr('งานช่าง AM')} sub={techJigs.map(j => j.name).join(' · ')} dirty={stSheetDirty}
          onClose={() => { setTechGo(false); setTechSel(new Set()); setStSheetDirty(false) }}>
        <div style={S.main}>
          <div style={{ ...S.body, padding: popup ? 0 : 12 }}>
            {isNarrow && (
              <button type="button" onClick={() => setTechGo(false)} style={{ marginBottom: 10, background: 'var(--bg3-surf)', border: '1px solid var(--border2)', color: 'var(--text)', borderRadius: 'var(--r-md)', padding: '6px 10px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>{tr('← เลือกเครื่อง')}</button>
            )}
            {!techJigs.length ? (
              <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 14, lineHeight: 1.6 }}>
                {tr('ติ๊กเครื่องที่จะไปตรวจจากรายการซ้าย (เลือกได้หลายเครื่อง)')}<br />
                <span style={{ fontSize: 12 }}>{tr('รายการซ้ายบอกว่าแต่ละเครื่องค้างข้อช่างข้อไหนในรอบนี้')}</span>
              </div>
            ) : (
              <AmStationSheet station={{ id: 'tech', name: tr('งานช่าง AM'), line_name: '' }} memberJigs={techJigs} amDept={department} methodIndex={methodIndex}
                part="tech" amLineWriteOf={amLineWriteOf}
                canRecord={canRecord} deptWrite={deptWrite} userId={userId} userRole={userRole} fullName={fullName}
                myPosition={myPosition} myEmployeeId={myEmployeeId} isSharedAccount={isSharedAccount}
                inspectorCode={inspectorCode} setInspectorCode={setInspectorCode} checkedThisShift={checkedThisShift}
                ownerTeamOf={ownerTeamOf} isMobileView={isMobileView}
                onSavedJig={() => setTechReload(n => n + 1)}
                onQueueMo={(items) => setMoQueue(prev => [...prev, ...items])}
                onOpenSingle={null} popup={popup} onDirty={setStSheetDirty} />
            )}
          </div>
        </div>
        </CheckShell>
      )}

      {/* Main */}
      {showMain && (
      <CheckShell popup={popup} title={selectedJig.name} sub={[selectedJig.machine_no || selectedJig.jig_no, selectedJig.process].filter(Boolean).join(' · ')}
        busy={saving} dirty={tab === 'record' && (station ? stSheetDirty : pmHasInput(rawResults, notes))}
        onClose={() => { setStSheetDirty(false); clearJig() }}>
      <div style={S.main}>
          <>
            <div style={{ ...S.header, ...(isNarrow ? { padding: '10px 12px', flexWrap: 'wrap' } : { padding: '0 0 10px' }) }}>
              {isNarrow && (
                <button onClick={clearJig} data-tip={tr('กลับไปเลือกอุปกรณ์')} style={{ flexShrink: 0, background: 'var(--bg3-surf)', border: '1px solid var(--border2)', color: 'var(--text)', borderRadius: 'var(--r-md)', padding: '6px 10px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>{tr('อุปกรณ์')}</button>
              )}
              {jigImg && <img loading="lazy" src={jigImg} alt="" style={{ width: 36, height: 36, borderRadius: 6, objectFit: 'contain', background: 'var(--bg2-surf)', border: '1px solid var(--border)' }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                {!popup && <h1 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', margin: 0 }}>{selectedJig.name}</h1>}
                {!popup && <p style={{ fontSize: 11, color: 'var(--muted)', margin: '2px 0 0' }}>{selectedJig.jig_no && `No: ${selectedJig.jig_no}`}{selectedJig.process && ` · ${selectedJig.process}`}</p>}
              </div>
              <div style={S.tabBar}>
                <button onClick={() => setTab('record')} style={S.tabBtn(tab === 'record')}>{tr('บันทึก')}</button>
                <button onClick={() => setTab('history')} style={S.tabBtn(tab === 'history')}>
                  {/* 🔀 นับ "ของทีมนี้" เท่านั้น · มีของทีมอื่นบนเครื่องเดียวกัน = ติดจุดไว้ให้รู้ (กดเข้าไปอ่านได้) */}
                  {tr('ประวัติ (')}{inspections.length}{histMeta?.otherN ? '+' : ''})
                </button>
              </div>
            </div>

            <div style={{ ...S.body, padding: popup ? 0 : 12 }}>
              {/* 🧩 สถานี AM — อุปกรณ์นี้อยู่ในสถานี ⇒ ใบรวมทั้งชุด (23/11) */}
              {tab === 'record' && station && (
                <AmStationSheet station={station} memberJigs={stationJigs} amDept={department} methodIndex={methodIndex}
                  canRecord={canRecord} deptWrite={deptWrite} amLineWrite={amLineWriteOf(station.line_name)} userId={userId} userRole={userRole} fullName={fullName}
                  myPosition={myPosition} myEmployeeId={myEmployeeId} isSharedAccount={isSharedAccount}
                  inspectorCode={inspectorCode} setInspectorCode={setInspectorCode} checkedThisShift={checkedThisShift}
                  ownerTeamOf={ownerTeamOf} isMobileView={isMobileView}
                  onSavedJig={(id, overall) => setCheckedThisShift(prev => ({ ...prev, [id]: overall }))}
                  onQueueMo={(items) => setMoQueue(prev => [...prev, ...items])}
                  onOpenSingle={(id) => { setSingleJigId(id); setParams({ equip: id }); setTab('history') }} popup={popup} onDirty={setStSheetDirty} />
              )}
              {/* ดูใบเดี่ยวของเครื่องในสถานีอยู่ — บอกทางกลับ */}
              {amMode && selectedJig && singleJigId === selectedJig.id && stationIx.byJig.get(selectedJig.id) && (
                <div style={{ marginBottom: 10, fontSize: 12.5, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ color: 'var(--muted)' }}>{tr('เครื่องนี้อยู่สถานี')} "{stationIx.byJig.get(selectedJig.id).name}"</span>
                  <button type="button" className="tbtn" onClick={() => { setSingleJigId(null); setTab('record') }} style={{ padding: '3px 10px', fontSize: 12 }}><Icon glyph="🧩" size="1em" /> {tr('กลับไปใบสถานี')}</button>
                </div>
              )}
              {amMode && amSt.err && <div style={{ marginBottom: 8, fontSize: 12, color: 'var(--amber)' }}>{tr('อ่านรายการสถานี AM ไม่ได้ — ตรวจทีละเครื่องตามปกติ')} ({amSt.err})</div>}
              {tab === 'record' && !station && (
                <DraftRestoreBar draft={pendingDraft} what={`${tr("ใบตรวจ")} ${selectedJig?.name || tr('เครื่องนี้')}`} onRestore={restorePmDraft}
                  onDiscard={() => { if (pmDraftKey) clearDraft(pmDraftKey); setPendingDraft(null) }} />
              )}
              {tab === 'record' && !station && (() => {
                /* ⚠️ ไม่มีจุดตรวจของแผนกนี้ = ห้ามโชว์รูปหมุน (2026-08-11 · user ทัก "ทำไมรูปยังค้างอยู่")
                   รูปหลายมุมเป็นของ "ตัวเครื่อง" (ของกลางทุกแผนก) แต่ "หมุดจุดตรวจ" ผูกกับ
                   checklist ของแต่ละแผนก และ**ปักอยู่คนละมุม (frame) กัน** — AM อาจตรวจด้านหน้า
                   MTN ตรวจในตู้ไฟ → โชว์รูปมุมที่ 1/8 เปล่าๆ ที่ไม่มีหมุดเลย ไม่ได้บอกอะไร
                   แถมดูเหมือนหน้าพร้อมใช้งาน ทั้งที่ยังไม่มีอะไรให้ตรวจ
                   (ตัวเครื่องยืนยันได้จาก thumbnail บนหัวเรื่องอยู่แล้ว) */
                const showPhoto = frames.length > 0 && selectedJig.layout_type !== 'list' && checkpoints.length > 0
                // จอกว้าง (≥1180px) + มีรูป → 2 คอลัมน์ (รูปซ้ายค้างไว้ · รายการเช็คขวา) ใช้พื้นที่เต็ม
                const twoCol = !popup && isWide && showPhoto
                /* จอแคบ = รูปอยู่ "บนหัว" ของรายการ → ต้องเตี้ยพอให้เหลือที่กรอกจริง
                   (480px บนมือถือ = กินเกือบทั้งจอ ตอบ feedback "ในมือถือก็เหมือนยังไม่เหมาะ") */
                const stackCompact = showPhoto && !twoCol
                const cpById = Object.fromEntries(checkpoints.map(c => [c.id, c]))
                /* 📍 โหมดจิ้มหมุด — ใช้ได้ก็ต่อเมื่อ "จุดตรวจถูกปักบนรูปแล้ว" เท่านั้น
                   จุดที่ยังไม่ปัก (x_pos = null) แตะจากรูปไม่ได้ ⇒ ถ้าซ่อนไปจะตรวจไม่ถึงตลอดกาล
                   ⇒ โหมดนี้เปิดเฉพาะตอนปักครบ · ปักไม่ครบ = โชว์ทุกข้อเหมือนเดิม + บอกเหตุผล */
                const pinnedCps = checkpoints.filter(c => c.x_pos != null)
                const allPinned = checkpoints.length > 0 && pinnedCps.length === checkpoints.length
                /* 🧩 แพทเทินเดียวกันทุกเครื่อง (2026-11-10 · user: "ทำไมแพทเทินไม่เหมือนกัน")
                   เดิมโหมด "ทีละข้อ" เปิดได้เฉพาะเครื่องที่ **ปักหมุดครบทุกข้อ** ⇒ เครื่องที่ยังไม่ปัก
                   (เช่น RB-109 ปัก 0/11) ตกไปใช้ลิสต์ยาวทุกข้อแทน = คนละหน้าตากับเครื่องข้างๆ
                   🔑 การปักหมุดจำเป็นแค่กับ "การแตะหมุดบนรูปเพื่อเลือกข้อ" — ไม่ใช่กับตัวโหมดทีละข้อ
                      (เลือกข้อด้วยชิปเลข/ข้อก่อน-ข้อถัดไปได้อยู่แล้ว) ⇒ ปลดออกจากกัน */
                const focusOn = showPhoto && pinFocus && checkpoints.length > 0
                const doneN = checkpoints.filter(cpFilled).length
                const todo = checkpoints.filter(c => !cpFilled(c))
                /* `done` = กรอกค่าชิมในใบนี้แล้วหรือยัง — ใช้ตัดสินสีหมุด (ยังไม่วัด = วงโปร่ง) */
                const shimPins = shimPoints
                  .map(pt => ({ point: pt, pin: pointPin(pt, cpById), done: String(shimVals[pt.id]?.mm ?? '') !== '' }))
                  .filter(x => x.pin)
                const scrollToShim = (id) => {
                  setActiveCpId(null); setActiveShimId(id)
                  if (!pinFocus) rowRefs.current[`shim:${id}`]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
                }
                const viewerNode = showPhoto
                  ? <JigSpinCheck frames={frames} checkpoints={checkpoints} results={results} activeCpId={activeCpId} onPinClick={setActiveCpId}
                      shimPins={shimPins} onShimPinClick={scrollToShim}
                      /* 🔴 ตัวที่จำกัดขนาดรูปคือ **ความสูง** ไม่ใช่ความกว้าง (วัดจริงที่ 390px · 23/09)
                         cap 190px: รูปแนวนอน 4:3 ได้แค่ 253px เหลือที่ว่างข้าง 137px · 16:9 เหลือ 52px
                         cap 300px: 4:3 และ 16:9 **เต็มความกว้างพอดี** (390px)
                         (รูปแนวตั้งไม่มีทางเต็มความกว้าง เว้นแต่จะครอป ซึ่งทำไม่ได้ — หมุดจะเพี้ยน) */
                      maxH={twoCol ? 560 : (isNarrow ? 300 : 220)} compact={stackCompact} />
                  : null

                const notDueN = freqInfo.key === `${selectedJig.id}|${department}` ? freqInfo.notDue.size : 0
                const freqBanner = cpLoad.status === 'ok' && freqInfo.key === `${selectedJig.id}|${department}` && (notDueN > 0 || freqInfo.err) ? (
                  <AmNotDueBar notDue={[...freqInfo.notDue.values()]} err={freqInfo.err} shown={showNotDue} onToggle={() => setShowNotDue(v => !v)} />
                ) : null
                // 🔧 ข้อช่างตรวจ (01/12) — ไม่ต้องกรอกในใบพนักงาน บอกให้รู้ว่ามีกี่ข้อ ใครตรวจ ที่ไหน
                const techBanner = cpLoad.status === 'ok' && techCpsOfSheet.length > 0 ? (
                  <div style={{ margin: '0 0 10px', padding: '7px 10px', borderRadius: 'var(--r-md)', background: 'var(--bg3-surf)', border: '1px dashed var(--border2)', fontSize: 12, color: 'var(--text2)', lineHeight: 1.5 }}>
                    <Icon glyph="🔧" size="1em" /> <b>{tr('ข้อช่างตรวจ')} {techCpsOfSheet.length} {tr('ข้อ')}</b> — {techCpsOfSheet.slice(0, 4).map(c => c.name).join(' · ')}{techCpsOfSheet.length > 4 ? ' …' : ''}
                    <span style={{ color: 'var(--muted)' }}> · {tr('ไม่ต้องกรอกในใบนี้ — ช่างบันทึกที่แท็บ "งานช่าง AM" · เครื่องนับว่าตรวจครบเมื่อช่างตรวจด้วย')}</span>
                  </div>
                ) : null
                const formNode = (
                  <>
                  {techBanner}
                  {freqBanner}
                  {cpLoad.status === 'loading' ? (
                    <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 13, padding: '32px 12px' }}>{tr('กำลังโหลดรายการตรวจ…')}</div>
                  ) : cpLoad.status === 'error' ? (
                    <div style={{ textAlign: 'center', color: 'var(--red)', fontSize: 13, padding: '32px 12px', lineHeight: 1.7 }}>
                      ⚠️ {tr("โหลดรายการตรวจไม่สำเร็จ — ยังไม่รู้ว่าเครื่องนี้มีจุดตรวจหรือไม่")}
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{cpLoad.msg}</div>
                      <button onClick={() => setCpReload(n => n + 1)} style={{ marginTop: 10, padding: '6px 14px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--text)', cursor: 'pointer', fontSize: 13 }}>{tr('ลองใหม่')}</button>
                    </div>
                  ) : checkpoints.length === 0 && notDueN > 0 ? (
                    <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 13, padding: '24px 12px' }}>{tr('กะนี้ไม่มีข้อที่ถึงรอบตรวจ — ข้อรายวัน/รายสัปดาห์/รายเดือนตรวจในรอบนี้ไปแล้ว')}</div>
                  ) : checkpoints.length === 0 ? (
                    <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 13, padding: '32px 12px', lineHeight: 1.7 }}>
                      {tr("เครื่องนี้ยังไม่มีรายการตรวจของ")} <b style={{ color: deptColor }}>{(teams.find(t => t.key === department) || {}).label || department}</b>
                      <br />
                      <span style={{ fontSize: 12 }}>
                        1 {tr("เครื่องมีรายการตรวจแยกตามแผนกได้ (ผลิตเช็ครายวัน · ช่างเช็คตามรอบ")})
                        <br />{tr('จุดตรวจของแต่ละแผนก')}<b>{tr('ปักอยู่คนละมุมของเครื่องได้')}</b> — {tr("จึงยังไม่แสดงรูปหมุนจนกว่าจะมีจุดตรวจของแผนกนี้")}
                      </span>
                      {otherDepts.length > 0 && (
                        <div style={{ marginTop: 16, padding: '12px 14px', display: 'inline-block', textAlign: 'left', background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)' }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)', marginBottom: 7 }}>
                            {tr("เครื่องนี้มีจุดตรวจอยู่ใต้แผนกอื่น — กดเพื่อดู")}
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {otherDepts.map(d => {
                              const t = teams.find(x => x.key === d.department)
                              return (
                                <button key={d.department} onClick={() => setDept(d.department)}
                                  style={{ padding: '6px 12px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                                    border: `1.5px solid ${t?.color || 'var(--border2)'}`, background: 'var(--card)', color: t?.color || 'var(--text)' }}>
                                  <Icon glyph={t?.icon || ''} size="1em" /> {tr(t?.label) || d.department} · {d.checkpointCount} {tr("จุด")}
                                </button>)
                            })}
                          </div>
                        </div>
                      )}
                      <div style={{ fontSize: 12, marginTop: 14 }}>
                        {tr("ยังไม่ได้ลงจุดตรวจของแผนกนี้จริง → ตั้งที่")} <b>PM Setup</b> ({tr("ถ้าลงผิดแผนก ย้ายข้ามแผนกได้ที่นั่น")})
                      </div>
                      {/* จิ๊กที่มีจุดชิมแต่ยังไม่มีจุดตรวจ PM (เช่น JHYD12-01) — ค่าชิมบันทึกที่ /fixture ได้เลย ไม่ต้องรอใบตรวจ */}
                      {shimPoints.length > 0 && (
                        <div style={{ fontSize: 12, marginTop: 10, color: SHIM_PIN_COLOR }}>
                          {tr("เครื่องนี้มีจุดชิม")} {shimPoints.length} {tr('จุดในทะเบียน — ยังบันทึกค่าชิมได้ที่')}{' '}
                          <Link to="/equipment?tab=jig&fx=shim" style={{ color: SHIM_PIN_COLOR, fontWeight: 700 }}>{tr('ทะเบียนจิ๊ก → บันทึกชิม')}</Link>
                          {' '}({tr("ตั้งจุดตรวจ PM แล้ว จะกรอกค่าชิมพร้อมใบตรวจได้ที่นี่")})
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* ── 📍 แถบคุมโหมดจิ้มหมุด (user 23/09 "ขึ้นแค่ข้อที่จิ้มจุดนั้น ไม่รก ไม่ต้องเลื่อนหา")
                          🔴 ซ่อนข้ออื่นได้ ก็ต่อเมื่อแถบนี้บอกความจริงครบ: ตรวจไปกี่ข้อ · เหลือข้อไหน ·
                             กดข้ามไปข้อที่ยังไม่ตรวจได้ · สลับกลับ "ทุกข้อ" ได้ตลอด ── */}
                      {/* แถบความคืบหน้า + ชิปข้อที่ยังไม่ตรวจ — โชว์ทั้งโหมดมีรูปและโหมดรายการ (20/10 · เดิมโหมดรายการไม่มีเลย
                          เครื่อง 81 จุดต้องเลื่อนไล่หาข้อที่ลืมเอง) · กดชิป = เลื่อนไปแถวนั้น / ขึ้นข้อนั้นในโหมดจิ้มหมุด */}
                      {checkpoints.length > 1 && (
                        <div ref={progRef} style={{ position: 'sticky', top: stackCompact ? viewerH : 0, zIndex: 4, background: 'var(--bg)',
                          borderBottom: '1px solid var(--border)', padding: '7px 0 8px', marginBottom: 8,
                          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 12, fontWeight: 800, color: doneN === checkpoints.length ? 'var(--accent)' : 'var(--text2)' }}>
                            {tr("ตรวจแล้ว")} {doneN}/{checkpoints.length}
                            {todo.length > 0 && <span style={{ color: 'var(--amber)', fontWeight: 700 }}> {tr('· เหลือ')} {todo.length}</span>}
                          </span>
                          {!showPhoto ? null : (
                            <>
                              <button onClick={() => { setPinFocus(v => !v); setActiveShimId(null) }}
                                data-tip={pinFocus ? tr('สลับเป็นไล่ดูทุกข้อในหน้าเดียว') : (allPinned ? tr('สลับเป็นแตะหมุดบนรูปแล้วขึ้นเฉพาะข้อนั้น') : tr('สลับเป็นตรวจทีละข้อ'))}
                                style={{ padding: '4px 12px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontSize: 11.5, fontWeight: 700,
                                  border: `1px solid ${pinFocus ? 'var(--accent)' : 'var(--border2)'}`,
                                  background: pinFocus ? 'var(--accent-dim)' : 'var(--bg3)', color: pinFocus ? 'var(--accent)' : 'var(--text2)' }}>
                                {pinFocus ? (allPinned ? tr("เฉพาะจุดที่แตะ") : tr("ทีละข้อ")) : tr("ทุกข้อ")}
                              </button>
                              {/* ปักไม่ครบ = ยังใช้โหมดทีละข้อได้ แค่แตะหมุดบนรูปเลือกข้อไม่ได้ — บอกตามจริง ห้ามเงียบ */}
                              {!allPinned && (
                                <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                                  ({tr("ปักหมุดบนรูปแล้ว")} {pinnedCps.length}/{checkpoints.length} — {tr("ปักครบจะแตะหมุดเลือกข้อได้ · ปักที่")} PM Setup)
                                </span>
                              )}
                            </>
                          )}
                          {/* 25/12 (คำสั่ง user "ต้องแถวเดียว ถ้ายาวก็เพิ่มลูกศร กดเลื่อน ซ้าย ขวา") */}
                          {(
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center', minWidth: 0, flex: '1 1 100%' }}>
                              <span style={{ fontSize: 11, color: 'var(--muted)', flexShrink: 0 }}>{todo.length ? tr('ยังไม่ตรวจ:') : tr('ครบแล้ว')}</span>
                              <ScrollRow>
                              {todo.map(c => (
                                <button key={c.id} onClick={() => { setActiveShimId(null); setActiveCpId(c.id) }}
                                  data-tip={c.name}
                                  style={{ minWidth: 22, height: 22, flexShrink: 0, borderRadius: 11, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                                    border: `1px solid ${activeCpId === c.id ? 'var(--accent)' : 'var(--border2)'}`,
                                    background: activeCpId === c.id ? 'var(--accent)' : 'var(--bg3)',
                                    color: activeCpId === c.id ? 'var(--accent-ink)' : 'var(--text2)' }}>
                                  {checkpoints.indexOf(c) + 1}
                                </button>
                              ))}
                              </ScrollRow>
                            </div>
                          )}
                        </div>
                      )}
                      {/* ยังไม่ได้แตะหมุด = บอกให้แตะ + ปุ่มลัดไปข้อแรกที่ยังไม่ตรวจ (ห้ามปล่อยจอว่างเฉยๆ) */}
                      {focusOn && !activeCpId && !activeShimId && (
                        <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 13, padding: '22px 12px', lineHeight: 1.8,
                          border: '1px dashed var(--border2)', borderRadius: 'var(--r-lg)', background: 'var(--bg3-surf)' }}>
                          {allPinned ? tr("แตะหมุดบนรูปเพื่อตรวจจุดนั้น") : tr("เลือกข้อที่จะตรวจจากชิปเลขด้านบน")}
                          <div style={{ fontSize: 11.5, marginTop: 2 }}>
                            {tr("ขึ้นทีละข้อ ไม่ต้องเลื่อนหา · อยากเห็นทุกข้อพร้อมกันกดปุ่ม")} “{allPinned ? tr("เฉพาะจุดที่แตะ") : tr("ทีละข้อ")}” {tr("เพื่อสลับ")}
                          </div>
                          {todo.length > 0 && (
                            <button onClick={() => setActiveCpId(todo[0].id)}
                              style={{ marginTop: 10, padding: '7px 18px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontSize: 12.5, fontWeight: 800,
                                border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)' }}>
                              {tr('เริ่มที่ข้อ')} {checkpoints.indexOf(todo[0]) + 1} — {todo[0].name}
                            </button>
                          )}
                        </div>
                      )}
                      {/* 🚩 อ่านประวัติ NG ไม่ได้ = ยกเหตุผลเก่าให้ไม่ได้ → ต้องเขียนบนจอ
                          (กฎความซื่อสัตย์ของจอ — ห้ามกลืนเป็น "ไม่เคย NG" แล้วให้คนงงว่าทำไมไม่มีปุ่มยก) */}
                      {ngHist.error && (
                        <div style={{ margin: '0 0 8px', padding: '6px 10px', borderRadius: 'var(--r-md)', fontSize: 11.5, lineHeight: 1.6,
                          border: '1px solid var(--amber-line)', background: 'var(--amber-dim)', color: 'var(--amber)' }}>
                          ⚠ {tr('อ่านประวัติการตรวจครั้งก่อนไม่ได้ — ปุ่ม "ใช้เหตุผลเดิม" จะไม่ขึ้น ต้องพิมพ์เหตุผลเอง')} ({ngHist.error})
                        </div>
                      )}
                      {(() => {
                        // เลข Item ต่อกลุ่ม (group_name) — sort_order จาก PM Setup จัดกลุ่มมาให้ต่อเนื่องแล้ว
                        const groupNo = {}
                        let gN = 0
                        checkpoints.forEach(c => { const g = (c.group_name || '').trim(); if (g && groupNo[g] == null) groupNo[g] = ++gN })
                        /* โหมดจิ้มหมุด = โชว์เฉพาะข้อที่แตะบนรูป (ข้อเดียว ⇒ ไม่ต้องมีหัวกลุ่ม) */
                        const visibleCps = focusOn ? checkpoints.filter(c => c.id === activeCpId) : checkpoints
                        return visibleCps.map((cp) => {
                          const idx = checkpoints.indexOf(cp)
                          const g = (cp.group_name || '').trim()
                          const prevG = ((checkpoints[idx - 1]?.group_name) || '').trim()
                          const header = focusOn ? null : (g && g !== prevG ? (
                            <div style={{ padding: '7px 12px', borderRadius: 'var(--r-md)', marginBottom: 8, background: 'var(--accent-dim)', border: '1px solid var(--border2)', fontSize: 12.5, fontWeight: 800, color: 'var(--accent)' }}>
                              Item {groupNo[g]} — {g}
                            </div>
                          ) : (!g && prevG ? (
                            <div style={{ padding: '7px 12px', borderRadius: 'var(--r-md)', marginBottom: 8, background: 'var(--bg3-surf)', border: '1px solid var(--border)', fontSize: 12.5, fontWeight: 800, color: 'var(--muted)' }}>
                              {tr("อื่นๆ")}
                            </div>
                          ) : null))
                          const row = cp.type === 'variable' ? (
                            <VariableRow cp={cp} idx={idx} r={results[cp.id] ?? { v1: '', v2: '', v3: '' }} onChange={v => setResults(prev => ({ ...prev, [cp.id]: v }))} methodIndex={methodIndex} onSpc={() => setSpcCp({ cp, jigName: selectedJig?.name || '' })}
                              calcText={calcOf(cp) ? calcFormula(calcOf(cp), id => { const k = checkpoints.findIndex(c => c.id === id); return k < 0 ? '?' : `${tr("ข้อ")} ${k + 1}` }) : null} />
                          ) : cp.type === 'measure' ? (
                            <MeasureRow cp={cp} idx={idx} r={results[cp.id] ?? { mval: '' }} onChange={v => setResults(prev => ({ ...prev, [cp.id]: v }))} methodIndex={methodIndex} onSpc={() => setSpcCp({ cp, jigName: selectedJig?.name || '' })} />
                          ) : (
                            <AttrRow cp={cp} idx={idx} methodIndex={methodIndex}
                              value={results[cp.id]?.attr ?? ''} note={results[cp.id]?.note ?? ''}
                              onChangeAttr={v => setResults(prev => ({ ...prev, [cp.id]: { ...prev[cp.id], attr: v } }))}
                              onChangeNote={v => setResults(prev => ({ ...prev, [cp.id]: { ...prev[cp.id], note: v } }))}
                              /* 🚩 NG ต้องมีเหตุผล (19/11) — ของเก่ายกมาได้แต่ต้องกดยืนยัน */
                              reason={results[cp.id]?.reason ?? ''}
                              onChangeReason={v => setResults(prev => ({ ...prev, [cp.id]: { ...prev[cp.id], reason: v } }))}
                              carry={ngCarryOf(cp.id)} accepted={!!results[cp.id]?.reasonAccepted}
                              onAccept={() => setResults(prev => ({ ...prev, [cp.id]: { ...prev[cp.id], reasonAccepted: true, reason: ngCarryOf(cp.id)?.text || '' } }))}
                              okWarn={okWarnOf(cp.id)} />
                          )
                          return (
                            <div key={cp.id}>
                              {header}
                              <div ref={el => { rowRefs.current[cp.id] = el }} onClick={() => setActiveCpId(cp.id)}
                                style={{ borderRadius: 'var(--r-md)', outline: activeCpId === cp.id ? '2px solid var(--accent)' : '2px solid transparent', outlineOffset: 1, transition: 'outline-color .15s',
                                  scrollMarginTop: (stackCompact ? viewerH : 0) + progH + 12 }}>
                                {row}
                              </div>
                            </div>
                          )
                        })
                      })()}
                      {/* ปุ่มเดินหน้า-ถอยหลังในโหมดจิ้มหมุด — ตรวจต่อเนื่องได้โดยไม่ต้องกลับไปจิ้มรูปทุกครั้ง */}
                      {focusOn && activeCpId && (() => {
                        const i = checkpoints.findIndex(c => c.id === activeCpId)
                        const go = (d) => { const n = checkpoints[i + d]; if (n) setActiveCpId(n.id) }
                        const nextTodo = todo.find(c => checkpoints.indexOf(c) > i) || todo.find(c => c.id !== activeCpId)
                        return (
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
                            <button onClick={() => go(-1)} disabled={i <= 0} style={S.navBtn(i <= 0)}>{tr('ข้อก่อน')}</button>
                            <button onClick={() => go(1)} disabled={i >= checkpoints.length - 1} style={S.navBtn(i >= checkpoints.length - 1)}>{tr('ข้อถัดไป ▶')}</button>
                            {nextTodo && (
                              <button onClick={() => setActiveCpId(nextTodo.id)} style={{ ...S.navBtn(false), borderColor: 'var(--amber)', color: 'var(--amber)' }}>
                                {tr('ข้อที่ยังไม่ตรวจ (')}{checkpoints.indexOf(nextTodo) + 1})
                              </button>
                            )}
                            <button onClick={() => setActiveCpId(null)} style={{ ...S.navBtn(false), marginLeft: 'auto' }}>{tr('ปิดข้อนี้')}</button>
                          </div>
                        )
                      })()}
                      {shimPoints.length > 0 && (!focusOn || activeShimId) && (
                        <ShimRecordSection points={shimPoints} shown={shimPoints.filter(pt => !focusOn || pt.id === activeShimId)}
                          shimKinds={shimKinds} shimVals={shimVals} setShimVals={setShimVals} canShim={canShim}
                          pinnedIds={new Set(shimPins.map(x => x.point.id))} rowRefs={rowRefs}
                          scrollMarginTop={(stackCompact ? viewerH : 0) + progH + 12}
                          readOnlyNote={shimAmReadOnly ? tr('ใบ AM ดูค่าชิมได้อย่างเดียว — บันทึกค่าชิมเป็นงานของทีมช่าง (ใบ PM)') : null} />
                      )}
                      <InspectorCodeField value={inspectorCode} onChange={setInspectorCode} required style={{ marginTop: 8 }} />
                      <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder={tr('หมายเหตุ (ถ้ามี)...')} style={{ marginTop: 8 }} />
                      {/* 🔴 ตรวจไม่ครบ = บันทึกไม่ได้ (19/11 · คำสั่ง user — มาตรฐานเดียวกับใบตรวจ QA)
                          เดิม (06/10) "เตือน + ถามยืนยัน แล้วบันทึกค้างเป็น pending" — user เลือกให้ทุกระบบตรวจ (QA/PM/AM) บล็อกเหมือนกัน
                          · ปุ่มยังกดได้เพื่อบอกเหตุ: ขึ้นเลขข้อที่ยังไม่ตรวจ (เลขเดียวกับชิป "ยังไม่ตรวจ") + พาไปข้อแรกที่ขาด
                          · ปุ่มยังเหลือง + บอกจำนวนที่ขาด (สีตรงกับความจริง · คอมเมนต์ทีม MTN 06/10) · ด่านซ้ำใน handleSave */}
                      <BusyButton bare onClick={() => {
                        if (!isFormReady) { blockIncomplete(); return }
                        return handleSave()
                      }} busy={saving} busyLabel={tr("กำลังบันทึก...")} disabled={!canRecord}
                        style={{ ...S.saveBtn,
                          background: isFormReady ? 'var(--accent)' : 'var(--accent2)',
                          color: isFormReady ? 'var(--accent-ink)' : SAVE_WARN_INK,
                          opacity: (saving || !canRecord) ? 0.6 : 1 }}>
                        {!canRecord ? `${tr("ไม่มีสิทธิ์บันทึกผลตรวจ")} ${isAmTeam(department) ? 'AM' : 'PM'}` : isFormReady ? tr("บันทึกผลการตรวจ") : `${tr("ยังบันทึกไม่ได้ — ยังไม่ตรวจ")} ${nMissing} ${tr("จุด")}`}
                      </BusyButton>
                    </>
                  )}
                  </>
                )

                return twoCol ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(min(360px, 100%), 1fr) minmax(420px, 640px)', gap: 24, alignItems: 'start', maxWidth: 1500, margin: '0 auto' }}>
                    <div style={{ position: 'sticky', top: 8 }}>{viewerNode}</div>
                    <div>{formNode}</div>
                  </div>
                ) : (
                  <div style={{ maxWidth: showPhoto ? 760 : 720, margin: '0 auto' }}>
                    {/* 📌 จอแคบ: รูป + หมุด **ติดอยู่บนหัวจอ** ตลอดที่ไล่เช็คลงไป
                        เดิมวางไว้เฉยๆ แล้วเลื่อนหายไปตั้งแต่ข้อ 3-4 → ข้อหลังๆ ไม่รู้ว่าจุดอยู่ตรงไหนของเครื่อง
                        พื้นหลังทึบบังคับ (ไม่งั้นรายการเลื่อนทะลุใต้รูป) · พับเก็บได้เมื่ออยากได้พื้นที่กรอกเต็ม */}
                    {stackCompact && (
                      <div ref={viewerRef} style={{
                        position: 'sticky', top: 0, zIndex: 5, background: 'var(--bg)',
                        paddingBottom: 8, marginBottom: 10, borderBottom: '1px solid var(--border)',
                      }}>
                        {viewerOpen && viewerNode}
                        <button onClick={toggleViewer} style={{
                          display: 'block', margin: '6px auto 0', padding: '3px 14px', borderRadius: 'var(--r-md)', cursor: 'pointer',
                          fontSize: 11, fontWeight: 700, border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--text2)',
                        }}>
                          {/* พับแล้วต้องยังบอกว่าซ่อนอะไรไว้ + กางคืนได้ ห้ามหายเงียบ */}
                          {viewerOpen ? tr("ซ่อนรูปเครื่อง") : tr("แสดงรูปเครื่อง (ดูว่าจุดอยู่ตรงไหน)")}
                        </button>
                      </div>
                    )}
                    {!stackCompact && viewerNode}
                    {formNode}
                  </div>
                )
              })()}

              {tab === 'history' && (() => {
                /* 🔀 เครื่องเดียวตรวจได้หลายทีม — จัดกลุ่มตาม "เจ้าของใบ" ห้ามปนในลิสต์เดียว
                   (ของกลาง `splitInspByTeam` · เหตุผล+ตัวเลขใน src/utils/pmTeams.js)
                   ใบของทีมอื่น/ชี้ทีมไม่ได้ ต้อง **เขียนบนจอ** ไม่ใช่กรองทิ้งเงียบ */
                const grp = splitInspByTeam([...inspections, ...(showOther ? histOther : [])], { clDeptById, team: department })
                const otherN = histMeta?.otherN
                return (
                <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {histMeta && !histMeta.teamsKnown && (
                    <p style={{ margin: 0, padding: '8px 10px', borderRadius: 'var(--r-md)', fontSize: 11.5, fontWeight: 600,
                                border: '1px solid var(--amber)', background: 'var(--bg3-surf)', color: 'var(--amber)' }}>
                      ⚠️ {tr("อ่านทีมเจ้าของใบไม่ได้ — ลิสต์นี้เป็นใบ")}<b>{tr('ทุกทีม')}</b>{tr("ของเครื่องนี้ปนกัน และบอกไม่ได้ว่าใบไหนของใคร")}
                    </p>
                  )}
                  {histMeta?.teamsKnown && otherN === null && (
                    <p style={{ margin: 0, fontSize: 11.5, color: 'var(--amber)' }}>
                      ⚠️ {tr("นับใบของทีมอื่นไม่ได้ — อาจมีใบของทีมอื่นบนเครื่องนี้ที่ยังไม่ได้แสดง")}
                    </p>
                  )}
                  {!!otherN && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--text2)' }}>
                      <span>{<><Icon glyph="🔀" size="1em" /> {tr('เครื่องนี้มีใบของทีมอื่นอีก')}</>} <b>{otherN}</b> {tr('ใบ (')}{(histMeta.otherTeams || []).map(inspTeamLabel).join(' · ')})</span>
                      <button type="button" onClick={toggleOtherHist} style={{
                        padding: '3px 10px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontSize: 11, fontWeight: 700,
                        border: '1px dashed var(--border2)', background: 'var(--bg3-surf)', color: 'var(--text2)',
                      }}>{showOther ? tr('ซ่อนใบของทีมอื่น') : tr('ดูใบของทีมอื่นด้วย')}</button>
                    </div>
                  )}
                  {!!histMeta?.unknownN && (
                    <p style={{ margin: 0, fontSize: 11.5, color: 'var(--amber)' }}>
                      ⚠️ {tr("อีก")} <b>{histMeta.unknownN}</b> {tr("ใบของเครื่องนี้ชี้ทีมเจ้าของไม่ได้ (ใบไม่ผูกจุดตรวจของเครื่องนี้) — ไม่ได้แสดงในลิสต์")}
                    </p>
                  )}
                  {grp.mine.length === 0 && grp.others.length === 0 && grp.unknown.length === 0 ? (
                    <p style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 13, padding: '40px 0' }}>
                      {otherN ? tr("ทีมนี้ยังไม่เคยตรวจเครื่องนี้ — มีแต่ใบของทีมอื่น (กดดูได้ด้านบน)") : tr("ยังไม่มีประวัติการตรวจ")}
                    </p>
                  ) : [...grp.mine, ...grp.others, ...grp.unknown].map(insp => (
                    <div key={insp.id} onClick={() => setViewInspection(insp)} style={{ padding: '12px 14px', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--card-surf)', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', margin: 0 }}>{formatDate(insp.inspected_at)}</p>
                        <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-md)', background: insp.status === 'pass' ? 'var(--accent-dim)' : insp.status === 'fail' ? 'var(--red-dim)' : 'var(--bg3)', color: insp.status === 'pass' ? 'var(--accent)' : insp.status === 'fail' ? 'var(--red)' : 'var(--muted)' }}>{insp.status?.toUpperCase()}</span>
                          {/* 🔀 ใบที่ไม่ใช่ของทีมที่กำลังดู ต้องติดป้ายว่าของใคร — ไม่งั้นปนกันแล้วแยกไม่ออก */}
                          {(clDeptById[insp.checklist_id] ?? null) !== department && (
                            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-md)',
                                           border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--text2)' }}>
                              {inspTeamLabel(clDeptById[insp.checklist_id])}
                            </span>
                          )}
                          {insp.approval_status === 'approved' && <span style={{ fontSize: 11, color: 'var(--accent)' }}>{isAmTeam(clDeptById[insp.checklist_id] ?? department) ? tr('✓ อนุมัติแล้ว') : tr('✓ หัวหน้ายืนยันแล้ว')}</span>}
                          {insp.approval_status === 'rejected' && <span style={{ fontSize: 11, color: 'var(--red)' }}>{tr('✕ ตีกลับ')}</span>}
                          {insp.approval_status === 'pending' && (() => {
                            // ✍️ B2 — ใบ AM บอกว่ารอใคร (ชั้นถัดไปเหนือคนตรวจ) · ใบช่าง = ป้ายเดิม
                            const am = isAmTeam(clDeptById[insp.checklist_id] ?? department)
                            const nx = am ? amNextApprover(positionRank(inspectorOf(insp).position)) : null
                            // ใบช่าง (PM) = รอหัวหน้าผู้ตรวจยืนยัน (ขั้น 2 · 11/11)
                            return <span style={{ fontSize: 11, color: 'var(--muted)' }}>{nx ? (nx.step ? `${tr("รอ")}${nx.step.label}` : tr("รอผู้จัดการรับทราบ")) : `${tr("รอ")}${tr(PM_HEAD_STEP.label)}${tr("ยืนยัน")}`}</span>
                          })()}
                          {/* NG ใบนี้ถูกส่งซ่อมหรือยัง — ตอบคำถาม "ที่เจอเมื่อวาน แก้แล้วรึยัง" ได้จากตรงนี้เลย */}
                          {moByInsp[insp.id] && (
                            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--amber)' }}>
                              {tr("ใบซ่อม")} {moByInsp[insp.id].mo_no || tr("(รอออกเลข)")} · {moStatusLabel(moByInsp[insp.id])}
                            </span>
                          )}
                          {insp.status === 'fail' && !moByInsp[insp.id] && insp.mo_waived_reason && (
                            <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ไม่เปิดใบซ่อม:')} {insp.mo_waived_reason}</span>
                          )}
                          {insp.status === 'fail' && !moByInsp[insp.id] && !insp.mo_waived_reason && isAmTeam(clDeptById[insp.checklist_id] ?? department) && (
                            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--red)' }}>{tr('⚠ ยังไม่เปิดใบซ่อม / ไม่ระบุเหตุผล')}</span>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {/* กด "ไว้ก่อน" ตอนบันทึกแล้วต้องกลับมาเปิดได้ — ไม่งั้นข้ามครั้งเดียว = ทางตัน */}
                        {insp.status === 'fail' && !moByInsp[insp.id] && !insp.mo_waived_reason && (can('mtn_repair', 'report', userRole) || isAmTeam(clDeptById[insp.checklist_id] ?? department)) && (
                          <button onClick={e => { e.stopPropagation(); openMoFromHistory(insp) }} style={{
                            padding: '5px 11px', borderRadius: 'var(--r-md)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer',
                            border: '1px solid var(--amber)', background: 'var(--amber-dim)', color: 'var(--amber)',
                          }}>{tr('เปิดใบแจ้งซ่อม')}</button>
                        )}
                        <span style={{ color: 'var(--muted)' }}>›</span>
                      </div>
                    </div>
                  ))}
                </div>
                )
              })()}
            </div>
          </>
      </div>
      </CheckShell>
      )}

      {spcCp && <EquipSpcModal cp={spcCp.cp} jigName={spcCp.jigName} onClose={() => setSpcCp(null)} />}
      <AnimatePresence>
        {viewInspection && (
          <HistoryModal inspection={viewInspection} checkpoints={loadedCps} jig={selectedJig}
            userId={userId} userRole={userRole} deptWrite={deptWrite} canRecord={canRecord}
            isAm={isAmTeam(clDeptById[viewInspection.checklist_id] ?? department)}
            lineWrite={isAmTeam(clDeptById[viewInspection.checklist_id] ?? department) ? amLineWriteOf(selectedJig?.line_name) : null}
            deptKey={clDeptById[viewInspection.checklist_id] ?? department}
            inspectorPosition={inspectorOf(viewInspection).position} inspectorIsSelf={inspectorOf(viewInspection).isSelf} myPosition={myPosition}
            isShared={!!isSharedAccount}
            onClose={() => { setViewInspection(null); if (selectedJig) fetchHistory(selectedJig.id) }} />
        )}
      </AnimatePresence>

      {/* ── 🔧 เจอ NG → เปิดใบแจ้งซ่อม MO ต่อเลย ──────────────────────────────────
          ⚠️ ไม่ปิดจากการคลิกพื้นหลัง (UI-CONVENTIONS §5) — เผลอแตะแล้วปิด = เสียโอกาสเปิดใบ
             ตอนที่คนยังอยู่หน้าเครื่องและรู้ว่าเสียยังไง (ยังกลับมาเปิดจากประวัติได้ แต่คนละจังหวะ) */}
      {moPrompt && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 3100, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 460, background: 'var(--bg2-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--red)' }}>{tr('⚠ พบผลตรวจไม่ผ่าน')} {moPrompt.ngTopics.length} {tr('จุด')}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 4 }}>{(moPrompt.jig || selectedJig)?.name}{moQueue.length ? ` · ${tr('ต่อคิวอีก')} ${moQueue.length} ${tr('เครื่อง')}` : ''}</div>
            </div>
            <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '9px 12px', fontSize: 12, color: 'var(--text2)', lineHeight: 1.7, maxHeight: 130, overflowY: 'auto' }}>
              {moPrompt.ngTopics.map((n, i) => <div key={i}>• {n}</div>)}
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)', marginBottom: 6 }}>{tr('แจ้งถึงทีมช่าง')}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {MTN_TEAMS.map(t => (
                  <button key={t} onClick={() => setMoTeam(t)} style={{
                    padding: '6px 13px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                    border: `1.5px solid ${moTeam === t ? 'var(--accent)' : 'var(--border2)'}`,
                    background: moTeam === t ? 'var(--accent-dim)' : 'var(--bg3)', color: moTeam === t ? 'var(--accent)' : 'var(--muted)',
                  }}>{deptNameOf(t)}</button>
                ))}
              </div>
              {/* AM เจอ NG ส่งกลับให้ผลิตซ่อมเองไม่ได้ — ต้องบอกว่าทีมตั้งต้นมาจากการเดา ให้เลือกทับได้ */}
              {isAmTeam(department) && (
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6, lineHeight: 1.6 }}>
                  {tr("ผลตรวจนี้เป็น AM (ผลิตตรวจเอง) — ระบบเดาทีมช่างจากชนิดอุปกรณ์ให้ก่อน เลือกใหม่ได้ถ้าไม่ตรง")}
                </div>
              )}
            </div>
            {/* 🔧 B3 — ใบ AM: ข้ามได้เฉพาะเมื่อเขียนเหตุผล (บันทึกลงผลตรวจ · บอร์ด AM เห็น) */}
            {isAmPrompt && moWaiving && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)', marginBottom: 6 }}>{tr('เหตุผลที่ไม่เปิดใบแจ้งซ่อม')}</div>
                <textarea value={moWaiveReason} onChange={e => setMoWaiveReason(e.target.value)} rows={2}
                  placeholder={tr('เช่น แก้ไขเองหน้างานแล้ว / แจ้งหัวหน้าให้เปิดใบแล้ว')} style={{ width: '100%' }} />
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              {!isAmPrompt && (
                <button onClick={() => setMoPrompt(null)} disabled={moSaving} style={{
                  padding: '9px 18px', borderRadius: 'var(--r-md)', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--text2)',
                }}>{tr('ไว้ก่อน')}</button>
              )}
              {isAmPrompt && !moWaiving && (
                <button onClick={() => setMoWaiving(true)} disabled={moSaving} style={{
                  padding: '9px 18px', borderRadius: 'var(--r-md)', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--text2)',
                }}>{tr('ไม่เปิดใบ (ระบุเหตุผล)')}</button>
              )}
              {isAmPrompt && moWaiving && (<>
                <button onClick={() => setMoWaiving(false)} disabled={moSaving} style={{
                  padding: '9px 14px', borderRadius: 'var(--r-md)', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--muted)',
                }}>{tr('กลับ')}</button>
                <BusyButton bare onClick={waiveMo} busy={moSaving} disabled={!amWaiverReasonValid(moWaiveReason)} style={{
                  padding: '9px 18px', borderRadius: 'var(--r-md)', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  border: '1px solid var(--amber)', background: 'var(--amber-dim)', color: 'var(--amber)',
                  opacity: moSaving || !amWaiverReasonValid(moWaiveReason) ? 0.5 : 1,
                }}>{tr('บันทึกเหตุผล')}</BusyButton>
              </>)}
              {can('mtn_repair', 'report', userRole) && !moWaiving && (
                <BusyButton bare onClick={createMoFromInspection} busy={moSaving} busyLabel={tr('กำลังเปิดใบ...')} style={{
                  padding: '9px 20px', borderRadius: 'var(--r-md)', fontSize: 13, fontWeight: 800, cursor: 'pointer',
                  border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', opacity: moSaving ? 0.6 : 1,
                }}>{tr('เปิดใบแจ้งซ่อม')}</BusyButton>
              )}
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>
              {isAmPrompt
                ? (can('mtn_repair', 'report', userRole)
                  ? tr("ผลตรวจ AM ที่ผิดปกติต้องเปิดใบแจ้งซ่อม หรือระบุเหตุผลที่ไม่เปิด — บอร์ด AM จะติดตามใบซ่อมจนกว่าจะปิด")
                  : tr("บัญชีนี้เปิดใบแจ้งซ่อมไม่ได้ — ระบุเหตุผล (เช่น แจ้งหัวหน้าแล้ว) หรือให้หัวหน้าเปิดจากแท็บ ประวัติ"))
                : tr("กด “ไว้ก่อน” ได้ — เปิดทีหลังจากแท็บ ประวัติ ของเครื่องนี้")}
            </div>
            {/* ปิดหน้าต่างได้ (ไม่ขังคนไว้ในโมดัล) แต่รายการ "ยังไม่จบ" — ค้างเป็น ⚠ บนบอร์ด AM + แท็บประวัติจนกว่าจะเปิดใบ/ให้เหตุผล */}
            {isAmPrompt && (
              <button type="button" onClick={() => setMoPrompt(null)} disabled={moSaving}
                style={{ all: 'unset', cursor: 'pointer', fontSize: 11, color: 'var(--muted)', textAlign: 'center', textDecoration: 'underline' }}>
                {tr('ปิดหน้าต่าง — รายการนี้จะค้าง “⚠ ยังไม่เปิดใบแจ้งซ่อม” บนบอร์ด AM จนกว่าจะเปิดใบหรือระบุเหตุผล')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>

    {/* 📷 สแกนป้ายเครื่อง → เลือกอุปกรณ์นั้นให้เลย (คืน string = ข้อความ error ให้โชว์ในโมดัล)
        🔴 ไม่พบ/ไม่อยู่ในแผนกนี้ ต้องบอกเหตุผล ห้ามปิดเงียบแล้วไม่เกิดอะไรขึ้น */}
    {scanOpen && (
      <ScanModal title={tr('สแกนป้ายเครื่อง')} hint={tr('ส่องป้าย QR ที่ติดเครื่อง หรือยิงด้วยเครื่องสแกน')}
        onScan={(parsed) => {
          const j = resolveJig(parsed, jigs)
          if (!j) return 'ไม่พบอุปกรณ์นี้ในทะเบียน PM — ลงทะเบียนที่แท็บ ตั้งค่าจุดตรวจก่อน'
          if (!deptJigsAll.some(x => x.id === j.id)) return `${j.jig_no || j.name || tr('อุปกรณ์นี้')} ${tr("อยู่คนละแผนกกับแท็บที่เปิดอยู่ — สลับแผนกด้านบนก่อน")}`
          selectJig(j)
          setScanOpen(false)
        }}
        onClose={() => setScanOpen(false)} />
    )}
    </Page>
  )
}
