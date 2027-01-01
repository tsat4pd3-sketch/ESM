/* 📋 แท็บ `ExportTab` ของหน้า /daily-report (แยกจาก `src/pages/DailyReport.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · แท็บ Live + สลับแท็บอยู่ที่ DailyReport.jsx */
import { useContext, useMemo, useState, useEffect } from 'react';
import { supabaseDR } from '../../supabaseClient';
import { UserContext } from '../../App';
import { fmtDate, fmtDateTimeFull } from '../../utils/dateFormat';
import { toast } from '../../components/Toast';
import tsLogoUrl from '../../assets/TS logo.png';
import { lineScope } from '../../utils/sectionScope';
import { fetchAllPages } from '../../utils/fetchByIds';
import { getDocForm, fullCode } from '../../utils/docForms';
import { downloadCsvDoc, csvText } from '../../utils/csvDoc';
import { dtCategoryOf, producedTotalCount, sessionTotalCount } from '../../utils/oee';
import { ALL } from '../../utils/filterLabels';
import LineSelect from '../../components/LineSelect';
import useProductionLines, { loadLinesRes } from '../../utils/useProductionLines';
import { tr } from '../../utils/i18n';
import Icon from '../../components/Icon';

// โหลดโลโก้บริษัทเป็น base64 ครั้งเดียวต่อ URL สำหรับฝัง PDF
// รับ url เพื่อรองรับโลโก้ที่อัปโหลดทับในทะเบียนเอกสาร (doc_forms.logo_url) — ไม่ส่ง = โลโก้ TS ทางการ
const logoDataUrlCache = new Map();
function getTsLogoDataUrl(url = tsLogoUrl) {
  const key = url || tsLogoUrl;
  if (!logoDataUrlCache.has(key)) {
    logoDataUrlCache.set(key, fetch(key)
      .then(r => r.blob())
      .then(blob => new Promise(resolve => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(blob);
      }))
      .catch(() => null));
  }
  return logoDataUrlCache.get(key);
}

/* ═══════════════════════════════════════════════════════════════
   EXPORT TAB
═══════════════════════════════════════════════════════════════ */
export function ExportTab() {
  const { role, lineId: userLineId, sections: scopeSecs = [], scopeIdx } = useContext(UserContext);
  // คีย์เนื้อหาแทน array ใน deps ของตัวโหลด — เหตุผลเต็มดูที่ scopeKey ตัวแรกในไฟล์นี้
  const scopeKey = useMemo(() => [...scopeSecs].sort().join('|'), [scopeSecs]);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const firstOfMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`; };

  const [filter, setFilter]       = useState({ date_from: firstOfMonth(), date_to: today(), line_name: '' });
  const [lineNames, setLineNames] = useState([]);
  const allLines = useProductionLines();   // ทะเบียนไลน์ (ให้ dropdown มีลำดับชั้น)
  const [allowedLineNames, setAllowedLineNames] = useState(null); // null = ไม่จำกัด (admin/manager/qa/...)
  const [loading, setLoading]     = useState(false);
  const [preview, setPreview]     = useState(null); // { type, rows, cols }

  useEffect(() => {
    loadLinesRes()
      .then(({ data }) => {
        const ln = data || [];
        const normSection = (s) => (s || '').trim().toLowerCase();
        const pcm = {};
        ln.forEach(l => { if (l.parent_line_name) (pcm[l.parent_line_name] ||= []).push(l.name); });
        /* 🔭 ของกลาง `lineScope()` (QC audit 09/11) — เกณฑ์เดียวกับแท็บประวัติ/จอสด */
        const sc = lineScope({ role, lineId: userLineId, sections: scopeSecs, lines: ln, scopeIdx });
        const allowed = sc.unlimited ? null : sc.names;
        setAllowedLineNames(allowed);
        setLineNames(allowed ?? ln.map(l => l.name));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scopeKey (string) แทน scopeSecs ดูหมายเหตุที่ scopeKey
  }, [role, scopeKey, userLineId]);

  // ── fetch all raw data ──────────────────────────────────────────
  const fetchData = async () => {
    setLoading(true);
    /* 🔴 เพดาน 1,000 แถว — ช่องวันที่ของแท็บนี้พิมพ์เองได้อิสระ · กะปิดแล้ว 1 เดือน = 968 แถว
       (วัดจริง 11/11/26) ⇒ เลือก 2 เดือนขึ้นไป = ตัดเงียบ และเรียง work_date ขึ้น ⇒ **วันท้ายช่วงหาย**
       ของที่ออกจากแท็บนี้คือ Excel/CSV ที่เอาไปใช้งานจริง ⇒ ยอดขาดโดยไม่มีอะไรบอก = รับไม่ได้ */
    const run = () => {
      let q = supabaseDR.from('production_sessions')
        .select(`*, dr_products(name, cycle_time_sec, target_per_shift),
                 prod_orders(*),
                 downtime_logs(*, dr_downtime_types(name_th, category, planned_cap_min)),
                 defect_logs(*, dr_defect_types(name_th))`)
        .eq('status', 'closed')
        .gte('work_date', filter.date_from)
        .lte('work_date', filter.date_to);
      if (filter.line_name) q = q.eq('line_name', filter.line_name);
      if (allowedLineNames) q = q.in('line_name', allowedLineNames.length ? allowedLineNames : ['__none__']);
      return q;
    };
    const { rows, error, truncated } = await fetchAllPages(run, { orderBy: ['work_date', 'shift', 'id'] });
    setLoading(false);
    if (error) { toast.error(error); return null; }
    // ชนเพดานหน้า = ข้อมูลไม่ครบ **ห้ามปล่อยให้ export ออกไปเงียบๆ**
    if (truncated) { toast.error(tr("ช่วงวันที่กว้างเกินกว่าจะโหลดครบ — ย่อช่วงลงก่อน export (ตัวเลขจะขาด)")); return null; }
    return rows;
  };

  // ── build datasets ─────────────────────────────────────────────
  const buildKanban = (sessions) => sessions.flatMap(s =>
    (s.prod_orders || []).map(o => ({
      'วันที่': fmtDate(s.work_date),
      'ไลน์': s.line_name,
      'กะ': s.shift === 'day' ? 'เช้า' : 'ดึก',
      'PROD.NO': o.prod_no || '',
      'MAT.NO': o.mat_no || '',
      'Part Name': o.part_name || '',
      'P.NO': o.p_no || '',
      'Customer': o.customer || '',
      'Qty แผน': o.qty || 0,
      'Qty OK': o.qty_ok ?? '',
      'สถานะ': o.status === 'confirmed' ? 'ปิดแล้ว' : o.status === 'carry_over' ? 'ยกยอด (รอกะถัดไปรับ)' : o.status === 'imported' ? 'ส่งกะถัดไปแล้ว' : o.status === 'open' ? tr("กำลังผลิต") : o.status,
      'ยิงย้อนหลัง': o.is_backfill ? 'ใช่' : '',
      'เปิดโดย': o.opened_by || '',
      'เวลาเปิด': o.opened_at ? fmtDateTimeFull(new Date(o.opened_at)) : '',
      'เวลาปิด': o.confirmed_at ? fmtDateTimeFull(new Date(o.confirmed_at)) : '',
    }))
  );

  const buildOutput = (sessions) => sessions.map(s => {
    const totalDT     = (s.downtime_logs || []).reduce((a, d) => a + (d.duration_min || 0), 0);
    const unplanDT    = (s.downtime_logs || []).filter(d => dtCategoryOf(d) !== 'planned').reduce((a, d) => a + (d.duration_min || 0), 0);
    const planDT      = totalDT - unplanDT;
    // NG ยึด defect_logs (session.qty_ng เป็น rollup ตัวเดียวกัน — บวกซ้ำ = 2 เท่า · แก้ 2026-08-05)
    const dfRows      = s.defect_logs || [];
    const ngQty       = dfRows.length ? dfRows.reduce((a, d) => a + (d.qty_ng || 0) + (d.qty_suspect || 0), 0) : (s.qty_ng || 0);
    // ยอดดี = ยอดสแกน ห้ามลบ NG ซ้ำ (กฎ Q 2026-08-02 — การ์ดที่สแกนปิดคือของดีล้วน)
    const okQty       = s.qty_ok ?? (s.actual_qty || 0);
    /* 🔴 "ยอดผลิตรวม" = ทุกชิ้นที่เครื่องทำออกมา (oee.js §7.2.2) — เดิมใส่ `actual_qty`
       ซึ่งเท่ากับช่อง "ยอดดี (OK)" ข้างๆ เป๊ะ ⇒ ไฟล์ export มี 2 คอลัมน์เลขเดียวกัน
       · มีแถวของเสีย = คิดจากแถว (แม่นกว่า) · ไม่มี = ใช้ rollup ที่ stamp ไว้ (ยอดผลิตไม่ขยับตอน QA ตัดสิน) */
    const totalPcs    = dfRows.length ? producedTotalCount(s.actual_qty, dfRows) : sessionTotalCount(s);
    return {
      'วันที่': fmtDate(s.work_date),
      'ไลน์': s.line_name,
      'กะ': s.shift === 'day' ? 'เช้า' : 'ดึก',
      'สินค้า': s.dr_products?.name || '',
      'เวลาเริ่ม': s.start_time || '',
      'เวลาสิ้นสุด': s.end_time || '',
      'ยอดผลิตรวม': totalPcs,
      'ยอดดี (OK)': okQty,
      'ยอดเสีย (NG)': ngQty,
      'Downtime รวม (นาที)': +totalDT.toFixed(1),
      'Unplanned DT (นาที)': +unplanDT.toFixed(1),
      'Planned DT (นาที)': +planDT.toFixed(1),
      'OEE (%)': s.oee != null ? +Number(s.oee).toFixed(1) : '',
      'A (%)': s.oee_a != null ? +Number(s.oee_a).toFixed(1) : '',
      'P (%)': s.oee_p != null ? +Number(s.oee_p).toFixed(1) : '',
      'Q (%)': s.oee_q != null ? +Number(s.oee_q).toFixed(1) : '',
      'เปิดกะโดย': s.opened_by_name || '',
      'ปิดกะโดย': s.closed_by_name || '',
    };
  });

  // หมายเหตุ: A/P/Q/OEE ใช้ค่าที่บันทึกไว้แล้วใน production_sessions (oee_a/oee_p/oee_q/oee)
  // ซึ่งคำนวณตอนปิดกะจาก computeOEE() — คิดรวมเวลาเปิด-ปิดกะจริง, break policy, และ CT ต่อ MAT.NO แล้ว
  // ห้าม recalculate ที่นี่ด้วยสมมติฐานกะ 12 ชม. คงที่ ไม่งั้นจะได้เลขไม่ตรงกับหน้า Output/Dashboard/OEEAnalytics
  const buildOEE = (sessions) => {
    const rows = [];
    for (const s of sessions) {
      const dts = s.downtime_logs || [];
      const unplanDT = dts.filter(d => dtCategoryOf(d) !== 'planned').reduce((a, d) => a + (d.duration_min || 0), 0);
      const planDT   = dts.filter(d => dtCategoryOf(d) === 'planned').reduce((a, d) => a + (d.duration_min || 0), 0);
      const dfR2     = s.defect_logs || [];   // NG ยึด defect_logs — บวก session.qty_ng ซ้ำ = 2 เท่า (แก้ 2026-08-05)
      const ngQty    = dfR2.length ? dfR2.reduce((a, d) => a + (d.qty_ng || 0) + (d.qty_suspect || 0), 0) : (s.qty_ng || 0);
      /* 🔴 "ยอดผลิต" = ทุกชิ้นที่เครื่องทำออกมา (oee.js §7.2.2) ไม่ใช่ยอดสแกน
         มีแถวของเสีย = คิดจากแถว · ไม่มี = rollup ที่ stamp ไว้ (ยอดผลิตไม่ขยับตอน QA ตัดสิน) */
      const totalQty = dfR2.length ? producedTotalCount(s.actual_qty, dfR2) : sessionTotalCount(s);
      const ctSec    = s.dr_products?.cycle_time_sec || 0;

      // Main OEE row
      rows.push({
        'วันที่': fmtDate(s.work_date),
        'ไลน์': s.line_name,
        'กะ': s.shift === 'day' ? 'เช้า' : 'ดึก',
        'สินค้า': s.dr_products?.name || '',
        'Cycle Time (วิ)': ctSec || '',
        'Unplanned DT (นาที)': +unplanDT.toFixed(1),
        'Planned DT (นาที)': +planDT.toFixed(1),
        'ยอดผลิต': totalQty,
        'ดี (OK)': s.qty_ok ?? (s.actual_qty || 0),
        'NG': ngQty,
        'A (%)': s.oee_a != null ? +Number(s.oee_a).toFixed(1) : '',
        'P (%)': s.oee_p != null ? +Number(s.oee_p).toFixed(1) : '',
        'Q (%)': s.oee_q != null ? +Number(s.oee_q).toFixed(1) : '',
        'OEE (%)': s.oee != null ? +Number(s.oee).toFixed(1) : '',
      });

      // Downtime detail rows (indented)
      for (const d of dts) {
        rows.push({
          'วันที่': '',
          'ไลน์': '',
          'กะ': '  └ DT',
          'สินค้า': d.dr_downtime_types?.name_th || 'ไม่ระบุ',
          'Cycle Time (วิ)': dtCategoryOf(d) === 'planned' ? 'Planned' : 'Unplanned',
          'Unplanned DT (นาที)': '',
          'Planned DT (นาที)': '',
          'ยอดผลิต': '',
          'ดี (OK)': '',
          'NG': '',
          'A (%)': '',
          'P (%)': '',
          'Q (%)': d.duration_min != null ? +Number(d.duration_min).toFixed(1) + (' ' + tr('นาที')) : '',
          'OEE (%)': d.description || '',
        });
      }
    }
    return rows;
  };

  const buildDowntime = (sessions) => sessions.flatMap(s =>
    (s.downtime_logs || []).map(d => ({
      'วันที่': fmtDate(s.work_date),
      'ไลน์': s.line_name,
      'กะ': s.shift === 'day' ? 'เช้า' : 'ดึก',
      'ประเภท': d.dr_downtime_types?.name_th || 'ไม่ระบุ',
      'หมวด': dtCategoryOf(d) === 'planned' ? 'ในแผน' : 'นอกแผน',
      'ระยะเวลา (นาที)': d.duration_min != null ? +Number(d.duration_min).toFixed(1) : '',
      'เครื่องจักร': d.machine_no || '',
      'รายละเอียด': d.description || '',
      'เวลาเริ่ม': d.started_at ? fmtDateTimeFull(new Date(d.started_at)) : '',
      'เวลาสิ้นสุด': d.ended_at   ? fmtDateTimeFull(new Date(d.ended_at)) : '',
    }))
  );

  /* ── CSV export → ทะเบียนเอกสาร (QC audit 08/10) ────────────────────────────
     CLAUDE.md §doc-forms: *"เอกสาร export ใหม่ทุกตัว … CSV — ไม่มีข้อยกเว้น ต้อง register"*
     🔴 ตัวเดิมที่เขียนในหน้านี้ **ไม่มีด่านกัน formula injection** (ต่างจาก Report.jsx ที่มี)
        คอลัมน์ 'รายละเอียด'/'เครื่องจักร' เป็นข้อความที่หน้างานพิมพ์เอง ⇒ ค่าที่ขึ้นต้นด้วย
        `=` `+` `@` ถูก Excel **รันเป็นสูตรบนเครื่องคนรับไฟล์** ⇒ ยุบไปใช้ `csvCell()` ของกลาง
     · `docKey` มาจากชนิดรายงาน (kanban/output/oee/downtime) — คนละเลขฟอร์มกันได้
     · เลขฟอร์มอยู่ที่ **ชื่อไฟล์** ห้ามแทรกบรรทัดในเนื้อ CSV (คอลัมน์จะเลื่อนทั้งไฟล์) */
  const exportCSV = (rows, filename, reportType) => {
    if (!rows.length) { toast.error(tr("ไม่มีข้อมูล")); return; }
    const headers = Object.keys(rows[0]);
    downloadCsvDoc(`csv_dr_${reportType}`, filename, csvText(headers, rows.map(r => headers.map(h => r[h] ?? ''))));
  };

  // ── PDF export via jsPDF + autoTable ──────────────────────────
  const exportPDF = async (rows, title, filename) => {
    if (!rows.length) { toast.error(tr("ไม่มีข้อมูล")); return; }
    const { default: jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');
    const { registerThaiFont } = await import('../../lib/pdfThaiFont');

    // รายงานภายใน (ไม่มี layout ฟอร์มทางการ) — อย่างน้อยต้องมีแถบเลขฟอร์มจากทะเบียนกลาง
    // ไม่ตั้งเลขฟอร์มในทะเบียน = ไม่มีแถบ (หน้าตาเดิมเป๊ะ)
    const dfRep = await getDocForm('daily_report_export', {});
    const repCode = [fullCode(dfRep), dfRep.effective_date ? `Effective: ${dfRep.effective_date}` : ''].filter(Boolean).join(' · ');

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    registerThaiFont(doc);
    const headers = Object.keys(rows[0]);

    // Title
    doc.setFontSize(14);
    doc.text(title, 14, 14);
    doc.setFontSize(9);
    doc.text(`${tr("ช่วงวันที่")}: ${filter.date_from} ${tr("ถึง")} ${filter.date_to}${filter.line_name ? ('  ' + tr('ไลน์') + ': ') + filter.line_name : ''}`, 14, 21);
    doc.text(`Export: ${fmtDateTimeFull(new Date())}`, 14, 27);

    autoTable(doc, {
      startY: 32,
      head: [headers],
      body: rows.map(r => headers.map(h => r[h] ?? '')),
      styles: { font: 'Sarabun', fontSize: 7, cellPadding: 1.5, overflow: 'linebreak' },
      headStyles: { font: 'Sarabun', fillColor: [30, 60, 40], textColor: 255, fontStyle: 'bold', fontSize: 7 },
      alternateRowStyles: { fillColor: [245, 248, 245] },
      margin: { left: 10, right: 10 },
    });

    if (repCode || dfRep.footer_note) {
      const n = doc.getNumberOfPages();
      doc.setFontSize(7).setFont('Sarabun', 'normal');
      for (let p = 1; p <= n; p++) {
        doc.setPage(p);
        if (dfRep.footer_note) doc.text(dfRep.footer_note, 10, 203);
        if (repCode) doc.text(repCode, 287, 203, { align: 'right' });
      }
    }

    doc.save(filename + '.pdf');
  };

  // ── Shift Report Form PDF — one page per session, mimics paper DPR form ──
  // เผื่อยังไม่มีไฟล์ฟอร์มจริงอ้างอิง ใช้ layout มาตรฐานโรงงานไปก่อน (หัวกระดาษ/กรอบข้อมูล/ตาราง/ช่องเซ็นชื่อ)
  // ปรับ layout ตรงนี้ได้ทันทีที่ได้รับไฟล์ฟอร์มจริง
  const exportShiftFormPDF = async (sessions) => {
    if (!sessions.length) { toast.error(tr("ไม่มีข้อมูล")); return; }
    const { default: jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');
    const { registerThaiFont } = await import('../../lib/pdfThaiFont');
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    registerThaiFont(doc);
    const PAGE_W = 210, MARGIN = 12, CONTENT_W = PAGE_W - MARGIN * 2;
    // เลขฟอร์ม/Rev/หัวเรื่อง/ป้ายช่องลายเซ็น/โลโก้ อ่านจากทะเบียนเอกสารกลาง (/doc-forms) — fallback = ค่าเดิมในโค้ด
    const df = await getDocForm('daily_production_report', {
      title: 'DAILY PRODUCTION REPORT',
      sig_blocks: ['ผู้ผลิต (Operator)', 'หัวหน้างาน (Supervisor)', 'QA / ผู้ตรวจสอบ'],
    });
    const dfCode = [fullCode(df), df.effective_date ? `Effective: ${df.effective_date}` : ''].filter(Boolean).join(' · ');
    const logoDataUrl = await getTsLogoDataUrl(df.logo_url || tsLogoUrl);

    sessions.forEach((s, idx) => {
      if (idx > 0) doc.addPage();
      let y = MARGIN;

      // ── Header (โลโก้บริษัทเดียวกับหน้าเว็บ) ──────────────────
      if (logoDataUrl) doc.addImage(logoDataUrl, 'PNG', MARGIN, y - 2, 10, 11.6);
      doc.setFontSize(13).setFont('Sarabun', 'bold');
      doc.text('Thai Summit Group', MARGIN + (logoDataUrl ? 13 : 0), y + 4);
      doc.setFontSize(15);
      doc.text(df.title || 'DAILY PRODUCTION REPORT', PAGE_W / 2, y + 4, { align: 'center' });
      doc.setFontSize(9).setFont('Sarabun', 'normal');
      doc.text(`${tr("ใบรายงานการผลิตประจำกะ")}`, PAGE_W / 2, y + 9, { align: 'center' });
      y += 15;
      doc.setLineWidth(0.5);
      doc.line(MARGIN, y, PAGE_W - MARGIN, y);
      y += 5;

      // ── Info grid (ไลน์ / วันที่ / กะ / สินค้า / เวลา / ผู้เปิด-ปิด) ──
      const shiftLabel = s.shift === 'day' ? 'กะเช้า (Day)' : 'กะดึก (Night)';
      // NG ยึด defect_logs · ยอดดี = ยอดสแกน ห้ามลบ NG ซ้ำ (กฎ Q · แก้ 2026-08-05)
      const dfR = s.defect_logs || [];
      const ngQty = dfR.length ? dfR.reduce((a, d) => a + (d.qty_ng || 0) + (d.qty_suspect || 0), 0) : (s.qty_ng || 0);
      const okQty = s.qty_ok ?? (s.actual_qty || 0);
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { font: 'Sarabun', fontSize: 9, cellPadding: 2 },
        body: [
          ['ไลน์ผลิต',        s.line_name || '-',          'วันที่',         fmtDate(s.work_date)],
          [tr("กะ"),              shiftLabel,                    'สินค้า',        s.dr_products?.name || '-'],
          ['เวลาเริ่มกะ',      s.start_time || '-',          'เวลาสิ้นสุดกะ',  s.end_time || '-'],
          ['ผู้เปิดกะ',        s.opened_by_name || '-',      'ผู้ปิดกะ',       s.closed_by_name || '-'],
        ],
        columnStyles: {
          0: { fontStyle: 'bold', fillColor: [240,240,240], cellWidth: 28 },
          1: { cellWidth: 67 },
          2: { fontStyle: 'bold', fillColor: [240,240,240], cellWidth: 28 },
          3: { cellWidth: 'auto' },
        },
        margin: { left: MARGIN, right: MARGIN },
      });
      y = doc.lastAutoTable.finalY + 6;

      // ── ยอดผลิต / OEE summary box ──────────────────────────
      doc.setFontSize(10).setFont('Sarabun', 'bold');
      doc.text('สรุปยอดผลิตและ OEE', MARGIN, y);
      y += 3;
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { font: 'Sarabun', fontSize: 9, cellPadding: 2.5, halign: 'center' },
        head: [['ยอดผลิตรวม', 'ดี (OK)', 'เสีย (NG)', 'A (%)', 'P (%)', 'Q (%)', 'OEE (%)']],
        body: [[
          /* ยอดผลิตรวม = ทุกชิ้นที่เครื่องทำออกมา (§7.2.2) — ใบนี้มี `defect_logs` ของกะมาแล้ว */
          producedTotalCount(s.actual_qty, s.defect_logs || []), okQty, ngQty,
          s.oee_a != null ? Number(s.oee_a).toFixed(1) : '-',
          s.oee_p != null ? Number(s.oee_p).toFixed(1) : '-',
          s.oee_q != null ? Number(s.oee_q).toFixed(1) : '-',
          s.oee   != null ? Number(s.oee).toFixed(1)   : '-',
        ]],
        headStyles: { font: 'Sarabun', fillColor: [30,60,40], textColor: 255, fontStyle: 'bold' },
        margin: { left: MARGIN, right: MARGIN },
      });
      y = doc.lastAutoTable.finalY + 6;

      // ── Kanban / PROD.NO records ──────────────────────────
      const orders = s.prod_orders || [];
      doc.setFontSize(10).setFont('Sarabun', 'bold');
      doc.text('รายการผลิต (Kanban / PROD.NO)', MARGIN, y);
      y += 3;
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { font: 'Sarabun', fontSize: 8, cellPadding: 1.8 },
        head: [['PROD.NO', 'MAT.NO', 'Part Name', 'Qty แผน', 'Qty OK', 'สถานะ']],
        body: orders.length ? orders.map(o => [
          o.prod_no || '-', o.mat_no || '-', o.part_name || '-', o.qty || 0, o.qty_ok ?? '-',
          o.status === 'confirmed' ? 'ปิดแล้ว' : o.status === 'carry_over' ? 'ยกยอด (รอกะถัดไปรับ)' : o.status === 'imported' ? 'ส่งกะถัดไปแล้ว' : o.status === 'open' ? tr("กำลังผลิต") : o.status,
        ]) : [['-', '-', 'ไม่มีรายการ', '-', '-', '-']],
        headStyles: { font: 'Sarabun', fillColor: [60,60,60], textColor: 255, fontStyle: 'bold', fontSize: 8 },
        margin: { left: MARGIN, right: MARGIN },
      });
      y = doc.lastAutoTable.finalY + 6;

      // ── Downtime ─────────────────────────────────────────
      const dts = s.downtime_logs || [];
      if (y > 230) { doc.addPage(); y = MARGIN; }
      doc.setFontSize(10).setFont('Sarabun', 'bold');
      doc.text('Downtime', MARGIN, y);
      y += 3;
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { font: 'Sarabun', fontSize: 8, cellPadding: 1.8 },
        head: [['ประเภท', 'หมวด', 'ระยะเวลา (นาที)', 'เครื่องจักร', 'รายละเอียด']],
        body: dts.length ? dts.map(d => [
          d.dr_downtime_types?.name_th || '-',
          dtCategoryOf(d) === 'planned' ? 'ในแผน' : 'นอกแผน',
          d.duration_min != null ? Number(d.duration_min).toFixed(1) : '-',
          d.machine_no || '-', d.description || '-',
        ]) : [['-', '-', '-', '-', 'ไม่มี Downtime']],
        headStyles: { font: 'Sarabun', fillColor: [60,60,60], textColor: 255, fontStyle: 'bold', fontSize: 8 },
        margin: { left: MARGIN, right: MARGIN },
      });
      y = doc.lastAutoTable.finalY + 6;

      // ── Defects ───────────────────────────────────────────
      const defs = s.defect_logs || [];
      if (y > 230) { doc.addPage(); y = MARGIN; }
      doc.setFontSize(10).setFont('Sarabun', 'bold');
      doc.text('งานเสีย / NG', MARGIN, y);
      y += 3;
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { font: 'Sarabun', fontSize: 8, cellPadding: 1.8 },
        head: [['ประเภท NG', 'จำนวน NG', 'สงสัย', 'ซ่อมได้']],
        body: defs.length ? defs.map(d => [
          d.dr_defect_types?.name_th || '-', d.qty_ng || 0, d.qty_suspect || 0, d.qty_repair || 0,
        ]) : [['-', '-', '-', 'ไม่มีงานเสีย']],
        headStyles: { font: 'Sarabun', fillColor: [60,60,60], textColor: 255, fontStyle: 'bold', fontSize: 8 },
        margin: { left: MARGIN, right: MARGIN },
      });
      y = doc.lastAutoTable.finalY + 14;

      // ── Signature row ─────────────────────────────────────
      if (y > 255) { doc.addPage(); y = MARGIN; }
      // จำนวนช่องลายเซ็นต้องเท่า layout เดิม (3 ช่อง) — ทะเบียนเปลี่ยนได้เฉพาะข้อความ
      const sigCols = [
        { role: 'ผู้ผลิต (Operator)', name: s.opened_by_name || '' },
        { role: 'หัวหน้างาน (Supervisor)', name: s.closed_by_name || s.close_requested_by_name || '' },
        { role: 'QA / ผู้ตรวจสอบ', name: '' },
      ].map((c, i) => ({ ...c, role: df.sig_blocks?.[i] ?? c.role }));
      const colW = CONTENT_W / 3;
      doc.setFontSize(9).setFont('Sarabun', 'normal');
      sigCols.forEach((c, i) => {
        const x0 = MARGIN + i * colW;
        doc.line(x0 + 6, y + 12, x0 + colW - 6, y + 12);
        doc.text('ลงชื่อ ____________________', x0 + 4, y + 12, { baseline: 'bottom' });
        doc.text(`(${c.name || '............................'})`, x0 + colW / 2, y + 18, { align: 'center' });
        doc.text(c.role, x0 + colW / 2, y + 23, { align: 'center' });
      });

      doc.setFontSize(7);
      doc.text(`${tr("พิมพ์เมื่อ")}: ${fmtDateTimeFull(new Date())}`, MARGIN, 290);
      // ทะเบียนยังไม่ตั้งเลขฟอร์ม = ไม่มีแถบนี้ (หน้าตาเดิมเป๊ะ)
      if (dfCode) doc.text(dfCode, PAGE_W - MARGIN, 290, { align: 'right' });
    });

    doc.save(`shift_form_${filter.date_from}_${filter.date_to}${filter.line_name ? '_' + filter.line_name : ''}.pdf`);
  };

  // ── preview data ───────────────────────────────────────────────
  const handlePreview = async (type) => {
    const span = { from: filter.date_from, to: filter.date_to };   // 01/01/2027: ชื่อไฟล์ = ช่วงของข้อมูลในพรีวิว ไม่ใช่ตัวกรองที่เพิ่งเปลี่ยน
    const sessions = await fetchData();
    if (!sessions) return;
    const builders = { kanban: buildKanban, output: buildOutput, oee: buildOEE, downtime: buildDowntime };
    const rows = builders[type](sessions);
    setPreview({ type, rows, span, cols: rows.length ? Object.keys(rows[0]) : [] });
  };

  const REPORT_TYPES = [
    { key: 'kanban',   icon: '🏷',  label: 'Kanban Records',        desc: 'PROD.NO · MAT.NO · Qty · สถานะทุกใบ' },
    { key: 'output',   icon: '📦',  label: 'Output / ผลผลิต',       desc: 'ยอดผลิต · NG · Downtime สรุปรายกะ' },
    { key: 'oee',      icon: '📈',  label: 'OEE รายละเอียด',        desc: 'A · P · Q · OEE% + รายละเอียด Downtime แต่ละกะ' },
    { key: 'downtime', icon: '⏱',  label: 'Downtime Log',           desc: 'ประเภท · ระยะเวลา · เครื่องจักร · รายละเอียด' },
  ];

  // ใบรายงานการผลิตประจำกะ — ฟอร์ม PDF แยกพิเศษ (1 หน้า/กะ พร้อมช่องเซ็นชื่อ)
  const handleExportShiftForm = async () => {
    const sessions = await fetchData();
    if (!sessions) return;
    await exportShiftFormPDF(sessions);
  };

  const labelFor = key => REPORT_TYPES.find(r => r.key === key)?.label || key;

  // width:'auto' กัน trap index.css input{width:100%} ยืดช่องใน filter bar (pattern เดียวกับ OEEAnalytics)
  const sel = { background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 6, padding: '6px 10px', color: 'var(--text)', fontSize: 13, width: 'auto' };
  const btnSm = (color) => ({ padding: '7px 14px', borderRadius: 7, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12, background: color, color: '#fff' });

  return (
    <div style={{ maxWidth: 900 }}>
      {/* Filters */}
      <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '16px 20px', marginBottom: 20 }}>
        <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 12, color: 'var(--text)' }}>{tr('Export ข้อมูล Daily Report')}</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{tr('วันที่เริ่ม')}</div>
            <input type="date" value={filter.date_from} onChange={e => setFilter(f => ({ ...f, date_from: e.target.value }))} style={sel} />
          </div>
          <div style={{ paddingTop: 18, color: 'var(--muted)' }}>—</div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{tr('วันที่สิ้นสุด')}</div>
            <input type="date" value={filter.date_to} onChange={e => setFilter(f => ({ ...f, date_to: e.target.value }))} style={sel} />
          </div>
          {/* minWidth:0 บังคับให้ flex item ยอมหด — ไม่งั้นกว้างตาม option ที่ยาวที่สุด (ชื่อไลน์ยาว) แล้วดันล้นจอ */}
          <div style={{ minWidth: 0, flex: '1 1 160px' }}>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{tr('ไลน์')}</div>
            <LineSelect lines={allLines.filter(l => lineNames.includes(l.name))} value={filter.line_name}
              placeholder={ALL.line} style={{ ...sel, width: '100%', minWidth: 0 }}
              onChange={v => setFilter(f => ({ ...f, line_name: v }))} />
          </div>
          {loading && <div style={{ paddingTop: 18, fontSize: 12, color: 'var(--muted)' }}>{tr('⏳ กำลังโหลด...')}</div>}
        </div>
      </div>

      {/* Report type cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))', gap: 14, marginBottom: 24 }}>
        {REPORT_TYPES.map(r => (
          <div key={r.key} style={{ background: 'var(--card-surf)', border: `1px solid ${preview?.type === r.key ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 'var(--r-lg)', padding: '16px 18px' }}>
            <div style={{ fontSize: 22, marginBottom: 6 }}><Icon glyph={r.icon} size="1em" /></div>
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>{tr(r.label)}</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 14, lineHeight: 1.5 }}>{tr(r.desc)}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button style={btnSm('var(--muted)')} onClick={() => handlePreview(r.key)} disabled={loading}>
                {tr('ดูตัวอย่าง')}
              </button>
              <button style={btnSm('var(--green)')} onClick={async () => {
                const sessions = await fetchData();
                if (!sessions) return;
                const rows = { kanban: buildKanban, output: buildOutput, oee: buildOEE, downtime: buildDowntime }[r.key](sessions);
                const fn = `${r.key}_${filter.date_from}_${filter.date_to}${filter.line_name ? '_' + filter.line_name : ''}`;
                exportCSV(rows, fn, r.key);
              }} disabled={loading}>CSV</button>
              <button style={btnSm('var(--red)')} onClick={async () => {
                const sessions = await fetchData();
                if (!sessions) return;
                const rows = { kanban: buildKanban, output: buildOutput, oee: buildOEE, downtime: buildDowntime }[r.key](sessions);
                const fn = `${r.key}_${filter.date_from}_${filter.date_to}${filter.line_name ? '_' + filter.line_name : ''}`;
                await exportPDF(rows, r.label + ` (${filter.date_from} – ${filter.date_to})`, fn);
              }} disabled={loading}>PDF</button>
            </div>
          </div>
        ))}

        {/* ใบรายงานการผลิตประจำกะ — ฟอร์มจริง 1 หน้า/กะ พร้อมช่องเซ็นชื่อ */}
        <div style={{ background: 'var(--card-surf)', border: '1px solid var(--accent)', borderRadius: 'var(--r-lg)', padding: '16px 18px' }}>
          <div style={{ fontSize: 22, marginBottom: 6 }}><Icon glyph="📄" size="1em" /></div>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>{tr('ใบรายงานการผลิตประจำกะ (Form)')}</div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 14, lineHeight: 1.5 }}>
            1 {tr("หน้า/กะ — หัวกระดาษ, ยอดผลิต+OEE, Kanban, Downtime, NG, ช่องเซ็นชื่อ")}
          </div>
          <button style={btnSm('var(--red)')} onClick={handleExportShiftForm} disabled={loading}>{tr('PDF ฟอร์ม')}</button>
        </div>
      </div>

      {/* Preview table */}
      {preview && (
        <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '16px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{tr('ตัวอย่าง —')} {labelFor(preview.type)}</span>
              <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 10 }}>{preview.rows.length} {tr('แถว')}</span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button style={btnSm('var(--green)')} onClick={() => {
                const fn = `${preview.type}_${preview.span.from}_${preview.span.to}`;
                exportCSV(preview.rows, fn, preview.type);
              }}>CSV</button>
              <button style={btnSm('var(--red)')} onClick={async () => {
                const fn = `${preview.type}_${preview.span.from}_${preview.span.to}`;
                await exportPDF(preview.rows, labelFor(preview.type), fn);
              }}>PDF</button>
              <button style={{ ...btnSm('var(--border2)'), background: 'transparent', color: 'var(--muted)', border: '1px solid var(--border)' }} onClick={() => setPreview(null)}>✕</button>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
              <thead>
                <tr>
                  {preview.cols.map(c => (
                    <th key={c} style={{ padding: '6px 8px', textAlign: 'left', background: 'var(--bg2)', borderBottom: '2px solid var(--border)', color: 'var(--text)', fontWeight: 700, whiteSpace: 'nowrap', fontSize: 11 }}>{tr(c)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 50).map((row, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border)', background: i % 2 ? 'var(--bg2)' : 'transparent' }}>
                    {preview.cols.map(c => (
                      <td key={c} style={{ padding: '5px 8px', color: 'var(--text)', whiteSpace: 'nowrap', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {String(row[c] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.rows.length > 50 && (
              <div style={{ textAlign: 'center', padding: 10, fontSize: 12, color: 'var(--muted)' }}>
                {tr("แสดง 50 แถวแรก จาก")} {preview.rows.length} {tr("แถว — Export CSV/PDF เพื่อดูทั้งหมด")}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
