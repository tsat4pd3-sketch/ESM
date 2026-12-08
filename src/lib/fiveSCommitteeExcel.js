/**
 * 📑 fiveSCommitteeExcel — "สรุปผลการตรวจประเมินพื้นที่ 5ส โดยคณะกรรมการ (Committee Audit)" (2026-12-08 · คำสั่ง user · loop smf01)
 *
 * user: "สร้างแบบฟอร์ม Excel ให้ซัพพอร์ตได้ แปะลายเซ็น 5ส" — ล้อไฟล์ตัวอย่างปี 2568 ทีม 5ส ใช้อยู่:
 *   หัวกระดาษ = โลโก้ · ชื่อเอกสาร+ปี · ช่องลงนาม 2 ช่อง (รูปลายเซ็น + ชื่อในวงเล็บ + ตำแหน่ง)
 *   ตาราง 2 ชุด = พื้นที่สำนักงาน (เป้า ≥ เกณฑ์ office) · พื้นที่โรงงาน (เป้า ≥ เกณฑ์ factory)
 *   คอลัมน์ = ลำดับ · ชื่อพื้นที่ · ผู้รับผิดชอบพื้นที่ · ครั้งที่ 1..N (เดือน) · เฉลี่ย · แถวท้าย = ค่าเฉลี่ยรายครั้ง (สูตร Excel)
 *   ช่องเฉลี่ยรายพื้นที่ ระบายเขียว/แดงเทียบเป้า (conditional format — แก้เลขในไฟล์แล้วสีเปลี่ยนตาม)
 * ตัวเลขมาจาก `committeeSummary()` (`pages/activity5s/dash.js`) — ไฟล์นี้วาดอย่างเดียว ไม่คิดคะแนนเอง
 * ลายเซ็น: ผู้เรียกส่ง data URL มา (หาไม่ได้ = เว้นช่องให้เซ็นมือ + note ท้ายไฟล์ ห้ามเงียบ)
 * Doc Control: doc_key `xlsx_5s_committee_summary` (ชื่อเอกสาร/เลขฟอร์ม/โลโก้ อ่านผ่าน docForms — ห้าม hardcode)
 */
import { getDocForm, fullCode } from '../utils/docForms';
import { xlsxDocName } from '../utils/csvDoc';

export const DOC_KEY = 'xlsx_5s_committee_summary';
const FONT = 'TH Sarabun New';
const thin = { style: 'thin' };
const box = { top: thin, bottom: thin, left: thin, right: thin };
const HEAD_FILL = 'FFE2EFDA';
const SUM_FILL = 'FFF2F2F2';
const MIN_ROUNDS = 4;   // ช่องลงนาม 2 ช่องต้องมีคอลัมน์รองรับ (ปีที่ยังไม่มีแผน = ยังได้ฟอร์มเปล่า)

const colName = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const ref = (c, r) => `${colName(c)}${r}`;

function put(ws, c, r, value, o = {}) {
  const cell = ws.getCell(ref(c, r));
  cell.value = value ?? null;
  cell.font = { name: FONT, size: o.size ?? 14, bold: !!o.bold, color: o.color ? { argb: o.color } : undefined };
  cell.alignment = { horizontal: o.align || 'left', vertical: o.valign || 'middle', wrapText: !!o.wrap };
  if (o.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: o.fill } };
  if (o.fmt) cell.numFmt = o.fmt;
  if (o.border) cell.border = box;
  return cell;
}
function area(ws, c1, r1, c2, r2, value, o = {}) {
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (o.border) ws.getCell(ref(c, r)).border = box;
  if (c1 !== c2 || r1 !== r2) ws.mergeCells(r1, c1, r2, c2);
  return put(ws, c1, r1, value, o);
}

/** ขนาดรูปจริงจาก data URL (เบราว์เซอร์) · อ่านไม่ได้ = null */
function imgSize(dataUrl) {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined' || !dataUrl) { resolve(null); return; }
    const im = new Image();
    im.onload = () => resolve({ w: im.naturalWidth || im.width, h: im.naturalHeight || im.height });
    im.onerror = () => resolve(null);
    im.src = dataUrl;
  });
}
const extOf = (dataUrl) => (/^data:image\/jpe?g/i.test(dataUrl) ? 'jpeg' : /^data:image\/gif/i.test(dataUrl) ? 'gif' : 'png');
async function addPic(wb, ws, dataUrl, tl, box2) {
  if (!dataUrl || !/^data:image\//.test(dataUrl)) return false;
  const sz = await imgSize(dataUrl);
  const k = sz ? Math.min(box2.w / sz.w, box2.h / sz.h) : 1;
  const w = sz ? Math.round(sz.w * k) : box2.w;
  const h = sz ? Math.round(sz.h * k) : box2.h;
  const id = wb.addImage({ base64: dataUrl, extension: extOf(dataUrl) });
  ws.addImage(id, { tl: { col: tl.col + Math.max(0, (box2.w - w) / 2) / box2.colPx, row: tl.row }, ext: { width: w, height: h }, editAs: 'oneCell' });
  return true;
}

/**
 * @param {object} p
 * @param {number} p.year                     ปี ค.ศ.
 * @param {{ rounds, office, factory, unlinked }} p.summary   ผลจาก committeeSummary()
 * @param {{ office: number, factory: number }} p.target      เกณฑ์ผ่าน Committee (%) ของแต่ละที่
 * @param {string[]} p.monthLabels            ป้ายเดือนย่อ 12 ตัว
 * @param {Array<{ name, title, sig }>} p.signers  ผู้ลงนาม (sig = data URL หรือ null)
 * @param {string|null} p.logo                data URL โลโก้
 * @param {string[]} [p.notes]                หมายเหตุท้ายไฟล์ (ช่องโหว่ข้อมูล/ลายเซ็นที่หาไม่ได้)
 */
export async function exportFiveSCommitteeExcel({ year, summary, target, monthLabels, signers = [], logo = null, notes = [] }) {
  const df = await getDocForm(DOC_KEY, { title: 'สรุปผลการตรวจประเมินพื้นที่ 5ส โดยคณะกรรมการ (Committee Audit)' });
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ESM';
  const ws = wb.addWorksheet('สรุปผลคะแนน 5ส', {
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 } },
  });

  const rounds = [...summary.rounds];
  while (rounds.length < MIN_ROUNDS) rounds.push({ round: (rounds.at(-1)?.round || 0) + 1, month: null });
  const R = rounds.length;
  const C0 = 7;                 // คอลัมน์แรกของครั้งที่ 1 (G)
  const AVG = C0 + R;           // คอลัมน์เฉลี่ย
  const LAST = AVG;
  const widths = { 1: 6, 2: 6, 3: 11, 4: 14, 5: 15, 6: 15 };
  for (let c = 1; c <= LAST; c++) ws.getColumn(c).width = widths[c] ?? 12.5;
  const colPx = 12.5 * 7 + 5;

  /* ── หัวกระดาษ: โลโก้ · ชื่อเอกสาร · ช่องลงนาม 2 ช่อง (2 คอลัมน์ขวาสุดต่อช่อง) ── */
  for (let r = 1; r <= 4; r++) ws.getRow(r).height = 24;
  const sigCols = [[LAST - 3, LAST - 2], [LAST - 1, LAST]];
  area(ws, 2, 1, sigCols[0][0] - 1, 4, `${df.title || 'สรุปผลการตรวจประเมินพื้นที่ 5ส โดยคณะกรรมการ (Committee Audit)'}\nประจำปี ${Number(year) + 543}`,
    { size: 18, bold: true, align: 'center', wrap: true });
  await addPic(wb, ws, logo, { col: 0.1, row: 0.2 }, { w: 64, h: 64, colPx: 6 * 7 + 5 });
  for (let i = 0; i < 2; i++) {
    const [c1, c2] = sigCols[i];
    const s = signers[i] || null;
    area(ws, c1, 1, c2, 3, s?.name ? `(${s.name})` : '(.......................................)', { size: 13, align: 'center', valign: 'bottom' });
    area(ws, c1, 4, c2, 4, s?.title || 'หัวหน้าทีมตรวจประเมิน', { size: 13, align: 'center' });
    if (s?.sig) await addPic(wb, ws, s.sig, { col: c1 - 1, row: 0.15 }, { w: colPx * 2 - 10, h: 48, colPx });
  }
  const code = fullCode(df);
  if (code) put(ws, LAST, 5, code, { size: 11, align: 'right' });

  /* ── ตาราง 1 ชุด (สำนักงาน / โรงงาน) ── */
  let row = 6;
  const table = (label, goal, rows) => {
    ws.getRow(row).height = 24;
    put(ws, 1, row, `${label} (เป้าหมาย ≥ ${goal}%)`, { bold: true });
    row += 1;
    const h1 = row; const h2 = row + 1;
    ws.getRow(h1).height = 22; ws.getRow(h2).height = 22;
    const hd = { bold: true, align: 'center', border: true, fill: HEAD_FILL, wrap: true };
    area(ws, 1, h1, 1, h2, 'ลำดับ', hd);
    area(ws, 2, h1, 4, h2, 'ชื่อพื้นที่', hd);
    area(ws, 5, h1, 6, h2, 'ผู้รับผิดชอบพื้นที่', hd);
    area(ws, C0, h1, AVG, h1, 'คะแนนผลการตรวจประเมินพื้นที่ (%)', hd);
    rounds.forEach((rd, i) => put(ws, C0 + i, h2, `ครั้งที่ ${rd.round}${rd.month ? ` (${monthLabels[rd.month - 1]})` : ''}`, { ...hd, size: 13 }));
    put(ws, AVG, h2, 'เฉลี่ย', hd);
    row = h2 + 1;
    const first = row;
    rows.forEach((a, i) => {
      ws.getRow(row).height = 22;
      put(ws, 1, row, i + 1, { align: 'center', border: true });
      area(ws, 2, row, 4, row, a.name, { border: true });
      area(ws, 5, row, 6, row, a.owner || '', { border: true });
      rounds.forEach((_, j) => {
        const v = a.scores[j];
        put(ws, C0 + j, row, v == null ? null : v / 100, { align: 'center', border: true, fmt: '0.00%' });
      });
      put(ws, AVG, row, a.average == null ? null : a.average / 100, { align: 'center', border: true, fmt: '0.00%', bold: true });
      row += 1;
    });
    const last = row - 1;
    if (rows.length) {
      ws.addConditionalFormatting({
        ref: `${ref(AVG, first)}:${ref(AVG, last)}`,
        rules: [
          { type: 'expression', priority: 1, formulae: [`AND(${ref(AVG, first)}<>"",${ref(AVG, first)}<${goal / 100})`],
            style: { font: { color: { argb: 'FFC00000' }, bold: true }, fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFC7CE' } } } },
          { type: 'expression', priority: 2, formulae: [`AND(${ref(AVG, first)}<>"",${ref(AVG, first)}>=${goal / 100})`],
            style: { font: { color: { argb: 'FF006100' }, bold: true }, fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFC6EFCE' } } } },
        ],
      });
    }
    ws.getRow(row).height = 22;
    area(ws, 1, row, 6, row, `ผลคะแนน${label.replace('คะแนนผล', '')} (%)`, { bold: true, align: 'center', border: true, fill: SUM_FILL });
    for (let c = C0; c <= AVG; c++) {
      const f = rows.length ? `IFERROR(AVERAGE(${ref(c, first)}:${ref(c, last)}),"")` : null;
      put(ws, c, row, f ? { formula: f } : null, { align: 'center', border: true, fmt: '0.00%', bold: true, fill: SUM_FILL });
    }
    row += 2;
  };
  table('คะแนนผลการตรวจประเมินพื้นที่สำนักงาน', target.office, summary.office);
  table('คะแนนผลการตรวจประเมินพื้นที่โรงงาน', target.factory, summary.factory);

  /* ── หมายเหตุ (ความครบของข้อมูลต้องติดไปกับไฟล์เสมอ) ── */
  for (const n of notes.filter(Boolean)) {
    area(ws, 1, row, LAST, row, `หมายเหตุ: ${n}`, { size: 12, wrap: true });
    ws.getRow(row).height = 20;
    row += 1;
  }
  ws.pageSetup.printArea = `A1:${ref(LAST, row - 1)}`;

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = xlsxDocName(DOC_KEY, `สรุปผลตรวจประเมิน5ส-คณะกรรมการ-${Number(year) + 543}`);
  a.click();
  URL.revokeObjectURL(url);
}
