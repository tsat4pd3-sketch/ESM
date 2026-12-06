/* ══ 📥 Store Usage — ตัวแกะไฟล์ Excel "Stock Usage" ของสโตร์ (ที่เดียว · pure · 2026-12-04) ══
   รับ "ชีต → แถว 2 มิติ" (หน้าจออ่านด้วย xlsx แล้วส่งเข้ามา) ⇒ คืนชุดข้อมูลสำหรับ RPC `su_import` + รายการปัญหาที่ต้องโชว์
   📄 docs/modules/store-usage.md §นำเข้าไฟล์

   โครงไฟล์จริง (ถอดจาก "Stock Usage Nov'26.xlsx"):
   · ชีตหลัก "Stock Usage <เดือน>" — แถวหัวคอลัมน์มี Department / Material / Material Description / BUN / Val. Price / MAX / MIN
     แถวเหนือหัว = ป้ายรอบ "จองผ่านระบบ 01 - 07 พ.ย. 69 ( Usage รับเข้าเดือน ธ.ค. 69 )" ทุก 6 คอลัมน์:
     Cost Center · สั่งซื้อ <M> · ยอดเบิก <M> · คงเหลือ <M> · คงเหลือ <M+1> · หมายเหตุ
     สูตรในไฟล์: คงเหลือ M = คงเหลือ M(ต้น) − ยอดเบิก M · คงเหลือ M+1 = สั่งซื้อ M + คงเหลือ M
   · "Store Hub" — ของที่สโตร์กลางถือ (BUN เช่น "PACK (100 PC)" = นับเป็นแพ็ค)
   · "สั่งซื้อจำกัดจำนวน" — สั่งเป็นแพ็ค (ห้ามมีเศษ) / กติกาขั้นต่ำ

   กฎที่ user เคาะ (04/12): ยอดตั้งต้นติดลบ ⇒ ลง 0 + ขึ้นลิสต์ให้ตรวจนับ ·
   CC+Material ซ้ำหลายแถว ⇒ รวมเป็นแถวเดียว (คงเหลือบวกกัน · MAX/MIN ใช้ค่าที่สูงกว่า) + ขึ้นลิสต์ให้ตรวจ
   🔴 ไม่เดา: แกะตัวเลขไม่ออก = null (ไม่ใช่ 0) · หา CC ไม่เจอ = ข้ามแถวและนับให้เห็น
   ชีต "ทรัพย์สินส่วนบุคคล" = ข้อมูลรายคน ⇒ ไม่นำเข้า (PPE ตัดตาม CC เท่านั้น)
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

import { MONTHS_SHORT_TH } from './dateFormat.js';

const TH_MONTHS = MONTHS_SHORT_TH;   // ตัวแกะป้ายรอบในไฟล์สโตร์ (ไทยเสมอ ไม่ขึ้นกับภาษาจอ)
const MONTH_ALIAS = { 'เม.ษ.': 'เม.ย.' };

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const lc = (v) => clean(v).toLowerCase();

/** ตัวเลขจากเซลล์ · "1,170.00" ได้ · "-" / ว่าง / ข้อความ = null (ห้ามตีเป็น 0) */
export function cellNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = clean(v).replace(/,/g, '');
  if (!s || /^-+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** "จองผ่านระบบ 01 - 07 พ.ย. 69 (…)" → '2026-11' (เดือนที่จอง) · ปี 2 หลัก = พ.ศ. · แกะไม่ออก = null */
export function blockMonthOf(text) {
  const s = clean(text);
  for (const [alias, real] of Object.entries(MONTH_ALIAS)) if (s.includes(alias)) return blockMonthOf(s.replace(alias, real));
  const m = /จองผ่านระบบ[^ก-๙]*([ก-๙]{1,3}\.[ก-๙]{1,2}\.)\s*(\d{2,4})/.exec(s);
  if (!m) return null;
  const mi = TH_MONTHS.indexOf(m[1]);
  if (mi < 0) return null;
  let y = Number(m[2]);
  if (y < 100) y += 2500;
  if (y > 2400) y -= 543;
  return `${y}-${String(mi + 1).padStart(2, '0')}`;
}

/** หาแถวหัวคอลัมน์ (แถวแรกที่มีทั้ง Material และ MAX) */
function findHeader(rows, must) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const cells = (rows[i] || []).map(lc);
    if (must.every(k => cells.some(c => c === k || c.includes(k)))) return i;
  }
  return -1;
}
const colOf = (hdr, ...names) => {
  const cells = hdr.map(lc);
  for (const n of names) { const i = cells.findIndex(c => c === n); if (i >= 0) return i; }
  for (const n of names) { const i = cells.findIndex(c => c.includes(n)); if (i >= 0) return i; }
  return -1;
};

/** ชีตหลัก → แถวดิบ (ยังไม่รวมซ้ำ) */
export function parseStockSheet(rows = []) {
  const h = findHeader(rows, ['material', 'max', 'min']);
  if (h < 1) return { ok: false, reason: 'no_header' };
  const hdr = rows[h], band = rows[h - 1] || [];
  const c = {
    dept: colOf(hdr, 'department'), mat: colOf(hdr, 'material'), desc: colOf(hdr, 'material description'),
    uom: colOf(hdr, 'bun'), price: colOf(hdr, 'val. price'), max: colOf(hdr, 'max'), min: colOf(hdr, 'min'),
  };
  if (c.mat < 0 || c.max < 0 || c.min < 0) return { ok: false, reason: 'no_header' };
  const blocks = [];
  band.forEach((v, i) => {
    const month = blockMonthOf(v);
    if (month && lc(hdr[i]).includes('cost center')) blocks.push({ month, col: i });
  });
  blocks.sort((a, b) => a.month.localeCompare(b.month));
  const out = [];
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const mat = clean(row[c.mat]);
    if (!mat) continue;
    const hist = blocks.map(b => ({
      month: b.month, cc: clean(row[b.col]),
      ordered: cellNum(row[b.col + 1]), used: cellNum(row[b.col + 2]),
      closing: cellNum(row[b.col + 3]), opening_next: cellNum(row[b.col + 4]),
    }));
    out.push({
      line: r + 1, dept: clean(row[c.dept]), mat_no: mat, name: clean(row[c.desc]), uom: clean(row[c.uom]),
      price: cellNum(row[c.price]), max: cellNum(row[c.max]), min: cellNum(row[c.min]), hist,
    });
  }
  return { ok: true, rows: out, months: blocks.map(b => b.month) };
}

/** ใช่ชีต "Stock Usage" ไหม (ให้ importRegistry ทายไฟล์ผิดช่อง) — ต้องมีหัว Material/MAX/MIN + รอบ "จองผ่านระบบ" อย่างน้อย 1 รอบ */
export function isStockUsageSheet(rows) {
  try {
    const r = parseStockSheet(rows || []);
    return !!(r.ok && r.months.length) || masterHeaderOf(rows || []) >= 0;
  } catch { return false; }
}

/* ── 📋 ไฟล์ทะเบียน MAX/MIN แบบใหม่ (06/12 · Drive "Store_usage") ──
   ชีต `ms_usage`: usage_id · section · objectname · costcenter · material · material_description · bun · crcy · price ·
     total_price · min · current · max · last_receive · last_issue · last_update · status  (หัวมีช่องว่างนำหน้าได้)
   ชีต `ms_ordermin`: item · material · material_description · bun · order_min · current · remark
   = ทะเบียน CC × Material พร้อม MAX/MIN · ไม่มีประวัติรายเดือน · `current` ว่าง = ไม่แตะยอดคงเหลือ (ไม่เดา 0)
   · `status` ในไฟล์ไม่นำเข้า (ระบบคิดเองจาก `stockStatus`) */
function masterHeaderOf(rows) { return findHeader(rows, ['costcenter', 'material', 'min', 'max']); }
function parseMasterSheet(rows = []) {
  const h = masterHeaderOf(rows);
  if (h < 0) return null;
  const hdr = rows[h];
  const c = {
    sec: colOf(hdr, 'section'), obj: colOf(hdr, 'objectname'), cc: colOf(hdr, 'costcenter'), mat: colOf(hdr, 'material'),
    desc: colOf(hdr, 'material_description'), bun: colOf(hdr, 'bun'), price: colOf(hdr, 'price'),
    min: colOf(hdr, 'min'), max: colOf(hdr, 'max'), cur: colOf(hdr, 'current'),
  };
  const out = [];
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const mat = clean(row[c.mat]);
    if (!mat) continue;
    out.push({
      line: r + 1, mat_no: mat, name: clean(row[c.desc]), uom: clean(row[c.bun]) || null, price: cellNum(row[c.price]),
      cc: clean(row[c.cc]) || null, section: clean(row[c.sec]) || null, obj: clean(row[c.obj]) || null,
      min: cellNum(row[c.min]), max: cellNum(row[c.max]), current: c.cur >= 0 ? cellNum(row[c.cur]) : null,
    });
  }
  return out;
}
function parseOrderMin(rows = []) {
  const h = findHeader(rows, ['material', 'order_min']);
  if (h < 0) return [];
  const hdr = rows[h];
  const c = { mat: colOf(hdr, 'material'), qty: colOf(hdr, 'order_min'), note: colOf(hdr, 'remark') };
  const out = [];
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const mat = clean(row[c.mat]);
    if (!mat) continue;
    const q = cellNum(row[c.qty]);
    out.push({ mat_no: mat, pack_qty: q != null && q > 0 ? q : null, order_rule: clean(row[c.note]) || null });
  }
  return out;
}

/** ไฟล์ทะเบียน MAX/MIN → ชุดนำเข้ารูปเดียวกับ `buildStoreUsageImport` (`kind: 'master'` · ไม่มีรอบเดือน/ประวัติ/Store Hub) */
export function buildMasterImport(sheets = {}) {
  const names = Object.keys(sheets);
  const mainName = names.find(n => /^ms_usage$/i.test(n.trim())) || names.find(n => masterHeaderOf(sheets[n] || []) >= 0);
  if (!mainName) return { ok: false, reason: 'no_stock_sheet' };
  const rows = parseMasterSheet(sheets[mainName]);
  if (!rows) return { ok: false, reason: 'no_header', sheetName: mainName };
  const issues = { negative: [], merged: [], priceConflict: [], noCc: [], hubConverted: [], hubNoQty: [], minOverMax: [] };

  const items = new Map();
  for (const r of rows) {
    const it = items.get(r.mat_no);
    if (!it) { items.set(r.mat_no, { mat_no: r.mat_no, name: r.name || r.mat_no, uom: r.uom, unit_price: r.price }); continue; }
    if (r.price != null && it.unit_price != null && Math.abs(r.price - it.unit_price) > 0.0001) {
      if (!issues.priceConflict.some(x => x.mat_no === r.mat_no)) issues.priceConflict.push({ mat_no: r.mat_no, name: it.name, kept: it.unit_price, other: r.price });
    }
    if (it.unit_price == null && r.price != null) it.unit_price = r.price;
  }

  const cc = new Map();
  for (const r of rows) {
    if (!r.cc) { issues.noCc.push({ line: r.line, mat_no: r.mat_no, dept: r.section || r.obj || '' }); continue; }
    const k = `${r.cc}|${r.mat_no}`;
    const p = cc.get(k);
    if (!p) cc.set(k, { cc: r.cc, mat_no: r.mat_no, max: r.max, min: r.min, on_hand: r.current, depts: [r.section].filter(Boolean), lines: [r.line] });
    else {
      p.max = nmax(p.max, r.max); p.min = nmax(p.min, r.min); p.on_hand = nsum(p.on_hand, r.current);
      if (r.section && !p.depts.includes(r.section)) p.depts.push(r.section);
      p.lines.push(r.line);
    }
  }
  const ccRows = [];
  let hasOnHand = false;
  for (const v of cc.values()) {
    if (v.lines.length > 1) issues.merged.push({ cc: v.cc, mat_no: v.mat_no, lines: v.lines, depts: v.depts });
    if (v.min != null && v.max != null && v.min > v.max) issues.minOverMax.push({ cc: v.cc, mat_no: v.mat_no, name: items.get(v.mat_no)?.name, min: v.min, max: v.max });
    const row = { cc: v.cc, mat_no: v.mat_no, max: v.max, min: v.min, dept_label: v.depts.join(' / ') || null };
    if (v.on_hand != null) {
      hasOnHand = true;
      let oh = v.on_hand;
      if (oh < 0) { issues.negative.push({ cc: v.cc, mat_no: v.mat_no, name: items.get(v.mat_no)?.name, value: oh }); oh = 0; }
      row.on_hand = oh;                        // ไม่มียอดในไฟล์ = ไม่ส่งช่องนี้ ⇒ RPC ไม่แตะยอดคงเหลือ
    }
    ccRows.push(row);
  }

  const rulesName = names.find(n => /^ms_ordermin$/i.test(n.trim())) || names.find(n => n !== mainName && findHeader(sheets[n] || [], ['material', 'order_min']) >= 0);
  if (rulesName) {
    for (const r of parseOrderMin(sheets[rulesName])) {
      const it = items.get(r.mat_no);
      if (!it) continue;
      if (r.pack_qty != null) it.pack_qty = r.pack_qty;
      if (r.order_rule) it.order_rule = r.order_rule;
    }
  }

  return {
    ok: true, kind: 'master', sheetName: mainName, months: [], latestMonth: null, hasOnHand,
    items: [...items.values()], cc: ccRows, hist: [], store: [], issues,
    skippedSheets: names.filter(n => n !== mainName && n !== rulesName),
  };
}

/** "PACK (100 PC)" → { factor: 100, base: 'PC' } · ไม่ใช่แพ็ค = factor 1 */
export function packOf(bun) {
  const m = /\(\s*([\d,]+)\s*([A-Za-z]+)\s*\)/.exec(clean(bun));
  if (!m) return { factor: 1, base: clean(bun).toUpperCase() || null };
  return { factor: Number(m[1].replace(/,/g, '')) || 1, base: m[2].toUpperCase() };
}

export function parseStoreHub(rows = []) {
  const h = findHeader(rows, ['material', 'คงเหลือ']);
  if (h < 0) return [];
  const hdr = rows[h];
  const c = { mat: colOf(hdr, 'material'), desc: colOf(hdr, 'material description'), bun: colOf(hdr, 'bun'), qty: colOf(hdr, 'คงเหลือ') };
  const out = [];
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const mat = clean(row[c.mat]);
    if (!mat) continue;
    out.push({ line: r + 1, mat_no: mat, name: clean(row[c.desc]), bun: clean(row[c.bun]), qty: cellNum(row[c.qty]) });
  }
  return out;
}

export function parseOrderRules(rows = []) {
  const h = findHeader(rows, ['material', 'จำนวนสั่งซื้อ']);
  if (h < 0) return [];
  const hdr = rows[h];
  const c = { mat: colOf(hdr, 'material'), qty: colOf(hdr, 'จำนวนสั่งซื้อ'), note: colOf(hdr, 'หมายเหตุ') };
  const out = [];
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const mat = clean(row[c.mat]);
    if (!mat) continue;
    const q = cellNum(row[c.qty]);
    out.push({ mat_no: mat, pack_qty: q != null && q > 0 ? q : null, order_rule: clean(row[c.note]) || null });
  }
  return out;
}

const SHEET = {
  stock: (n) => /stock\s*usage/i.test(n),
  hub: (n) => /store\s*hub/i.test(n),
  rules: (n) => n.includes('สั่งซื้อจำกัด'),
};
const nmax = (a, b) => (a == null ? b : b == null ? a : Math.max(a, b));
const nsum = (a, b) => (a == null && b == null ? null : (a || 0) + (b || 0));

/**
 * ทั้งไฟล์ → ชุดนำเข้า
 * @param sheets `{ [ชื่อชีต]: แถว 2 มิติ }`
 * คืน { ok, reason?, sheetName, months, latestMonth, items, cc, hist, store, issues, skippedSheets }
 *   issues: negative[] · merged[] · priceConflict[] · noCc[] · hubConverted[] · hubNoQty[]
 */
export function buildStoreUsageImport(sheets = {}) {
  const names = Object.keys(sheets);
  const stockName = names.filter(SHEET.stock).sort().pop();
  if (!stockName) return buildMasterImport(sheets);     // ไม่มีชีต "Stock Usage …" = ลองแบบไฟล์ทะเบียน MAX/MIN
  const main = parseStockSheet(sheets[stockName]);
  if (!main.ok) return { ok: false, reason: main.reason, sheetName: stockName };
  if (!main.months.length) return { ok: false, reason: 'no_month_blocks', sheetName: stockName };
  const latestMonth = main.months[main.months.length - 1];
  const issues = { negative: [], merged: [], priceConflict: [], noCc: [], hubConverted: [], hubNoQty: [] };

  // ทะเบียนของ (Material ไม่ซ้ำ) · ราคาไม่ตรงกันระหว่างแถว = ใช้ตัวแรก + แจ้ง
  const items = new Map();
  for (const r of main.rows) {
    const it = items.get(r.mat_no);
    if (!it) { items.set(r.mat_no, { mat_no: r.mat_no, name: r.name || r.mat_no, uom: r.uom || null, unit_price: r.price }); continue; }
    if (r.price != null && it.unit_price != null && Math.abs(r.price - it.unit_price) > 0.0001) {
      if (!issues.priceConflict.some(x => x.mat_no === r.mat_no)) issues.priceConflict.push({ mat_no: r.mat_no, name: it.name, kept: it.unit_price, other: r.price });
    }
    if (it.unit_price == null && r.price != null) it.unit_price = r.price;
  }

  // สต็อกแผนก ราย CC × Material (CC = รอบล่าสุด · ว่าง = ถอยไปรอบก่อนหน้าที่มี) + รวมแถวซ้ำ
  const cc = new Map(); const hist = new Map();
  for (const r of main.rows) {
    let cur = null;
    for (let i = r.hist.length - 1; i >= 0; i--) if (r.hist[i].cc) { cur = r.hist[i].cc; break; }
    if (!cur) { issues.noCc.push({ line: r.line, mat_no: r.mat_no, dept: r.dept }); continue; }
    const last = r.hist[r.hist.length - 1];
    const k = `${cur}|${r.mat_no}`;
    const prev = cc.get(k);
    if (!prev) cc.set(k, { cc: cur, mat_no: r.mat_no, max: r.max, min: r.min, on_hand: last.opening_next, depts: [r.dept].filter(Boolean), lines: [r.line] });
    else {
      prev.max = nmax(prev.max, r.max); prev.min = nmax(prev.min, r.min);
      prev.on_hand = nsum(prev.on_hand, last.opening_next);
      if (r.dept && !prev.depts.includes(r.dept)) prev.depts.push(r.dept);
      prev.lines.push(r.line);
    }
    for (const h of r.hist) {
      const hcc = h.cc || cur;
      /* เก็บเฉพาะเดือนที่ "มีการเคลื่อนไหว" (สั่ง/เบิก ≠ 0) + เดือนล่าสุด — เดือนนิ่ง = ใช้ 0 (ช่วงเดือนรู้จาก `months`)
         ไฟล์จริง: 85,753 → เหลือเฉพาะที่มีความหมาย (ประวัติคือของเฉลี่ยการใช้ ไม่ใช่ snapshot ทุกช่อง) */
      if (!(h.ordered || h.used) && h.month !== latestMonth) continue;
      const hk = `${hcc}|${r.mat_no}|${h.month}`;
      const p = hist.get(hk);
      if (!p) hist.set(hk, { cc: hcc, mat_no: r.mat_no, month: h.month, ordered: h.ordered, used: h.used, closing: h.closing, opening_next: h.opening_next });
      else { p.ordered = nsum(p.ordered, h.ordered); p.used = nsum(p.used, h.used); p.closing = nsum(p.closing, h.closing); p.opening_next = nsum(p.opening_next, h.opening_next); }
    }
  }
  const ccRows = [];
  for (const v of cc.values()) {
    if (v.lines.length > 1) issues.merged.push({ cc: v.cc, mat_no: v.mat_no, lines: v.lines, depts: v.depts });
    let onHand = v.on_hand;
    if (onHand != null && onHand < 0) { issues.negative.push({ cc: v.cc, mat_no: v.mat_no, name: items.get(v.mat_no)?.name, value: onHand }); onHand = 0; }
    ccRows.push({ cc: v.cc, mat_no: v.mat_no, max: v.max, min: v.min, dept_label: v.depts.join(' / ') || null, on_hand: onHand });
  }

  // กติกาสั่งซื้อ (แพ็ค/ขั้นต่ำ)
  const rulesName = names.find(SHEET.rules);
  if (rulesName) {
    for (const r of parseOrderRules(sheets[rulesName])) {
      const it = items.get(r.mat_no);
      if (!it) continue;                       // ไม่อยู่ในชีตหลัก = ไม่สร้างของใหม่จากชีตกติกา
      if (r.pack_qty != null) it.pack_qty = r.pack_qty;
      if (r.order_rule) it.order_rule = r.order_rule;
    }
  }

  // Store Hub — นับเป็นแพ็ค แต่ทะเบียนเป็นชิ้น ⇒ คูณขนาดแพ็ค (แจ้งทุกแถวที่แปลง)
  const store = [];
  const hubName = names.find(SHEET.hub);
  if (hubName) {
    for (const r of parseStoreHub(sheets[hubName])) {
      if (r.qty == null || r.qty < 0) { issues.hubNoQty.push({ mat_no: r.mat_no, name: r.name, raw: r.qty }); continue; }
      const pk = packOf(r.bun);
      let it = items.get(r.mat_no);
      if (!it) { it = { mat_no: r.mat_no, name: r.name || r.mat_no, uom: pk.base, unit_price: null }; items.set(r.mat_no, it); }
      let qty = r.qty;
      if (pk.factor > 1 && (!it.uom || it.uom.toUpperCase() === pk.base)) {
        qty = r.qty * pk.factor;
        issues.hubConverted.push({ mat_no: r.mat_no, name: it.name, packs: r.qty, factor: pk.factor, qty, uom: pk.base });
      }
      store.push({ mat_no: r.mat_no, qty });
    }
  }

  return {
    ok: true, sheetName: stockName, months: main.months, latestMonth,
    items: [...items.values()], cc: ccRows, hist: [...hist.values()], store, issues,
    skippedSheets: names.filter(n => n !== stockName && n !== rulesName && n !== hubName),
  };
}

/** แบ่งชุดส่ง RPC (เพดานฝั่ง DB 5,000 แถว/ครั้ง · ใช้ 1,000 ให้ธุรกรรมสั้น) */
export function chunkRows(arr = [], size = 1000) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/* ── 📤 ส่งออก — หัวคอลัมน์ชุดแรกเหมือนชีตหลักของสโตร์ (Department … Cost Center) ให้วางต่อไฟล์เดิมได้ ── */
export const EXPORT_STATUS_LABEL = Object.freeze({ over: 'Over', short: 'Short', risk: 'Risk', wait_pr: 'Wait PR', normal: 'Normal' });

/**
 * @param rows [{ dept_label, mat_no, name, uom, unit_price, max_qty, min_qty, cost_center, on_hand, status }]
 * คืน array-of-arrays (แถวแรก = หัวตาราง) · ราคา/ยอดไม่รู้ = ช่องว่าง (ห้ามเขียน 0)
 */
export function stockUsageAoa(rows = []) {
  const head = ['Department', 'Material', 'Material Description', 'BUN', 'Val. Price', 'Crcy', 'Total val.', 'Status', 'MAX', 'MIN', 'Cost Center', 'คงเหลือ'];
  const body = rows.map(r => {
    const val = r.unit_price != null && r.on_hand != null ? Math.round(r.unit_price * r.on_hand * 100) / 100 : '';
    return [r.dept_label || '', r.mat_no, r.name || '', r.uom || '', r.unit_price ?? '', 'THB', val,
      EXPORT_STATUS_LABEL[r.status] || '', r.max_qty ?? '', r.min_qty ?? '', r.cost_center, r.on_hand ?? ''];
  });
  return [head, ...body];
}
