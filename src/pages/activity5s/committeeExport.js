/* ══ 📑 5S → Export "สรุปผลการตรวจประเมินพื้นที่ 5ส โดยคณะกรรมการ" (08/12 · คำสั่ง user · loop smf01) ══
   โหลดข้อมูลปีนั้นตอนกดเท่านั้น → `committeeSummary()` (คิดคะแนน) → `exportFiveSCommitteeExcel()` (วาดไฟล์)
   · ผู้ลงนาม = หัวหน้า/รองหัวหน้า "ทีมตรวจประเมิน" ปีนั้น (`committeeSigners`) · ลายเซ็น: โปรไฟล์ → ฐานพนักงาน (`signatureOfPerson`)
     หาไม่ได้ = เว้นช่องให้เซ็นมือ + บอกในหมายเหตุท้ายไฟล์ (ห้ามเงียบ)
   · อ่านข้อมูลหลักไม่ได้ = โยน error ให้จอขึ้น toast (ไม่ออกไฟล์ที่ตัวเลขขาดโดยไม่บอก) */
import { supabase } from '../../supabaseClient';
import { fetchAllPages } from '../../utils/fetchByIds';
import { loadEmployeeSigners, signatureOfPerson } from '../../utils/employeeSignature';
import { normBadgeCode } from '../../utils/badgeCheckin';
import { getDocForm } from '../../utils/docForms';
import { monthsShort } from '../../utils/dateFormat';
import { urlToDataUrl } from '../report/shared';
import tsLogoUrl from '../../assets/TS logo.png';
import { DOC_KEY, exportFiveSCommitteeExcel } from '../../lib/fiveSCommitteeExcel';
import { committeeSigners, committeeSummary, passOf } from './dash.js';

export async function exportCommitteeSummary(year) {
  const [areas, team, plans, audits, settings] = await Promise.all([
    fetchAllPages(() => supabase.from('act02_area').select('act_area, area_code, act_area_name, area_type, status'), { orderBy: 'act_area' }),
    fetchAllPages(() => supabase.from('act02_team').select('act_team, employee_code, employee_name, role, unit, team, act_area, status').eq('year', year), { orderBy: 'act_team' }),
    fetchAllPages(() => supabase.from('act02_audit_plan').select('act_audit_plan, act_area, month, week, round, start_date, year').eq('year', year), { orderBy: 'act_audit_plan' }),
    fetchAllPages(() => supabase.from('act02_audit').select('act_audit, audit_type, act_area, act_audit_plan, percent_score, status').eq('year', year).eq('audit_type', 'COMMITTEE'), { orderBy: 'act_audit' }),
    supabase.from('act02_setting').select('setting_key, setting_value'),
  ]);
  const err = areas.error || team.error || plans.error || audits.error || settings.error?.message
    || ((areas.truncated || audits.truncated || plans.truncated) ? 'ข้อมูลเยอะเกินเพดาน — โหลดได้ไม่ครบ' : '');
  if (err) throw new Error(String(err));

  const summary = committeeSummary({ areas: areas.rows, team: team.rows, plans: plans.rows, audits: audits.rows });
  const pass = passOf(settings.data || [], year);
  const notes = [];
  if (summary.unlinked) notes.push(`มีใบตรวจ Committee ${summary.unlinked} ใบที่ไม่ได้ผูกกับแผนตรวจ (ไม่รู้ว่าเป็นครั้งที่เท่าไร) — ไม่ได้นำมาคิดในตาราง`);
  if (!summary.rounds.length) notes.push('ปีนี้ยังไม่มีแผนตรวจ (ครั้งที่/เดือน) — ตารางคะแนนว่าง');

  /* ผู้ลงนาม + ลายเซ็น */
  const who = committeeSigners(team.rows);
  if (!who.length) notes.push('ยังไม่ได้ตั้ง หัวหน้าทีม/รองหัวหน้าทีม ของทีมตรวจประเมินปีนี้ (Setting › ทีม) — เว้นช่องลงนามไว้ให้เขียนมือ');
  const signers = [];
  if (who.length) {
    const emp = await loadEmployeeSigners(supabase, { codes: who.map(w => w.code) });
    const byCode = new Map((emp.rows || []).map(e => [normBadgeCode(e.employee_id_code), e]));
    const ids = (emp.rows || []).map(e => e.id);
    const prof = ids.length ? await supabase.from('profiles').select('employee_id, signature_url').in('employee_id', ids) : { data: [] };
    const profSig = new Map((prof.data || []).filter(p => p.employee_id).map(p => [String(p.employee_id), p.signature_url]));
    for (const w of who) {
      const e = byCode.get(normBadgeCode(w.code));
      const url = signatureOfPerson({ profileSig: e ? profSig.get(String(e.id)) : null, employeeSig: e?.signature_url || null });
      const sig = url ? await urlToDataUrl(url) : null;
      if (!sig) notes.push(`ไม่มีลายเซ็นในระบบของ ${w.name || w.code} (${w.title}) — เว้นช่องให้เซ็นมือ`);
      signers.push({ ...w, sig });
    }
    if (emp.error) notes.push(`อ่านลายเซ็นจากฐานพนักงานไม่ได้ (${emp.error})`);
  }

  const df = await getDocForm(DOC_KEY, {});
  const logo = await urlToDataUrl(df.logo_url || tsLogoUrl);
  await exportFiveSCommitteeExcel({
    year, summary, signers, logo, notes,
    target: { office: pass.office.committee, factory: pass.factory.committee },
    monthLabels: monthsShort(),
  });
  return { notes };
}
