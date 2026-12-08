/* ══ 🔎 obeyaBreakdown — "ตัวเลขบนแผ่นนี้มาจากอะไร" สำหรับ popup ของบอร์ด SQDCM (2026-12-08 · คำสั่ง user)
   user: *"กดเจาะเข้าไปดูต่อได้มั้ยว่า ข้อมูลอะไรที่มาทำกราฟ เช่นบอกว่าของเสียกี่บาทแต่ไม่รู้ว่าอะไรเสียบ้าง"*
   · ไฟล์นี้ pure (ไม่แตะ DB/เวลา) — รับแถวชุดเดียวกับที่แผ่นใช้คิดตัวเลขใหญ่ แล้วจัดกลุ่มเป็น "ตาราง top-N"
     ⇒ ยอดรวมของทุกกลุ่มต้องเท่ากับตัวเลขบนแผ่น (กลุ่ม "(ไม่ระบุ)" รวมอยู่ด้วย ห้ามทิ้ง)
   · 🔴 กฎ "อื่นๆ/ไม่ระบุ ห้ามขึ้นอันดับ 1" (CLAUDE.md) — ไม่ได้ซ่อนแถวนั้น แต่คืน `unknownPct` ให้จอเขียนว่าชี้เป้าไม่ได้กี่ %
   · สูตรจำนวน/บาทของแต่ละแกน **ไม่อยู่ที่นี่** — ผู้เรียกส่ง `qtyOf/unitCostOf/perHrOf` ที่เป็นของกลางเดิม (oee.js · costSaving.js · otCost.js)
     ไฟล์นี้แค่จัดกลุ่ม ⇒ ไม่มี "สูตรชุดที่ 2" ให้เถียงกับแผ่น
   · โหมดปีรับแถว rollup (m · line · mat/type) — ไม่มีรายใบ/รายเครื่อง เพราะ RPC ไม่ส่งมา (กฎ "โหมดปีห้ามโหลดแถวดิบ") ⇒ เจาะได้ถึง ไลน์/พาร์ท/เดือน */

export const UNKNOWN = '(ไม่ระบุ)';

/** จัดกลุ่มแถว → [{ label, value, n, pct }] เรียงมาก→น้อย · total = Σ value · unknownPct = % ของกลุ่ม "(ไม่ระบุ)"
 *  @param rows   แถวดิบ
 *  @param keyOf  r => ป้ายกลุ่ม (null/'' = ไม่ระบุ)
 *  @param valOf  r => ตัวเลขที่บวก (ชิ้น/บาท/นาที)
 *  @param opt.nOf   r => ตัวนับประกอบ (ใบ/คน-วัน) · default 1 แถว = 1
 *  @param opt.subOf (g) => ข้อความประกอบแถว (เช่น "มา 12 / ขาด 3") — คิดหลังรวมกลุ่มแล้ว */
export function groupSum(rows, keyOf, valOf, { nOf = () => 1, unknown = UNKNOWN, subOf = null, extraOf = null } = {}) {
  const m = new Map();
  for (const r of rows || []) {
    if (!r) continue;
    const k = keyOf(r);
    const label = k == null || k === '' ? unknown : String(k);
    const g = m.get(label) || { label, value: 0, n: 0, acc: {} };
    g.value += Number(valOf(r)) || 0;
    g.n += Number(nOf(r)) || 0;
    if (extraOf) {
      const ex = extraOf(r) || {};
      for (const [ek, ev] of Object.entries(ex)) g.acc[ek] = (g.acc[ek] || 0) + (Number(ev) || 0);
    }
    m.set(label, g);
  }
  const list = [...m.values()].filter(g => g.value !== 0 || g.n !== 0)
    .sort((a, b) => b.value - a.value || b.n - a.n || a.label.localeCompare(b.label));
  const total = list.reduce((s, g) => s + g.value, 0);
  const unknownVal = m.get(unknown)?.value || 0;
  return {
    rows: list.map(g => ({ label: g.label, value: g.value, n: g.n, acc: g.acc,
      pct: total > 0 ? Math.round((g.value / total) * 1000) / 10 : null,
      sub: subOf ? subOf(g) : null })),
    total,
    unknownPct: total > 0 ? Math.round((unknownVal / total) * 100) : 0,
  };
}

/** กลุ่มหนึ่งใน popup — key ใช้สลับแท็บ · unit ป้ายหน่วย · ที่เหลือจาก groupSum */
export const bdGroup = (key, title, unit, g, extra = {}) => ({ key, title, unit, ...g, ...extra });

const dateOf = (s) => String(s || '').slice(0, 10);
const monthOf = (s) => String(s || '').slice(0, 7);

/* ════ S ความปลอดภัย — PPE ไม่ครบตอนเช็คชื่อ ════ */
export function bdSafety({ logs = [], lineOf = () => null } = {}) {
  const present = logs.filter(l => l && l.is_present);
  const missing = present.filter(l => !(l.has_helmet && l.has_boots && l.has_gloves));
  const items = [
    { label: 'หมวก', value: present.filter(l => !l.has_helmet).length },
    { label: 'รองเท้า', value: present.filter(l => !l.has_boots).length },
    { label: 'ถุงมือ', value: present.filter(l => !l.has_gloves).length },
  ].filter(x => x.value > 0).sort((a, b) => b.value - a.value);
  const itemTotal = items.reduce((s, x) => s + x.value, 0);
  return [
    bdGroup('item', 'ขาดอุปกรณ์ชิ้นไหน', 'ครั้ง', { rows: items.map(x => ({ ...x, n: 0, pct: itemTotal ? Math.round((x.value / itemTotal) * 1000) / 10 : null })), total: itemTotal, unknownPct: 0 }),
    bdGroup('line', 'ตามไลน์ (คน-วันที่ PPE ไม่ครบ)', 'คน-วัน', groupSum(missing, lineOf, () => 1)),
    bdGroup('date', 'ตามวัน', 'คน-วัน', groupSum(missing, l => dateOf(l.work_date), () => 1)),
  ];
}
export function bdSafetyYear({ attend = [], lineOf = () => null } = {}) {
  const miss = (a) => (Number(a.present) || 0) - (Number(a.ppe_ok) || 0);
  return [
    bdGroup('line', 'ตามไลน์ (คน-วันที่ PPE ไม่ครบ)', 'คน-วัน', groupSum(attend, lineOf, miss)),
    bdGroup('month', 'ตามเดือน', 'คน-วัน', groupSum(attend, a => monthOf(a.m), miss)),
  ];
}

/* ════ Q คุณภาพ — ของเสีย (ชิ้น · กติกาเดียวกับ %Q: `qtyOf` = defectQty ของ oee.js · งานทดลองตัดออกโดยผู้เรียก) ════ */
export function bdQuality({ defects = [], qtyOf = () => 0, typeOf = () => null, partOf = () => null, lineOf = () => null, dateOfRow = () => null } = {}) {
  const rows = defects.filter(d => d && (Number(qtyOf(d)) || 0) > 0);
  return [
    bdGroup('type', 'ตามชนิดของเสีย', 'ชิ้น', groupSum(rows, typeOf, qtyOf, { nOf: () => 1, subOf: g => `${g.n} ใบ` })),
    bdGroup('part', 'ตามพาร์ท (MAT)', 'ชิ้น', groupSum(rows, partOf, qtyOf)),
    bdGroup('line', 'ตามไลน์', 'ชิ้น', groupSum(rows, lineOf, qtyOf)),
    bdGroup('date', 'ตามวัน', 'ชิ้น', groupSum(rows, dateOfRow, qtyOf)),
  ];
}
export function bdQualityYear({ defects = [] } = {}) {
  const q = (d) => (Number(d.ng) || 0) - (Number(d.trial_ng) || 0);
  return [
    bdGroup('part', 'ตามพาร์ท (MAT)', 'ชิ้น', groupSum(defects, d => d.mat, q)),
    bdGroup('line', 'ตามไลน์', 'ชิ้น', groupSum(defects, d => d.line, q)),
    bdGroup('month', 'ตามเดือน', 'ชิ้น', groupSum(defects, d => monthOf(d.m), q)),
  ];
}

/* ════ D ส่งมอบ — แผน vs ทำได้ (ชิ้น) · planOf/madeOf = orderPlanQty/orderProducedQty ของ oee.js ════ */
const deliveryRows = (rows, keyOf, planOf, madeOf) => {
  const g = groupSum(rows, keyOf, madeOf, { nOf: planOf, extraOf: r => ({ plan: planOf(r) }) });
  const out = g.rows.map(r => ({ ...r, value: r.n > 0 ? Math.round((r.value / r.n) * 1000) / 10 : null, made: r.value, plan: r.n,
    sub: `ทำได้ ${Math.round(r.value).toLocaleString()} / แผน ${Math.round(r.n).toLocaleString()} ชิ้น`, pct: null }))
    .sort((a, b) => (a.value ?? 999) - (b.value ?? 999));     // หลุดแผนมากสุดขึ้นก่อน
  return { rows: out, total: null, unknownPct: g.unknownPct };
};
export function bdDelivery({ orders = [], planOf = () => 0, madeOf = () => 0, lineOf = () => null, partOf = () => null, dateOfRow = () => null } = {}) {
  const rows = orders.filter(o => o && (Number(planOf(o)) || 0) > 0);
  return [
    bdGroup('line', 'ตามไลน์ (% ทำได้ตามแผน · หลุดมากสุดขึ้นก่อน)', '%', deliveryRows(rows, lineOf, planOf, madeOf)),
    bdGroup('part', 'ตามพาร์ท (MAT)', '%', deliveryRows(rows, partOf, planOf, madeOf)),
    bdGroup('date', 'ตามวัน', '%', deliveryRows(rows, dateOfRow, planOf, madeOf)),
  ];
}
export function bdDeliveryYear({ orders = [], planOf = () => 0, madeOf = () => 0 } = {}) {
  const rows = orders.filter(o => o && (Number(planOf(o)) || 0) > 0);
  return [
    bdGroup('line', 'ตามไลน์ (% ทำได้ตามแผน · หลุดมากสุดขึ้นก่อน)', '%', deliveryRows(rows, o => o.line, planOf, madeOf)),
    bdGroup('month', 'ตามเดือน', '%', deliveryRows(rows, o => monthOf(o.m), planOf, madeOf)),
  ];
}

/* ════ M กำลังคน — มา/ขาด ════ */
const manRows = (rows, keyOf, presentOf, totalOf) => {
  const g = groupSum(rows, keyOf, r => totalOf(r) - presentOf(r), { nOf: totalOf, extraOf: r => ({ present: presentOf(r) }) });
  return { ...g, rows: g.rows.map(r => ({ ...r, sub: `มา ${r.acc.present || 0} / ทั้งหมด ${r.n} · ${r.n ? Math.round(((r.acc.present || 0) / r.n) * 100) : 0}%` })) };
};
export function bdMan({ logs = [], lineOf = () => null } = {}) {
  const present = (l) => (l.is_present ? 1 : 0);
  return [
    bdGroup('line', 'ตามไลน์ (คน-วันที่ขาด)', 'คน-วัน', manRows(logs, lineOf, present, () => 1)),
    bdGroup('shift', 'ตามกะ', 'คน-วัน', manRows(logs, l => (l.shift === 'night' ? 'กะดึก' : l.shift === 'day' ? 'กะเช้า' : null), present, () => 1)),
    bdGroup('date', 'ตามวัน', 'คน-วัน', manRows(logs, l => dateOf(l.work_date), present, () => 1)),
  ];
}
export function bdManYear({ attend = [], lineOf = () => null } = {}) {
  const present = (a) => Number(a.present) || 0, total = (a) => Number(a.n) || 0;
  return [
    bdGroup('line', 'ตามไลน์ (คน-วันที่ขาด)', 'คน-วัน', manRows(attend, lineOf, present, total)),
    bdGroup('month', 'ตามเดือน', 'คน-วัน', manRows(attend, a => monthOf(a.m), present, total)),
  ];
}

/* ════ ทำไมถึงหลุดเป้า — เครื่องหยุดนอกแผน (นาที) · ชนิดอยู่บนกราฟแล้ว ⇒ เจาะต่อที่เครื่อง/ไลน์/วัน ════ */
export function bdWhy({ downtimes = [], minOf = d => Number(d?.duration_min) || 0, typeOf = () => null, machineOf = () => null, lineOf = () => null, dateOfRow = () => null } = {}) {
  const sub = (g) => `${g.n} ครั้ง`;
  return [
    bdGroup('machine', 'ตามเครื่อง', 'นาที', groupSum(downtimes, machineOf, minOf, { subOf: sub })),
    bdGroup('type', 'ตามชนิด', 'นาที', groupSum(downtimes, typeOf, minOf, { subOf: sub })),
    bdGroup('line', 'ตามไลน์', 'นาที', groupSum(downtimes, lineOf, minOf, { subOf: sub })),
    bdGroup('date', 'ตามวัน', 'นาที', groupSum(downtimes, dateOfRow, minOf, { subOf: sub })),
  ];
}
export function bdWhyYear({ downtime = [] } = {}) {
  const rows = downtime.filter(d => d && d.category !== 'planned');
  const min = (d) => Number(d.min) || 0;
  return [
    bdGroup('type', 'ตามชนิด', 'นาที', groupSum(rows, d => d.type, min)),
    bdGroup('line', 'ตามไลน์', 'นาที', groupSum(rows, d => d.line, min)),
    bdGroup('month', 'ตามเดือน', 'นาที', groupSum(rows, d => monthOf(d.m), min)),
  ];
}

/* ════ C เงินที่เสียไปจริง — 4 ก้อน (ของเสีย · OT · ซ่อม MO · ค่าเสียโอกาส) · บาทต่อแถวคิดโดยผู้เรียกแล้ว ════
   defects: [{ label (ชนิด), part, line, date, baht, qty, noCost }] · ot: [{ label (ไลน์/วัน), baht, hours, n }] · mo: [{ label, line, date, baht, noCost }]
   opp: [{ type, machine, line, date, baht, min, noRate }] */
export function bdCost({ defects = [], ot = [], mo = [], opp = [] } = {}) {
  const baht = (r) => Number(r.baht) || 0;
  const noCostParts = new Set(defects.filter(d => d.noCost && d.part).map(d => d.part)).size;
  const costed = defects.filter(d => !d.noCost);
  const oppOk = opp.filter(d => !d.noRate);
  const g = [
    bdGroup('ngType', 'ของเสีย — ตามชนิด', 'บาท', groupSum(costed, d => d.label, baht, { nOf: d => Number(d.qty) || 0, subOf: x => `${x.n.toLocaleString()} ชิ้น` }), { kind: 'cash' }),
    bdGroup('ngPart', 'ของเสีย — ตามพาร์ท (MAT)', 'บาท', groupSum(costed, d => d.part, baht, { nOf: d => Number(d.qty) || 0, subOf: x => `${x.n.toLocaleString()} ชิ้น` }),
      { kind: 'cash', note: noCostParts ? `${noCostParts} พาร์ทยังไม่มีต้นทุน/ชิ้น — ไม่อยู่ในยอด` : null }),
    bdGroup('ngLine', 'ของเสีย — ตามไลน์', 'บาท', groupSum(costed, d => d.line, baht, { nOf: d => Number(d.qty) || 0, subOf: x => `${x.n.toLocaleString()} ชิ้น` }), { kind: 'cash' }),
    bdGroup('ot', 'ค่า OT — ตามไลน์', 'บาท', groupSum(ot.filter(r => r.by === 'line' || !r.by), r => r.label, baht, { nOf: r => Number(r.n) || 0, extraOf: r => ({ hours: Number(r.hours) || 0 }), subOf: x => `${x.n} คน-วัน · ${x.acc.hours || 0} ชม.` }), { kind: 'cash' }),
    bdGroup('otDate', 'ค่า OT — ตามวัน', 'บาท', groupSum(ot.filter(r => r.by === 'date'), r => r.label, baht, { nOf: r => Number(r.n) || 0, extraOf: r => ({ hours: Number(r.hours) || 0 }), subOf: x => `${x.n} คน-วัน · ${x.acc.hours || 0} ชม.` }), { kind: 'cash' }),
    bdGroup('mo', 'ค่าซ่อม MO — รายใบ', 'บาท', groupSum(mo.filter(m => !m.noCost), m => m.label, baht),
      { kind: 'cash', note: mo.filter(m => m.noCost).length ? `${mo.filter(m => m.noCost).length} ใบรับมอบแล้วแต่ยังไม่ลงค่าใช้จ่าย` : null }),
    bdGroup('oppType', 'ค่าเสียโอกาส — ตามชนิดเครื่องหยุด (ไม่รวมในยอด)', 'บาท', groupSum(oppOk, d => d.type, baht, { extraOf: d => ({ min: Number(d.min) || 0 }), subOf: x => `${Math.round(x.acc.min || 0).toLocaleString()} นาที` }), { kind: 'opp' }),
    bdGroup('oppLine', 'ค่าเสียโอกาส — ตามไลน์ (ไม่รวมในยอด)', 'บาท', groupSum(oppOk, d => d.line, baht, { extraOf: d => ({ min: Number(d.min) || 0 }), subOf: x => `${Math.round(x.acc.min || 0).toLocaleString()} นาที` }),
      { kind: 'opp', note: opp.some(d => d.noRate) ? 'บางไลน์ยังไม่ตั้งอัตราค่าแรง/ชม. (cost center) — ไม่อยู่ในยอด' : null }),
  ];
  return g.filter(x => x.rows.length || x.note);
}

/** ไลน์ที่ไม่มีข้อมูลเจาะเลย = คืน [] ให้จอเขียน "ไม่มีข้อมูลให้เจาะ" (ไม่ใช่ 0) */
export const bdHasRows = (groups) => (groups || []).some(g => g.rows && g.rows.length);
