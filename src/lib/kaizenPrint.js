/**
 * kaizenPrint — ใบ Kaizen (A4 ตั้ง 2 หน้า ตามฟอร์มกระดาษเดิม) · 06/12 · loop smf01 · คำสั่ง user "จัดการเลย"
 *   หน้า 1 = ด้านหน้า (ผู้เสนอ · รูปก่อน/หลัง 16:9 · สภาพก่อน/วิธีปรับปรุง · ประเภท QCDSME · ผลที่คิดเป็นเงินได้/ไม่ได้)
 *   หน้า 2 = ด้านหลัง (ผลพิจารณาหัวหน้างาน · ผจก.ต้นสังกัด: วิธีคิด/เกรด/รางวัล · Kaizen ที่ไม่เข้าข่าย · ช่องเซ็น)
 * ⚠️ เกรด/รางวัล = ค่าที่ใบเก็บไว้ (ผจก.ประเมินแล้ว) — ห้ามคิดใหม่ในไฟล์นี้ · ตารางเกณฑ์อ้าง `kaizen.js` ที่เดียว
 * เลขฟอร์ม/Rev/Effective/ช่องเซ็น/โลโก้ อ่านจากทะเบียนกลาง doc_key 'kaizen_form' — ห้าม hardcode
 */
import { getDocForm, fullCode, withDocFoot, sigAt } from '../utils/docForms';
import { CATEGORIES, EVAL_METHODS, INELIGIBLE, KINDS, SCORE_CRITERIA, STATUS, unitLabel } from '../pages/activityKaizen/kaizen.js';
import tsLogoUrl from '../assets/TS logo.png';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nl2br = s => esc(s).replace(/\n/g, '<br>');
const money = v => (v == null || v === '' ? '—' : Number(v).toLocaleString('th-TH', { maximumFractionDigits: 2 }));
const d = v => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const box = on => `<span class="cb">${on ? '✔' : ''}</span>`;

/** รูปฝังเป็น data URL ก่อนพิมพ์ (ไม่งั้นหน้าต่างพิมพ์อาจสั่ง print ก่อนรูปโหลด) · โหลดไม่ได้ = '' แล้วใบเขียน "ไม่มีรูป" */
async function urlToDataUrl(url) {
  if (!url) return '';
  try {
    const res = await fetch(url);
    if (!res.ok) return '';
    const blob = await res.blob();
    return await new Promise(resolve => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => resolve('');
      fr.readAsDataURL(blob);
    });
  } catch { return ''; }
}

/**
 * @param {object} p.k          แถว act05_kaizen (คอลัมน์ KAIZEN_COLS)
 * @param {object} p.urls       signed URL ของรูป { [path]: url }
 * @param {string} p.today      วันที่พิมพ์ 'YYYY-MM-DD' (ฉีดเข้ามา ห้ามอ่านนาฬิกาเอง)
 * @returns {Promise<boolean>}  false = popup ถูกบล็อก (ผู้เรียกต้อง toast บอก)
 */
export async function printKaizen({ k, urls = {}, today }) {
  const df = await getDocForm('kaizen_form', {
    title: 'แบบฟอร์ม Kaizen',
    sig_blocks: ['พนักงาน', 'หัวหน้างาน', 'ผจก.ต้นสังกัด', 'คณะกรรมการ'],
  }, { section: k.section });
  const [logo, imgB, imgA] = await Promise.all([
    urlToDataUrl(df.logo_url || tsLogoUrl), urlToDataUrl(urls[k.before_path]), urlToDataUrl(urls[k.after_path]),
  ]);
  const code = fullCode(df);
  const sigs = (df.sig_blocks || []).map((_, i) => sigAt(df, i));
  const signer = [k.employee_name, k.checked_by_name, k.status === 'approved' || k.status === 'rejected' ? k.reviewed_by_name : '', ''];
  const signDate = [k.kaizen_date, k.checked_at, k.reviewed_at, ''];
  const cats = new Set(k.categories || []);
  const pic = (src, cap) => `<figure><figcaption>${cap}</figcaption>${src ? `<img src="${src}" alt="">` : '<div class="nopic">ไม่มีรูป</div>'}</figure>`;
  const scores = k.scores || {};
  const st = STATUS[k.status]?.label || k.status;

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(df.title)} — ${esc(k.title)}</title>
<style>
  @page { size: A4 portrait; margin: 9mm }
  * { box-sizing: border-box }
  body { font-family: Tahoma, 'Sarabun', sans-serif; font-size: 11px; color: #111; margin: 0 }
  .page { page-break-after: always }
  .page:last-child { page-break-after: auto }
  .hd { display: grid; grid-template-columns: 26mm 1fr 52mm; gap: 6px; align-items: center; border: 1.5px solid #111; padding: 4px 6px }
  .hd img { max-width: 24mm; max-height: 14mm }
  .hd h1 { margin: 0; font-size: 17px; text-align: center }
  .hd .reg { border: 1px solid #111; padding: 3px 5px; font-size: 10.5px }
  .hd .reg b { font-size: 13px; font-family: monospace }
  table.f { width: 100%; border-collapse: collapse; margin-top: 4px }
  table.f td { border: 1px solid #111; padding: 3px 5px; vertical-align: top }
  .k { color: #374151; font-weight: 700; white-space: nowrap }
  .cb { display: inline-block; width: 11px; height: 11px; border: 1px solid #111; text-align: center; line-height: 10px; font-size: 10px; margin-right: 3px; vertical-align: -1px }
  .pics { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 4px }
  .pics figure { margin: 0; border: 1px solid #111; padding: 3px }
  .pics figcaption { font-weight: 700; text-align: center; background: #e5e7eb; margin: -3px -3px 3px; padding: 2px }
  .pics img { width: 100%; aspect-ratio: 16 / 9; object-fit: contain; display: block }
  .pics .nopic { aspect-ratio: 16 / 9; display: flex; align-items: center; justify-content: center; color: #9ca3af; border: 1px dashed #9ca3af }
  .txt { min-height: 30mm }
  h2 { font-size: 12.5px; margin: 8px 0 2px; background: #e5e7eb; padding: 2px 5px; border: 1px solid #111 }
  table.g { width: 100%; border-collapse: collapse; font-size: 10px }
  table.g th, table.g td { border: 1px solid #111; padding: 2px 3px; text-align: center }
  table.g td.l { text-align: left }
  .hit { background: #fde68a; font-weight: 700 }
  .sig { display: grid; grid-template-columns: repeat(${Math.max(sigs.length, 1)}, 1fr); gap: 6px; margin-top: 8px }
  .sig div { border: 1px solid #111; text-align: center; padding: 3px; min-height: 22mm; display: flex; flex-direction: column; justify-content: space-between }
  .sig .lb { font-weight: 700 }
  .ft { display: flex; justify-content: space-between; font-size: 9px; color: #4b5563; margin-top: 4px }
  .flow { font-size: 10px; text-align: center; margin-top: 4px }
</style></head><body>

<div class="page">
  <div class="hd">
    <div>${logo ? `<img src="${logo}" alt="">` : ''}</div>
    <h1>${esc(df.title || 'แบบฟอร์ม Kaizen')}</h1>
    <div class="reg">ลงทะเบียนเลขที่<br><b>${esc(k.reg_no || '—')}</b><br><span style="font-size:9px">สถานะ: ${esc(st)}</span></div>
  </div>
  <table class="f">
    <tr><td><span class="k">ชื่อ-สกุล</span> ${esc(k.employee_name)}</td><td><span class="k">รหัสพนักงาน</span> ${esc(k.employee_code)}</td><td><span class="k">โทร</span> ${esc(k.phone || '')}</td></tr>
    <tr><td colspan="2"><span class="k">เรื่อง</span> ${esc(k.title)}</td><td><span class="k">วันที่</span> ${d(k.kaizen_date)}</td></tr>
    <tr><td colspan="2"><span class="k">ส่วน › แผนก</span> ${esc(unitLabel(k))}</td>
        <td><span class="k">ประเภท</span> ${KINDS.map(x => `${box(k.kind === x.value)}${esc(x.label === 'เป็นกิจกรรมที่มาจาก QCC' ? 'QCC' : x.label)}`).join(' ')}</td></tr>
    ${k.kind !== 'individual' && (k.members || []).length ? `<tr><td colspan="3"><span class="k">สมาชิก</span> ${esc((k.members || []).map(m => `${m.name || ''} (${m.code})`).join(', '))}</td></tr>` : ''}
  </table>
  <div class="pics">${pic(imgB, 'สภาพก่อนปรับปรุง')}${pic(imgA, 'สภาพหลังปรับปรุง')}</div>
  <table class="f">
    <tr><td style="width:50%"><div class="k">สภาพปัจจุบัน หรือ ปัญหา ก่อนปรับปรุง</div><div class="txt">${nl2br(k.before_text)}</div></td>
        <td><div class="k">วิธีการปรับปรุง</div><div class="txt">${nl2br(k.after_text)}</div></td></tr>
  </table>
  <table class="f">
    <tr>
      <td style="width:36%"><div class="k">ประเภทของ Kaizen</div>
        ${CATEGORIES.map(c => `<div>${box(cats.has(c.value))}${esc(c.value === 'O' ? `อื่นๆ ${k.category_other || '__________'}` : c.label)}</div>`).join('')}</td>
      <td style="width:32%"><div class="k">ผลที่ได้รับ (คิดเป็นตัวเงิน)</div>
        <div>จำนวนเงินที่ใช้ปรับปรุง <b>${money(k.cost_baht)}</b> บาท</div>
        <div>ผลตอบแทนที่ได้รับ <b>${money(k.return_baht)}</b> บาท</div>
        <div>ระยะเวลาคืนทุน <b>${money(k.payback_months)}</b> เดือน</div></td>
      <td><div class="k">ผลที่ได้รับ (คิดเป็นตัวเงินไม่ได้)</div><div>${nl2br(k.non_money_result || '')}</div></td>
    </tr>
  </table>
  <div class="flow">พนักงาน → หัวหน้างาน → ผจก.ต้นสังกัด รวบรวมลงทะเบียน → คณะกรรมการ</div>
  <div class="ft"><span>หน้า 1 / 2 · พิมพ์จาก ESM ${esc(d(today))}</span><span>${esc(code)}${df.effective_date ? ` · Effective Date : ${esc(df.effective_date)}` : ''}</span></div>
</div>

<div class="page">
  <h2>ผลการพิจารณาของหัวหน้างาน</h2>
  <table class="f"><tr>
    <td>${box(k.check_ok === true)}เข้าหลักเกณฑ์ &nbsp; ${box(k.check_ok === false)}ไม่เข้าหลักเกณฑ์ &nbsp; ${k.check_note ? `<br><span class="k">เพราะ / ความเห็น</span> ${nl2br(k.check_note)}` : ''}</td>
    <td>${box(!k.implemented_on)}ยังไม่ปฏิบัติ &nbsp; ${box(!!k.implemented_on)}ปฏิบัติแล้วเมื่อวันที่ ${d(k.implemented_on) || '...../...../.....'}</td>
  </tr></table>

  <h2>ผลการพิจารณาของระดับจัดการ (ผจก.ต้นสังกัด)</h2>
  <table class="f"><tr><td>
    ${EVAL_METHODS.map(m => `${box(k.eval_method === m.value)}${esc(m.label)}`).join(' &nbsp; ')}
    <br><span class="k">ค่าที่ใช้คิด</span> ${k.eval_method === 'hours' ? `${money(k.hours_saved)} ชม./ปี` : k.eval_method === 'baht' ? `${money(k.baht_saved)} บาท` : k.eval_method === 'score' ? `${k.score_total ?? '—'} คะแนน` : '—'}
    &nbsp; <span class="k">เกรด</span> <b>${esc(k.grade || '—')}</b> &nbsp; <span class="k">รางวัล</span> <b>${money(k.reward_baht)}</b> บาท
    ${k.review_note ? `<br><span class="k">ความเห็น</span> ${nl2br(k.review_note)}` : ''}
  </td></tr></table>
  ${k.eval_method === 'score' ? `<table class="g" style="margin-top:4px"><tr><th>หัวข้อ</th>${[5, 4, 3, 2, 1, 0].map(n => `<th>${n}</th>`).join('')}<th>ได้</th></tr>
    ${SCORE_CRITERIA.map(c => `<tr><td class="l">${esc(c.label)}</td>${[5, 4, 3, 2, 1, 0].map(n => `<td class="${Number(scores[c.key]) === n ? 'hit' : ''}">${esc(c.levels[n])}</td>`).join('')}<td><b>${scores[c.key] ?? ''}</b></td></tr>`).join('')}
  </table>` : ''}

  <h2>Kaizen ที่ไม่เข้าข่าย</h2>
  <table class="f"><tr><td>${INELIGIBLE.map(r => `<div>${box((k.ineligible_reasons || []).includes(r.value))}${r.value}. ${esc(r.label)}</div>`).join('')}</td></tr></table>

  <div class="sig">
    ${sigs.map((s, i) => `<div><span class="lb">${esc(s.label)}</span><span>${esc(signer[i] || s.name || '')}</span><span style="font-size:9px">${esc(d(signDate[i]) || 'วันที่ ...../...../.....')}</span></div>`).join('')}
  </div>
  <div class="ft"><span>หน้า 2 / 2 · ชื่อในช่องเซ็น = ผู้บันทึกในระบบ ESM (ไม่ใช่ลายเซ็น)</span><span>${esc(code)}</span></div>
</div>

<script>
  (function () {
    function go() { window.focus(); window.print(); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { setTimeout(go, 80); });
    else window.addEventListener('load', function () { setTimeout(go, 160); });
  })();
</script>
</body></html>`;

  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(withDocFoot(html, 'kaizen_form', { section: k.section }));
  w.document.close();
  return true;
}
