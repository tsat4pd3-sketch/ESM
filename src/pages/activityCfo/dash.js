/* ══ 🌍 CFO → สูตร Dashboard (ฟังก์ชันล้วน · มีเทส `__tests__/dash.test.mjs`) — ตรรกะเดียวกับเว็บเดิม `GET cfo/summary` + `cfo/progress` ══
   · แถวเข้า = act08_v_entry (tco2e คิดใน view แล้ว: qty × kgco2e / 1000 · บ่อเกรอะ × GWP CH4 · 3-3 = part upstream)
   · "รายงานแยก" (EF separate) ไม่รวมยอด Scope — นับแยก + CO2 ชีวมวล (tco2e_bio)
   · เป้ารายเดือน = ปีเทียบเดือนนั้น × (1 − เป้าลด% / 100) · ไม่มีข้อมูลปีเทียบ = null (ห้ามโชว์ 0) */

const r3 = (v) => Math.round(v * 10000) / 10000;   // ปัด 4 ตำแหน่ง (CFO แสดงทศนิยม 4 ตำแหน่ง · คำสั่ง user 29/11)
const monthOf = (r) => Number(String(r.month).slice(5, 7));
const sumT = (list) => r3(list.reduce((s, r) => s + Number(r.tco2e || 0), 0));

/** ปีที่ใช้เทียบ: ปีฐานใน setting (ถ้าไม่ใช่ปีเดียวกัน) ไม่งั้นปีก่อนหน้า */
export function compareYearOf(year, settings) {
  const base = Number(settings?.base_year) || null;
  return { year: base && base !== year ? base : year - 1, isBase: !!base && base !== year };
}

/** % เปลี่ยนเทียบปีเทียบ (ปีเทียบ 0/ไม่มี = null) */
export function changePct(now, before) {
  if (!before) return null;
  return Math.round(((now - before) / before) * 10000) / 100;   // % ทศนิยม 2 ตำแหน่ง
}

/**
 * @param {{ cur: any[], base: any[], target: number }} p  cur/base = แถว act08_v_entry ของปีนี้/ปีเทียบ
 */
export function summarize({ cur, base, target }) {
  const curIn = cur.filter(r => !r.separate);
  const baseIn = base.filter(r => !r.separate);
  const byScope = (list) => [1, 2, 3].map(n => sumT(list.filter(r => Number(r.scope) === n)));
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const now = curIn.filter(r => monthOf(r) === m);
    const was = baseIn.filter(r => monthOf(r) === m);
    const baseT = sumT(was);
    return {
      month: m, scopes: byScope(now), baseScopes: byScope(was), total: now.length ? sumT(now) : null,
      base: was.length ? baseT : null, target: was.length ? r3(baseT * (1 - target / 100)) : null,
    };
  });
  const cat = {};
  for (const [list, field] of [[curIn, 'tco2e'], [baseIn, 'base']]) {
    for (const r of list) {
      const k = r.scope_code;
      cat[k] = cat[k] || { key: k, scope: Number(r.scope), label: `${k} ${r.scope_name || ''}`.trim(), tco2e: 0, base: 0 };
      cat[k][field] += Number(r.tco2e || 0);
    }
  }
  const categories = Object.values(cat).map(c => ({ ...c, tco2e: r3(c.tco2e), base: r3(c.base) }))
    .sort((a, b) => a.scope - b.scope || Number(a.key.split('-')[1]) - Number(b.key.split('-')[1]));
  const sepOf = (all) => r3(all.filter(r => r.separate).reduce((s, r) => s + Number(r.tco2e || 0), 0) + all.reduce((s, r) => s + Number(r.tco2e_bio || 0), 0));
  return {
    total: sumT(curIn), scopes: byScope(curIn),
    compareTotal: sumT(baseIn), compareScopes: byScope(baseIn),
    hasBase: baseIn.length > 0, months, categories,
    separate: sepOf(cur), separateBase: sepOf(base),
  };
}

/** เดือนที่ "ถึงกำหนด" ของปีนั้น (ปีก่อน = 12 · ปีหน้า = 0 · ปีนี้ = ถึงเดือนปัจจุบัน) · today = 'YYYY-MM-DD' */
export function dueMonths(year, today) {
  const y = Number(today.slice(0, 4));
  if (year < y) return 12;
  if (year > y) return 0;
  return Number(today.slice(5, 7));
}

/**
 * ความครบรายกิจกรรม (เว็บเดิม getScopeAccount): ต่อกิจกรรม = เดือนที่บันทึกแล้ว / ถึงกำหนด · ปริมาณรวม · tCO2e
 * @param {{ activities: any[], efScope: Map<number, {scope:number, scope_code:string, unit:string, name:string}>, rows: any[], year: number, today: string }} p
 *   rows = act08_v_entry (เฉพาะ part main) ของปีนั้น
 */
export function progressOf({ activities, efScope, rows, year, today }) {
  const due = dueMonths(year, today);
  const byAct = new Map();
  for (const r of rows) {
    if ((r.part || 'main') !== 'main') continue;
    const a = byAct.get(r.activity_id) || { months: new Set(), qty: 0, tco2e: 0 };
    a.months.add(monthOf(r)); a.qty += Number(r.qty || 0); a.tco2e += Number(r.tco2e || 0);
    byAct.set(r.activity_id, a);
  }
  return activities.map(a => {
    const got = byAct.get(a.id);
    const ef = efScope.get(a.ef_id);
    const done = got ? [...got.months].filter(m => m <= Math.max(due, 12)).length : 0;
    const doneDue = got ? [...got.months].filter(m => m <= due).length : 0;
    return {
      ...a, scope: ef?.scope ?? null, scope_code: ef?.scope_code ?? '', scope_name: ef?.scope_name ?? '', kind: ef?.kind ?? '', unit: ef?.unit ?? '', source: ef?.name ?? '',
      months: got ? [...got.months].sort((x, y) => x - y) : [], done, due,
      pct: due ? Math.round((doneDue / due) * 100) : null,
      qty: got ? Math.round(got.qty * 10000) / 10000 : 0, tco2e: got ? r3(got.tco2e) : 0,
    };
  });
}

/** ยอดสะสมรายเดือน (กราฟเส้น): ปีนี้หยุดที่เดือนสุดท้ายที่มีข้อมูล · ปีเทียบ/เป้า = สะสมทั้งปี (เดือนว่าง = บวก 0) · ไม่มีปีเทียบเลย = null */
export function cumulate(months) {
  const lastCur = Math.max(0, ...months.filter(m => m.total != null).map(m => m.month));
  const hasBase = months.some(m => m.base != null);
  let c = 0; let b = 0; let t = 0;
  return months.map(m => {
    c += m.total || 0; b += m.base || 0; t += m.target || 0;
    return { month: m.month, cur: m.month <= lastCur ? r3(c) : null, base: hasBase ? r3(b) : null, target: hasBase ? r3(t) : null };
  });
}

/** กลุ่มในตารางความครบ (แบบเว็บเดิม): ชื่อหมวด Scope + ชนิดแหล่งปล่อยของ EF เช่น "Mobile Combustion (Mobile Source)" */
export const groupLabel = (p) => `${p.scope_code} ${p.scope_name || ''}${p.kind ? ` (${p.kind})` : ''}`.trim();

/* ══ ✏️ Edit Data — สูตรปริมาณตาม calc ของกิจกรรม (เหมือนเว็บเดิม CFO_CALCS · 29/11) ══
   septic = คน × วัน × BOD × 0.001 × I × B0 × MCF (kg CH₄) · tkm = ตัน × กม. · km_fuel = กม. ÷ กม./ลิตร · ว่าง/usage = กรอกปริมาณเอง */
export const CALC_FIELDS = {
  septic:  [{ key: 'people', label: 'จำนวนคน' }, { key: 'days', label: 'จำนวนวันทำงาน' }],
  tkm:     [{ key: 'tons', label: 'น้ำหนัก (ตัน)' }, { key: 'km', label: 'ระยะทาง (กม.)' }],
  km_fuel: [{ key: 'km', label: 'ระยะทาง (กม.)' }, { key: 'km_per_l', label: 'อัตราสิ้นเปลือง (กม./ลิตร)' }],
};
const r6 = (v) => Math.round(v * 1e6) / 1e6;

/** @returns {{ qty: number|null, error: string|null }} */
export function calcQty(calc, inputs, settings = {}) {
  const n = (k) => Number(inputs?.[k]);
  const s = (k) => Number(settings?.[k] || 0);
  if (calc === 'septic') {
    if (!(n('people') >= 0) || !(n('days') > 0)) return { qty: null, error: 'ระบุจำนวนคน (0 ขึ้นไป) และจำนวนวันทำงาน (มากกว่า 0)' };
    return { qty: r6(n('people') * n('days') * s('septic_bod') * 0.001 * s('septic_i') * s('septic_b0') * s('septic_mcf')), error: null };
  }
  if (calc === 'tkm') {
    if (!(n('tons') >= 0) || !(n('km') >= 0)) return { qty: null, error: 'ระบุน้ำหนัก (ตัน) และระยะทาง (กม.) 0 ขึ้นไป' };
    return { qty: r6(n('tons') * n('km')), error: null };
  }
  if (calc === 'km_fuel') {
    if (!(n('km') >= 0) || !(n('km_per_l') > 0)) return { qty: null, error: 'ระบุระยะทาง (กม.) และอัตราสิ้นเปลือง (กม./ลิตร มากกว่า 0)' };
    return { qty: r6(n('km') / n('km_per_l')), error: null };
  }
  const q = Number(inputs?.qty);
  if (inputs?.qty === '' || inputs?.qty == null || !Number.isFinite(q) || q < 0) return { qty: null, error: 'ปริมาณต้องเป็นตัวเลข 0 ขึ้นไป' };
  return { qty: q, error: null };
}

/** tCO₂e ของปริมาณนี้ (เหมือน view act08_v_entry): บ่อเกรอะ × GWP CH₄ · อื่นๆ × kgco2e · + บรรทัด 3-3 */
export function tco2eOf({ qty, calc, kgco2e, gwpCh4, kg3 }) {
  if (qty == null) return null;
  const main = qty * (calc === 'septic' ? gwpCh4 : kgco2e) / 1000;
  const up = kg3 ? qty * kg3 / 1000 : 0;
  return { main: r6(main), up: r6(up), total: r6(main + up) };
}
