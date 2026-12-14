/* ══ 📦 สต็อกรายคลัง (Sloc SAP) → ตัวแปรฐาน inventory_baht รายหน่วย (2026-12-14 · user: "inventory … ดึงรายละเอียดให้ครบ · ลงแยกตามพื้นที่") ══
   ที่มา: ชีท "8.1 Inventory by Store" ใน Monthly report ของบัญชี — แถวละคลัง (Manager · Sloc SAP · Name Sloc · … · Commit <ปี> · Target <ปี> · Jan-yy … Dec-yy)
   แต่ละเดือนมี 3 ช่องย่อย Amount · Day · Day (Up KPI) — ระบบเก็บ **Amount (บาท) อย่างเดียว** · "Day" ให้สูตร DSI (`inventory_day`) คิดเอง
   จากตัวเลขฐานกลาง (COGS · วันในเดือน) ⇒ เลขวันของระบบอาจต่างจากชีทถ้าฐาน COGS คนละชุด — เขียนบอก ไม่ดัดค่า
   · ทะเบียน `kpi_inventory_stores` (sloc → หน่วยในผัง) · ค่ารายเดือน `kpi_inventory_store_values` · เป้า `kpi_inventory_store_targets`
   · trigger ฝั่ง DB `kpi_inv_store_rollup(year)` รวมเป็น `kpi_base_inputs.inventory_baht` ของหน่วยที่ผูก + หน่วยแม่ + ทั้งโรงงาน
     (แถว `created_by_name = INV_ROLLUP_TAG`) — **JS ไม่รวมเอง** ไฟล์นี้มีแค่ตัวแกะข้อความ + ตัวช่วยอ่าน (pure · เทส `kpiInventoryStores.test.mjs`)
   🔴 ชื่อคลัง/ชื่อผู้ดูแลเป็น text จากชีท — ห้ามเดาหน่วยจากชื่อในโค้ด · ลิงก์คลัง→หน่วยเป็น "การตั้งค่า" ในทะเบียน (คนเคาะครั้งแรก แล้วจำ) */
import { parseNum, monthOfHeader } from './kpiBaseImport.js';

export const INV_ROLLUP_TAG = 'inv-store-rollup';

const cellStr = (c) => String(c ?? '').replace(/ /g, ' ').trim();
const low = (c) => cellStr(c).toLowerCase();

/** รหัสคลัง SAP: ตัวอักษร 1 ตัว + เลข 3 ตัว (P401 · S408 · W404 · R402 · Q401) หรือคำพิเศษที่ชีทใช้เป็นคลัง (Maker) */
export const isSlocCode = (s) => /^[A-Z]\d{3}$/i.test(cellStr(s)) || /^maker$/i.test(cellStr(s));

/** หัว "Commit 2026" / "Target 2026" → { kind, year } · ไม่ใช่ = null */
export function planHeader(cell) {
  const m = low(cell).match(/^(commit|commitment|target)\s*(\d{4})?$/);
  if (!m) return null;
  return { kind: m[1].startsWith('commit') ? 'commit' : 'target', year: m[2] ? Number(m[2]) : null };
}

/** หัวเดือน "Jan-26" / "ม.ค. 69" → { month, year } (ปี 2 หลัก = 20yy · พ.ศ. 2 หลัก 69 → 2026) · ไม่ใช่ = null */
export function monthYearHeader(cell) {
  const s = cellStr(cell);
  const month = monthOfHeader(s);
  if (!month) return null;
  const y = s.match(/(\d{2,4})\s*$/);
  let year = y ? Number(y[1]) : null;
  if (year != null) {
    if (year >= 2400) year -= 543;                 // พ.ศ. 4 หลัก
    else if (year < 100) year = year >= 60 ? 2000 + year - 43 : 2000 + year;   // 69 → 2026 (พ.ศ. 2 หลัก) · 26 → 2026
  }
  return { month, year };
}

/** แถวนี้คือหัวตารางคลังไหม (ใช้ตรวจ "ไฟล์นี้ใช่ชีท Inventory by Store") */
export function isInventoryStoreSheet(rows = []) {
  return (rows || []).slice(0, 15).some(r => Array.isArray(r)
    && r.some(c => /^sloc\b/.test(low(c))) && r.some(c => /^name sloc/.test(low(c))) && r.some(c => planHeader(c)));
}

/**
 * แกะตาราง (rows จาก `rowsFromText()` หรือ sheet_to_json(header:1)) → ของที่พร้อมเขียน
 * @returns {{ year, stores: [{ sloc, name, manager, sort }], targets: { [sloc]: { commit_amount, commit_days, target_amount, target_days } },
 *            values: { [sloc]: { [month]: amount } }, months: number[], summary: { commit_amount, target_amount, byMonth: {m: amount} } | null,
 *            warnings: string[] }}
 *  · แถว "<ผู้ดูแล> Total" / "Summary KPI" / "Inventory Turn Over" ไม่ใช่คลัง — ใช้แถว Summary ตรวจผลรวม (ไม่เขียน)
 *  · ช่อง "-" / ว่าง / #DIV/0! = ไม่มีค่า (**ไม่เขียน 0**) · เขียนเฉพาะช่อง Amount (ช่องย่อยแรกของแต่ละหัว)
 */
export function parseInventoryStoreRows(rows = [], { year: wantYear = null } = {}) {
  const out = { year: null, stores: [], targets: {}, values: {}, months: [], summary: null, warnings: [] };
  const grid = (rows || []).map(r => (Array.isArray(r) ? r : []));
  const hi = grid.findIndex(r => r.some(c => /^sloc\b/.test(low(c))) && r.some(c => planHeader(c)));
  if (hi < 0) { out.warnings.push('ไม่พบแถวหัวตาราง (Sloc SAP · Commit · Target · เดือน)'); return out; }
  const head = grid[hi];
  const sub = grid[hi + 1] || [];
  const slocCol = head.findIndex(c => /^sloc\b/.test(low(c)));
  const nameCol = head.findIndex(c => /^name sloc/.test(low(c)));
  const mgrCol = head.findIndex(c => /^manager/.test(low(c)));
  /* ช่อง Amount ของแต่ละหัว = คอลัมน์หัวนั้นเอง ถ้าแถวย่อยเขียน "Amount" · ไม่มีแถวย่อย = คอลัมน์เดียวกัน */
  const amountCol = (ci) => (/^amount/.test(low(sub[ci])) || !cellStr(sub[ci]) ? ci : (() => {
    for (let k = ci; k < ci + 3; k++) if (/^amount/.test(low(sub[k]))) return k;
    return ci;
  })());
  const plan = { commit: null, target: null };
  const monthCols = {};
  let planYear = null;
  const monthYears = new Set();
  head.forEach((c, ci) => {
    const p = planHeader(c);
    if (p) { plan[p.kind] = { amount: amountCol(ci), days: amountCol(ci) + 1 }; if (p.year) planYear = planYear ?? p.year; return; }
    const my = monthYearHeader(c);
    if (my && !(ci in monthCols)) { monthCols[ci] = my; if (my.year) monthYears.add(my.year); }
  });
  if (!plan.commit && !plan.target && !Object.keys(monthCols).length) { out.warnings.push('ไม่พบคอลัมน์ Commit/Target/เดือน'); return out; }
  /* ปีของชีท = ปีในหัว Commit/Target · ไม่มี = ปีล่าสุดของหัวเดือน (ชีทมีเดือนปีก่อนทางซ้ายเป็นปกติ — ไม่ใช่เรื่องต้องเตือน) */
  const sheetYear = planYear ?? (monthYears.size ? Math.max(...monthYears) : null);
  out.year = wantYear ?? sheetYear;
  if (wantYear != null && sheetYear != null && sheetYear !== wantYear) out.warnings.push(`หัวตารางเป็นปี ${sheetYear} แต่กำลังดูปี ${wantYear}`);
  /* คอลัมน์เดือนที่ปีไม่ตรงกับปีที่เลือก = ข้าม (ชีทมีเดือนปีก่อนทางซ้าย) · ปีว่าง = ถือว่าปีเดียวกัน */
  const useMonths = Object.entries(monthCols).filter(([, my]) => my.year == null || my.year === out.year)
    .map(([ci, my]) => ({ col: amountCol(Number(ci)), month: my.month }));
  const dup = useMonths.map(x => x.month).filter((m, i, a) => a.indexOf(m) !== i);
  if (dup.length) out.warnings.push(`เดือนซ้ำในหัวตาราง: ${[...new Set(dup)].join(', ')} — ใช้ตัวซ้ายสุด`);
  const monthCol = new Map();
  useMonths.forEach(x => { if (!monthCol.has(x.month)) monthCol.set(x.month, x.col); });
  out.months = [...monthCol.keys()].sort((a, b) => a - b);

  let sort = 0;
  for (let ri = hi + 1; ri < grid.length; ri++) {
    const r = grid[ri];
    const first = cellStr(r[0]);
    const sloc = cellStr(r[slocCol]);
    if (/^summary/i.test(first)) {
      out.summary = {
        commit_amount: plan.commit ? parseNum(r[plan.commit.amount]) : null,
        target_amount: plan.target ? parseNum(r[plan.target.amount]) : null,
        byMonth: Object.fromEntries([...monthCol].map(([m, c]) => [m, parseNum(r[c])]).filter(([, v]) => v != null)),
      };
      continue;
    }
    if (!isSlocCode(sloc)) continue;                       // แถว Total / Inventory Turn Over / ว่าง
    const key = sloc.toUpperCase() === 'MAKER' ? 'Maker' : sloc.toUpperCase();
    if (out.values[key] || out.targets[key] || out.stores.some(s => s.sloc === key)) { out.warnings.push(`รหัสคลังซ้ำ ${key} — ใช้แถวแรก`); continue; }
    out.stores.push({ sloc: key, name: cellStr(r[nameCol]) || key, manager: mgrCol >= 0 ? cellStr(r[mgrCol]).replace(/\s+/g, ' ') : '', sort: sort++ });
    const t = {
      commit_amount: plan.commit ? parseNum(r[plan.commit.amount]) : null, commit_days: plan.commit ? parseNum(r[plan.commit.days]) : null,
      target_amount: plan.target ? parseNum(r[plan.target.amount]) : null, target_days: plan.target ? parseNum(r[plan.target.days]) : null,
    };
    if (Object.values(t).some(v => v != null)) out.targets[key] = t;
    const vals = {};
    monthCol.forEach((c, m) => { const v = parseNum(r[c]); if (v != null) vals[m] = v; });
    if (Object.keys(vals).length) out.values[key] = vals;
  }
  if (!out.stores.length) out.warnings.push('ไม่พบแถวคลัง (รหัส Sloc เช่น P401)');
  /* ตรวจผลรวมกับแถว Summary ของชีท — ไม่ตรง = เขียนบอก (คลังที่ชีทซ่อนแถว/กรองไว้) */
  if (out.summary) {
    const sum = (f) => Object.values(out.targets).reduce((a, t) => a + (t[f] || 0), 0);
    const near = (a, b) => a != null && b != null && Math.abs(a - b) > 1;
    if (near(sum('commit_amount'), out.summary.commit_amount)) out.warnings.push(`Commit รวมคลัง ${fmtB(sum('commit_amount'))} ≠ Summary ${fmtB(out.summary.commit_amount)}`);
    if (near(sum('target_amount'), out.summary.target_amount)) out.warnings.push(`Target รวมคลัง ${fmtB(sum('target_amount'))} ≠ Summary ${fmtB(out.summary.target_amount)}`);
    for (const [m, v] of Object.entries(out.summary.byMonth)) {
      const s = Object.values(out.values).reduce((a, x) => a + (x[m] || 0), 0);
      if (near(s, v)) out.warnings.push(`เดือน ${m}: รวมคลัง ${fmtB(s)} ≠ Summary ${fmtB(v)}`);
    }
  }
  return out;
}

const fmtB = (v) => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));

/** คลังนี้ผูกหน่วยแล้วไหม */
export const storeLinked = (s) => !!(s && s.scope_kind && s.scope_value);

/** ผลรวมรายเดือนของกลุ่มคลัง (ใช้แสดงแถวรวมบนจอ — ตัวจริงที่เข้า KPI คือ trigger ฝั่ง DB) · ไม่มีค่าสักคลัง = null (ห้าม 0) */
export function sumStores(stores = [], valuesBySloc = {}, month) {
  let s = 0, n = 0;
  for (const st of stores) {
    const v = valuesBySloc?.[st.sloc]?.[month];
    if (v != null && Number.isFinite(Number(v))) { s += Number(v); n++; }
  }
  return n ? s : null;
}

/** คลังที่ยังไม่ผูกหน่วย → { n, amount } ของเดือน (จอต้องเขียนว่าค้างกี่คลัง กี่บาท — ไม่เขียนเงียบ) */
export function unlinkedSummary(stores = [], valuesBySloc = {}, month) {
  const un = (stores || []).filter(s => !storeLinked(s));
  return { n: un.length, amount: sumStores(un, valuesBySloc, month) };
}
