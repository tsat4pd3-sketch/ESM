/* ══ 📈 Smart Factory → จอ Std OEE ของจุดโปรเจค OEE (แบบ "OEE 800Ton" ของระบบเดิม · 06/12 · คำสั่ง user · loop smf01) ══
   user: "อยากสร้างหน้าที่เป็น Std Oee ก่อน … ตัวอย่างหน้าต่างที่สร้างจากระบบอื่น ฉันอยากได้ใกล้เคียงเดิม อันนี้คือ OEE 800Ton"
   user เคาะ 06/12: ข้อมูลจากรายงานผลิต (DR) ก่อน — ต่อ PLC ผ่าน Node-RED ทีหลัง "หน้าจอไม่เปลี่ยน"

   ไฟล์สูตรล้วน (ไม่มี React · ไม่ยิง DB) — ตัวโหลด `useStdOee.js` · จอ `stdOeePanel.jsx`
   🔴 OEE/A/P/Q มาจาก `computeLiveOee` (กะเปิด) / ค่าที่ stamp ตอนปิดกะ — **ไฟล์นี้ไม่คิด OEE เอง**
   🔴 ยอดผลิต = `producedTotalCount` · เป้า = `orderPlanQty` · ยอดสแกน = `orderProducedQty` · ชิ้น→จังหวะ = `collapsePairShots`
   🔴 หมวด downtime = `dtCategoryOf` (ค่าที่ตรึงชนะทะเบียนสด) · ช่วงพัก = `breakIntervalsIn` (ตัวโหลดส่งมา)
   · Breakdown (นาที) / ไทม์ไลน์ = คำถาม "เครื่องหยุดกี่นาที/ตอนไหน" ⇒ นาทีเต็ม ไม่ใช่ฐานเวลา %A
   · ไม่รู้ = null (ห้ามโชว์ 0) · ฟังก์ชันที่ขึ้นกับเวลาตอนนี้รับ `nowMs` (เทสตรึงค่า) */
import { dtCategoryOf, orderPlanQty, orderProducedQty, orderCloseMs, producedTotalCount } from '../../utils/oee.js';
import { collapsePairShots } from '../../utils/pairTotals.js';
import { machineKey } from '../../utils/machineNo.js';

/** โครงการที่มี "หมุด" บนผังโรงงาน (user 06/12 "Smart : OEE, Energy, Vision") — workflow/tpm อยู่ในทะเบียนโครงการแต่ไม่มีหมุด */
export const PIN_PROJECTS = ['oee', 'energy', 'vision'];
export const isPinProject = (code) => PIN_PROJECTS.includes(code);

/* ป้ายไทม์ไลน์ — ชื่ออังกฤษตามจอเดิม + คำไทยใต้ · สี = token เท่านั้น (Andon: แดง = เครื่องเสียเท่านั้น) */
export const TL_KINDS = [
  { key: 'work',      short: 'Work', en: 'WORKING',               th: 'เดินเครื่อง',            color: 'var(--green)' },
  { key: 'break',     short: 'Break', en: 'BREAK ON PLAN',         th: 'พัก / หยุดตามแผน',      color: 'var(--amber)' },
  { key: 'die',       short: 'Die', en: 'DIES CHANGE',           th: 'เปลี่ยน / ปรับแม่พิมพ์', color: 'var(--purple)' },
  { key: 'breakdown', short: 'BD', en: 'BREAKDOWN',             th: 'เครื่องเสีย',            color: 'var(--red)' },
  { key: 'stop',      short: 'Stop', en: 'OTHER STOP',            th: 'หยุดอื่นนอกแผน',        color: 'var(--blue)' },
  { key: 'none',      short: 'None', en: 'NO PRODUCTION PLANNED', th: 'ไม่มีแผนผลิต',          color: 'var(--bg3)' },
];
export const tlKind = (k) => TL_KINDS.find(x => x.key === k) || TL_KINDS[TL_KINDS.length - 1];

const num = (x) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
const r1 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10);
const MIN = 60000;

/** กลุ่ม Six Big Loss ของใบ downtime (embed ชื่อ `type` หรือ `dr_downtime_types`) */
export const sixLossOf = (d) => d?.type?.six_big_loss ?? d?.dr_downtime_types?.six_big_loss ?? null;

/** ชนิดของใบ downtime บนไทม์ไลน์: setup = เปลี่ยนแม่พิมพ์ · ตามแผน = break · breakdown = เครื่องเสีย · ที่เหลือ = หยุดอื่น */
export function dtKind(d) {
  if (sixLossOf(d) === 'setup') return 'die';
  if (dtCategoryOf(d) === 'planned') return 'break';
  if (sixLossOf(d) === 'breakdown') return 'breakdown';
  return 'stop';
}

/** ใบ downtime ยังเปิดอยู่ไหม (ไม่มีเวลาจบ และไม่มีนาที — กติกาเดียวกับ `isOpenDT`) */
export const dtIsOpen = (d) => !!d && !d.ended_at && d.duration_min == null;

/** ช่วงเวลาของใบ downtime (ms) · กรอกแค่นาทีไม่มีเวลาเริ่ม = null (วางบนแกนไม่ได้ — จอนับแยก) · ยังเปิด = ถึง nowMs */
export function dtSpan(d, nowMs) {
  if (!d?.started_at) return null;
  const st = new Date(d.started_at).getTime();
  if (!Number.isFinite(st)) return null;
  let en = d.ended_at ? new Date(d.ended_at).getTime() : NaN;
  if (!Number.isFinite(en)) en = d.duration_min != null ? st + num(d.duration_min) * MIN : nowMs;
  return { st, en: Math.max(st, en) };
}

/** นาทีที่เครื่องหยุดของใบ (เต็ม) — ยังเปิด = ถึงตอนนี้ */
export function dtMinutes(d, nowMs) {
  if (d?.duration_min != null) return num(d.duration_min);
  const sp = dtSpan(d, nowMs);
  return sp ? Math.max(0, (sp.en - sp.st) / MIN) : 0;
}

/** กรอบกะของวันงาน (เวลาเครื่อง = เวลาไทย): เช้า 08:00–20:00 · ดึก 20:00–08:00 ของวันถัดไป */
export function shiftFrame(workDate, shift) {
  const d0 = new Date(`${workDate}T08:00:00`).getTime();
  if (!Number.isFinite(d0)) return null;
  return shift === 'night' ? { st: d0 + 12 * 3600000, en: d0 + 24 * 3600000 } : { st: d0, en: d0 + 12 * 3600000 };
}

/**
 * ไทม์ไลน์ของกรอบกะ 1 แถบ → [{ s, e, kind }] เรียงเวลา (ช่วงอนาคตไม่วาด)
 * ลำดับตัดสินต่อช่วง: นอกกะ = none · ในช่วงพักนโยบาย = break · มี downtime ทับ = ชนิดที่หนักสุด · ที่เหลือ = work
 * @param {{ frame:{st,en}, spans:{st,en}[], downtimes:object[], breaks:[number,number][], nowMs:number }} a
 */
export function timelineSegments({ frame, spans = [], downtimes = [], breaks = [], nowMs }) {
  if (!frame) return { segs: [], noTime: 0 };
  const end = Math.min(frame.en, nowMs);
  if (!(end > frame.st)) return { segs: [], noTime: 0 };
  const rank = { breakdown: 4, die: 3, stop: 2, break: 1 };
  const dts = []; let noTime = 0;
  for (const d of downtimes) {
    const sp = dtSpan(d, nowMs);
    if (!sp) { noTime += 1; continue; }
    if (sp.en <= frame.st || sp.st >= end) continue;
    dts.push({ ...sp, kind: dtKind(d) });
  }
  const pts = new Set([frame.st, end]);
  const add = (t) => { if (t > frame.st && t < end) pts.add(t); };
  for (const s of spans) { add(s.st); add(s.en); }
  for (const b of breaks) { add(b[0]); add(b[1]); }
  for (const d of dts) { add(d.st); add(d.en); }
  const cuts = [...pts].sort((a, b) => a - b);
  const segs = [];
  for (let i = 0; i < cuts.length - 1; i += 1) {
    const a = cuts[i], b = cuts[i + 1], mid = (a + b) / 2;
    let kind = 'none';
    if (spans.some(s => mid >= s.st && mid < s.en)) {
      if (breaks.some(x => mid >= x[0] && mid < x[1])) kind = 'break';
      else {
        let best = null;
        for (const d of dts) if (mid >= d.st && mid < d.en && (!best || rank[d.kind] > rank[best])) best = d.kind;
        kind = best || 'work';
      }
    }
    const last = segs[segs.length - 1];
    if (last && last.kind === kind && last.e === a) last.e = b; else segs.push({ s: a, e: b, kind });
  }
  return { segs, noTime };
}

/** นาทีต่อชนิดของไทม์ไลน์ (กราฟ Production Time) — นับเฉพาะในกะ (none ไม่นับ) */
export function timelineMinutes(segs = []) {
  const out = { work: 0, break: 0, die: 0, breakdown: 0, stop: 0 };
  for (const s of segs) if (s.kind in out) out[s.kind] += (s.e - s.s) / MIN;
  for (const k of Object.keys(out)) out[k] = Math.round(out[k]);
  return out;
}

/**
 * สถานะไฟของจุดเครื่องบนรูปไลน์ (ตอนนี้ = จาก downtime ที่เปิดอยู่ · ทีหลัง = PLC)
 * @returns {{ points: {…point, state, kind}[], line: {state, kind}, unmatched: object[] }}
 *   state: 'run' (กะเปิด ไม่มีใบหยุดค้าง) · 'stop' (ใบหยุดค้างที่เครื่องนี้) · 'idle' (ไม่มีกะเปิด)
 *   unmatched = ใบหยุดค้างที่ชี้เครื่องไม่ตรงจุดไหน (เช่นลงที่แม่พิมพ์) — จอต้องเขียนบอก ห้ามหายเงียบ
 */
export function machineStates({ points = [], openDowntimes = [], live = false }) {
  const byKey = new Map();
  for (const d of openDowntimes) {
    const k = machineKey(d.machine_no || '');
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(d);
  }
  const rank = { breakdown: 4, die: 3, stop: 2, break: 1 };
  const worst = (list) => list.map(dtKind).sort((a, b) => rank[b] - rank[a])[0] || null;
  const used = new Set();
  const out = points.map(p => {
    const k = machineKey(p.machine_no || '');
    const hit = k ? byKey.get(k) : null;
    if (hit?.length) { used.add(k); return { ...p, state: 'stop', kind: worst(hit) }; }
    return { ...p, state: live ? 'run' : 'idle', kind: null };
  });
  const unmatched = openDowntimes.filter(d => !used.has(machineKey(d.machine_no || '')));
  const lineKind = worst(openDowntimes);
  return { points: out, unmatched, line: { state: !live ? 'idle' : lineKind ? 'stop' : 'run', kind: lineKind } };
}

/**
 * ข้อมูลรายพาร์ทของกะ (PART DATA · กราฟ Production Planning / Speed)
 * @param {{ orders:object[], defects:object[], ctMap:Record<string,number>, pairOf:(m:string)=>string|null,
 *   products:Map<string,object>, downtimes:object[], nowMs:number, frame:{st,en}|null }} a
 *   defects = แถว defect_logs ที่ embed `prod_orders(mat_no)` · ใบ cancelled ไม่นับ
 */
export function partRows({ orders = [], defects = [], ctMap = {}, pairOf = () => null, products = new Map(), downtimes = [], nowMs, frame = null }) {
  const by = new Map();
  for (const o of orders) {
    if (!o?.mat_no || o.status === 'cancelled') continue;
    if (!by.has(o.mat_no)) by.set(o.mat_no, []);
    by.get(o.mat_no).push(o);
  }
  const stops = downtimes.filter(d => dtKind(d) !== 'break').map(d => dtSpan(d, nowMs)).filter(Boolean);
  const rows = [];
  for (const [mat, list] of by) {
    const plan = list.reduce((s, o) => s + orderPlanQty(o), 0);
    const scanned = list.reduce((s, o) => s + orderProducedQty(o), 0);
    const produced = producedTotalCount(scanned, defects.filter(d => d?.prod_orders?.mat_no === mat));
    let st = null, en = null;
    for (const o of list) {
      const a = o.opened_at ? new Date(o.opened_at).getTime() : NaN;
      if (Number.isFinite(a)) st = st == null ? a : Math.min(st, a);
      const b = orderCloseMs(o) ?? (o.status === 'open' ? nowMs : null);
      if (b != null) en = en == null ? b : Math.max(en, b);
    }
    if (frame && st != null) st = Math.max(st, frame.st);
    if (frame && en != null) en = Math.min(en, frame.en);
    let runMin = st != null && en != null && en > st ? (en - st) / MIN : null;
    if (runMin != null) {
      for (const sp of stops) { const a = Math.max(sp.st, st), b = Math.min(sp.en, en); if (b > a) runMin -= (b - a) / MIN; }
      runMin = Math.max(0, runMin);
    }
    const ct = Number(ctMap[mat]) > 0 ? Number(ctMap[mat]) : null;
    const p = products.get(mat) || null;
    rows.push({ mat, name: p?.name || '', pNo: p?.p_no || '', customer: p?.customer || '', plan, scanned, produced, ct, runMin: runMin == null ? null : Math.round(runMin),
      openedMs: st, pair: pairOf(mat) || null, live: list.some(o => o.status === 'open') });
  }
  /* จังหวะต่อพาร์ท: ยุบคู่ RH/LH ทีละ MAT ไม่ได้ (คู่อยู่คนละ MAT) ⇒ ยุบทั้งชุดแล้วกระจายกลับตามสัดส่วน */
  const shots = collapsePairShots(rows.map(r => ({ mat_no: r.mat, qty: r.scanned })), pairOf);
  const shotOf = new Map(shots.map(s => [s.mat_no, num(s.qty)]));
  for (const r of rows) {
    r.strokes = shotOf.has(r.mat) ? shotOf.get(r.mat) : 0;
    r.sph = r.runMin > 0 ? r1(r.strokes / (r.runMin / 60)) : null;
    r.sphTarget = r.ct ? r1(3600 / r.ct) : null;
    r.pct = r.plan > 0 ? r1((r.produced / r.plan) * 100) : null;
  }
  return rows.sort((a, b) => (b.openedMs ?? 0) - (a.openedMs ?? 0));
}

/**
 * SPH ของกะ: จริง = จังหวะ ÷ ชม.เดิน (runMin จากสูตร OEE) · เป้า = จังหวะ ÷ ชม.มาตรฐาน (Σ จังหวะ×CT)
 * พาร์ทที่ไม่รู้ CT = ตัดออกจากเป้า แล้วคืน `noCt` ให้จอเขียนบอก · ไม่มีจังหวะ = null
 */
export function sphOf(parts = [], runMin) {
  const strokes = parts.reduce((s, r) => s + num(r.strokes), 0);
  const known = parts.filter(r => r.ct && r.strokes > 0);
  const stdHr = known.reduce((s, r) => s + (r.strokes * r.ct) / 3600, 0);
  const knownStrokes = known.reduce((s, r) => s + r.strokes, 0);
  return {
    strokes,
    actual: runMin > 0 && strokes > 0 ? r1(strokes / (runMin / 60)) : null,
    target: stdHr > 0 ? r1(knownStrokes / stdHr) : null,
    noCt: parts.filter(r => !r.ct && r.strokes > 0).map(r => r.mat),
  };
}

/** ครั้งเปลี่ยน/ปรับแม่พิมพ์ของกะ (กราฟ DIE CHANGE) — เรียงเวลา */
export function dieChanges(downtimes = [], nowMs) {
  return downtimes.filter(d => dtKind(d) === 'die')
    .map(d => ({ at: d.started_at || null, min: Math.round(dtMinutes(d, nowMs)), machine: d.machine_no || '', name: d.type?.name_th || d.dr_downtime_types?.name_th || '', open: dtIsOpen(d) }))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

/** นาที Breakdown ของกะ (เครื่องเสีย · นาทีเต็ม) */
export const breakdownMin = (downtimes = [], nowMs) =>
  Math.round(downtimes.filter(d => dtKind(d) === 'breakdown').reduce((s, d) => s + dtMinutes(d, nowMs), 0));

/** สีของ % (A/P/Q/OEE) เทียบเป้า — ไม่มีค่า = muted · ไม่มีเป้า = text (ห้ามเดาเขียว) */
export function pctTone(v, target) {
  if (v == null) return 'muted';
  if (target == null) return 'text';
  if (v >= target) return 'green';
  return v >= target * 0.9 ? 'amber' : 'red';
}

/**
 * 07/12 user "OEE รวมต่อวัน เพราะ 1 วันผลิตหลายรายการ ต่างจาก Assy" — รวม %OEE/A/P/Q ของหลายกะเป็น 1 วัน
 * 🔴 ไม่คิด OEE ใหม่ — ถ่วงน้ำหนักค่าของแต่ละกะ แบบเดียวกับ `oeeLine.js` / obeya_year_rollup (ห้ามเฉลี่ย % ตรงๆ):
 *    OEE·A ถ่วงเวลารับภาระของกะ (`loadMin`) · P ถ่วงเวลาเดิน (load × A) · Q ถ่วงยอดผลิต (`produced`)
 * @param {{ kpi:{oee,a,p,q}|null, loadMin:number|null, produced:number }[]} list  กะที่มีใบ (กะไม่มีกะ = ไม่ส่ง)
 * @returns {{ oee, a, p, q, n:number, noLoad:number }}  ค่าไหนไม่มีกะที่รู้ = null · `noLoad` = กะที่ไม่รู้เวลารับภาระ (ไม่เข้าสูตร ต้องเขียนบอก)
 */
export function dayKpi(list = []) {
  let wl = 0, oeeW = 0, aL = 0, aW = 0, wr = 0, pW = 0, wp = 0, qW = 0, noLoad = 0;
  for (const x of list) {
    const k = x?.kpi;
    if (!k) continue;
    const load = Number(x.loadMin) > 0 ? Number(x.loadMin) : null;
    if (load == null) { noLoad += 1; continue; }
    if (k.oee != null) { wl += load; oeeW += Number(k.oee) * load; }
    if (k.a != null) { aL += load; aW += Number(k.a) * load; }
    if (k.p != null) { const run = (load * (k.a != null ? Number(k.a) : 100)) / 100; wr += run; pW += Number(k.p) * run; }
    if (k.q != null && num(x.produced) > 0) { wp += num(x.produced); qW += Number(k.q) * num(x.produced); }
  }
  const d = (a, b) => (b > 0 ? r1(a / b) : null);
  return { oee: d(oeeW, wl), a: d(aW, aL), p: d(pW, wr), q: d(qW, wp), n: list.filter(x => x?.kpi).length, noLoad };
}

/** รวมแถวพาร์ทของหลายกะ (มุมมองทั้งวัน) ด้วย MAT — บวกยอด/จังหวะ/นาทีเดิน แล้วคิด SPH · % แผน ใหม่จากผลรวม */
export function mergeParts(lists = []) {
  const by = new Map();
  for (const r of lists.flat()) {
    if (!r?.mat) continue;
    const g = by.get(r.mat);
    if (!g) { by.set(r.mat, { ...r }); continue; }
    g.plan += num(r.plan); g.scanned += num(r.scanned); g.produced += num(r.produced); g.strokes += num(r.strokes);
    g.runMin = g.runMin == null && r.runMin == null ? null : num(g.runMin) + num(r.runMin);
    g.live = g.live || r.live;
    g.openedMs = Math.max(g.openedMs ?? 0, r.openedMs ?? 0) || null;
  }
  const rows = [...by.values()];
  for (const r of rows) {
    r.sph = r.runMin > 0 ? r1(r.strokes / (r.runMin / 60)) : null;
    r.pct = r.plan > 0 ? r1((r.produced / r.plan) * 100) : null;
  }
  return rows.sort((a, b) => (b.openedMs ?? 0) - (a.openedMs ?? 0));
}

/** 07/12 รูปไลน์ (Live machine status) = สัดส่วนคงที่ กว้าง:สูง — ครอปตอนอัปที่ Setting › Layout · จุดเครื่องวางเป็น % ของรูป */
export const LINE_IMG_RATIO = 4;
export const LINE_IMG_W = 2400;
