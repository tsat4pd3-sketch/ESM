/* ══ 👥 TPM แท็บแยกตามทีม — โหลดข้อมูล (2026-12-10) ══
   ตัวเลขความน่าเชื่อถือรายอุปกรณ์ (แย่ลง/MTBF/MTTR/PM) มาจาก `lib/maintenanceLevelsData.js` (ชุดเดียวกับ /pm?tab=levels)
   ไฟล์นี้โหลดเฉพาะของที่แท็บทีมต้องเพิ่ม: ใบซ่อม 60 วัน · ใบซ่อมที่ยังไม่ปิด · สถานะเครื่องที่ช่างประกาศ ·
   AM วันนี้ · แท็ก Node-RED · (แท็บ ML) ใบซ่อมทั้งหมด
   🔴 ทุกชุดอ่านไม่ได้ = `null` + ข้อความใน errors (จอเขียนบอก) — ห้ามแปลเป็น 0
   🔴 "AM" = ใบตรวจของทีม AM เท่านั้น (`isAmTeam(checklists.department)`) — inspections มี PM ของช่างปนอยู่ (วัดจริง 10/12: 55 จาก 2,819 ครั้ง/30 วัน) */
import { supabaseDR } from '../supabaseClient';
import { fetchAllRows } from '../utils/fetchAllRows';
import { getWorkDate, addDaysStr } from '../utils/workDate';
import { loadPmTeams, isAmTeam } from '../utils/pmTeams';
import { OPEN_MO_STATUSES } from '../utils/mtnStepPerm';

const errMsg = (e) => (e ? (e.message || String(e)) : null);

/**
 * ดัชนี "จุดตรวจ AM ของเครื่องไหน" — checklists (ทีม AM) → jigs.machine_id
 * @returns {Promise<{ ok:boolean, error?:string, amChecklistIds:Set, jigMachine:Map, amMachines:Set }>}
 */
export async function loadAmIndex() {
  await loadPmTeams().catch(() => {});
  const [clR, jigR] = await Promise.all([
    fetchAllRows(supabaseDR, 'checklists', 'id, equipment_id, department', q => q.order('id')),
    fetchAllRows(supabaseDR, 'jigs', 'id, machine_id', q => q.not('machine_id', 'is', null).order('id')),
  ]);
  if (clR.error || jigR.error) return { ok: false, error: errMsg(clR.error || jigR.error) };
  const jigMachine = new Map((jigR.data || []).map(j => [j.id, j.machine_id]));
  const amChecklistIds = new Set();
  const amMachines = new Set();
  for (const c of clR.data || []) {
    if (!isAmTeam(c.department)) continue;
    amChecklistIds.add(c.id);
    const mid = jigMachine.get(c.equipment_id);
    if (mid) amMachines.add(mid);
  }
  return { ok: true, amChecklistIds, jigMachine, amMachines };
}

/**
 * ผลตรวจ AM ต่อเครื่อง ตั้งแต่ `sinceIso` — Map machine_id → { n, ng, last }
 * @returns {Promise<{ byMachine: Map|null, error: string|null }>}
 */
export async function loadAmByMachine(sinceIso, amIdx = null) {
  const idx = amIdx || await loadAmIndex();
  if (!idx.ok) return { byMachine: null, error: idx.error };
  const r = await fetchAllRows(supabaseDR, 'inspections', 'id, jig_id, checklist_id, inspected_at, status',
    q => q.gte('inspected_at', sinceIso).order('id'));
  if (r.error) return { byMachine: null, error: errMsg(r.error) };
  const byMachine = new Map();
  for (const x of r.data || []) {
    if (!idx.amChecklistIds.has(x.checklist_id)) continue;
    const mid = idx.jigMachine.get(x.jig_id);
    if (!mid) continue;
    const a = byMachine.get(mid) || { n: 0, ng: 0, last: null };
    a.n += 1;
    if (x.status === 'fail') a.ng += 1;
    if (!a.last || x.inspected_at > a.last) a.last = x.inspected_at;
    byMachine.set(mid, a);
  }
  return { byMachine, error: null };
}

/**
 * @param {{ now?: Date, withMl?: boolean }} p
 */
export async function loadTpmTeamData({ now = new Date(), withMl = false } = {}) {
  const today = getWorkDate(now);
  const since60 = `${addDaysStr(today, -60)}T00:00:00+07:00`;
  const todayIso = `${today}T08:00:00+07:00`;   // ต้นวันทำงาน (กะเช้า 08:00)
  const errors = [];
  const amIdxP = loadAmIndex();
  const [mosR, openR, macR, tagR, allR] = await Promise.all([
    fetchAllRows(supabaseDR, 'mtn_orders', 'id, machine_no, item_type, report_at, failure_mode',
      q => q.gte('report_at', since60).order('id')),
    fetchAllRows(supabaseDR, 'mtn_orders', 'id, mo_no, machine_no, status, report_at, repair_done_at',
      q => q.in('status', OPEN_MO_STATUSES).order('id')),
    fetchAllRows(supabaseDR, 'machines', 'id, machine_no, machine_name, line_name, equipment_kind, is_active, usability, usability_note, usability_by, usability_at',
      q => q.eq('is_active', true).order('id')),
    fetchAllRows(supabaseDR, 'machine_tag_map', 'id, machine_id', q => q.not('machine_id', 'is', null).order('id')),
    withMl
      ? fetchAllRows(supabaseDR, 'mtn_orders', 'id, machine_no, item_type, report_at, failure_mode, root_cause', q => q.order('id'))
      : Promise.resolve({ data: null, error: null }),
  ]);
  const take = (r, label) => { if (r.error) { errors.push(`${label}: ${errMsg(r.error)}`); return null; } return r.data || []; };
  const amIdx = await amIdxP;
  const am = await loadAmByMachine(todayIso, amIdx);
  if (am.error) errors.push(`AM วันนี้: ${am.error}`);
  const tags = take(tagR, 'แท็ก Node-RED');
  return {
    today,
    mos: take(mosR, 'ใบซ่อม 60 วัน'),
    openMos: take(openR, 'ใบซ่อมที่ยังไม่ปิด'),
    machines: take(macR, 'ทะเบียนเครื่อง'),
    sensorIds: tags ? new Set(tags.map(t => t.machine_id)) : null,
    amToday: am.byMachine,
    amMachines: amIdx.ok ? amIdx.amMachines : null,
    allMos: withMl ? take(allR, 'ใบซ่อมทั้งหมด') : null,
    errors,
  };
}
