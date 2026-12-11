/* 🦺 BBS รายไลน์ "วันนี้ · กะปัจจุบัน" — ให้แท็บ Safety → BBS ของ /factory-map (2026-12-10 · user เคาะ)
   ไฟล์นี้ pure (ไม่แตะ supabase) ⇒ เทสใน node ได้ · โหลดข้อมูลที่ `src/lib/bbsLineLoad.js`

   กติกาที่ user เคาะ (10/12):
   · ดู **วันนี้** (คอลัมน์วันที่ = วันงาน `getWorkDate()`) · นับ **เฉพาะคนกะปัจจุบัน** (ตารางกะ `resolveAssignedShift`)
   · ✗ (`na` = ไม่ได้ตรวจ/ไม่มาทำงาน) **ไม่นับในตัวหาร** · ตัวหาร = ✓ + ไม่เหมาะสม + m + ยังไม่ตรวจ
   · แดง = มีคน "ไม่เหมาะสม" วันนี้ · เหลือง = ยังมีคนยังไม่ตรวจ · เขียว = ตรวจครบ
   · เทา = ยังไม่มีใบ BBS เดือนนี้ / วันหยุด / ไลน์ไม่เดินวันนี้ (ตัดสินที่ `checkDayState` ของกลาง)
   🔴 คนที่ตารางกะไม่บอกว่าเข้ากะไหน = **ไม่เดา** นับแยก (`noShift`) ให้จอเขียนบอก
   🔴 สัญลักษณ์อ่านจากคีย์ของใบ (`bbsMarks.js` / ใบงาน `bbs_grid`): `ng` = ไม่เหมาะสม · `na` = ไม่ได้ตรวจ */
import { getLineFamilyIds } from './lineHierarchy.js';
import { checkDayState, CHECK_DAY } from './dailyCheckDay.js';

/** สถานะของคน 1 คนวันนี้ จากช่องบนใบ — ไม่มีช่อง = ยังไม่ตรวจ */
export function bbsCellState(mark) {
  if (!mark) return 'wait';
  if (mark === 'na') return 'absent';
  if (mark === 'ng') return 'unsafe';
  return 'checked';
}

/* คนเดียวอยู่หลายใบได้ (ใบไลน์แม่ + ใบไลน์ลูก รายชื่อซ้อนกัน) — รวมแล้วเอาสถานะที่ "รู้มากกว่า" */
const RANK = { wait: 0, absent: 1, checked: 2, unsafe: 3 };
const stronger = (a, b) => (a == null ? b : (RANK[b] > RANK[a] ? b : a));

/**
 * แยกคนกะปัจจุบันของแต่ละใบ BBS
 * @param {object}   p
 * @param {Array<{id,line_name}>}        p.sheets    ใบ BBS เดือนนี้
 * @param {Array<{sheet_id,row_key,mark}>} p.cells   ช่องของ "วันนี้" เท่านั้น
 * @param {Array<{id,line_id}>}          p.employees พนักงาน active
 * @param {Array}                        p.lines     ทะเบียนไลน์ (หาครอบครัวไลน์ — ชุดเดียวกับรายชื่อบนใบ `WfGridSheet`)
 * @param {(emp) => 'day'|'night'|null}  p.shiftOf   กะของคนนี้วันนี้
 * @param {'day'|'night'}                p.shift     กะปัจจุบัน
 * @returns {{ [line_name]: { emps: {[empId]: state}, noShift: string[] } }}
 */
export function bbsPeopleByLine({ sheets = [], cells = [], employees = [], lines = [], shiftOf = () => null, shift }) {
  const cellOf = {};
  for (const c of cells) cellOf[`${c.sheet_id}|${c.row_key}`] = c.mark;
  const byLineId = {};
  for (const e of employees) if (e?.line_id != null) (byLineId[e.line_id] = byLineId[e.line_id] || []).push(e);
  const out = {};
  for (const sh of sheets) {
    if (!sh?.line_name) continue;
    let fam = getLineFamilyIds(lines, sh.line_name);
    if (!fam.size) { const self = lines.find(l => l.name === sh.line_name); fam = new Set(self ? [self.id] : []); }
    const o = out[sh.line_name] || (out[sh.line_name] = { emps: {}, noShift: [] });
    for (const id of fam) for (const e of byLineId[id] || []) {
      const s = shiftOf(e);
      if (s == null) { if (!o.noShift.includes(e.id)) o.noShift.push(e.id); continue; }
      if (s !== shift) continue;
      o.emps[e.id] = stronger(o.emps[e.id], bbsCellState(cellOf[`${sh.id}|${e.id}`]));
    }
  }
  return out;
}

/** รวมหลายใบ (ไลน์แม่ + ลูก บนกรอบเดียว) โดยไม่นับคนซ้ำ */
export function mergeBbsPeople(list) {
  const emps = {}; const noShift = new Set();
  for (const x of list || []) {
    if (!x) continue;
    for (const [id, st] of Object.entries(x.emps || {})) emps[id] = stronger(emps[id], st);
    for (const id of x.noShift || []) noShift.add(id);
  }
  Object.keys(emps).forEach(id => noShift.delete(id));   // คนที่เจอในกะนี้จากอีกใบ = รู้กะแล้ว
  return { emps, noShift: [...noShift] };
}

/**
 * ตัดสินกรอบ 1 กรอบ
 * @param {object|null} people ผล `mergeBbsPeople` · `null` = ไม่มีใบ BBS เดือนนี้
 * @param {object} day `{ isOff, ran }` — `ran` = ไลน์เปิดกะนี้ไหม · `null` = ไม่รู้ (ห้ามถือว่าไม่เดิน)
 * @returns `{ cat, total, checked, unsafe, wait, absent, noShift, dayState }`
 *          cat: `nobbs` (ไม่มีใบ) · `bbsoff` (วันหยุด/ไม่เดิน) · `idle` (ไม่มีคนกะนี้) · `bad` · `ok` · `good`
 */
export function bbsLineState(people, { isOff = false, ran = null } = {}) {
  const n = { checked: 0, unsafe: 0, wait: 0, absent: 0 };
  for (const st of Object.values(people?.emps || {})) n[st] += 1;
  const total = n.checked + n.unsafe + n.wait;
  const noShift = people?.noShift?.length || 0;
  const base = { ...n, total, noShift, dayState: null };
  if (!people) return { ...base, cat: 'nobbs' };
  const dayState = checkDayState({ hasResult: n.checked + n.unsafe + n.absent > 0, isOff, ran });
  if (dayState === CHECK_DAY.off || dayState === CHECK_DAY.no_run) return { ...base, dayState, cat: 'bbsoff' };
  if (n.unsafe) return { ...base, dayState, cat: 'bad' };
  if (n.wait) return { ...base, dayState, cat: 'ok' };
  if (total) return { ...base, dayState, cat: 'good' };
  return { ...base, dayState, cat: 'idle' };
}
