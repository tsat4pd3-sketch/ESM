/* 📅 สถานะรอบ PM ต่อเครื่องของทีมช่าง (24/12 · UI §6.73) — ให้หน้าบันทึกผลตรวจ PM แสดงสถานะในแถว
   เครื่องมีหลายแผน = เอาแผนที่เร่งที่สุด (ลำดับจาก STATUS_META) · สูตร = `resolvePlanDue` ตัวกลาง ห้ามคิดสูตรที่ 2
   อ่านไม่สำเร็จ = คืน error ห้ามตอบว่า "ไม่มีแผน" */
import { supabaseDR } from '../supabaseClient';
import { fetchAllPages, fetchByIds } from '../utils/fetchByIds';
import { localDateStr } from '../utils/workDate';
import { STATUS_META, resolvePlanDue } from './pmSchedule';

/** @returns {Promise<{ byJig: Record<string, { status: string, dueYmd: string|null, lastYmd: string|null }>, error: string }>} */
export async function loadPmDueByJig(department) {
  const cls = await fetchAllPages(() => supabaseDR.from('checklists').select('id, equipment_id, frequency').eq('module', 'mtn').eq('department', department));
  if (cls.error || cls.truncated) return { byJig: {}, error: cls.error || 'โหลดได้ไม่ครบ' };
  if (!cls.rows.length) return { byJig: {}, error: '' };
  const plans = await fetchByIds(cls.rows.map(c => c.id), ids => supabaseDR.from('pm_plans')
    .select('id, checklist_id, interval_days, next_due_date, last_done_at, cycle_basis, deferred_to, deferred_at').in('checklist_id', ids));
  if (plans.error || plans.truncated) return { byJig: {}, error: plans.error || 'โหลดได้ไม่ครบ' };
  const planBy = new Map(plans.rows.map(p => [p.checklist_id, p]));
  // ผลตรวจล่าสุด = ถามเฉพาะ checklist ที่แผนยังไม่มี last_done_at (กฎ egress — แผนส่วนใหญ่มีแล้ว)
  const need = cls.rows.filter(c => !planBy.get(c.id)?.last_done_at).map(c => c.id);
  const insp = need.length
    ? await fetchByIds(need, ids => supabaseDR.from('inspections').select('id, checklist_id, inspected_at').in('checklist_id', ids).neq('approval_status', 'rejected'))
    : { rows: [] };
  if (insp.error || insp.truncated) return { byJig: {}, error: insp.error || 'โหลดได้ไม่ครบ' };
  const lastBy = {};
  for (const i of insp.rows) if (!lastBy[i.checklist_id] || i.inspected_at > lastBy[i.checklist_id]) lastBy[i.checklist_id] = i.inspected_at;
  const todayStr = localDateStr(new Date());
  const byJig = {};
  for (const cl of cls.rows) {
    const d = resolvePlanDue({ frequency: cl.frequency, plan: planBy.get(cl.id) || null, lastInspectedAt: lastBy[cl.id] || null, todayStr });
    const cur = byJig[cl.equipment_id];
    if (!cur || (STATUS_META[d.status]?.order ?? 9) < (STATUS_META[cur.status]?.order ?? 9)) byJig[cl.equipment_id] = d;
  }
  return { byJig, error: '' };
}
