/* 📋 แท็บ `FourMTab` ของหน้า /report (แยกจาก `src/pages/Report.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · สลับแท็บอยู่ที่ Report.jsx */
import { useContext, useState, useEffect, useMemo, useRef } from 'react';
import BusyButton from '../../components/BusyButton';
import { sortLike } from '../../utils/listOrder';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { canWriteLine, writeBlockText } from '../../utils/writeScope';   // 🔐 ชั้น ③ ของใบ 4M (13/11)
import { confirmSign } from '../../utils/signConfirm';
import { toast } from '../../components/Toast';
import ToggleDot from '../../components/ToggleDot';
import { getDocForm, getDocFormRevisions } from '../../utils/docForms';
import { saveSiteConfig } from '../../utils/siteConfig';   // 🏢 ทะเบียนเอกสารต่อไซต์ (ระบบกรุ๊ป · E5)
import resizeImg from '../../utils/resizeImage';
import ImageLightbox from '../../components/ImageLightbox';   // 🔍 ฉากดูรูปขยายของกลาง (ห้ามวาดโมดัลดูรูปในหน้า)
import { fmtDate, fmtDateTime } from '../../utils/dateFormat';
import { can } from '../../utils/permissions';
import { loadCompanyCalendar, DAY_TYPE_META, getDayType } from '../../utils/companyCalendar';
import { getLineFamilyNames, sortLineNames } from '../../utils/lineHierarchy';
import { lineScope } from '../../utils/sectionScope';
import { buildChangePointSheet, changePointSheetHtml, changePointPrintDoc, CPC_CSS } from '../../lib/changePointSheet';
import { loadRunDays, ranOn } from '../../utils/runDays';
import { isWorkingDayFrom } from '../../utils/workingDay';
import { fetchByIds } from '../../utils/fetchByIds';
import LineScopeSelect from '../../components/LineScopeSelect';
import { useOrgSections } from '../../utils/useOrgSections';
import { loadLinesRes } from '../../utils/useProductionLines';
import PersonSelect from '../../components/PersonSelect';
import useColumnHistory from '../../utils/useColumnHistory';
import { checkWriteRows } from '../../utils/dbWrite';
import SearchSelect from '../../components/SearchSelect';
import { uploadOpts } from '../../utils/storageUpload';
import TimeRangeBar from '../../components/TimeRangeBar';
import Segmented from '../../components/Segmented';
import { ALL } from '../../utils/filterLabels';
import useTimeRange from '../../utils/useTimeRange';
import { acceptImageFile } from '../../utils/acceptImageFile';
import ImageCropModal from '../../components/ImageCropModal';
import { cropStd } from '../../utils/imageStd';   // 🖼️ 08/12 รูปหลักฐาน 16:9 (user เคาะ)
import { urlPick } from '../../utils/urlInit';
import StepFlow from '../../components/StepFlow';
import { fourMSelfBlock, fourMFlow } from '../../utils/fourMFlow';
import { loadFourMEngine, fourMEngineRow, notifyFourMTelegram } from '../../utils/fourMEngine';   // 🔗 4M ผ่าน e-Workflow (30/11)
import { notifyEvent } from '../../utils/notifyEvent';
import { tr as trI18n, dateLocale } from '../../utils/i18n';
import { askConfirm } from '../../utils/askConfirm';
import usePageScope from '../../utils/usePageScope';   // 🔗 ขอบเขตของหน้า = URL ที่เดียว ทุกแท็บใช้ร่วม (30/11)
import { getWorkDate } from '../../utils/workDate';
import EmptyState from '../../components/EmptyState';
import { emptyKindOf } from '../../utils/emptyState';
import { blameEmpty } from '../../utils/emptyFilterBlame';
import { CsvBtn, downloadCSV, fetchAllRowsRes, fillUnitLines, formLogo, lineNameOf, scopeSeedOf, seedLineId, urlToDataUrl } from './shared';

// บีบรูปก่อนอัปโหลด — ตัวจริงอยู่ src/utils/resizeImage.js (ห้ามก๊อปโค้ดบีบรูปซ้ำอีก)
// ก๊อปเดิมที่นี่มี onerror แล้ว (ไม่ค้างเหมือนของ Management/operator) แต่ยังเป็นสำเนาที่ 3
// ของ logic เดียวกัน — ตัวกลางลอง createImageBitmap ก่อน (รองรับฟอร์แมตกว้างกว่า) และ
// **โยน error พร้อมวิธีแก้** แทนการคืน null เฉยๆ → ผู้เรียกต้อง try/catch
const resizeImage = (file, maxPx = 1280, quality = 0.85) => resizeImg(file, maxPx, quality);

const CAT_META = {
  Man:      { color: 'var(--blue)', bg: 'var(--blue-dim)',  label: 'Man',      icon: '👷' },
  Machine:  { color: 'var(--amber)', bg: 'var(--amber-dim)', label: 'Machine',  icon: '⚙️' },
  Material: { color: 'var(--green)', bg: 'var(--green-dim)',  label: 'Material', icon: '📦' },
  Method:   { color: 'var(--blue)', bg: 'var(--blue-dim)', label: 'Method',   icon: '📋' },
};

const STATUS_META = {
  /* 📎 รอแนบเอกสาร — ใบที่ระบบเปิดให้ตอนย้ายคนข้ามไลน์ แต่ยังไม่มีหลักฐาน OJT (2026-10-12)
     🔴 **ไม่ใช่ใบรออนุมัติ** — `isActionable` นับแค่ pending/pending_qa ⇒ ไม่มีปุ่มอนุมัติให้กด
        และทุกจอที่นับ "ค้างรออนุมัติ" กรอง `.in('status',['pending','pending_qa'])` อยู่แล้ว
     ⇒ ขาดป้ายนี้ = ตกไปที่ fallback `STATUS_META.pending` แล้วจอโกหกว่า "รอ SV Approve"
        (ขัดกฎ §4M "4M ที่ระบบสร้างเอง ห้ามเข้าคิวอนุมัติเงียบๆ") */
  pending_doc: { label: 'รอแนบเอกสาร OJT', color: 'var(--blue)', bg: 'var(--blue-dim)' },
  pending:     { label: 'รอ SV Approve',  color: 'var(--amber)', bg: 'var(--amber-dim)'  },
  pending_qa:  { label: 'รอ QA Approve',  color: 'var(--blue)', bg: 'var(--blue-dim)'  },
  approved:    { label: 'Approved',        color: 'var(--green)', bg: 'var(--green-dim)'   },
  rejected:    { label: 'Rejected',        color: 'var(--red)', bg: 'var(--red-dim)'   },
};

/* deep-link: focusId = ใบที่ถูกคลิกมาจากหน้าอื่น (เน้นแถว + เลื่อนไปหา) · initStatus/initFrom =
   ตั้งตัวกรองตั้งต้นให้ใบนั้นอยู่ในรายการ (ใบค้างมักเก่ากว่าช่วง 7 วัน default — ไม่ตั้งจะเปิดมาเจอจอว่าง) */
export function FourMTab({ focusId = '', initStatus = '', initFrom = '' }) {
  const { role, lineId: userLineId, sections: scopeSecs = [], fullName = '', section: homeSection, allUnits, respCostCenters, scopeIdx, writeUnits } = useContext(UserContext);
  /* 🔐 ชั้น ③ ของใบ 4M (13/11 · audit role↔scope): ขอบเขตการ "อนุมัติ/reset" มาจากขอบเขตรายคน
     (บ้าน · CC · มอบหมาย · ใบผ่าน) ผ่าน `canWriteLine` — เดิมใช้ `sections` (ที่เห็น) + ทางลัด role==='manager' */
  const wCtx = { role, section: homeSection, sections: scopeSecs, allUnits, respCostCenters, scopeIdx, writeUnits };
  const orgSectionList = useOrgSections();

  // Determine if the current user can act on this log at its current stage
  // supervisor/leader อนุมัติได้เฉพาะ log ของไลน์/ส่วนงานตัวเอง — กันอนุมัติข้ามไลน์ที่ตัวเองไม่ได้ดูแล
  const canApproveLog = (log) => {
    // QA step — action gate ผ่านตาราง permission (admin/manager/qa ไม่ scope เหมือนเดิม)
    if (log.status === 'pending_qa') return can('four_m', 'approve_qa', role);
    if (log.status !== 'pending') return false;
    // SV step — สิทธิ์ action มาจาก can() · ขอบเขต = ชั้น ③ รายคน (canWriteLine) ไม่ใช่ role/sections
    if (!can('four_m', 'approve_sv', role)) return false;
    if (role === 'leader') {
      const myLine = lines.find(l => l.id === userLineId);
      if (!myLine) return false;
      // ครอบครัวไลน์ (ตัวเอง + ไลน์หลัก + ไลน์ย่อย) — leader ไลน์ย่อยต้องอนุมัติ log ที่เกิดจาก
      // การจัดคนลงจุดของไลน์หลัก (พื้นที่เดียวกัน) ได้ด้วย · ไลน์ที่ผูก = ขอบเขตรายคนของหัวหน้ากลุ่ม
      return lineFamilyOf(myLine.name).includes(log.line_name);
    }
    // 🔴 ไม่รู้ไลน์ของใบ = ไม่ให้อนุมัติ (ใบ 4M ทุกใบผูกไลน์) · ของหน่วยอื่น = เห็นได้ แต่กดไม่ได้
    return canWriteLine(wCtx, log.line_name, lines, { unknownTarget: 'block' }).ok;
  };

  const today = getWorkDate();
  /* ⏱️ ช่วงข้อมูล = แถบกลาง (UI §6.16) · แผงนี้เป็นรายการใบ 4M ไม่ได้แบ่งถังเวลา ⇒ `scales={null}`
     ℹ️ deep-link เดิมส่ง `initFrom` มาจาก `?from=` ของ URL ซึ่งเป็น**พารามิเตอร์เดียวกับที่ hook อ่าน**
        ⇒ `useTimeRange` รับช่วงจาก deep-link ให้เองแล้ว ไม่ต้องเซ็ตซ้ำ (prop คงไว้เพื่อความเข้ากันได้) */
  const tr = useTimeRange();
  const { from, to } = tr;
  /* ?scope= — แผนก: ชุดไลน์เติมผ่าน <LineScopeSelect onUnitLines> (20/10) · ไลน์ตั้งหลังโหลดทะเบียน ให้ครอบครัวไลน์ครบ */
  const pageScope = usePageScope();   // 🔗 เลือกแล้วเขียนลง URL ⇒ แท็บอื่น/กลับมาแท็บเดิม seed ต่อได้
  const [scopeSeed] = useState(() => scopeSeedOf(pageScope));
  const [line,        setLine]        = useState('');
  const [cat,         setCat]         = useState(() => urlPick('cat', Object.keys(CAT_META), ''));
  const [statusFilter,setStatusFilter]= useState(() => STATUS_META[initStatus] ? initStatus : ''); // validate ค่าจาก URL
  const [focus,       setFocus]       = useState(focusId);  // id ใบที่เน้นอยู่ ('' = ไม่เน้น)
  const [logs,        setLogs]        = useState([]);
  /* 🔗 ใบงาน e-Workflow ของใบที่รออนุมัติ — Map(logId → {inst,tasks}) · null = อ่านไม่ได้ (ห้ามถือว่าไม่มี) */
  const [engine,      setEngine]      = useState(() => new Map());
  const [lines,       setLines]       = useState([]);
  /* 🔴 เริ่ม `true` — เริ่ม false = เฟรมแรกวาด "ไม่มีข้อมูล"/"ไม่พบใบที่เลือก" ทั้งที่ยังไม่ได้ยิงคิวรี (28/10) */
  const [loading,     setLoading]     = useState(true);
  const [loadErr, setLoadErr] = useState(null);   // 🕳️ อ่านไม่ได้ ≠ ช่วงนี้ไม่มีใบ (EmptyState · UI §6.55)
  /* 🔴 "ยังไม่รู้ขอบเขต" ≠ "ขอบเขตว่าง" — ทะเบียนไลน์โหลดทีหลัง (loadLinesRes) ⇒ รอบแรก `lines` ว่าง
     ⇒ allowedLineNames = [] ⇒ คิวรีกลายเป็น `.in('line_name', ['__none__'])` = 0 แถว
     ⇒ จอขึ้น "⚠️ ไม่พบใบที่เลือกในรายการนี้" แล้วอีกแป๊บใบก็โผล่มาเอง (เคสจริง 28/10 จาก deep-link)
     ⇒ ต้องกลั้นไม่ให้ยิงคิวรีจนกว่าทะเบียนไลน์จะ settle */
  const [linesLoaded, setLinesLoaded] = useState(false);
  const [fourMSection, setFourMSection] = useState(scopeSeed?.section ?? '');
  const [fourMUnit, setFourMUnit] = useState({ name: scopeSeed?.dept || '', lines: [] });   // แผนก (org) → ชุดไลน์ (02/10)
  const [rejectModal,  setRejectModal]  = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [profileMap,   setProfileMap]   = useState({});
  const [qaApproveModal,  setQaApproveModal]  = useState(null); // log waiting for QA image
  const [qaImageFile,     setQaImageFile]     = useState(null);
  const [qaCropFile,      setQaCropFile]      = useState(null);   // 🖼️ รอจัดกรอบ 16:9 ก่อนเป็นรูปยืนยัน
  const [qaImagePreview,  setQaImagePreview]  = useState(null);
  const [isApprovingSaving, setIsApprovingSaving] = useState(false);
  /* 🚫 ผู้ดูคือใคร — ใช้กันอนุมัติใบตัวเอง (`fourMSelfBlock` · คู่กับ trigger ฝั่ง DB · 13/11) */
  const [myUid, setMyUid] = useState(null);
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) setMyUid(data?.session?.user?.id || null); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  /* 📅 เดือนของใบ Changing Point — 09/12 (คำสั่ง user "ตัวกรองเดียวกัน ข้อมูลต้องตรงกัน"):
     เดิมเป็นช่องเดือนอิสระ (ตั้งต้นเดือนนี้) ไม่ผูกแถบเวลา ⇒ แถบบอกช่วงหนึ่ง ใบโชว์อีกเดือน
     ตอนนี้เลือกได้เฉพาะเดือนที่อยู่ในช่วงของแถบ · ตั้งต้น = เดือนสุดท้ายของช่วง (ใบเป็นแบบฟอร์มรายเดือน — ช่วงไม่เต็มเดือนต้องเขียนบนจอ) */
  const cpcMonths = useMemo(() => {
    const out = [];
    if (!from || !to || from > to) return out;
    let [y, m] = from.slice(0, 7).split('-').map(Number);
    const end = to.slice(0, 7);
    for (let i = 0; i < 1200; i++) {
      const k = `${y}-${String(m).padStart(2, '0')}`;
      out.push(k);
      if (k >= end) break;
      m++; if (m > 12) { m = 1; y++; }
    }
    return out;
  }, [from, to]);
  const [cpcPick, setCpcPick] = useState('');
  const cpcMonth = cpcMonths.includes(cpcPick) ? cpcPick : (cpcMonths[cpcMonths.length - 1] || '');
  const cpcPartial = !!cpcMonth && (from > `${cpcMonth}-01` || to < `${cpcMonth}-${String(new Date(Number(cpcMonth.slice(0, 4)), Number(cpcMonth.slice(5, 7)), 0).getDate()).padStart(2, '0')}`);
  const [cpcExporting, setCpcExporting] = useState(false);
  // มุมมองแท็บ 4M: 'table' รายการใบ · 'sheet' ใบ Changing Point บนจอ (ไม่ต้องกด Export) — 2026-11-05
  const [fourMView, setFourMView] = useState(() => urlPick('view', ['table', 'sheet'], 'table'));
  const [cpcSheet, setCpcSheet] = useState({ key: '', html: '', loading: false, error: '' });
  const [imageViewModal, setImageViewModal] = useState(null); // { url, title }
  const [showDocPanel, setShowDocPanel] = useState(false);
  const canManageDoc = can('four_m', 'manage_docs', role);
  const canExport = can('report', 'export', role);

  const normSection = (s) => (s || '').trim().toLowerCase();
  // ครอบครัวไลน์ตามลำดับชั้น (ตัวเอง + สายบน + สายล่าง) — fallback เป็นชื่อเดิมถ้า lines ยังไม่โหลด
  const lineFamilyOf = (lineName) => {
    const fam = getLineFamilyNames(lines, lineName);
    return fam.length ? fam : [lineName];
  };

  // supervisor/leader เห็น 4M log เฉพาะไลน์/ส่วนงานตัวเอง (เดิมเห็นข้ามไลน์ได้หมด)
  /* คืน `undefined` = **ยังตัดสินขอบเขตไม่ได้** (ทะเบียนไลน์ยังไม่ settle) — คนละความหมายกับ
     `[]` = รู้แล้วว่าไม่มีไลน์ในขอบเขต และ `null` = ไม่จำกัด · ห้ามยุบ 3 ค่านี้เป็นค่าเดียว */
  const allowedLineNames = useMemo(() => {
    const needsLines = role !== 'admin' && (!!userLineId || scopeSecs.length > 0);   // แค่ถามว่า "ต้องรอทะเบียนไลน์ไหม" ไม่ใช่ตัวตัดสินขอบเขต
    if (needsLines && !linesLoaded) return undefined;         // ยังตัดสินไม่ได้ (คงความหมายเดิม 3 ค่า)
    /* 🔭 ของกลาง `lineScope()` — leader = ไลน์ตัวเอง ∪ ส่วนงานที่กำกับ · รู้จัก scopeIdx */
    const r = lineScope({ role, lineId: userLineId, sections: scopeSecs, lines, scopeIdx });
    return r.unlimited ? null : r.names;
  }, [role, scopeSecs, userLineId, lines, linesLoaded, scopeIdx]);

  useEffect(() => {
    loadLinesRes().then(({ data }) => {
      setLines(data || []); // 2026-09-07 ครบคอลัมน์ให้ <LineSelect>
      if (seedLineId(scopeSeed, data)) setLine(scopeSeed.line);   // แท็บนี้เก็บไลน์เป็นชื่อ
    }).catch(() => {}).finally(() => setLinesLoaded(true));   // ล้มก็ต้องปลดล็อก ไม่งั้นจอค้างหมุน
    loadCompanyCalendar();
  }, []);

  /* 09/12 — หมวด (`cat`) กรองฝั่งจอ ไม่ใช่ฝั่ง DB: การ์ดนับรายหมวดต้องนับจากชุดก่อนกรองหมวด
     (เดิมกดการ์ดหมวดหนึ่ง → คิวรีกรองหมวด → การ์ดหมวดอื่นเป็น 0 ทั้งที่ช่วงนั้นมีใบ) */
  useEffect(() => { load(); }, [from, to, line, statusFilter, allowedLineNames]);

  /* 🔴 `.limit(5000)` ใช้ไม่ได้จริง — PostgREST clamp ที่ 1000 (audit 2026-09-02)
     วัดฐานจริง: four_m_logs **1,139 แถว** และเรียง work_date desc ⇒ **ใบเก่าสุดตกไปก่อน**
     ซึ่งเป็นตัวที่ deep-link จาก /dept-dashboard และหน้าแรกตั้งใจพาไปหาพอดี
     (ลิงก์ส่ง ?tab=4&from=<90 วันก่อน> เพราะใบค้างจริงมักเก่า 60-80 วัน)
     `id` ปิดท้าย order — work_date/created_at ซ้ำกันได้ ถ้าไม่มีคีย์ unique แถวจะหลุด/ซ้ำระหว่างหน้า */
  const buildQ = () => {
    let q = supabase.from('four_m_logs')
      .select('id, work_date, line_name, category, description, created_at, status, sv_approved_by, sv_approved_at, approved_by, approved_at, reject_reason, requires_qa, change_subtype, created_by, request_image_url, qa_image_url')
      .gte('work_date', from).lte('work_date', to)
      .order('work_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id');
    if (line)         q = q.in('line_name', lineFamilyOf(line)); // เลือกไลน์ = เห็นทั้งครอบครัวไลน์ (หลัก↔ย่อย)
    if (statusFilter) q = q.eq('status', statusFilter);
    if (allowedLineNames) q = q.in('line_name', allowedLineNames.length ? allowedLineNames : ['__none__']);
    return q;
  };

  const loadReq = useRef(0);   // stale guard — เปลี่ยนตัวกรองเร็วๆ ผลเก่าห้ามทับ (กฎเขียน DB ข้อ 4)
  const load = async () => {
    /* 🔴 ยังไม่รู้ขอบเขต = **ยังไม่ยิงคิวรี** และคา loading ไว้ — ยิงไปก็ได้ 0 แถวแล้วจอโกหกว่าไม่มีใบ
       (effect มี allowedLineNames ใน deps ⇒ พอทะเบียนไลน์มาถึงจะวิ่งรอบใหม่เอง) */
    if (allowedLineNames === undefined) { setLoading(true); return; }
    const rid = ++loadReq.current;
    setLoading(true); setLoadErr(null);
    const { rows: data, error } = await fetchAllRowsRes(buildQ, 1000, 10000000);   // maxRows ใหญ่พอสำหรับ "ทั้งหมด"
    if (rid !== loadReq.current) return;
    if (error) { setLogs([]); setLoadErr(error); setLoading(false); return; }   // 🔴 ห้ามโชว์ครึ่งๆ เป็นยอดจริง
    setLogs(data || []);
    const eng = await loadFourMEngine((data || []).filter(l => ['pending', 'pending_qa'].includes(l.status)).map(l => l.id));
    if (rid !== loadReq.current) return;
    setEngine(eng);

    const allIds = [...new Set((data || []).flatMap(l => [l.sv_approved_by, l.approved_by].filter(Boolean)))];
    if (allIds.length) {
      const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', allIds);
      const map = {};
      (profiles || []).forEach(p => { map[p.id] = p.full_name || trI18n('ไม่ระบุ'); });
      setProfileMap(map);
    }
    setLoading(false);
  };

  /* 🔗 ใบที่เดินผ่าน e-Workflow: กดผ่าน RPC `four_m_wf_act` (engine เขียนผลกลับ four_m_logs ให้เอง · ปุ่มเดิมถูกบล็อกที่ DB) */
  const engineAct = async (log, action, comment, qaImageUrl) => {
    const er = fourMEngineRow(engine?.get(String(log.id)), myUid);
    if (!er.mine) { toast.error(trI18n("ใบนี้ไม่ได้มอบให้คุณ — โหลดใหม่")); load(); return false; }
    const { data, error } = await supabase.rpc('four_m_wf_act', {
      p_task: er.mine.id, p_action: action, p_comment: comment || null, p_expected_rev: er.rev, p_qa_image_url: qaImageUrl || null,
    });
    if (error) { toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message); load(); return false; }
    for (const n of data?.notify || []) {
      const users = (n.users || []).filter(Boolean);
      if (users.length) notifyEvent({ event: n.event, lines: [n.text], extra_user_ids: users.slice(0, 20), line_name: log.line_name,
        ref_table: 'four_m_logs', ref_id: log.id, link: `/report?tab=4&from=${log.work_date || ''}&focus=${log.id}` });
    }
    return true;
  };

  const handleApprove = async (log) => {
    const er = fourMEngineRow(engine?.get(String(log.id)), myUid);
    /* 🚫 กันอนุมัติใบตัวเอง — เช็คซ้ำตอนกดจริง (ไม่พึ่งแค่การซ่อนปุ่ม) */
    const selfBlock = fourMSelfBlock(log, myUid);
    if (selfBlock) { toast.error(selfBlock.text); return; }
    // QA step requires image confirmation — open modal instead
    if (log.status === 'pending_qa') {
      setQaApproveModal(log);
      setQaImageFile(null);
      setQaImagePreview(null);
      return;
    }

    /* 🔴 ถามยืนยันก่อนเขียน — การอนุมัติเป็น one-way (02/11 · ขยายกฎ MO มาทั้งระบบ)
       ทำไมที่นี่ด้วย: เขียน `sv_approved_by` = ชื่อคนกดไปอยู่บนใบ · มี compare-and-swap
       (`.eq('status', log.status)`) ⇒ **กดแล้วกดคืนเองไม่ได้** ต้องให้คนตีกลับ = ประวัติเปื้อน
       · แจ้งเตือนยิงออกทันทีที่สถานะเปลี่ยน ⇒ ถอนเงียบไม่ได้
       ⚠️ ขั้น QA (`pending_qa`) ไม่ต้องถามซ้ำ — มี modal ที่ต้องแนบรูป + กด submit อยู่แล้ว
          และ "ตีกลับ" ต้องพิมพ์เหตุผล = มีด่านโดยธรรมชาติ (ห้ามถามพร่ำเพรื่อ · UI §5.4) */
    if (er.engine) {
      if (!await confirmSign({
        what: trI18n("อนุมัติใบ 4M (หัวหน้างาน)"), docLabel: trI18n("ใบ 4M"),
        orderNo: [log.category, log.line_name, er.docNo].filter(Boolean).join(' · ') || log.id,
        actor: fullName, as: trI18n("หัวหน้างาน (SV) — ตามที่ e-Workflow มอบหมาย"),
        effect: log.requires_qa !== false ? trI18n("ส่งต่อให้ QA ตรวจ + แจ้งเตือนในแอปทันที") : trI18n("อนุมัติปิดเลย (ใบนี้ไม่ต้องผ่าน QA) + แจ้งเตือนในแอปทันที"),
      })) return;
      if (await engineAct(log, 'approve')) toast.success(log.requires_qa !== false ? trI18n("SV Approved → รอ QA") : trI18n("Approved เรียบร้อย"));
      load();
      return;
    }
    if (!await confirmSign({
      what: trI18n("อนุมัติใบ 4M (หัวหน้างาน)"),
      docLabel: trI18n("ใบ 4M"),
      orderNo: [log.category, log.line_name].filter(Boolean).join(' · ') || log.id,
      actor: fullName,
      as: trI18n("หัวหน้างาน (SV)"),
      effect: log.requires_qa !== false
        ? trI18n("ส่งต่อให้ QA ตรวจ + แจ้งเตือนออกทันที")
        : trI18n("อนุมัติปิดเลย (ใบนี้ไม่ต้องผ่าน QA) + แจ้งเตือนออกทันที"),
    })) return;

    const { data: { user } } = await supabase.auth.getUser();
    const now = new Date().toISOString();
    let update;
    let nextStatus;

    if (log.requires_qa !== false) {
      update = { status: 'pending_qa', sv_approved_by: user.id, sv_approved_at: now };
      nextStatus = 'pending_qa';
    } else {
      update = { status: 'approved', sv_approved_by: user.id, sv_approved_at: now, approved_by: user.id, approved_at: now, reject_reason: null };
      nextStatus = 'approved';
    }

    // guard สถานะเดิม — กัน SV สองคนกดพร้อมกันแล้วทับผลของกันเอง (0 แถว = มีคนจัดการไปแล้ว)
    const { data: updated, error } = await supabase.from('four_m_logs').update(update)
      .eq('id', log.id).eq('status', log.status).select('id');
    if (error) { toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message); return; }
    if (!updated?.length) { toast.info(trI18n("รายการนี้ถูกจัดการโดยผู้อื่นไปแล้ว — รีเฟรชข้อมูลใหม่")); load(); return; }
    toast.success(nextStatus === 'pending_qa' ? trI18n("SV Approved → รอ QA") : trI18n("Approved เรียบร้อย"));
    supabase.functions.invoke('send-notification', { body: { event: 'status_change', log: { ...log, ...update, status: nextStatus } } }).catch(() => {});
    load();
  };

  const handleQaApproveSubmit = async () => {
    setIsApprovingSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.id) { toast.error(trI18n("เซสชันหมดอายุ — กรุณา login ใหม่")); return; }
      const selfBlock = fourMSelfBlock(qaApproveModal, user.id);
      if (selfBlock) { toast.error(selfBlock.text); return; }

      let qa_image_url = null;
      if (qaImageFile) {
        let resized;
        try { resized = await resizeImage(qaImageFile); }
        catch (err) { toast.error(err?.message || trI18n("อ่านไฟล์รูปไม่สำเร็จ — ลองใช้ JPG/PNG")); return; }
        const path = `qa/${Date.now()}_${user.id}.jpg`;
        const { error: upErr } = await supabase.storage.from('four-m-images').upload(path, resized, uploadOpts({ upsert: false, contentType: 'image/jpeg' }));
        if (upErr) { toast.error((trI18n('อัปโหลดรูปไม่สำเร็จ') + ': ') + upErr.message); return; }
        qa_image_url = supabase.storage.from('four-m-images').getPublicUrl(path).data.publicUrl;
      }

      if (fourMEngineRow(engine?.get(String(qaApproveModal.id)), myUid).engine) {
        if (await engineAct(qaApproveModal, 'approve', null, qa_image_url)) {
          if (qa_image_url && qaApproveModal.qa_image_url?.includes('/four-m-images/')) {
            const oldPath = decodeURIComponent(qaApproveModal.qa_image_url.split('/four-m-images/')[1] || '').split('?')[0];
            if (oldPath) supabase.storage.from('four-m-images').remove([oldPath]).catch(() => {});
          }
          toast.success(trI18n("QA Approved เรียบร้อย"));
          setQaApproveModal(null); setQaImageFile(null); setQaImagePreview(null);
        } else if (qa_image_url) {
          /* RPC ล้ม = ใบไม่ได้ชี้รูปนี้ ⇒ ลบไฟล์ที่เพิ่งอัปทิ้ง (ไม่ทิ้งขยะใน storage) */
          const p = decodeURIComponent(qa_image_url.split('/four-m-images/')[1] || '').split('?')[0];
          if (p) supabase.storage.from('four-m-images').remove([p]).catch(() => {});
        }
        load();
        return;
      }
      const now = new Date().toISOString();
      const update = { status: 'approved', approved_by: user.id, approved_at: now, reject_reason: null, ...(qa_image_url ? { qa_image_url } : {}) };
      const { data: updated, error } = await supabase.from('four_m_logs').update(update)
        .eq('id', qaApproveModal.id).eq('status', 'pending_qa').select('id');
      if (error) { toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message); return; }
      if (!updated?.length) { toast.info(trI18n("รายการนี้ถูกจัดการโดยผู้อื่นไปแล้ว — รีเฟรชข้อมูลใหม่")); setQaApproveModal(null); load(); return; }
      // แทนที่รูป QA เดิม (เช่นเคยอนุมัติแล้วถูก Reset) → ลบไฟล์เก่าหลัง DB update สำเร็จ (best-effort — กฎ storage)
      if (qa_image_url && qaApproveModal.qa_image_url?.includes('/four-m-images/')) {
        const oldPath = decodeURIComponent(qaApproveModal.qa_image_url.split('/four-m-images/')[1] || '').split('?')[0];
        if (oldPath) supabase.storage.from('four-m-images').remove([oldPath]).catch(() => {});
      }
      toast.success(trI18n("QA Approved เรียบร้อย"));
      supabase.functions.invoke('send-notification', { body: { event: 'status_change', log: { ...qaApproveModal, ...update, status: 'approved' } } }).catch(() => {});
      setQaApproveModal(null); setQaImageFile(null); setQaImagePreview(null);
      load();
    } finally {
      setIsApprovingSaving(false);
    }
  };

  const handleReject = async () => {
    if (!rejectReason.trim()) { toast.error(trI18n("กรุณาระบุเหตุผล")); return; }
    const { data: { user } } = await supabase.auth.getUser();
    const log = logs.find(l => l.id === rejectModal);
    if (log && fourMEngineRow(engine?.get(String(log.id)), myUid).engine) {
      if (await engineAct(log, 'reject', rejectReason.trim())) { toast.success(trI18n("Rejected แล้ว")); setRejectModal(null); setRejectReason(''); }
      load();
      return;
    }
    let q = supabase.from('four_m_logs').update({
      status: 'rejected', approved_by: user.id, approved_at: new Date().toISOString(), reject_reason: rejectReason.trim(),
    }).eq('id', rejectModal);
    // guard สถานะเดิม — reject ได้เฉพาะรายการที่ยังรออนุมัติ (กัน race ทับผล approve ของคนอื่น)
    if (log) q = q.in('status', ['pending', 'pending_qa']);
    const { data: updated, error } = await q.select('id');
    if (error) { toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message); return; }
    if (!updated?.length) { toast.info(trI18n("รายการนี้ถูกจัดการโดยผู้อื่นไปแล้ว — รีเฟรชข้อมูลใหม่")); setRejectModal(null); setRejectReason(''); load(); return; }
    toast.success(trI18n("Rejected แล้ว"));
    if (log) supabase.functions.invoke('send-notification', { body: { event: 'status_change', log: { ...log, status: 'rejected', reject_reason: rejectReason.trim() } } }).catch(() => {});
    setRejectModal(null); setRejectReason('');
    load();
  };


  // ── ใบ "Changing Point Control Record" (FM-PD2-037) — ดูบนจอ + Export ใช้ HTML ชุดเดียว (`lib/changePointSheet.js`) ──
  /* โหลดข้อมูลของใบ 1 ไลน์ × 1 เดือน → คืน HTML ของใบ (ไม่รวม <html>) หรือโยน error ให้ผู้เรียกบอกบนจอ
     ใบที่นับ = ทุกสถานะยกเว้น rejected · "-" = ไลน์ไม่ได้เปิดกะ (production_sessions DR) · อ่านกะไม่ได้ = "?" */
  const loadChangePointSheetHtml = async (lineName, month) => {
    const [yStr, mStr] = month.split('-');
    const daysInMonth = new Date(Date.UTC(Number(yStr), Number(mStr), 0)).getUTCDate();
    const monthStart = `${month}-01`;
    const monthEnd   = `${month}-${String(daysInMonth).padStart(2, '0')}`;
    const family = lineFamilyOf(lineName);

    const [logsRes, runs, dfCpc, revisionRows, logoDataUrl, cal] = await Promise.all([
      supabase.from('four_m_logs')
        .select('id, work_date, line_name, category, description, status, created_at, created_by, sv_approved_by, approved_by')
        .in('line_name', family).neq('status', 'rejected')
        .gte('work_date', monthStart).lte('work_date', monthEnd)
        .order('work_date').order('created_at').order('id')
        /* cap-ok: four_m_logs ต่อไลน์ต่อเดือน ≈ หลักร้อย (ทั้งโรงงาน ~1,000/เดือน วัด 05/11) */
        .limit(5000),
      loadRunDays({ lineNames: family, from: monthStart, to: monthEnd }),
      getDocForm('changing_point', {}),
      getDocFormRevisions('changing_point'),
      formLogo('changing_point'),
      loadCompanyCalendar(),   // วันหยุดตามปฏิทินบริษัท = ทาเทา (ไม่ใช่ ส-อา ตายตัว · คำสั่ง user 05/11)
    ]);
    if (logsRes.error) throw new Error(`อ่านใบ 4M ไม่สำเร็จ: ${logsRes.error.message}`);
    const monthLogs = logsRes.data || [];

    const sheet = buildChangePointSheet({
      month, logs: monthLogs, today,
      isWorkingDay: (date) => isWorkingDayFrom(cal, date),
      ranOn: (date, shift) => ranOn(runs, date, shift),   // null = ไม่รู้ ⇒ "?" ห้ามเป็น "-"
    });

    // ชื่อคน (ผู้เปลี่ยนแปลง / หัวหน้างาน / QA / ผู้ออกเอกสาร) — อ่านไม่ได้ = ช่องว่าง ใบยังออกได้
    const ids = [...new Set(monthLogs.flatMap(l => [l.created_by, l.sv_approved_by, l.approved_by]).concat(dfCpc.issued_by).filter(Boolean))];
    const names = {};
    let issuedSigUrl = null;
    if (ids.length) {
      const pr = await fetchByIds(ids, c => supabase.from('profiles').select('id, full_name, signature_url').in('id', c));
      (pr.rows || []).forEach(p => { names[p.id] = p.full_name || ''; if (p.id === dfCpc.issued_by) issuedSigUrl = p.signature_url; });
    }
    const issuedSig = issuedSigUrl ? await urlToDataUrl(issuedSigUrl) : null;

    return changePointSheetHtml(sheet, {
      line: lineName,
      section: lines.find(li => li.name === lineName)?.section || '',
      logoDataUrl,
      docNo: dfCpc.form_code || '', revision: dfCpc.rev ?? '',
      effectiveDate: dfCpc.effective_date ? fmtDate(dfCpc.effective_date) : '',
      legend: dfCpc.legend || '',
      revisions: revisionRows || [],
      issuedName: dfCpc.issued_by ? names[dfCpc.issued_by] : '',
      issuedSig, names, fmtDate,
    });
  };

  // ใบบนจอ — โหลดเมื่ออยู่โหมด "ใบ" + มีไลน์ + มีเดือน (guard กันคำตอบเก่ามาทับ)
  useEffect(() => {
    if (fourMView !== 'sheet' || !line || !cpcMonth || !linesLoaded) return;
    let alive = true;
    setCpcSheet({ key: `${line}|${cpcMonth}`, html: '', loading: true, error: '' });
    loadChangePointSheetHtml(line, cpcMonth)
      .then(html => { if (alive) setCpcSheet({ key: `${line}|${cpcMonth}`, html, loading: false, error: '' }); })
      .catch(e => { if (alive) setCpcSheet({ key: `${line}|${cpcMonth}`, html: '', loading: false, error: e?.message || String(e) }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fourMView, line, cpcMonth, linesLoaded]);

  const handleExportChangePointPdf = async () => {
    // 🔴 เดิมปุ่มถูก disable เงียบๆ ตอนยังไม่เลือกไลน์ ⇒ คนกดไม่ไปแล้วไม่รู้ว่าต้องเลือกอะไร (feedback หน้างาน 05/11)
    if (!line) {
      toast.error(trI18n("ใบ Changing Point ออกได้ทีละ 1 ไลน์ — เลือกไลน์ก่อน"));
      setFourMView('sheet');   // พาไปหน้าที่มีปุ่มเลือกไลน์ให้กด
      return;
    }
    if (!cpcMonth) { toast.error(trI18n("เลือกเดือนก่อน")); return; }
    setCpcExporting(true);
    try {
      const html = cpcSheet.key === `${line}|${cpcMonth}` && cpcSheet.html
        ? cpcSheet.html
        : await loadChangePointSheetHtml(line, cpcMonth);
      const w = window.open('', '_blank');
      if (!w) { toast.error(trI18n("เบราว์เซอร์บล็อกหน้าต่างพิมพ์ — อนุญาต pop-up แล้วกดใหม่")); return; }
      w.document.write(changePointPrintDoc(html));
      w.document.close();
    } catch (e) {
      toast.error(`${trI18n("ออกใบไม่สำเร็จ")}: ${e?.message || e}`);
    } finally {
      setCpcExporting(false);
    }
  };

  /* 🕳️ 14/12 ตัวกรองฝั่งจอ = ลิสต์ชุดเดียว ใช้ทั้งกรองจริงและอธิบายจอว่าง (`blameEmpty` · UI §6.55)
     (ไลน์/สถานะ/ขอบเขตสิทธิ์ กรองที่คิวรีแล้ว ⇒ นับ "ซ่อนกี่ใบ" ไม่ได้ — ไม่อยู่ในลิสต์นี้)
     ส่วนงาน: cross-reference line_name กับทะเบียนไลน์เพื่อหา section */
  const fourMScopeFilters = useMemo(() => {
    const unitSet = new Set(fourMUnit.lines);
    const secLines = new Set(lines.filter(l => l.section === fourMSection).map(l => l.name));
    return [
      { key: 'unit', label: 'แผนก', value: fourMUnit.name, on: !!fourMUnit.name, test: l => unitSet.has(l.line_name) },
      { key: 'section', label: 'ส่วนงาน', value: fourMSection, on: !fourMUnit.name && !!fourMSection, test: l => secLines.has(l.line_name) },
    ];
  }, [fourMSection, fourMUnit, lines]);
  const fourMCatFilter = useMemo(() => ({ key: 'cat', label: 'หมวด', value: cat, on: !!cat, test: l => l.category === cat }), [cat]);
  const scopeLogs = useMemo(() => {
    const on = fourMScopeFilters.filter(f => f.on);
    return logs.filter(l => on.every(f => f.test(l)));
  }, [logs, fourMScopeFilters]);
  /* ตาราง/CSV/ตัวนับรอดำเนินการ = หลังกรองหมวด · การ์ดรายหมวด = ก่อนกรองหมวด (ตัวกรองอื่นครบเหมือนกัน) */
  const fourMFilteredLogs = useMemo(() => (fourMCatFilter.on ? scopeLogs.filter(fourMCatFilter.test) : scopeLogs), [scopeLogs, fourMCatFilter]);
  const emptyKind = emptyKindOf({ loading, error: loadErr, total: logs.length, shown: fourMFilteredLogs.length });
  const emptyWhy = useMemo(() => (emptyKind === 'filtered' ? blameEmpty(logs, [...fourMScopeFilters, fourMCatFilter]) : null),
    [emptyKind, logs, fourMScopeFilters, fourMCatFilter]);
  const clearFourMFilter = (key) => {
    if (key === 'cat') { setCat(''); return; }
    setFourMSection(''); setFourMUnit({ name: '', lines: [] }); setLine(''); pageScope.clear();
  };

  const kpi = Object.fromEntries(Object.keys(CAT_META).map(k => [k, scopeLogs.filter(l => l.category === k).length]));
  const actionableCount = fourMFilteredLogs.filter(l => ['pending','pending_qa'].includes(l.status)).length;

  // ── deep-link: เลื่อนไปหาใบที่ถูกเน้น (ครั้งเดียวหลังโหลดเสร็จ) ─────────────────────────
  const focusRow = focus ? fourMFilteredLogs.find(l => l.id === focus) : null;
  const focusRowRef = useRef(null);
  const focusScrolledRef = useRef(false);
  useEffect(() => {
    if (!focus || loading || focusScrolledRef.current || !focusRowRef.current) return;
    focusRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    focusScrolledRef.current = true;
  }, [focus, loading, focusRow]);

  return (
    <div>
      {/* Reject modal */}
      {rejectModal && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: 'var(--card)', borderRadius: 'var(--r-lg)', padding: '24px 24px 20px', width: 'min(420px,94vw)', boxShadow: 'var(--shadow-lg)' }}>
            <h3 style={{ margin: '0 0 14px', color: 'var(--red)', fontFamily: 'var(--font-display)' }}>{trI18n('❌ ระบุเหตุผลที่ Reject')}</h3>
            <textarea value={rejectReason} onChange={e => setRejectReason(e.target.value)}
              placeholder={trI18n('เหตุผลที่ไม่อนุมัติ...')} rows={3}
              style={{ width: '100%', borderRadius: 'var(--ctl-r)', padding: '8px 10px', fontSize: 13, resize: 'vertical', boxSizing: 'border-box' }} />
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button onClick={handleReject}
                style={{ flex: 2, padding: 11, background: 'var(--red)', color: '#fff', border: 'none', borderRadius: 'var(--r-md)', fontWeight: 700, cursor: 'pointer' }}>
                {trI18n('ยืนยัน Reject')}
              </button>
              <button onClick={() => { setRejectModal(null); setRejectReason(''); }}
                style={{ flex: 1, padding: 11, background: 'var(--bg3-surf)', color: 'var(--text2)', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', cursor: 'pointer' }}>
                {trI18n('ยกเลิก')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QA Approve Modal */}
      {qaApproveModal && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: 'var(--card)', borderRadius: 'var(--r-lg)', padding: '24px 24px 20px', width: 'min(460px,94vw)', boxShadow: 'var(--shadow-lg)' }}>
            <h3 style={{ margin: '0 0 4px', color: 'var(--blue)', fontFamily: 'var(--font-display)' }}>{trI18n('QA ยืนยันคุณภาพงาน')}</h3>
            <p style={{ margin: '0 0 14px', color: 'var(--muted)', fontSize: 13 }}>
              {qaApproveModal.line_name} · {qaApproveModal.category} · {qaApproveModal.description}
            </p>
            {/* Request image preview */}
            {qaApproveModal.request_image_url && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{trI18n('รูปจากผู้แจ้ง')}</div>
                <img src={qaApproveModal.request_image_url} style={{ maxHeight: 130, maxWidth: '100%', borderRadius: 8, objectFit: 'contain', border: '1px solid var(--border2)', cursor: 'pointer' }}
                  onClick={() => setImageViewModal({ url: qaApproveModal.request_image_url, title: trI18n('รูปจากผู้แจ้ง') })} />
              </div>
            )}
            <div style={{ fontSize: 12, color: 'var(--blue)', fontWeight: 600, marginBottom: 6 }}>{trI18n('แนบรูปยืนยันคุณภาพ')} <span style={{ color: 'var(--muted)' }}>{trI18n('(ไม่บังคับ)')}</span></div>
            <div style={{ border: `2px dashed ${qaImageFile ? 'var(--blue)' : 'var(--border2)'}`, borderRadius: 'var(--r-md)', padding: '10px 12px', background: qaImageFile ? 'var(--blue-dim)' : 'var(--bg2)', cursor: 'pointer', textAlign: 'center' }}
              onClick={() => document.getElementById('qa-img-input').click()}>
              <input id="qa-img-input" type="file" accept="image/*" style={{ display: 'none' }}
                onChange={async e => {
                  const f = e.target.files?.[0];
                  e.target.value = '';   // เลือกไฟล์เดิมซ้ำต้องยิง change อีกครั้ง (หลังแนบล้มแล้วลองรูปเดิม)
                  const img = await acceptImageFile(f);   // ด่านรับรูปจุดเดียว (HEIC → JPEG · ไม่ใช่รูป = toast)
                  if (!img) return;
                  setQaCropFile(img);   // 🖼️ 08/12 — จัดกรอบ 16:9 ก่อน (มาตรฐานรูปหลักฐาน · คนเลือกส่วนที่ต้องการเอง)
                }} />
              {qaImagePreview
                ? <img src={qaImagePreview} style={{ maxHeight: 140, maxWidth: '100%', borderRadius: 6, objectFit: 'contain' }} />
                : <div style={{ color: 'var(--muted)', fontSize: 13 }}>{trI18n('แตะเพื่อเลือกรูปยืนยัน')}</div>}
            </div>
            {qaCropFile && (
              <ImageCropModal file={qaCropFile} {...cropStd('evidence')} allowGif={false}
                title={trI18n('จัดรูปยืนยันคุณภาพให้อยู่ในกรอบ 16:9')}
                onCancel={() => setQaCropFile(null)}
                onConfirm={(cropped) => {
                  setQaCropFile(null);
                  setQaImageFile(cropped);
                  const reader = new FileReader();
                  reader.onload = ev => setQaImagePreview(ev.target.result);
                  reader.readAsDataURL(cropped);
                }} />
            )}
            {qaImageFile && (
              <button type="button" onClick={() => { setQaImageFile(null); setQaImagePreview(null); }}
                style={{ marginTop: 4, fontSize: 11, color: 'var(--red)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                {trI18n('ลบรูป')}
              </button>
            )}
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button onClick={handleQaApproveSubmit} disabled={isApprovingSaving}
                style={{ flex: 2, padding: 11, background: 'var(--blue)', color: '#fff', border: 'none', borderRadius: 'var(--r-md)', fontWeight: 700, cursor: isApprovingSaving ? 'not-allowed' : 'pointer', opacity: isApprovingSaving ? 0.6 : 1 }}>
                {isApprovingSaving ? trI18n('กำลังบันทึก...') : 'QA Approve'}
              </button>
              <button onClick={() => { setQaApproveModal(null); setQaImageFile(null); setQaImagePreview(null); }} disabled={isApprovingSaving}
                style={{ flex: 1, padding: 11, background: 'var(--bg3-surf)', color: 'var(--text2)', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', cursor: 'pointer' }}>
                {trI18n('ยกเลิก')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🔍 ฉากดูรูปขยาย = ของกลาง `components/ImageLightbox.jsx` (16/11)
          เดิมหน้านี้วาดโมดัลดูรูปเอง — ของดีแต่อยู่หน้าเดียว หน้าอื่นก๊อปไม่ได้
          ⇒ ยุบมาใช้ตัวกลาง (Esc ปิด · แตะฉากหลังปิด · ปุ่มปิด 44px มาให้ในตัว) */}
      {imageViewModal && (
        <ImageLightbox items={[{ url: imageViewModal.url, title: imageViewModal.title }]}
          onClose={() => setImageViewModal(null)} />
      )}

      <TimeRangeBar
        scale={tr.scale} from={from} to={to} today={tr.today} scales={null}
        onFrom={tr.setFrom} onTo={tr.setTo} onView={tr.setView} style={{ marginBottom: 14 }}
      >
        {/* UI-STANDARD 2026-09-24 — ตัวกรองเป็น children ของแถบเวลา (แถบเดียว) · ช่องเดือน = พารามิเตอร์ของปุ่ม export อยู่หลัง spacer (§3.5) */}
        {(() => {
          const scopedLines = allowedLineNames ? lines.filter(l => allowedLineNames.includes(l.name)) : lines;
          const fourMSections = allowedLineNames
            ? sortLike(scopedLines.map(l => l.section), orgSectionList)
            : (orgSectionList.length ? orgSectionList : sortLike(lines.map(l => l.section), orgSectionList));
          return (<>
            {/* ขอบเขต = ช่องเดียว ส่วนงาน → กลุ่มไลน์ → ไลน์ (<LineScopeSelect> · 2026-10-02) — เลือกไลน์ = กรองตามไลน์อย่างเดียวเหมือนเดิม (ส่วนงานว่าง) */}
            {/* + แผนก (org department) อยู่ในต้นไม้เดียวกัน (02/10 · user: "ให้เลือกระดับแผนกได้") — เดิมเป็นช่องแยกถัดไป */}
            <LineScopeSelect lines={scopedLines} sections={fourMSections} section={fourMSection} line={line} unit={fourMUnit.name} pickDept onUnitLines={ul => setFourMUnit(u => fillUnitLines(u, ul))}
              onChange={(sec, ln, info) => { const { unit, lines: ul } = info; setFourMSection(ln || unit ? '' : sec); setLine(ln); setFourMUnit({ name: unit || '', lines: unit ? ul : [] });
                pageScope.set(sec, lineNameOf(scopedLines, ln), info); }} />
          </>);
        })()}
        <select value={cat} onChange={e => setCat(e.target.value)}>
          <option value="">{trI18n(ALL.type)}</option>
          {Object.keys(CAT_META).map(k => <option key={k} value={k}>{trI18n(k)}</option>)}
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">{trI18n(ALL.status)}</option>
          {/* วาดจาก STATUS_META ตัวเดียว — เดิม hardcode ป้ายซ้ำ ⇒ เพิ่มสถานะแล้วลืมแก้ที่นี่ */}
          {Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{trI18n(v.label)}</option>)}
        </select>
        {actionableCount > 0 && (
          <span style={{ fontSize: 11, fontWeight: 700, background: 'var(--amber-dim)', color: 'var(--amber)', border: '1px solid var(--amber-line)', borderRadius: 'var(--r-md)', padding: '3px 8px' }}>
            ⏳ {trI18n("รอดำเนินการ")} {actionableCount} {trI18n("รายการ")}
          </span>
        )}
        <span className="spacer" />
        <CsvBtn onClick={() => downloadCSV(
          'csv_4m_changes',
          `4m_changes_${from}_${to}.csv`,
          ['วันที่', 'ประเภทวัน', trI18n("ไลน์"), 'ประเภท', 'ประเภทย่อย', 'รายละเอียด', 'สถานะ', 'เวลาสร้าง'],
          // export ชุดเดียวกับตารางบนจอ (ผ่าน filter ส่วนงาน) — เดิมใช้ logs ดิบ CSV ไม่ตรงจอ
          fourMFilteredLogs.map(l => [l.work_date, trI18n(DAY_TYPE_META[getDayType(l.work_date)]?.label) || '', l.line_name, l.category, l.change_subtype || '', l.description, l.status, l.created_at ? fmtDateTime(l.created_at) : ''])
        )} />
        <span className="sep" />
        {/* 📅 สลับ "รายการใบ" ↔ "ใบ Changing Point" (แบบกระดาษ FM-PD2-037) — ดูบนจอได้ ไม่ต้องกด Export (05/11) */}
        <Segmented value={fourMView} onChange={setFourMView} label={trI18n('มุมมอง')}
          options={[{ value: 'table', label: trI18n("ตาราง") }, { value: 'sheet', label: trI18n("ใบ Changing Point") }]} />
        <span className="filter-label">{trI18n('เดือนของใบ')}</span>
        {cpcMonths.length > 1
          ? <select value={cpcMonth} onChange={e => setCpcPick(e.target.value)}>
              {cpcMonths.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          : <span className="filter-label" style={{ fontWeight: 700 }}>{cpcMonth || '—'}</span>}
        {fourMView === 'sheet' && cpcPartial && (
          <span style={{ fontSize: 11, color: 'var(--amber)' }}>{trI18n('ใบนี้เป็นแบบฟอร์มรายเดือน — แสดงทั้งเดือน แม้ช่วงที่เลือกไม่เต็มเดือน')}</span>
        )}
        {canExport && (
          <button onClick={handleExportChangePointPdf} disabled={cpcExporting}
            title={!line ? trI18n('ใบนี้ออกทีละ 1 ไลน์ — เลือกไลน์ในช่องขอบเขตก่อน') : trI18n('Export ใบบันทึกการเปลี่ยนแปลง (Changing Point Control Record)')}
            style={{ padding: '6px 14px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer',
              background: 'var(--amber-dim)', color: '#ca8a04', border: '1px solid var(--amber-line)',
              opacity: cpcExporting ? 0.5 : 1 }}>
            {cpcExporting ? trI18n('กำลังสร้าง...') : 'Export Changing Point'}
          </button>
        )}
        {!line && <span style={{ fontSize: 11, color: '#d97706' }}>{trI18n('ใบ Changing Point ต้องเลือก 1 ไลน์')}</span>}
        {canManageDoc && (
          <button onClick={() => setShowDocPanel(v => !v)} style={{
            position: 'relative',
            padding: '6px 14px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer',
            background: showDocPanel ? 'var(--amber-dim)' : 'var(--amber-dim)', color: 'var(--amber)', border: '1px solid var(--amber-line)',
          }}>{trI18n('จัดการเอกสาร')}<ToggleDot on={showDocPanel} /></button>
        )}
      </TimeRangeBar>

      {/* การ์ดนับตามหมวด 4M (กดเพื่อกรองได้) = เนื้อหา ⇒ อยู่ใต้แถบกรอง (UI-STANDARD §2.1) · โหมดใบ = ซ่อน (นับตามช่วงวันที่ ไม่ใช่เดือนของใบ) */}
      {fourMView === 'table' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 10, marginBottom: 16 }}>
        {Object.entries(CAT_META).map(([k, m]) => (
          <div key={k} onClick={() => setCat(c => c === k ? '' : k)} style={{
            background: cat === k ? m.bg : 'var(--card)', border: `1px solid ${cat === k ? m.color : 'var(--border)'}`,
            borderRadius: 'var(--r-md)', padding: '12px 14px', cursor: 'pointer', transition: 'all 0.15s'
          }}>
            <div style={{ fontSize: 20 }}>{m.icon}</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{trI18n(m.label)}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: m.color, fontFamily: 'var(--font-display)' }}>{loadErr ? '—' : (kpi[k] || 0)}</div>{/* 🕳️ อ่านไม่ได้ ห้ามโชว์ 0 */}
          </div>
        ))}
      </div>}

      {showDocPanel && canManageDoc && <DocumentControlPanel />}

      {fourMView === 'sheet' && (() => {
        /* 📅 ใบ Changing Point บนจอ — HTML ชุดเดียวกับใบที่ Export (`lib/changePointSheet.js`)
           ใบนี้ออกทีละ 1 ไลน์ ⇒ ยังไม่เลือกไลน์ = บอกตรงๆ + ให้กดเลือกไลน์ในขอบเขตได้ทันที (เดิมปุ่มเทาเฉยๆ) */
        if (!line) {
          const scopeNames = fourMUnit.name ? fourMUnit.lines
            : (allowedLineNames ? lines.filter(l => allowedLineNames.includes(l.name)) : lines)
                .filter(l => !fourMSection || l.section === fourMSection).map(l => l.name);
          const pickable = sortLineNames([...new Set(scopeNames)], lines);
          return (
            <div className="card" style={{ padding: 16, marginBottom: 16 }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>{trI18n('เลือก 1 ไลน์เพื่อดูใบ Changing Point')}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
                {trI18n("ใบนี้ออกทีละไลน์ (1 ใบ = 1 ไลน์ × 1 เดือน) — กดชื่อไลน์ด้านล่าง หรือเลือกในช่องขอบเขตบนแถบกรอง")}
              </div>
              {pickable.length ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {pickable.map(n => (
                    <button key={n} type="button" onClick={() => { setLine(n); setFourMSection(''); setFourMUnit({ name: '', lines: [] }); }}
                      style={{ padding: '6px 12px', borderRadius: 'var(--r-md)', fontSize: 12, cursor: 'pointer', background: 'var(--bg3-surf)', color: 'var(--text)', border: '1px solid var(--border2)' }}>
                      {n}
                    </button>
                  ))}
                </div>
              ) : <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ไม่มีไลน์ในขอบเขตที่เลือก')}</div>}
            </div>
          );
        }
        const fresh = cpcSheet.key === `${line}|${cpcMonth}`;
        if (!cpcMonth) return <div className="card" style={{ padding: 16, marginBottom: 16 }}>{trI18n('เลือกเดือนของใบก่อน')}</div>;
        if (!fresh || cpcSheet.loading) return <div className="card" style={{ padding: 16, marginBottom: 16, color: 'var(--muted)' }}>{trI18n('กำลังโหลดใบ Changing Point...')}</div>;
        if (cpcSheet.error) return (
          <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--r-md)', fontSize: 12.5, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.35)' }}>
            {trI18n("โหลดใบไม่สำเร็จ")} — {cpcSheet.error}
          </div>
        );
        return (
          <div style={{ overflowX: 'auto', background: '#fff', borderRadius: 'var(--r-md)', padding: 12, marginBottom: 16, border: '1px solid var(--border)' }}>
            <style>{CPC_CSS}</style>
            <div dangerouslySetInnerHTML={{ __html: cpcSheet.html }} />
          </div>
        );
      })()}

      {fourMView === 'table' && (<>

      {/* 🔴 รู้ขอบเขตแล้วแต่ไม่มีไลน์เลย = คิวรีถูกบีบเป็น 0 แถว — ต้องบอกว่าเป็นเรื่อง "ทะเบียนไลน์"
          ห้ามปล่อยให้ไปโผล่เป็น "ไม่พบใบที่เลือก" (คนละสาเหตุ คนละทางแก้) */}
      {allowedLineNames?.length === 0 && !loading && (
        <div style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 'var(--r-md)', fontSize: 12.5, color: 'var(--text)',
          background: 'var(--red-dim)', border: '1px solid var(--red-line)' }}>
          ⚠️ {trI18n("ยังจับคู่ไลน์ในขอบเขตของคุณไม่ได้เลย — รายการจึงว่างทั้งที่อาจมีใบค้างอยู่")}
          <div style={{ color: 'var(--muted)', marginTop: 2 }}>
            {trI18n("อ่านทะเบียนไลน์ไม่สำเร็จ หรือส่วนงานที่ตั้งไว้ยังไม่มีไลน์ในผังองค์กร — โหลดหน้าใหม่ ถ้ายังไม่หายให้แจ้ง")} admin
          </div>
        </div>
      )}

      {/* deep-link จากหน้าอื่น (เช่น Dashboard ส่วนงาน) — บอกเสมอว่าเน้นใบไหนอยู่ และถ้าหาไม่เจอห้ามเงียบ */}
      {focus && !loading && allowedLineNames?.length !== 0 && (
        focusRow ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12, padding: '8px 12px', borderRadius: 'var(--r-md)',
            background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', fontSize: 12.5, color: 'var(--text)' }}>
            <span>{trI18n('เน้นใบที่เลือกมา —')} <b>{focusRow.line_name || trI18n('ไม่ระบุไลน์')}</b> · {focusRow.category} · {fmtDate(focusRow.work_date)}</span>
            <button onClick={() => setFocus('')} style={{ padding: '3px 10px', borderRadius: 'var(--r-md)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', background: 'var(--bg3-surf)', color: 'var(--text2)', border: '1px solid var(--border2)' }}>
              {trI18n('ล้างการเน้น')}
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12, padding: '8px 12px', borderRadius: 'var(--r-md)',
            background: 'var(--red-dim)', border: '1px solid var(--red-line)', fontSize: 12.5, color: 'var(--text)' }}>
            <span>{trI18n('⚠️ ไม่พบใบที่เลือกในรายการนี้ — อาจถูกอนุมัติ/ปฏิเสธไปแล้ว หรืออยู่นอกช่วงวัน/ตัวกรอง หรือนอกขอบเขตส่วนงานของคุณ')}</span>
            <button onClick={() => { setStatusFilter(''); setCat(''); setLine(''); setFourMSection(''); }}
              style={{ padding: '3px 10px', borderRadius: 'var(--r-md)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', background: 'var(--amber-dim)', color: 'var(--amber)', border: '1px solid var(--amber-line)' }}>
              {trI18n('ล้างตัวกรอง')}
            </button>
            <button onClick={() => setFocus('')} style={{ padding: '3px 10px', borderRadius: 'var(--r-md)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', background: 'var(--bg3-surf)', color: 'var(--text2)', border: '1px solid var(--border2)' }}>
              {trI18n('ปิด')}
            </button>
          </div>
        )
      )}

      {emptyKind === 'loading' ? <EmptyState kind="loading" rows={6} /> : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table style={{ minWidth: 720 }}>
            <thead>
              <tr>
                <th>{trI18n('วันที่')}</th><th>{trI18n('ไลน์')}</th><th>{trI18n('ประเภท')}</th><th>{trI18n('รายละเอียด')}</th>
                <th style={{ textAlign: 'center' }}>{trI18n('สถานะ')}</th>
                <th style={{ textAlign: 'center', minWidth: 90 }}>{trI18n('ระดับ')}</th>
                <th style={{ textAlign: 'center', minWidth: 160 }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {emptyKind ? (
                <EmptyState row cols={7} kind={emptyKind} unit="ใบ"
                  noneText={(line || statusFilter) ? `ไม่พบใบ 4M ตามไลน์/สถานะที่เลือก ช่วง ${from} — ${to}` : `ไม่มีใบ 4M ช่วง ${from} — ${to}`}
                  error={loadErr} onRetry={load} blame={emptyWhy} onClearFilter={clearFourMFilter} />
              ) : fourMFilteredLogs.map(l => {
                const m  = CAT_META[l.category] || {};
                const sm = STATUS_META[l.status] || STATUS_META.pending;
                const svName  = l.sv_approved_by ? (profileMap[l.sv_approved_by] || '...') : null;
                const qaName  = l.approved_by    ? (profileMap[l.approved_by]    || '...') : null;
                const needsQA = l.requires_qa !== false;
                const isActionable = ['pending','pending_qa'].includes(l.status);
                /* 🔗 e-Workflow: ใครกดได้ = งานที่ engine มอบให้ (ไม่ใช่คีย์/ขอบเขตแบบเดิม) · อ่านใบงานไม่ได้ = ห้ามโชว์ปุ่ม */
                const er = isActionable && engine ? fourMEngineRow(engine.get(String(l.id)), myUid) : { engine: false };
                const engUnknown = isActionable && engine === null;
                const selfBlock = er.engine ? null : fourMSelfBlock(l, myUid);
                const userCanAct = !engUnknown && (er.engine ? !!er.mine : (canApproveLog(l) && !selfBlock));
                const isFocus = !!focus && l.id === focus;   // แถวที่ถูกเน้น (นิ่ง ไม่กระพริบ — ไม่ใช่ไฟ Andon)
                return (
                  <tr key={l.id} ref={isFocus ? focusRowRef : null} style={isFocus ? { background: 'var(--amber-dim)' } : undefined}>
                    <td style={{ fontWeight: 600, whiteSpace: 'nowrap', fontSize: 12, borderLeft: isFocus ? '3px solid var(--amber)' : undefined }}>{fmtDate(l.work_date)}</td>
                    <td style={{ fontSize: 12, color: 'var(--text2)' }}>{l.line_name}</td>
                    <td><span style={{ background: m.bg, color: m.color, borderRadius: 'var(--r-xs)', padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>{m.icon} {l.category}</span></td>
                    <td style={{ fontSize: 13 }}>
                      {l.description}
                      {l.change_subtype && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                        {{ replace: '🔄 Replace', change: '⚠️ Change', same_ok: '🟢 ไลน์เดิม/ผ่านเกณฑ์', cross_skill_ok: '🟡 ข้ามไลน์/skill OK', cross_needs_ojt: '🔴 ข้ามไลน์/ต้อง OJT' }[l.change_subtype] ?? l.change_subtype}
                      </div>}
                      {l.reject_reason && <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 3 }}>{trI18n('เหตุผล:')} {l.reject_reason}</div>}
                      <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                        {l.request_image_url && (
                          <button onClick={() => setImageViewModal({ url: l.request_image_url, title: trI18n('รูปจากผู้แจ้ง') })}
                            style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'var(--blue-dim)', color: 'var(--blue)', border: '1px solid var(--blue-line)', fontWeight: 600 }}>
                            {trI18n('รูปแจ้ง')}
                          </button>
                        )}
                        {l.qa_image_url && (
                          <button onClick={() => setImageViewModal({ url: l.qa_image_url, title: trI18n('รูป QA ยืนยัน') })}
                            style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'var(--green-dim)', color: 'var(--green)', border: '1px solid var(--green-line)', fontWeight: 600 }}>
                            {trI18n('รูป QA')}
                          </button>
                        )}
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <span style={{ background: sm.bg, color: sm.color, borderRadius: 'var(--r-xs)', padding: '2px 8px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{trI18n(sm.label)}</span>
                        {/* 🪜 ถึงขั้นไหน — กฎ fourMFlow() (utils/fourMFlow.js) · แบบย่อในแถวตาราง (UI §6.30) */}
                        {(() => { const f = fourMFlow(l); return <StepFlow compact steps={f.steps} unknown={!f.known} />; })()}
                        {svName && <span style={{ fontSize: 11, color: 'var(--muted)' }}>SV: {svName}</span>}
                        {qaName && <span style={{ fontSize: 11, color: 'var(--muted)' }}>QA: {qaName}</span>}
                        {l.approved_at && <span style={{ fontSize: 11, color: 'var(--muted)' }}>{new Date(l.approved_at).toLocaleDateString(dateLocale())}</span>}
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 'var(--r-xs)',
                        background: needsQA ? 'var(--red-dim)' : 'var(--green-dim)',
                        color: needsQA ? 'var(--red)' : 'var(--green)' }}>
                        {needsQA ? '🔴 QA' : '🟢 SV'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {isActionable ? (
                        userCanAct ? (
                          <div style={{ display: 'flex', gap: 5, justifyContent: 'center' }}>
                            <button onClick={() => handleApprove(l)}
                              style={{ padding: '4px 10px', borderRadius: 'var(--r-md)', fontSize: 11, fontWeight: 700, cursor: 'pointer', background: 'var(--green-dim)', color: 'var(--green)', border: '1px solid var(--green-line)' }}>
                              {l.status === 'pending_qa' ? 'QA Approve' : 'SV Approve'}
                            </button>
                            <button onClick={() => { setRejectModal(l.id); setRejectReason(''); }}
                              style={{ padding: '4px 10px', borderRadius: 'var(--r-md)', fontSize: 11, fontWeight: 700, cursor: 'pointer', background: 'var(--red-dim)', color: 'var(--red)', border: '1px solid var(--red-line)' }}>
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: 11, color: 'var(--muted)' }} title={selfBlock?.text || undefined}>
                            {l.status === 'pending_qa' ? trI18n("รอ QA") : needsQA ? trI18n("รอ SV → QA") : trI18n("รอหัวหน้า")}
                            {engUnknown && <><br /><span style={{ color: 'var(--amber)' }}>{trI18n("อ่านใบงาน e-Workflow ไม่ได้ — โหลดใหม่")}</span></>}
                            {er.engine && <><br /><span style={{ color: er.blocked ? 'var(--red)' : 'var(--text2)' }}>
                              {er.blocked ? `⛔ ${trI18n("หาผู้อนุมัติไม่ได้")} — ${er.blocked}` : `🔗 e-Workflow · ${trI18n("รอ")} ${er.waiting} ${trI18n("คน")}`}
                            </span></>}
                            {selfBlock && canApproveLog(l) && <><br /><span style={{ color: 'var(--amber)' }}>{selfBlock.code === 'own_log' ? trI18n("ใบของคุณ — ให้คนอื่นอนุมัติ") : trI18n("คุณเซ็น SV แล้ว — QA ต้องเป็นคนอื่น")}</span></>}
                          </span>
                        )
                      ) : (
                        can('four_m', 'reset', role) && (
                          <button onClick={async () => {
                            /* 🔐 ชั้น ③ (13/11): reset ใบของไลน์นอกขอบเขตไม่ได้ — คีย์ reset บอกแค่ "กดปุ่มเป็น" */
                            const wr = canWriteLine(wCtx, l.line_name, lines, { unknownTarget: 'block' });
                            if (!wr.ok) { toast.error(writeBlockText(wr, { what: `${trI18n("ใบ 4M ของไลน์")} ${l.line_name}` })); return; }
                            // Reset = status change → ต้องเคลียร์รูป QA เดิม (ลบไฟล์ด้วย) + แจ้ง Telegram + เช็ค error
                            const oldQaUrl = l.qa_image_url;
                            /* 🔴 นับแถว ไม่ใช่ดูแค่ error — RLS ปฏิเสธ UPDATE = 0 แถว ไม่มี error
                               ⇒ ใบยังชี้รูป QA เดิม แต่โค้ดข้างล่างลบไฟล์นั้นไปแล้ว = รูปเสียถาวร */
                            const res = await supabase.from('four_m_logs').update({
                              status: 'pending', sv_approved_by: null, sv_approved_at: null,
                              approved_by: null, approved_at: null, reject_reason: null, qa_image_url: null,
                            }).eq('id', l.id).select('id');
                            if (!checkWriteRows(res, trI18n("Reset ใบ 4M"))) return;
                            if (oldQaUrl?.includes('/four-m-images/')) {
                              const oldPath = decodeURIComponent(oldQaUrl.split('/four-m-images/')[1] || '').split('?')[0];
                              if (oldPath) supabase.storage.from('four-m-images').remove([oldPath]).catch(() => {});
                            }
                            notifyFourMTelegram({ event: 'status_change', log: { ...l, status: 'pending', reject_reason: null } });   // ส่วนงานที่ใช้ e-Workflow = DB แจ้งผู้อนุมัติในแอปเอง
                            toast.success(trI18n("Reset กลับเป็นรออนุมัติแล้ว"));
                            load();
                          }}
                            style={{ padding: '3px 8px', borderRadius: 5, fontSize: 11, cursor: 'pointer', background: 'var(--bg3-surf)', color: 'var(--muted)', border: '1px solid var(--border)' }}>
                            Reset
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </>)}
    </div>
  );
}

function DocumentControlPanel() {
  // ทะเบียนกลาง doc_forms/doc_form_revisions (ย้ายจาก document_controls เดิม 2026-07-30) —
  // แผงนี้เป็น shortcut ของแท็บ 4M · /doc-forms แก้ค่าชุดเดียวกันได้ (data ชี้ที่เดียวกัน)
  const DOC_KEY = 'changing_point';
  const [docNo, setDocNo] = useState('');
  const [revision, setRevision] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [legend, setLegend] = useState('');
  const [issuedBy, setIssuedBy] = useState('');
  const [profiles, setProfiles] = useState([]);
  const [revisions, setRevisions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [newRev, setNewRev] = useState({ record_date: '', rev: '', issued_date: '', description: '', responsible: '', approved_name: '' });
  // 📜 ชื่อที่เคยบันทึกใน doc_form_revisions (Main) — ผู้รับผิดชอบ/ผู้อนุมัติ rev เก่าที่ไม่มีใน profiles ยังเลือกซ้ำได้ (2026-09-07)
  const respHist = useColumnHistory(supabase, 'doc_form_revisions', 'responsible');
  const apprHist = useColumnHistory(supabase, 'doc_form_revisions', 'approved_name');

  const load = async () => {
    setLoading(true);
    const [{ data: doc }, { data: profs }, { data: revs }] = await Promise.all([
      supabase.from('doc_forms').select('form_code, rev, effective_date, legend, issued_by').eq('doc_key', DOC_KEY).maybeSingle(),
      supabase.from('profiles').select('id, full_name').order('full_name'),
      supabase.from('doc_form_revisions').select('id, seq, record_date, rev, issued_date, description, responsible, approved_name').eq('doc_key', DOC_KEY).order('seq'),
    ]);
    setDocNo(doc?.form_code || '');
    setRevision(doc?.rev || '');
    setEffectiveDate(doc?.effective_date || '');
    setLegend(doc?.legend || '');
    setIssuedBy(doc?.issued_by || '');
    setProfiles(profs || []);
    setRevisions(revs || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const saveDoc = async () => {
    setSaving(true);
    const patch = {
      form_code: docNo.trim() || null,
      rev: revision.trim() || null,
      effective_date: effectiveDate || null,
      legend: legend || null,
      issued_by: issuedBy || null,
      updated_at: new Date().toISOString(),
    };
    // 🏢 ระบบกรุ๊ป (E5): ทับใบเป็นของไซต์ผ่าน RPC (upsert onConflict doc_key = 42P10 บน INET) · ระบบเดิม = upsert เดิมเป๊ะ
    const { error } = await saveSiteConfig(supabase, 'doc_forms', DOC_KEY, patch,
      () => supabase.from('doc_forms').upsert({ doc_key: DOC_KEY, ...patch }, { onConflict: 'doc_key' }));
    setSaving(false);
    if (error) { toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message); return; }
    toast.success(trI18n("บันทึกข้อมูลเอกสารสำเร็จ"));
    load();
  };

  const addRevision = async () => {
    if (!newRev.rev.trim()) { toast.error(trI18n("กรุณาระบุ Rev")); return; }
    const { error } = await supabase.from('doc_form_revisions').insert([{
      doc_key: DOC_KEY, seq: Math.max(0, ...revisions.map(r => r.seq || 0)) + 1, // max+1 กัน seq ซ้ำหลังลบแถวกลาง
      record_date: newRev.record_date || null,
      rev: newRev.rev.trim(),
      issued_date: newRev.issued_date || null,
      description: newRev.description.trim() || null,
      responsible: newRev.responsible.trim() || null,
      approved_name: newRev.approved_name.trim() || null,
    }]);
    if (error) { toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message); return; }
    setNewRev({ record_date: '', rev: '', issued_date: '', description: '', responsible: '', approved_name: '' });
    load();
  };

  const removeRevision = async (r) => {
    if (!await askConfirm(`${trI18n("ลบ")} Rev "${r.rev}"?`)) return;
    checkWriteRows(await supabase.from('doc_form_revisions').delete().eq('id', r.id).select('id'), trI18n("ลบ revision"));
    load();
  };

  const inSt = { padding: '6px 8px', borderRadius: 6, fontSize: 12, width: '100%', boxSizing: 'border-box' };

  return (
    <div className="card" style={{ padding: 16, marginBottom: 14 }}>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10 }}>{trI18n('จัดการเอกสาร — Changing Point Control Record')}</div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 10 }}>
        <div>
          <label style={{ fontSize: 11, color: 'var(--muted)' }}>{trI18n('เลขฟอร์ม (doc_no)')}</label>
          <input value={docNo} onChange={e => setDocNo(e.target.value)} placeholder={trI18n('เช่น FM-PD-037')} style={inSt} />
        </div>
        <div>
          <label style={{ fontSize: 11, color: 'var(--muted)' }}>Revision</label>
          <input value={revision} onChange={e => setRevision(e.target.value)} placeholder={trI18n('เช่น 00')} style={inSt} />
        </div>
        <div>
          <label style={{ fontSize: 11, color: 'var(--muted)' }}>Effective Date</label>
          <input type="date" value={effectiveDate || ''} onChange={e => setEffectiveDate(e.target.value)} style={inSt} />
        </div>
        <div>
          <label style={{ fontSize: 11, color: 'var(--muted)' }}>{trI18n('ผู้ออกเอกสาร (Issued)')}</label>
          <SearchSelect value={issuedBy || ''} placeholder={trI18n('— เลือก (พิมพ์ค้นหาชื่อ) —')} inputStyle={inSt}
            options={profiles.map(p => ({ id: p.id, label: p.full_name }))} onChange={({ id }) => setIssuedBy(id)} />
        </div>
      </div>

      <div style={{ marginBottom: 10 }}>
        <label style={{ fontSize: 11, color: 'var(--muted)' }}>{trI18n('Legend (2 บรรทัด)')}</label>
        <textarea value={legend} onChange={e => setLegend(e.target.value)} rows={2} style={{ ...inSt, resize: 'vertical' }} />
      </div>

      <button onClick={saveDoc} disabled={saving} style={{
        padding: '7px 16px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer',
        background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', opacity: saving ? 0.6 : 1, marginBottom: 18,
      }}>{saving ? trI18n('กำลังบันทึก...') : trI18n('บันทึกข้อมูลเอกสาร')}</button>

      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>{trI18n('ประวัติการแก้ไขเอกสาร (Revision History)')}</div>
      <div style={{ overflowX: 'auto', marginBottom: 10 }}>
        <table style={{ minWidth: 720 }}>
          <thead>
            <tr>
              <th style={{ fontSize: 11 }}>#</th>
              <th style={{ fontSize: 11 }}>{trI18n('วันที่บันทึก')}</th>
              <th style={{ fontSize: 11 }}>Rev</th>
              <th style={{ fontSize: 11 }}>Issued date</th>
              <th style={{ fontSize: 11 }}>Description</th>
              <th style={{ fontSize: 11 }}>Responsible</th>
              <th style={{ fontSize: 11 }}>Approved</th>
              <th style={{ fontSize: 11 }}></th>
            </tr>
          </thead>
          <tbody>
            {revisions.map((r, i) => (
              <tr key={r.id}>
                <td style={{ fontSize: 12 }}>{r.seq ?? i + 1}</td>
                <td style={{ fontSize: 12 }}>{r.record_date || '—'}</td>
                <td style={{ fontSize: 12 }}>{r.rev}</td>
                <td style={{ fontSize: 12 }}>{r.issued_date || '—'}</td>
                <td style={{ fontSize: 12 }}>{r.description || '—'}</td>
                <td style={{ fontSize: 12 }}>{r.responsible || '—'}</td>
                <td style={{ fontSize: 12 }}>{r.approved_name || '—'}</td>
                <td>
                  <button onClick={() => removeRevision(r)} style={{ fontSize: 11, padding: '2px 6px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'transparent', border: '1px solid var(--red-line)', color: 'var(--red)' }}>{trI18n('ลบ')}</button>
                </td>
              </tr>
            ))}
            {!loading && revisions.length === 0 && (
              <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--muted)', padding: 14, fontSize: 12 }}>{trI18n('ยังไม่มีประวัติการแก้ไข')}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 6, alignItems: 'end' }}>
        <input type="date" value={newRev.record_date} onChange={e => setNewRev(v => ({ ...v, record_date: e.target.value }))} style={inSt} title={trI18n('วันที่บันทึก')} />
        <input value={newRev.rev} onChange={e => setNewRev(v => ({ ...v, rev: e.target.value }))} placeholder="Rev" style={inSt} />
        <input type="date" value={newRev.issued_date} onChange={e => setNewRev(v => ({ ...v, issued_date: e.target.value }))} style={inSt} title="Issued date" />
        <input value={newRev.description} onChange={e => setNewRev(v => ({ ...v, description: e.target.value }))} placeholder="Description" style={inSt} />
        {/* 2026-09-07 เลือกคนจาก profiles ผ่าน <PersonSelect> (doc_form_revisions เก็บชื่อ text — ไม่มีคอลัมน์ id) */}
        <PersonSelect value={newRev.responsible} history={respHist} placeholder="Responsible" inputStyle={{ fontSize: 12, padding: '6px 30px 6px 8px' }}
          onChange={({ name }) => setNewRev(v => ({ ...v, responsible: name }))} />
        <PersonSelect value={newRev.approved_name} history={apprHist} placeholder="Approved" inputStyle={{ fontSize: 12, padding: '6px 30px 6px 8px' }}
          onChange={({ name }) => setNewRev(v => ({ ...v, approved_name: name }))} />
        <BusyButton bare onClick={addRevision} style={{ padding: '6px 12px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none' }}>{trI18n('+ เพิ่ม')}</BusyButton>
      </div>
    </div>
  );
}
