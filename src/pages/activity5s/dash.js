/* ══ ♻️ 5S Dashboard — สูตรทั้งหมดของจอ (ยกจาก Core `fiveSDash.ts` + `summarize5s` 27/11 · loop smf01) ══
   ไฟล์ข้อมูลล้วน (ไม่มี React / ไม่ยิง DB) · หน้า `Dashboard.jsx` โหลดแถวแล้วส่งเข้าที่นี่
   · เดือนของใบตรวจ = เวลาไทย (Asia/Bangkok) ไม่ใช่ UTC
   · ไม่มีใบในเดือนนั้น = `audits: 0` + `percent: null` (จอเขียน "-" ห้ามโชว์ 0)
   · ฟังก์ชันที่ต้องรู้ "วันนี้" รับ `today` เป็นพารามิเตอร์ (เทสตรึงค่าได้ · ด่านนาฬิกา +400 วัน) */
import { AUDITOR_ROLES, S_GROUPS } from './labels.js';

const bkk = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', month: 'numeric', day: 'numeric' });

/** เดือน (1–12) ของเวลา ISO ตามเวลาไทย · อ่านไม่ออก = 0 */
export function monthOf(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 0;
  return Number(bkk.formatToParts(d).find(p => p.type === 'month')?.value) || 0;
}

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const avg = (xs) => (xs.length ? xs.reduce((s, n) => s + n, 0) / xs.length : null);
const round = (n, d) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);

/** เกณฑ์ผ่านของปี (act02_setting) · ลำดับ: รายที่ (`:factory`/`:office`) → รายปี → ค่ากลาง → pass_percent → 80 */
export function passOf(settings, year) {
  const m = new Map((settings || []).map(r => [String(r.setting_key), num(r.setting_value)]));
  const base = m.get(`pass_percent:${year}`) || m.get('pass_percent') || 80;
  const self = m.get(`pass_self:${year}`) || m.get('pass_self') || base;
  const committee = m.get(`pass_committee:${year}`) || m.get('pass_committee') || base;
  const place = (p) => ({ self: m.get(`pass_self:${year}:${p}`) || self, committee: m.get(`pass_committee:${year}:${p}`) || committee });
  return { self, committee, factory: place('factory'), office: place('office') };
}

/* ⚙️ ตั้งค่ารายปี (27/12): เกณฑ์ 4 ค่าต่อปี · คีย์ใน act02_setting = `pass_<self|committee>:<ปี>:<factory|office>` (ชุดเดียวกับ passOf) */
export const PASS_FIELDS = [
  { key: 'self:factory', label: 'Self โรงงาน' }, { key: 'self:office', label: 'Self สำนักงาน' },
  { key: 'committee:factory', label: 'Committee โรงงาน' }, { key: 'committee:office', label: 'Committee สำนักงาน' },
];
export const passKey = (field, year) => { const [kind, place] = field.split(':'); return `pass_${kind}:${year}:${place}`; };
/** แถวต่อปีของเกณฑ์ที่ตั้งไว้ (ปีที่ยังไม่ตั้งรายที่ = ไม่มีช่องนั้น ไม่เดาค่า) */
export function passRows(settings) {
  const by = new Map();
  for (const r of settings || []) {
    const m = /^pass_(self|committee):(\d{4}):(factory|office)$/.exec(r.setting_key);
    if (!m) continue;
    const y = Number(m[2]);
    if (!by.has(y)) by.set(y, { year: y });
    by.get(y)[`${m[1]}:${m[3]}`] = num(r.setting_value);
  }
  return [...by.values()].sort((a, b) => b.year - a.year);
}

/** เส้นเป้าบนกราฟ: เลือกที่แล้ว = เส้นของที่นั้น · ทั้งหมดและ 2 ที่เท่ากัน = เส้นเดียว · ต่างกัน = 2 เส้น */
export function marksOf(pass, kind, areaType) {
  const f = pass.factory[kind];
  const o = pass.office[kind];
  if (areaType === 'factory') return [{ place: 'factory', value: f }];
  if (areaType === 'office') return [{ place: 'office', value: o }];
  return f === o ? [{ value: f }] : [{ place: 'factory', value: f }, { place: 'office', value: o }];
}

/** 12 เดือน: ค่าเฉลี่ย percent_score ของใบในเดือนนั้น */
export function monthly(audits) {
  const buckets = Array.from({ length: 12 }, () => []);
  for (const a of audits) {
    const m = monthOf(a.audited_at);
    if (m >= 1 && m <= 12) buckets[m - 1].push(num(a.percent_score));
  }
  return buckets.map((xs, i) => ({ month: i + 1, percent: round(avg(xs), 2), audits: xs.length }));
}

/** ภาพรวม: ใบที่ผ่านตัวกรอง → ค่าเฉลี่ยราย ส (จากวิว act02_audit_group) + รายเดือนแยก Self / Committee */
export function summarize({ areas, audits, groups, areaType = '', areaId = '', type = '' }) {
  const allowed = new Set(areas.filter(a => (!areaType || a.area_type === areaType) && (!areaId || a.act_area === areaId)).map(a => a.act_area));
  const done = audits.filter(a => a.status === 'COMPLETED' && allowed.has(a.act_area));
  const picked = type ? done.filter(a => a.audit_type === type) : done;
  const ids = new Set(picked.map(a => a.act_audit));
  const byGroup = new Map();
  for (const g of groups) {
    if (!ids.has(g.act_audit)) continue;
    const list = byGroup.get(g.s_group) || [];
    list.push(num(g.percent));
    byGroup.set(g.s_group, list);
  }
  return {
    count: picked.length,
    groups: S_GROUPS.map(g => ({ group: g, percent: round(avg(byGroup.get(g) || []), 1) })),
    self: monthly(done.filter(a => a.audit_type === 'SELF')),
    committee: monthly(done.filter(a => a.audit_type === 'COMMITTEE')),
  };
}

/** อันดับพื้นที่ (สะสม ม.ค. → เดือน upTo) แยกโรงงาน / สำนักงาน · เรียงค่าเฉลี่ยมาก → น้อย */
export function ranking({ areas, audits, groups, upTo = 12 }) {
  const inRange = audits.filter(a => a.status === 'COMPLETED' && monthOf(a.audited_at) >= 1 && monthOf(a.audited_at) <= upTo);
  const byAudit = new Map();
  for (const g of groups) {
    if (!byAudit.has(g.act_audit)) byAudit.set(g.act_audit, new Map());
    byAudit.get(g.act_audit).set(g.s_group, num(g.percent));
  }
  const byArea = new Map();
  for (const a of inRange) {
    const list = byArea.get(a.act_area) || [];
    list.push(byAudit.get(a.act_audit) || new Map());
    byArea.set(a.act_area, list);
  }
  const out = {};
  for (const kind of ['factory', 'office']) {
    const rows = areas
      .filter(a => a.area_type === kind && byArea.has(a.act_area))
      .map(a => {
        const list = byArea.get(a.act_area);
        const values = S_GROUPS.map(g => round(avg(list.map(m => m.get(g)).filter(v => v != null)), 1));
        return { id: a.act_area, code: a.area_code, name: a.act_area_name, groups: values, average: round(avg(values.filter(v => v != null)), 1), audits: list.length };
      })
      .sort((x, y) => (y.average ?? -1) - (x.average ?? -1) || String(x.code).localeCompare(String(y.code)));
    out[kind] = rows;
  }
  return out;
}

/** ผู้ตรวจ (บทบาท auditor ที่มีทีม · ปีนั้น · Active) เทียบแผนของทีม กับใบ Committee ที่ชื่ออยู่ใน auditors */
export function auditorStats({ team, plans, audits, passTarget }) {
  const committee = audits.filter(a => a.status === 'COMPLETED' && a.audit_type === 'COMMITTEE');
  const seen = new Set();
  const people = team.filter(m => AUDITOR_ROLES.includes(m.role) && m.team && m.status === 'Active' && !seen.has(m.employee_code) && seen.add(m.employee_code));
  const rows = people.map(m => {
    const mine = committee.filter(a => (a.auditors || []).includes(m.employee_code));
    const planned = plans.filter(p => p.team === m.team).length;
    const actual = mine.length;
    const percent = planned > 0 ? Math.round((actual / planned) * 100) : actual > 0 ? 100 : 0;
    return {
      code: m.employee_code, name: m.employee_name || '', team: m.team, planned, actual, percent,
      avgScore: round(avg(mine.map(a => num(a.percent_score))), 2),
      audits: mine.slice().sort((x, y) => String(y.audited_at).localeCompare(String(x.audited_at))),
    };
  }).sort((a, b) => a.team.localeCompare(b.team) || a.code.localeCompare(b.code));
  const passed = rows.filter(r => r.percent >= passTarget).length;
  return {
    rows,
    total: rows.length,
    planned: rows.reduce((s, r) => s + r.planned, 0),
    actual: rows.reduce((s, r) => s + r.actual, 0),
    avgParticipation: rows.length ? Math.round(rows.reduce((s, r) => s + r.percent, 0) / rows.length) : null,
    passed,
    teams: [...new Set(rows.map(r => r.team))].sort((a, b) => a.localeCompare(b)),   // ทีม A–I
  };
}

/** สถานะผู้ตรวจ (ตัวกรอง + ป้าย) */
export function auditorState(r, passTarget) {
  if (r.percent >= 100) return 'complete';
  if (r.percent >= passTarget) return 'pass';
  return r.percent > 0 ? 'below' : 'none';
}

/* แผนงาน: สูตรย้ายไปของกลาง `src/utils/planTasks.js` (28/11 · ใช้ทุกกิจกรรม) — export ต่อให้ที่เดิมใช้ได้ */
export { planStatus, derive, taskTree } from '../../utils/planTasks.js';

/** กลุ่มในแท็บทีม (กติกาเดิมของ Core): ทีมมาตรฐาน / วิชาการ / ประชาสัมพันธ์ / ตรวจประเมิน (auditor + owner) / คณะกรรมการ (ที่เหลือ) */
export function teamBucket(role) {
  if (['standard', 'academic', 'pr'].includes(role)) return role;
  if ([...AUDITOR_ROLES, 'owner'].includes(role)) return 'audit';
  return 'board';
}

/* ══ ✏️ Edit Data — ใบตรวจ (29/11 · ยกกติกาเว็บเดิม) ══
   เลขที่ = S|C-รหัสพื้นที่-ววดดปป-ลำดับ (ค.ศ. 2 หลัก · ลำดับต่อจากเลขสูงสุดของวันนั้น ห้าม count()+1)
   คะแนนรวม = Σ คะแนน / Σ คะแนนเต็ม × 100 (ทศนิยม 2) · ผ่าน = % ≥ เกณฑ์ของประเภท (pass_self / pass_committee ของปี/ที่) */
export function auditPrefix(type, areaCode, isoDate) {
  const d = String(isoDate).slice(0, 10).split('-');
  return `${type === 'COMMITTEE' ? 'C' : 'S'}-${areaCode}-${d[2]}${d[1]}${d[0].slice(2)}-`;
}
export function nextAuditNo(prefix, existing) {
  const nums = (existing || []).filter(n => String(n).startsWith(prefix)).map(n => Number(String(n).slice(prefix.length)) || 0);
  return `${prefix}${String(Math.max(0, ...nums) + 1).padStart(2, '0')}`;
}
/** @param {{ act_checklist:string, score_max:number }[]} items  @param {Record<string,number>} scores */
export function scoreSummary(items, scores, passPct) {
  const max = items.reduce((s, i) => s + Number(i.score_max || 5), 0);
  const done = items.filter(i => scores[i.act_checklist] != null).length;
  const total = items.reduce((s, i) => s + (Number(scores[i.act_checklist]) || 0), 0);
  const percent = max ? Math.round((total / max) * 10000) / 100 : 0;
  return { total, max, done, count: items.length, percent, result: done === items.length && items.length ? (percent >= passPct ? 'PASS' : 'NEED_IMPROVE') : null };
}

/* ══ 🛠 Issue ติดตามแก้ไข (05/12 · คำสั่ง user) ══
   กำหนดเสร็จ = "วันก่อนสัปดาห์ที่ตรวจรอบถัดไป" ตามแผนตรวจ (act02_audit_plan: ปี · เดือน · สัปดาห์ที่ 1–4)
   สัปดาห์ที่ n ของเดือน = เริ่มวันที่ 1 + 7(n−1) (1 · 8 · 15 · 22) · รอบถัดไป = แผนของพื้นที่นั้นที่เริ่ม "หลัง" วันที่ตรวจ
   ไม่มีแผนถัดไป = null (จอเขียนว่า "ยังไม่มีแผนตรวจครั้งถัดไป" — ห้ามเดาวัน) · คิดด้วย UTC ล้วน (สตริงวันที่ ไม่พึ่ง timezone เครื่อง) */
const pad2 = (n) => String(n).padStart(2, '0');
export function planWeekStart(year, month, week) {
  const w = Math.min(4, Math.max(1, Number(week) || 1));
  return `${year}-${pad2(month)}-${pad2(1 + 7 * (w - 1))}`;
}
/** @param {{ year:number, month:number, week:number, act_area:string }[]} plans  @param {string} fromDate YYYY-MM-DD (วันที่ตรวจ) */
/* 05/12 รอบ 2: แผนมีช่วงวันที่จริง (start_date–end_date) — ไม่มี (แถวก่อน migration) = ถอยไปคิดจากเดือน/สัปดาห์ (สัปดาห์ละ 7 วัน) */
export const planStart = (p) => (p?.start_date ? String(p.start_date).slice(0, 10) : p?.year && p?.month ? planWeekStart(p.year, p.month, p.week) : null);
export function planEnd(p) {
  if (p?.end_date) return String(p.end_date).slice(0, 10);
  const s = planStart(p);
  if (!s) return null;
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 6);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}
export function nextPlanOf(plans, area, fromDate) {
  const from = String(fromDate || '').slice(0, 10);
  const next = (plans || []).filter(p => p.act_area === area && planStart(p))
    .map(p => ({ ...p, start: planStart(p) }))
    .filter(p => p.start > from)
    .sort((a, b) => a.start.localeCompare(b.start));
  return next[0] || null;
}
export function dueByNextPlan(plans, area, fromDate) {
  const p = nextPlanOf(plans, area, fromDate);
  if (!p) return null;
  const d = new Date(`${p.start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}
/* สถานะที่จอโชว์ — OVERDUE ไม่เก็บในฐาน (ไม่มีงานตั้งเวลา) คิดสดจาก due_date: ยังไม่ส่งผลแก้ + เลยกำหนด */
export const ISSUE_STATE = {
  OPEN: { label: 'รอแก้ไข', tone: 'amber' },
  OVERDUE: { label: 'เกินกำหนด', tone: 'red' },
  WAIT_VERIFY: { label: 'รอยืนยัน', tone: 'blue' },
  ON_PLAN: { label: 'กำลังแก้', tone: 'amber' },
  CLOSED: { label: 'ปิดแล้ว', tone: 'green' },
};
/** @param {string} today YYYY-MM-DD (ส่งเข้ามา — เทสตรึงค่าได้) */
export function issueState(iss, today) {
  const st = iss?.status || 'OPEN';
  if ((st === 'OPEN' || st === 'ON_PLAN' || st === 'OVERDUE') && iss?.due_date && String(iss.due_date) < String(today)) return 'OVERDUE';
  return st === 'OVERDUE' ? 'OPEN' : st;
}

/* ══ 📅 ช่วงวันที่ตรวจตามแผน (05/12 รอบ 2 · คำสั่ง user) ══
   · Committee = วันที่ตรวจต้องอยู่ในช่วง start–end ของแผนพื้นที่นั้น (ทีมต้องตรงแผน)
   · Self = ต้องเสร็จ "ก่อนวันเริ่มรอบ" ⇒ วันที่ตรงกับช่วงตรวจ Committee ของพื้นที่นั้น = ช้าไปแล้ว (นอกช่วง = ทำได้ · ผูกกับรอบถัดไป)
   · คืน { ok, plan, msg, ranges } — msg = ภาษาไทยให้จอแปล · ranges = ช่วงของพื้นที่นั้นทั้งปี (บอกช่วงที่ถูกต้อง) */
const fmtDM = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '-');
export const planRangeText = (p) => `${fmtDM(planStart(p))}–${fmtDM(planEnd(p))}`;
/** @param {{ type:'SELF'|'COMMITTEE', plans:any[], area:string, team?:string, day:string }} a */
export function auditWindow({ type, plans, area, team, day }) {
  const d = String(day || '').slice(0, 10);
  const mine = (plans || []).filter(p => p.act_area === area && planStart(p)).sort((a, b) => planStart(a).localeCompare(planStart(b)));
  const ranges = mine.map(p => `${p.round ? `R${p.round} ` : ''}${planRangeText(p)}${p.team ? ` (${p.team})` : ''}`).join(' · ');
  const inside = mine.filter(p => planStart(p) <= d && d <= planEnd(p));
  if (type === 'COMMITTEE') {
    if (!mine.length) return { ok: false, plan: null, ranges, msg: 'พื้นที่นี้ยังไม่มีแผนตรวจ Committee ปีนี้' };
    if (!inside.length) return { ok: false, plan: null, ranges, msg: 'วันที่ตรวจไม่อยู่ในช่วงแผนตรวจ' };
    const p = inside.find(x => !team || x.team === team) || inside[0];
    if (team && p.team && p.team !== team) return { ok: false, plan: p, ranges, msg: `แผนช่วงนี้เป็นของทีม ${p.team}` };
    return { ok: true, plan: p, ranges, msg: '' };
  }
  if (inside.length) return { ok: false, plan: inside[0], ranges, msg: `Self ต้องตรวจก่อนวันเริ่มรอบ (${fmtDM(planStart(inside[0]))})` };
  return { ok: true, plan: nextPlanOf(mine, area, d), ranges, msg: '' };
}
/** 'YYYY-MM-DD' → สัปดาห์ที่ 1–4 ของเดือน (วันที่ 1–7 = 1 · 22 ขึ้นไป = 4) — ตรงกับ trigger act02_audit_plan_dates */
export const weekOfDate = (s) => Math.min(4, Math.floor((Number(String(s).slice(8, 10)) - 1) / 7) + 1);
/** เลื่อนสตริงวันที่ไป n ปี (29 ก.พ. → 28 ก.พ.) */
export function shiftYear(s, n) {
  const y = Number(String(s).slice(0, 4)) + n;
  const m = String(s).slice(5, 7);
  let dd = Number(String(s).slice(8, 10));
  const last = new Date(Date.UTC(y, Number(m), 0)).getUTCDate();
  if (dd > last) dd = last;
  return `${y}-${m}-${pad2(dd)}`;
}

/* ══ 📊 Dashboard → สถานะติดตาม (05/12 · user "dashboard แสดงสถานะที่ทำมาด้วย") ══
   ต่อรอบตามแผน: พื้นที่ที่วางแผน · Committee ตรวจแล้ว (ใบผูกแผน หรือ ใบของพื้นที่นั้นที่วันที่อยู่ในช่วง) ·
   Self ก่อนรอบ (ใบ Self ของพื้นที่ หลังรอบก่อนจบ ถึงก่อนวันเริ่มรอบนี้) · สถานะรอบ = ยังไม่ถึง / กำลังตรวจ / ผ่านช่วงแล้ว
   @param {{ plans:any[], audits:any[], today:string }} a */
export function roundStats({ plans, audits, today }) {
  const done = (audits || []).filter(a => a.status === 'COMPLETED');
  const dayOf = (a) => String(a.audited_at || '').slice(0, 10);   // UTC ISO → วันที่ (ช่วงเวลาทำงานไทยกลางวัน ไม่ข้ามวัน)
  const byArea = new Map();
  for (const p of plans || []) { if (planStart(p)) { if (!byArea.has(p.act_area)) byArea.set(p.act_area, []); byArea.get(p.act_area).push(p); } }
  for (const l of byArea.values()) l.sort((a, b) => planStart(a).localeCompare(planStart(b)));
  const rounds = new Map();
  for (const [area, list] of byArea) {
    list.forEach((p, i) => {
      const st = planStart(p);
      const en = planEnd(p);
      const prevEnd = i > 0 ? planEnd(list[i - 1]) : `${st.slice(0, 4)}-01-01`;
      const com = done.some(a => a.audit_type === 'COMMITTEE' && (a.act_audit_plan === p.act_audit_plan || (a.act_area === area && st <= dayOf(a) && dayOf(a) <= en)));
      const self = done.some(a => a.audit_type === 'SELF' && a.act_area === area && (i === 0 ? dayOf(a) >= prevEnd : dayOf(a) > prevEnd) && dayOf(a) < st);
      const k = Number(p.round) || 0;
      if (!rounds.has(k)) rounds.set(k, { round: k, start: st, end: en, planned: 0, committee: 0, self: 0, lateCommittee: 0 });
      const r = rounds.get(k);
      r.planned += 1; if (com) r.committee += 1; if (self) r.self += 1;
      if (!com && en < today) r.lateCommittee += 1;
      if (st < r.start) r.start = st;
      if (en > r.end) r.end = en;
    });
  }
  return [...rounds.values()].sort((a, b) => a.round - b.round)
    .map(r => ({ ...r, state: today < r.start ? 'upcoming' : today <= r.end ? 'running' : 'past' }));
}

/* ══ 📑 สรุปผลการตรวจประเมินพื้นที่ 5ส โดยคณะกรรมการ (08/12 · คำสั่ง user · ฟอร์ม Excel ตามไฟล์ตัวอย่างปี 2568) ══
   แถว = พื้นที่ (แยก สำนักงาน / โรงงาน) · คอลัมน์ = ครั้งที่ตรวจตามแผน (`act02_audit_plan.round`) · ค่า = % ของใบ Committee ที่ "เสร็จ" ในรอบนั้น
   · ใบ Committee ผูกแผนรอบนั้นผ่าน `act_audit_plan` · หลายใบในรอบเดียว = เฉลี่ย · ไม่มีใบ = null (ไฟล์เว้นว่าง ห้ามใส่ 0)
   · ใบที่ไม่ผูกแผน (ประวัติที่นำเข้า) ไม่รู้ว่าเป็นครั้งที่เท่าไร ⇒ ไม่เดา นับไว้ใน `unlinked` ให้ไฟล์เขียนบอก
   · เฉลี่ยรายพื้นที่ = เฉลี่ยครั้งที่มีค่า · ป้ายเดือนของครั้ง = เดือนที่พบบ่อยสุดของวันเริ่มแผนรอบนั้น */
export function committeeSummary({ areas = [], team = [], plans = [], audits = [] }) {
  const planById = new Map(plans.map(p => [p.act_audit_plan, p]));
  const roundNos = [...new Set(plans.map(p => Number(p.round)).filter(n => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
  const rounds = roundNos.map(no => {
    const cnt = new Map();
    for (const p of plans) {
      if (Number(p.round) !== no) continue;
      const s = planStart(p);
      const m = s ? Number(s.slice(5, 7)) : Number(p.month) || 0;
      if (m) cnt.set(m, (cnt.get(m) || 0) + 1);
    }
    const month = [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] || null;
    return { round: no, month };
  });
  const cell = new Map();   // `${area}|${round}` → [percent]
  let unlinked = 0;
  for (const a of audits) {
    if (a.status !== 'COMPLETED' || a.audit_type !== 'COMMITTEE') continue;
    const p = a.act_audit_plan ? planById.get(a.act_audit_plan) : null;
    const no = p ? Number(p.round) : NaN;
    if (!Number.isFinite(no) || !roundNos.includes(no)) { unlinked += 1; continue; }
    const k = `${a.act_area}|${no}`;
    if (!cell.has(k)) cell.set(k, []);
    cell.get(k).push(num(a.percent_score));
  }
  const owners = new Map();
  for (const m of team) if (m.role === 'owner' && m.status === 'Active' && m.act_area && !owners.has(m.act_area)) owners.set(m.act_area, m.employee_name || m.employee_code || '');
  const build = (kind) => areas
    .filter(a => a.area_type === kind && (a.status !== 'Inactive' || roundNos.some(no => cell.has(`${a.act_area}|${no}`))))
    .sort((x, y) => String(x.area_code).localeCompare(String(y.area_code), 'th', { numeric: true }))
    .map(a => {
      const scores = roundNos.map(no => round(avg(cell.get(`${a.act_area}|${no}`) || []), 2));
      return { id: a.act_area, code: a.area_code, name: a.act_area_name, owner: owners.get(a.act_area) || '', scores, average: round(avg(scores.filter(v => v != null)), 2) };
    });
  return { rounds, office: build('office'), factory: build('factory'), unlinked };
}

/** ผู้ลงนามหัวกระดาษ = หัวหน้าทีม/รองหัวหน้าทีม ของ "ทีมตรวจประเมิน" ปีนั้น (สูงสุด 2 คน · หัวหน้าก่อน) */
export function committeeSigners(team = []) {
  const seen = new Set();
  const rank = { chairman: 0, vice: 1 };
  return team
    .filter(m => m.unit === 'audit' && (m.role === 'chairman' || m.role === 'vice') && m.status === 'Active' && m.employee_code)
    .sort((a, b) => rank[a.role] - rank[b.role] || String(a.employee_code).localeCompare(String(b.employee_code)))
    .filter(m => (seen.has(m.employee_code) ? false : seen.add(m.employee_code)))
    .slice(0, 2)
    .map(m => ({ code: m.employee_code, name: m.employee_name || '', title: m.role === 'chairman' ? 'หัวหน้าทีมตรวจประเมิน' : 'รองหัวหน้าทีมตรวจประเมิน' }));
}
