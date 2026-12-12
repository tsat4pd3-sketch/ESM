/* ══ 🧭 ข้อมูลของ "3 ระดับ PM" (Preventive → Predictive → Prescriptive) — โหลด + ประกอบ ที่เดียว ══
   ย้ายออกจาก `pages/MaintenanceLevels.jsx` (10/12) เพื่อให้ `/tpm` แท็บแยกตามทีม ใช้ชุดเดียวกัน
   ⇒ "เครื่องไหนแย่ลง · MTBF · MTTR · PM เลยกำหนด" ตอบเลขเดียวกันทั้ง /pm?tab=levels และ /tpm
   🔴 ห้ามก๊อปคิวรี/การประกอบนี้ไปไว้ในหน้า — สูตรอยู่ `utils/maintenanceLevels.js` (pure) · ไฟล์นี้แค่โหลด+ส่ง
   ⚠️ downtime 120 วัน (30+90) > 8,000 แถว → fetchAllRows เท่านั้น · เลือกเฉพาะคอลัมน์ที่ใช้ (กฎ egress ข้อ 11) */
import { supabase, supabaseDR } from '../supabaseClient';
import fetchAllRows from '../utils/fetchAllRows';
import { loadPmTeams, isAmTeam } from '../utils/pmTeams';
import { loadPmSpareDemand } from './pmSpareData';
import { buildMaintenanceLevels, splitWindows } from '../utils/maintenanceLevels';
import { getLineFamilyNames } from '../utils/lineHierarchy';
import { RATE_COMPONENTS, lineCostCenter, rateFor, ratePerHour } from '../utils/costSaving';
import { tr } from '../utils/i18n';

/**
 * โหลดข้อมูลดิบทั้งชุด (ไม่ผูกตัวกรอง — กรองในเครื่อง)
 * @returns {Promise<{ raw: object, errors: string[], rateError: boolean }>}
 *   `errors` = ชื่อชุดที่โหลดไม่ได้ (จอต้องเขียนบอก · ห้ามแปลว่า 0) · `raw` ยังคืนเสมอ (ชุดที่ล้ม = [])
 */
export async function loadMaintenanceLevelsRaw({ todayStr }) {
  const { baseFrom } = splitWindows({ todayStr });
  // ต้นวันทำงานแรก (08:00 ไทย) — ขอบล่างของ downtime · ขอบบนไม่ต้อง (ถึงปัจจุบัน)
  const sinceIso = new Date(`${baseFrom}T08:00:00+07:00`).toISOString();
  await loadPmTeams().catch(() => {});   // ให้ isAmTeam อ่าน mtn_teams.kind ได้จริงก่อนประกอบ 3 ระดับ
  const sparePromise = loadPmSpareDemand({ todayStr });   // ยิงคู่กับชุดด้านล่าง ไม่ต่อคิว
  /* 💰 rate บาท/ชม. ต่อ cost center (Main) — ตัวเดียวกับแกน C ของ SQDCM · ล้ม = ไม่โชว์บาท แต่บอกบนจอ */
  const ratePromise = supabase.from('cost_center_rates').select('cost_center, effective_from, dl_rate, dp_rate, idp_rate, oh_rate');
  const res = await Promise.all([
    fetchAllRows(supabaseDR, 'machines', 'id, line_name, machine_no, machine_name, equipment_kind, is_active',
      qq => qq.eq('is_active', true).order('sort_order').order('id')),
    /* เฉพาะแถวที่ระบุเครื่อง — จอนี้เป็น "รายอุปกรณ์" (downtime ไม่ระบุเครื่องดูได้ที่ KPI ช่าง) */
    fetchAllRows(supabaseDR, 'downtime_logs',
      'id, session_id, machine_no, started_at, ended_at, duration_min, call_mtn_ack_at, fix_at, dt_category, dt_planned_cap_min, dr_downtime_types(name_th, category, planned_cap_min, six_big_loss)',
      qq => qq.gte('started_at', sinceIso).not('machine_no', 'is', null).neq('machine_no', '').order('started_at').order('id')),
    fetchAllRows(supabaseDR, 'production_sessions', 'id, line_name, work_date, shift, shift_min, start_time, end_time',
      qq => qq.gte('work_date', baseFrom).lte('work_date', todayStr).order('work_date').order('id')),
    fetchAllRows(supabaseDR, 'break_policies', 'shift, process_type, start_time, duration_min, ot_scope',
      qq => qq.eq('is_active', true).order('start_time')),
    fetchAllRows(supabaseDR, 'checklists', 'id, equipment_id, frequency, name, department',
      qq => qq.eq('module', 'mtn').order('id')),
    fetchAllRows(supabaseDR, 'jigs', 'id, name, jig_no, machine_id, machine_no, line_name, equipment_type',
      qq => qq.order('id')),
    fetchAllRows(supabaseDR, 'pm_plans', 'id, checklist_id, plan_type, interval_days, next_due_date, last_done_at, deferred_to, deferred_at, is_active, cycle_basis',
      qq => qq.eq('is_active', true).order('id')),
    fetchAllRows(supabaseDR, 'inspections', 'checklist_id, inspected_at',
      qq => qq.neq('approval_status', 'rejected').order('inspected_at', { ascending: false }).order('id')),
  ]);
  /* 🔩 ความต้องการอะไหล่ของ PM ที่จะถึง — ป้อนกฎ spare_short · ล้ม = กฎนี้ไม่ทำงาน แต่ต้องบอกบนจอ */
  const spareRes = await sparePromise;
  const NAMES = ['ทะเบียนเครื่อง', 'downtime', 'กะการผลิต', 'นโยบายพัก', 'ใบตรวจ PM', 'อุปกรณ์ PM', tr('แผน PM'), 'ผลตรวจ'];
  const errors = res.map((r, i) => (r.error ? NAMES[i] : null)).filter(Boolean);
  if (spareRes.error) errors.push(tr('อะไหล่ของแผน PM (คำแนะนำเรื่องอะไหล่ไม่ครบ)'));
  const [mc, dt, ss, bp, cl, jg, pl, ins] = res.map(r => r.data || []);
  const lastInsp = {};
  for (const i of ins) if (!lastInsp[i.checklist_id]) lastInsp[i.checklist_id] = i.inspected_at;
  const rateRes = await ratePromise;
  return {
    raw: { machines: mc, downtimes: dt, sessions: ss, breakPolicies: bp, checklists: cl, jigs: jg, plans: pl, lastInsp, spare: spareRes.demand || null, rates: rateRes.data || [] },
    errors,
    rateError: !!rateRes.error,
  };
}

/** ประกอบ 3 ระดับจากข้อมูลดิบ — `lines` = ทะเบียนไลน์ (useProductionLines) */
export function buildLevelsFromRaw(raw, { lines = [], todayStr, nowMs = Date.now() }) {
  if (!raw) return null;
  const sesLine = new Map(raw.sessions.map(s => [s.id, s.line_name]));
  const lineFamilyOf = (n) => (lines.length ? getLineFamilyNames(lines, n) : [n]);
  return buildMaintenanceLevels({
    checklists: raw.checklists, jigs: raw.jigs, plans: raw.plans, lastInspByChecklist: raw.lastInsp,
    machines: raw.machines, downtimes: raw.downtimes, sessions: raw.sessions, breakPolicies: raw.breakPolicies,
    lineFamilyOf, sessionLineOf: (id) => sesLine.get(id) || '',
    isAm: isAmTeam,   // AM ออกจากชั้น Preventive (audit 08/10)
    spare: raw.spare,
    // ทุกก้อน (DL/DP/IDP/OH) — นิยามเดียวกับ "ความสูญเสีย C" ของ SQDCM · rate ณ วันนี้
    ratePerHourOfLine: (ln) => {
      const cc = lineCostCenter(lines, ln);
      const r = cc ? rateFor(raw.rates, cc, todayStr) : null;
      const v = ratePerHour(r, RATE_COMPONENTS.map(c => c.key));
      return v > 0 ? v : null;
    },
    todayStr, nowMs,
  });
}
