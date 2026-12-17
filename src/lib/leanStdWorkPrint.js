/**
 * leanStdWorkPrint — พิมพ์/บันทึก PDF "ใบงานมาตรฐาน" (Standardized Work Combination Table) ของ 1 process
 * 2026-12-10 · ที่มา = ชีท `standardwork` ใน LEANTOOLS.xlsm (A4 แนวนอน · 1 หน้า = 10 ขั้นตอน · หัวกระดาษซ้ำทุกหน้า)
 *
 * pattern เดียวกับใบพิมพ์อื่น (vsmPrint): window.open + print
 * เลขฟอร์ม/Rev/ช่องเซ็น/โลโก้/footer = ทะเบียน doc_key 'lean_standard_work' (/doc-forms) — **ห้าม hardcode**
 * แถว/บันไดเวลา/แบ่งหน้า = `standardWork()` + `swPages()` ใน `leanTools.js` ที่เดียว (ตัวเดียวกับจอ)
 *
 * 🔴 ความซื่อสัตย์ของใบ: ไม่มี Takt = เขียนว่าไม่มี (ไม่วาดเส้น) · ทะเบียนยังไม่ตั้งเลขฟอร์ม = บอกท้ายใบ
 */
import { getDocForm, fullCode, withDocFoot, sigAt, pageCss } from '../utils/docForms';
import { analyze, standardWork, swPages } from './leanTools';
import tsLogoUrl from '../assets/TS logo.png';

export const LEAN_SW_DOC_KEY = 'lean_standard_work';
export const ALL_PROCS = '__all__';   // ค่า procName ของโหมดพิมพ์ทุก process
const FALLBACK = { title: 'STANDARDIZED WORK SHEET · ใบงานมาตรฐาน', sig_blocks: ['Prepared', 'Checked', 'Approved'] };
const SIGN_KEYS = ['prepared', 'checked', 'approved'];   // ช่องที่ i ↔ data.sign (ลำดับเดียวกับ fallback)

/* สีเส้นตามใบ Excel (คน = น้ำเงินทึบ · เครื่อง = ส้มประ · เดิน = เขียวหยัก · เคลื่อนย้าย = น้ำเงินเข้ม) — กระดาษ ไม่ใช่ธีมจอ */
const KIND = {
  man: { t: 'คน (Man)', c: '#1F4E78' },
  auto: { t: 'เครื่อง (Auto)', c: '#DD852D', dash: '6 3' },
  walk: { t: 'เดิน (Walk)', c: '#54A042', wave: true },
  move: { t: 'เคลื่อนย้าย (Move)', c: '#0B2A4A', dash: '2 2' },
};
const ORDER = ['man', 'auto', 'walk', 'move'];

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n1 = v => (v == null || !Number.isFinite(v) ? '—' : (Math.round(v * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const n0 = v => (v == null || !Number.isFinite(v) ? '—' : Math.round(v).toLocaleString('en-US'));

async function urlToDataUrl(url) {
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

/** สเกลแกนเวลา ตามกติกา Excel: เพดาน = max(TT, CT)×1.05 (อย่างน้อย 10) · ระยะขีดตัวแรกที่ได้ ≤14 ช่อง */
export function swScale(tt, cycle) {
  let gmax = Math.max((tt || 0) * 1.05, (cycle || 0) * 1.05, 10);
  const tick = [1, 2, 5, 10, 15, 20, 30, 60, 120, 300, 600].find(t => gmax / t <= 14) || 600;
  gmax = tick * Math.ceil(gmax / tick);
  return { gmax, tick };
}

function barSvg(it, { W, H, gmax, tt }) {
  const x = t => (t / gmax) * W;
  const k = KIND[it.kind] || KIND.man;
  const x1 = x(it.start), x2 = x(it.start + it.sec), y = H / 2;
  let mark;
  if (k.wave) {
    const pts = []; for (let px = x1, i = 0; px <= x2; px += 3, i++) pts.push(`${px.toFixed(1)},${(y + (i % 2 ? -2.5 : 2.5)).toFixed(1)}`);
    if (pts.length < 2) pts.push(`${x2.toFixed(1)},${y}`);
    mark = `<polyline points="${pts.join(' ')}" fill="none" stroke="${k.c}" stroke-width="1.8"/>`;
  } else {
    mark = `<line x1="${x1}" x2="${x2}" y1="${y}" y2="${y}" stroke="${k.c}" stroke-width="3.2"${k.dash ? ` stroke-dasharray="${k.dash}"` : ''}/>`;
  }
  const ttLine = tt ? `<line x1="${x(tt)}" x2="${x(tt)}" y1="0" y2="${H}" stroke="#DC2626" stroke-width="1.4"/>` : '';
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block${it.skip ? ';opacity:.5' : ''}">${ttLine}${mark}</svg>`;
}

function axisSvg({ W, gmax, tick, tt }) {
  const x = t => (t / gmax) * W;
  const ticks = [];
  for (let t = 0; t <= gmax + 1e-9; t += tick) {
    const anchor = t === 0 ? 'start' : t >= gmax ? 'end' : 'middle';
    ticks.push(`<line x1="${x(t)}" x2="${x(t)}" y1="12" y2="18" stroke="#6b7280"/><text x="${x(t)}" y="10" font-size="8" text-anchor="${anchor}" fill="#374151">${t}</text>`);
  }
  const ttMark = tt ? `<text x="${Math.min(x(tt) + 2, W - 2)}" y="26" font-size="8" fill="#DC2626" text-anchor="${x(tt) > W - 40 ? 'end' : 'start'}">TT ${n1(tt)} s</text>` : '';
  return `<svg width="${W}" height="28" viewBox="0 0 ${W} 28" style="display:block">${ticks.join('')}${ttMark}</svg>`;
}

/** ชื่อ process ทั้งหมดของงานศึกษา ตามลำดับไลน์ (ตัวเดียวกับ dropdown บนจอ) — ใช้กับโหมดพิมพ์ทุก process */
export function swProcNames(data) {
  return analyze(data).procs.map(p => p.name);
}

/**
 * @param {object} p
 * @param {object} p.data      `lean_studies.data` (หลัง normalize)
 * @param {string} p.procName  process ที่จะพิมพ์ (ตัวที่เลือกบนจอ) · `ALL_PROCS` = ทุก process ต่อกัน (โหมด ALL ของ Excel)
 * @param {string} [p.title]   ชื่องานศึกษา
 * @returns {Promise<boolean>} false = ป็อปอัปถูกบล็อก / ไม่มีข้อมูล
 */
export async function printStandardWork({ data, procName, title = '' }) {
  /* โหมด ALL: ทุก process ต่อกันตามลำดับไลน์ · process ละหน้าใหม่ · เลขหน้านับต่อเนื่องทั้งชุด (PAGE x / ทั้งชุด)
     · สเกลแกนเวลา/Cycle/สรุปท้าย = ของแต่ละ process (หน้าของ process เดียวกันกับโหมดพิมพ์ทีละตัว) */
  const names = procName === ALL_PROCS ? swProcNames(data) : [procName];
  const blocks = names.map(n => standardWork(data, n)).filter(sw => sw.proc && sw.items.length);
  if (!blocks.length) return false;
  const sw0 = blocks[0];
  const df = await getDocForm(LEAN_SW_DOC_KEY, FALLBACK);
  const logo = await urlToDataUrl(df.logo_url || tsLogoUrl);
  const code = fullCode(df);
  const job = data?.job || {}, sign = data?.sign || {};
  const pages = blocks.flatMap(sw => {
    const ps = swPages(sw.items, 10);
    return ps.map((rows, i) => ({ sw, rows, last: i === ps.length - 1 }));
  });
  const W = 520, H = 22;
  const sigs = [0, 1, 2].map(i => ({ ...sigAt(df, i), val: sign[SIGN_KEYS[i]] || '' }));
  const cell = (k, v) => `<td class="k">${k}</td><td class="v">${esc(v || '—')}</td>`;

  const pageHtml = ({ sw, rows, last }, pi) => {
    const { gmax, tick } = swScale(sw.tt, sw.cycle);
    const over = sw.tt && sw.cycle > sw.tt;
    const cycleTxt = `${n1(sw.cycle)} s`;
    const tot = { man: 0, auto: 0, walk: 0, move: 0 };
    for (const it of rows) tot[it.kind] += it.sec;
    return `<section class="pg">
  <table class="hd"><tbody>
    <tr>
      <td rowspan="4" class="logo">${logo ? `<img src="${logo}" alt="">` : ''}</td>
      <td colspan="4" class="ttl">${esc(df.title || FALLBACK.title)}${title ? `<div class="sub">${esc(title)}</div>` : ''}</td>
      <td class="pgno" colspan="2">PAGE ${pi + 1} / ${pages.length}</td>
      ${sigs.map(s => `<td class="sgh">${esc(s.label)}</td>`).join('')}
    </tr>
    <tr>${cell('COMPANY<br>บริษัท', job.company)}${cell('DATE<br>วันที่', job.date)}
      <td class="k">TAKT TIME<br>แทคไทม์</td><td class="v big">${sw.tt ? `${n1(sw.tt)} s` : 'ไม่มี Takt'}</td>
      ${sigs.map(s => `<td rowspan="3" class="sg"><div class="sp"></div><div class="nm">${esc(s.val || s.name || '')}</div></td>`).join('')}
    </tr>
    <tr>${cell('LINE<br>ไลน์ / สถานี', job.line)}${cell('OPERATORS<br>จำนวนพนักงาน', sw.proc.man != null ? String(sw.proc.man) : '')}
      <td class="k">CYCLE TIME<br>เวลารอบ</td><td class="v big" style="color:${over ? '#DC2626' : '#15803D'}">${cycleTxt}</td></tr>
    <tr>${cell('PART NO.<br>รหัสชิ้นงาน', job.partNo || job.matNo)}${cell('PROCESS<br>ขอบเขต', sw.proc.name)}
      <td class="k">VOLUME / MONTH<br>ยอดต่อเดือน</td><td class="v">${n0(sw.volumeMonth)}</td></tr>
    <tr><td></td>${cell('PART NAME<br>ชื่อชิ้นงาน', job.partName)}${cell('CUSTOMER<br>ลูกค้า', job.customer)}
      <td class="k">WORK TIME<br>เวลาทำงาน</td><td class="v">${sw.workHrDay == null ? '—' : `${n1(sw.workHrDay)} hr/day`}</td><td colspan="3"></td></tr>
  </tbody></table>
  <table class="sw"><thead>
    <tr><th rowspan="2" style="width:32px">No.</th><th rowspan="2">งานย่อย (Work element)</th>
      <th colspan="4">เวลา (วินาที)</th><th>บันไดเวลา (วินาที)</th></tr>
    <tr>${ORDER.map(k => `<th style="width:46px;color:${KIND[k].c}">${KIND[k].t.split(' ')[0]}</th>`).join('')}<th class="ax">${axisSvg({ W, gmax, tick, tt: sw.tt })}</th></tr>
  </thead><tbody>
    ${rows.map(it => `<tr${it.parallel ? ' class="par"' : ''}><td class="c">${esc(it.no)}</td><td class="el">${esc(it.element)}</td>
      ${ORDER.map(k => `<td class="n">${it.kind === k ? n1(it.sec) : ''}</td>`).join('')}
      <td class="ch">${barSvg(it, { W, H, gmax, tt: sw.tt })}</td></tr>`).join('')}
    ${Array.from({ length: Math.max(0, 10 - rows.length) }, () => `<tr class="blank"><td></td><td></td>${ORDER.map(() => '<td></td>').join('')}<td></td></tr>`).join('')}
    <tr class="tot"><td></td><td>รวมหน้านี้ (ทุกแถว)</td>${ORDER.map(k => `<td class="n">${n1(tot[k])}</td>`).join('')}
      <td>CYCLE TIME ${cycleTxt} · TAKT ${sw.tt ? `${n1(sw.tt)} s` : '—'} · ${sw.tt ? (over ? `<b style="color:#DC2626">● เกิน Takt ${n1(sw.cycle - sw.tt)} s</b>` : '<b style="color:#15803D">● ทัน Takt</b>') : 'ไม่มี Takt'}${last ? ` · ทั้งหมด ${sw.items.length} ขั้นตอน = ${cycleTxt}` : ''}</td></tr>
  </tbody></table>
  <div class="lg">${ORDER.map(k => `<span style="color:${KIND[k].c}">━ ${KIND[k].t}</span>`).join('')}<span style="color:#DC2626">┃ Takt</span>
    <span>· ขั้นขนาน (3a/3b) = ทำพร้อมกัน นับเวลาเฉพาะตัวที่นานสุด · แถวจาง = ตัวที่สั้นกว่าในกลุ่มขนาน</span>
    ${code ? '' : '<span>· เอกสารนี้ยังไม่ได้ตั้งเลขฟอร์มในทะเบียน (/doc-forms)</span>'}</div>
</section>`;
  };

  const html = `<!doctype html><html lang="th"><head><meta charset="utf-8">
<title>Standard Work ${esc(blocks.length > 1 ? 'ALL' : sw0.proc.name)}</title>
<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;800&display=swap" rel="stylesheet">
<style>
  @page { size: ${pageCss(df, 'A4 landscape')}; margin: 7mm; }
  * { box-sizing: border-box; }
  body { font-family:'Sarabun',sans-serif; color:#111827; margin:0; background:#fff; font-size:10px; }
  .pg { page-break-after: always; } .pg:last-child { page-break-after: auto; }
  table { border-collapse: collapse; width: 100%; }
  .hd td { border:1px solid #374151; padding:2px 5px; vertical-align:middle; }
  .hd .logo { width:110px; text-align:center } .hd .logo img { max-width:100%; max-height:42px }
  .hd .ttl { font-size:14px; font-weight:800 } .hd .ttl .sub { font-size:10px; font-weight:600; color:#4b5563 }
  .hd .pgno { text-align:center; font-weight:700 }
  .hd .k { color:#4b5563; font-size:8.5px; line-height:1.2; width:84px; background:#f3f4f6 }
  .hd .v { font-weight:700; font-size:10.5px } .hd .v.big { font-size:13px }
  .hd .sgh { text-align:center; font-size:9px; color:#4b5563; width:92px; background:#f3f4f6 }
  .hd .sg { text-align:center; vertical-align:bottom } .hd .sg .sp { height:30px } .hd .sg .nm { border-top:1px dotted #6b7280; font-weight:600; min-height:13px }
  .sw { margin-top:5px } .sw th, .sw td { border:1px solid #374151; padding:1px 4px; }
  .sw th { background:#f3f4f6; font-size:9px } .sw th.ax { padding:0 }
  .sw td.c { text-align:center; font-weight:700 } .sw td.n { text-align:right; font-variant-numeric:tabular-nums }
  .sw td.el { max-width:250px; line-height:1.25 } .sw td.ch { padding:0; width:${W}px }
  .sw tr { height:${H + 2}px } .sw tr.par td.c { color:#1d4ed8 } .sw tr.tot td { font-weight:700; background:#f9fafb }
  .lg { margin-top:4px; display:flex; gap:12px; flex-wrap:wrap; font-size:9px; color:#4b5563 }
</style></head><body>
${pages.map(pageHtml).join('\n')}
<script>
  (function () {
    function go() { window.focus(); window.print(); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function(){ setTimeout(go, 60); });
    else window.addEventListener('load', function(){ setTimeout(go, 160); });
  })();
</script>
</body></html>`;

  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(withDocFoot(html, LEAN_SW_DOC_KEY));
  w.document.close();
  return true;
}
