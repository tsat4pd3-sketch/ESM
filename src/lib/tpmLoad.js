/* ══ 🏛️ TPM — โหลดตัวนับของ 8 เสาหลัก (2026-12-09) ══
   ตัวนับทุกตัวใน SIGNALS (`utils/tpmPillars.js`) + ตัวเลขหัวการ์ดของแต่ละเสา
   🔴 egress: ใช้ `count: 'exact', head: true` (ไม่ดึงแถว) ทุกตัวที่ถามแค่ "มีกี่แถว" · ดึงแถวเฉพาะตารางเล็กที่ต้องคิดต่อ
   🔴 ตัวไหนอ่านไม่ได้ = `{ n: null, error }` — ห้ามกลายเป็น 0 (ขั้นจะขึ้น "อ่านไม่ได้" ไม่ใช่ "ยังไม่มีใครบันทึก")
   🔴 ตัวนับแผน PM ผ่าน `planDueBucket()` · AM กะนี้ผ่าน `loadDailyAm()` + `dailyAmLineStatus()` (ของกลาง ห้ามคิดเอง)
   📄 docs/modules/tpm.md §8 เสาหลัก */
import { supabase, supabaseDR } from '../supabaseClient';
import { fetchAllRows } from '../utils/fetchAllRows';
import { getWorkDate, addDaysStr } from '../utils/workDate';
import { planDueBucket } from './pmSchedule';
import { loadDailyAm } from './dailyAmBoard';
import { dailyAmLineStatus } from './pmDailyStatus';
import { OPEN_MO_STATUSES, QA_RELATED } from '../utils/mtnStepPerm';
import { PR_OPEN_STATUSES } from '../utils/mtnPurchase';
import { daysWithoutLti } from '../utils/obeya';
import { SIGNALS } from '../utils/tpmPillars';

const errMsg = (e) => (e ? (e.message || String(e)) : null);

/** นับแถว (ไม่ดึงข้อมูล) · `col` = คอลัมน์ที่มีจริงของตารางนั้น (บางตารางไม่มี `id`) */
async function countOf(client, table, shape = q => q, col = 'id') {
  try {
    const r = await shape(client.from(table).select(col, { count: 'exact', head: true }));
    return r.error ? { n: null, error: errMsg(r.error) } : { n: r.count ?? 0 };
  } catch (e) { return { n: null, error: errMsg(e) }; }
}

/** วันที่ (YYYY-MM-DD) ย้อนหลัง n วันจากวันทำงาน · ISO ของ 00:00 เวลาไทย สำหรับคอลัมน์ timestamptz */
const sinceYmd = (today, n) => addDaysStr(today, -n);
const sinceIso = (today, n) => `${sinceYmd(today, n)}T00:00:00+07:00`;

/**
 * @param {{ now?: Date }} p  เวลาปัจจุบัน (เทสตรึงได้)
 * @returns {Promise<{ signals: Object, head: Object, amRowsByMachine: Object|null, amTableMissing: boolean, errors: string[] }>}
 */
export async function loadTpmSignals({ now = new Date() } = {}) {
  const today = getWorkDate(now);
  const d30 = sinceIso(today, 30), d90 = sinceIso(today, 90);
  const errors = [];

  const jobs = {
    /* DR */
    ftag_90d:         countOf(supabaseDR, 'tpm_ftags', q => q.gte('found_at', d90).neq('status', 'cancelled')),
    ftag_fixed_src:   countOf(supabaseDR, 'tpm_ftags', q => q.in('type_key', ['contam_source', 'hard_access']).eq('status', 'closed')),
    ftag_unsafe:      countOf(supabaseDR, 'tpm_ftags', q => q.eq('type_key', 'unsafe').neq('status', 'cancelled')),
    am_targets:       countOf(supabaseDR, 'pm_daily_line_targets', q => q.eq('is_active', true)),
    am_insp_30d:      countOf(supabaseDR, 'inspections', q => q.gte('inspected_at', d30)),
    am_ng_mo_90d:     countOf(supabaseDR, 'mtn_orders', q => q.not('source_inspection_id', 'is', null).gte('report_at', d90)),
    crit_assessed:    countOf(supabaseDR, 'machine_criticality', q => q.not('assessed_at', 'is', null)),
    mo_whywhy_90d:    countOf(supabaseDR, 'mtn_orders', q => q.not('why_why', 'is', null).gte('report_at', d90)),
    mo_90d:           countOf(supabaseDR, 'mtn_orders', q => q.gte('report_at', d90)),
    mo_failure_90d:   countOf(supabaseDR, 'mtn_orders', q => q.not('failure_mode', 'is', null).gte('report_at', d90)),
    mo_quality_90d:   countOf(supabaseDR, 'mtn_orders', q => q.eq('quality_related', QA_RELATED).gte('report_at', d90)),
    pm_condition:     countOf(supabaseDR, 'pm_plans', q => q.eq('is_active', true).neq('plan_type', 'time')),
    sensor_machines:  countOf(supabaseDR, 'machine_tag_map', q => q.not('machine_id', 'is', null)),
    downtime_30d:     countOf(supabaseDR, 'downtime_logs', q => q.gte('started_at', d30)),
    improvements:     countOf(supabaseDR, 'improvements'),
    improvement_ms:   countOf(supabaseDR, 'improvement_milestones'),
    defect_30d:       countOf(supabaseDR, 'defect_logs', q => q.gte('logged_at', d30)),
    spc_points:       countOf(supabaseDR, 'jig_checkpoints', q => q.eq('spc_enabled', true)),
    safety_device_cp: countOf(supabaseDR, 'jig_checkpoints', q => q.eq('is_safety_device', true)),
    spare_parts:      countOf(supabaseDR, 'mtn_spare_parts', q => q.eq('is_active', true)),
    pr_90d:           countOf(supabaseDR, 'mtn_purchase_requests', q => q.gte('requested_at', d90)),
    /* Main */
    fives_audit_90d:  countOf(supabase, 'act02_audit', q => q.gte('audited_at', d90), 'act_audit'),
    savings:          countOf(supabase, 'act01_saving'),
    lpa_30d:          countOf(supabase, 'lpa_audits', q => q.gte('audit_date', sinceYmd(today, 30))),
    npi_projects:     countOf(supabase, 'npi_projects'),
    npi_tooling:      countOf(supabase, 'npi_tooling_plans'),
    skill_defs:       countOf(supabase, 'skill_definitions'),
    emp_skills:       countOf(supabase, 'employee_skills'),
    ojt_90d:          countOf(supabase, 'ojt_trainings', q => q.gte('train_date', sinceYmd(today, 90))),
    skill_levelup_90d: countOf(supabase, 'skill_level_up_requests', q => q.gte('requested_at', d90)),
    safety_events:    countOf(supabase, 'safety_events', q => q.eq('is_active', true)),
    bbs_sheets:       countOf(supabase, 'bbs_sheets'),
    /* หัวการ์ด */
    ftag_open:        countOf(supabaseDR, 'tpm_ftags', q => q.in('status', ['open', 'mo'])),
    mo_open:          countOf(supabaseDR, 'mtn_orders', q => q.in('status', OPEN_MO_STATUSES)),
    pr_open:          countOf(supabaseDR, 'mtn_purchase_requests', q => q.in('status', PR_OPEN_STATUSES)),
  };
  const keys = Object.keys(jobs);
  const vals = await Promise.all(Object.values(jobs));
  const signals = Object.fromEntries(keys.map((k, i) => [k, vals[i]]));

  /* ── แผน PM: นับถังผ่านของกลาง (ไม่รู้รอบ/ไม่เคยตรวจ ≠ ปกติ) ── */
  const plansR = await fetchAllRows(supabaseDR, 'pm_plans',
    'id, interval_days, next_due_date, last_done_at, deferred_to, defer_reason, cycle_basis, is_active',
    q => q.eq('is_active', true).order('id'));
  let pm = null;
  if (plansR.error) { signals.pm_plans = { n: null, error: errMsg(plansR.error) }; }
  else {
    const rows = plansR.data || [];
    const b = { overdue: 0, due_soon: 0, never: 0, no_cycle: 0, ok: 0, run_day: 0 };
    for (const p of rows) b[planDueBucket(p, today, { soonDays: 7 }).bucket] += 1;
    signals.pm_plans = { n: rows.length };
    pm = { total: rows.length, ...b };
  }

  /* ── ขั้น AM รายเครื่อง (ตารางใหม่ 09/12 — ยังไม่ลงฐาน = บอกบนจอ ไม่ใช่ 0) ── */
  let amRowsByMachine = null, amTableMissing = false;
  const amR = await fetchAllRows(supabaseDR, 'tpm_am_steps',
    'id, machine_id, machine_no, line_name, step, result, audited_on, auditor_name, note, cancelled_at, cancel_reason, created_at',
    q => q.order('audited_on', { ascending: false }).order('id'));
  if (amR.error) {
    amTableMissing = /tpm_am_steps|does not exist|schema cache|42P01|PGRST205/i.test(errMsg(amR.error) || '');
    const e = amTableMissing ? 'ยังไม่ได้ลงตาราง tpm_am_steps (migration 20261209_tpm_am_steps_dr)' : errMsg(amR.error);
    signals.am_step_machines = { n: null, error: e };
    signals.am_step7 = { n: null, error: e };
  } else {
    amRowsByMachine = {};
    for (const r of amR.data || []) (amRowsByMachine[r.machine_id || `no:${r.machine_no}`] ||= []).push(r);
  }

  /* ── AM รายวันต่อเครื่อง 30 วัน (inspections → jigs.machine_id) — คนละเรื่องกับ "ขั้น AM" ข้างบน ·
        10/12 user ทัก "มีการตรวจ AM ทุกวัน ทำไมขึ้นไม่ตรวจ" ⇒ ตารางขั้น AM ต้องโชว์คู่กันให้เห็นว่าตรวจรายวันอยู่ ── */
  let dailyAmByMachine = null, dailyAmError = null;
  {
    const [insR, jigR] = await Promise.all([
      fetchAllRows(supabaseDR, 'inspections', 'id, jig_id, inspected_at, status', q => q.gte('inspected_at', d30).order('id')),
      fetchAllRows(supabaseDR, 'jigs', 'id, machine_id', q => q.not('machine_id', 'is', null).order('id')),
    ]);
    if (insR.error || jigR.error) dailyAmError = errMsg(insR.error || jigR.error);
    else {
      const mOf = new Map((jigR.data || []).map(j => [j.id, j.machine_id]));
      dailyAmByMachine = {};
      for (const r of insR.data || []) {
        const mid = mOf.get(r.jig_id);
        if (!mid) continue;
        const a = (dailyAmByMachine[mid] ||= { n: 0, ng: 0, last: null });
        a.n += 1;
        if (r.status === 'fail') a.ng += 1;
        if (!a.last || r.inspected_at > a.last) a.last = r.inspected_at;
      }
    }
    if (dailyAmError) errors.push(`AM รายวันต่อเครื่อง: ${dailyAmError}`);
  }

  /* ── AM กะนี้ (ของกลางเดียวกับบอร์ดหน้างาน) — ไลน์ที่เปิดกะอยู่เท่านั้น ── */
  let am = null;
  try {
    const res = await loadDailyAm({ now });
    if (!res.ok) errors.push(`AM กะนี้: ${errMsg(res.error)}`);
    else {
      const st = dailyAmLineStatus({ ...res, shift: res.shift.shift, now });
      let checked = 0, total = 0, ng = 0, lines = 0;
      for (const r of Object.values(st)) {
        if (!r.hasSession || r.allNotRunning) continue;
        checked += r.checked || 0; total += r.total || 0; ng += r.ngN || 0; lines += 1;
      }
      am = { checked, total, ng, lines, pct: total ? (checked / total) * 100 : null, shift: res.shift };
    }
  } catch (e) { errors.push(`AM กะนี้: ${errMsg(e)}`); }

  /* ── วันปลอดอุบัติเหตุหยุดงาน — ไม่มีบันทึก = ไม่รู้ (ห้ามนับวันที่พิสูจน์ไม่ได้ · obeya.js) ── */
  let lti = null;
  const evR = await supabase.from('safety_events').select('event_date, kind').eq('is_active', true)
    .order('event_date', { ascending: false }).limit(1000);
  if (evR.error) errors.push(`ความปลอดภัย: ${errMsg(evR.error)}`);
  else lti = daysWithoutLti(evR.data || [], today);

  for (const [k, v] of Object.entries(signals)) if (v?.error && SIGNALS[k]) errors.push(`${SIGNALS[k].label}: ${v.error}`);

  const n = (k) => signals[k]?.n ?? null;
  return {
    signals, amRowsByMachine, amTableMissing, dailyAmByMachine, dailyAmError, today,
    head: { am, pm, lti, ftagOpen: n('ftag_open'), moOpen: n('mo_open'), prOpen: n('pr_open') },
    errors,
  };
}
