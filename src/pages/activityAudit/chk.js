/* ══ ✅ ตรวจประเมินกลาง — ตรรกะล้วน (มีเทส `__tests__/chk.test.mjs`) ══
   กฎชุดเดียวกับฟังก์ชันในฐาน (`chk_save_audit`) — จอใช้ปิดปุ่ม/บอกเหตุผลก่อนส่ง ด่านจริงอยู่ในฐาน */

import { addDays, isoWeek, weekMonday } from '../../utils/timeRange.js';

export const NO_RIGHTS = { code: null, manage: false, audit: false, owner_areas: [] };

export const ISSUE_STATE = {
  OPEN:        { label: 'รอแก้ไข',   tone: 'warn' },
  OVERDUE:     { label: 'เกินกำหนด', tone: 'bad' },
  WAIT_VERIFY: { label: 'รอยืนยัน',   tone: 'info' },
  CLOSED:      { label: 'ปิดแล้ว',    tone: 'good' },
};
/** "เกินกำหนด" คิดสดจากกำหนดเสร็จ ไม่เก็บในฐาน */
export const issueState = (i, today) => (i.status === 'OPEN' && String(i.due_date) < String(today) ? 'OVERDUE' : i.status);

/** ข้อที่ต้องตรวจในใบ จัดกลุ่มตามหัวข้อย่อย
 *  ใบใหม่ = ข้อที่เปิดอยู่ของหัวข้อที่เลือก · แก้ใบเดิม = ข้อเดิมของใบ (ข้อความเดิม) + ข้อที่เปิดอยู่ของหัวข้อที่เพิ่งเลือกเพิ่ม
 * @param {{ topics: any[], items: any[], picked: string[], old?: { topics: string[], scores: any[] } | null }} p */
export function itemsToCheck({ topics, items, picked, old = null }) {
  const was = new Map((old?.scores || []).map(s => [s.chk_item, s]));
  return topics.filter(t => picked.includes(t.chk_topic)).sort((a, b) => a.topic_no - b.topic_no).map(t => {
    const inOld = !!old?.topics.includes(t.chk_topic);
    const list = items.filter(i => i.chk_topic === t.chk_topic && (inOld ? was.has(i.chk_item) : i.is_open))
      .map(i => { const s = was.get(i.chk_item); return s ? { ...i, item_no: s.item_no, item_name: s.item_name, score_max: s.score_max } : i; })
      .sort((a, b) => a.item_no - b.item_no);
    return { topic: t, items: list };
  });
}

/** สรุปใบที่กำลังกรอก */
export function auditSummary(groups, scores, cfg) {
  const items = groups.flatMap(g => g.items);
  const done = items.filter(i => scores[i.chk_item]);
  const max = items.reduce((s, i) => s + i.score_max, 0);
  const got = done.reduce((s, i) => s + scores[i.chk_item], 0);
  const percent = max ? Math.round((got / max) * 10000) / 100 : 0;
  const complete = items.length > 0 && done.length === items.length;
  return { count: items.length, done: done.length, max, got, percent, low: done.filter(i => scores[i.chk_item] <= cfg.issue_score),
    todo: items.filter(i => !scores[i.chk_item]), pass: complete ? percent >= Number(cfg.pass_percent) : null };
}

/* ── 📅 แผนรายสัปดาห์ (จันทร์ถึงอาทิตย์) ── */
/** ทุกสัปดาห์ที่มีวันอยู่ในปีนั้น → [{ no: เลขสัปดาห์ ISO, start, end }] (สัปดาห์คาบเกี่ยวปีใหม่อยู่ในทั้ง 2 ปี) */
export function yearWeeks(year) {
  const out = [];
  for (let d = weekMonday(`${year}-01-01`); d <= `${year}-12-31`; d = addDays(d, 7)) out.push({ no: isoWeek(d).week, start: d, end: addDays(d, 6) });
  /* เลขสัปดาห์ใช้จับคู่ใน Excel ต้องไม่ซ้ำในปีเดียวกัน: สัปดาห์คาบปีที่เลขชนกับอีกปลาย = 53 (หรือ 54) */
  if (out[0].no === 52) out[0].no = 53;
  if (out[out.length - 1].no === 1) out[out.length - 1].no = Math.max(...out.map(w => w.no)) + 1;
  return out;
}
/** วนหัวข้อตามลำดับที่เลือก ใส่สัปดาห์ from ถึง to */
export const rotateWeeks = (weeks, picked, from, to) => (picked.length ? weeks.filter(w => w.start >= from && w.start <= to).map((w, i) => ({ week_start: w.start, chk_topic: picked[i % picked.length] })) : []);

const monthOf = (d) => Number(String(d).slice(5, 7));
/** แถวแท็บตรวจตามพื้นที่: พื้นที่ที่ยังไม่ตรวจ (ของเดือน/หัวข้อที่เลือก) ขึ้นก่อน แล้วตามด้วยใบตรวจ */
export function areaRows({ areas, audits, month, week = null, topic = '' }) {
  const hit = audits.filter(a => (week ? a.audited_on >= week.start && a.audited_on <= week.end : !month || monthOf(a.audited_on) === month) && (!topic || a.topics.includes(topic)));
  const seen = new Set(hit.map(a => a.act_area));
  const todo = areas.filter(a => a.status !== 'Inactive' && !seen.has(a.act_area)).map(a => ({ key: `todo-${a.act_area}`, act_area: a.act_area, todo: true }));
  return [...todo, ...hit.map(a => ({ ...a, key: a.chk_audit })).sort((a, b) => String(b.audited_on).localeCompare(String(a.audited_on)) || String(b.audit_no).localeCompare(String(a.audit_no)))];
}

/* % รวมหลายใบ = คะแนนรวม ÷ คะแนนเต็มรวม (ใบที่ข้อมากกว่ามีน้ำหนักมากกว่า ไม่เฉลี่ย % ของใบ) · ไม่มีใบ = null ห้ามเป็น 0 */
const pct = (rows, got, max) => { const m = rows.reduce((s, r) => s + Number(r[max]), 0); return m ? Math.round((rows.reduce((s, r) => s + Number(r[got]), 0) / m) * 10000) / 100 : null; };
export const monthPercents = (parts) => Array.from({ length: 12 }, (_, i) => pct(parts.filter(p => monthOf(p.audited_on) === i + 1), 'score', 'score_max'));
/** รายกลุ่ม (พื้นที่ / หัวข้อย่อย) จากคะแนนรายหัวข้อย่อยของแต่ละใบ (`chk_audit_topic`) */
export function percentBy(parts, keyOf) {
  const g = new Map();
  parts.forEach(p => { const k = keyOf(p); g.set(k, [...(g.get(k) || []), p]); });
  return [...g].map(([key, rows]) => ({ key, name: rows[rows.length - 1].topic_name, audits: new Set(rows.map(r => r.chk_audit)).size, last: rows.map(r => r.audited_on).sort().pop(), percent: pct(rows, 'score', 'score_max') }));
}

/* ── คนกับกิจกรรม ── */
const COMMITTEE = { chairman: 'ประธาน', vice: 'รองประธาน', admin: 'ผู้ประสานงาน', advisor: 'ที่ปรึกษา' };
const SUB = { chairman: 'หัวหน้าทีม', vice: 'รองหัวหน้าทีม', member: 'สมาชิก', auditor: 'ผู้ตรวจ', owner: 'ผู้รับผิดชอบพื้นที่',
  audit_lead: 'หัวหน้าทีมตรวจ', audit_deputy: 'รองหัวหน้าทีมตรวจ', standard: 'ทีมมาตรฐาน', academic: 'ทีมวิชาการ', pr: 'ประชาสัมพันธ์' };
/** ตำแหน่งในทีม (ภาษาไทย — ผู้เรียกแปลเอง) · ไม่มีทีมย่อย = คณะกรรมการ */
export const teamRole = (r) => (r.unit ? SUB[r.role] || COMMITTEE[r.role] : COMMITTEE[r.role] || SUB[r.role]) || r.role;
/** 1 คน = 1 แถว: กิจกรรมทั้งหมดที่อยู่ + ตำแหน่ง (เรียงคนที่อยู่หลายกิจกรรมก่อน) */
export function peopleRows(team, order) {
  const g = new Map();
  team.forEach(r => {
    const p = g.get(r.employee_code) || { code: r.employee_code, name: '', acts: new Map() };
    p.name = p.name || r.employee_name || '';
    const roles = p.acts.get(r.activity) || new Set();
    roles.add(teamRole(r));
    p.acts.set(r.activity, roles);
    g.set(r.employee_code, p);
  });
  const at = (k) => { const i = order.indexOf(k); return i < 0 ? 99 : i; };
  return [...g.values()].map(p => ({ code: p.code, name: p.name, acts: [...p.acts].sort((a, b) => at(a[0]) - at(b[0])).map(([activity, roles]) => ({ activity, roles: [...roles] })) }))
    .sort((a, b) => b.acts.length - a.acts.length || a.code.localeCompare(b.code));
}
