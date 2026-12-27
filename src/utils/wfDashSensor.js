/* ══ 📈 wfDashSensor — การ์ด Machine Parameter ในแดชบอร์ด e-Workflow (ค่าเซนเซอร์เครื่องจักร) · 2026-12-07 ══════
   user 07/12: "ให้สร้างแดชบอร์ดของ machine parameter ด้วยฟีเจอร์ create dashboard"
   แหล่งข้อมูล (DR "Product DB" · อ่านอย่างเดียว · anon SELECT ได้):
     · `sensor_readings` — 1 แถว/นาที/จุด (`kind_key` · `point` = ชื่ออุปกรณ์ · `bucket_at` · `value`) **เก็บ 7 วัน**
     · `sensor_daily`    — สรุปรายวัน (`n` · `v_sum` · `v_min` · `v_max`) ใช้กับช่วงยาว
   ทะเบียนชนิด/หน่วย = `integration_kinds` ผ่าน `mergeKinds()` (utils/integrationKinds.js) — ห้ามประกาศหน่วยเองที่นี่
   🔴 ข้อมูลไม่พอ = `null` + จอเขียนเหตุผล ห้ามคืน 0 · จุดที่ไม่มีค่าใหม่นาน = ติดป้าย "ไม่มีค่าใหม่" ห้ามโชว์ค่าเก่าเหมือนค่าสด
   🔴 ค่าเฉลี่ยรายวัน = v_sum ÷ n (n = 0 ⇒ null) · ห้ามเฉลี่ยของค่าเฉลี่ย
   ⚠️ pure — ห้าม import supabase
   ═══════════════════════════════════════════════════════════════════════════════════════════════════════════ */
import { SENSOR_KEEP_DAYS, SOURCE_STALE_MIN } from './integrationKinds.js';

/** ช่วงที่การ์ดแสดง — นาทีล่าสุดอ่าน sensor_readings · "ตามช่วงที่เลือก" อ่าน sensor_daily */
export const SENSOR_WINDOWS = [
  { key: '1h', label: '1 ชม.', min: 60 },
  { key: '8h', label: '8 ชม.', min: 480 },
  { key: '24h', label: '24 ชม.', min: 1440 },
  { key: 'range', label: 'ตามช่วงที่เลือก (รายวัน)', min: null },
];
export const DEFAULT_SENSOR_WIN = '8h';
const winOf = (card) => SENSOR_WINDOWS.find(w => w.key === card?.win) || SENSOR_WINDOWS.find(w => w.key === DEFAULT_SENSOR_WIN);
export const isMinuteWin = (card) => winOf(card).min != null;

/** การ์ดชุดนี้ต้องโหลดอะไร — `kinds` ที่ใช้ · นาทีย้อนหลังสูงสุด (null = ไม่ต้องโหลดรายนาที) · ต้องโหลดรายวันไหม */
export function sensorPlan(cards = []) {
  const sc = cards.filter(c => c?.type === 'sensor_trend' && c.kind);
  /* 🧩 22/12 การ์ด BI แหล่ง "เซนเซอร์สด" (wfDashCustom `sensor_live`) = รายนาทีเสมอ · หน้าต่าง 1/8/24 ชม. (ค่าอื่น = 8 ชม.) */
  const live = cards.filter(c => c?.type === 'custom' && c.src === 'sensor_live' && c.kind).map(c => ({ ...c, win: isMinuteWin(c) ? c.win : DEFAULT_SENSOR_WIN }));
  const kinds = [...new Set([...sc, ...live].map(c => c.kind))].sort();
  const mins = [...sc.filter(isMinuteWin), ...live].map(c => winOf(c).min);
  const daily = sc.some(c => !isMinuteWin(c));
  return { kinds, minuteMin: mins.length ? Math.min(Math.max(...mins), SENSOR_KEEP_DAYS * 1440) : null, daily };
}

/** ช่องว่างระหว่างค่าที่ยาวกว่านี้ (นาที) = เครื่องเงียบจริง ⇒ ตัดเส้น · สั้นกว่า = ต่อเส้น (เซนเซอร์ส่งไม่ตรงนาทีกัน/ไม่ทุกนาที) */
export const SENSOR_GAP_MIN = 15;
const natural = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
const inPoints = (card, point) => !card?.points?.length || card.points.includes(point);
const num = (v) => (v == null || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));

/** จุด (อุปกรณ์) ที่เคยมีข้อมูลของชนิดนั้น — ใช้ทำตัวเลือกในแผงตั้งค่า */
export function pointsOfKind(rows = [], kind) {
  return [...new Set(rows.filter(r => r.kind_key === kind && r.point).map(r => r.point))].sort(natural);
}

/** 📈 ชุดข้อมูลของการ์ด
 *  @param minuteRows แถว sensor_readings · dailyRows แถว sensor_daily · nowMs เวลาตอนนี้ (ส่งเข้ามา — เทสตรึงได้)
 *  @returns {{ mode:'minute'|'daily', points:string[], chart:Array<{t:number}>, latest:Array<{point,value,at,staleMin,stale}>,
 *              stat:{min,max,avg}|null, n:number }} */
export function sensorSeries(card = {}, { minuteRows = [], dailyRows = [], nowMs = Date.now() } = {}) {
  const w = winOf(card);
  if (w.min != null) {
    const since = nowMs - w.min * 60_000;
    const mine = minuteRows.filter(r => r.kind_key === card.kind && inPoints(card, r.point))
      .map(r => ({ point: r.point, t: Date.parse(r.bucket_at), v: num(r.value) }))
      .filter(r => Number.isFinite(r.t) && r.t >= since && r.t <= nowMs + 60_000);
    const points = [...new Set(mine.map(r => r.point))].sort(natural);
    const byT = new Map();
    for (const r of mine) {
      if (!byT.has(r.t)) byT.set(r.t, { t: r.t });
      byT.get(r.t)[r.point] = r.v;
    }
    const chart = [...byT.values()].sort((a, b) => a.t - b.t);
    const lines = linesOf(points, mine, SENSOR_GAP_MIN * 60_000);
    const latest = points.map(p => {
      let best = null;
      for (const r of mine) if (r.point === p && r.v != null && (!best || r.t > best.t)) best = r;
      const staleMin = best ? Math.max(0, Math.floor((nowMs - best.t) / 60_000)) : null;
      return { point: p, value: best ? best.v : null, at: best ? best.t : null, staleMin, stale: staleMin == null || staleMin > SOURCE_STALE_MIN };
    });
    const vals = mine.map(r => r.v).filter(v => v != null);
    return { mode: 'minute', points, chart, lines, latest, stat: statOf(vals), n: vals.length };
  }
  /* รายวัน — ค่าเฉลี่ยวันละจุด = v_sum ÷ n · ต่ำสุด/สูงสุดของช่วง = min/max ของวัน */
  const mine = dailyRows.filter(r => r.kind_key === card.kind && inPoints(card, r.point));
  const points = [...new Set(mine.map(r => r.point))].sort(natural);
  const byT = new Map();
  let lo = null, hi = null, sum = 0, n = 0;
  for (const r of mine) {
    const t = Date.parse(`${r.day}T00:00:00+07:00`);
    if (!Number.isFinite(t)) continue;
    const rn = Number(r.n) || 0;
    const avg = rn > 0 && num(r.v_sum) != null ? Number(r.v_sum) / rn : null;
    if (!byT.has(t)) byT.set(t, { t });
    byT.get(t)[r.point] = avg;
    if (rn > 0) {
      sum += Number(r.v_sum) || 0; n += rn;
      const a = num(r.v_min), b = num(r.v_max);
      if (a != null) lo = lo == null ? a : Math.min(lo, a);
      if (b != null) hi = hi == null ? b : Math.max(hi, b);
    }
  }
  const chart = [...byT.values()].sort((a, b) => a.t - b.t);
  const dayRows = chart.flatMap(r => points.filter(p => p in r).map(p => ({ point: p, t: r.t, v: r[p] })));
  /* 14/12 คำสั่ง user "ลากต่อไปจากวันที่ 11 เลย" — มุมมองรายวันลากเส้นข้ามวันที่ไม่มีค่า (วันหยุด/ปิดคอม Node-RED)
     ไม่ตัดเส้นแล้ว · มุมมองรายนาทียังตัดเส้นที่ SENSOR_GAP_MIN เหมือนเดิม · ค่าเฉลี่ย/ต่ำสุด/สูงสุดไม่เปลี่ยน (คิดเฉพาะวันที่มีค่า) */
  const lines = linesOf(points, dayRows, Infinity);
  return { mode: 'daily', points, chart, lines, latest: [], stat: n > 0 ? { min: lo, max: hi, avg: sum / n } : null, n };
}

/** เส้นของแต่ละจุดแยกกัน (จุดต่างกันส่งคนละนาที — ห้ามรวมเป็นแถวเดียวแล้วปล่อยช่องว่าง = เส้นขาดเป็นจุดๆ)
 *  ช่องว่างเกิน gapMs ⇒ แทรก null ให้เส้นขาด (ไม่ลากเส้นทับช่วงที่เครื่องเงียบ) */
function linesOf(points, rows, gapMs) {
  return points.map(p => {
    const pts = rows.filter(r => r.point === p).sort((a, b) => a.t - b.t);
    const data = [];
    let prev = null;
    for (const r of pts) {
      if (prev != null && r.t - prev > gapMs) data.push({ t: prev + 1, v: null });
      data.push({ t: r.t, v: r.v });
      prev = r.t;
    }
    return { point: p, data };
  });
}

function statOf(vals) {
  if (!vals.length) return null;
  let lo = vals[0], hi = vals[0], s = 0;
  for (const v of vals) { if (v < lo) lo = v; if (v > hi) hi = v; s += v; }
  return { min: lo, max: hi, avg: s / vals.length };
}

/* ── ชนิดกราฟ + เกณฑ์สี (08/12 user เลือก: เส้น · เกจวัด+เกณฑ์สี · เส้น+เส้นเกณฑ์) ───────────────────────
   เกณฑ์ตั้ง "รายการ์ด" (ยังไม่มีทะเบียนเกณฑ์ต่อเครื่อง) · ว่าง = ไม่ตัดสินสี (เทา/สีเส้นเดิม) ห้ามเดาเกณฑ์ */
export const SENSOR_CHARTS = [
  { key: 'line', label: 'กราฟเส้น' },
  { key: 'gauge', label: 'เกจวัด' },
];
const numOrNull = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
/** เกณฑ์ของการ์ด · warnHi = เตือน (เหลือง) · limHi/limLo = เกินเกณฑ์ (แดง) */
export function sensorLimits(card = {}) {
  return { warnHi: numOrNull(card.warnHi), limHi: numOrNull(card.limHi), limLo: numOrNull(card.limLo) };
}
export const hasLimits = (card) => Object.values(sensorLimits(card)).some(v => v != null);
/** ระดับของค่า: 'alarm' | 'warn' | 'ok' · ไม่มีค่า/ไม่ได้ตั้งเกณฑ์ = null (ไม่ตัดสิน) */
export function sensorLevel(v, card = {}) {
  if (v == null || !Number.isFinite(v)) return null;
  const { warnHi, limHi, limLo } = sensorLimits(card);
  if (warnHi == null && limHi == null && limLo == null) return null;
  if ((limHi != null && v > limHi) || (limLo != null && v < limLo)) return 'alarm';
  if (warnHi != null && v > warnHi) return 'warn';
  return 'ok';
}
/** เพดานสเกลเกจ: ตั้งเองชนะ · ไม่ตั้ง = 1.25 × max(เกณฑ์สูงสุด, ค่าสูงสุดที่เห็น) · ไม่รู้อะไรเลย = null (เกจวาดวงเทา) */
export function gaugeMax(card = {}, stat = null) {
  const own = numOrNull(card.gMax);
  if (own != null && own > 0) return own;
  const { warnHi, limHi } = sensorLimits(card);
  const top = Math.max(limHi ?? -Infinity, warnHi ?? -Infinity, stat?.max ?? -Infinity);
  if (!Number.isFinite(top) || top <= 0) return null;
  const raw = top * 1.25, mag = 10 ** Math.floor(Math.log10(raw));
  return Math.ceil(raw / mag) * mag;   // ปัดขึ้นเป็นเลขกลม
}

/** ตัวเลขเซนเซอร์ → ข้อความ (ทศนิยมตามขนาด) */
export function fmtSensor(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  return a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2);
}
