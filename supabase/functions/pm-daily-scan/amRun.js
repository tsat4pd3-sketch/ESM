/* ⚙️ B1 ฝั่งตัวเตือน — "เครื่องไหนต้องตรวจ AM กะนี้" = เครื่องที่มีใบผลิตสแกนในกะนี้ (2026-11-05)
   🔴 ต้องตรงกับจอทุกข้อ: `amMachineKeys()` / `runningMachinesByLine()` / `amTargetsByRun()` ใน src/lib/pmDailyStatus.js
      และ `machineKey()` ใน src/utils/machineNo.js — ไฟล์นี้เป็นสำเนาแบบ JS ล้วน (Deno import ไฟล์ src/ ไม่ได้)
      ด่าน: src/utils/__tests__/pmDailyScanParity.test.mjs เทียบผลกับฝั่งจอบนชุดข้อมูลเดียวกัน
      แก้ที่หนึ่ง = ต้องแก้อีกที่ ไม่งั้นจอเขียว แต่ตัวเตือนยิงส้ม (หรือกลับกัน) */

export function machineKey(s) {
  const up = String(s ?? '').normalize('NFC').toUpperCase().replace(/[^A-Z0-9฀-๿]/g, '');
  return up.replace(/^([A-Z฀-๿]+)0*([0-9]+)$/, '$1$2');
}

export function amMachineKeys(no) {
  const s = String(no ?? '').trim();
  if (!s) return [];
  const parts = [s, ...s.split(/[/,]/)];
  return [...new Set(parts.map(machineKey).filter(Boolean))];
}

/** ใบผลิตของครอบครัวไลน์ → { orders, noMno, keys: {machineKey: เวลาเปิดใบแรก} } */
export function runOfOrders(orders = []) {
  const m = { orders: 0, noMno: 0, keys: {} };
  for (const o of orders) {
    m.orders++;
    const ks = amMachineKeys(o.machine_no);
    if (!ks.length) { m.noMno++; continue; }
    for (const k of ks) {
      const at = o.at || null;
      if (!(k in m.keys) || (at && (!m.keys[k] || at < m.keys[k]))) m.keys[k] = at;
    }
  }
  return m;
}

/** แยกทะเบียนจุดตรวจเป็น required (ต้องตรวจ · startAt = เวลาเปิดใบแรกของเครื่อง) / notRunning (ไม่เดิน = ไม่ต้องตรวจ) */
export function amTargetsByRun(tg = [], run, { mateKeysOf = null } = {}) {
  if (!run || !run.orders) return { required: tg, notRunning: [], mode: 'line', noMnoOrders: 0 };
  const keyN = Object.keys(run.keys || {}).length;
  if (!keyN) return { required: tg.map(t => ({ ...t, byLine: true })), notRunning: [], mode: 'line_no_mno', noMnoOrders: run.noMno };
  const required = [], notRunning = [];
  for (const t of tg) {
    const ks = amMachineKeys(t.machine_no);
    const hit = ks.filter(k => k in run.keys);
    if (hit.length) {
      const ats = hit.map(k => run.keys[k]).filter(Boolean).sort();
      required.push(ats.length ? { ...t, startAt: ats[0] } : { ...t });
      continue;
    }
    // 🧩 สถานี AM (23/11) — เพื่อนร่วมสถานีมีใบผลิต = ตัวนี้ต้องตรวจด้วย (robot ไม่เคยอยู่บนใบผลิต)
    const mates = (mateKeysOf ? mateKeysOf(t.jig_id) : null) || [];
    const mh = mates.filter(k => k in run.keys);
    if (mh.length) {
      const ats = mh.map(k => run.keys[k]).filter(Boolean).sort();
      required.push(ats.length ? { ...t, startAt: ats[0], viaStation: true } : { ...t, viaStation: true });
    } else if (!ks.length || run.noMno > 0) {
      required.push({ ...t, byLine: true });
    } else {
      notRunning.push(t);
    }
  }
  return { required, notRunning, mode: run.noMno > 0 ? 'mixed' : 'machine', noMnoOrders: run.noMno };
}

/** 🧩 เพื่อนร่วมสถานี AM → machineKey ของเพื่อน (สำเนา `stationMateKeysFn` ฝั่งจอ · null = ไม่มีข้อมูลสถานี) */
export function stationMateKeysFn(amStations, machineNoOf) {
  if (!amStations || !Array.isArray(amStations.stations) || !Array.isArray(amStations.members)) return null;
  const active = new Set(amStations.stations.filter(s => s && s.is_active !== false).map(s => s.id));
  const byStation = new Map(), stationOf = new Map();
  for (const m of amStations.members) {
    if (!m || !active.has(m.station_id)) continue;
    if (!byStation.has(m.station_id)) byStation.set(m.station_id, []);
    byStation.get(m.station_id).push(m.jig_id);
    stationOf.set(m.jig_id, m.station_id);
  }
  return (jigId) => {
    const sid = stationOf.get(jigId);
    if (!sid) return [];
    return [...new Set(byStation.get(sid).filter(id => id !== jigId).flatMap(id => amMachineKeys(machineNoOf(id))))];
  };
}

/* ── 🔔 เตือนข้อช่าง AM ค้าง (02/12) — สำเนา JS ล้วนของ src/utils/amChecker.js + src/utils/amCheckFreq.js
   (`amFreqOf` `periodKey` `techPendingAt` `isLastDayOfPeriod` `techAlertSplit`) · ด่าน pmDailyScanParity เทียบผล */
const AM_FREQS = ['shift', 'daily', 'weekly', 'monthly'];
export const amFreqOf = (cp) => (AM_FREQS.includes(cp?.am_check_freq) ? cp.am_check_freq : 'shift');
const pad2 = (n) => String(n).padStart(2, '0');
export function weekStartOf(workDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(workDate || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}
export function periodKey(freq, workDate, shift) {
  if (!workDate) return null;
  if (freq === 'daily') return workDate;
  if (freq === 'weekly') return weekStartOf(workDate);
  if (freq === 'monthly') return String(workDate).slice(0, 7);
  return `${workDate}|${shift || ''}`;
}
export function lookbackStart(workDate) {
  const w = weekStartOf(workDate);
  const mo = workDate ? `${String(workDate).slice(0, 7)}-01` : null;
  if (!w || !mo) return null;
  return w < mo ? w : mo;
}
const isTechCp = (cp) => cp?.am_checker === 'tech';
export function techPendingAt(techCps = [], slot = null, techDoneByCp = null) {
  if (!slot?.workDate) return null;
  const active = (techCps || []).filter(c => isTechCp(c) && (!c.am_checker_since || String(c.am_checker_since) <= slot.workDate));
  if (!active.length) return [];
  if (!techDoneByCp) return null;
  return active.filter(cp => {
    const f = amFreqOf(cp);
    const cur = periodKey(f, slot.workDate, slot.shift);
    return !(techDoneByCp.get(cp.id) || []).some(s => periodKey(f, s.workDate, s.shift) === cur);
  });
}
export function isLastDayOfPeriod(freq, workDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(workDate || ''));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (freq === 'weekly') return d.getUTCDay() === 0;
  if (freq === 'monthly') { const n = new Date(d); n.setUTCDate(n.getUTCDate() + 1); return n.getUTCMonth() !== d.getUTCMonth(); }
  return true;
}
export function techAlertSplit(techCps = [], slot = null, techDoneByCp = null) {
  const pend = techPendingAt(techCps, slot, techDoneByCp);
  if (pend == null) return null;
  const inShift = [], endOfPeriod = [];
  for (const cp of pend) {
    const f = amFreqOf(cp);
    if (f === 'shift' || f === 'daily') inShift.push(cp);
    else if (isLastDayOfPeriod(f, slot.workDate)) endOfPeriod.push(cp);
  }
  return { inShift, endOfPeriod };
}
/** เวลา (ISO) → ช่อง AM ตามเวลาไทย (สำเนา `amSlotOf` · src/lib/amMonthly.js) */
export function amSlotOf(ts) {
  const ms = Date.parse(ts);
  if (!Number.isFinite(ms)) return null;
  const t = new Date(ms + 7 * 3600000);
  const h = t.getUTCHours();
  const shift = h >= 8 && h < 20 ? 'day' : 'night';
  if (h < 8) t.setUTCDate(t.getUTCDate() - 1);
  return { workDate: `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`, shift };
}
