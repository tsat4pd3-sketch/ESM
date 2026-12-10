/* ══ 🧰 เครื่องมือ Lean (Lean › VSM › Detail Bar) — สูตรทั้งหมดอยู่ไฟล์นี้ที่เดียว (2026-12-10 · คำสั่ง user) ══
   ถอดจาก LEANTOOLS.xlsm ของ user (21 ชีท + VBA) — สเปก/ที่มาของทุกสูตร → `docs/modules/lean-tools.md`
   · pure ล้วน (ไม่ import supabase) — จอ `src/pages/activityLean/*` เรียกตัวนี้ **ห้ามคำนวณซ้ำในหน้า**
   · 3 จุดที่ Excel ขัดกันเอง ตัดสินแล้ว (user 10/12 เลือก "แก้ให้ถูกหลัก"):
     ① CT ของ process = **กฎขั้นขนาน** (แถวที่ STEP เลขเดียวกันใน process เดียวกัน = ทำพร้อมกัน นับเฉพาะตัวที่นานสุด)
        ใช้ทุกจอ (Excel ใช้กฎนี้แค่บางหน้า อีกครึ่งบวกทุกแถว → Leser 456.7 vs 488.3)
     ② PLT = WIP(ชิ้น) ÷ Demand/วัน → วัน · %VA = PT ÷ (PT + PLT×AT + เวลารอ) — สูตรเดียวกับ VSM เอกสาร (`lib/vsmModel.js`)
        (Excel หน้า VSM Input เอา "จำนวนชิ้น WIP" ไปบวก "วินาที" ตรงๆ)
     ③ ชิ้น/กะ = ชิ้น/วัน ÷ จำนวนกะของโหมดที่เลือก (Excel ล็อก ÷2) · วันทำงาน/สัปดาห์ แก้ได้ (Excel ล็อก 5)
   · ค่าที่ยังไม่กรอก = `null` ห้ามเดาเป็น 0/100% (Excel ตั้ง A/P/Q ใหม่เป็น 100% ให้เอง — ที่นี่ไม่ตั้ง) */

export const TYPES = ['Man', 'Robot', 'JIG', 'Conveyor', 'Machine', 'Supplier'];
export const CLASSES = ['VA', 'NNVA', 'NVA'];
export const MAX_ROUNDS = 10;
export const DEFAULT_ROUNDS = 5;

/* คำสำคัญ → ประเภท (ชีท Type ของ Excel · ตรงตามไฟล์) — เจอคำที่ "ตำแหน่งแรกสุด" ชนะ · เสมอกัน = คำยาวกว่าชนะ */
export const DEFAULT_TYPE_KEYWORDS = {
  Man: ['พนักงาน', 'คน'],
  Robot: ['RB', 'Robot', 'โรบอท', 'หุ่นยนต์'],
  JIG: ['JIG'],
  Conveyor: ['Conveyor', 'สายพาน'],
  Machine: ['เครื่อง'],
  Supplier: ['Supplier', 'ส่งออก', 'ส่งกลับ', 'sup'],
};

export const DEFAULT_DEMAND = {
  basis: 'week',          // year | week | day — ฐานที่คนกรอก (อีก 2 ช่องคำนวณให้)
  value: null,
  daysPerWeek: 5,
  workDaysMonth: null,
  mode: 'ot',             // normal | ot — Takt ที่ใช้ทุกจอ (Excel: 'Line Balancing'!D4)
  normal: { hours: 9.5, breakMin: 90, shifts: 2 },
  ot: { hours: 12, breakMin: 120, shifts: 2 },
  src: null,              // 'vsm' = ดึงจากเอกสาร VSM ที่บันทึกไว้
};

export const emptyStudyData = () => ({
  job: { date: null, company: '', line: '', partNo: '', partName: '', customer: '', matNo: '' },
  demand: { ...DEFAULT_DEMAND, normal: { ...DEFAULT_DEMAND.normal }, ot: { ...DEFAULT_DEMAND.ot } },
  rounds: DEFAULT_ROUNDS,
  rows: [],
  procs: {},              // ชื่อ process → { a, p, q, oeePct, coSec, coFreq, wipBefore, man, machine, robot, vsmBoxKey }
  wipEnd: null,           // ชิ้นงานสำเร็จรอส่ง (หลัง process สุดท้าย)
  sign: { prepared: '', checked: '', approved: '' },
});

const num = (v) => { if (v === '' || v == null) return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const keyOf = (s) => String(s ?? '').trim().toLowerCase();

/* ── ประเภททรัพยากรจากข้อความงาน ─────────────────────────────────────────────── */
export function detectType(text, keywords = DEFAULT_TYPE_KEYWORDS) {
  const t = String(text || '').toLowerCase();
  if (!t) return '';
  let best = null;
  for (const type of Object.keys(keywords || {})) {
    for (const raw of keywords[type] || []) {
      const kw = String(raw || '').trim().toLowerCase();
      if (!kw) continue;
      const pos = t.indexOf(kw);
      if (pos < 0) continue;
      if (!best || pos < best.pos || (pos === best.pos && kw.length > best.len)) best = { pos, len: kw.length, type };
    }
  }
  return best ? best.type : '';
}

/** ประเภทที่ใช้จริงของแถว — คนเลือกเอง (`type`) ชนะ · ว่าง = จากคำสำคัญ */
export const rowType = (row, keywords) => (row?.type ? row.type : detectType(row?.element, keywords));
export const rowClass = (row) => { const c = String(row?.cls || '').trim().toUpperCase(); return CLASSES.includes(c) ? c : ''; };

/* ── Cycle time ของ 1 แถว = ค่าเฉลี่ยของรอบที่แสดงอยู่ (Excel: รอบที่ซ่อน ค่ายังเก็บแต่ไม่นำมาคิด) ── */
export function rowCt(row, rounds = DEFAULT_ROUNDS) {
  const n = Math.max(1, Math.min(MAX_ROUNDS, Number(rounds) || DEFAULT_ROUNDS));
  const vals = (row?.times || []).slice(0, n).map(num).filter(v => v != null);
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/* ── Demand & Takt ─────────────────────────────────────────────────────────── */
function shiftTime(cfg) {
  const hours = num(cfg?.hours), brk = num(cfg?.breakMin) ?? 0, shifts = num(cfg?.shifts);
  if (hours == null || shifts == null) return { minPerShift: null, totalMin: null, breakDayMin: null, workMin: null, atSec: null, shifts };
  const minPerShift = hours * 60;
  const totalMin = minPerShift * shifts;
  const breakDayMin = brk * shifts;
  const workMin = totalMin - breakDayMin;
  return { minPerShift, totalMin, breakDayMin, workMin, atSec: workMin > 0 ? workMin * 60 : null, shifts };
}

export function demandCalc(demand = DEFAULT_DEMAND) {
  const d = { ...DEFAULT_DEMAND, ...(demand || {}) };
  const dpw = num(d.daysPerWeek) || 5;
  const v = num(d.value);
  let perYear = null, perWeek = null, perDay = null;
  if (v != null && v > 0) {
    if (d.basis === 'year') { perYear = v; perWeek = v / 52; perDay = perWeek / dpw; }
    else if (d.basis === 'day') { perDay = v; perWeek = v * dpw; perYear = perWeek * 52; }
    else { perWeek = v; perYear = v * 52; perDay = v / dpw; }
  }
  const normal = shiftTime(d.normal), ot = shiftTime(d.ot);
  for (const m of [normal, ot]) m.taktSec = perDay && m.atSec ? m.atSec / perDay : null;
  const use = d.mode === 'normal' ? normal : ot;
  return {
    perYear, perWeek, perDay,
    perShift: perDay && use.shifts ? perDay / use.shifts : null,
    perMonth: perDay && num(d.workDaysMonth) ? perDay * num(d.workDaysMonth) : null,
    normal, ot, mode: d.mode === 'normal' ? 'normal' : 'ot',
    atSec: use.atSec, taktSec: use.taktSec, shifts: use.shifts,
    modeText: `${d.mode === 'normal' ? 'ไม่ทำ OT' : 'ทำ OT'} — ${num(d[d.mode === 'normal' ? 'normal' : 'ot']?.hours) ?? '-'} ชม./กะ × ${use.shifts ?? '-'} กะ`,
  };
}

/** ผลิตทันไหม (Excel: Demand › OT CHECK) — ใช้ CT คอขวดจากกฎขั้นขนาน */
export function otCheck(dc, bottleneckCt) {
  const tNo = dc.normal.taktSec, tOt = dc.ot.taktSec, b = num(bottleneckCt);
  if (!b || b <= 0) return { state: 'wait', label: 'รอข้อมูลจับเวลา', lines: [] };
  const f = (x) => (x == null ? '-' : x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const head = `ขั้นตอนที่ช้าที่สุดใช้เวลา ${f(b)} วินาทีต่อชิ้น`;
  if (tNo && b <= tNo) return { state: 'ok', label: 'ผลิตทันตามกำหนด', lines: [head, `ซึ่งไม่เกิน Takt Time ปกติ (${f(tNo)} วินาที)`, 'สามารถผลิตได้ทันในเวลาทำงานปกติ โดยไม่ต้องทำ OT'] };
  if (tOt && b <= tOt) return { state: 'ot', label: 'ผลิตทัน เมื่อทำ OT', lines: [head, `ซึ่งเกิน Takt Time ปกติ (${f(tNo)} วินาที) แต่ทันเมื่อทำ OT (${f(tOt)} วินาที)`, 'ควรวางแผนทำ OT เพื่อให้ผลิตได้ทันตามยอด'] };
  if (!tOt) return { state: 'wait', label: 'ยังไม่มี Takt Time (กรอกยอดสั่ง + เวลาทำงาน)', lines: [] };
  const n = Math.ceil(b / tOt);
  return { state: 'late', label: 'ผลิตไม่ทันตามกำหนด', stations: n,
    lines: [head, `ซึ่งเกิน Takt Time แม้จะทำ OT แล้ว (${f(tOt)} วินาที)`, `ควรลดเวลาขั้นตอนนี้ลง ${f(b - tOt)} วินาที หรือแบ่งงานเป็น ${n} สถานี`] };
}

/* ── process + กฎขั้นขนาน ─────────────────────────────────────────────────── */
/** รายชื่อ process ตามลำดับที่เจอครั้งแรก · `line:true` = ตัด process ที่ทุกแถวเป็น Supplier (ไม่ใช่งานในไลน์) */
export function processNames(rows = [], { line = false, keywords } = {}) {
  const seen = new Map();
  for (const r of rows) {
    const k = keyOf(r.process);
    if (!k) continue;
    if (!seen.has(k)) seen.set(k, { name: String(r.process).trim(), allSup: true });
    if (rowType(r, keywords) !== 'Supplier') seen.get(k).allSup = false;
  }
  const all = [...seen.values()];
  if (!line) return all.map(x => x.name);
  const ln = all.filter(x => !x.allSup);
  return (ln.length ? ln : all).map(x => x.name);
}

/** แตก process เป็นกลุ่มขั้น — แถว STEP เดียวกัน = ทำพร้อมกัน (นับตัวนานสุด · เสมอ = แถวแรก) · STEP ว่าง = กลุ่มของตัวเอง */
export function processDetail(rows = [], name, rounds = DEFAULT_ROUNDS, keywords) {
  const k = keyOf(name);
  const list = rows.map((r, i) => ({ r, i })).filter(x => keyOf(x.r.process) === k)
    .map(({ r, i }) => ({ ...r, idx: i, ct: rowCt(r, rounds), typeEff: rowType(r, keywords), clsEff: rowClass(r) }));
  const groups = [];
  const byStep = new Map();
  for (const x of list) {
    const st = x.step === '' || x.step == null ? null : String(x.step).trim();
    let g = st != null ? byStep.get(st) : null;
    if (!g) { g = { step: st, rows: [] }; groups.push(g); if (st != null) byStep.set(st, g); }
    g.rows.push(x);
  }
  for (const g of groups) {
    let lead = null;
    for (const x of g.rows) if ((x.ct ?? 0) > (lead?.ct ?? -1)) lead = x;
    g.lead = lead; g.ct = lead?.ct ?? 0; g.cls = lead?.clsEff || '';
    g.parallel = g.rows.length > 1;
    for (const x of g.rows) x.skip = x !== lead;
  }
  const sum = (cls) => groups.filter(g => g.cls === cls).reduce((s, g) => s + g.ct, 0);
  const ct = groups.reduce((s, g) => s + g.ct, 0);
  return {
    name, rows: list, groups, steps: list.length, ct,
    va: sum('VA'), nnva: sum('NNVA'), nva: sum('NVA'),
    unclassified: groups.filter(g => !g.cls && g.ct > 0).reduce((s, g) => s + g.ct, 0),
    rawSum: list.reduce((s, x) => s + (x.ct || 0), 0),
  };
}

/** %OEE ของ process — กรอก %OEE ตรง (เช่นดึงจาก VSM) ชนะ · ไม่งั้น A×P×Q · ไม่ครบ = null (ห้ามเดา 100%) */
export function oeeOf(cfg) {
  const direct = num(cfg?.oeePct);
  if (direct != null) return direct;
  const a = num(cfg?.a), p = num(cfg?.p), q = num(cfg?.q);
  if (a == null || p == null || q == null) return null;
  return (a / 100) * (p / 100) * (q / 100) * 100;
}

const classedOf = (pd) => pd.va + pd.nnva + pd.nva;   // เวลาที่ระบุคุณค่าแล้ว (ฐานของ %VA)

/* ── วิเคราะห์ทั้งไลน์ (Line Balance + ตัวเลขสรุป) — ทุกจอใช้ก้อนเดียวนี้ ─────────── */
export function analyze(data) {
  const d = data || emptyStudyData();
  const rounds = d.rounds || DEFAULT_ROUNDS;
  const dc = demandCalc(d.demand);
  const tt = dc.taktSec;
  const names = processNames(d.rows || [], { line: true });
  const procs = names.map(n => {
    const pd = processDetail(d.rows || [], n, rounds);
    const cfg = (d.procs || {})[n] || {};
    const oee = oeeOf(cfg);
    return {
      ...pd, cfg, oee,
      diff: tt ? pd.ct - tt : null,
      load: tt ? (pd.ct / tt) * 100 : null,
      over: !!(tt && pd.ct > tt),
      near: !!(tt && pd.ct <= tt && pd.ct >= 0.9 * tt),
      vaPct: classedOf(pd) > 0 ? (pd.va / classedOf(pd)) * 100 : null,
      wipBefore: num(cfg.wipBefore),
      coSec: num(cfg.coSec), coFreq: num(cfg.coFreq),
      coDaySec: num(cfg.coSec) != null && num(cfg.coFreq) != null ? num(cfg.coSec) * num(cfg.coFreq) : null,
      man: num(cfg.man), machine: num(cfg.machine), robot: num(cfg.robot),
    };
  });
  const withCt = procs.filter(p => p.ct > 0);
  const n = withCt.length;
  const sumCt = withCt.reduce((s, p) => s + p.ct, 0);
  const bn = withCt.reduce((m, p) => (!m || p.ct > m.ct ? p : m), null);
  const lo = withCt.reduce((m, p) => (!m || p.ct < m.ct ? p : m), null);
  const maxCt = bn?.ct || 0;
  const sumVa = procs.reduce((s, p) => s + p.va, 0);
  const sumNnva = procs.reduce((s, p) => s + p.nnva, 0);
  const sumNva = procs.reduce((s, p) => s + p.nva, 0);
  const classed = sumVa + sumNnva + sumNva;
  const oeeVals = procs.map(p => p.oee).filter(v => v != null);

  // ── lead time (สูตรเดียวกับ VSM เอกสาร: NVA = PLT(วัน) × AT) ──
  const wipList = procs.map(p => p.wipBefore).filter(v => v != null);
  const wipEnd = num(d.wipEnd);
  const wipTotal = wipList.length || wipEnd != null ? wipList.reduce((a, b) => a + b, 0) + (wipEnd || 0) : null;
  const waitSec = (d.rows || []).reduce((s, r) => s + (num(r.wait) || 0), 0);
  const pltDays = wipTotal != null && dc.perDay ? wipTotal / dc.perDay : null;
  const ptSec = sumCt;
  const nvaLeadSec = pltDays != null && dc.atSec ? pltDays * dc.atSec + waitSec : null;
  const leadSec = nvaLeadSec != null ? ptSec + nvaLeadSec : null;       // lead time ทั้งหมดเป็นวินาที (VA + NVA)
  const leadVaPct = leadSec > 0 ? (ptSec / leadSec) * 100 : null;

  return {
    dc, tt, procs, n, sumCt, maxCt, bottleneck: bn, lowest: lo,
    nOver: procs.filter(p => p.over).length,
    efficiency: n && maxCt ? (sumCt / (n * maxCt)) * 100 : null,
    minStations: tt && sumCt ? Math.ceil(sumCt / tt) : null,
    capacityDay: dc.atSec && maxCt ? dc.atSec / maxCt : null,
    sumVa, sumNnva, sumNva, unclassified: procs.reduce((s, p) => s + p.unclassified, 0),
    vaPct: classed > 0 ? (sumVa / classed) * 100 : null,
    nvaPct: classed > 0 ? (sumNva / classed) * 100 : null,
    oeeAvg: oeeVals.length ? oeeVals.reduce((a, b) => a + b, 0) / oeeVals.length : null,
    oeeCount: oeeVals.length,
    oeeMin: procs.filter(p => p.oee != null).reduce((m, p) => (!m || p.oee < m.oee ? p : m), null),
    wipTotal, wipMissing: procs.filter(p => p.wipBefore == null).length, waitSec,
    pltDays, ptSec, nvaLeadSec, leadVaPct,
    coDaySec: procs.reduce((s, p) => s + (p.coDaySec || 0), 0),
    otCheck: otCheck(dc, maxCt),
  };
}

/* ── Yamazumi: กองเวลาต่อ process (แถวที่ถูกตัดด้วยกฎขนานไม่วาด) + พาเรโต NVA ─────── */
export function yamazumi(data) {
  const a = analyze(data);
  const procs = a.procs.map(p => ({
    name: p.name, ct: p.ct,
    segs: p.rows.filter(x => !x.skip && (x.ct || 0) > 0).map(x => ({ sec: x.ct, cls: x.clsEff, label: x.element || '', step: x.step })),
  }));
  const nvaBy = new Map();
  for (const p of a.procs) for (const x of p.rows) {
    if (x.skip || x.clsEff !== 'NVA' || !(x.ct > 0)) continue;
    const label = String(x.element || '').replace(/\s+/g, ' ').trim() || '(ไม่มีชื่องาน)';
    nvaBy.set(label, (nvaBy.get(label) || 0) + x.ct);
  }
  const pareto = [...nvaBy.entries()].map(([name, value]) => ({ name, value })).sort((x, y) => y.value - x.value);
  return { ...a, stacks: procs, pareto };
}

/* ── เจาะ process: "แก้ตรงนี้ก่อน" (Excel Detail+) ─────────────────────────────── */
const FIX_WEIGHT = { NVA: 1, NNVA: 0.7, VA: 0.4 };
const ADVICE = {
  'NVA|*': 'งานนี้เป็นความสูญเปล่า (NVA) ลองตัดออกก่อน (Eliminate): ถามว่าถ้าไม่ทำจะเสียอะไรไหม เช่น การรอ การเดินไปหยิบ การตรวจซ้ำ การวางพักแล้วหยิบใหม่',
  'NNVA|Man': 'งานจำเป็นแต่ไม่เพิ่มคุณค่า: วางชิ้นงานและเครื่องมือให้อยู่ใกล้มือ ลดการเดินและหมุนตัว ทำไปพร้อมกับช่วงที่เครื่องทำงาน (Combine) หรือใช้ JIG ช่วยจับ',
  'NNVA|Robot': 'ปรับ path หุ่นยนต์ให้สั้นลง ลดจุดหยุดและการรอ ใช้ gripper ที่จับได้หลายชิ้นในครั้งเดียว หรือให้หุ่นยนต์หยิบชิ้นถัดไปไว้ระหว่างที่เครื่องทำงาน',
  'NNVA|Machine': 'ลดเวลาโหลด / อันโหลด / หมุน table ทำ SMED แยกงานตั้งเครื่องออกมาทำนอกเวลาเดินเครื่อง หรือเพิ่มระบบป้อนชิ้นงานอัตโนมัติ',
  'NNVA|JIG': 'ลดเวลาที่ชิ้นงานค้างบน JIG: ใช้ quick clamp ลดระยะเคลื่อนที่ หรือเพิ่ม JIG สำรองให้สลับใช้ได้ระหว่างรอ',
  'NNVA|Conveyor': 'เพิ่มความเร็วสายพาน ลดระยะทาง หรือให้งานไหลต่อเนื่องโดยไม่ต้องรอเต็มรอบ',
  'NNVA|*': 'ลดเวลาด้วยหลัก ECRS: ตัด (Eliminate) รวม (Combine) สลับลำดับ (Rearrange) ทำให้ง่าย (Simplify)',
  'VA|Man': 'เป็นงานเพิ่มคุณค่า ห้ามตัด แต่ลดเวลาได้: ทำ Standard Work ให้ทุกคนทำวิธีเดียวกัน หรือแบ่งงานให้คนที่ 2 ช่วย (Line Balancing)',
  'VA|Robot': 'เป็นงานเพิ่มคุณค่า: ปรับความเร็วและลำดับจุดเชื่อม ตัดจุดที่ไม่จำเป็น หรือแบ่งจุดงานไปให้หุ่นยนต์อีกตัวทำคู่ขนาน',
  'VA|Machine': 'เป็นงานเพิ่มคุณค่า: ปรับ parameter เครื่อง (ความเร็ว / feed) ภายใต้ spec คุณภาพ หรือเพิ่มเครื่อง / สถานีคู่ขนาน',
  'VA|*': 'เป็นงานเพิ่มคุณค่า ห้ามตัด: ลดเวลาด้วยการปรับวิธีทำ หรือแบ่งงานไปสถานีคู่ขนาน',
  '*|*': 'ยังไม่ได้ระบุ VA / NNVA / NVA ของขั้นตอนนี้ในหน้าจับเวลา ให้ระบุก่อน แล้วใช้หลัก ECRS ลดเวลาขั้นตอนนี้',
};
export const adviceFor = (cls, type) => ADVICE[`${cls}|${type}`] || ADVICE[`${cls || '*'}|*`] || ADVICE['*|*'];

export function fixFirst(proc, tt) {
  if (!proc) return null;
  let best = null;
  for (const x of proc.rows) {
    if (!(x.ct > 0)) continue;
    const score = x.ct * (FIX_WEIGHT[x.clsEff] ?? 0.7);
    if (!best || score > best.score) best = { row: x, score };
  }
  if (!best) return null;
  const factor = best.row.clsEff === 'NVA' ? 1 : 0.5;
  const cut = best.row.ct * factor;
  const newCt = proc.ct - cut;
  return { ...best, factor, cut, newCt, meetsTakt: tt ? newCt <= tt : null, overBy: tt ? newCt - tt : null,
    advice: adviceFor(best.row.clsEff, best.row.typeEff) };
}

/* ── Standard Work Combination Table (Excel standardwork) ───────────────────────── */
const MAN_TYPES = new Set(['', 'man', 'manual', 'operator', 'worker', 'person']);
const WALK_RE = /เดิน|ก้าว|ไปยัง|ไปที่|มายัง|เคลื่อน|เลื่อน|ย้าย|ส่ง|ขยับ|ลำเลียง|ถอย|ไปวาง|มาวาง|มาที่|walk|move|transfer|convey/i;
const HANDLE_RE = /นำ|จับ|หยิบ|ยก|pick|take|load|unload/i;
export const isManType = (t) => MAN_TYPES.has(String(t || '').trim().toLowerCase());
export function swKind(element, type) {
  let s = String(element || '').replace(/ํา/g, 'ำ').replace(/สายพานลำเลียง/g, 'สายพาน');
  const walk = WALK_RE.test(s) || /จาก.*ไป/.test(s);
  const man = isManType(type);
  if (walk || (!man && HANDLE_RE.test(s))) return man ? 'walk' : 'move';
  return man ? 'man' : 'auto';
}
export function standardWork(data, procName) {
  const a = analyze(data);
  const p = a.procs.find(x => keyOf(x.name) === keyOf(procName)) || a.procs[0] || null;
  if (!p) return { proc: null, tt: a.tt, items: [], cycle: 0, totals: { man: 0, auto: 0, walk: 0, move: 0 } };
  let t = 0;
  const items = [];
  p.groups.forEach((g, gi) => {
    const start = t;
    g.rows.forEach((x, ri) => {
      const kind = swKind(x.element, x.typeEff);
      items.push({ no: g.parallel ? `${gi + 1}${String.fromCharCode(97 + ri)}` : String(gi + 1), element: x.element, type: x.typeEff,
        kind, sec: x.ct || 0, start, skip: x.skip, parallel: g.parallel });
    });
    t += g.ct;
  });
  const totals = { man: 0, auto: 0, walk: 0, move: 0 };
  for (const it of items) totals[it.kind] += it.sec;
  return { proc: p, tt: a.tt, items, cycle: p.ct, totals, volumeMonth: a.dc.perMonth, workHrDay: a.dc.atSec ? a.dc.atSec / 3600 : null };
}

/** แบ่งหน้าใบงานมาตรฐาน (ชีท standardwork) — 1 หน้า ≤ `per` ขั้น · กลุ่มขนาน (3a/3b) ห้ามถูกตัดข้ามหน้า
 *  เว้นแต่กลุ่มเดียวยาวเกินหน้า (ตามกติกา Excel) · คืน [[item…], …] · ไม่มีแถว = [] */
export function swPages(items, per = 10) {
  const groups = [];
  for (const it of items || []) {
    const g = String(it.no).replace(/[a-z]+$/, '');
    if (groups.length && groups[groups.length - 1].g === g) groups[groups.length - 1].rows.push(it);
    else groups.push({ g, rows: [it] });
  }
  const pages = [];
  let cur = [];
  for (const { rows } of groups) {
    if (cur.length && cur.length + rows.length > per) { pages.push(cur); cur = []; }
    if (rows.length > per) { for (let i = 0; i < rows.length; i += per) pages.push(rows.slice(i, i + per)); continue; }
    cur.push(...rows);
  }
  if (cur.length) pages.push(cur);
  return pages;
}

/* ── สรุป: ปัญหาที่พบ (Excel Summary · เกณฑ์เดียวกับไฟล์) ─────────────────────────── */
export const LEAN_THRESHOLDS = { lineBalance: [85, 70], vaPct: [30, 15], oee: [85, 60], near: 0.9 };
const f1 = (v) => (v == null ? '-' : (Math.round(v * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const f0 = (v) => (v == null ? '-' : Math.round(v).toLocaleString('en-US'));
export function grade(v, [good, watch]) { if (v == null) return 0; return v >= good ? 1 : v >= watch ? 2 : 3; }

/** sev 3 = ปัญหา · 2 = เฝ้าระวัง · 1 = ดี · 0 = ข้อมูล — เรียงร้ายแรงก่อน */
export function problems(a) {
  const out = [];
  const tt = a.tt, bn = a.bottleneck;
  if (bn && tt) {
    if (bn.ct > tt) out.push({ sev: 3, text: `คอขวด ${bn.name}: CT ${f1(bn.ct)} s > TT ${f1(tt)} s → ต้องลด ${f1(bn.ct - tt)} s หรือแบ่งงานเพิ่มสถานี` });
    else out.push({ sev: bn.ct >= LEAN_THRESHOLDS.near * tt ? 2 : 1, text: `คอขวด ${bn.name}: CT ${f1(bn.ct)} s (ยังไม่เกิน TT ${f1(tt)} s)` });
  }
  const over = a.procs.filter(p => p.over);
  if (over.length > 1) out.push({ sev: 3, text: `เกิน TT ทั้งหมด ${over.length} process: ${over.map(p => p.name).join(', ')}` });
  const near = a.procs.filter(p => p.near);
  if (near.length) out.push({ sev: 2, text: `ใกล้เต็ม TT (90% ขึ้นไป): ${near.map(p => p.name).join(', ')}` });
  if (a.efficiency != null) {
    const g = grade(a.efficiency, LEAN_THRESHOLDS.lineBalance);
    out.push(g === 1 ? { sev: 1, text: `Line Balance ${f0(a.efficiency)}% สมดุลดี` }
      : { sev: g, text: `Line Balance ${f0(a.efficiency)}% → งานไม่สมดุล ลองย้ายงานจาก ${bn?.name} ไป ${a.lowest?.name} (CT ต่ำสุด ${f1(a.lowest?.ct)} s)` });
  }
  if (a.minStations) out.push({ sev: 0, text: `จำนวนสถานีขั้นต่ำตามทฤษฎี (ΣCT ÷ TT) = ${a.minStations} · ตอนนี้มี ${a.n} process` });
  if (a.vaPct != null) {
    const mx = a.procs.reduce((m, p) => (!m || p.nva > m.nva ? p : m), null);
    out.push({ sev: grade(a.vaPct, LEAN_THRESHOLDS.vaPct), text: `VA ${f0(a.vaPct)}% ของเวลาทำงาน${mx?.nva > 0 ? ` · NVA มากสุดที่ ${mx.name} ${f1(mx.nva)} s` : ''}` });
  }
  const lowOee = a.procs.filter(p => p.oee != null && p.oee < LEAN_THRESHOLDS.oee[0]);
  if (lowOee.length) out.push({ sev: 2, text: `OEE ต่ำกว่า ${LEAN_THRESHOLDS.oee[0]}%: ${lowOee.map(p => `${p.name} ${f0(p.oee)}%`).join(', ')}` });
  const wipMax = a.procs.filter(p => p.wipBefore > 0).reduce((m, p) => (!m || p.wipBefore > m.wipBefore ? p : m), null);
  if (wipMax) out.push({ sev: 2, text: `WIP สะสมมากสุด: ก่อนเข้า ${wipMax.name} = ${f0(wipMax.wipBefore)} ชิ้น` });
  if (a.leadVaPct != null) out.push({ sev: a.leadVaPct < 5 ? 2 : 0, text: `เวลาทำงานจริง (PT) = ${f1(a.leadVaPct)}% ของ Lead time · ที่เหลือคือเวลารอ / WIP` });
  if (a.otCheck.state === 'late') out.push({ sev: 3, text: `Demand: ${a.otCheck.label}` });
  else if (a.otCheck.state === 'ot') out.push({ sev: 2, text: `Demand: ${a.otCheck.label}` });
  return out.map((x, i) => ({ ...x, i })).sort((x, y) => y.sev - x.sev || x.i - y.i);
}

/* ── ดึงจากเอกสาร VSM ที่บันทึกไว้ (`vsm_maps.data.model` · DR) — ตัวเลขชุดเดียวกับ VSM ไม่คิดใหม่ ── */
export function vsmBoxes(model) {
  const chain = Array.isArray(model?.chain) ? model.chain : [];
  return chain.map((b, i) => ({
    key: b.key || `${i}`, label: [b.name, b.line].filter(Boolean).join(' · ') || `ขั้น ${i + 1}`,
    oeePct: num(b.oeePct), coSec: num(b.setupSec), wipQty: num(b.wipQty), operators: num(b.operators), ct: num(b.ct),
  }));
}
export function jobFromVsm(model) {
  const h = model?.header || {}, info = model?.info || {};
  return {
    job: { matNo: h.matNo || '', partNo: h.partNo || '', partName: h.partName || '', customer: h.customer || '' },
    perDay: num(info.orderDay), workDaysMonth: num(info.workingDays),
  };
}

export const fmtSec = (v) => (v == null ? '—' : `${f1(v)} s`);
export const fmtPct = (v) => (v == null ? '—' : `${f0(v)}%`);
export { r1 };
