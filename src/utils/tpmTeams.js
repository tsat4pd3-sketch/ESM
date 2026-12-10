/* ══ 👥 TPM — แท็บแยกตามทีม (/tpm?tab=mc|die|jig|cond|ml · 2026-12-10 · คำสั่ง user "ทำแท็บแยกตามทีมต่อเลย") ══
   ต่อจาก mockup 08/12 (เครื่องจักร MTN · แม่พิมพ์ Die MTN · JIG · สภาพเครื่องหน้างาน ฝ่ายผลิต · ความพร้อม ML)

   🔴 ตัวเลขความน่าเชื่อถือ (แย่ลง/MTBF/MTTR/PM เลยกำหนด) **ไม่คิดใหม่ที่นี่** — มาจาก `buildMaintenanceLevels()`
      (utils/maintenanceLevels.js · โหลดผ่าน lib/maintenanceLevelsData.js) ⇒ เลขตรงกับ /pm?tab=levels เสมอ
      ไฟล์นี้แค่ "แบ่งตามทีม + เรียงว่าใครควรดูก่อน + นับใบซ่อม + ตัดสินความพร้อม ML"
   🔴 แบ่งทีมด้วยชนิดอุปกรณ์ `machines.equipment_kind` ผ่าน `assetClassOfKind()` (qc7.js) — **ห้ามใช้ `mtn_dept`** (CLAUDE.md §KPI ช่าง)
   🔴 ใบซ่อมจับคู่ทะเบียนด้วย `resolveEquip()` ตัวกลาง (ไม่มี FK) · ไม่อยู่ในทะเบียน = เดาชนิดจากข้อความ + นับแยก **ห้ามทิ้งเงียบ**
   🔴 สถานะเครื่องหน้างานตัดสินที่ `machineUsability()` ที่เดียว (ของที่ช่างประกาศชนะการเดาจากใบซ่อม)
   🔴 ไม่รู้ = null (ห้าม 0) · ML ยังไม่เปิด — แท็บ ML บอกว่าขาดเงื่อนไขไหน ไม่ใช่โชว์คะแนนปลอม
   ⚠️ pure ทั้งไฟล์ · ฟังก์ชันที่ขึ้นกับ "วันนี้" รับ todayStr · เทส utils/__tests__/tpmTeams.test.mjs */
import { buildEquipIndex, resolveEquip, normEquipKey } from './mtnMetrics.js';
import { assetClassOfKind, guessAssetClass } from './qc7.js';
import { workYmdOf } from './maintenanceLevels.js';
import { machineUsability } from './machineUsability.js';
import { addDaysStr } from './workDate.js';
import { isFailureCoded, FM_UNKNOWN } from './failureModes.js';

/** แท็บทีม — `cls` = ชนิดสินทรัพย์ (ASSET_CLASSES ของ qc7.js) */
export const TEAM_TABS = [
  { key: 'mc', label: 'เครื่องจักร · MTN', cls: 'machine', noun: 'เครื่อง' },
  { key: 'die', label: 'แม่พิมพ์ · Die MTN', cls: 'die', noun: 'ชุด' },
  { key: 'jig', label: 'JIG · JIG MTN', cls: 'jig', noun: 'ตัว' },
  { key: 'cond', label: 'สภาพเครื่องหน้างาน · ฝ่ายผลิต' },
  { key: 'ml', label: 'ความพร้อม ML' },
];
export const TEAM_TAB_KEYS = TEAM_TABS.map(t => t.key);
export const teamTab = (key) => TEAM_TABS.find(t => t.key === key) || null;

/** หน้าต่างนับใบซ่อม: 30 วันล่าสุด เทียบ 30 วันก่อนหน้า (วันทำงาน ตัด 08:00) */
export const MO_WINDOW_DAYS = 30;

/* ── โทนสี (token ของระบบ — ห้ามใช้ hex ของ STATUS_META/TREND_META ตรงๆ บนจอใหม่) ── */
export const TREND_TONE = {
  worse: { label: 'แย่ลง', tone: 'bad', rank: 0 },
  new: { label: 'เริ่มเสียใหม่', tone: 'bad', rank: 0 },
  stable: { label: 'ทรงตัว', tone: 'none', rank: 2 },
  better: { label: 'ดีขึ้น', tone: 'good', rank: 3 },
  quiet: { label: 'ไม่เสียเลย', tone: 'good', rank: 4 },
  nodata: { label: 'ไม่รู้ชั่วโมงเดิน', tone: 'none', rank: 5 },
};
export const PM_TONE = {
  overdue: { label: 'เลยกำหนด', tone: 'bad' },
  due_soon: { label: 'ใกล้ครบ', tone: 'warn' },
  deferred: { label: 'เลื่อนแผน', tone: 'info' },
  never: { label: 'ยังไม่เคยตรวจ', tone: 'warn' },
  ok: { label: 'ตามกำหนด', tone: 'good' },
  idle_skip: { label: 'ไม่ได้ผลิต', tone: 'none' },
  periodic: { label: 'ยังไม่ตั้งรอบ', tone: 'warn' },
  none: { label: 'ไม่มีแผน PM', tone: 'none' },
};

/** ชนิดสินทรัพย์ของอุปกรณ์ 1 รายการจาก 3 ระดับ PM (`item.kind` = equipment_kind) · ไม่รู้ = 'other' */
export const itemClass = (item) => assetClassOfKind(item?.kind);

/**
 * ใบซ่อม → ทีม + นับต่อเครื่อง 30 วันล่าสุด vs 30 วันก่อน
 * @param mos       mtn_orders `{ machine_no, item_type, report_at, failure_mode?, root_cause? }`
 * @param machines  ทะเบียน `{ id, machine_no, equipment_kind }`
 * @returns {{ byClass: {[cls]: {now, prev, unmatchedNow, noFailureNow}}, byMachine: Map<normKey, {now, prev}> }}
 */
export function moStats(mos = [], machines = [], todayStr, days = MO_WINDOW_DAYS) {
  const idx = buildEquipIndex(machines);
  const nowFrom = addDaysStr(todayStr, -(days - 1));
  const prevFrom = addDaysStr(nowFrom, -days);
  const byClass = {};
  const byMachine = new Map();
  const cell = (cls) => (byClass[cls] ||= { now: 0, prev: 0, unmatchedNow: 0, noFailureNow: 0 });
  for (const o of mos) {
    const ymd = workYmdOf(o?.report_at);
    if (!ymd || ymd > todayStr || ymd < prevFrom) continue;
    const win = ymd >= nowFrom ? 'now' : 'prev';
    const { machine } = resolveEquip(o.machine_no, idx);
    const cls = machine ? assetClassOfKind(machine.equipment_kind) : guessAssetClass(o.item_type, o.machine_no);
    const c = cell(cls);
    c[win] += 1;
    if (win === 'now') {
      if (!machine) c.unmatchedNow += 1;
      if (!isFailureCoded(o.failure_mode)) c.noFailureNow += 1;   // ระบุไม่ได้ = ยังไม่มีอาการให้วิเคราะห์
    }
    if (machine) {
      const k = normEquipKey(machine.machine_no);
      const m = byMachine.get(k) || { now: 0, prev: 0 };
      m[win] += 1;
      byMachine.set(k, m);
    }
  }
  return { byClass, byMachine, nowFrom, prevFrom };
}

/** มัธยฐาน (ตัด null) — ไม่มีค่า = null */
export function median(vals = []) {
  const v = vals.filter(x => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * อุปกรณ์ของทีม เรียง "ควรดูก่อน" = แย่ลง/เริ่มเสียใหม่ก่อน → นาทีเสี่ยง 30 วัน → จำนวนครั้งที่หยุด
 * (ไม่ใช่ "เสียบ่อยที่สุด" — ตัวที่เสียบ่อยประจำ ทีมรู้อยู่แล้ว · mockup 08/12)
 */
export function teamRows(items = [], cls, mo = null) {
  return items.filter(i => itemClass(i) === cls).map(i => ({
    ...i, mo: mo?.byMachine?.get(i.key) || { now: 0, prev: 0 },
  })).sort((a, b) => (TREND_TONE[a.pd.trend]?.rank ?? 9) - (TREND_TONE[b.pd.trend]?.rank ?? 9)
    || (b.pd.riskMin30 ?? -1) - (a.pd.riskMin30 ?? -1)
    || b.pd.stopsR - a.pd.stopsR
    || b.mo.now - a.mo.now);
}

/** ตัวเลขหัวแท็บทีม — จากรายการที่กรองแล้ว (ขอบเขต/คำค้น) */
export function teamKpis(rows = []) {
  const cnt = (f) => rows.filter(f).length;
  return {
    equip: rows.length,
    worse: cnt(r => r.pd.trend === 'worse' || r.pd.trend === 'new'),
    etaSoon: cnt(r => r.pd.etaDays != null && r.pd.etaDays <= 7),
    pmOverdue: cnt(r => r.pv.status === 'overdue'),
    failingNoPlan: cnt(r => !r.pv.hasCycle && r.pd.stopsR >= 3),
    nodata: cnt(r => r.pd.trend === 'nodata'),
    stopsR: rows.reduce((s, r) => s + (r.pd.stopsR || 0), 0),
    mtbfMed: median(rows.filter(r => r.pd.stopsR >= 2).map(r => r.pd.mtbfMin)),
    mttrMed: median(rows.filter(r => r.pd.stopsR > 0).map(r => r.pd.mttrMin)),
    riskMin30: rows.reduce((s, r) => s + (r.pd.riskMin30 || 0), 0),
  };
}

/* ── 🏭 สภาพเครื่องหน้างาน (มุมฝ่ายผลิต) — "เครื่องพร้อมเดินไหม · ฉันต้องทำอะไร" ไม่โชว์ MTBF/MTTR ── */

/** สถานะ AM วันนี้ของ 1 เครื่อง */
export const AM_TODAY = {
  ng: { label: 'พบผิดปกติ', tone: 'bad', rank: 0 },
  todo: { label: 'ยังไม่ตรวจ', tone: 'warn', rank: 1 },
  done: { label: 'ตรวจแล้ว', tone: 'good', rank: 3 },
  none: { label: 'ไม่มีจุดตรวจ AM', tone: 'none', rank: 4 },
  unknown: { label: 'อ่านไม่ได้', tone: 'none', rank: 5 },
};

/**
 * @param p.machines    ทะเบียน (kind machine) + usability*
 * @param p.openMos     ใบ MO ที่ยังไม่ปิด `{ machine_no, repair_done_at, report_at, mo_no }`
 * @param p.amToday     Map machine_id → { n, ng } (ผลตรวจ AM วันทำงานนี้) · null = อ่านไม่ได้
 * @param p.amMachines  Set machine_id ที่มีจุดตรวจ AM (ใบตรวจของทีม AM) · null = อ่านไม่ได้
 * @param p.pvByKey     Map normKey → preventive (จาก 3 ระดับ PM) · ไม่มี = ไม่รู้แผน
 */
export function condRows({ machines = [], openMos = [], amToday = null, amMachines = null, pvByKey = null }) {
  const idx = buildEquipIndex(machines);
  const mosByKey = new Map();
  let unmatchedMo = 0;
  for (const o of openMos) {
    const { machine } = resolveEquip(o.machine_no, idx);
    if (!machine) { unmatchedMo += 1; continue; }
    const k = normEquipKey(machine.machine_no);
    if (!mosByKey.has(k)) mosByKey.set(k, []);
    mosByKey.get(k).push(o);
  }
  const rows = machines.map(m => {
    const k = normEquipKey(m.machine_no);
    const mos = mosByKey.get(k) || [];
    const u = machineUsability(m, mos);
    let am;
    if (!amToday || !amMachines) am = 'unknown';
    else {
      const t = amToday.get(m.id);
      if (t?.ng) am = 'ng';
      else if (t?.n) am = 'done';
      else am = amMachines.has(m.id) ? 'todo' : 'none';
    }
    const fixing = mos.filter(o => !o.repair_done_at);
    const oldest = fixing.map(o => o.report_at).filter(Boolean).sort()[0] || null;
    return { m, key: k, u, am, amN: amToday?.get(m.id)?.n || 0, amNg: amToday?.get(m.id)?.ng || 0,
      mos, fixing: fixing.length, oldestFixAt: oldest, pv: pvByKey ? (pvByKey.get(k) || null) : undefined };
  });
  const uRank = { down: 0, temp: 1, ok: 2 };
  rows.sort((a, b) => (uRank[a.u.state] ?? 9) - (uRank[b.u.state] ?? 9)
    || (AM_TODAY[a.am]?.rank ?? 9) - (AM_TODAY[b.am]?.rank ?? 9)
    || b.fixing - a.fixing
    || String(a.m.machine_no).localeCompare(String(b.m.machine_no), 'th', { numeric: true }));
  return { rows, unmatchedMo };
}

/** ตัวเลขหัวแท็บฝ่ายผลิต */
export function condKpis(rows = []) {
  const cnt = (f) => rows.filter(f).length;
  const amKnown = rows.every(r => r.am !== 'unknown');
  const amDue = rows.filter(r => r.am === 'done' || r.am === 'todo' || r.am === 'ng');
  return {
    total: rows.length,
    ready: cnt(r => r.u.state !== 'down'),
    temp: cnt(r => r.u.state === 'temp'),
    down: cnt(r => r.u.state === 'down'),
    amDone: amKnown ? cnt(r => r.am === 'done' || r.am === 'ng') : null,
    amDue: amKnown ? amDue.length : null,
    amNg: amKnown ? rows.reduce((s, r) => s + r.amNg, 0) : null,
    fixing: rows.reduce((s, r) => s + r.fixing, 0),
    pmSoon: rows.some(r => r.pv === undefined) ? null
      : cnt(r => r.pv && (r.pv.status === 'overdue' || (r.pv.daysTo != null && r.pv.daysTo <= 7))),
  };
}

/* ── 🤖 ความพร้อม ML — ระบบต้องมีอะไรก่อนจะให้ "คะแนนเสี่ยง" ได้ ──
   เกณฑ์แต่ละข้อ = เงื่อนไขขั้นต่ำที่โมเดลทำนายการเสียต้องมี (mockup 08/12) · ผ่านครบ = เปิดให้ทีมนั้นก่อน */
export const ML_RULES = [
  { key: 'linked', label: 'ใบซ่อมผูกทะเบียนเครื่อง', need: 0.95, unit: 'pct',
    why: 'ไม่ผูก = ไม่รู้ว่าเครื่องไหนเสีย · แก้ที่ช่องเลขเครื่องในใบซ่อม (MachineSelect)' },
  { key: 'failure', label: 'ใบซ่อมมีรหัสอาการเสีย', need: 0.8, unit: 'pct',
    why: 'โมเดลต้องรู้ว่า "เสียแบบไหน" · ช่อง failure_mode ในใบ MO' },
  { key: 'cause', label: 'ใบซ่อมมีสาเหตุ', need: 0.8, unit: 'pct',
    why: 'ยังเป็นข้อความอิสระ — ต้องจัดกลุ่มก่อนใช้สอนโมเดล' },
  { key: 'history', label: 'ประวัติย้อนหลัง', need: 12, unit: 'month',
    why: 'ต้องเห็นอย่างน้อย 1 รอบปี (ฤดูกาล · รอบ PM ใหญ่)' },
  { key: 'enough', label: 'เครื่องที่มีเหตุเสียพอสอน (≥ 20 ใบ)', need: 30, unit: 'count',
    why: 'เครื่องที่เสียน้อยต้องรวมกลุ่มตามชนิดเครื่องแทน' },
  { key: 'sensor', label: 'อุปกรณ์ที่มีข้อมูลจากเครื่อง (Node-RED)', need: 0.1, unit: 'pct',
    why: 'ข้อมูลเครื่องจริง (stroke/สถานะ) ทำให้ทำนายแม่นกว่าดูจากใบซ่อม' },
  { key: 'dtLinked', label: 'downtime ระบุเครื่องที่อยู่ในทะเบียน', need: 0.9, unit: 'pct',
    why: 'MTBF/MTTR รายเครื่องมาจาก downtime — ไม่ผูกทะเบียน = นับไม่เข้าเครื่อง' },
  { key: 'pmCycle', label: 'แผน PM มีรอบ (จำนวนวัน)', need: 0.8, unit: 'pct',
    why: 'ไม่มีรอบ = ระบบรู้ไม่ได้ว่า PM ช่วยลดการเสียไหม' },
];

/** เดือนระหว่าง 2 วันที่ (YYYY-MM-DD) — ทศนิยม 1 ตำแหน่ง */
export function monthsBetween(fromYmd, toYmd) {
  if (!fromYmd || !toYmd) return null;
  const a = Date.UTC(+fromYmd.slice(0, 4), +fromYmd.slice(5, 7) - 1, +fromYmd.slice(8, 10));
  const b = Date.UTC(+toYmd.slice(0, 4), +toYmd.slice(5, 7) - 1, +toYmd.slice(8, 10));
  return Math.round(((b - a) / 86400000 / 30.44) * 10) / 10;
}

/**
 * ตัดสินความพร้อม ML ทีละข้อ
 * @param s ตัวเลขดิบ (ตัวไหน null = อ่านไม่ได้ → ข้อนั้น `pass:null` เทา ห้ามเป็นไม่ผ่าน/ผ่าน)
 *   { moTotal, moLinked, moFailure, moCause, firstYmd, todayStr, enoughMachines,
 *     equipTotal, sensorEquip, dtTotal, dtLinked, planTotal, planWithCycle }
 * @returns {{ rules: Array<{key,label,need,unit,why,value,ratio,pass}>, passed:number, known:number }}
 */
export function mlReadiness(s = {}) {
  const pct = (n, d) => (n == null || d == null ? null : d > 0 ? n / d : null);
  const val = {
    linked: pct(s.moLinked, s.moTotal),
    failure: pct(s.moFailure, s.moTotal),
    cause: pct(s.moCause, s.moTotal),
    history: monthsBetween(s.firstYmd, s.todayStr),
    enough: s.enoughMachines ?? null,
    sensor: pct(s.sensorEquip, s.equipTotal),
    dtLinked: pct(s.dtLinked, s.dtTotal),
    pmCycle: pct(s.planWithCycle, s.planTotal),
  };
  const rules = ML_RULES.map(r => {
    const value = val[r.key];
    const ratio = value == null ? null : Math.max(0, Math.min(1, value / r.need));
    return { ...r, value, ratio, pass: value == null ? null : value >= r.need };
  });
  return { rules, passed: rules.filter(r => r.pass === true).length, known: rules.filter(r => r.pass !== null).length };
}

/**
 * ตารางความพร้อมแยกทีม — ทีมไหนข้อมูลพร้อมก่อน เปิด ML ให้ทีมนั้นก่อน
 * @param mos       ใบซ่อมทั้งหมด `{ machine_no, item_type, failure_mode, root_cause }`
 * @param machines  ทะเบียน (active) `{ id, machine_no, equipment_kind }`
 * @param sensorIds Set machine_id ที่มีแท็ก Node-RED · null = อ่านไม่ได้
 */
export function mlByTeam(mos = [], machines = [], sensorIds = null) {
  const idx = buildEquipIndex(machines);
  const out = {};
  const cell = (k) => (out[k] ||= { equip: 0, mo: 0, failure: 0, cause: 0, sensor: sensorIds ? 0 : null, perMachine: new Map() });
  for (const m of machines) {
    const c = cell(assetClassOfKind(m.equipment_kind));
    c.equip += 1;
    if (sensorIds?.has(m.id)) c.sensor += 1;
  }
  for (const o of mos) {
    const { machine } = resolveEquip(o.machine_no, idx);
    const c = cell(machine ? assetClassOfKind(machine.equipment_kind) : 'unlinked');
    c.mo += 1;
    if (isFailureCoded(o.failure_mode)) c.failure += 1;
    if (String(o.root_cause ?? '').trim()) c.cause += 1;
    if (machine) c.perMachine.set(machine.id, (c.perMachine.get(machine.id) || 0) + 1);
  }
  for (const c of Object.values(out)) {
    c.enough = [...c.perMachine.values()].filter(n => n >= 20).length;
    delete c.perMachine;
  }
  return out;
}

/**
 * ตัวเลขดิบของ mlReadiness — ประกอบจากชุดที่โหลดมาแล้ว (ตัวไหนไม่ได้ส่ง/อ่านไม่ได้ = null)
 * @param p.allMos     ใบซ่อมทั้งหมด (null = อ่านไม่ได้)
 * @param p.machines   ทะเบียน active (null = อ่านไม่ได้)
 * @param p.sensorIds  Set machine_id ที่มีแท็ก (null = อ่านไม่ได้)
 * @param p.downtimes  downtime ที่ระบุเครื่อง (ชุดเดียวกับ 3 ระดับ PM · null = อ่านไม่ได้)
 * @param p.preventive summary.preventive ของ 3 ระดับ PM ({ withPlan, withCycle } · null = ไม่รู้)
 */
export function mlStats({ allMos = null, machines = null, sensorIds = null, downtimes = null, preventive = null, todayStr }) {
  const idx = machines ? buildEquipIndex(machines) : null;
  let moLinked = null, moFailure = null, moUnknown = null, moCause = null, firstYmd = null, enoughMachines = null;
  if (allMos) {
    moFailure = allMos.filter(o => isFailureCoded(o.failure_mode)).length;
    moUnknown = allMos.filter(o => String(o.failure_mode ?? '').trim() === FM_UNKNOWN).length;   // ระบุไม่ได้ — จอต้องโชว์ ห้ามจมเงียบ
    moCause = allMos.filter(o => String(o.root_cause ?? '').trim()).length;
    firstYmd = allMos.map(o => workYmdOf(o.report_at)).filter(Boolean).sort()[0] || null;
    if (idx) {
      const per = new Map();
      moLinked = 0;
      for (const o of allMos) {
        const { machine } = resolveEquip(o.machine_no, idx);
        if (!machine) continue;
        moLinked += 1;
        per.set(machine.id, (per.get(machine.id) || 0) + 1);
      }
      enoughMachines = [...per.values()].filter(n => n >= 20).length;
    }
  }
  return {
    moTotal: allMos ? allMos.length : null, moLinked, moFailure, moUnknown, moCause, firstYmd, todayStr, enoughMachines,
    equipTotal: machines ? machines.length : null,
    sensorEquip: machines && sensorIds ? machines.filter(m => sensorIds.has(m.id)).length : null,
    dtTotal: downtimes && idx ? downtimes.length : null,
    dtLinked: downtimes && idx ? downtimes.filter(d => resolveEquip(d.machine_no, idx).machine).length : null,
    planTotal: preventive ? preventive.withPlan : null,
    planWithCycle: preventive ? preventive.withCycle : null,
  };
}
