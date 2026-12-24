/* 📦 QualityDashboard ของหน้า /qa (แยกจาก `src/pages/QualityControl.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useContext, useState, useMemo, useEffect } from 'react';
import { ResponsiveContainer, LineChart, CartesianGrid, XAxis, YAxis, Tooltip, Line, BarChart, Bar, LabelList } from 'recharts';
import { chartAnim } from '../../utils/motion';
import usePageScope from '../../utils/usePageScope';   // 🔗 ขอบเขตของหน้า = URL ที่เดียว ทุกแท็บใช้ร่วม (30/11)
import { supabaseDR, supabase } from '../../supabaseClient';
import { fetchAllPages, fetchByIds } from '../../utils/fetchByIds';
import { UserContext } from '../../App';
import { orderProducedQty, QBIN_EMBED, isTrialDefect, isSuspectPending, defectQtyForP, defectQtyForQBase, defectQty, ppmOf, fmtPpm } from '../../utils/oee';
import { qaViewScope } from '../../utils/qaViewScope';
import { QA_DONE_IN } from '../../utils/qaDocStatus';
import LineSelect from '../../components/LineSelect';
import { loadLinesRes } from '../../utils/useProductionLines';
import { FitTick } from '../../components/StdBarChart';
import ParetoChart from '../../components/ParetoChart';
import { statusColor, toneOf } from '../../utils/statusTone';
import { classifyAbc } from '../../utils/pareto';
import SearchSelect from '../../components/SearchSelect';
import TimeRangeBar from '../../components/TimeRangeBar';
import useTimeRange from '../../utils/useTimeRange';
import { ALL, allOf } from '../../utils/filterLabels';
import { fmtAxis } from '../../utils/chartAxis';
import { tr as trI18n } from '../../utils/i18n';
import { getWorkDate } from '../../utils/workDate';
import QaBacklog from './QaBacklog';
import { KpiCard, cardSt, fmtD } from './shared';

/* running number เช่น NCR-202607-003 — ย้ายไป src/utils/qaDocNo.js (2026-08-04)
   ให้แท็บใบตรวจเรียกใช้ตัวเดียวกันได้โดยไม่เกิด circular import */

/* ════════════════════════════════════════════════════════════════════════
   TAB 1 — Dashboard คุณภาพ (PPM / FTT / Pareto จาก DR project)
   ════════════════════════════════════════════════════════════════════════ */
/* ⏱️ ปุ่มช่วงย้อนหลังย้ายไปแถบกลาง `<TimeRangeBar>` (30/60/90/120 · นับหัวนับท้ายถูกต้อง) — UI §6.16 */
/* ยอดผลิตจริงต่อใบงาน — สูตรบังคับของโปรเจค (audit 2026-09-02)
   🔴 เดิม `qty_ok ?? qty_actual ?? qty` ตกไปใช้ `qty` (= **เป้า**) กับใบที่ยังไม่ปิดและยังไม่กรอกยอด
      ⇒ ตัวหารพองเกินจริง → **PPM ต่ำกว่าความจริง / FTT สูงกว่าความจริง**
         ซึ่งเป็นตัวเลขที่อาจอ้างอิงกับลูกค้า และไหลไปโผล่บนฟอร์ม KPI ที่ปริ้นเซ็น */
const prodQty = orderProducedQty;   // เจ้าของสูตรอยู่ที่ utils/oee.js §6 — ห้ามเขียนซ้ำที่นี่

export function QualityDashboard() {
  const { role, lineId, sections, scopeIdx } = useContext(UserContext);
  const [allLines, setAllLines] = useState([]);
  // ขอบเขตไลน์ของภาพรวมผลิต/ของเสีย: leader → เฉพาะครอบครัวไลน์ตัวเอง (ไม่ให้เห็นทั้งโรงงานจนงง) ·
  // role ที่ถูกจำกัด sections → เฉพาะส่วนงาน · qa/manager/admin (sections ว่าง) → ทั้งโรงงานเหมือนเดิม
  // 👁 utils/qaViewScope — ส่วนงานที่ไม่มีไลน์ผลิต (QA) = ทั้งโรงงาน (เดิม 0 ไลน์ = แผงว่าง · 19/10)
  const scopedLineNames = useMemo(() => {
    const v = qaViewScope(allLines, { role, lineId, sections, scopeIdx });
    return v.names ? [...v.names] : null; // null = ไม่จำกัด
  }, [role, lineId, sections, allLines]);
  useEffect(() => { loadLinesRes().then(({ data }) => setAllLines(data || [])); }, []);
  /* ⏱️ ช่วงข้อมูล = แถบกลาง `<TimeRangeBar>` (UI §6.16)
     🔴 ของเดิม `daysAgoStr(30)` ให้ช่วง **31 วัน** ทั้งที่ปุ่มเขียนว่า "30 วัน"
        (นับหัวนับท้ายแล้วเกินไป 1) · หน้าอื่นอย่าง /workforce-insight ใช้ `daysAgoStr(29)` = 30 วันจริง
        ⇒ 2 จอเขียน "30 วัน" เหมือนกันแต่ดึงคนละช่วง · `presetRange()` ของกลางแก้ให้ตรงป้ายแล้ว
     · หน้านี้ไม่แบ่งถังเวลา (ไม่มีกราฟไล่ตามเวลา) ⇒ `scales={null}` ซ่อนปุ่มสเกล (ปุ่มตายแย่กว่าไม่มีปุ่ม) */
  const tr = useTimeRange();
  const { from, to } = tr;
  /* 🔗 30/11 (คำสั่ง user "แก้ให้ลิ้งกันทั้งหมดเลย") — ไลน์ที่กรอง = ขอบเขตของหน้า (URL ชุดกลาง)
     แท็บของหน้านี้ unmount เมื่อสลับ ⇒ เดิมกรองไลน์ไว้แล้วสลับแท็บ = หาย ต้องเลือกใหม่ทุกครั้ง */
  const pageScope = usePageScope();
  const lineFilter = pageScope.lineName;              // '' = ทุกไลน์
  const [productFilter, setProductFilter] = useState(''); // '' = ทุก product (คีย์ = mat_no)
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState([]);
  const [orders, setOrders] = useState([]);            // prod_orders ในช่วง (ต่อ product)
  const [defects, setDefects] = useState([]);
  /* 09/12 (คำสั่ง user "ตัวกรองเดียวกัน ข้อมูลต้องตรงกัน") — เดิมการ์ด NCR/CAPA นับทั้งหมดไม่สนช่วง/ไลน์
     ⇒ เก็บแถว (ไม่ใช่ตัวเลข) แล้วกรองไลน์ฝั่งจอ — `null` = โหลดไม่ได้ (การ์ดขึ้น —) */
  const [ncrRows, setNcrRows] = useState([]);
  const [capaRows, setCapaRows] = useState([]);
  /* ⚠️ คิวรีส่วนไหนล้ม/ไม่ครบ ต้องเขียนบนจอ — ห้ามโชว์ 0 เหมือน "ไม่มีของเสีย" (QC 05/10 · กฎความซื่อสัตย์ของจอ) */
  const [loadErr, setLoadErr] = useState([]);


  const sessById = useMemo(() => new Map(sessions.map(s => [s.id, s])), [sessions]);

  // กะที่แสดง (กรองไลน์) + product ที่อยู่ในกะเหล่านั้น
  const shownSessions = useMemo(
    () => lineFilter ? sessions.filter(s => s.line_name === lineFilter) : sessions,
    [sessions, lineFilter]
  );
  const shownSessIds = useMemo(() => new Set(shownSessions.map(s => s.id)), [shownSessions]);

  const lineOptions = useMemo(
    () => [...new Set(sessions.map(s => s.line_name).filter(Boolean))],
    [sessions]
  );
  // ตัวเลือก product = mat_no ของใบงานในกะที่แสดง (label = ชื่อชิ้นงาน)
  const productOptions = useMemo(() => {
    const m = new Map();
    orders.forEach(o => {
      if (!shownSessIds.has(o.session_id)) return;
      const key = o.mat_no || o.part_name;
      if (key && !m.has(key)) m.set(key, o.part_name || o.mat_no);
    });
    return [...m.entries()].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [orders, shownSessIds]);

  // เปลี่ยนไลน์แล้ว product ที่เลือกไม่อยู่ในลิสต์ → ล้าง
  useEffect(() => {
    if (productFilter && !productOptions.some(p => p.key === productFilter)) setProductFilter('');
  }, [productOptions, productFilter]);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      if (scopedLineNames && scopedLineNames.length === 0) { setSessions([]); setOrders([]); setDefects([]); setLoadErr([]); setLoading(false); return; }
      /* 🔴 เพดาน 1,000 แถว — กะปิดแล้ว 30 วัน = 968 แถว (วัดจริง 11/11/26) เหลือที่แค่ 32
         60 วัน = 1,406 · ปีนี้ = 2,514 ⇒ กดปุ่มย้อนหลัง/"ปีนี้" แล้วเดือนล่าสุดหายทันที
         (เรียง work_date ขึ้น ⇒ ตัดท้าย = ตัดเดือนที่คนเปิดดูพอดี) ⇒ ต้องแบ่งหน้า */
      const ssRun = () => {
        let q = supabaseDR.from('production_sessions')
          .select('id, work_date, line_name, shift, actual_qty, qty_ok, qty_ng, oee_q')
          .eq('status', 'closed').gte('work_date', from).lte('work_date', to);
        if (scopedLineNames) q = q.in('line_name', scopedLineNames);
        return q;
      };
      const ssPage = await fetchAllPages(ssRun, { orderBy: ['work_date', 'id'] });
      const ss = ssPage.rows;
      const ssErr = ssPage.error ? { message: ssPage.error } : (ssPage.truncated ? { message: 'กะเยอะเกินกว่าจะโหลดครบ — ย่อช่วงวันที่' } : null);
      const ids = (ss || []).map(s => s.id);
      // ⚠️ ห้าม .in('session_id', ids) ตรงๆ — 30 วันหลายไลน์ = หลายร้อยกะ → URL ยาวเกิน คิวรีล้มเหลว
      //    แล้ว FTT/PPM จะโชว์ "ไม่มีของเสีย" ทั้งที่มี (บั๊กชนิดเดียวกับ OEE Analytics 2026-08-20)
      const [ooRes, ddRes] = await Promise.all([
        /* ⚠️ ต้อง select `status` ด้วย ไม่งั้นใช้สูตรบังคับไม่ได้
           ⭐ 2026-09-09: เลิกกรอง `imported` ออก — เดิมกรองเพราะกลัวนับซ้ำกับแถวใหม่ของกะถัดไป
              แต่แถวของกะถัดไปถือแค่ "ยอดที่เหลือ" (qty − qty_actual) → บวกกันแล้วได้เป้าเดิมพอดี
              ส่วน `prodQty` ให้ imported = qty_actual อยู่แล้ว ⇒ กรองทิ้ง = ยอดผลิตหายจริง (oee.js §6)
              (ที่นี่ใช้ prodQty ล้วน ไม่ได้รวม o.qty ดิบ จึงไม่มีทางนับเป้าซ้ำ) */
        fetchByIds(ids, c => supabaseDR.from('prod_orders')
          .select('id, session_id, mat_no, part_name, qty, qty_ok, qty_actual, status')
          .not('status', 'in', '("cancelled")').in('session_id', c)),
        fetchByIds(ids, c => supabaseDR.from('defect_logs')
          .select(`session_id, prod_order_id, qty_ng, qty_suspect, qty_repair, is_trial, excl_from_q, dr_defect_types(name_th, color, excl_from_q), ${QBIN_EMBED}`).in('session_id', c)),
      ]);
      const oo = ooRes.rows, dd = ddRes.rows;
      // นับ NCR ค้างให้ตรงกับ scope ของ leader (ตัวเลข KPI จะได้ตรงกับรายการในแท็บ NCR)
      /* 09/12 — ตามช่วงของแถบ: NCR = "วันที่พบ" (`report_date`) อยู่ในช่วง และยังไม่ปิด ณ ตอนนี้
                 CAPA = "ครบกำหนด" (`due_date`) อยู่ในช่วง และเลยกำหนดแล้วยังไม่ปิด
         ไลน์ = กรองฝั่งจอตามตัวเลือกไลน์ (useMemo ด้านล่าง) · พาร์ท = ใบไม่ได้ผูก MAT ⇒ ไม่กรอง + เขียนบนจอ */
      const ncrQ = () => {
        let q = supabase.from('qa_ncr').select('id, line_name, report_date').not('status', 'in', QA_DONE_IN)
          .gte('report_date', from).lte('report_date', to);
        // 🔴 ใบไม่ระบุไลน์ต้องนับด้วย — ตรงกับรายการในแท็บ NCR (IN ไม่จับ NULL)
        if (scopedLineNames) q = q.or(`line_name.is.null,line_name.in.(${scopedLineNames.map(n => `"${n.replace(/"/g, '\\"')}"`).join(',')})`);
        return q;
      };
      const [ncrPage, capaPage] = await Promise.all([
        fetchAllPages(ncrQ, { maxPages: 1000 }),
        /* 🔴 ต้องกรองขอบเขตเหมือน NCR (เดิมนับทั้งโรงงาน = KPI ไม่ตรงรายการ) · ยกเลิก = ไม่ค้าง (qaDocStatus)
           ไลน์ของใบ = ของใบเอง → ถอยไปไลน์ของ NCR (เหมือน capaLineOf) · ไม่รู้ไลน์ = นับไว้ (ห้ามซ่อนใบเก่าที่ไม่ผูกไลน์) */
        fetchAllPages(() => supabase.from('qa_capa').select('id, due_date, status, line_name, qa_ncr(line_name)').not('status', 'in', QA_DONE_IN)
          .gte('due_date', from).lte('due_date', to), { maxPages: 1000 }),
      ]);
      const ncrErr = ncrPage.error ? { message: ncrPage.error } : (ncrPage.truncated ? { message: trI18n('โหลดไม่ครบ') } : null);
      const capaErr = capaPage.error ? { message: capaPage.error } : (capaPage.truncated ? { message: trI18n('โหลดไม่ครบ') } : null);
      const capas = capaPage.rows;
      if (!alive) return;
      const errs = [];
      if (ssErr) errs.push(`${trI18n("กะผลิต")}: ${ssErr.message}`);
      else if ((ss || []).length >= 1000) errs.push(trI18n("กะผลิตเกิน 1,000 กะ — ตัวเลขอาจไม่ครบ ลองย่อช่วงวันที่"));
      if (ooRes.error || ooRes.truncated) errs.push(`${trI18n("ใบผลิต")}: ${ooRes.error || trI18n('โหลดไม่ครบ')}`);
      if (ddRes.error || ddRes.truncated) errs.push(`${trI18n("ของเสีย")}: ${ddRes.error || trI18n('โหลดไม่ครบ')}`);
      if (ncrErr) errs.push(`NCR: ${ncrErr.message}`);
      if (capaErr) errs.push(`CAPA: ${capaErr.message}`);
      setLoadErr(errs);
      setSessions(ss || []);
      setOrders(oo || []);
      setDefects(dd || []);
      setNcrRows(ncrErr ? null : ncrPage.rows);
      const today = getWorkDate();
      const inScope = (c) => {
        const ln = c.line_name || c.qa_ncr?.line_name;
        return !scopedLineNames || !ln || scopedLineNames.includes(ln);
      };
      setCapaRows(capaErr ? null : (capas || []).filter(c => inScope(c) && c.due_date && c.due_date < today));
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [from, to, scopedLineNames]);

  /* การ์ด NCR/CAPA ตามตัวเลือกไลน์ — เลือกไลน์แล้ว ใบที่ไม่ระบุไลน์/ไลน์อื่น ไม่ใช่ของไลน์นี้ */
  const capaLine = (c) => c.line_name || c.qa_ncr?.line_name || '';
  const ncrOpen = ncrRows == null ? null
    : (lineFilter ? ncrRows.filter(n => n.line_name === lineFilter) : ncrRows).length;
  const capaOverdue = capaRows == null ? null
    : (lineFilter ? capaRows.filter(c => capaLine(c) === lineFilter) : capaRows).length;
  const noPartNote = productFilter ? ` · ${trI18n('ไม่กรองตามชิ้นงาน (ใบไม่ได้ผูก MAT)')}` : '';

  const stat = useMemo(() => {
    const byDate = new Map(), byLine = new Map(), byType = new Map();
    const addDate = (k, t, g) => { const c = byDate.get(k) || { total: 0, ng: 0 }; c.total += t; c.ng += g; byDate.set(k, c); };
    const addLine = (k, t, g) => { const c = byLine.get(k) || { total: 0, ng: 0 }; c.total += t; c.ng += g; byLine.set(k, c); };
    const addType = (d) => {
      const name = d.dr_defect_types?.name_th || 'ไม่ระบุ';
      const cur = byType.get(name) || { qty: 0, color: d.dr_defect_types?.color || '#6b7280' };
      cur.qty += (d.qty_ng || 0) + (d.qty_suspect || 0); byType.set(name, cur);
    };
    let total = 0, ng = 0, pendingSuspect = 0;
    /* ของสงสัยที่ QA ยังไม่ตัดสิน — ไม่นับใน NG/PPM (defectQty) แต่ต้องเขียนบนจอว่ารอกี่ชิ้น (oee.js §7.1) */
    const notePending = (d) => { if (!isTrialDefect(d) && isSuspectPending(d)) pendingSuspect += Number(d.qty_suspect) || 0; };
    /* 🔴 ฐานของ FTT = **ยอดผลิต** (ทุกชิ้นที่เครื่องทำออกมา · oee.js §7.2.2) ไม่ใช่ "ยอดสแกน + ของเสีย"
       FTT = ชิ้นที่ผ่านฉลุยรอบแรก ÷ ชิ้นที่เข้ากระบวนการ ⇒ ของสงสัย/ของส่งซ่อม **ไม่ได้ผ่านรอบแรก**
       ต้องอยู่ในตัวหาร แม้ภายหลัง QA จะเคลียร์ว่าใช้ได้ (เคสจริง Line 61 11/11: 445/475 = 93.7%
       ไม่ใช่ 100%) · `defectQtyForQBase` ตัดงานทดลองออกให้เข้าคู่กับตัวหัก `defectQty` ด้านล่าง */
    let basePcs = 0;
    /* 🔴 คนละตัวกับ `basePcs` — อันนี้คือ **"ยอดผลิต" ที่โชว์บนจอ** จึง **นับงานทดลองด้วย**
       (เครื่องทำมันออกมาจริง) ส่วนฐาน FTT ตัดงานทดลองออก · §7.2.2 "2 ตัวนี้คนละคำถาม ห้ามสลับ" */
    let pcsAll = 0;

    if (productFilter) {
      // ── ระดับ product: ยอดผลิตจากใบงานของ product นั้น · NG จาก defect ที่ผูกใบงาน ──
      const oInScope = orders.filter(o => shownSessIds.has(o.session_id) && (o.mat_no || o.part_name) === productFilter);
      const orderIds = new Set(oInScope.map(o => o.id));
      oInScope.forEach(o => {
        const s = sessById.get(o.session_id); if (!s) return;
        const t = prodQty(o); total += t; basePcs += t; pcsAll += t;
        addDate(s.work_date, t, 0); addLine(s.line_name || '—', t, 0);
      });
      defects.forEach(d => {
        if (!d.prod_order_id || !orderIds.has(d.prod_order_id)) return;
        addType(d);   // พาเรโตเห็นทุกอย่าง (รวมงานทดลอง/สงสัย) — เหมือนทางไม่กรองสินค้า
        pcsAll += defectQtyForP(d);        // "ยอดผลิต" นับทุกชิ้นที่เครื่องทำออกมา รวมงานทดลอง
        /* 🔴 สูตรเดียวกับทางไม่กรองสินค้า (QC 05/10) — เดิมใช้ qty_ng ดิบ ⇒ กดกรองสินค้าแล้ว
           งานทดลองถูกนับ + ของสงสัยที่ QA ตัดสินว่าเสียหาย = เลขเปลี่ยนแค่เพราะกดตัวกรอง */
        if (isTrialDefect(d)) return;
        notePending(d);
        basePcs += defectQtyForQBase(d);
        const s = sessById.get(d.session_id); const g = defectQty(d); ng += g;
        if (s) { addDate(s.work_date, 0, g); addLine(s.line_name || '—', 0, g); }
      });
    } else {
      // ── ระดับกะ (เดิม): actual_qty + qty_ng ของ session + defect logs ──
      const shownDefects = lineFilter ? defects.filter(d => shownSessIds.has(d.session_id)) : defects;
      // NG ยึด defect_logs เป็นหลัก (คอลัมน์ session.qty_ng คือ rollup ของ defect_logs ที่ stamp ตอนปิดกะ
      // — บวกทั้งสองเข้าด้วยกัน = นับซ้ำ 2 เท่า ทำให้ PPM สูงเกินจริง/FTT ต่ำเกินจริง · แก้ 2026-08-05)
      // นับ qty_suspect ด้วยให้ตรงกับพาเรโตในหน้าเดียวกัน + กฎ Q ที่ต้นทาง (computeOEE นับ suspect เป็นของเสีย)
      const defBySession = new Map();
      // ⚠️ FTT/PPM = คุณภาพของไลน์ผลิต → ไม่นับ "งานทดลอง" (มาตรฐานเดียวกับ %Q ใน OEE · 2026-08-17)
      //    แต่พาเรโตประเภทของเสีย (addType) ยังนับครบทุกรายการ — งานทดลองก็เป็นของเสียจริงที่ต้องเห็น
      /* ⚠️ ต้องแยก "กะนี้มีแถวของเสียไหม" ออกจาก "กะนี้มี NG ที่นับไหม"
         เดิมใช้ defBySession.has() ตัดสิน → กะที่ของเสีย **ทุกแถว** เป็นงานทดลอง จะไม่มี key ใน Map
         แล้วตกไป fallback s.qty_ng ซึ่งเป็น rollup ที่รวมงานทดลองไว้ครบ = ของที่เพิ่งกรองออก
         กลับเข้ามาทางประตูหลัง (วัดแล้ว PPM สูงเกินจริงได้ถึง 10 เท่า) */
      const sessHasDefect = new Set();
      shownDefects.forEach(d => {
        sessHasDefect.add(d.session_id);
        notePending(d);
        if (!isTrialDefect(d)) defBySession.set(d.session_id, (defBySession.get(d.session_id) || 0) + defectQty(d));
        basePcs += defectQtyForQBase(d);
        pcsAll  += defectQtyForP(d);
        addType(d);
      });
      shownSessions.forEach(s => {
        const t = s.actual_qty || 0;
        const g = sessHasDefect.has(s.id) ? (defBySession.get(s.id) || 0) : (s.qty_ng || 0);
        total += t; ng += g; basePcs += t; pcsAll += t;
        addDate(s.work_date, t, g); addLine(s.line_name || '—', t, g);
      });
    }

    const ppmTrend = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, v]) => ({ date: fmtD(date), ppm: ppmOf(v.ng, v.total), ng: v.ng }));
    const lineRows = [...byLine.entries()]
      .map(([line, v]) => ({ line, ng: v.ng, ppm: ppmOf(v.ng, v.total) }))
      .sort((a, b) => b.ng - a.ng).slice(0, 12);
    /* 📊 Pareto — ผ่าน `classifyAbc` + `<ParetoChart>` เหมือนทุกพาเรโตในระบบ (23/09 ก้อน C)
       เดิมหน้านี้ประกอบเอง (Recharts ComposedChart + เรียง + คิด % สะสมเอง) ⇒ 2 ปัญหา:
       1. **ตัด `.slice(0, 10)` ก่อนคิด % สะสม** ⇒ เส้นสะสมจบ 100% ที่ประเภทที่ 10 ทั้งที่
          ของจริงยังมีประเภทที่ 11+ เหลืออยู่ = จอบอกว่า "10 ประเภทนี้คือของเสียทั้งหมด" ซึ่งไม่จริง
          (`collapseTail` ของ ParetoChart ยุบหางเป็นแท่ง "อื่นๆ" ตามมาตรฐาน → 100% จริง)
       2. **ทาแท่งด้วยสีประจำประเภทของเสีย** (`v.color` จากทะเบียน taxonomy) ⇒ แท่งเขียว/เหลือง/แดง
          เรียงกันโดยที่สีไม่ได้แปลว่าหนักเบา — ชน §6.17 ข้อ 1 · มาตรฐานพาเรโตใช้สี **ABC**
          (A แดง = 80% แรกต้องแก้ก่อน · B ส้ม · C เทา) ซึ่งสีสื่อ "ลำดับความสำคัญ" จริงๆ */
    const pareto = classifyAbc(
      [...byType.entries()].map(([name, v]) => ({ name, qty: v.qty })).filter(p => p.qty > 0),
      (p) => p.qty,
    );
    return {
      total, ng, pendingSuspect, pcsAll: Math.max(pcsAll, total + ng),
      /* total = ยอดสแกน = "ของดี" ล้วน (กฎ Q "การ์ดที่สแกน = ของดีล้วน" 2026-08-02)
         · PPM มีสูตรที่เดียว `ppmOf()` — ตัวหารเป็น **ยอดสแกนดี** ตามกฎ §7.3 (16/11) ห้ามแก้ที่นี่
         · FTT ตัวหาร = **ยอดผลิต** (27/11 · §7.2.2) — `Math.max` กันเคสที่ของเสียมาจาก rollup
           ของกะ (ไม่มีแถว `defect_logs`) ซึ่งไม่ได้ถูกนับเข้า `basePcs` ⇒ ฐานห้ามต่ำกว่าของเสียที่หัก */
      ppm: ppmOf(ng, total),
      ftt: (() => { const base = Math.max(basePcs, total + ng);
        return base ? +(total / base * 100).toFixed(2) : null; })(),
      ppmTrend, lineRows, pareto,
    };
  }, [shownSessions, shownSessIds, sessById, orders, defects, lineFilter, productFilter]);


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <TimeRangeBar
        scale={tr.scale} from={from} to={to} today={tr.today} scales={null}
        onFrom={tr.setFrom} onTo={tr.setTo} onView={tr.setView}
        /* 🧹 ตัวกรองไลน์/ชิ้นงานอยู่ใน state (ไม่ขึ้น URL) ⇒ ส่ง onClear ให้ปุ่มกลางล้างให้ด้วย
           เดิมวาดปุ่มของตัวเองไว้ในแถบ — ถอดออกแล้ว ใช้ปุ่มกลางตัวเดียว (22/10) */
        onClear={() => { pageScope.setLineName(''); setProductFilter(''); }}
      >
        {/* ตัวเลือก = ชื่อไลน์ที่มีกะในช่วงนี้ — วาดผ่าน <LineSelect> ให้ได้ลำดับ/หัวกลุ่มส่วนงานชุดเดียวกับทุกหน้า
            (2026-10-01 · เดิม select ธรรมดาเรียง localeCompare = คนละลำดับกับหน้าอื่น)
            · ไลน์ปลดระวางที่ยังมีกะในช่วงนี้ต้องเลือกได้ (includeRetired) · ชื่อที่ไม่อยู่ในทะเบียน = กลุ่มท้าย ห้ามหาย */}
        <span className="filter-label">{trI18n('ไลน์')}</span>
        <LineSelect lines={allLines.filter(l => lineOptions.includes(l.name))} includeRetired
          value={lineFilter} onChange={(v) => pageScope.setLineName(v, allLines)} placeholder={ALL.line} extraAt="end"
          extraGroups={[{ label: trI18n("ไม่อยู่ในทะเบียนไลน์"), options: lineOptions.filter(n => !allLines.some(l => l.name === n)).map(n => ({ value: n })) }]} />
        <span className="filter-label">{trI18n('ชิ้นงาน')}</span>
        <SearchSelect value={productFilter || ''} placeholder={allOf('ชิ้นงาน')} style={{ minWidth: 200, maxWidth: 320 }}
          options={productOptions.map(p => ({ id: p.key, label: p.label, sub: p.key !== p.label ? p.key : '', keywords: p.key }))}
          onChange={({ id }) => setProductFilter(id)} />
        {loading && <span className="filter-count">{trI18n('กำลังโหลด…')}</span>}
      </TimeRangeBar>

      {loadErr.length > 0 && (
        <div role="alert" style={{ padding: '8px 12px', borderRadius: 'var(--r-md)', border: '1px solid #e05252', color: '#e05252', fontSize: 12.5, fontWeight: 700 }}>
          ⚠️ {trI18n("ข้อมูลบางส่วนโหลดไม่สำเร็จ — ตัวเลขด้านล่างอาจต่ำกว่าจริง")}: {loadErr.join(' · ')}
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {/* 🚦 สีทุกใบมาจาก `statusTone` ชุดเดียวกับทั้งระบบ (23/09) — เดิมตั้ง hex เอง 6 จุด
            และ **ยอดผลิต/NG ถูกทาเขียวเมื่อ 0** ทั้งที่ "ผลิต 0 ชิ้น" ไม่ใช่เรื่องดี
            (0 ของ NG = ดีจริง · 0 ของยอดผลิต = ยังไม่มีข้อมูล ⇒ คนละเรื่อง ห้ามใช้สีเดียวกัน)
            เกณฑ์ PPM/FTT ที่หน้านี้ตั้งเอง เขียนกำกับไว้ใน `sub` แล้ว (UI §6.18 ข้อ 5) */}
        {/* 🔴 "ยอดผลิต" = ทุกชิ้นที่เครื่องทำออกมา ไม่ใช่ยอดสแกน (oee.js §7.2.2 · คำสั่ง user 25/11)
            ⇒ ของดีย้ายไปอยู่บรรทัดใต้ **ห้ามปล่อยให้การ์ดเดียวตอบ 2 ความหมาย** */}
        <KpiCard label={trI18n('ยอดผลิตรวม')} value={stat.pcsAll.toLocaleString()} unit={trI18n("ชิ้น")}
          sub={`${trI18n('ดี')} ${stat.total.toLocaleString()}${stat.pcsAll > stat.total ? ` · ${trI18n('ยังไม่ใช่ของดี')} ${(stat.pcsAll - stat.total).toLocaleString()}` : ''} · ${productFilter ? `${trI18n("ชิ้นงาน")}: ${productOptions.find(p => p.key === productFilter)?.label || productFilter}` : `${shownSessions.length} ${trI18n("กะที่ปิดแล้ว")}${lineFilter ? ` · ${lineFilter}` : ''}`}`} />
        <KpiCard label={trI18n('ของเสียรวม (NG)')} value={stat.ng.toLocaleString()} unit={trI18n("ชิ้น")}
          color={statusColor(toneOf({ value: stat.ng, zeroIsGood: true }))}
          sub={`${stat.pcsAll > 0 ? `${trI18n("จากผลิตจริง")} ${stat.pcsAll.toLocaleString()} ${trI18n("ชิ้น")}` : trI18n('ยังไม่มีข้อมูล')}${stat.pendingSuspect ? ` · ⏳ ${trI18n("ของสงสัยรอ")} QA ${stat.pendingSuspect.toLocaleString()} ${trI18n("ชิ้น (ยังไม่นับ — PPM/FTT ยังไม่สรุป")})` : ''}`} />
        {/* 🔢 PPM = ชิ้นต่อล้าน ⇒ จำนวนเต็มเสมอ (`fmtPpm` · oee.js §7.3 · feedback 16/11)
            ยอดผลิตยังไม่ถูกบันทึกแต่มีของเสีย = คิดไม่ได้ ⇒ ขีด **พร้อมเขียนเหตุบนจอ** ห้ามโชว์ 1,000,000 */}
        <KpiCard primary label={trI18n('PPM — ของเสียต่อล้านชิ้น')} value={stat.ppm != null ? fmtPpm(stat.ppm) : null}
          color={stat.ppm == null ? 'var(--text)'
            : statusColor(stat.ppm <= 500 ? 'good' : stat.ppm <= 3000 ? 'warn' : 'bad')}
          sub={stat.ppm == null && stat.ng > 0
            ? trI18n('คิดไม่ได้ — มีของเสียแต่ยังไม่มียอดผลิตในช่วงนี้')
            : trI18n('เกณฑ์จอนี้: เขียว ≤ 500 · เหลือง ≤ 3,000')} />
        <KpiCard label="FTT (First Time Through)" value={stat.ftt != null ? `${stat.ftt}%` : null}
          color={stat.ftt == null ? 'var(--text)'
            : statusColor(stat.ftt >= 99 ? 'good' : stat.ftt >= 97 ? 'warn' : 'bad')}
          sub={`${trI18n('ผ่านรอบแรก ÷ ยอดผลิต')} · ${trI18n('เกณฑ์จอนี้: เขียว ≥ 99% · เหลือง ≥ 97%')}`} />
        <KpiCard label={trI18n('NCR เปิดค้าง')} value={ncrOpen} unit={trI18n("ใบ")}
          color={statusColor(toneOf({ value: ncrOpen, zeroIsGood: true, over: 'warn' }))} sub={`${trI18n('พบในช่วงที่เลือก · ยังไม่ปิด')}${noPartNote}`} />
        <KpiCard label={trI18n('CAPA เกินกำหนด')} value={capaOverdue} unit={trI18n("ใบ")}
          color={statusColor(toneOf({ value: capaOverdue, zeroIsGood: true }))} sub={`${trI18n('ครบกำหนดในช่วงที่เลือก · เลยแล้วยังไม่ปิด')}${noPartNote}`} />
      </div>

      <QaBacklog scopeNames={scopedLineNames} lineFilter={lineFilter} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 14 }}>
        <div style={cardSt}>
          <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 10 }}>{trI18n('แนวโน้ม PPM รายวัน')}</div>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={stat.ppmTrend} margin={{ top: 6, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
              <YAxis tickFormatter={fmtAxis} width="auto" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
              <Tooltip contentStyle={{ background: 'var(--card-surf)', border: '1px solid var(--border2)', borderRadius: 8, fontSize: 12 }} />
              <Line {...chartAnim()} type="monotone" dataKey="ppm" name="PPM" stroke="var(--red)" strokeWidth={2} dot={{ r: 2.5 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div style={cardSt}>
          <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 10 }}>{trI18n('ของเสียรายไลน์ (Top 12)')}</div>
          {stat.lineRows.length === 0 ? (
            <div style={{ color: 'var(--muted)', fontSize: 12, padding: 30, textAlign: 'center' }}>{trI18n('ไม่มีข้อมูล')}</div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={stat.lineRows} margin={{ top: 14, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="line" tick={<FitTick gap={12} />} interval={0} />
                <YAxis tickFormatter={fmtAxis} width="auto" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                <Tooltip contentStyle={{ background: 'var(--card-surf)', border: '1px solid var(--border2)', borderRadius: 8, fontSize: 12 }}
                  formatter={(v, name) => [name === 'PPM' ? Number(v).toLocaleString() : v, name]} />
                <Bar {...chartAnim()} dataKey="ng" name="NG (ชิ้น)" fill="var(--red)" fillOpacity={0.26} stroke="var(--red)" strokeWidth={1.35} radius={2.5} maxBarSize={44}>
                  <LabelList dataKey="ppm" position="top" formatter={v => v ? `${Number(v).toLocaleString()} ppm` : ''} style={{ fontSize: 11, fill: 'var(--muted)' }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* 📊 พาเรโตอยู่ "นอกกริด" เป็นบล็อกเต็มความกว้างของตัวเอง — แท่งเยอะ + ป้ายภาษาไทยยาว
          บีบลง 1 ใน 3 ของจอแล้วอ่านป้ายไม่ออก (กฎเดียวกับ A·P·Q ที่ /oee-analytics)
          ⚠️ ห้ามย้ายกลับเข้ากริดแล้วใส่ `gridColumn: '1 / -1'` — auto-fit จะดันมันลงบรรทัดใหม่
          แล้ว**เหลือช่องว่างครึ่งแถวข้างบน** (ลองแล้ว 23/09 · ผิดกฎ "ห้ามเหลือขอบข้างว่างเยอะ") */}
      <div style={{ ...cardSt, marginTop: 14 }}>
        <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 10 }}>{trI18n('Pareto ของเสียตามประเภท (NG + Suspect)')}</div>
        {stat.pareto.length === 0 ? (
          <div style={{ color: 'var(--muted)', fontSize: 12, padding: 30, textAlign: 'center' }}>{trI18n('ไม่มีข้อมูลของเสียในช่วงนี้')}</div>
        ) : (
          <ParetoChart rows={stat.pareto} unit={trI18n("ชิ้น")} height={300} look="std" />
        )}
      </div>
    </div>
  );
}
