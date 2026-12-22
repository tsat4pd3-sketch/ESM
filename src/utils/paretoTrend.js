/* ══ 📈 แนวโน้มของ "เรื่องที่เจาะ" จากพาเรโต (2026-12-21 · คำสั่ง user) ══════════════════════════
   ที่มา: ทีมงานกดแท่งพาเรโต (เช่น "ราง Conveyor มีปัญหา") แล้วอยากรู้ว่า **แต่ละเดือนทิศทางลดลงหรือเพิ่มขึ้น**
   ใช้ในแท็บ "แนวโน้ม" ของหน้าต่างเจาะลึก `<ParetoAbcChart trendRange>`

   กติกา:
   • ช่วงข้อมูล = **ช่วงของแถบเวลาบนหน้า** (ตัวกรองเดียวกัน = ข้อมูลชุดเดียวกัน · ไม่ดึงเพิ่ม)
   • แกนเติมถังว่างครบทุกถัง (`bucketAxis`) — ถังที่ไม่มีเรื่องนี้ = 0 จริง (เพราะแถวในช่วงโหลดมาครบแล้ว)
   • 🔴 **ถังที่ช่วงเลือกครอบไม่เต็ม (`partial`) ห้ามเอาไปตัดสินทิศทาง** — เดือนนี้วันที่ 21 มีแค่ 21 วัน
     ⇒ ยอดย่อมต่ำกว่าเดือนเต็ม แล้วจะอ่านเป็น "ลดลง" ทั้งที่ยังไม่จบเดือน · ยังวาดอยู่ (จาง) แต่ไม่นับ
   • ทิศทาง = เส้นตรง least squares บนถังเต็ม · ต้องมี ≥ `MIN_POINTS` ถัง ไม่งั้น `unknown` (ห้ามเดา)
     · ตัดสินทิศทาง: ค่าบนเส้นจากถังแรก→ถังสุดท้าย เทียบค่าเฉลี่ย (`changePct`) · |changePct| < `FLAT_PCT` = ทรงตัว
     · **ตัวเลข % ที่โชว์บนป้าย = `pctFromStart`** = (ปลายเส้น − ต้นเส้น) ÷ ต้นเส้น (22/12 · คำสั่ง user)
       เดิมโชว์ `changePct` ⇒ ขาลงได้ "−149%" ซึ่งอ่านไม่ได้ (ลดเกิน 100% ไม่มีจริง) · เส้นถูกตัดที่ 0 จึงลดได้ไม่เกิน −100%
       ต้นเส้น = 0 (เริ่มจากไม่เกิดเลย) ⇒ `null` — หารไม่ได้ ห้ามเขียนเป็น ∞/เลขมั่ว
   • แถวที่ไม่มีวันที่/อยู่นอกช่วง = นับแยก `outside` ให้จอเขียน (ห้ามหายเงียบ)
   • 🔴 **ช่วงก่อนระบบมีข้อมูล ≠ 0** — `dataFrom` = วันแรกที่พาเรโตทั้งก้อน (ทุกประเภท) มีแถว ⇒ ถังที่จบก่อนวันนั้น
     ตัดออกจากแกน (`noDataBefore`) · ถังที่คร่อมวันนั้น = `partial` (เจอจริงตอนจำลอง 21/12: ม.ค.–ก.ค. นับเป็น 0
     แล้วสไปก์เดียวใน ส.ค. อ่านเป็น "เพิ่มขึ้น +200%")
   • เกิดจริง (ยอด > 0) ไม่ถึง `MIN_ACTIVE` ถัง = `unknown` — เกิดครั้งเดียวบอกทิศทางไม่ได้
   ═══════════════════════════════════════════════════════════════════════════════════════ */
import { bucketKey, bucketAxis, bucketLabel, addDays, periodBounds, isDateStr } from './timeRange.js';

export const MIN_POINTS = 3;     // ถังเต็มขั้นต่ำที่จะบอกทิศทาง
export const FLAT_PCT = 10;      // เปลี่ยนไม่ถึง ±10% ของค่าเฉลี่ย = ทรงตัว
export const MIN_ACTIVE = 2;     // ถังเต็มที่ "เกิดจริง" ขั้นต่ำ

/** ช่วงวันจริงของถัง (from–to) */
export function bucketSpan(key, scale) {
  if (scale === 'day') return isDateStr(key) ? { from: key, to: key } : null;
  if (scale === 'week') return isDateStr(key) ? { from: key, to: addDays(key, 6) } : null;
  if (scale === 'month') return periodBounds('month', `${key}-01`);
  if (scale === 'year') return periodBounds('year', `${key}-01-01`);
  return null;
}

/**
 * ยอดรายถังของแถวที่เจาะ
 * @param recs  แถวดิบ `{ date, value, baht }`
 * @param opt   `{ from, to, scale, valOf?, dataFrom? }` — `valOf(r)` คืน null = ไม่นับ (เช่นตีมูลค่าไม่ได้)
 *               `dataFrom` = วันแรกที่มีข้อมูลในระบบ (ถังที่จบก่อนนี้ถูกตัดออก ไม่ใช่ 0)
 * @returns `{ rows: [{ key, label, value, count, partial, qty, baht, unpriced, recs }], outside: { count, value }, skipped, noDataBefore }`
 *   `value/count` = ตามแกนที่เลือก (ใช้วาดกราฟ+ทิศทาง) · `qty/baht/unpriced/recs` = ยอดรวมทุกแถวในถัง
 *   (ตารางสรุปรายถังใต้กราฟ — 22/12 user "เลือกเดือนก็ควรรวมเดือน ไม่ใช่แต่รายวัน") ·
 *   `baht` นับเฉพาะแถวที่ตีมูลค่าได้ · `unpriced` = จำนวนแถวที่ตีไม่ได้ (ห้ามเดาเป็น 0)
 */
export function trendSeries(recs = [], { from, to, scale, valOf = (r) => Number(r.value) || 0, dataFrom = null } = {}) {
  const start = isDateStr(dataFrom) && dataFrom > from ? dataFrom : from;
  const axis = bucketAxis(from, to, scale).filter(k => { const sp = bucketSpan(k, scale); return !sp || sp.to >= start; });
  const idx = new Map(axis.map((k, i) => [k, i]));
  const rows = axis.map(key => {
    const sp = bucketSpan(key, scale);
    return { key, label: bucketLabel(key, scale), value: 0, count: 0,
      partial: !sp || sp.from < start || sp.to > to, qty: 0, baht: 0, unpriced: 0, recs: 0 };
  });
  const outside = { count: 0, value: 0 };
  let skipped = 0;
  recs.forEach(r => {
    const d = r?.date;
    const k = isDateStr(d) && d >= from && d <= to ? bucketKey(d, scale) : null;
    const i = k == null ? undefined : idx.get(k);
    if (i !== undefined) {
      const row = rows[i];
      row.qty += Number(r.value) || 0; row.recs++;
      if (r?.baht == null) row.unpriced++; else row.baht += Number(r.baht) || 0;
    }
    const v = valOf(r);
    if (v == null) { skipped++; return; }
    if (i === undefined) { outside.count++; outside.value += v; return; }
    rows[i].value += v; rows[i].count++;
  });
  return { rows, outside, skipped, noDataBefore: start > from ? start : null };
}

/**
 * ทิศทางจากถังเต็ม (ไม่นับ `partial`)
 * @returns `{ dir: 'up'|'down'|'flat'|'unknown', reason?: 'few'|'sparse', n, active, slope, mean, changePct, pctFromStart, fitStart, fitEnd, fit: Map<key, number> }`
 */
export function trendDirection(rows = [], { minPoints = MIN_POINTS, flatPct = FLAT_PCT, minActive = MIN_ACTIVE } = {}) {
  const pts = rows.filter(r => !r.partial);
  const n = pts.length;
  const active = pts.filter(r => r.value > 0).length;
  const none = { slope: null, mean: null, changePct: null, pctFromStart: null, fitStart: null, fitEnd: null, fit: new Map() };
  if (n < minPoints) return { dir: 'unknown', reason: 'few', n, active, ...none };
  if (active > 0 && active < minActive) return { dir: 'unknown', reason: 'sparse', n, active, ...none };
  const xm = (n - 1) / 2;
  const mean = pts.reduce((s, r) => s + r.value, 0) / n;
  let sxy = 0, sxx = 0;
  pts.forEach((r, i) => { sxy += (i - xm) * (r.value - mean); sxx += (i - xm) ** 2; });
  const slope = sxx ? sxy / sxx : 0;
  const fit = new Map(pts.map((r, i) => [r.key, Math.max(0, mean + slope * (i - xm))]));
  if (mean === 0) return { dir: 'flat', n, active, slope: 0, mean, changePct: 0, pctFromStart: 0, fitStart: 0, fitEnd: 0, fit };
  const changePct = (slope * (n - 1)) / mean * 100;
  const dir = Math.abs(changePct) < flatPct ? 'flat' : changePct > 0 ? 'up' : 'down';
  const fitStart = fit.get(pts[0].key), fitEnd = fit.get(pts[n - 1].key);
  const pctFromStart = fitStart > 0 ? (fitEnd - fitStart) / fitStart * 100 : null;
  return { dir, n, active, slope, mean, changePct, pctFromStart, fitStart, fitEnd, fit };
}
