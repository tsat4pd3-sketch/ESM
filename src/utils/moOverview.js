/* ══ 📊 moOverview — ตัวเลขแท็บ "ภาพรวม" ของ /mtn-repair (2026-12-30 · user "ความีหน้า Dashboard สรุปผล งานซ่อมของแต่ละหน่วยงาน") ══
   · ขั้น / จำนวนวัน / เกิน 30 วัน = `moStepRow()` ตัวเดียวกับตารางรายการ ⇒ เลขที่นี่ = จำนวนแถวที่กดเข้าไปเห็น
   · ค้างอยู่ = ณ ตอนนี้ (ไม่ขึ้นกับช่วงเวลา) · แจ้ง/ปิด = ในช่วงที่เลือก
   · ใบที่ไม่รู้หน่วย / ไม่รู้ขั้น / ไม่รู้วัน ต้องมีที่ลง ห้ามหายเงียบ (ยอดรวม = ผลบวกของทุกแถวเสมอ)
   ฟังก์ชันล้วน (เทส: __tests__/moOverview.test.mjs) */
import { MO_STEP_KEYS, moStepRow } from './moStepTable.js';
import { isMoOpen, isMoVoid } from './mtnStepPerm.js';

export const AGE_MID_DAYS = 8;

/**
 * หน่วยซ่อมที่ต้องมีปุ่ม/แถว เรียงตามที่ user ขอ: ทีมช่างเฉพาะทาง (JIG · DIE · MTN) แล้วช่างประจำไลน์ของฝ่ายผลิต (PD3 · PD4)
 * ฝ่ายผลิตอื่นขึ้นเมื่อมีใบจริง · `keep` = ฝ่ายที่กำลังเลือกอยู่ (ห้ามหายจากปุ่ม)
 * @returns {{ value:string, dept:string, sec:string, label:string, title:string, rest?:true }[]}
 */
export function repairUnits(orders, { depts, isLineTeam, codeOf, nameOf, teamOf, secOf, keep = '' }) {
  const rank = (k) => (['JIG', 'DIE', 'MTN'].indexOf(codeOf(k)) + 1) || 9;   // ทีมใหม่ในทะเบียนต่อท้าย
  const out = depts.filter(k => !isLineTeam(k)).sort((a, b) => rank(a) - rank(b))
    .map(k => ({ value: k, dept: k, sec: '', label: codeOf(k) || nameOf(k), title: nameOf(k) }));
  for (const k of depts.filter(isLineTeam)) {
    const mine = orders.filter(o => teamOf(o) === k);
    const [kd, ks] = keep.split('|');
    const secs = [...new Set(['PD3', 'PD4', ...mine.map(secOf), ...(kd === k && ks ? [ks] : [])])].filter(Boolean).sort();
    for (const x of secs) out.push({ value: `${k}|${x}`, dept: k, sec: x, label: x, title: `${nameOf(k)} ${x}` });
    if (mine.some(o => !secOf(o)) || keep === k) out.push({ value: k, dept: k, sec: '', label: codeOf(k) || nameOf(k), title: nameOf(k), rest: true });
  }
  return out;
}

const blank = (u) => ({ ...u, steps: Object.fromEntries(MO_STEP_KEYS.map(k => [k, 0])), noStep: 0, open: 0, fresh: 0, mid: 0, bad: 0, noDays: 0, oldest: null, reported: 0, closed: 0 });

/**
 * @param {{ units:ReturnType<typeof repairUnits>, open:any[], reported:any[]|null, closed:any[]|null, teamOf, secOf, now:number }} p
 *   `reported`/`closed` = null เมื่อโหลดไม่ได้ ⇒ ช่องนั้นเป็น null ทุกแถว (ห้ามเป็น 0)
 * @returns {{ rows:any[], total:any }}  แถว `value:''` = ใบที่ไม่รู้หน่วยซ่อม (มีเมื่อมีใบจริง)
 */
export function summarizeMo({ units, open, reported, closed, teamOf, secOf, now }) {
  const rows = units.map(blank), lost = blank({ value: '', dept: '', sec: '', label: 'ไม่ระบุหน่วย', title: 'ไม่ระบุหน่วย' });
  const by = new Map(rows.map(r => [r.value, r]));
  const total = blank({ value: null, label: 'รวม' });
  const rowOf = (o) => { const t = teamOf(o); return by.get(`${t}|${secOf(o)}`) || by.get(t) || lost; };
  const put = (o, f) => { f(rowOf(o)); f(total); };
  for (const o of open.filter(isMoOpen)) {
    const s = moStepRow(o, { now });
    put(o, (r) => {
      r.open += 1;
      if (s.at < 0) r.noStep += 1; else r.steps[MO_STEP_KEYS[s.at]] += 1;
      if (s.days == null) r.noDays += 1;
      else {
        r[s.bad ? 'bad' : s.days >= AGE_MID_DAYS ? 'mid' : 'fresh'] += 1;
        if (r.oldest == null || s.days > r.oldest) r.oldest = s.days;
      }
    });
  }
  for (const o of reported || []) if (!isMoVoid(o)) put(o, (r) => { r.reported += 1; });
  for (const o of closed || []) put(o, (r) => { r.closed += 1; });
  for (const r of [...rows, lost, total]) { if (closed == null) r.closed = null; if (reported == null) r.reported = null; }
  if (lost.open || lost.reported || lost.closed) rows.push(lost);
  return { rows, total };
}
