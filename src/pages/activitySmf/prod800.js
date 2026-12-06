/* ══ 📑 Smart Factory → จุด OEE → หน้าตาม PowerPoint "Production - 800Ton - Menu" (06/12 · loop smf01) — กฎล้วน ══
   user 06/12: "พอกดแล้ว OEE 800Ton ก็จะมีหน้าตาม Power point มีหน้าตามหัวข้อ power point"
   · Production-Summary ("รายงานการบันทึกข้อมูลรายวัน") = 1 แถวต่อ "กะ × พาร์ท"
     🔴 ไม่มีสูตร OEE ที่นี่ — A/P/Q/นาที มาจาก `computeSessionOee().byProduct` (oee.js §OEE รายพาร์ท) ตัวเดียวกับ /oee-analytics
     🔴 แถวรวม = ตัวตั้งรวม ÷ ตัวหารรวม (ห้ามเฉลี่ย %) · %Q ผ่าน `qRatio`
     🔴 `overlap` = ไลน์เดินหลายพาร์ทพร้อมกัน ⇒ นาทีถูกคิดให้ทุกพาร์ทที่คาบกัน ⇒ จอต้องเขียนว่าแถวรวมบวกเป็นภาพรวมไลน์ไม่ได้
   · Dies Change Time Standard = 1 แถวต่อ "การเปลี่ยนแม่พิมพ์ 1 ครั้ง" (downtime six_big_loss = setup)
     Actual = นาทีของใบ downtime · Standard = `setupMinutes()` (`utils/pressSetup.js` ที่เดียว)
     🔴 ไม่มีกฎ/ไม่รู้เวลาฐาน = null + เหตุผล (ห้ามคืน 0 · ห้ามเดา) */
import { qRatio } from '../../utils/oee.js';
import { setupMinutes } from '../../utils/pressSetup.js';
import { dieSetMats } from '../../utils/dieSetMats.js';
import { addDaysStr } from '../../utils/workDate.js';
import { dtKind, dtMinutes } from './stdOee.js';

const MIN = 60000;
export const MAX_DAYS = 31;

/** จำกัดช่วงไม่เกิน MAX_DAYS (นับรวมวันปลาย · กลับด้านได้) — คืน { from, to, cut } · ต้องคิดทีละกะ ช่วงยาว = จอค้าง */
export function clampRange(from, to) {
  if (!from || !to) return { from, to, cut: false };
  const [a, b] = from <= to ? [from, to] : [to, from];
  const minFrom = addDaysStr(b, -(MAX_DAYS - 1));
  return minFrom && a < minFrom ? { from: minFrom, to: b, cut: true } : { from: a, to: b, cut: false };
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
