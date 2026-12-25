/**
 * suPrint — พิมพ์ใบจอง / ใบเบิกด่วน / ใบจ่ายของ Store Usage (A4 แนวตั้ง · 25/12)
 * เลขฟอร์ม/Rev/โลโก้/footer อ่านจากทะเบียน doc_key 'su_flow_print' (/doc-forms) — ห้าม hardcode
 */
import { esc, urlToDataUrl } from './printHelpers.js';
import { getDocForm, withDocFoot, pageCss } from '../utils/docForms';
import { dateLocale } from '../utils/i18n';
import { DECISION_META, dueQty, leftQty } from '../utils/suFlow';
import tsLogoUrl from '../assets/TS logo.png';

const KEY = 'su_flow_print';
const n = (v) => (v == null || v === '' ? '' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const d = (v) => (v ? new Date(v).toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const TITLE = { booking: 'ใบจองวัสดุสิ้นเปลือง / PPE', request: 'ใบเบิกด่วนวัสดุสิ้นเปลือง / PPE', issue: 'ใบจ่ายของ Store Usage' };

/** @param {{ kind:'booking'|'request'|'issue', doc:object, lines:object[], dept:string }} p  (issue: ชนิดใบต้นทาง = doc.kind) */
export async function printSuDoc({ kind, doc, lines, dept }) {
  /* เปิดหน้าต่างก่อน await — เปิดหลังรอโหลด = เบราว์เซอร์บล็อกป๊อปอัป */
  const w = window.open('', '_blank');
  if (!w) return false;
  const df = await getDocForm(KEY, {});
  const logo = await urlToDataUrl(df.logo_url || tsLogoUrl);
  const src = kind === 'issue' ? doc.kind : kind;
  const cols = kind === 'issue'
    ? [['ต้องจ่าย', l => n(dueQty(src, l))], ['จ่ายแล้ว', l => n(l.issued_qty)], ['ค้างจ่าย', l => n(leftQty(src, l))]]
    : kind === 'booking'
      ? [['จอง', l => n(l.qty)], ['ผลผู้ดูแล', l => DECISION_META[l.decision]?.label || ''], ['ให้', l => (l.decision && l.decision !== 'returned' ? n(dueQty(src, l)) : '')], ['เหตุผล', l => l.confirm_note || l.over_reason || '']]
      : [['ขอ', l => n(l.qty)], ['จ่ายแล้ว', l => n(l.issued_qty)]];
  const signs = kind === 'issue' ? ['ผู้จ่าย (ผู้ดูแล)', 'ผู้รับของ (หน่วยงาน)'] : ['ผู้ขอ', 'ผู้อนุมัติ'];
  const html = `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(TITLE[kind])} ${esc(doc.no)}</title>
<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;800&display=swap" rel="stylesheet">
<style>@page{size:${pageCss(df)};margin:0} *{box-sizing:border-box} body{font-family:'Sarabun',sans-serif;color:#000;font-size:12px;margin:0;padding:8mm}
.hd{display:flex;align-items:center;gap:12px;border-bottom:1px solid #000;padding-bottom:6px} .hd img{height:34px} h1{font-size:17px;margin:0;flex:1;text-align:center}
.mt{display:grid;grid-template-columns:1fr 1fr;gap:2px 16px;margin:8px 0} table{width:100%;border-collapse:collapse} th,td{border:1px solid #000;padding:4px 6px} th{text-align:center} .r{text-align:right}
thead{display:table-header-group} tr{break-inside:avoid} .sg{display:flex;gap:40px;margin-top:36px;break-inside:avoid} .sg div{flex:1;text-align:center;border-top:1px dotted #000;padding-top:4px}</style></head><body>
<div class="hd">${logo ? `<img src="${logo}" alt="">` : ''}<h1>${esc(TITLE[kind])}</h1><b>${esc(doc.no || 'ร่าง')}</b></div>
<div class="mt"><span>หน่วยงาน: <b>${esc(dept)}</b></span><span>${src === 'booking' ? `รอบเดือน: <b>${esc(doc.month)}</b>` : `เหตุผล: ${esc(doc.reason)}`}</span>
<span>ผู้ขอ: ${esc(doc.created_by_name)}</span><span>${doc.sap_reserv_no ? `SAP Reserv.No.: ${esc(doc.sap_reserv_no)}` : `พิมพ์เมื่อ: ${esc(d(new Date()))}`}</span></div>
<table><thead><tr><th>ลำดับ</th><th>Material</th><th>รายการ</th><th>หน่วย</th>${cols.map(c => `<th>${esc(c[0])}</th>`).join('')}</tr></thead>
<tbody>${lines.map((l, i) => `<tr><td class="r">${i + 1}</td><td>${esc(l.su_items?.mat_no)}</td><td>${esc(l.su_items?.name)}</td><td>${esc(l.su_items?.uom)}</td>${cols.map(c => `<td${['เหตุผล', 'ผลผู้ดูแล'].includes(c[0]) ? '' : ' class="r"'}>${esc(c[1](l))}</td>`).join('')}</tr>`).join('')}</tbody></table>
<div class="sg">${signs.map(s => `<div>${esc(s)}<br>วันที่ ____/____/____</div>`).join('')}</div>
<script>(document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve()).then(function(){setTimeout(function(){window.focus();window.print()},120)})</script></body></html>`;
  w.document.write(withDocFoot(html, KEY));
  w.document.close();
  return true;
}
