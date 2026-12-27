/* 📋 แท็บ `HistoryTab` ของหน้า /daily-report (แยกจาก `src/pages/DailyReport.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · แท็บ Live + สลับแท็บอยู่ที่ DailyReport.jsx */
import { useContext, useMemo, useState, useCallback, useEffect } from 'react';
import { supabaseDR } from '../../supabaseClient';
import { UserContext } from '../../App';
import { fmtDate, fmtTime } from '../../utils/dateFormat';
import { toast } from '../../components/Toast';
import { buildProblemReport, PROBLEM_MIN_MINUTES, dtNeedsFix } from '../../lib/prodProblemReport';
import { loadProblemDocs, reprintProblemReport, docMatchesNow, issueProblemReport } from '../../lib/prodProblemDoc';
import { isSharedAccount, can } from '../../utils/permissions';
import { lineScope } from '../../utils/sectionScope';
import ProblemFixModal from '../../components/ProblemFixModal';
import { overlapMinutesWith, breakIntervalsIn, buildCtMap, shiftStartDate, dtCategoryOf, dtMinOutsideBreaks, strictOee, strictGap, STRICT_WARN_SHARE_PCT, matRawWindow, shiftFrameOf, clampWinToShift, producedTotalCount, defectQtyAll } from '../../utils/oee';
import ShiftGlyph from '../../components/ShiftGlyph';
import NoticeBar from '../../components/NoticeBar';         // แถบแจ้งบรรทัดเดียว (UI §6.35)
import FilterBar from '../../components/FilterBar';
import { ALL } from '../../utils/filterLabels';
import LineSelect from '../../components/LineSelect';
import useProductionLines, { loadLinesRes } from '../../utils/useProductionLines';
import MatLabel, { useMatIndex } from '../../components/MatLabel';
import { matInfo } from '../../utils/matLabel';
import ShiftDetailTimeline from '../../components/ShiftDetailTimeline';
import { dtBucketName } from '../../utils/downtimeCategory';
import useIsMobile from '../../utils/useIsMobile';
import { BREAK_POLICY_COLS } from '../../utils/oeeMasters';
import { checkWriteRows } from '../../utils/dbWrite';
import { voidBlockReason, cleanVoidReason, SESSION_VOID, voidBadge, isVoidSession } from '../../utils/sessionStatus';
import { tr, dateLocale } from '../../utils/i18n';
import { toneVar, toneDim } from '../../utils/statusTone';
import { askConfirm } from '../../utils/askConfirm';
import Modal from '../../components/Modal';
import { CAT_META, CHIP_N, cancelBtnStyle, fmtMin, saveBtnStyle, workDate } from './shared';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

/* ═══════════════════════════════════════════════════════════════
   HISTORY TAB
═══════════════════════════════════════════════════════════════ */
export function HistoryTab({ role }) {
  const { lineId: userLineId, sections: scopeSecs = [], fullName, scopeIdx } = useContext(UserContext);
  // คีย์เนื้อหาแทน array ใน deps ของตัวโหลด — เหตุผลเต็มดูที่ scopeKey ตัวแรกในไฟล์นี้
  const scopeKey = useMemo(() => [...scopeSecs].sort().join('|'), [scopeSecs]);
  const [sessions, setSessions]   = useState([]);
  const [loading, setLoading]     = useState(true);
  const [filter, setFilter]       = useState({ date: '', line_name: '' });
  const [lineNames, setLineNames] = useState([]);
  const allLines = useProductionLines();   // ทะเบียนไลน์ (ให้ dropdown มีลำดับชั้น)
  const [expanded, setExpanded]   = useState(null);
  const [dtMap, setDtMap]         = useState({});
  const [defectMap, setDefectMap] = useState({});
  const [orderMap, setOrderMap]   = useState({});
  const [deleting, setDeleting]   = useState(null);
  // โหลดล้ม ≠ "ไม่มีประวัติ" (กฎความซื่อสัตย์ของจอ · QC 05/10) — รายการกะ / รายละเอียดรายกะ แยกกัน
  const [loadErr, setLoadErr]     = useState(null);
  const [detailErr, setDetailErr] = useState({});   // { sessionId: message }
  const [ordersMinimized, setOrdersMinimized] = useState({});
  const [ctByMat, setCtByMat]     = useState({});  // mat_no → cycle_time_sec (สำหรับ %P รายชิ้น)
  /* 📝 ใบรายงานปัญหาการผลิต ของกะที่ปิดไปแล้ว (2026-09-25 · feedback Sup Assy2 "ไปกดดูย้อนหลังไม่ได้ หาที่ดูไม่เจอ")
     เดิมปุ่มนี้อยู่แท็บ Live ที่เดียว ซึ่ง query `.in('status',['open','pending_close'])`
     ⇒ **ปิดกะเมื่อไหร่ ใบนั้นออกใหม่ไม่ได้อีกเลยตลอดกาล** — หน้างานเลยต้องเซฟไฟล์เก็บเองทุกวัน
     (บั๊กคลาสเดียวกับ "ช่องตาย" ที่บันทึกไว้ 2026-08-28: ความสามารถมีอยู่ แต่ไม่มีทางเข้าถึง) */
  const [histSheet, setHistSheet] = useState(null);   // { session, title, busy }
  /* ใบที่ **เคยออกไปแล้ว** ของแต่ละกะ — { session_id: [row,…] }
     พิมพ์ซ้ำจาก snapshot ของใบนั้นเสมอ ไม่ใช่ generate ใหม่ (ใบเลขเดียวกันต้องเป็นเนื้อเดียวกัน) */
  const [probDocs, setProbDocs] = useState({});
  /* 🛠 ลงวิธีแก้ไข/ผลตรวจติดตาม **ย้อนหลัง** (2026-09-25 · user: "ถ้าจะปริ้นย้อนหลัง ก็ต้องดึงข้อมูลที่เคยลงไว้สิ")
     เดิม `ProblemFixModal` อยู่แท็บ Live ที่เดียว ⇒ ปิดกะแล้วลงวิธีแก้ไขไม่ได้อีกเลย
     ⇒ ใบรายงานปัญหาที่ออกย้อนหลังมีช่อง "วิธีแก้ไข/ผลตรวจติดตาม" ว่าง และไม่มีทางเติม
     (ใบพิมพ์มีบรรทัด "⚠ ยังไม่ได้ลงวิธีแก้ไขในระบบ N รายการ" อยู่แล้ว — แต่บอกแล้วทำอะไรไม่ได้) */
  const [histFix, setHistFix] = useState(null);      // { kind, row, title, sessionId }
  const [histBreaks, setHistBreaks] = useState([]); // break_policies — หักพักตามนโยบายจากช่วงวิ่งของพาร์ท
  const [focusRow, setFocusRow] = useState(null);   // 'dt-<id>' / 'df-<id>' — แถวที่กดมาจากไทม์ไลน์กะ
  const isMobile = useIsMobile();
  const matIndex = useMatIndex();

  const canDeleteSession = !isSharedAccount() && can('daily_report', 'delete_session', role);  // 🖥️ บัญชีกลางลบกะไม่ได้ (ดูคอมเมนต์ตัวแรกของไฟล์)

  // ── %P รายชิ้นในประวัติ — สูตรเดียวกับ modal ตรวจสอบคำขอปิดกะ (หัก DT + พักนโยบายจาก window) ──
  // breakIv: ช่วงพักในหน้าต่างเดียวกัน — นาที DT ที่ตกในช่วงพักถูกหักไปแล้วรอบหนึ่ง ห้ามหักซ้ำ (utils/oee §3.1)
  const histDtOverlapMin = (startMs, endMs, logs, breakIv = []) => {
    if (!startMs || !endMs || endMs <= startMs) return 0;
    return (logs || []).reduce((sum, d) => {
      if (!d.started_at) return sum;
      const ds = new Date(d.started_at).getTime();
      const de = d.ended_at ? new Date(d.ended_at).getTime() : (d.duration_min != null ? ds + d.duration_min * 60000 : null);
      if (de == null) return sum;
      const a = Math.max(ds, startMs), b = Math.min(de, endMs);
      if (!(b > a)) return sum;
      return sum + Math.max(0, (b - a) / 60000 - overlapMinutesWith(a, b, breakIv));
    }, 0);
  };
  // เวลาพักตามนโยบายในช่วงที่สนใจ — ใช้ util กลาง (src/utils/oee.js) ตัวเดียวกับตอนปิดกะ/OEE Analytics
  // เดิมสูตรนี้ไม่กรอง process_type (query ก็ไม่ได้ select มา) → นับพักเกินจริงในไลน์ที่มีนโยบายเฉพาะ process
  // ทำให้ %P รายชิ้น + OEE จริง ในแท็บประวัติ ไม่ตรงกับหน้าอื่น (รวมเป็นตัวเดียว 2026-08-05)
  /* 🔚 `shiftEndMs` = ปลายกะจริง — จำเป็นเพราะกรอบที่ส่งเข้ามาบ่อยครั้งคือ "ช่วงที่พาร์ทวิ่ง"
     ไม่ใช่ทั้งกะ ⇒ พักที่ผูกปลายกะ (5ส.) จะไปเกาะปลายช่วงของแต่ละพาร์ท = หักพักซ้ำ */
  /* 🏭 `lineName` = ข้อยกเว้นเวลาพักรายไลน์ (ทะเบียนกลาง · 20/10) — แท็บประวัติดูได้ทีละหลายไลน์
     ⇒ ต้องส่งไลน์ของ **กะแถวนั้น** ไม่ใช่ไลน์ที่เลือกอยู่บนจอ */
  const histBreakIv = (startMs, endMs, workDateStr, shift, processType = null, shiftEndMs = null, lineName = null) =>
    breakIntervalsIn({ policies: histBreaks, startMs, endMs, workDate: workDateStr, shift, processType, shiftEndMs, lineName });
  const histBreakOverlapMin = (startMs, endMs, workDateStr, shift, processType = null, shiftEndMs = null, lineName = null) =>
    histBreakIv(startMs, endMs, workDateStr, shift, processType, shiftEndMs, lineName).reduce((s2, [a, b]) => s2 + (b - a) / 60000, 0);

  /* ── OEE จริง ของกะ — นับ Downtime "ในแผน" เป็นการสูญเสียด้วย (กันการติ๊กในแผนเพื่อดัน OEE)
     ฐาน = เวลากะ − พักตามนโยบาย · ดู src/utils/oee.js · ยกมาจากบล็อกเดิมตรงตัว (redesign 10/12 ย้ายที่วางเท่านั้น)
     คืน brkIvS ด้วย — ไทม์ไลน์กะวาดช่วงพักชุดเดียวกับที่หักออกจากฐาน */
  const computeStrict = (s, dts) => {
    const shiftStartMs = s.start_time ? new Date(`${shiftStartDate(s.work_date, s.start_time.slice(0, 5), s.shift)}T${s.start_time.slice(0, 5)}:00`).getTime() : null;
    let shiftEndMs = s.end_time ? new Date(`${s.work_date}T${s.end_time.slice(0, 5)}:00`).getTime() : null;
    if (shiftStartMs && shiftEndMs && shiftEndMs <= shiftStartMs) shiftEndMs += 86400000;
    const brkIvS = shiftStartMs && shiftEndMs ? histBreakIv(shiftStartMs, shiftEndMs, s.work_date, s.shift, null, shiftEndMs, s.line_name) : [];
    const breakMin = brkIvS.reduce((a, [x, y]) => a + (y - x) / 60000, 0);
    // หยุดในแผนที่ทับช่วงพัก ถูกกันออกจากฐานไปแล้วรอบหนึ่ง — ห้ามหักซ้ำ (utils/oee §3.1)
    const plannedDtMin = dts.filter(d => dtCategoryOf(d) === 'planned')
      .reduce((a, d) => a + dtMinOutsideBreaks(d, brkIvS), 0);
    const st = strictOee({ shiftMin: s.shift_min, breakMin, plannedDtMin, a: s.oee_a, p: s.oee_p, q: s.oee_q });
    if (!st || st.oee == null) return null;
    const gap = strictGap(s.oee, st.oee);
    const warn = st.plannedSharePct >= STRICT_WARN_SHARE_PCT;
    return { st, gap, warn, breakMin, plannedDtMin, brkIvS };
  };

  /* ── แยกตามชิ้นงาน (Per-MAT.NO) — ยกมาจากบล็อกเดิมตรงตัว · เพิ่มแค่คืน winStart/winEnd/partNo ให้ไทม์ไลน์ */
  const computeMatRows = (s, orders, defects, dts) => {
    const matNos = Array.from(new Set(orders.map(o => o.mat_no).filter(Boolean)));
    return matNos.map(matNo => {
      const matOrders = orders.filter(o => o.mat_no === matNo);
      // ยอด "ผลิต" = confirmed เต็มเป้า + qty_actual ของ carry_over/cancelled — ให้ตรงกับ actual_qty
      // ที่หัว session เสมอ (qty_actual ตอนนี้ต้องกรอกเองทุกครั้ง ไม่มี auto-estimate แล้ว จึงเชื่อถือได้)
      const qty = matOrders.reduce((sum, o) => sum + (o.status === 'confirmed' ? (o.qty || 0) : (o.qty_actual || 0)), 0);
      const orderIds = new Set(matOrders.map(o => o.id));
      const ng = defects.filter(d => orderIds.has(d.prod_order_id)).reduce((sum, d) => sum + (d.qty_ng || 0) + (d.qty_suspect || 0), 0);
      const dt = dts.filter(d => d.mat_no === matNo).reduce((sum, d) => sum + (d.duration_min || 0), 0);
      // %P รายชิ้น (สูตรเดียวกับ modal ตรวจสอบคำขอปิดกะ): window ของพาร์ท − DT ทับซ้อน − พักนโยบาย
      const rawH = matRawWindow(matOrders);
      // 🔴 รัดช่วงของพาร์ทให้อยู่ในกะ — ใบที่ยืนยันย้อนหลังข้ามวันเคยทำ "ควรได้" พองเป็นพัน (utils/oee §7)
      const sFrame = shiftFrameOf(s);
      const { startMs: winStart, endMs: winEnd } = clampWinToShift(rawH.startMs, rawH.endMs, sFrame);
      const ctSec = ctByMat[matNo] || 0;
      let achievable = null, pPct = null, winLabel = null;
      if (winStart && winEnd && winEnd > winStart) {
        winLabel = `${fmtHm(winStart)}–${fmtHm(winEnd)}`;
        if (ctSec > 0) {
          // 🔚 กรอบคือช่วงที่พาร์ทวิ่ง — พักท้ายกะต้องยึด "ปลายกะ" ไม่ใช่ปลายช่วงของพาร์ท
          const brkIvP = histBreakIv(winStart, winEnd, s.work_date, s.shift, null, sFrame?.endMs ?? null, s.line_name);
          const runMin = Math.max(0, (winEnd - winStart) / 60000
            - histDtOverlapMin(winStart, winEnd, dts, brkIvP)
            - brkIvP.reduce((a2, [x, y]) => a2 + (y - x) / 60000, 0));
          achievable = Math.floor(runMin * 60 / ctSec);
          if (achievable > 0) pPct = Math.min(100, Math.round(qty / achievable * 100));
        }
      }
      const mi = matInfo(matNo, matIndex, { name: matOrders[0]?.part_name });
      const partNo = mi.lead === 'pno' ? mi.pNo : (mi.name || matNo);
      return { matNo, partName: matOrders[0]?.part_name, partNo, qty, ng, dt, winLabel, winStart, winEnd, achievable, pPct };
    }).sort((a, b) => b.qty - a.qty);
  };


  /* 🚫 ทำกะเป็นโมฆะ — ทางเลือกที่ไม่ทำลายประวัติ แทนการ `delete` (คำสั่ง user 08/10)
     ใช้กับ "กะที่เปิดผิดแล้วปิดทิ้ง" ซึ่งเดิมเหลือเป็นใบผีที่ถูกนับเป็นกะจริง 1 กะ + ลากแถบ 12 ชม.
     🔴 อ่านลูกจริงก่อนทุกครั้ง — "อ่านไม่ได้ ≠ ไม่มี" (บทเรียนปุ่มลบกะเปล่า) · ด่านจริงอยู่ที่
        trigger `trg_session_void_guard` ฝั่ง DB ซึ่งจะปฏิเสธถ้ามีข้อมูล */
  const handleVoidSession = async (s) => {
    const [o, d, f] = await Promise.all([
      supabaseDR.from('prod_orders').select('id').eq('session_id', s.id).limit(1),
      supabaseDR.from('downtime_logs').select('id').eq('session_id', s.id).limit(1),
      supabaseDR.from('defect_logs').select('id').eq('session_id', s.id).limit(1),
    ]);
    const block = voidBlockReason({
      session: s, orders: o.data || [], downtimes: d.data || [], defects: f.data || [],
      loadError: !!(o.error || d.error || f.error),
    });
    if (block) { toast.error(block); return; }
    const reason = cleanVoidReason(window.prompt(
      `${tr("ทำกะ")} ${s.line_name} ${s.shift === 'day' ? tr('กะเช้า') : tr('กะดึก')} ${fmtDate(s.work_date)} ${tr("เป็นโมฆะ")}\n`
      + (tr('ระบุเหตุผล (บังคับ — จะถูกเก็บไว้กับใบนี้') + '):'), 'เปิดกะผิด/ซ้ำ แล้วปิดทิ้ง'));
    if (!reason) { toast.info(tr("ยกเลิก — ใบโมฆะต้องมีเหตุผล")); return; }
    setDeleting(s.id);
    const r = checkWriteRows(await supabaseDR.from('production_sessions')
      .update({ status: SESSION_VOID, void_reason: reason, voided_by_name: fullName })
      .eq('id', s.id).eq('status', 'closed').select('id'), tr("ทำกะเป็นโมฆะ"));
    setDeleting(null);
    if (!r) return;
    toast.success(tr("ทำเป็นโมฆะเรียบร้อย — ใบนี้จะไม่ถูกนับเป็นกะจริงอีก"));
    setSessions(prev => prev.map(x => x.id === s.id
      ? { ...x, status: SESSION_VOID, void_reason: reason, voided_by_name: fullName } : x));
  };

  /* ⛔ ปุ่ม "ลบกะ" ถูกถอดออก 19/10 (QC audit ข้อ ③) — **อย่าเอากลับมา**
     ของเดิม `delete` ใบที่ปิดแล้ว แล้ว FK cascade ลบ `prod_orders` · `downtime_logs` ·
     `defect_logs` ของกะนั้นตามไปหมด = ยอดผลิต/ของเสีย/เวลาหยุดของวันนั้นหายถาวร กู้ไม่ได้
     และ OEE ย้อนหลังเปลี่ยนโดยไม่มีร่องรอยว่าใครลบ เพราะอะไร
     ⇒ กะเปล่าที่เปิดผิด = ปุ่ม 🚫 โมฆะ (เก็บแถว + บังคับเหตุผล + บันทึกชื่อคนทำ)
     ⇒ กะที่มีข้อมูลแล้ว = **ไม่มีทางลบ** ตัวเลขผิดต้องไปแก้ที่ใบผลิต/Downtime/ของเสียรายรายการ
        (trigger `trg_session_void_guard` ฝั่ง DB ก็ไม่ให้ทำโมฆะใบที่มีข้อมูลอยู่แล้ว) */

  const load = useCallback(async () => {
    setLoading(true);
    const lnRes = await loadLinesRes();
      /* 🔴 อ่านทะเบียนไลน์ไม่สำเร็จ = คงลิสต์เดิม ห้ามทับด้วย [] (30/10 · MO แจ้ง "ไม่มีให้เลือกไลน์") */
    const ln = lnRes?.error ? null : lnRes.data;
    const lm = {};
    (ln || []).forEach(l => { lm[l.name] = l; });
    const pcm = {};
    (ln || []).forEach(l => { if (l.parent_line_name) (pcm[l.parent_line_name] ||= []).push(l.name); });
    const normSection = (s) => (s || '').trim().toLowerCase();

    // ไลน์ที่ role นี้มีสิทธิ์เห็นประวัติ — leader/supervisor เห็นเฉพาะของตัวเอง เหมือน LiveTab
    /* 🔭 ของกลาง `lineScope()` (QC audit 09/11) — เดิม leader เห็นประวัติแค่ครอบครัวไลน์ตัวเอง
       แม้ profiles กำกับส่วนงานเพิ่มไว้ · `null` = ไม่จำกัด */
    const sc = lineScope({ role, lineId: userLineId, sections: scopeSecs, lines: ln || [], scopeIdx });
    const allowedLineNames = sc.unlimited ? null : sc.names;

    /* ใบโมฆะต้อง **เห็นในลิสต์** (ไม่ใช่หายไปเหมือนถูกลบ) — ติดป้าย 🚫 + ไม่เข้าชุดวิเคราะห์
       (ชุดวิเคราะห์/ส่งออกคือ `fetchData()` ซึ่งกรอง `status = 'closed'` อยู่แล้ว) */
    let q = supabaseDR.from('production_sessions')
      .select('*, dr_products(name)')
      .in('status', ['closed', SESSION_VOID])
      .order('work_date', { ascending: false })
      .limit(100);
    if (filter.date)      q = q.eq('work_date', filter.date);
    if (filter.line_name) q = q.eq('line_name', filter.line_name);
    if (allowedLineNames) q = q.in('line_name', allowedLineNames.length ? allowedLineNames : ['__none__']);
    const { data: ss, error: ssErr } = await q;
    if (ssErr) {
      // ห้ามขึ้น "ไม่พบข้อมูล" — คิวรีล่มคนละเรื่องกับไม่มีกะ
      console.warn('[history load]', ssErr.message);
      setLoadErr(ssErr.message);
      setLineNames(allowedLineNames ?? (ln || []).map(l => l.name));
      setLoading(false);
      return;
    }
    setLoadErr(null);
    setSessions(ss || []);
    setLineNames(allowedLineNames ?? (ln || []).map(l => l.name));
    setLoading(false);
    // ใบรายงานปัญหาที่เคยออกของกะเหล่านี้ (โหลดพร้อมกัน — ป้ายเลขที่ใบต้องเห็นตั้งแต่ยังไม่กางแถว)
    setProbDocs(await loadProblemDocs((ss || []).map(x => x.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scopeKey (string) แทน scopeSecs ดูหมายเหตุที่ scopeKey
  }, [filter, role, scopeKey, userLineId]);

  // CT ต่อ MAT.NO + break policies — โหลดครั้งเดียว ใช้คำนวณ %P รายชิ้นตอน expand
  // CT ผ่าน buildCtMap (fallback kanban_standards → dr_products ตัวเดียวกับตอนปิดกะ) —
  // เดิมดึง kanban อย่างเดียว → MAT ที่ kanban ลิงก์ product ที่ CT ว่าง จะไม่มี %P ให้ดู (แก้ 2026-08-05)
  // break_policies ต้อง select process_type ด้วย ไม่งั้นกรองนโยบายเฉพาะ process ไม่ได้ (นับพักเกิน)
  useEffect(() => {
    Promise.all([
      supabaseDR.from('kanban_standards').select('mat_no, dr_products(cycle_time_sec)').eq('is_active', true),
      supabaseDR.from('dr_products').select('mat_no, cycle_time_sec'),
    ]).then(([k, p]) => setCtByMat(buildCtMap({ kanbanStds: k.data || [], products: p.data || [] })));
    supabaseDR.from('break_policies').select(BREAK_POLICY_COLS).eq('is_active', true)
      .then(({ data }) => setHistBreaks(data || []));
  }, []);

  useEffect(() => { load(); }, [load]);

  /* คืนค่าที่โหลดด้วย (ไม่ใช่แค่ setState) — ปุ่ม 📝 ใบรายงานปัญหาย้อนหลังต้องใช้ข้อมูลทันทีในคลิกเดียว
     อ่านจาก state ตรงๆ ไม่ได้ เพราะ setState ยังไม่ทันมีผลใน handler เดียวกัน */
  const loadDetail = async (sessionId, { force = false } = {}) => {
    if (!force && dtMap[sessionId]) return { dts: dtMap[sessionId], defects: defectMap[sessionId] || [] }; // already loaded
    const [{ data: dts, error: e1 }, { data: defects, error: e2 }, { data: orders, error: e3 }] = await Promise.all([
      supabaseDR.from('downtime_logs')
        .select('*, dr_downtime_types(name_th, color, category, planned_cap_min)')
        .eq('session_id', sessionId).order('started_at'),
      supabaseDR.from('defect_logs')
        // mat_no/part_name ต้องมาด้วย — โมดัล 🛠 ใช้จับคู่ WI การซ่อมจากเลขพาร์ท (WI-PD3-069 §6)
        .select('*, dr_defect_types(name_th, color), prod_orders(prod_no, mat_no, part_name)')
        .eq('session_id', sessionId).order('logged_at'),
      supabaseDR.from('prod_orders')
        .select('*')
        .eq('session_id', sessionId).order('opened_at'),
    ]);
    /* โหลดล้ม = ห้าม cache [] (เดิม cache แล้วกางแถวซ้ำก็ยังว่าง + ปุ่มใบรายงานบอก "กะนี้ไม่มี Downtime")
       คืน null ให้ผู้เรียกบอกผู้ใช้ · กางแถวใหม่ = ลองโหลดอีกรอบเอง */
    const err = e1 || e2 || e3;
    if (err) {
      console.warn('[history detail]', err.message);
      setDetailErr(m => ({ ...m, [sessionId]: err.message }));
      return null;
    }
    setDetailErr(m => (m[sessionId] ? { ...m, [sessionId]: null } : m));
    setDtMap(m     => ({ ...m,      [sessionId]: dts     || [] }));
    setDefectMap(m => ({ ...m,      [sessionId]: defects || [] }));
    setOrderMap(m  => ({ ...m,      [sessionId]: orders  || [] }));
    return { dts: dts || [], defects: defects || [] };
  };

  const handleExpand = (id) => {
    if (expanded === id) { setExpanded(null); return; }
    setExpanded(id);
    loadDetail(id);
  };

  if (loading) return <div style={{ color: 'var(--muted)', padding: 40, textAlign: 'center' }}>{tr('กำลังโหลด...')}</div>;

  return (
    <div>
      {/* UI-STANDARD 2026-09-24 — แถบกรองมาตรฐาน: ขอบเขต (ไลน์) → ช่วงเวลา → ปุ่ม */}
      <FilterBar style={{ marginBottom: 16 }}>
        <LineSelect lines={allLines.filter(l => lineNames.includes(l.name))} value={filter.line_name}
          placeholder={ALL.line}
          onChange={v => setFilter(f => ({ ...f, line_name: v }))} />
        <input type="date" value={filter.date} onChange={e => setFilter(f => ({ ...f, date: e.target.value }))} />
        <button onClick={() => setFilter({ date: '', line_name: '' })} style={cancelBtnStyle}>{tr('ล้าง')}</button>
      </FilterBar>

      {loadErr && (
        <div style={{ color: 'var(--red)', background: 'var(--red-dim)', border: '1px solid var(--red-line)', borderRadius: 'var(--r-md)', padding: '10px 14px', marginBottom: 12, fontSize: 13 }}>
          ⚠️ {tr("โหลดประวัติกะไม่สำเร็จ")} ({loadErr}) — {tr("รายการด้านล่างอาจไม่ครบ/ไม่ใช่ล่าสุด")} · <button onClick={load} style={cancelBtnStyle}>{tr('ลองใหม่')}</button>
        </div>
      )}
      {!loadErr && sessions.length === 0 && <div style={{ color: 'var(--muted)', textAlign: 'center', padding: 40 }}>{tr('ไม่พบข้อมูล')}</div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {sessions.map(s => {
          const dts      = dtMap[s.id]     || [];
          const defects  = defectMap[s.id] || [];
          const orders   = orderMap[s.id]  || [];
          const totalDT  = dts.reduce((acc, d) => acc + (d.duration_min || 0), 0);
          // NG% from qty_ng saved at close (from defect_logs total)
          const ngQty    = s.qty_ng || 0;
          const defRate  = s.actual_qty > 0 ? ((ngQty / s.actual_qty) * 100).toFixed(1) : '0.0';
          const oeeVal   = s.oee;
          const oeeTone  = oeeVal >= 85 ? 'good' : oeeVal >= 65 ? 'warn' : 'bad';
          const oeeColor = toneVar(oeeTone);
          return (
            <div key={s.id} style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'hidden' }}>
              {/* มือถือ: ชื่อกะบรรทัดบน · ตัวเลข+ปุ่มลงบรรทัดล่างและตัดขึ้นแถวใหม่ได้ (แถวเดียว = ปุ่มท้ายแถวหลุดจอ กดไม่ได้) */}
              <div onClick={() => handleExpand(s.id)} style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 10 : 16, padding: '12px 16px', cursor: 'pointer', flexWrap: isMobile ? 'wrap' : 'nowrap' }}>
                <div style={{ flex: isMobile ? '1 1 100%' : 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>{s.line_name}</span>
                    <span style={{ fontSize: 11, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <ShiftGlyph shift={s.shift} size={12} title={s.shift === 'day' ? tr("กะเช้า") : tr("กะดึก")} />
                      {s.shift === 'day' ? tr("กะเช้า") : tr("กะดึก")} · {fmtDate(s.work_date)}
                    </span>
                    {s.dr_products?.name && <span style={{ fontSize: 11, color: 'var(--blue)' }}>· {s.dr_products.name}</span>}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexShrink: isMobile ? 1 : 0, minWidth: 0, flexWrap: 'wrap' }}>
                  <Stat label={tr('ผลิต')}  value={s.actual_qty || 0}    color="var(--blue)" />
                  <Stat label="NG%"   value={`${defRate}%`}         color={parseFloat(defRate) > 1 ? 'var(--red)' : 'var(--green)'} />
                  <Stat label="DT"    value={fmtMin(totalDT)}       color="var(--blue)" small />
                  {oeeVal != null && (
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase' }}>OEE</div>
                      <div style={{ fontSize: 15, fontWeight: 900, color: oeeColor }}>{oeeVal.toFixed(1)}%</div>
                    </div>
                  )}
                  <span style={{ color: 'var(--muted)', fontSize: 16 }}>{expanded === s.id ? '▲' : '▼'}</span>
                  {/* 🧾 ใบรายงานปัญหาที่ **เคยออกไปแล้ว** ของกะนี้ — กดพิมพ์ซ้ำใบเดิมจาก snapshot
                      (FM-PD1-019 เก็บ 1 ปี · ใบเลขเดียวกันต้องเป็นเนื้อเดียวกับที่ยื่นไป ห้ามพิมพ์ของใหม่ทับ)
                      ขึ้นก่อนปุ่มออกใบใหม่ เพราะ "ของที่มีอยู่แล้ว" คือสิ่งที่คนมาตามหา */}
                  {(probDocs[s.id] || []).map(doc => (
                    <button key={doc.id}
                      onClick={async e => {
                        e.stopPropagation();
                        const r = await reprintProblemReport({ doc, session: s });
                        if (!r.ok) { toast.error(r.reason); return; }
                        if (r.countError) toast.info(tr("พิมพ์แล้ว — แต่บันทึกจำนวนครั้งที่พิมพ์ซ้ำไม่สำเร็จ"));
                        setProbDocs(m => ({ ...m, [s.id]: (m[s.id] || []).map(d =>
                          d.id === doc.id ? { ...d, reprint_count: (Number(d.reprint_count) || 0) + 1 } : d) }));
                      }}
                      title={`${tr("พิมพ์ซ้ำใบเดิม")} ${doc.doc_no}\n${tr("ปัญหา")}: ${doc.problem_title || tr('(ไม่ได้ระบุ)')}\n${tr("ออกโดย")} ${doc.issued_by || '—'} ${doc.issued_at ? new Date(doc.issued_at).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' }) : ''}${doc.reprint_count ? `\n${tr("พิมพ์ซ้ำแล้ว")} ${doc.reprint_count} ${tr("ครั้ง")}` : ''}`}
                      style={{ background: 'var(--green-dim)', border: '1px solid var(--green-line)', color: 'var(--green)',
                        borderRadius: 6, padding: '3px 9px', fontSize: 11, cursor: 'pointer', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {doc.doc_no}
                    </button>
                  ))}
                  {/* 📝 ออกใบ**ใหม่** ย้อนหลัง — โชว์ทุกแถว **ไม่ต้องกางก่อน** (คนหาไม่เจอคือปัญหาเดิม)
                      กดแล้วโหลดรายละเอียดกะนั้นให้เอง · กะที่ไม่มี downtime/ของเสียเลย = บอกตรงๆ ห้ามเงียบ */}
                  <button
                    onClick={async e => {
                      e.stopPropagation();
                      const d = await loadDetail(s.id);
                      if (!d) { toast.error(tr("โหลดรายละเอียดกะนี้ไม่สำเร็จ — ลองใหม่อีกครั้ง (ยังไม่ออกใบ)")); return; }
                      const dts = d.dts || [], defs = d.defects || [];
                      if (!dts.length && !defs.length) {
                        toast.info(tr("กะนี้ไม่มี Downtime และของเสียบันทึกไว้ — ไม่มีอะไรเข้าใบรายงานปัญหา"));
                        return;
                      }
                      const R = buildProblemReport({ downtimes: dts, defects: defs, minMinutes: PROBLEM_MIN_MINUTES });
                      /* เคยออกใบไปแล้วและเนื้อยังตรงกับข้อมูลปัจจุบัน = เตือนก่อนออกใบซ้ำ
                         (ออกใบใหม่ทั้งที่เนื้อเหมือนเดิม = เอกสารซ้ำซ้อนในแฟ้ม ตามหายากกว่าเดิม)
                         เนื้อเปลี่ยนแล้ว = ออกใบใหม่ถูกต้อง ไม่ต้องเตือน */
                      const same = (probDocs[s.id] || []).find(doc =>
                        docMatchesNow(doc, { downtimes: dts, defects: defs }) === true);
                      if (same && !await askConfirm(
                        `${tr("กะนี้ออกใบ")} ${same.doc_no} ${tr("ไปแล้ว และเนื้อใบยังเหมือนเดิมทุกอย่าง")}\n\n`
                        + tr("ถ้าแค่อยากได้กระดาษอีกแผ่น ให้กดปุ่ม เลขที่ใบ (พิมพ์ซ้ำใบเดิม) แทน\n")
                        + tr('กด ตกลง = ออกใบใหม่อีกเลขหนึ่ง'))) return;
                      setHistSheet({ session: s, title: R.headline || '', dts, defs });
                    }}
                    title={tr('ออกใบรายงานปัญหาการผลิตใบใหม่ของกะนี้ (ระบบออกเลขที่ใบ + เก็บเนื้อใบไว้ให้พิมพ์ซ้ำ)')}
                    style={{ background: 'transparent', border: '1px solid var(--amber)', color: 'var(--amber)', borderRadius: 'var(--r-md)',
                      padding: '3px 10px', fontSize: 11, cursor: 'pointer', fontWeight: 700, whiteSpace: 'nowrap' }}>
                    {tr("ออกใบรายงานปัญหา")}
                  </button>
                  {voidBadge(s) && (
                    <span title={voidBadge(s).title}
                      style={{ border: '1px solid var(--muted)', color: 'var(--muted)', borderRadius: 'var(--r-md)',
                        padding: '3px 9px', fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap', cursor: 'help' }}>
                      {voidBadge(s).text}
                    </span>
                  )}
                  {/* 🚫 ทำโมฆะ — โชว์เฉพาะใบที่ยังไม่โมฆะ และยอดผลิตเป็น 0 (ด่านจริงอยู่ฝั่ง DB) */}
                  {canDeleteSession && !isVoidSession(s) && !(Number(s.actual_qty) > 0) && (
                    <BusyButton bare
                      onClick={e => { e.stopPropagation(); return handleVoidSession(s); }}
                      busy={deleting === s.id}
                      title={tr('กะที่เปิดผิดแล้วปิดทิ้ง — ทำเป็นโมฆะ (เก็บประวัติไว้ ไม่ถูกนับเป็นกะจริง) แทนการลบ')}
                      style={{ background: 'transparent', border: '1px solid var(--muted)', color: 'var(--muted)', borderRadius: 'var(--r-md)', padding: '3px 10px', fontSize: 11, cursor: 'pointer', fontWeight: 700, opacity: deleting === s.id ? 0.5 : 1 }}>
                      {tr('โมฆะ')}
                    </BusyButton>
                  )}
                  {/* 🔴 กะที่มีข้อมูลแล้วทำอะไรไม่ได้ — ต้องเขียนบอกว่าทำไม ไม่ใช่ปล่อยให้ที่ว่างเงียบๆ
                      (เดิมที่ตำแหน่งนี้คือปุ่ม "ลบ" ที่ลบ Order/Downtime/ของเสีย ตามไปทั้งหมด) */}
                  {canDeleteSession && !isVoidSession(s) && Number(s.actual_qty) > 0 && (
                    <span title={tr('กะที่มียอดผลิตแล้วลบหรือทำโมฆะไม่ได้ — ตัวเลขผิดให้แก้ที่ใบผลิต / Downtime / ของเสีย รายรายการ')}
                      style={{ border: '1px dashed var(--border2)', color: 'var(--muted)', borderRadius: 'var(--r-md)',
                        padding: '3px 9px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', cursor: 'help' }}>
                      {tr("มียอดผลิต — แก้รายรายการ")}
                    </span>
                  )}
                </div>
              </div>
              {expanded === s.id && (() => {
                /* 🧭 รายละเอียดกะ — redesign 2026-12-10 (คำขอ user "ตัวเลขชัด ปัญหาชัด ไทม์ไลน์ชัด")
                   ลำดับ: ① ตัวเลขหลัก → ② หมายเหตุ/ใบที่ออกแล้ว → ③ ไทม์ไลน์กะ → ④ ปัญหาหลัก
                          → ⑤ Downtime / ของเสีย รายรายการ (เวลาอยู่คอลัมน์แรก) → ⑥ แยกตามชิ้นงาน → ⑦ Prod Orders
                   🔴 สูตรทุกตัวยกมาจากของเดิมตรงตัว (computeStrict/computeMatRows) — ย้ายที่วาง ไม่ได้แก้ตรรกะ */
                const strict = s.oee != null ? computeStrict(s, dts) : null;
                const matRows = computeMatRows(s, orders, defects, dts);
                const frame = shiftFrameOf(s);
                const unplannedMin = dts.filter(d => dtCategoryOf(d) !== 'planned').reduce((a, d) => a + (d.duration_min || 0), 0);
                const plannedMin   = totalDT - unplannedMin;
                const ngSum  = defects.reduce((a, d) => a + (Number(d.qty_ng) || 0), 0);
                const susSum = defects.reduce((a, d) => a + (Number(d.qty_suspect) || 0), 0);
                const repSum = defects.reduce((a, d) => a + (Number(d.qty_repair) || 0), 0);
                const failed = !!detailErr[s.id];
                // ปัญหาหลัก: หยุดนอกแผนรวมตามประเภท (นาทีเต็ม — คำถาม "เครื่องหยุดกี่นาที") · ของเสียรวมตามประเภท (defectQtyAll = ชุดรายการ/พาเรโต)
                const topDt = Object.values(dts.filter(d => dtCategoryOf(d) !== 'planned').reduce((m, d) => {
                  const k = dtBucketName(d);   // ถังขยะ "อื่นๆ/Alarm ไม่ระบุ" แตกตามเครื่อง (กฎ downtime-bucket)
                  (m[k] ||= { name: k, min: 0, n: 0 }); m[k].min += d.duration_min || 0; m[k].n += 1; return m;
                }, {})).sort((a, b) => b.min - a.min);
                const topDf = Object.values(defects.reduce((m, d) => {
                  const k = d.dr_defect_types?.name_th || tr('ไม่ระบุประเภท');
                  (m[k] ||= { name: k, qty: 0, n: 0 }); m[k].qty += defectQtyAll(d); m[k].n += 1; return m;
                }, {})).sort((a, b) => b.qty - a.qty);
                const dfTotal = topDf.reduce((a, x) => a + x.qty, 0);
                const pick = (key) => {
                  setFocusRow(key);
                  requestAnimationFrame(() => document.getElementById(`hist-${key}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
                };
                const rowFocus = (key) => focusRow === key ? { outline: '2px solid var(--accent)', outlineOffset: 1 } : null;
                const secTitle = (text, extra) => (
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{text}</span>
                    {extra && <span style={{ fontSize: 11, color: 'var(--muted)' }}>{extra}</span>}
                  </div>
                );
                const timeCol = { fontSize: 12, fontFamily: 'monospace', fontWeight: 700, color: 'var(--text2)', width: 96, flexShrink: 0 };
                return (
                <div style={{ borderTop: '1px solid var(--border)', padding: '14px 16px', background: 'var(--bg2)', display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {failed && (
                    <div style={{ fontSize: 12, color: 'var(--red)', background: 'var(--red-dim)', border: '1px solid var(--red-line)', borderRadius: 'var(--r-md)', padding: '8px 12px' }}>
                      ⚠️ {tr("โหลดรายละเอียดกะนี้ไม่สำเร็จ")} ({detailErr[s.id]}) — Downtime/{tr("ของเสีย/ใบผลิตด้านล่างอาจว่างเพราะอ่านไม่ได้ ไม่ใช่เพราะไม่มี")} ·{' '}
                      <button onClick={e => { e.stopPropagation(); loadDetail(s.id, { force: true }); }} style={cancelBtnStyle}>{tr('ลองใหม่')}</button>
                    </div>
                  )}

                  {/* ① ตัวเลขหลักของกะ */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, alignContent: 'start' }}>
                    <Tile big label="OEE" value={s.oee != null ? `${s.oee.toFixed(1)}%` : '—'} color={s.oee != null ? pctColor(s.oee) : 'var(--muted)'}
                      sub={strict ? <>{tr('OEE จริง')} <b style={{ color: pctColor(strict.st.oee) }}>{strict.st.oee.toFixed(1)}%</b></> : null} />
                    <Tile label="Availability" value={s.oee_a != null ? `${s.oee_a.toFixed(1)}%` : '—'} color={s.oee_a != null ? pctColor(s.oee_a) : 'var(--muted)'}
                      sub={strict ? <>{tr('A จริง')} {strict.st.a.toFixed(1)}%</> : null} />
                    <Tile label="Performance" value={s.oee_p != null ? `${s.oee_p.toFixed(1)}%` : '—'} color={s.oee_p != null ? pctColor(s.oee_p) : 'var(--muted)'} />
                    <Tile label="Quality" value={s.oee_q != null ? `${s.oee_q.toFixed(1)}%` : '—'} color={s.oee_q != null ? pctColor(s.oee_q) : 'var(--muted)'} />
                    <Tile label={tr('ยอดผลิต')} value={failed ? '—' : producedTotalCount(s.actual_qty, defects).toLocaleString()} color="var(--text)"
                      sub={<>{tr('งานดี')} {(s.actual_qty || 0).toLocaleString()} {tr('ชิ้น')}</>} />
                    <Tile label={tr('ของเสีย')} value={failed ? '—' : ngSum.toLocaleString()} color={ngSum > 0 ? 'var(--red)' : 'var(--text)'}
                      sub={<>{tr('สงสัย')} {susSum} · {tr('ซ่อม')} {repSum}</>} />
                    <Tile label="Downtime" value={failed ? '—' : fmtMin(totalDT)} color="var(--text)"
                      sub={<><span style={{ color: unplannedMin > 0 ? 'var(--red)' : 'inherit' }}>{tr('นอกแผน')} {fmtMin(unplannedMin)}</span> · {tr('ในแผน')} {fmtMin(plannedMin)}</>} />
                  </div>
                  {/* OEE จริง — นับ Downtime "ในแผน" เป็นการสูญเสียด้วย (กันการติ๊กในแผนเพื่อดัน OEE) · ฐาน = เวลากะ − พักตามนโยบาย */}
                  {strict && (
                    <div style={{ marginTop: -8, fontSize: 11, color: strict.warn ? 'var(--amber)' : 'var(--muted)', lineHeight: 1.6,
                      ...(strict.warn ? { background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', borderRadius: 'var(--r-md)', padding: '6px 10px' } : null) }}>
                      <b>{tr('OEE จริง (นับหยุดในแผนเป็นการสูญเสีย)')}</b> · {tr("ฐาน = เวลากะ")} {s.shift_min} {tr('น. − พัก')} {Math.round(strict.breakMin)} {tr("น.")} = {strict.st.baseMin} {tr("น.")}
                      {strict.plannedDtMin > 0 ? ` · ${tr("หยุดในแผน")} ${Math.round(strict.plannedDtMin)} ${tr("น. — สูตรมาตรฐานกันออกจากฐาน (เหลือ")} ${strict.st.loadMin} ${tr("น.) แต่ตัวนี้นับเป็นสูญเสีย")}` : tr(" · ไม่มีหยุดในแผน = เท่ากับ OEE")}
                      {strict.gap > 0.05 && (
                        <div>
                          {strict.warn ? '⚠️ ' : ''}{tr('ต่ำกว่า OEE ที่รายงาน')} {strict.gap.toFixed(1)} {tr("จุด — มาจากหยุด \"ในแผน")}" {Math.round(strict.plannedDtMin)} {tr('นาที (')}{strict.st.plannedSharePct.toFixed(1)}% {tr("ของฐาน")})
                          {strict.warn ? tr(" · ตรวจว่าประเภท Downtime เหล่านี้ควรเป็น \"ในแผน\" จริงหรือไม่") : ''}
                        </div>
                      )}
                    </div>
                  )}

                  {/* ② หมายเหตุของหัวหน้ากลุ่ม (ผู้ขอปิดกะ) / ผู้อนุมัติปิดกะ */}
                  {s.close_request_note && (
                    <NoticeBar tone="info" style={{ marginBottom: 0 }}>
                      {tr("หมายเหตุหัวหน้ากลุ่ม")} ({s.close_requested_by_name || '—'}): <b>{s.close_request_note}</b>
                    </NoticeBar>
                  )}
                  {s.close_approve_note && (
                    <NoticeBar tone="info" style={{ marginBottom: 0 }}>
                      {tr("หมายเหตุผู้อนุมัติ")} ({s.closed_by_name || '—'}): <b>{s.close_approve_note}</b>
                    </NoticeBar>
                  )}
                  {/* 🧾 ใบรายงานปัญหาที่ออกไปแล้วของกะนี้ + เตือนเมื่อข้อมูลปัจจุบัน "ไม่ตรงกับใบที่ยื่นไป"
                      🔴 กฎความซื่อสัตย์ของจอ: ใบเลขเดียวกันต้องเป็นเนื้อเดียวกัน — ข้อมูลต้นทางถูกแก้ทีหลัง
                         ระบบจะยังพิมพ์ "ใบเดิม" ให้ (ถูกต้องตามเอกสารที่ยื่นไป) แต่ต้องบอกบนจอว่าต่างแล้ว */}
                  {(probDocs[s.id] || []).length > 0 && (
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', background: 'var(--bg3-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '8px 12px', lineHeight: 1.6 }}>
                      <b style={{ color: 'var(--text)' }}>{tr('ใบรายงานปัญหาที่ออกไปแล้ว')}</b> (FM-PD1-019 · {tr("เก็บ 1 ปี")})
                      {(probDocs[s.id] || []).map(doc => {
                        const match = docMatchesNow(doc, { downtimes: dtMap[s.id] || [], defects: defectMap[s.id] || [] });
                        return (
                          <div key={doc.id} style={{ marginTop: 4 }}>
                            <b style={{ color: 'var(--green)' }}>{doc.doc_no}</b>
                            {' · '}{doc.problem_title ? <>{tr('ปัญหา:')} <b style={{ color: 'var(--text)' }}>{doc.problem_title}</b></> : <i>{tr('ไม่ได้ระบุหัวเรื่อง')}</i>}
                            {tr(" · ออกโดย ")}{doc.issued_by || '—'}
                            {doc.issued_at && ` ${new Date(doc.issued_at).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' })}`}
                            {!!doc.reprint_count && ` · ${tr("พิมพ์ซ้ำ")} ${doc.reprint_count} ${tr("ครั้ง")}`}
                            {match === false && (
                              <div style={{ color: 'var(--amber)', fontWeight: 700 }}>
                                ⚠ {tr("ข้อมูลของกะนี้ถูกแก้หลังออกใบ — ปุ่ม จะพิมพ์")} <u>{tr('ใบเดิมที่ยื่นไป')}</u> {tr("ไม่ใช่ข้อมูลล่าสุด (อยากได้ใบตามข้อมูลใหม่ ให้กด ออกใบรายงานปัญหา = ได้เลขที่ใบใหม่")})
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* ③ ไทม์ไลน์กะ */}
                  {frame && (dts.length > 0 || defects.length > 0 || matRows.some(r => r.winStart)) && (
                    <div>
                      {secTitle(tr('ไทม์ไลน์กะ'), frame.endMs ? `${fmtHm(frame.startMs)} – ${fmtHm(frame.endMs)}` : null)}
                      <ShiftDetailTimeline isMobile={isMobile} frame={frame}
                        breaks={strict?.brkIvS || []}
                        parts={matRows.map(r => ({ key: r.matNo, label: r.partNo || r.matNo, startMs: r.winStart, endMs: r.winEnd }))}
                        downtimes={dts} defects={defects}
                        onPickDowntime={d => pick(`dt-${d.id}`)} onPickDefect={d => pick(`df-${d.id}`)} />
                    </div>
                  )}

                  {/* ④ ปัญหาหลักของกะ */}
                  {(topDt.length > 0 || topDf.length > 0) && (
                    <div>
                      {secTitle(tr('ปัญหาหลักของกะ'), tr('เรียงจากมากไปน้อย'))}
                      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 8, alignContent: 'start' }}>
                        {[
                          { title: 'หยุดนอกแผน', rows: topDt.slice(0, 3).map(x => ({ name: x.name, val: fmtMin(x.min), share: unplannedMin > 0 ? Math.round(x.min / unplannedMin * 100) : null, n: x.n })), more: topDt.length - 3, empty: 'ไม่มีหยุดนอกแผน' },
                          { title: 'ของเสีย', rows: topDf.slice(0, 3).map(x => ({ name: x.name, val: x.qty, unit: 'ชิ้น', share: dfTotal > 0 ? Math.round(x.qty / dfTotal * 100) : null, n: x.n })), more: topDf.length - 3, empty: 'ไม่มีของเสีย' },
                        ].map(box => (
                          <div key={box.title} style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '8px 12px' }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', marginBottom: 4 }}>{tr(box.title)}</div>
                            {box.rows.length === 0 && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr(box.empty)}</div>}
                            {box.rows.map((r, i) => (
                              <div key={r.name} style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '3px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                                <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)', width: 14 }}>{i + 1}</span>
                                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', flex: 1, minWidth: 0 }}>{r.name}</span>
                                <span style={{ fontSize: 11, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{r.n} {tr('ครั้ง')}{r.share != null ? ` · ${r.share}%` : ''}</span>
                                <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap', minWidth: 64, textAlign: 'right' }}>{r.val}{r.unit ? ` ${tr(r.unit)}` : ''}</span>
                              </div>
                            ))}
                            {box.more > 0 && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>+ {tr('อีก')} {box.more} {tr('ประเภท (ดูรายการด้านล่าง)')}</div>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* ⑤ Downtime รายรายการ — เรียงตามเวลา · เวลาอยู่คอลัมน์แรก */}
                  <div>
                    {secTitle(`Downtime (${dts.length} ${tr("รายการ")})`, dts.length ? `${tr('รวม')} ${fmtMin(totalDT)}` : null)}
                    {dts.length === 0 ? (
                      <div style={{ color: 'var(--muted)', fontSize: 12 }}>{tr('ไม่มี Downtime')}</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {dts.map(d => {
                          const cat = CAT_META[dtCategoryOf(d)] || CAT_META.unplanned;
                          return (
                            <div key={d.id} id={`hist-dt-${d.id}`} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '7px 10px', background: 'var(--card)', borderRadius: 'var(--r-md)', borderLeft: `3px solid ${d.dr_downtime_types?.color || 'var(--muted)'}`, flexWrap: isMobile ? 'wrap' : 'nowrap', ...rowFocus(`dt-${d.id}`) }}>
                              <div style={timeCol}>
                                {d.started_at ? fmtTime(new Date(d.started_at)) : '—'}
                                {d.ended_at && <span style={{ color: 'var(--muted)' }}>–{fmtTime(new Date(d.ended_at))}</span>}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                  <span style={{ fontSize: 11, padding: '1px 7px', borderRadius: 'var(--r-pill)', background: cat.bg, color: cat.color, fontWeight: 700 }}>{tr(cat.label)}</span>
                                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{d.dr_downtime_types?.name_th}</span>
                                </div>
                                {d.description && <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>{d.description}</div>}
                                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>
                                  {[d.machine_no && `${tr('เครื่อง')} ${d.machine_no}`, d.reported_by_name].filter(Boolean).join(' · ')}
                                </div>
                              </div>
                              {d.mat_no && <span style={{ ...CHIP_N, alignSelf: 'center' }}>{d.mat_no}</span>}
                              <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap', minWidth: 64, textAlign: 'right', alignSelf: 'center' }}>{fmtMin(d.duration_min)}</span>
                              {/* 🛠 เกณฑ์เดียวกับแท็บ Live (นอกแผน ≥ PROBLEM_MIN_MINUTES) — ยังไม่ลง = ส้ม · ลงแล้ว = เขียวเงียบ */}
                              <div style={{ width: 92, flexShrink: 0, alignSelf: 'center', textAlign: 'right' }}>
                                {dtNeedsFix(d) && (() => {
                                  const done = !!String(d.fix_action || '').trim();
                                  return (
                                    <button onClick={e => { e.stopPropagation(); setHistFix({ kind: 'downtime', row: d, sessionId: s.id,
                                      title: `${d.dr_downtime_types?.name_th || 'Downtime'}${d.machine_no ? ` · ${d.machine_no}` : ''} · ${fmtMin(d.duration_min)}` }); }}
                                      title={done
                                        ? `${tr("ลงวิธีแก้ไขแล้ว")}${d.fix_by ? ` ${tr("โดย")} ${d.fix_by}` : ''}${String(d.followup_result || '').trim() ? tr(' · มีผลตรวจติดตาม') : tr(' — ยังไม่ลงผลตรวจติดตาม')}`
                                        : `${tr("หยุดเกิน")} ${PROBLEM_MIN_MINUTES} ${tr("นาที — ลงวิธีแก้ไข + ผลตรวจติดตามย้อนหลังได้")}`}
                                      style={fixBtnStyle(done)}>
                                      {done ? tr("แก้ไขแล้ว") : tr("ลงวิธีแก้ไข")}
                                    </button>
                                  );
                                })()}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* ⑤ ของเสียรายรายการ */}
                  {defects.length > 0 && (
                    <div>
                      {secTitle(`${tr('ของเสีย')} (${defects.length} ${tr("รายการ")})`, `NG ${ngSum} · ${tr('สงสัย')} ${susSum} · ${tr('ซ่อม')} ${repSum}`)}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {defects.map(d => (
                          <div key={d.id} id={`hist-df-${d.id}`} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '7px 10px', background: 'var(--card)', borderRadius: 'var(--r-md)', borderLeft: `3px solid ${d.dr_defect_types?.color || 'var(--red)'}`, flexWrap: isMobile ? 'wrap' : 'nowrap', ...rowFocus(`df-${d.id}`) }}>
                            <div style={timeCol}>{fmtTime(new Date(d.logged_at))}</div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{d.dr_defect_types?.name_th || '—'}</div>
                              {d.description && <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>{d.description}</div>}
                              {d.reported_by_name && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>{d.reported_by_name}</div>}
                            </div>
                            {d.prod_orders?.prod_no && (
                              <span style={{ ...CHIP_N, fontFamily: 'monospace', alignSelf: 'center' }}>{d.prod_orders.prod_no}</span>
                            )}
                            <div style={{ display: 'flex', gap: 8, alignSelf: 'center', whiteSpace: 'nowrap', minWidth: 64, justifyContent: 'flex-end' }}>
                              {d.qty_ng      > 0 && <span style={{ fontSize: 14, color: 'var(--red)', fontWeight: 800 }}>NG {d.qty_ng}</span>}
                              {d.qty_suspect > 0 && <span style={{ fontSize: 12, color: 'var(--amber)', fontWeight: 700 }}>{tr('สงสัย')} {d.qty_suspect}</span>}
                              {/* ซ่อม = ยังไม่รู้ผล (ไม่ดี ไม่เสีย) ⇒ ไม่ใช้สี */}
                              {d.qty_repair  > 0 && <span style={{ fontSize: 12, color: 'var(--text2)', fontWeight: 700 }}>{tr('ซ่อม')} {d.qty_repair}</span>}
                            </div>
                            {/* ของเสียทุกรายการเข้าใบรายงานปัญหา (ไม่มีเกณฑ์เวลา) → ลงวิธีแก้ไขได้ทุกแถว */}
                            <div style={{ width: 92, flexShrink: 0, alignSelf: 'center', textAlign: 'right' }}>
                              {(() => {
                                const done = !!String(d.fix_action || '').trim();
                                return (
                                  <button onClick={e => { e.stopPropagation(); setHistFix({ kind: 'defect', row: d, sessionId: s.id,
                                    title: `${d.dr_defect_types?.name_th || tr('ของเสีย')} · NG ${d.qty_ng || 0}` }); }}
                                    title={done
                                      ? `${tr("ลงวิธีแก้ไขแล้ว")}${d.fix_by ? ` ${tr("โดย")} ${d.fix_by}` : ''}`
                                      : tr("ลงวิธีแก้ไข + ผลตรวจติดตามย้อนหลัง (เติมลงใบรายงานปัญหาให้อัตโนมัติ)")}
                                    style={fixBtnStyle(done)}>
                                    {done ? tr("แก้ไขแล้ว") : tr("ลงวิธีแก้ไข")}
                                  </button>
                                );
                              })()}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* ⑥ แยกตามชิ้นงาน — %P รายชิ้นคิดจากช่วงเวลาที่พาร์ทวิ่งจริง (หัก DT + พักนโยบาย) */}
                  {matRows.length > 0 && (
                    <div>
                      {secTitle(`${tr('แยกตามชิ้นงาน')} (${matRows.length} ${tr('รายการ')})`, tr('%P รายชิ้นคิดจากช่วงเวลาที่พาร์ทวิ่งจริง (หัก DT + พักนโยบาย)'))}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {matRows.map(r => (
                          <div key={r.matNo} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '7px 10px', background: 'var(--card-surf)', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', flexWrap: 'wrap' }}>
                            {r.winLabel ? <span style={timeCol}>{r.winLabel}</span> : <span style={{ ...timeCol, color: 'var(--muted)' }}>—</span>}
                            <MatLabel mat={r.matNo} name={r.partName} />
                            <span style={{ flex: 1 }} />
                            <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ผลิต')} <b style={{ fontSize: 14, color: 'var(--text)' }}>{r.qty}</b>
                              {r.achievable != null && <> / {tr('ควรได้')} <b style={{ color: 'var(--text2)' }}>{r.achievable}</b></>}</span>
                            {r.pPct != null && (
                              <span style={{ fontSize: 11, fontWeight: 800, padding: '1px 8px', borderRadius: 'var(--r-pill)',
                                color: r.pPct >= 85 ? 'var(--green)' : r.pPct >= 70 ? 'var(--amber)' : 'var(--red)',
                                background: r.pPct >= 85 ? 'var(--green-dim)' : r.pPct >= 70 ? 'var(--amber-dim)' : 'var(--red-dim)' }}>
                                %P ≈ {r.pPct}%
                              </span>
                            )}
                            {r.ng > 0 && <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--red)' }}>NG {r.ng}</span>}
                            {r.dt > 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}>DT {fmtMin(r.dt)}</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* ⑦ Prod orders (พับไว้เป็นค่าเริ่มต้น) */}
                  {orders.length > 0 && (() => {
                    const minimized = ordersMinimized[s.id] ?? true;
                    return (
                    <div>
                      <div
                        onClick={() => setOrdersMinimized(m => ({ ...m, [s.id]: !minimized }))}
                        style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', marginBottom: 6, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, userSelect: 'none' }}>
                        <span style={{ fontSize: 11, color: 'var(--muted)' }}>{minimized ? '▶' : '▼'}</span>
                        Prod Orders ({orders.length} {tr("ใบ")})
                      </div>
                      {!minimized && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {orders.map(o => {
                          // ป้ายต้องตรงกับจอกะสด (2026-09-09) — imported = ยกยอดที่กะถัดไปรับไปแล้ว ห้ามโชว์เป็น "● ผลิต"
                          const carriedOut  = ['carry_over', 'imported'].includes(o.status);
                          const statusTone  = o.status === 'confirmed' ? 'good' : carriedOut ? 'info' : o.status === 'cancelled' ? 'none' : 'warn';
                          const statusColor = toneVar(statusTone);
                          const statusLabel = o.status === 'confirmed' ? tr("✓ ปิดแล้ว")
                            : o.status === 'imported' ? tr("➡ ส่งกะถัดไปแล้ว") : o.status === 'carry_over' ? tr("➡ ยกยอด (รอกะถัดไปรับ)")
                            : o.status === 'cancelled' ? tr("✕ ยกเลิก") : tr("● ผลิต");
                          return (
                            <div key={o.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', background: 'var(--card)', borderRadius: 'var(--r-md)', borderLeft: `3px solid ${statusColor}`, opacity: o.status === 'cancelled' ? 0.5 : 1 }}>
                              <span style={{ fontSize: 11, fontFamily: 'monospace', fontWeight: 700, color: 'var(--text)' }}>{o.prod_no}</span>
                              <MatLabel mat={o.mat_no} name={o.part_name} size={11} />
                              <span style={{ flex: 1 }} />
                              <span style={{ fontSize: 11, padding: '1px 7px', borderRadius: 'var(--r-pill)', background: toneDim(statusTone), color: statusColor, fontWeight: 700 }}>{statusLabel}</span>
                              <span style={{ fontSize: 12, fontWeight: 800, color: statusColor, minWidth: 40, textAlign: 'right' }}>{o.qty}</span>
                            </div>
                          );
                        })}
                      </div>
                      )}
                    </div>
                    );
                  })()}
                </div>
                );
              })()}
            </div>
          );
        })}
      </div>

      {/* 🛠 ลงวิธีแก้ไข + ผลตรวจติดตาม ย้อนหลัง — component เดียวกับแท็บ Live (reuse ตามกฎโมดูล)
          บันทึกแล้วโหลดรายละเอียดกะนั้นใหม่ ให้ปุ่มเปลี่ยนเป็นเขียวทันที */}
      {histFix && (
        <ProblemFixModal
          kind={histFix.kind} row={histFix.row} title={histFix.title}
          actorName={fullName}
          onClose={() => setHistFix(null)}
          onSaved={async () => {
            // force — closure ของ loadDetail ยังเห็น dtMap เก่า (ลบ key ใน state ไม่ทันมีผลในรอบนี้)
            await loadDetail(histFix.sessionId, { force: true });
          }}
        />
      )}

      {/* 📝 ยืนยันหัวเรื่องก่อนพิมพ์ใบรายงานปัญหาย้อนหลัง — โมดัล/กติกาเดียวกับแท็บ Live
          (ระบบเสนอจากแถวที่หนักสุดของกะ · คนแก้/ล้างได้ · `extra.problem ?? headline` ฝั่งใบพิมพ์) */}
      {histSheet && (() => {
        const hs = histSheet.session;
        const doPrint = async () => {
          const title = histSheet.title;
          setHistSheet(v => ({ ...v, busy: true }));
          /* ออกใบ = เขียนทะเบียนก่อน แล้วค่อยพิมพ์ (กฎข้อ 1 ของ prodProblemDoc)
             ใช้แถวที่ loadDetail คืนมาตอนกดปุ่ม ไม่พึ่ง dtMap/defectMap ที่อาจโดน invalidate ระหว่างทาง */
          const r = await issueProblemReport({
            session: hs,
            downtimes: histSheet.dts || dtMap[hs.id] || [],
            defects: histSheet.defs || defectMap[hs.id] || [],
            section: (allLines || []).find(l => l.name === hs.line_name)?.section || null,
            title, actorName: fullName,   // uid เติมโดย withActorStamp (DR_STEP_ACTORS)
          });
          if (!r.ok) { setHistSheet(v => v && { ...v, busy: false }); toast.error(r.reason); return; }
          setHistSheet(null);
          setProbDocs(m => ({ ...m, [hs.id]: [r.doc, ...(m[hs.id] || [])] }));
          if (!r.printed) toast.error(`${tr("บันทึกใบ")} ${r.doc.doc_no} ${tr("แล้ว แต่เบราว์เซอร์บล็อก popup — กดปุ่ม")} ${r.doc.doc_no} ${tr("เพื่อพิมพ์ซ้ำ")}`);
          else toast.success(`${tr("ออกใบ")} ${r.doc.doc_no} ${tr("แล้ว")}`);
        };
        return (
          <Modal title={tr('ใบรายงานปัญหาการผลิต (ย้อนหลัง)')} tone="amber" z={2200} width={520} busy={histSheet.busy}
            sub={<>{hs.line_name} · {hs.shift === 'day' ? tr("กะเช้า") : tr("กะดึก")} · {fmtDate(hs.work_date)}</>}
            onClose={() => setHistSheet(null)}
            footer={<>
                <button onClick={() => setHistSheet(null)} style={cancelBtnStyle}>{tr('ยกเลิก')}</button>
                <BusyButton bare onClick={doPrint} busy={!!histSheet.busy} busyLabel={tr('กำลังออกใบ…')}
                  style={{ ...saveBtnStyle, background: 'var(--amber)', fontWeight: 700, opacity: histSheet.busy ? 0.6 : 1 }}>
                  {tr('ออกใบ + พิมพ์')}
                </BusyButton>
            </>}>
              <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>{tr('ปัญหา (หัวเรื่องบนหัวใบ)')}</label>
              <input value={histSheet.title} autoFocus
                onChange={e => setHistSheet(v => ({ ...v, title: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') doPrint(); }}
                placeholder={tr('เว้นว่างได้ ถ้าจะเขียนมือบนกระดาษ')}
                style={{ width: '100%', marginTop: 6, padding: '10px 12px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border2)', background: 'var(--bg2-surf)', color: 'var(--text)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }} />
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6, marginBottom: 14, lineHeight: 1.6 }}>
                {tr("ออกใหม่ได้ทุกเมื่อ — ดึงจาก downtime/ของเสียที่บันทึกไว้ของกะนี้")} <b>{tr('ไม่ต้องเซฟไฟล์เก็บเอง')}</b>
                <br />{<><Icon glyph="📌" size="1em" /> {tr('ระบบ')}</>} <b>{tr('ออกเลขที่ใบและเก็บเนื้อใบไว้')}</b> (FM-PD1-019 {tr("เก็บ 1 ปี) — ครั้งต่อไปกดปุ่ม เลขที่ใบ เพื่อพิมพ์ใบเดิมซ้ำ")}
              </div>
          </Modal>
        );
      })()}
    </div>
  );
}

function Stat({ label, value, color, small }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontSize: small ? 12 : 16, fontWeight: 800, color }}>{value ?? 0}</div>
    </div>
  );
}

/* ── ของช่วยวาดของรายละเอียดกะ (redesign 2026-12-10) ── */
const fmtHm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
// เกณฑ์สีเดิมของแถว OEE/A/P/Q ในประวัติ (≥85 เขียว · ≥65 เหลือง · ต่ำกว่า = แดง) — ยกมาตรงตัว
const pctColor = (v) => ((v || 0) >= 85 ? 'var(--green)' : (v || 0) >= 65 ? 'var(--amber)' : 'var(--red)');
const fixBtnStyle = (done) => ({ fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap', cursor: 'pointer',
  borderRadius: 20, padding: '3px 10px',
  color: done ? 'var(--green)' : '#fff',
  background: done ? 'var(--green-dim)' : 'var(--amber)',
  border: done ? '1px solid var(--green-line)' : 'none' });

function Tile({ label, value, sub, color, big }) {
  return (
    <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '8px 12px', minWidth: 0,
      ...(big ? { gridRow: 'span 1' } : null) }}>
      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>{label}</div>
      <div style={{ fontSize: big ? 28 : 22, fontWeight: 900, color, lineHeight: 1.15, whiteSpace: 'nowrap' }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{sub}</div>}
    </div>
  );
}
