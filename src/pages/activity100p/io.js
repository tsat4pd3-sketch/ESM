/* ══ 💰 100P & CR — ส่งออก Excel (3 ชีท) / CSV (ชีทเดียว) + ตัวตัดสินสถานะ (06/12 · loop smf01) ══
   · รูปแบบเดียวกับไฟล์สรุปเดิม ⇒ ส่งออกแล้วนำเข้ากลับได้ · ทะเบียนเอกสาร xlsx_100p_cr · csv_100p_cr (/doc-forms)
   · สถานะ J/L/K = สัญลักษณ์เดิมของไฟล์ (ฟอนต์ Wingdings ☺/☹/😐) — ตัดสินผ่าน scoreDef() เท่านั้น */
import { scoreDef } from '../../utils/kpiSetup';
import { downloadCsvDoc, xlsxDocName } from '../../utils/csvDoc';
import { loadDocForms } from '../../utils/docForms';
import { buildExport, targetDef } from './p100.js';

const MARK = { good: 'J', warn: 'K', bad: 'L', unknown: '' };

/** ตัวตัดสิน % → 'good' | 'warn' | 'bad' | 'unknown' ตามค่าตั้งต้นของชนิดนั้น */
export const judge = (settings, kind) => {
  const def = targetDef(settings, kind);
  return (pct) => (pct == null || def.target_value == null ? 'unknown' : scoreDef(pct, def).status);
};

function sheets(data, year) {
  const j100 = judge(data.settings, '100P'), jCr = judge(data.settings, 'CR');
  return buildExport({
    year, projects: data.projects, savings: data.savings, months: data.months,
    targetPct: { '100P': targetDef(data.settings, '100P').target_value, CR: targetDef(data.settings, 'CR').target_value },
    pass: (pct, kind) => MARK[(kind === 'CR' ? jCr : j100)(pct)],
  });
}

export async function exportXlsx(data, year) {
  const XLSX = await import('xlsx');
  await loadDocForms().catch(() => null);   // ไม่ได้ = ชื่อไฟล์เดิม (ไม่ล้ม)
  const wb = XLSX.utils.book_new();
  for (const sh of sheets(data, year)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sh.aoa), sh.name);
  XLSX.writeFile(wb, xlsxDocName('xlsx_100p_cr', `100P_CR_FY${year}`));
}

/** CSV ทีละชีท ('100P&CR' | 'TSAT-P4' | 'CR ภายใน') · BOM นำหน้า (Excel ไทยอ่าน UTF-8 ออก) */
export async function exportCsv(data, year, sheetName) {
  const XLSX = await import('xlsx');
  await loadDocForms().catch(() => null);
  const sh = sheets(data, year).find(s => s.name === sheetName);
  if (!sh) return;
  downloadCsvDoc('csv_100p_cr', `100P_CR_FY${year}_${sheetName.replace(/[^A-Za-z0-9ก-๙-]+/g, '_')}`, XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet(sh.aoa)));
}
