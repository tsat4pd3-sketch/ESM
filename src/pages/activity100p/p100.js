/* ══ 💰 100P & CR — สูตร/ตัวแกะไฟล์/ตัวสร้างไฟล์ (06/12 · loop smf01 · คำสั่ง user) ══
   ไฟล์ต้นแบบ "สรุปกิจกรรม 100P _ CR TSAT P.4 FY<ปี> <เดือน>.xlsx" — 3 ชีท:
     ① 100P&CR   สรุปรายเดือน: Sales from Product · Target 1% · 100P · % · Status · CR PUR · CR ภายใน · SUM CR
     ② TSAT-P4   Master List 100P (Item · Project Name · Material · Material Name · Responsibility · Action Plan · Implement Detail · JAN..DEC · Regjst)
     ③ CR ภายใน  Master List CR ภายใน (Item · Project Name · Type · Responsibility · Department · Action Plan · Actual Status (%) · Implement Detail · Target · JAN..DEC · Actual · Remark)
   · แกะด้วย "หัวคอลัมน์" ไม่ใช่ตำแหน่งตายตัว (แถว/คอลัมน์ขยับได้) · CSV = ชีทเดียว ใช้ตัวแกะเดียวกัน
   · ตัวเลข 100P / CR ภายใน ในสรุป = ผลรวมจากรายโปรเจค (ไม่เก็บซ้ำ) · ยอดขาย + CR PUR = กรอก/นำเข้าเอง (act01_month)
   · % = ยอดลด ÷ ยอดขาย × 100 · เดือนไม่มียอดขาย = null (ห้าม 0) · ผ่าน/ไม่ผ่าน ตัดสินที่จอด้วย scoreDef()
   · ไฟล์นี้ไม่ยิง DB · ไม่ import react */

export const MONTH_HEAD = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const KINDS = [
  { value: '100P', label: 'TSAT-P4 (100P · ลดต่อเดือน)' },
  { value: 'CR',   label: 'CR ภายใน (ลดครั้งเดียว)' },
];
export const GROUPS_100P = [
  { value: '1', label: 'Productivity up' },
  { value: '2', label: 'Reduce Cycle time' },
  { value: '3', label: 'Reduce Material' },
  { value: '4', label: 'Reduce Manpower' },
];
/* ค่าตั้งต้น (act01_setting) · ว่าง = ค่าเดิมของระบบ */
export const SETTING_KEYS = [
  { key: 'target_100p_pct', label: '100P: เป้า % ของยอดขาย', def: '1', hint: 'ไฟล์เดิม Target 1% for Sales' },
  { key: 'commit_100p_pct', label: '100P: Commitment % (ขั้นเหลือง)', def: '', hint: 'ว่าง = ไม่มีขั้นเหลือง' },
  { key: 'target_cr_pct',   label: 'CR: เป้า % ของยอดขาย', def: '1', hint: 'ไฟล์เดิม Target 1% for Sales' },
  { key: 'commit_cr_pct',   label: 'CR: Commitment % (ขั้นเหลือง)', def: '', hint: 'ว่าง = ไม่มีขั้นเหลือง' },
];

const s = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const low = (v) => s(v).toLowerCase();
export const numOrNull = (v) => {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = String(v).replace(/,/g, '').replace(/%$/, '').trim();
  if (t === '' || t === '-') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);

/** "Jan." · "FEB" · "June" · 6 → 6 · อ่านไม่ออก = null */
export function monthNo(v) {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 12) return v;
  const t = low(v).replace(/[^a-z]/g, '').slice(0, 3);
  const i = MONTH_HEAD.findIndex(m => m.toLowerCase() === t);
  if (i >= 0) return i + 1;
  const n = Number(s(v));
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : null;
}

/* เลข Item: Excel เก็บ 2.1 เป็นตัวเลข แต่ 2.10 เป็นข้อความ ⇒ ตัวเลขทศนิยมแปลงตรงๆ (2.1) · ข้อความคงเดิม */
const itemText = (v) => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : s(v));

/** หาแถวหัวตารางที่มีคอลัมน์ครบ — คืน { at, col: { key: index } } หรือ null */
function findHeader(rows, need, extra = {}) {
  const lim = Math.min(rows.length, 40);
  for (let i = 0; i < lim; i++) {
    const r = (rows[i] || []).map(low);
    const col = {};
    for (const [k, re] of Object.entries({ ...need, ...extra })) {
      const j = r.findIndex(c => re.test(c));
      if (j >= 0) col[k] = j;
    }
    if (Object.keys(need).every(k => col[k] != null)) {
      MONTH_HEAD.forEach((m, mi) => { const j = r.findIndex(c => c === m.toLowerCase()); if (j >= 0) col[`m${mi + 1}`] = j; });
      if (MONTH_HEAD.every((_, mi) => col[`m${mi + 1}`] != null)) return { at: i, col };
    }
  }
  return null;
}

const HEAD_100P = { item: /^item$/, name: /^project name$/, material: /^material$/ };
const EXTRA_100P = { material_name: /^material name$/, owner: /^responsibility$/, plan: /^action plan$/, detail: /^implement detail$/, reg: /^regjst|^regist/ };
const HEAD_CR = { item: /^item$/, name: /^project name$/, target: /^target/ };
const EXTRA_CR = { ptype: /^type$/, owner: /^responsibility$/, department: /^department$/, plan: /^action plan$/, progress: /^actual status/, detail: /^implement detail$/, remark: /^remark$/ };

/** ชีทนี้เป็นแบบไหน: '100P' | 'CR' | 'summary' | null */
export function sheetKind(rows = []) {
  if (findHeader(rows, HEAD_100P)) return '100P';
  if (findHeader(rows, HEAD_CR)) return 'CR';
  if (rows.slice(0, 40).some(r => (r || []).some(c => /^sales from product$/.test(low(c))))) return 'summary';
  return null;
}

const monthsOf = (row, col) => MONTH_HEAD.map((_, i) => numOrNull(row[col[`m${i + 1}`]]));

function parse100P(rows, startSort) {
  const h = findHeader(rows, HEAD_100P, EXTRA_100P);
  const out = [];
  let grp = { no: null, name: null };
  for (let i = h.at + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const item = itemText(r[h.col.item]);
    const name = s(r[h.col.name]);
    if (/^total/i.test(name) || /^total/i.test(item)) continue;
    if (!name) continue;
    const mat = s(r[h.col.material]);
    /* หัวหมวด: Item เป็นเลขเต็ม (1 · 2 · 3 · 4) ไม่มี MAT ไม่มีผู้รับผิดชอบ */
    if (/^\d+$/.test(item) && !mat && !s(r[h.col.owner])) { grp = { no: item, name }; continue; }
    out.push({
      kind: '100P', grp_no: grp.no, grp_name: grp.name, item_no: item || null, name,
      material: mat || null, material_name: s(r[h.col.material_name]) || null, owner: s(r[h.col.owner]) || null,
      department: null, plan_month: monthNo(r[h.col.plan]), detail: s(r[h.col.detail]) || null,
      ptype: null, target: null, progress: null, registered: /done/i.test(s(r[h.col.reg])), remark: null,
      sort_no: startSort + out.length, months: monthsOf(r, h.col),
    });
  }
  return out;
}

function parseCR(rows, startSort) {
  const h = findHeader(rows, HEAD_CR, EXTRA_CR);
  const out = [];
  for (let i = h.at + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const item = itemText(r[h.col.item]);
    const name = s(r[h.col.name]);
    if (!name || /^total/i.test(name) || /^total/i.test(item)) continue;
    const prog = numOrNull(r[h.col.progress]);
    out.push({
      kind: 'CR', grp_no: null, grp_name: null, item_no: item || null, name,
      material: null, material_name: null, owner: s(r[h.col.owner]) || null, department: s(r[h.col.department]) || null,
      plan_month: monthNo(r[h.col.plan]), detail: s(r[h.col.detail]) || null, ptype: s(r[h.col.ptype]) || null,
      target: numOrNull(r[h.col.target]), progress: prog, registered: false, remark: s(r[h.col.remark]) || null,
      sort_no: startSort + out.length, months: monthsOf(r, h.col),
    });
  }
  return out;
}

/* สรุป: แถวหัวเดือนที่อยู่เหนือ "Sales from Product" ตัวแรก · อ่านแถว Sales + CR PUR */
function parseSummary(rows) {
  let head = null;
  const take = (re) => {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || [];
      if (MONTH_HEAD.every(m => r.some(c => low(c) === m.toLowerCase()))) { head = r.map(low); continue; }
      if (head && r.some(c => re.test(low(c)))) return MONTH_HEAD.map(m => numOrNull(r[head.indexOf(m.toLowerCase())]));
    }
    return null;
  };
  return { sales: take(/^sales from product$/), crPur: take(/^cr pur$/) };
}

/**
 * แกะไฟล์ทั้งเล่ม — `sheets` = [{ name, rows }] (rows แบบ sheet_to_json header:1)
 * @returns {{ projects: any[], sales: (number|null)[]|null, crPur: (number|null)[]|null, found: string[] }}
 */
export function parseWorkbook(sheets = []) {
  const projects = [];
  let sales = null, crPur = null;
  const found = [];
  for (const sh of sheets) {
    const rows = sh?.rows || [];
    const k = sheetKind(rows);
    if (k === '100P') { projects.push(...parse100P(rows, projects.length + 1)); found.push(`${sh.name} → TSAT-P4`); }
    else if (k === 'CR') { projects.push(...parseCR(rows, projects.length + 1)); found.push(`${sh.name} → CR ภายใน`); }
    else if (k === 'summary') {
      const sm = parseSummary(rows);
      if (sm.sales) { sales = sm.sales; crPur = sm.crPur; found.push(`${sh.name} → สรุป 100P&CR`); }
    }
  }
  /* ลำดับแยกตามชนิด (1.. ต่อชนิด) */
  for (const kind of ['100P', 'CR']) projects.filter(p => p.kind === kind).forEach((p, i) => { p.sort_no = i + 1; });
  return { projects, sales, crPur, found };
}

/** คีย์จับคู่โปรเจคเดิม ↔ แถวในไฟล์ (เลข Item ซ้ำได้ ⇒ ต้องรวม MAT + ชื่อ) */
export const matchKey = (p) => [p.kind, itemText(p.item_no), low(p.material), low(p.name)].join('|');

/**
 * วางแผนนำเข้า: แถวในไฟล์ที่ตรงโปรเจคเดิม = แก้ · ไม่ตรง = เพิ่ม · โปรเจคเดิมที่ไม่อยู่ในไฟล์ = ไม่แตะ (นับให้จอเขียน)
 * คีย์ซ้ำในไฟล์ (แถวเหมือนกันทุกช่อง) = จับคู่ตามลำดับที่เจอ
 */
export function planImport(fileProjects = [], existing = []) {
  const pool = new Map();
  for (const e of existing) { const k = matchKey(e); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(e); }
  const update = [], insert = [];
  for (const p of fileProjects) {
    const q = pool.get(matchKey(p));
    if (q?.length) update.push({ id: q.shift().id, p }); else insert.push(p);
  }
  const untouched = [...pool.values()].reduce((n, q) => n + q.length, 0);
  return { update, insert, untouched };
}

/** แถว act01_saving จากเดือนในไฟล์ — ว่าง/0 = ไม่มีแถว (ไม่มียอดลดเดือนนั้น) */
export const savingRows = (projectId, months = []) => months
  .map((v, i) => ({ project_id: projectId, month: i + 1, amount: v }))
  .filter(r => r.amount != null && r.amount !== 0);

/**
 * สรุปรายเดือน + ทั้งปี
 * @param {{ months: {month,sales,cr_pur}[], projects: {id,kind,status}[], savings: {project_id,month,amount}[] }} a
 */
export function summarize({ months = [], projects = [], savings = [] }) {
  const kindOf = new Map(projects.map(p => [p.id, p.kind]));
  const byM = new Map(months.map(m => [Number(m.month), m]));
  const sum = { '100P': Array(12).fill(null), CR: Array(12).fill(null) };
  for (const sv of savings) {
    const k = kindOf.get(sv.project_id);
    if (!k || !sum[k]) continue;
    const i = Number(sv.month) - 1;
    if (i < 0 || i > 11) continue;
    sum[k][i] = (sum[k][i] || 0) + Number(sv.amount || 0);
  }
  const pct = (a, b) => (a != null && b > 0 ? (a / b) * 100 : null);
  const rows = MONTH_HEAD.map((m, i) => {
    const mm = byM.get(i + 1);
    const sales = numOrNull(mm?.sales);
    const p100 = sum['100P'][i];
    const crIn = sum.CR[i];
    const crPur = numOrNull(mm?.cr_pur);
    const crSum = crIn == null && crPur == null ? null : (crIn || 0) + (crPur || 0);
    return { month: i + 1, sales, p100, pct100: pct(p100 ?? (sales > 0 ? 0 : null), sales), crPur, crIn, crSum, pctCr: pct(crSum ?? (sales > 0 ? 0 : null), sales) };
  });
  /* ทั้งปี = เฉพาะ "เดือนที่มียอดขาย" (ไฟล์เดิมลงยอด CR ล่วงหน้าเดือนที่ยังไม่ปิดได้ — ไม่นับเข้าผล แต่แยกโชว์เป็น `ahead`)
     · % ทั้งปี = ยอดลดรวม ÷ ยอดขายรวม (ไม่เฉลี่ย % รายเดือน) */
  const withSales = rows.filter(r => r.sales > 0);
  const noSales = rows.filter(r => !(r.sales > 0));
  const add = (list, key) => { const v = list.filter(r => r[key] != null); return v.length ? v.reduce((t, r) => t + r[key], 0) : null; };
  const salesT = add(withSales, 'sales');
  const p100T = add(withSales, 'p100'), crSumT = add(withSales, 'crSum');
  const total = {
    sales: salesT, p100: p100T, crPur: add(withSales, 'crPur'), crIn: add(withSales, 'crIn'), crSum: crSumT,
    pct100: pct(withSales.length ? p100T || 0 : null, salesT), pctCr: pct(withSales.length ? crSumT || 0 : null, salesT),
    monthsWithSales: withSales.length,
  };
  const ahead = { p100: add(noSales, 'p100'), crIn: add(noSales, 'crIn'), crPur: add(noSales, 'crPur'),
    months: noSales.filter(r => r.p100 != null || r.crIn != null || r.crPur != null).map(r => r.month) };
  return { rows, total, ahead };
}

/** 🔗 ยอดขายรายเดือน = KPI ตัวเลขฐาน `sale_product` ระดับ ทั้งโรงงาน (แหล่งเดียว · 08/12) ประกบ CR PUR/หมายเหตุ ของ `act01_month`
 *  `kpiRows` = แถว { month, value } ของ kpi_base_inputs · null = อ่านไม่ได้ ⇒ ยอดขาย null ทุกเดือน (จอเขียนบอกจาก err · ห้ามถอยไปค่าเก่าใน act01_month)
 *  คืนเฉพาะเดือนที่มีอย่างใดอย่างหนึ่ง — รูปเดียวกับ `months` ที่ summarize()/buildExport() รับ */
export function salesByMonth(actRows = [], kpiRows = []) {
  const act = new Map((actRows || []).map(r => [Number(r.month), r]));
  const kpi = new Map((kpiRows || []).map(r => [Number(r.month), numOrNull(r.value)]));
  const out = [];
  for (let m = 1; m <= 12; m++) {
    const a = act.get(m), sales = kpi.get(m) ?? null;
    if (!a && sales == null) continue;
    out.push({ ...(a || { month: m, cr_pur: null, remark: null }), month: m, sales });
  }
  return out;
}

/** ยอดรวมรายโปรเจค (ทั้งปี) */
export function projectTotals(savings = []) {
  const m = new Map();
  for (const sv of savings) m.set(sv.project_id, (m.get(sv.project_id) || 0) + Number(sv.amount || 0));
  return m;
}

/** เป้า/Commitment จากค่าตั้งต้น → def ของ scoreDef (ยิ่งมากยิ่งดี) */
export function targetDef(settings = {}, kind = '100P') {
  const k = kind === 'CR' ? 'cr' : '100p';
  const t = numOrNull(settings[`target_${k}_pct`] ?? SETTING_KEYS.find(x => x.key === `target_${k}_pct`)?.def);
  const c = numOrNull(settings[`commit_${k}_pct`]);
  return { direction: 'up', target_value: t, commit_value: c };
}

/**
 * ส่งออก 3 ชีท รูปแบบเดียวกับไฟล์ต้นแบบ (นำเข้ากลับได้) — คืน [{ name, aoa }]
 * `targetPct` = เป้า % ต่อชนิด (จากค่าตั้งต้น) · `pass(pct, kind)` = ตัวตัดสินจากจอ (scoreDef) → 'J' ผ่าน / 'L' ไม่ผ่าน / '' ไม่รู้ — สัญลักษณ์เดิมของไฟล์ (Wingdings ☺/☹)
 */
export function buildExport({ year, projects = [], savings = [], months = [], pass = () => '', targetPct = { '100P': 1, CR: 1 } }) {
  const tgt = (v, k) => (v == null || targetPct[k] == null ? null : v * targetPct[k] / 100);
  const sv = new Map();
  for (const x of savings) sv.set(`${x.project_id}|${x.month}`, Number(x.amount));
  const mOf = (id) => MONTH_HEAD.map((_, i) => sv.get(`${id}|${i + 1}`) ?? '');
  const tot = (arr) => r2(arr.reduce((t, v) => t + (typeof v === 'number' ? v : 0), 0));
  const { rows, total } = summarize({ months, projects, savings });
  const cell = (v) => (v == null ? '' : r2(v));
  const pc = (v) => (v == null ? '' : Math.round(v * 10000) / 10000);

  const summary = [
    [`RegionII FY${year}`], ['100P'],
    ['TSAT-P4', 'Item', ...MONTH_HEAD, 'Total'],
    ['100P', 'Sales from Product', ...rows.map(r => cell(r.sales)), cell(total.sales)],
    ['', 'Target % for Sales', ...rows.map(r => cell(tgt(r.sales, '100P'))), cell(tgt(total.sales, '100P'))],
    ['', '100P', ...rows.map(r => cell(r.p100)), cell(total.p100)],
    ['', '%', ...rows.map(r => pc(r.pct100)), pc(total.pct100)],
    ['', 'Status', ...rows.map(r => pass(r.pct100, '100P')), pass(total.pct100, '100P')],
    [], ['Cost Reduction'],
    ['TSAT-P4', 'Item', ...MONTH_HEAD, 'Total'],
    ['Cost Reduction', 'Sales from Product', ...rows.map(r => cell(r.sales)), cell(total.sales)],
    ['', 'Target % for Sales', ...rows.map(r => cell(tgt(r.sales, 'CR'))), cell(tgt(total.sales, 'CR'))],
    ['', 'CR PUR', ...rows.map(r => cell(r.crPur)), cell(total.crPur)],
    ['', 'CR ภายใน', ...rows.map(r => cell(r.crIn)), cell(total.crIn)],
    ['', 'SUM CR', ...rows.map(r => cell(r.crSum)), cell(total.crSum)],
    ['', '%', ...rows.map(r => pc(r.pctCr)), pc(total.pctCr)],
    ['', 'Status', ...rows.map(r => pass(r.pctCr, 'CR')), pass(total.pctCr, 'CR')],
    [], ['หมายเหตุ: % = ยอดลด ÷ ยอดขาย × 100 · Status J = ผ่านเป้า (☺) · L = ไม่ผ่าน (☹) · 100P / CR ภายใน = รวมจากรายโปรเจค'],
  ];

  const p100 = projects.filter(p => p.kind === '100P').sort((a, b) => a.sort_no - b.sort_no || a.id - b.id);
  const sheet100 = [[`Master List 100P Project Improvement Plan ${year}`], [],
    ['', 'Item', 'Project Name', 'Material', 'Material Name', 'Responsibility', 'Action Plan', 'Implement Detail', ...MONTH_HEAD, 'Total Actual Cost Saving (THB)', 'Regjst']];
  let lastGrp = null;
  for (const p of p100) {
    if ((p.grp_no || '') !== lastGrp) {
      lastGrp = p.grp_no || '';
      const inG = p100.filter(x => (x.grp_no || '') === lastGrp);
      const gm = MONTH_HEAD.map((_, i) => tot(inG.map(x => sv.get(`${x.id}|${i + 1}`) ?? 0)));
      sheet100.push(['', lastGrp ? Number(lastGrp) || lastGrp : '', p.grp_name || (lastGrp ? '' : '(ไม่ระบุหมวด)'), '', '', '', '', '', ...gm, tot(gm)]);
    }
    const m = mOf(p.id);
    sheet100.push(['', p.item_no || '', p.name, p.material || '', p.material_name || '', p.owner || '', p.plan_month ? MONTH_HEAD[p.plan_month - 1] : '', p.detail || '', ...m, tot(m), p.registered ? 'Done' : '']);
  }
  const all100 = MONTH_HEAD.map((_, i) => tot(p100.map(x => sv.get(`${x.id}|${i + 1}`) ?? 0)));
  sheet100.push([], ['', 'TOTAL AMOUNT', '', '', '', '', '', '', ...all100, tot(all100)]);

  const cr = projects.filter(p => p.kind === 'CR').sort((a, b) => a.sort_no - b.sort_no || a.id - b.id);
  const sheetCr = [[`Master List CR (ภายใน) Project Improvement Plan ${year}`], [],
    ['Item', 'Project Name', 'Type', 'Responsibility', 'Department', 'Action Plan', 'Actual Status (%)', 'Implement Detail', 'Target (Cost Saving)', ...MONTH_HEAD, 'Actual Cost Saving', 'Remark']];
  for (const p of cr) {
    const m = mOf(p.id);
    sheetCr.push([p.item_no || '', p.name, p.ptype || '', p.owner || '', p.department || '', p.plan_month ? MONTH_HEAD[p.plan_month - 1] : '',
      p.progress ?? '', p.detail || '', p.target ?? '', ...m, tot(m), p.remark || '']);
  }
  const allCr = MONTH_HEAD.map((_, i) => tot(cr.map(x => sv.get(`${x.id}|${i + 1}`) ?? 0)));
  sheetCr.push([], ['', 'TOTAL AMOUNT', '', '', '', '', '', '', tot(cr.map(p => Number(p.target) || 0)), ...allCr, tot(allCr), '']);

  return [{ name: '100P&CR', aoa: summary }, { name: 'TSAT-P4', aoa: sheet100 }, { name: 'CR ภายใน', aoa: sheetCr }];
}
