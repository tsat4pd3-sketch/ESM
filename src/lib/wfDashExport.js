/* ══ 📤 wfDashExport — ส่งออกแดชบอร์ดลากวาง (เฟส A แบบ Power BI · 2026-12-15 · user "เริ่มเฟส A") ═══════════════
   ① การ์ด → Excel : ตารางตัวเลขชุดเดียวกับที่การ์ดวาด (แถว = กลุ่มบนแกน · คอลัมน์ = ตัวชี้วัด/ชุดย่อย) — ไฟล์นี้ห้ามนับเอง
   ② การ์ด/ทั้งหน้า → รูป PNG : ถ่ายจากจอจริง (โคลนพร้อมสีที่คำนวณแล้ว → SVG foreignObject → canvas)
   ③ ทั้งหน้า → PDF : หน้าต่างพิมพ์ (ผู้ใช้เลือก "บันทึกเป็น PDF") + แถบท้ายเอกสารจากทะเบียน (`withDocFoot`)
   Doc Control (UI §6.6): `xlsx_wf_dash_card` · `wf_dash_print` — ทะเบียนยังไม่มีแถว = ชื่อไฟล์/หัวเดิม ไม่พัง
   (seed: supabase/migrations/20261215_doc_forms_wf_dash_main.sql) · รูป PNG ไม่ใช่เอกสาร (ไม่มีเลขฟอร์ม)
   ═══════════════════════════════════════════════════════════════════════════════════════════════════════ */
import { loadDocForms, withDocFoot } from '../utils/docForms';
import { xlsxDocName } from '../utils/csvDoc';

export const WF_DASH_XLSX_KEY = 'xlsx_wf_dash_card';
export const WF_DASH_PRINT_KEY = 'wf_dash_print';
const FONT = 'TH Sarabun New';
const thin = { style: 'thin' };
const box = { top: thin, bottom: thin, left: thin, right: thin };
const safeName = (s) => String(s || 'dashboard').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80);

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * ① การ์ด → Excel
 * @param t { title, meta: string[] (ขอบเขต/ช่วง/ตัวกรอง), cols: string[] (หัวคอลัมน์ · คอลัมน์แรก = แกน),
 *            rows: (string|number|null)[][], total?: (string|number|null)[], numFmt?: string }
 */
export async function exportCardExcel(t) {
  const ExcelJS = (await import('exceljs')).default;
  await loadDocForms();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('data');
  const font = (o = {}) => ({ name: FONT, size: o.size || 14, bold: !!o.bold });
  let r = 1;
  ws.getCell(r, 1).value = t.title; ws.getCell(r, 1).font = font({ size: 16, bold: true }); r++;
  for (const m of t.meta || []) { ws.getCell(r, 1).value = m; ws.getCell(r, 1).font = font({ size: 12 }); r++; }
  r++;
  t.cols.forEach((h, i) => {
    const c = ws.getCell(r, i + 1);
    c.value = h; c.font = font({ bold: true }); c.border = box;
    c.alignment = { horizontal: i ? 'right' : 'left', vertical: 'middle', wrapText: true };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
  });
  r++;
  const put = (vals, bold) => {
    vals.forEach((v, i) => {
      const c = ws.getCell(r, i + 1);
      c.value = v == null || v === '' ? null : v;
      c.font = font({ bold }); c.border = box;
      if (typeof v === 'number') { c.numFmt = t.numFmt || '#,##0.##'; c.alignment = { horizontal: 'right' }; }
    });
    r++;
  };
  for (const row of t.rows) put(row, false);
  if (t.total) put(t.total, true);
  ws.getColumn(1).width = 28;
  for (let i = 2; i <= t.cols.length; i++) ws.getColumn(i).width = 16;
  const buf = await wb.xlsx.writeBuffer();
  download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), xlsxDocName(WF_DASH_XLSX_KEY, safeName(t.title)));
}

/* ── ถ่ายจอ: โคลน DOM + สไตล์ที่คำนวณแล้ว (CSS var ของธีมไม่ตามไปหน้าต่าง/รูปใหม่) ─────────────────── */
const HTML_PROPS = ['display', 'position', 'box-sizing', 'width', 'height', 'min-width', 'max-width', 'grid-template-columns', 'grid-column', 'gap', 'row-gap', 'column-gap',
  'align-items', 'align-content', 'justify-content', 'flex', 'flex-direction', 'flex-wrap', 'padding', 'margin', 'border-top', 'border-right', 'border-bottom', 'border-left',
  'border-radius', 'background-color', 'color', 'font-family', 'font-size', 'font-weight', 'line-height', 'text-align', 'white-space', 'overflow-wrap', 'vertical-align',
  'border-collapse', 'opacity', 'overflow'];
const SVG_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-opacity', 'opacity', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline'];

/** โคลนพร้อมสไตล์ inline · ตัดของที่ติด `data-noexport` (ปุ่ม/เมนู) */
export function cloneStyled(src) {
  const dst = src.cloneNode(true);
  const walk = (a, b) => {
    if (a.nodeType !== 1) return;
    if (a.hasAttribute?.('data-noexport')) { b.remove(); return; }
    const cs = getComputedStyle(a);
    const props = a instanceof SVGElement ? SVG_PROPS : HTML_PROPS;
    let css = '';
    for (const p of props) { const v = cs.getPropertyValue(p); if (v) css += `${p}:${v};`; }
    if (a instanceof SVGElement && a.tagName.toLowerCase() === 'svg') css += `width:${a.getBoundingClientRect().width}px;height:${a.getBoundingClientRect().height}px;`;
    b.setAttribute('style', css);
    const ka = [...a.childNodes], kb = [...b.childNodes];
    for (let i = 0; i < ka.length; i++) if (kb[i]) walk(ka[i], kb[i]);
  };
  walk(src, dst);
  return dst;
}

/** ② ส่วนของจอ → PNG (2 เท่าให้คมตอนพิมพ์/แปะสไลด์) */
export async function exportPng(el, name, bg) {
  const rect = el.getBoundingClientRect();
  const w = Math.ceil(rect.width), h = Math.ceil(rect.height);
  const clone = cloneStyled(el);
  clone.style.margin = '0';
  const xml = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="100%" height="100%">`
    + `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${w}px;height:${h}px;background:${bg}">${xml}</div></foreignObject></svg>`;
  const img = new Image();
  img.decoding = 'sync';
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('วาดรูปไม่สำเร็จ')); img.src = url; });
  const k = 2;
  const cv = document.createElement('canvas');
  cv.width = w * k; cv.height = h * k;
  const g = cv.getContext('2d');
  g.scale(k, k);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0, w, h);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('สร้างไฟล์รูปไม่สำเร็จ');
  download(blob, `${safeName(name)}.png`);
}

/** ③ ทั้งหน้า → หน้าต่างพิมพ์ (A4 แนวนอน · ย่อพอดีกว้างกระดาษ) */
export async function printDashboard({ title, meta = [], el }) {
  await loadDocForms();
  const w = window.open('', '_blank');
  if (!w) throw new Error('เบราว์เซอร์บล็อกหน้าต่างใหม่ — อนุญาต pop-up ของเว็บนี้ก่อน');
  const width = Math.ceil(el.getBoundingClientRect().width);
  const zoom = Math.min(1, 1040 / width);
  const body = cloneStyled(el).outerHTML;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>@page{size:A4 landscape;margin:10mm}body{font-family:'Sarabun',sans-serif;margin:0;color:#111}
.wrap{width:${width}px;zoom:${zoom}}h1{font-size:18px;margin:0 0 2px}.meta{font-size:12px;color:#555;margin-bottom:8px}
.wrap > div > div{break-inside:avoid}</style></head>
<body><div class="wrap"><h1>${esc(title)}</h1>${meta.map(m => `<div class="meta">${esc(m)}</div>`).join('')}${body}</div>
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`;
  w.document.open();
  w.document.write(withDocFoot(html, WF_DASH_PRINT_KEY));
  w.document.close();
}
