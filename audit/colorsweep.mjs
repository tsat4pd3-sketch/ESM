/* color-sweep — วัด "จอนี้ใช้สีเกินจำเป็นแค่ไหน" ทุกหน้า (2026-11-25 · คำสั่ง user)
 *
 * ที่มา: user ส่งรูป `/daily-report` มาแล้วบอก *"สีสันเยอะจนมองเป็นโปรแกรมไม่ formal"*
 * พอไล่หน้านั้นเสร็จก็สั่งต่อ *"ไล่สีแบบนี้ต่อในหน้าอื่นด้วย"* ⇒ 90+ หน้าไล่ด้วยตาไม่มีทางครบ
 * และจะ drift กลับทุกครั้งที่มี session เพิ่มฟีเจอร์ ⇒ ทำเครื่องมือวัดถาวรแบบเดียวกับ
 * `crashsweep` / `mobilesweep` / `uxsweep` **ให้ "ทุกหน้า" เป็นตัวเลขที่ตรวจซ้ำได้**
 *
 * ── สิ่งที่วัด (จาก computed style ของจอจริง ไม่ใช่ grep ซอร์ส) ───────────────────────
 *  1. `นอกพาเลต`  🔴 **ตัวสำคัญที่สุด** — สีตัวอักษรที่ไม่ใช่ทั้งสีกลางและไม่ใช่ 5 สีของพาเลต
 *                 = สีดิบที่เขียนในหน้า (`#22c55e`, `#60a5fa`, …) ⇒ **เฉดเพี้ยนจากทั้งแอป
 *                 + ธีมสว่างไม่เปลี่ยนตาม** · อันนี้ "ผิด" ไม่ใช่ "ควรดู"
 *  2. `สีเส้นขอบ` 🔴 เอา `--border`/`--border2` มาเป็น **สีตัวอักษร** = ตัวหนังสือจมพื้น
 *                 (เคสจริง `PlannedLotQueue` 26 จุดบนจอเข้ม) — อันนี้ก็ "ผิด"
 *  3. `จุดมีสี`   จำนวนโหนดข้อความที่ไม่ใช่สีกลาง = "ความดัง" ของหน้า · **ไม่ใช่ความผิด**
 *                 หน้าที่เป็นบอร์ดสถานะย่อมมีเยอะกว่าหน้าฟอร์ม ⇒ ใช้ **เทียบก่อน/หลัง** ของหน้าเดียวกัน
 *  4. `กี่สี`     จำนวนสีที่ต่างกันในหน้าเดียว — เกิน 5 = มีสีนอกพาเลตแน่ (ดูข้อ 1)
 *
 * ── สิ่งที่ **ไม่** วัด ────────────────────────────────────────────────────────────
 *  · พื้นหลัง/ขอบ/ไอคอน — วัดเฉพาะ **สีตัวอักษร** เพราะนั่นคือสิ่งที่ตาอ่านแล้วรู้สึก "ลายตา"
 *  · กราฟ (`svg`) — สีในกราฟคือข้อมูล ไม่ใช่การตกแต่ง (พาเลตกราฟมีกฎของตัวเองใน UI §6.9)
 *  · หน้าที่ harness เรนเดอร์ไม่ขึ้น — รายงานแยกเป็น `เปิดไม่ได้` ไม่ใช่ 0 (ห้ามนับว่าผ่าน)
 *
 * ใช้: เปิด `npx vite --config audit/vite.audit.mjs` ค้างไว้ แล้ว
 *      `node audit/colorsweep.mjs`                  — ทุกหน้า
 *      `node audit/colorsweep.mjs DailyReport Obeya` — เจาะเฉพาะหน้า
 *      `OPEN=1 node audit/colorsweep.mjs DailyReport` — กางแผงที่หุบอยู่ก่อนวัด (หน้าที่มี
 *        `localStorage dr_live_collapse_*`) ⇒ เห็นสีในแถวรายการด้วย ไม่ใช่แค่หัวการ์ด
 *      `THEME=dark node audit/colorsweep.mjs`      — เลือกธีม (24/12 · ไม่ใส่ = ธีมตั้งต้นของแอป = สว่างตาม STD)
 *        ⇒ หน้าที่ทำเสร็จต้องผ่าน **ทั้ง 2 ธีม** — เดิมสวีปเปิดแต่ธีมมืด ธีมสว่างเลยไม่เคยถูกตรวจ
 *      `CONC=4` เปิดพร้อมกันกี่แท็บ (ตั้งต้น 4) · `PW_CHROME=<path>` ชี้ Chrome ของเครื่อง (ตั้งต้น /opt/pw-browsers/chromium)
 *
 *  5. `จาง` 🔴 (24/12) ตัวหนังสือที่คอนทราสต์กับพื้นจริงต่ำกว่า WCAG AA (4.5 · ตัวใหญ่ 3) = อ่านยาก
 *     พื้นจริง = ไล่ขึ้นหาพื้นทึบแล้วซ้อน alpha · ข้ามปุ่มที่ปิด/หรี่ (`disabled` · opacity<1 = ตั้งใจจาง)
 *     และข้ามที่พื้นเป็นภาพ/ไล่เฉด (วัดไม่ได้ ไม่นับว่าผิด)
 */
import { chromium } from 'playwright';

const VIEW = { width: 1600, height: 1000 };
const TZ = { timezoneId: 'Asia/Bangkok' };
const ONLY = process.argv.slice(2);
const OPEN = process.env.OPEN === '1';
const THEME = process.env.THEME || '';
const CONC = Math.max(1, Number(process.env.CONC) || 4);

const b = await chromium.launch({ executablePath: process.env.PW_CHROME || '/opt/pw-browsers/chromium' });
const p0 = await b.newPage({ ...TZ });
await p0.goto('http://localhost:5199/audit/index.html'); await p0.waitForTimeout(1200);
const ALL = await p0.evaluate(() => window.__PAGES); await p0.close();
const PAGES = ONLY.length ? ALL.filter(n => ONLY.includes(n)) : ALL;

const measure = () => {
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  /** แปลงค่าสีใดๆ ให้เป็นรูป `rgb(r, g, b)` ที่เทียบกันได้ (token เขียนเป็น hex) */
  const norm = (v) => {
    if (!v) return '';
    const d = document.createElement('span');
    d.style.color = v; document.body.appendChild(d);
    const out = getComputedStyle(d).color; d.remove();
    return out;
  };
  /* สีกลาง = สีที่ "ไม่ได้สื่อสถานะ" — ตัวหนังสือปกติ/รอง/จาง + ตัวอักษรบนปุ่มทึบ */
  const NEUTRAL = new Set(['--text', '--text2', '--muted', '--accent-ink'].map(n => norm(css(n))));
  NEUTRAL.add('rgb(255, 255, 255)'); NEUTRAL.add('rgb(0, 0, 0)');
  /* พาเลต 5 สีที่อนุญาต (UI §6.17) */
  const PALETTE = new Map(['--green', '--amber', '--red', '--blue', '--accent']
    .map(n => [norm(css(n)), n]));
  /* `--purple` = token ที่ **เลิกใช้แล้ว** (04/11) แต่ของเก่ายังอ้างอยู่ — แยกรายงานจาก "สีดิบ"
     เพราะคนละงานกัน: อันนี้แค่ย้ายไป `--blue` · สีดิบต้องหาว่าเขียนไว้ตรงไหน */
  const DEPRECATED = new Map([['--purple', norm(css('--purple'))]].map(([n, c]) => [c, n]));
  /* เอาสีเส้นขอบมาเป็นสีตัวอักษร = ตัวหนังสือจมพื้น (คนละเรื่องกับ "สีเยอะ") */
  const BORDERY = new Map(['--border', '--border2'].map(n => [norm(css(n)), n]));

  const out = { dots: 0, colors: {}, offPalette: [], borderText: [], deprecated: [], faint: [] };
  /* ── คอนทราสต์จริง (WCAG) ── */
  const rgba = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null;
    const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
  const over = (top, bot) => { const a = top[3]; return [0, 1, 2].map(i => top[i] * a + bot[i] * (1 - a)).concat(1); };
  const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const pageBg = rgba(getComputedStyle(document.body).backgroundColor);
  const rootBg = (pageBg && pageBg[3] === 1) ? pageBg : (rgba(getComputedStyle(document.documentElement).backgroundColor) || [255, 255, 255, 1]);
  /** พื้นจริงหลังตัวหนังสือ · null = วัดไม่ได้ (ภาพ/ไล่เฉด) หรือตั้งใจจาง (หรี่/ปิด) */
  const bgOf = (el) => {
    const layers = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (Number(cs.opacity) < 1 || n.disabled || n.getAttribute('aria-disabled') === 'true') return null;
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;
      const c = rgba(cs.backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
    }
    let bg = (layers.length && layers[layers.length - 1][3] >= 1) ? layers.pop() : rootBg;
    while (layers.length) bg = over(layers.pop(), bg);
    return bg;
  };
  for (const el of document.querySelectorAll('*')) {
    if (el.closest('svg')) continue;                       // สีในกราฟ = ข้อมูล ไม่ใช่การตกแต่ง
    const t = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join('').trim();
    if (!t) continue;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) continue;          // ซ่อนอยู่ = คนไม่เห็น ไม่นับ
    const cs = getComputedStyle(el);
    const c = cs.color;
    const bg = bgOf(el);
    const fg = rgba(c);
    if (bg && fg && fg[3] > 0) {
      const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && Number(cs.fontWeight) >= 700);
      const r2 = ratio(over(fg, bg), bg);
      if (r2 < (big ? 3 : 4.5)) out.faint.push(`${r2.toFixed(2)} ${c} บน rgb(${bg.slice(0, 3).map(Math.round).join(', ')}) "${t.slice(0, 30)}"`);
    }
    if (NEUTRAL.has(c)) continue;
    out.dots++;
    out.colors[c] = (out.colors[c] || 0) + 1;
    const sample = t.slice(0, 30);
    if (BORDERY.has(c)) out.borderText.push(`${BORDERY.get(c)} → "${sample}"`);
    else if (DEPRECATED.has(c)) out.deprecated.push(`${DEPRECATED.get(c)} "${sample}"`);
    else if (!PALETTE.has(c)) out.offPalette.push(`${c} "${sample}"`);
  }
  return out;
};

const rows = [];
const broken = [];
const one = async (name) => {
  const p = await b.newPage({ viewport: VIEW, ...TZ });
  if (OPEN) {
    await p.addInitScript(() => {
      for (const k of ['prod_orders', 'defects', 'downtime', 'mat_breakdown', 'overdue', 'session_list']) {
        try { localStorage.setItem('dr_live_collapse_' + k, '0'); } catch { /* localStorage ปิด */ }
      }
    });
  }
  try {
    await p.goto(`http://localhost:5199/audit/index.html?p=${name}&role=admin${THEME ? `&theme=${THEME}` : ''}`,
      { waitUntil: 'domcontentloaded', timeout: 20000 });
    await p.waitForTimeout(2200);
    const crashed = await p.evaluate(() => !!window.__crash);
    if (crashed) { broken.push(name); await p.close(); return; }
    const m = await p.evaluate(measure);
    const uniq = (a) => [...new Set(a)];
    rows.push({ name, dots: m.dots, colors: Object.keys(m.colors).length,
      off: uniq(m.offPalette), border: uniq(m.borderText), dep: uniq(m.deprecated), faint: uniq(m.faint) });
  } catch {
    broken.push(name);
  }
  await p.close();
};
/* เปิดพร้อมกัน CONC แท็บ (24/12) — เดิมทีละหน้า ~6 นาที/113 หน้า · แต่ละแท็บแยกกัน ผลไม่ขึ้นกับลำดับ */
const queue = [...PAGES];
await Promise.all(Array.from({ length: Math.min(CONC, queue.length) }, async () => {
  while (queue.length) await one(queue.shift());
}));
await b.close();

const bad = rows.filter(r => r.off.length || r.border.length || r.faint.length);
const score = (r) => r.off.length + r.border.length + r.faint.length;
rows.sort((a, b2) => score(b2) - score(a) || b2.dots - a.dots);

console.log(`\nตรวจ ${rows.length} หน้า @${VIEW.width}px · ธีม ${THEME || 'ตั้งต้น'}${OPEN ? ' (กางแผงแล้ว)' : ''}`
  + ` — ผิดกติกาสี ${bad.length} หน้า\n`);
console.log('นอกพาเลต  สีเส้นขอบ  จาง  เลิกใช้  จุดมีสี  กี่สี  หน้า');
for (const r of rows.slice(0, 60)) {
  if (!score(r) && !r.dep.length && r.dots < 25) continue;
  console.log(`${String(r.off.length).padStart(8)}${String(r.border.length).padStart(11)}${String(r.faint.length).padStart(5)}`
    + `${String(r.dep.length).padStart(8)}${String(r.dots).padStart(9)}${String(r.colors).padStart(7)}  ${r.name}`);
}
const DETAIL = Number(process.env.DETAIL) || 12;
console.log(`\n── รายละเอียด ${DETAIL} หน้าแรกที่ผิดกติกา ───────────────────────────────`);
for (const r of bad.slice(0, DETAIL)) {
  console.log(`\n▸ ${r.name}`);
  r.off.slice(0, 6).forEach(x => console.log(`   นอกพาเลต  ${x}`));
  r.border.slice(0, 4).forEach(x => console.log(`   สีเส้นขอบ  ${x}`));
  r.faint.slice(0, 6).forEach(x => console.log(`   จาง       ${x}`));
  r.dep.slice(0, 3).forEach(x => console.log(`   เลิกใช้    ${x}`));
}
if (broken.length) console.log(`\n⚠️ เปิดไม่ได้/พัง ${broken.length} หน้า (ยังไม่ได้วัด): ${broken.join(' · ')}`);
/* `JSON_OUT=<ไฟล์>` เก็บผลดิบทุกหน้า (24/12) — ไว้รวมว่าสีคู่ไหนผิดซ้ำหลายหน้า = แก้ที่ของกลางทีเดียว */
if (process.env.JSON_OUT) (await import('node:fs')).writeFileSync(process.env.JSON_OUT, JSON.stringify({ theme: THEME, rows, broken }, null, 1));
