/* ══ audit/dupfilter.mjs — ชี้เป้า "ช่องเลือกซ้ำซ้อนบนจอเดียวกัน" (30/11 · คำสั่ง user) ═══════
   คำถาม: หน้าไหนมี dropdown 2 ช่องที่เลือก "ของอย่างเดียวกัน" บนจอเดียวกัน
          (เคสต้นเรื่อง: /oee-analytics ตัวกรองขอบเขตหัวเพจ vs ช่องเลือกไลน์บนการ์ดผังไลน์)
   วิธี: เปิดทุกหน้าใน harness → เก็บ <select> ที่ "มองเห็นจริงตอนเปิดหน้า" → เทียบชุดตัวเลือก
         (normalize ไอคอน/ย่อหน้าออกก่อน — ช่องต้นไม้เขียน "🔗 LINE A" ช่องแบน "LINE A")
         คู่ไหนทับกัน ≥60% = **ต้องสงสัย ไปดูของจริงต่อ** — ไม่ใช่คำตัดสิน
   🔴 เป็นตัวช่วยชี้เป้า ไม่ใช่ด่าน build · ฟอร์ม/ช่องกรอกที่โชว์ค้างก็ติดมาด้วยเป็นปกติ
   ต้องเปิด harness ค้าง: npx vite --config audit/vite.audit.mjs
   ONLY='Page&tab=x,Page2' node audit/dupfilter.mjs = เฉพาะหน้าที่ระบุ
   ══════════════════════════════════════════════════════════════════════════════════════════ */
import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const p0 = await b.newPage()
await p0.goto('http://localhost:5199/audit/index.html?p=__list__', { waitUntil: 'domcontentloaded' })
await p0.waitForTimeout(800)
const ONLY = (process.env.ONLY || '').split(',').map(s => s.trim()).filter(Boolean)
const PAGES = ONLY.length ? ONLY : await p0.evaluate(() => window.__PAGES); await p0.close()

const hits = []
for (const name of PAGES) {
  const page = await b.newPage({ viewport: { width: 1600, height: 1100 } })
  try {
    await page.goto(`http://localhost:5199/audit/index.html?p=${name}&role=admin`, { waitUntil: 'domcontentloaded', timeout: 25000 })
    await page.waitForTimeout(2200)
    const sels = await page.evaluate(() => {
      const vis = el => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el)
        return r.width > 20 && r.height > 8 && st.visibility !== 'hidden' && st.display !== 'none' }
      const norm = t => t.replace(/[\u{1F300}-\u{1FAFF}\u{2190}-\u{2BFF}️]/gu, '').replace(/\s+/g, ' ').trim()
      const label = el => (el.getAttribute('title') || el.closest('div')?.querySelector('h2,h3,h4')?.textContent
        || el.previousElementSibling?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 44)
      return [...document.querySelectorAll('select')].filter(vis).map(s => ({
        label: label(s), sel: norm(s.options[s.selectedIndex]?.textContent || ''),
        inFilterBar: !!s.closest('.filter-bar,[class*=ilter]'),
        opts: [...s.options].map(o => norm(o.textContent)).filter(Boolean),
      }))
    })
    /* 🔴 ยุบช่องที่ "เหมือนกันเป๊ะ" ก่อน — ตารางที่มี dropdown ต่อแถว (เช็คชื่อ: ไลน์ของพนักงานรายคน)
       ไม่ใช่ตัวกรองซ้ำ มันคือช่องกรอกของแต่ละแถว ⇒ ไม่ยุบ = รายงานท่วมด้วยคู่ของแถวเดียวกัน */
    const seen = new Map()
    for (const x of sels) {
      const key = `${x.label}|${x.opts.length}|${x.opts.slice(0, 3).join('§')}`
      if (seen.has(key)) { seen.get(key).n++; continue }
      seen.set(key, { ...x, n: 1 })
    }
    const uniq = [...seen.values()]
    for (let a = 0; a < uniq.length; a++) for (let c = a + 1; c < uniq.length; c++) {
      /* เอาเฉพาะคู่ที่ "อย่างน้อยหนึ่งช่องเป็นตัวกรองบนแถบกรอง" = ช่องที่บอกว่า 'กำลังดูอะไรอยู่'
         คู่ที่เป็นช่องกรอกในฟอร์มทั้งคู่ ไม่ใช่เรื่องที่ตามหา */
      if (!uniq[a].inFilterBar && !uniq[c].inFilterBar) continue
      const A = new Set(uniq[a].opts), B = new Set(uniq[c].opts)
      if (A.size < 3 || B.size < 3) continue
      const inter = [...A].filter(x => B.has(x)).length
      const ov = inter / Math.min(A.size, B.size)
      if (ov >= 0.6) hits.push({ name, ov: Math.round(ov * 100), a: uniq[a], c: uniq[c] })
    }
  } catch (e) { console.log(`${name}: ❌ ${String(e).slice(0, 80)}`) }
  await page.close()
}
await b.close()
console.log(`\nตรวจ ${PAGES.length} หน้า — คู่ช่องที่ตัวเลือกทับกัน ≥60%: ${hits.length} คู่ (ต้องไปดูของจริงทีละคู่)\n`)
for (const h of hits) {
  console.log(`• ${h.name}  (ทับ ${h.ov}%)`)
  for (const x of [h.a, h.c])
    console.log(`    [${x.inFilterBar ? 'แถบกรอง ' : 'ในเนื้อหา'}]${x.n > 1 ? ` ×${x.n}` : ''} "${x.label}" = "${x.sel}" · ${x.opts.length} ตัวเลือก: ${x.opts.slice(0, 3).join(' / ')}`)
}
