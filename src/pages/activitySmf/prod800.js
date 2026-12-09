/* ══ 📑 Smart Factory → จุด OEE → หน้าตาม PowerPoint "Production - 800Ton - Menu" (06/12 · loop smf01) — กฎล้วน ══
   user 06/12: "พอกดแล้ว OEE 800Ton ก็จะมีหน้าตาม Power point มีหน้าตามหัวข้อ power point"
   · Production-Summary ("รายงานการบันทึกข้อมูลรายวัน") = 1 แถวต่อ "กะ × พาร์ท"
     🔴 ไม่มีสูตร OEE ที่นี่ — A/P/Q/นาที มาจาก `computeSessionOee().byProduct` (oee.js §OEE รายพาร์ท) ตัวเดียวกับ /oee-analytics
     🔴 แถวรวม = ตัวตั้งรวม ÷ ตัวหารรวม (ห้ามเฉลี่ย %) · %Q ผ่าน `qRatio`
     🔴 `overlap` = ไลน์เดินหลายพาร์ทพร้อมกัน ⇒ นาทีถูกคิดให้ทุกพาร์ทที่คาบกัน ⇒ จอต้องเขียนว่าแถวรวมบวกเป็นภาพรวมไลน์ไม่ได้
   · Dies Change Time Standard = 1 แถวต่อ "การเปลี่ยนแม่พิมพ์ 1 ครั้ง" (downtime six_big_loss = setup)
     Actual = นาทีของใบ downtime · Standard = `setupMinutes()` (`utils/pressSetup.js` ที่เดียว)
     🔴 ไม่มีกฎ/ไม่รู้เวลาฐาน = null + เหตุผล (ห้ามคืน 0 · ห้ามเดา)
   · BREAKDOWN (Edit-Downtime เดิม) = รายการ downtime แบ่งแท็บตาม 6 Big Loss ของทะเบียน (`dr_downtime_types.six_big_loss`)
     ปุ่มย่อย = ชื่อประเภท downtime · กลุ่มเก่า 8 กลุ่ม (Robot tool/Vaccum/…) ไม่มีในทะเบียน ESM ⇒ ไม่เดาจับคู่
     🔴 จอนี้ "ดู" อย่างเดียว — บันทึก/แก้ downtime ที่ Daily Report ที่เดียว (กรอบกะ · ด่านเวลา อยู่ที่นั่น)
   · Summary Overall = ตารางเวลาสูญเสียตามประเภท (นาทีเต็ม = "เครื่องหยุดกี่นาที" · ครั้ง · MTTR) + ตารางเวลาทำงานของไลน์
     ตารางเวลาทำงาน = ผลรวมของ `computeSessionOee` รายกะ (หักพัก/ไม่หักซ้ำตามกฎ §3.1) — **คนละชุดตัวเลขกับตารางสาเหตุ ห้ามเอามาลบกัน**
     🔴 อื่นๆ/ไม่ระบุ ห้ามขึ้นอันดับ 1 (`isVague` → ท้ายตาราง + เขียน % ที่ชี้เป้าไม่ได้) */
import { dtCategoryOf, qRatio, SIX_BIG_LOSSES } from '../../utils/oee.js';
import { isVague } from '../../utils/unclassified.js';
import { setupMinutes } from '../../utils/pressSetup.js';
import { dieSetMats } from '../../utils/dieSetMats.js';
import { dtKind, dtMinutes, sixLossOf } from './stdOee.js';

const MIN = 60000;

/** เรียงช่วงวันที่ (กลับด้านได้) — 09/12 ถอดเพดาน 31 วันแล้ว: ตัวกรองบอกช่วงไหน ทุกก้อนต้องครอบช่วงนั้นเต็ม
 *  (user 09/12 "ตั้งสโคป 120 กราฟบน 120 ข้อมูลล่างโชว์ 30 แบบนั้นห้าม" · ช้าได้ ห้ามตัด) */
export function sortRange(from, to) {
  if (!from || !to) return { from, to };
  return from <= to ? { from, to } : { from: to, to: from };
}
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const pct = (v) => (v == null ? null : Math.round(v * 1000) / 10);
const normMat = (m) => String(m ?? '').trim().toUpperCase();

/** แถว Production-Summary จากผล computeSessionOee รายกะ
 *  results = [{ session, R }] · products = Map(mat → แถวทะเบียน) */
export function summaryRows(results = [], products = new Map()) {
  const rows = [];
  for (const { session: s, R } of results) {
    for (const g of R?.byProduct || []) {
      const winMin = g.winStart != null && g.winEnd != null ? Math.max(0, (g.winEnd - g.winStart) / MIN) : null;
      const info = g.matNos.map(m => products.get(m)).find(Boolean) || null;
      const ct = g.matNos.map(m => R.ctUsed?.[m]).find(v => v > 0) ?? null;
      rows.push({
        key: `${s.id}|${g.key}`, sessionId: s.id, workDate: s.work_date, shift: s.shift,
        mats: g.matNos, name: g.name || info?.name || null, pNo: g.pNo || info?.p_no || null, customer: info?.customer || null,
        ct, start: g.winStart, end: g.winEnd,
        totalMin: winMin == null ? null : Math.round(winMin),
        loadMin: g.netAvailMin, runMin: g.runMin, stdMin: g.stdMin,
        // ในแผน = ช่วงเวลาของพาร์ท − เวลารับภาระงาน (พักตามนโยบาย + หยุดในแผน) · นอกแผน = รับภาระ − เวลาเดินจริง
        plannedLossMin: winMin == null ? null : Math.max(0, Math.round(winMin - g.netAvailMin)),
        unplannedLossMin: Math.max(0, g.netAvailMin - g.runMin),
        pcs: g.pcs, good: g.good, ng: g.ngQty, qBasePcs: g.qBasePcs,
        A: pct(g.A), P: pct(g.P), Q: pct(g.Q), oee: pct(g.oee), overlap: !!g.overlap,
      });
    }
  }
  return rows.sort((a, b) => String(a.workDate).localeCompare(String(b.workDate)) || (a.start ?? 0) - (b.start ?? 0));
}

/** แถวรวม — ตัวตั้งรวม ÷ ตัวหารรวม (ห้ามเฉลี่ย %) */
export function summaryTotals(rows = []) {
  const t = { pcs: 0, good: 0, ng: 0, qBasePcs: 0, totalMin: 0, loadMin: 0, runMin: 0, stdMin: 0, plannedLossMin: 0, unplannedLossMin: 0 };
  for (const r of rows) for (const k of Object.keys(t)) t[k] += Number(r[k]) || 0;
  const A = t.loadMin > 0 ? Math.min(1, t.runMin / t.loadMin) : null;
  const P = t.runMin > 0 ? Math.min(1, t.stdMin / t.runMin) : null;
  const Q = qRatio(Math.max(t.qBasePcs, t.good + t.ng), t.ng);
  return { ...t, A: pct(A), P: pct(P), Q: pct(Q), oee: pct(A != null && P != null && Q != null ? A * P * Q : null), overlap: rows.some(r => r.overlap) };
}

/** ค้นแถวด้วย SAP No / ชื่อ / Part No (ตัวพิมพ์ไม่สำคัญ) */
export function filterRows(rows = [], q = '') {
  const s = String(q || '').trim().toUpperCase();
  if (!s) return rows;
  return rows.filter(r => [...r.mats, r.name, r.pNo, r.customer].some(v => String(v ?? '').toUpperCase().includes(s)));
}

/* ── Dies Change ─────────────────────────────────────────────────────────────── */
const STD_NOTE = {
  no_rule: 'ยังไม่มีกฎเวลาเปลี่ยนรุ่นของไลน์นี้',
  no_base: 'กฎยังไม่ใส่เวลาฐาน',
  unknown_height: 'ไม่รู้ความสูงแม่พิมพ์ — เป็นเวลาฐาน (ต่ำกว่าจริง)',
  no_height_rule: 'กฎยังไม่บอกผลของความสูง — เป็นเวลาฐาน',
  same_die: 'แม่พิมพ์ตัวเดิม',
  first: 'ใบแรก — ไม่รู้ว่าเปลี่ยนจากพาร์ทไหน',
};
export const stdNote = (state) => STD_NOTE[state] || null;

/** แม่พิมพ์ของ MAT จากทะเบียน die_sets (ผูกแล้วเท่านั้น · ห้ามเดาจากชุดที่ยังไม่ผูก) */
export function dieOfMat(dieSets = [], mat) {
  const m = normMat(mat);
  if (!m) return null;
  const set = dieSets.find(s => dieSetMats(s).includes(m));
  if (!set) return null;
  const h = (set.equipment_die || []).map(e => e?.die_height_mm).find(v => v != null);
  return { id: set.set_code || set.id, die_height_mm: h ?? null };
}

/** แถวเปลี่ยนแม่พิมพ์ทั้งช่วง เรียงตามเวลา
 *  downtimes = แถว downtime_logs (มี mat_no · started_at) · orders = ใบผลิตทั้งช่วง (หา "เปลี่ยนจากพาร์ทไหน") */
export function dieChangeRows({ downtimes = [], orders = [], dieSets = [], rule = null, products = new Map(), nowMs = Date.now() }) {
  const opened = orders.filter(o => o.opened_at && o.mat_no && o.status !== 'cancelled')
    .map(o => ({ ms: new Date(o.opened_at).getTime(), mat: o.mat_no })).sort((a, b) => a.ms - b.ms);
  const ev = downtimes.filter(d => dtKind(d) === 'die')
    .sort((a, b) => String(a.started_at || '').localeCompare(String(b.started_at || '')));
  return ev.map((d, i) => {
    const at = d.started_at ? new Date(d.started_at).getTime() : null;
    // พาร์ทปลายทาง = mat ของใบ downtime · ไม่มี = ใบผลิตแรกที่เปิดหลังเริ่มเปลี่ยน
    const toMat = d.mat_no || (at != null ? opened.find(o => o.ms >= at)?.mat : null) || null;
    const fromMat = at != null ? [...opened].reverse().find(o => o.ms < at && normMat(o.mat) !== normMat(toMat))?.mat || null : null;
    const toDie = toMat ? dieOfMat(dieSets, toMat) || { id: `mat:${normMat(toMat)}`, die_height_mm: null } : null;
    const fromDie = fromMat ? dieOfMat(dieSets, fromMat) || { id: `mat:${normMat(fromMat)}`, die_height_mm: null } : null;
    const st = toDie ? setupMinutes({ fromDie, toDie, rule }) : { min: null, state: 'none' };
    const std = st.state === 'first' ? null : st.min;      // ใบแรก setupMinutes คืน 0 = "ไม่มีการเปลี่ยน" ไม่ใช่มาตรฐาน 0
    const info = toMat ? products.get(toMat) : null;
    return {
      key: d.id ?? i, item: i + 1, at, machineNo: d.machine_no || null, toMat, fromMat,
      name: info?.name || null, pNo: info?.p_no || null, customer: info?.customer || null,
      std: std == null ? null : r1(std), stdState: st.state, actual: r1(dtMinutes(d, nowMs)), open: !d.ended_at && d.duration_min == null,
    };
  });
}

/** สรุปเทียบมาตรฐาน — นับเฉพาะครั้งที่รู้ทั้งคู่ */
export function dieChangeSummary(rows = []) {
  const known = rows.filter(r => r.std != null && r.actual != null);
  const over = known.filter(r => r.actual > r.std).length;
  const avg = rows.filter(r => r.actual != null);
  return {
    n: rows.length, known: known.length, over,
    avgActual: avg.length ? r1(avg.reduce((a, r) => a + r.actual, 0) / avg.length) : null,
    noMat: rows.filter(r => !r.toMat).length,
  };
}

/* ── BREAKDOWN ─────────────────────────────────────────────────────────────── */
export const LOSS_TABS = [
  ...SIX_BIG_LOSSES.map(l => ({ key: l.key, label: l.label, icon: l.icon })),
  { key: 'none', label: 'ยังไม่จัดหมวด', icon: '❔' },
];
const typeName = (d) => d?.type?.name_th ?? d?.dr_downtime_types?.name_th ?? null;

/** แถวรายการ downtime (ใหม่→เก่า) · sessById = Map(id → { work_date, shift }) */
export function breakdownRows({ downtimes = [], sessById = new Map(), products = new Map(), nowMs = Date.now() }) {
  return downtimes.map(d => {
    const info = d.mat_no ? products.get(d.mat_no) : null;
    const s = sessById.get(d.session_id) || null;
    return {
      key: d.id, sessionId: d.session_id, at: d.started_at ? new Date(d.started_at).getTime() : null, workDate: s?.work_date || null, shift: s?.shift || null,
      min: r1(dtMinutes(d, nowMs)), open: !d.ended_at && d.duration_min == null,
      loss: sixLossOf(d) || 'none', type: typeName(d) || 'ไม่ระบุประเภท', planned: dtCategoryOf(d) === 'planned',
      detail: d.description || null, mat: d.mat_no || null, name: info?.name || null, pNo: info?.p_no || null, machineNo: d.machine_no || null,
    };
  }).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}

/** นับต่อแท็บ + ปุ่มประเภทของแท็บที่เลือก (มาก→น้อย · คลุมเครือไว้ท้าย) */
export function lossTabCounts(rows = []) {
  const m = {}; for (const r of rows) m[r.loss] = (m[r.loss] || 0) + 1;
  return m;
}
export function typeChips(rows = []) {
  const m = new Map();
  for (const r of rows) { const c = m.get(r.type) || { type: r.type, n: 0, min: 0 }; c.n++; c.min += r.min || 0; m.set(r.type, c); }
  return [...m.values()].sort((a, b) => (isVague(a.type) - isVague(b.type)) || b.n - a.n);
}

/* ── Summary Overall ───────────────────────────────────────────────────────── */
/** ตารางเวลาสูญเสียตามประเภท แยก ในแผน / นอกแผน — นาทีเต็มของใบ · MTTR = นาที ÷ ครั้ง */
export function lossTables(rows = []) {
  const group = (list) => {
    const m = new Map();
    for (const r of list) { const g = m.get(r.type) || { name: r.type, min: 0, n: 0 }; g.min += r.min || 0; g.n++; m.set(r.type, g); }
    const out = [...m.values()].map(g => ({ ...g, min: r1(g.min), mttr: g.n ? r1(g.min / g.n) : null, vague: isVague(g.name) }))
      .sort((a, b) => (a.vague - b.vague) || b.min - a.min);
    const total = out.reduce((a, g) => a + g.min, 0);
    const vagueMin = out.filter(g => g.vague).reduce((a, g) => a + g.min, 0);
    return { rows: out, total: r1(total), n: out.reduce((a, g) => a + g.n, 0), vaguePct: total > 0 ? Math.round((vagueMin / total) * 100) : 0 };
  };
  return { unplanned: group(rows.filter(r => !r.planned)), planned: group(rows.filter(r => r.planned)) };
}

/** ตารางเวลาทำงานของไลน์ = ผลรวม computeSessionOee รายกะ (กะไม่มีใบผลิตไม่อยู่ในผล) */
export function timeSummary(results = []) {
  let avail = 0, planLoss = 0, loss = 0, run = 0, brk = 0;
  for (const { R } of results) {
    if (!R) continue;
    avail += Number(R.shiftMin) || 0; planLoss += Number(R.plannedDT) || 0; brk += Number(R.policyBreakMin) || 0;
    loss += Number(R.loggedUnplannedDT) || 0; run += Number(R.runMin) || 0;
  }
  return { availMin: Math.round(avail), planLossMin: Math.round(planLoss), breakMin: Math.round(brk), lossMin: Math.round(loss), runMin: Math.round(run), shifts: results.length };
}

/** ตารางเวลาทำงานตอน "ค้นพาร์ท" (09/12) — ผลรวมแถว Production-Summary ที่ค้นเจอ (ช่วงเวลาที่พาร์ทนั้นเดิน)
 *  ทั้งช่วง = เดิน + ในแผน + นอกแผน ของแถวเดียวกัน · พักตามนโยบายแยกรายพาร์ทไม่ได้ = null (ห้ามเดา)
 *  🔴 ไลน์เดินหลายพาร์ทพร้อมกัน (overlap) = นาทีช่วงคาบถูกนับให้ทุกพาร์ท ⇒ ส่ง overlap ออกไปให้จอเขียนบอก */
export function timeFromRows(rows = []) {
  let avail = 0, planLoss = 0, loss = 0, run = 0;
  const shifts = new Set();
  for (const r of rows) {
    avail += Number(r.totalMin) || 0; planLoss += Number(r.plannedLossMin) || 0;
    loss += Number(r.unplannedLossMin) || 0; run += Number(r.runMin) || 0;
    shifts.add(r.sessionId);
  }
  return { availMin: Math.round(avail), planLossMin: Math.round(planLoss), breakMin: null, lossMin: Math.round(loss), runMin: Math.round(run),
    shifts: shifts.size, overlap: rows.some(r => r.overlap) };
}

/** ใบ downtime ที่อยู่ในช่วงเวลาของแถว Production-Summary (กะเดียวกัน · ช่วงคาบกัน) — 09/12
 *  ตารางเวลาต่อพาร์ทคิดจาก downtime "ทุกใบที่คาบช่วงของพาร์ท" (computeSessionOee byProduct) ⇒ ตารางสาเหตุต้องใช้ชุดเดียวกัน
 *  (เดิมกรองด้วย mat_no ของใบ — ใบไม่ระบุพาร์ทหาย ทั้งที่ถูกหักในตารางเวลา) */
export function lossRowsInWindows(lossRows = [], rows = []) {
  const wins = new Map();
  for (const r of rows) {
    if (r.start == null || r.end == null) continue;
    if (!wins.has(r.sessionId)) wins.set(r.sessionId, []);
    wins.get(r.sessionId).push([r.start, r.end]);
  }
  return lossRows.filter(d => {
    const ws = wins.get(d.sessionId);
    if (!ws || d.at == null) return false;
    const end = d.at + Math.max(0, Number(d.min) || 0) * MIN;
    return ws.some(([a, b]) => d.at < b && end > a);
  });
}
