/* 📦 ส่งออก Excel / PDF (CQI-15) ของหน้า /event-log (แยกจาก `src/pages/EventLog.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ของร่วมอยู่ `./shared.jsx` · หน้าหลักอยู่ที่ไฟล์เดิม */
/* 🔴 xlsx = ~424 KB — lazy โหลดตอนกด export เท่านั้น (QC audit 08/10)
   เดิม static import ⇒ เปิดหน้า /event-log ดาวน์โหลด 424 KB ทุกครั้งแม้ไม่เคยกด export
   ทุกที่อื่นในระบบใช้ `await import('xlsx')` อยู่แล้ว (PullSignalUpload · SparePartMaster ·
   MonitoringUpload · MonitorImport · PeExcelImportModal · PlannerSales) — หน้านี้เป็นตัวที่ตก */
import { toast } from '../../components/Toast';
import { docFormSync, fullCode, withDocFoot } from '../../utils/docForms';
import { xlsxDocName } from '../../utils/csvDoc';
import { tr } from '../../utils/i18n';
import { fmtTime } from './shared';

/* ─── Dept mapping ───────────────────────────────────────────── */
const ROLE_TO_DEPT = { O: 'PD', ME: 'MTN', JME: 'JIG MTN', QT: 'QA' };
const DEPT_ORDER   = ['O', 'ME', 'JME', 'QT'];

/* ─── Excel Export ───────────────────────────────────────────── */
export async function exportExcel(logs) {
  const XLSX = await import('xlsx');
  if (!logs.length) { toast.info(tr("ไม่มีข้อมูลที่จะส่งออก")); return; }

  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  // 21 columns: A–U
  const COL_COUNT = 21;

  const rows = [];   // array of arrays
  const merges = []; // { s: {r,c}, e: {r,c} }

  // ── Title row ──
  rows.push(['Event Log Sheet', ...Array(COL_COUNT - 1).fill('')]);
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: COL_COUNT - 1 } });

  // ── Header row 1 ──
  rows.push([
    'Date', 'Start Time', 'Operator', 'Weld cell Operator', 'Station Number',
    'Issue', 'Event (A)', 'Event (B)', 'Event (C)', 'Event ID', '',
    tr("ส่วนงาน"), 'รายละเอียดงานซ่อม', "Product Q'ty", "OK Q'ty", "NG Q'ty",
    "Rework(OK) Q'ty", "Scrap Q'ty", 'Approved by (Leader up)',
    'End Time before Start Production (QA)', 'Remark'
  ]);
  // ── Header row 2 ──
  rows.push([
    '', '', '', '', '', '', 'A', 'B', 'C', '', '',
    'รายละเอียดงาน', '', '', '', '', '', '', '', '', ''
  ]);
  // merge header cols that span 2 rows
  [0,1,2,3,4,5,9,10,11,12,13,14,15,16,17,18,19,20].forEach(c => {
    merges.push({ s: { r: 1, c }, e: { r: 2, c } });
  });

  let rowIdx = 3; // next row to write

  logs.forEach(log => {
    const def       = log.cqi15_event_definitions;
    const cat       = def?.category;
    const approvals = log.cqi15_event_approvals || [];
    const reporter  = log.profiles?.full_name || '';

    // helper: get approver name for a role key
    const approverName = (rk) => {
      const a = approvals.find(x => x.role_key === rk && x.status === 'approved');
      return a?.profiles?.full_name || '';
    };

    // Get QA approved_at for End Time
    const qaApproval = approvals.find(x => x.role_key === 'QT' && x.status === 'approved');
    const endTime    = qaApproval?.approved_at ? fmtTime(qaApproval.approved_at) : '';

    // Determine which roles are present in approvals
    const rolesPresent = DEPT_ORDER.filter(rk => approvals.some(a => a.role_key === rk));
    const depts = rolesPresent.length > 0 ? rolesPresent : ['O'];

    const eventStartRow = rowIdx;
    const numSubRows    = depts.length;

    depts.forEach((rk, i) => {
      const dept    = ROLE_TO_DEPT[rk] || rk;
      const isFirst = i === 0;
      const isQA    = rk === 'QT';

      // detail text per dept
      let detail = '';
      if (isQA) detail = 'ตรวจสอบก่อนเริ่มผลิต';
      else if (isFirst) detail = def?.name_th || def?.name_en || '';

      const row = [
        isFirst ? log.work_date    : '',
        isFirst ? fmtTime(log.event_time) : '',
        isFirst ? reporter          : '',
        isFirst ? (log.weld_cell_operator || '') : '',
        isFirst ? (log.station_number || '') : '',
        isFirst ? (log.issue_description || '') : '',
        isFirst ? (cat === 'A' ? '/' : '') : '',  // Cat A
        isFirst ? (cat === 'B' ? '/' : '') : '',  // Cat B
        isFirst ? (cat === 'C' ? '/' : '') : '',  // Cat C
        isFirst ? (def?.event_no != null ? `#${def.event_no}` : '') : '',
        '',   // blank col K
        dept,
        detail,
        isFirst ? (log.qty_total  ?? '') : '',
        isFirst ? (log.qty_ok     ?? '') : '',
        isFirst ? (log.qty_ng     ?? '') : '',
        isFirst ? (log.qty_rework ?? '') : '',
        isFirst ? (log.qty_scrap  ?? '') : '',
        approverName(rk),   // Approved by for this dept
        isQA ? endTime : '',
        isFirst ? (log.remark || '') : '',
      ];
      rows.push(row);
      rowIdx++;
    });

    // Merge first-column cells across sub-rows for this event
    if (numSubRows > 1) {
      [0,1,2,3,4,5,6,7,8,9,13,14,15,16,17,20].forEach(c => {
        merges.push({ s: { r: eventStartRow, c }, e: { r: eventStartRow + numSubRows - 1, c } });
      });
    }
  });

  // ── Footer ──
  rows.push(['หมายเหตุ: ในการเช็คย้อนกลับยึดตาม หัว/กลาง/ท้าย', ...Array(COL_COUNT - 1).fill('')]);
  merges.push({ s: { r: rowIdx, c: 0 }, e: { r: rowIdx, c: COL_COUNT - 1 } });

  // เลขฟอร์มจากทะเบียนเอกสาร (ตั้งที่ /doc-forms) — ไม่ตั้ง = ไฟล์หน้าตาเดิม
  const dfCqi = docFormSync('cqi15_event_log', {});
  const cqiCode = fullCode(dfCqi);
  if (cqiCode) { rows.push([]); rows.push([`${tr("เลขฟอร์ม")}: ${cqiCode}${dfCqi.effective_date ? ` · Effective: ${dfCqi.effective_date}` : ''}`]); }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!merges'] = merges;

  // Column widths
  ws['!cols'] = [
    { wch: 12 }, { wch: 10 }, { wch: 16 }, { wch: 18 }, { wch: 14 },
    { wch: 28 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 10 }, { wch: 4 },
    { wch: 10 }, { wch: 28 }, { wch: 12 }, { wch: 8 }, { wch: 8 },
    { wch: 12 }, { wch: 10 }, { wch: 20 }, { wch: 14 }, { wch: 20 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Event Log');
  // ชื่อไฟล์ผ่านทะเบียนเอกสาร — เลขฟอร์มอยู่ที่ชื่อไฟล์ ห้ามแทรกแถวบนสุดของชีต (แถวแรก = หัวตาราง)
  XLSX.writeFile(wb, xlsxDocName('xlsx_cqi15_event_log', `CQI15_EventLog_${today}`));
}

/* ─── PDF Export ─────────────────────────────────────────────── */
export function exportPDF(logs) {
  if (!logs.length) { toast.info(tr("ไม่มีข้อมูลที่จะส่งออก")); return; }

  const buildRows = () => {
    return logs.map(log => {
      const def       = log.cqi15_event_definitions;
      const cat       = def?.category;
      const approvals = log.cqi15_event_approvals || [];
      const reporter  = log.profiles?.full_name || '—';

      const approverName = (rk) => {
        const a = approvals.find(x => x.role_key === rk && x.status === 'approved');
        return a?.profiles?.full_name || '';
      };

      const qaApproval = approvals.find(x => x.role_key === 'QT' && x.status === 'approved');
      const endTime    = qaApproval?.approved_at ? fmtTime(qaApproval.approved_at) : '';
      const rolesPresent = DEPT_ORDER.filter(rk => approvals.some(a => a.role_key === rk));
      const depts = rolesPresent.length > 0 ? rolesPresent : ['O'];
      const numSubRows = depts.length;

      return depts.map((rk, i) => {
        const dept    = ROLE_TO_DEPT[rk] || rk;
        const isFirst = i === 0;
        const isQA    = rk === 'QT';
        let detail = '';
        if (isQA) detail = 'ตรวจสอบก่อนเริ่มผลิต';
        else if (isFirst) detail = def?.name_th || def?.name_en || '';

        return {
          isFirst, numSubRows, dept, detail, isQA, endTime,
          date:      log.work_date,
          startTime: fmtTime(log.event_time),
          reporter,
          weldCellOp: log.weld_cell_operator || '',
          station:   log.station_number || '',
          issue:     log.issue_description || '',
          catA: cat === 'A' ? '/' : '',
          catB: cat === 'B' ? '/' : '',
          catC: cat === 'C' ? '/' : '',
          eventId: def?.event_no != null ? `#${def.event_no}` : '',
          qtyTotal:  log.qty_total ?? '',
          qtyOk:     log.qty_ok ?? '',
          qtyNg:     log.qty_ng ?? '',
          qtyRework: log.qty_rework ?? '',
          qtyScrap:  log.qty_scrap ?? '',
          approved:  approverName(rk),
          remark:    log.remark || '',
        };
      });
    });
  };

  const allSubRows = buildRows();

  const rowsHtml = allSubRows.map(subRows => {
    return subRows.map((r, i) => {
      const rs = r.numSubRows;
      const rowspan = rs > 1 ? `rowspan="${rs}"` : '';
      const firstCells = r.isFirst ? `
        <td ${rowspan}>${r.date}</td>
        <td ${rowspan}>${r.startTime}</td>
        <td ${rowspan}>${r.reporter}</td>
        <td ${rowspan}>${r.weldCellOp}</td>
        <td ${rowspan}>${r.station}</td>
        <td ${rowspan} style="max-width:120px;word-wrap:break-word">${r.issue}</td>
        <td ${rowspan} style="text-align:center">${r.catA}</td>
        <td ${rowspan} style="text-align:center">${r.catB}</td>
        <td ${rowspan} style="text-align:center">${r.catC}</td>
        <td ${rowspan}>${r.eventId}</td>
        <td ${rowspan}></td>
      ` : '';
      const lastCells = r.isFirst ? `
        <td ${rowspan} style="text-align:center">${r.qtyTotal}</td>
        <td ${rowspan} style="text-align:center">${r.qtyOk}</td>
        <td ${rowspan} style="text-align:center">${r.qtyNg}</td>
        <td ${rowspan} style="text-align:center">${r.qtyRework}</td>
        <td ${rowspan} style="text-align:center">${r.qtyScrap}</td>
      ` : '';
      return `<tr>
        ${firstCells}
        <td>${r.dept}</td>
        <td style="max-width:140px;word-wrap:break-word">${r.detail}</td>
        ${lastCells}
        <td>${r.approved}</td>
        <td>${r.isQA ? r.endTime : ''}</td>
        ${r.isFirst ? `<td ${rowspan}>${r.remark}</td>` : ''}
      </tr>`;
    }).join('');
  }).join('');

  const html = `<!DOCTYPE html><html><head>
  <meta charset="utf-8">
  <title>CQI-15 Event Log Sheet</title>
  <style>
    body { font-family: 'Sarabun', Tahoma, sans-serif; font-size: 9pt; margin: 10px; }
    h2 { text-align: center; margin: 4px 0; font-size: 12pt; }
    table { border-collapse: collapse; width: 100%; table-layout: fixed; }
    th, td { border: 1px solid #333; padding: 3px 5px; vertical-align: top; font-size: 8pt; word-break: break-word; }
    th { background: #d0d8e8; text-align: center; font-size: 8pt; }
    .footer { margin-top: 8px; font-size: 8pt; }
    @media print { body { margin: 5mm; } @page { size: A3 landscape; margin: 8mm; } }
  </style>
  </head><body>
  <h2>Event Log Sheet</h2>
  <table>
    <thead>
      <tr>
        <th rowspan="2" style="width:60px">Date</th>
        <th rowspan="2" style="width:44px">Start Time</th>
        <th rowspan="2" style="width:70px">Operator</th>
        <th rowspan="2" style="width:75px">Weld Cell Operator</th>
        <th rowspan="2" style="width:55px">Station Number</th>
        <th rowspan="2" style="width:110px">Issue</th>
        <th colspan="3">Event</th>
        <th rowspan="2" style="width:40px">Event ID</th>
        <th rowspan="2" style="width:18px"></th>
        <th rowspan="2" style="width:46px">${tr('ส่วนงาน')}</th>
        <th rowspan="2" style="width:110px">${tr('รายละเอียดงาน')}</th>
        <th rowspan="2" style="width:40px">Product Q'ty</th>
        <th rowspan="2" style="width:32px">OK Q'ty</th>
        <th rowspan="2" style="width:32px">NG Q'ty</th>
        <th rowspan="2" style="width:42px">Rework Q'ty</th>
        <th rowspan="2" style="width:38px">Scrap Q'ty</th>
        <th rowspan="2" style="width:80px">Approved by</th>
        <th rowspan="2" style="width:52px">End Time (QA)</th>
        <th rowspan="2" style="width:80px">Remark</th>
      </tr>
      <tr>
        <th style="width:20px">A</th>
        <th style="width:20px">B</th>
        <th style="width:20px">C</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="footer">${tr('หมายเหตุ: ในการเช็คย้อนกลับยึดตาม หัว/กลาง/ท้าย')}</div>
  <script>window.onload = function(){ window.print(); }</script>
  </body></html>`;

  const win = window.open('', '_blank'); if (!win) { toast.error(tr("เบราว์เซอร์บล็อก popup — อนุญาต popup สำหรับเว็บนี้ก่อนพิมพ์")); return; }
  win.document.write(withDocFoot(html, 'cqi15_event_log'));
  win.document.close();
}
