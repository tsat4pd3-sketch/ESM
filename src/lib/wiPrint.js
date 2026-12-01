/**
 * wiPrint — ใบพิมพ์ WORK INSTRUCTION การใช้โปรแกรม (`/wi-builder` · 2026-12-01)
 *
 * · เลขฟอร์ม/Rev ของ "แบบฟอร์ม" + โลโก้ + ขนาดกระดาษ = ทะเบียน `/doc-forms` แถว `wi_program` (ห้าม hardcode)
 *   เลขที่ WI รายเล่ม (`wi_code`) + Rev ของเล่ม = ข้อมูลของเอกสารเอง
 * · ช่องเซ็น 3 ช่อง = ผู้จัดทำ + 2 ขั้นของใบงาน e-Workflow `wi_doc` (`wiSignRows`) — ยังเซ็นไม่ครบ = แถบเตือนบนใบ
 * · เนื้อหา (กล่องภาพ + ตาราง) มาจาก `steps` ชุดเดียวกับจอ (`utils/wiDoc.js`)
 */
import { getDocForm, fullCode, withDocFoot } from '../utils/docForms';
import tsLogoUrl from '../assets/TS logo.png';
import { totalMinutes, fmtMin, symText } from '../utils/wiDoc';
import { dateLocale } from '../utils/i18n';

const DOC_KEY = 'wi_program';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function urlToDataUrl(url) {
  if (!url) return '';
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise((resolve) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.onerror = () => resolve(''); fr.readAsDataURL(blob); });
  } catch { return ''; }
}

/**
 * @param doc     แถว wi_documents (steps ผ่าน normalizeSteps แล้ว)
 * @param signoff { rows:[{label,name,at,sigUrl}], docNo, status } | { error } | null (ยังไม่ส่ง)
 * @returns false = เบราว์เซอร์บล็อกหน้าต่างใหม่
 */
export async function printWi(doc, signoff) {
  const df = await getDocForm(DOC_KEY, { title: 'WORK INSTRUCTION', paper_size: 'A4', orientation: 'landscape' });
  const code = fullCode(df);
  const logo = await urlToDataUrl(df.logo_url || tsLogoUrl);
  const steps = doc?.steps || [];
  const shots = await Promise.all(steps.map(s => urlToDataUrl(s.image)));
  const rows = signoff?.rows || [{ label: 'ผู้จัดทำ' }, { label: 'ผู้ตรวจสอบ' }, { label: 'ผู้อนุมัติ' }];
  const sigs = await Promise.all(rows.map(r => urlToDataUrl(r.sigUrl)));
  const fmtAt = (s) => (s ? new Date(s).toLocaleDateString(dateLocale(), { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
  const unit = doc?.unit || doc?.section || '-';

  const boxes = steps.map((s, i) => {
    const marks = s.marks.map((m, k) => m.box
      ? `<div class="mk" style="left:${m.box.x}%;top:${m.box.y}%;width:${m.box.w}%;height:${m.box.h}%"><span>${i + 1}.${k + 1}</span></div>` : '').join('');
    const pic = shots[i]
      ? `<div class="pic"><img src="${shots[i]}" alt="">${marks}</div>`
      : '<div class="pic none">ไม่มีรูป</div>';
    return `<div class="st"><div class="sh"><span class="no">${i + 1}</span><span>${esc(s.head)}</span></div>
      <div class="sb">${pic}<div class="tx">${s.marks.map((m, k) => `<div><b>${i + 1}.${k + 1}</b> ${esc(m.text)}</div>`).join('')}</div></div></div>`;
  }).join('');

  const table = steps.map((s, i) => `<tr><td class="c">${i + 1}</td><td>${esc(s.detail)}</td><td class="c">${fmtMin(s.minutes)}</td><td>${esc(s.keyPoint)}</td><td class="c">${esc(symText(s))}</td></tr>`).join('');
  const sigHtml = rows.map((r, i) => `<div class="sg"><div class="sl">${esc(r.label)}</div><div class="si">${sigs[i] ? `<img src="${sigs[i]}" alt="">` : ''}</div><div class="sn">${esc(r.name || '')}${r.at ? `<br>${esc(fmtAt(r.at))}` : ''}</div></div>`).join('');
  const notDone = doc?.status !== 'approved';

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>WI ${esc(doc?.wi_code || '')} ${esc(doc?.title || '')} Rev.${esc(doc?.rev ?? 0)}</title>
<style>
  @page { size: ${df.paper_size || 'A4'} ${df.orientation || 'landscape'}; margin: 7mm; }
  * { box-sizing: border-box; } body { font-family: 'Sarabun', Tahoma, sans-serif; font-size: 9px; color: #111; margin: 0; }
  .hd { display: grid; grid-template-columns: 70px 1fr 110px repeat(3, 95px); border: 1.5px solid #000; }
  .hd > div { border-right: 1px solid #000; padding: 3px 5px; } .hd > div:last-child { border-right: 0; }
  .hd .lg { display: flex; align-items: center; justify-content: center; } .hd .lg img { max-height: 40px; max-width: 60px; }
  .hd .tt { text-align: center; } .hd .tt b { font-size: 17px; letter-spacing: 2px; display: block; } .hd .tt div { font-size: 10.5px; margin-top: 2px; }
  .hd .meta { font-size: 8.5px; line-height: 1.5; }
  .sg { display: grid; grid-template-rows: auto 1fr auto; padding: 0 !important; text-align: center; }
  .sg .sl { font-weight: 700; border-bottom: 1px solid #000; padding: 2px; } .sg .si { height: 30px; display: flex; align-items: center; justify-content: center; }
  .sg .si img { max-height: 28px; max-width: 90%; } .sg .sn { font-size: 8px; border-top: 1px dotted #555; padding: 1px 2px; min-height: 12px; }
  .sym { border: 1.5px solid #000; border-top: 0; padding: 2px 6px; font-size: 8.5px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); border-left: 1.5px solid #000; border-right: 1.5px solid #000; }
  .st { border-right: 1px solid #999; border-bottom: 1px solid #999; padding: 4px; break-inside: avoid; }
  .st:nth-child(4n) { border-right: 0; }
  .sh { display: flex; gap: 4px; align-items: flex-start; font-weight: 700; font-size: 9px; margin-bottom: 3px; }
  .no { width: 16px; height: 16px; border-radius: 50%; border: 1.5px solid #000; background: #f5b400; display: inline-flex; align-items: center; justify-content: center; font-size: 9px; flex: none; }
  .sb { display: flex; gap: 4px; align-items: flex-start; }
  .pic { position: relative; flex: none; width: 46%; } .pic img { width: 100%; display: block; border: 1px solid #ccc; border-radius: 3px; }
  .pic.none { height: 90px; border: 1px dashed #999; display: flex; align-items: center; justify-content: center; color: #888; }
  .mk { position: absolute; border: 2px solid #d00; border-radius: 2px; } .mk span { position: absolute; right: -4px; bottom: -9px; background: #fff; border: 1.5px solid #d00; border-radius: 3px; font-size: 7.5px; font-weight: 700; padding: 0 2px; line-height: 1.2; }
  .tx { font-size: 8.5px; line-height: 1.45; }
  table { width: 100%; border-collapse: collapse; border: 1.5px solid #000; }
  th, td { border: 1px solid #000; padding: 2px 4px; vertical-align: top; } th { background: #dff0d8; font-size: 8.5px; } td.c { text-align: center; }
  .warn { border: 1px solid #b45309; background: #fffbeb; color: #7c2d12; font-size: 8px; padding: 3px 6px; margin-top: 4px; }
</style></head><body>
<div class="hd">
  <div class="lg">${logo ? `<img src="${logo}" alt="">` : ''}</div>
  <div class="tt"><b>WORK INSTRUCTION</b><div>ชื่อ: ${esc(doc?.title || '')}</div></div>
  <div class="meta">หน่วยงาน: ${esc(unit)}<br>เลขที่: ${esc(doc?.wi_code || '-')}<br>Rev.${esc(doc?.rev ?? 0)}${code ? `<br>ฟอร์ม: ${esc(code)}` : ''}${signoff?.docNo ? `<br>ใบงาน: ${esc(signoff.docNo)}` : ''}</div>
  ${sigHtml}
</div>
<div class="sym"><b>SAFETY SYMBOL</b> · S = SAFETY · Q = QUALITY</div>
<div class="grid">${boxes}</div>
<table><thead><tr><th style="width:34px">ลำดับ</th><th>ขั้นตอนการปฏิบัติงาน</th><th style="width:58px">เวลา (นาที)</th><th style="width:28%">จุดสำคัญในการปฏิบัติงาน</th><th style="width:40px">S/Q</th></tr></thead>
<tbody>${table}<tr><td colspan="2" style="text-align:right"><b>Actual time</b></td><td class="c"><b>${fmtMin(totalMinutes(steps))} นาที</b></td><td colspan="2"></td></tr></tbody></table>
${signoff?.error ? `<div class="warn">อ่านสายเซ็นไม่สำเร็จ (${esc(signoff.error)}) — ช่องเซ็นเว้นว่างไว้ ห้ามถือว่ายังไม่มีใครเซ็น</div>` : ''}
${notDone ? '<div class="warn">ฉบับนี้ยังไม่ได้รับอนุมัติครบ — ห้ามนำไปใช้เป็นฉบับควบคุม</div>' : ''}
</body></html>`;
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(withDocFoot(html, DOC_KEY));
  w.document.close(); w.focus(); setTimeout(() => w.print(), 500);
  return true;
}
