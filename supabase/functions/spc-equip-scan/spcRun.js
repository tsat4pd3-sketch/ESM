/* 📈🔔 สำเนา JS ล้วนของสูตร SPC อุปกรณ์ สำหรับตัวสแกน `spc-equip-scan` (Deno import ไฟล์ src/ ไม่ได้ · 2026-12-11)
   = src/utils/spcCalc.js + src/utils/equipSpc.js ต่อกัน (เนื้อเดียวกันทุกบรรทัด ยกเว้นบรรทัด import)
   🔴 แก้ต้นฉบับแล้วต้องสร้างไฟล์นี้ใหม่ — ด่าน src/utils/__tests__/equipSpcScanParity.test.mjs เทียบเนื้อไฟล์และผลคำนวณ */
/* 📈 SPC กลาง — X̄-R / I-MR + Cp/Cpk/Pp/Ppk (AIAG SPC manual) — ที่เดียวทั้งระบบ
   ย้ายจาก src/pages/QualityControl.jsx (26/11 · ไม่เปลี่ยนสูตร) เพื่อให้ SPC อุปกรณ์ (ใบ AM/PM · shim) ใช้สูตรเดียวกับ QA
   🔴 ห้ามก๊อปสูตรไปไว้ในหน้า · เพิ่มกฎใหม่ (เช่นเกณฑ์จำนวนจุด) ห่อด้วยฟังก์ชันใหม่ ห้ามแก้พฤติกรรม computeSPC เงียบๆ (QA ใช้อยู่)
   📄 docs/modules/equipment-spc.md */

/* ── SPC constants (AIAG SPC manual, subgroup size n = 2..10) ──────────────
   n=1 ใช้ I-MR chart: X limits = X̄ ± 2.66·MR̄ (E2), d2 = 1.128 */
export const SPC_CONST = {
  1:  { A2: 2.660, D3: 0,     D4: 3.267, d2: 1.128 },
  2:  { A2: 1.880, D3: 0,     D4: 3.267, d2: 1.128 },
  3:  { A2: 1.023, D3: 0,     D4: 2.574, d2: 1.693 },
  4:  { A2: 0.729, D3: 0,     D4: 2.282, d2: 2.059 },
  5:  { A2: 0.577, D3: 0,     D4: 2.114, d2: 2.326 },
  6:  { A2: 0.483, D3: 0,     D4: 2.004, d2: 2.534 },
  7:  { A2: 0.419, D3: 0.076, D4: 1.924, d2: 2.704 },
  8:  { A2: 0.373, D3: 0.136, D4: 1.864, d2: 2.847 },
  9:  { A2: 0.337, D3: 0.184, D4: 1.816, d2: 2.970 },
  10: { A2: 0.308, D3: 0.223, D4: 1.777, d2: 3.078 },
};

export const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
export const stddev = a => {
  if (a.length < 2) return null;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1));
};

/**
 * คำนวณ control chart + capability จาก subgroup rows [{readings:[...], ...}]
 * คืน { points, xbarbar, rbar, uclX, lclX, uclR, lclR, sigmaWithin, sigmaOverall,
 *       cp, cpk, pp, ppk, all, n }
 */
export function computeSPC(rows, char) {
  const n = char?.subgroup_size || 1;
  const c = SPC_CONST[Math.min(Math.max(n, 1), 10)];
  /* ⚠️ SPC ต้องการ subgroup ขนาด "คงที่ = n" — ค่าคงที่ A2/D3/D4/d2 ผูกกับ n ตัวเดียว
     (QC audit 2026-08-20 · T1-7) เดิมรับทุกแถวไม่ตรวจความยาว → แถวที่ค่าน้อยกว่า n
     (เช่นแถวค่าเดียวปนในชุด n=5) มี Range เล็กผิดปกติ ดึง R̄ ลง → σ_within เล็กเกิน
     → Cpk เฟ้อทางเดียว (วัดจริง +52%) = false pass บนเลขที่รายงานลูกค้า
     → ตัดแถวที่ขนาดไม่ตรง n ออกจากการคำนวณ แล้ว "รายงานจำนวนที่ตัด" (excluded) ห้ามตัดเงียบ
     ⚠️ จับคู่ row↔group ไว้ด้วยกันก่อน filter — เดิม filter แค่ groups แล้ว points ไปอ่าน
     rows[i].work_date ด้วย index ที่เลื่อน → จุดหลุด control limit โยงผิดวัน (T3-35) */
  const paired = rows
    .map(r => ({ r, g: (r.readings || []).map(Number).filter(v => Number.isFinite(v)) }))
    .filter(x => x.g.length);
  const kept = paired.filter(x => x.g.length === n);
  const excluded = paired.length - kept.length;
  const groups = kept.map(x => x.g);
  const keptRows = kept.map(x => x.r);
  if (!groups.length) return excluded > 0 ? { excluded, allExcluded: true } : null;

  const all = groups.flat();
  const xbars = groups.map(g => mean(g));
  let ranges;
  if (n === 1) {
    // I-MR: moving range ระหว่างจุดติดกัน (จุดแรกไม่มี MR)
    ranges = xbars.map((v, i) => i === 0 ? null : Math.abs(v - xbars[i - 1]));
  } else {
    ranges = groups.map(g => Math.max(...g) - Math.min(...g));
  }
  const validRanges = ranges.filter(v => v != null);
  const xbarbar = mean(xbars);
  const rbar = mean(validRanges);
  const factor = n === 1 ? 2.660 : c.A2;
  const uclX = xbarbar + factor * (rbar ?? 0);
  const lclX = xbarbar - factor * (rbar ?? 0);
  const uclR = rbar != null ? c.D4 * rbar : null;
  const lclR = rbar != null ? c.D3 * rbar : null;
  const sigmaWithin = rbar != null && rbar > 0 ? rbar / c.d2 : null;
  const sigmaOverall = stddev(all);

  const usl = char?.usl != null ? Number(char.usl) : null;
  const lsl = char?.lsl != null ? Number(char.lsl) : null;
  const capa = (sigma) => {
    if (!sigma || sigma <= 0) return { cp: null, cpk: null };
    let cp = null, cpk = null;
    if (usl != null && lsl != null) cp = (usl - lsl) / (6 * sigma);
    const cpu = usl != null ? (usl - xbarbar) / (3 * sigma) : null;
    const cpl = lsl != null ? (xbarbar - lsl) / (3 * sigma) : null;
    if (cpu != null && cpl != null) cpk = Math.min(cpu, cpl);
    else cpk = cpu ?? cpl;
    return { cp, cpk };
  };
  const { cp, cpk } = capa(sigmaWithin);
  const { cp: pp, cpk: ppk } = capa(sigmaOverall);

  // จุดบนกราฟ + ตรวจกฎ: เกิน control limit / run 7 จุดข้างเดียวของ CL
  const points = groups.map((g, i) => ({
    idx: i + 1,
    xbar: +xbars[i].toFixed(4),
    range: ranges[i] != null ? +ranges[i].toFixed(4) : null,
    date: keptRows[i].work_date,
    oocX: xbars[i] > uclX || xbars[i] < lclX,
    oocR: ranges[i] != null && uclR != null && (ranges[i] > uclR || ranges[i] < lclR),
    run: false,
  }));
  let side = 0, runLen = 0;
  points.forEach(p => {
    const s = p.xbar > xbarbar ? 1 : p.xbar < xbarbar ? -1 : 0;
    if (s !== 0 && s === side) runLen += 1; else { side = s; runLen = 1; }
    if (runLen >= 7) p.run = true;
  });
  const oos = (usl != null || lsl != null)
    ? all.filter(v => (usl != null && v > usl) || (lsl != null && v < lsl)).length
    : 0;

  return {
    points, all, n, xbarbar, rbar, uclX, lclX, uclR, lclR,
    sigmaWithin, sigmaOverall, cp, cpk, pp, ppk, oos, usl, lsl, excluded,
  };
}


/* ═══ 📈 SPC อุปกรณ์ — ค่าตัวเลขจากใบตรวจ AM/PM + ค่าชิม (2026-11-26 · คำสั่ง user) ═════════════════════════
   user เลือก 26/11: แท็บใน PM hub + ปุ่ม 📈 ที่ข้อ · ทุกข้อตัวเลขขึ้นอัตโนมัติ ปิดรายข้อได้ (`jig_checkpoints.spc_enabled`) ·
                     เส้นควบคุมคิดจากข้อมูล ครบ 20 จุดค่อยตัดสิน · หลุดการควบคุม = แสดงบนจอ + สรุปแจ้งเตือนวันละครั้ง (11/12 · ข้างล่าง)
   สูตร X̄-R / I-MR / Cp-Cpk = `computeSPC()` (src/utils/spcCalc.js) ตัวเดียวกับ SPC ของ QA — ไฟล์นี้แค่แปลงแถวผลตรวจเป็น subgroup
   🔴 pure — ตัวโหลดอยู่ `src/lib/equipSpcLoad.js`
   📄 docs/modules/equipment-spc.md */

/** จำนวนจุดขั้นต่ำก่อน "ตัดสิน" (เส้นควบคุม/Cpk ถือเป็นค่าจริง) — ต่ำกว่านี้ = ชั่วคราว (user 26/11) */
export const SPC_MIN_POINTS = 20

/** ข้อนี้ขึ้นจอ SPC ไหม — ชนิดตัวเลข (variable/measure) + ไม่ถูกปิด */
export const isSpcCp = (cp) => !!cp && (cp.type === 'variable' || cp.type === 'measure') && cp.spc_enabled !== false

/** ค่าที่วัดของแถวผลตรวจหนึ่งแถว (subgroup) — variable = ค่า 1–3 ครั้งที่กรอก · measure = ค่าเดียว · ไม่มีค่า = [] */
export function readingsOf(cp, r) {
  if (!r) return []
  const nums = (arr) => arr.map(v => (v == null || v === '' ? null : Number(v))).filter(v => v != null && Number.isFinite(v))
  if (cp?.type === 'variable') return nums([r.value_1, r.value_2, r.value_3])
  return nums([r.value_numeric ?? r.value_1])
}

/** ขนาด subgroup ที่ใช้ = จำนวนค่าที่พบบ่อยสุด (เสมอกัน = ตัวมากกว่า) — แถวที่ขนาดไม่ตรงถูกตัดและนับใน `excluded` (กติกา computeSPC) */
export function subgroupSizeOf(rows = []) {
  const freq = {}
  for (const r of rows) { const k = r.readings.length; if (k) freq[k] = (freq[k] || 0) + 1 }
  let best = 0, bestN = 0
  for (const [k, n] of Object.entries(freq)) if (n > bestN || (n === bestN && Number(k) > best)) { best = Number(k); bestN = n }
  return best || 1
}

/**
 * ผลตรวจของข้อเดียว → ผล SPC + สถานะตัดสิน
 * @param {object} cp  จุดตรวจ (lsl/usl/type)
 * @param {{readings:number[], work_date:string, at?:string}[]} rows  เรียงเก่า→ใหม่
 * @returns {null | (ReturnType<computeSPC> & { provisional:boolean, nPoints:number, minPoints:number, subgroup:number, oocN:number })}
 *   provisional = จุดยังไม่ถึง 20 ⇒ จอห้ามตัดสิน in/out of control และห้ามโชว์ Cpk เป็นตัวเลขตัดสิน
 */
export function equipSpc(cp, rows = []) {
  const usable = (rows || []).filter(r => r.readings?.length)
  if (!usable.length) return null
  const n = subgroupSizeOf(usable)
  const res = computeSPC(usable, { subgroup_size: n, lsl: cp?.lsl ?? null, usl: cp?.usl ?? null })
  if (!res || res.allExcluded) return res
  const nPoints = res.points.length
  const provisional = nPoints < SPC_MIN_POINTS
  const oocN = provisional ? 0 : res.points.filter(p => p.oocX || p.oocR || p.run).length
  return { ...res, provisional, nPoints, minPoints: SPC_MIN_POINTS, subgroup: n, oocN }
}

/** ค่าชิม (`fixture_shim_events.shim_after_mm` = ชิมรวมหลังทำ) ของจุดเดียว → แถว I-MR เรียงตาม `event_at` · เพดานชิม = USL */
export function shimRows(events = []) {
  const at = (e) => e.event_at || e.created_at || ''
  return (events || [])
    .filter(e => e && e.shim_after_mm != null && Number.isFinite(Number(e.shim_after_mm)))
    .sort((a, b) => String(at(a)).localeCompare(String(at(b))))
    .map(e => ({ readings: [Number(e.shim_after_mm)], work_date: String(at(e)).slice(0, 10), at: at(e) }))
}

/* ── 🔔 แจ้งเตือน SPC หลุดการควบคุม (2026-12-11 · คำสั่ง user "ทำแจ้งเตือน SPC หลุดการควบคุมด้วย") ──────────
   user เลือก: สรุปวันละครั้ง · หลุด = เกินเส้น UCL/LCL (X หรือ R/MR) หรือเกาะข้างเดียว ≥7 จุด · ยังไม่ครบ 20 จุด = ไม่เตือน
               ผู้รับ = QA + supervisor ของส่วนงานไลน์ (notification_rules `equip_spc_ooc` · ในแอป)
   🔴 ตัวสแกนจริงอยู่ edge `spc-equip-scan` (cron 08:35 ไทย · สรุปวันทำงานเมื่อวาน) — สำเนาฟังก์ชันชุดนี้ + computeSPC อยู่
      `supabase/functions/spc-equip-scan/spcRun.js` (ด่าน `equipSpcScanParity`) แก้ต้นฉบับแล้วต้องสร้างสำเนาใหม่ */

/** จุดที่หลุดการควบคุม "ของวันทำงานหนึ่ง" — ชั่วคราว (< 20 จุด) / คำนวณไม่ได้ = [] (ไม่ตัดสิน = ไม่เตือน) */
export function spcOocOn(result, workDate) {
  if (!result || result.allExcluded || result.provisional || !workDate) return []
  return (result.points || []).filter(p => p.date === workDate && (p.oocX || p.oocR || p.run))
}

/** เหตุที่หลุด (ข้อความเดียวกับจอ EquipSpcChart) */
export const spcOocReasons = (p) => [p?.oocX && 'เกินเส้นควบคุม', p?.oocR && 'ช่วงแกว่งเกินเส้น', p?.run && 'เกาะข้างเดียว ≥7 จุด'].filter(Boolean)
