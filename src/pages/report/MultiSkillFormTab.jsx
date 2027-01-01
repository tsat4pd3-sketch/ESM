/* 📋 แท็บ `MultiSkillFormTab` ของหน้า /report (แยกจาก `src/pages/Report.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · สลับแท็บอยู่ที่ Report.jsx */
import { useContext, useState, useEffect, useRef, useMemo } from 'react';
import { supabase } from '../../supabaseClient';
import { onlyShopfloorStaff } from '../../utils/staffKind';   // 👥 นับคน = เฉพาะพนักงานหน้างาน (กฎ staffKind.js)
import { UserContext } from '../../App';
import { docFormSync, fullCode } from '../../utils/docForms';
import { can } from '../../utils/permissions';
import { getLineFamilyIds } from '../../utils/lineHierarchy';
import { GAUGE_FILL, GAUGE_STROKE, Q_PATHS, skillGaugeSvgStr, groupSkillsByCategory, MS_LEVELS, msStyle, scoreToLevel } from '../../utils/skillLevels';
import { tsLogoHtml } from '../../lib/individualSkillPrint';   // ใบ Multi-Skill ยังวาดหัวโลโก้ตัวเดียวกับใบรายบุคคล
import tsLogoUrl from '../../assets/TS logo.png';
import { positionLabel } from '../../utils/positions';
import { useOrgSections, useOrgDepts } from '../../utils/useOrgSections';
import { loadLinesRes } from '../../utils/useProductionLines';
import PersonSelect from '../../components/PersonSelect';
import { divisionsSync, loadDivisions } from '../../utils/orgDivisions';
import FilterBar from '../../components/FilterBar';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { urlBool } from '../../utils/urlInit';
import { isSelfName } from '../../utils/selfSign';
import { tr as trI18n, dateLocale } from '../../utils/i18n';
import { toast } from '../../components/Toast';
import { tint } from '../../utils/statusTone';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)
import { pinCols } from '../../utils/pinCols';   // คอลัมน์ตรึงซ้ายหลายคอลัมน์ = วัดความกว้างจริง
import usePageScope from '../../utils/usePageScope';   // 🔗 ขอบเขตของหน้า = URL ที่เดียว ทุกแท็บใช้ร่วม (30/11)
import { localDateStr as toLocalDateStr } from '../../utils/workDate';
import { CsvBtn, EmpScopeFilters, ScopeUnresolvedNote, downloadCSV, scopeSeedOf, seedLineId, urlTeam, urlToDataUrl, useScopeOf, useWidth } from './shared';

const sigLabelsOf = (key, defaults) => docFormSync(key, { sig_blocks: defaults }).sig_blocks || defaults;
const MS_SIG_DEFAULTS = ['จัดทำโดย', 'ตรวจสอบโดย', 'อนุมัติโดย'];

const lbSt = { fontSize: 11, fontWeight: 600, color: 'var(--text2)', marginBottom: 4, display: 'block' };

/* ══════════════════════════════════════════════════════════════
   🏅 MultiSkillFormTab — MULTI SKILL OF OPERATORS export
   ══════════════════════════════════════════════════════════════ */

/* MS_LEVELS / scoreToLevel / msStyle / gauge (GAUGE_FILL, GAUGE_STROKE, Q_PATHS, skillGaugeSvgStr)
   ย้ายไป src/utils/skillLevels.js แล้ว (2026-08-06) — import ด้านบน
   เหลือไว้ที่นี่เฉพาะ <SkillGauge> ที่เป็น React component */
function SkillGauge({ level, size = 34 }) {
  const fill   = GAUGE_FILL[level]   || 'none';
  const stroke = GAUGE_STROKE[level] || 'var(--muted)';
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" xmlns="http://www.w3.org/2000/svg" style={{ display: 'block', margin: 'auto' }}>
      <circle cx="17" cy="17" r="15" fill="none" stroke={stroke} strokeWidth="1.5"/>
      {Q_PATHS.slice(0, level).map((d, i) => <path key={i} d={d} fill={fill} opacity="0.85"/>)}
      <line x1="17" y1="2"  x2="17" y2="32" stroke={stroke} strokeWidth="1"/>
      <line x1="2"  y1="17" x2="32" y2="17" stroke={stroke} strokeWidth="1"/>
      <circle cx="17" cy="17" r="15" fill="none" stroke={stroke} strokeWidth="1.5"/>
    </svg>
  );
}

function calcServiceDuration(startDate) {
  if (!startDate) return '';
  const start = new Date(startDate);
  const now = new Date();
  let years = now.getFullYear() - start.getFullYear();
  let months = now.getMonth() - start.getMonth();
  if (months < 0) { years--; months += 12; }
  const parts = [];
  if (years > 0) parts.push(`${years}${trI18n("ปี")}`);
  if (months > 0) parts.push(`${months}${trI18n("เดือน")}`);
  return parts.length ? parts.join(' ') : '< 1 เดือน';
}

function buildMultiSkillHtml({ empRows, levelCounts, skillDefs, dept, section, department, headName, maker, checker, approver, totalEmps, makerSigUrl, checkerSigUrl, approverSigUrl, logoUrl }) {
  const today = new Date().toLocaleDateString(dateLocale(), { year: 'numeric', month: 'long', day: 'numeric' });

  const levelCell = (lv) =>
    `<td style="text-align:center;border:1px solid #999;padding:2px">${skillGaugeSvgStr(lv)}</td>`;

  const catGroups = groupSkillsByCategory(skillDefs);
  const orderedDefs = catGroups.flatMap(g => g.skills);

  // category header row for main skill table
  const catHeaderCells = catGroups.map(g =>
    `<th colspan="${g.skills.length}" style="border:1px solid #666;background:${g.color}18;color:${g.color};padding:3px 2px;font-size:8px;font-weight:800;text-align:center;letter-spacing:0.05em">${g.icon} ${g.label}</th>`
  ).join('');

  const skillHeaderCells = orderedDefs.map(s =>
    `<th style="border:1px solid #666;background:#e5e7eb;padding:3px 2px;font-size:9px;text-align:center;writing-mode:vertical-rl;transform:rotate(180deg);height:90px;white-space:nowrap">${s.label}</th>`
  ).join('');

  const empRowsHtml = empRows.map(({ emp, levels, overall, index }) => `
    <tr>
      <td style="text-align:center;border:1px solid #999;white-space:nowrap">${index}</td>
      <td style="border:1px solid #999;padding:0 3px;white-space:nowrap;font-size:9px">${emp.employee_id_code || ''}</td>
      <td style="border:1px solid #999;padding:0 3px;font-size:9px">${emp.name || ''}</td>
      <td style="border:1px solid #999;padding:0 3px;font-size:9px">${positionLabel(emp.position)}</td>
      <td style="border:1px solid #999;padding:0 3px;font-size:9px;white-space:nowrap">${calcServiceDuration(emp.start_date)}</td>
      ${levels.map(levelCell).join('')}${levelCell(overall)}
    </tr>`).join('');

  const summaryRowsHtml = MS_LEVELS.map((lv, li) => {
    const fillHex = GAUGE_FILL[lv.level] === 'none' ? '' : `background:${lv.bg + "33"};`;
    return `<tr>
      <td style="border:1px solid #999;padding:2px;text-align:center;vertical-align:middle">${skillGaugeSvgStr(lv.level)}</td>
      <td style="border:1px solid #999;padding:2px 4px;font-size:9px">${lv.pct} — ${lv.label}</td>
      ${levelCounts[li].map(cnt =>
        `<td style="text-align:center;border:1px solid #999;font-size:9px;font-weight:700;${cnt > 0 ? fillHex : ''}">${cnt || ''}</td>`
      ).join('')}
    </tr>`;
  }).join('');

  const legendHtml = MS_LEVELS.map(lv => {
    const s = msStyle(lv.level);
    return `<tr>
      <td style="padding:2px 4px;text-align:center;border:1px solid #ccc;vertical-align:middle">${skillGaugeSvgStr(lv.level)}</td>
      <td style="padding:1px 6px;font-size:8px">${lv.pct} — ${lv.label}</td>
    </tr>`;
  }).join('');

  return `<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"/>
<title>MULTI SKILL OF OPERATORS</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap');
  *{box-sizing:border-box;margin:0;padding:0}body{font-family:'Sarabun',sans-serif;font-size:10px;background:#fff;color:#000}
  .page{padding:8mm}table{border-collapse:collapse;font-size:10px}
  @media print{@page{size:A3 landscape;margin:6mm}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body><div class="page">
  <table style="width:100%;margin-bottom:4px"><tr>
    <td style="vertical-align:top;width:22%">
      <div style="margin-bottom:6px">${tsLogoHtml(logoUrl)}</div>
      <div style="font-size:9px;line-height:2">
        <div>{trI18n('ฝ่าย :')} <strong>${dept}</strong></div>
        <div>{trI18n('ส่วน :')} <strong>${section}</strong></div>
        <div>{trI18n('แผนก :')} <strong>${department}</strong></div>
        <div>{trI18n('หัวหน้าแผนก :')} <strong>${headName}</strong></div>
      </div>
    </td>
    <td style="vertical-align:top;text-align:center;width:50%">
      <div style="font-size:14px;font-weight:800;margin-bottom:6px">MULTI SKILL OF OPERATORS</div>
      <table style="margin:0 auto;font-size:8px">${legendHtml}</table>
    </td>
    <td style="vertical-align:top;width:28%">
      <table style="width:100%;font-size:8px;border-collapse:collapse">
        <tr>
          <th style="border:1px solid #666;background:#f3f4f6;padding:2px;text-align:center">${sigLabelsOf('multi_skill', MS_SIG_DEFAULTS)[0]}</th>
          <th style="border:1px solid #666;background:#f3f4f6;padding:2px;text-align:center">${sigLabelsOf('multi_skill', MS_SIG_DEFAULTS)[1]}</th>
          <th style="border:1px solid #666;background:#f3f4f6;padding:2px;text-align:center">${sigLabelsOf('multi_skill', MS_SIG_DEFAULTS)[2]}</th>
        </tr>
        <tr style="height:40px">
          <td style="border:1px solid #666;text-align:center;vertical-align:middle">${makerSigUrl ? `<img src="${makerSigUrl}" style="max-height:36px;max-width:90px;object-fit:contain"/>` : ''}</td>
          <td style="border:1px solid #666;text-align:center;vertical-align:middle">${checkerSigUrl ? `<img src="${checkerSigUrl}" style="max-height:36px;max-width:90px;object-fit:contain"/>` : ''}</td>
          <td style="border:1px solid #666;text-align:center;vertical-align:middle">${approverSigUrl ? `<img src="${approverSigUrl}" style="max-height:36px;max-width:90px;object-fit:contain"/>` : ''}</td>
        </tr>
        <tr>
          <td style="border:1px solid #666;padding:2px;text-align:center">(${maker || '......................'})</td>
          <td style="border:1px solid #666;padding:2px;text-align:center">(${checker || '......................'})</td>
          <td style="border:1px solid #666;padding:2px;text-align:center">(${approver || '......................'})</td>
        </tr>
        <tr>
          <td style="border:1px solid #666;padding:1px;text-align:center;font-size:7px">${trI18n('หัวหน้าแผนก')}</td>
          <td style="border:1px solid #666;padding:1px;text-align:center;font-size:7px">${trI18n('วิศวกร/หัวหน้าส่วน')}</td>
          <td style="border:1px solid #666;padding:1px;text-align:center;font-size:7px">${trI18n('ผู้จัดการส่วนผลิต')}</td>
        </tr>
        <tr>
          <td style="border:1px solid #666;padding:1px;text-align:center;font-size:7px">${trI18n('วันที่ .................')}</td>
          <td style="border:1px solid #666;padding:1px;text-align:center;font-size:7px">${trI18n('วันที่ .................')}</td>
          <td style="border:1px solid #666;padding:1px;text-align:center;font-size:7px">${trI18n('วันที่ .................')}</td>
        </tr>
      </table>
    </td>
  </tr></table>
  <table style="width:100%"><thead>
    <tr style="background:#d1d5db">
      <th style="border:1px solid #666;padding:3px;text-align:center;width:24px" rowspan="3">${trI18n('ลำดับ')}</th>
      <th style="border:1px solid #666;padding:3px;text-align:center;width:70px" rowspan="3">${trI18n('เลขที่บัตร')}</th>
      <th style="border:1px solid #666;padding:3px;text-align:center;min-width:110px" rowspan="3">${trI18n('ชื่อ-นามสกุล')}</th>
      <th style="border:1px solid #666;padding:3px;text-align:center;min-width:80px" rowspan="3">${trI18n('ตำแหน่ง')}</th>
      <th style="border:1px solid #666;padding:3px;text-align:center;min-width:60px" rowspan="3">${trI18n('อายุงาน')}</th>
      <th style="border:1px solid #666;padding:3px;text-align:center" colspan="${orderedDefs.length + 1}">${trI18n('ทักษะความสามารถการปฏิบัติงานของพนักงาน')}</th>
    </tr>
    <tr style="background:#f9fafb">${catHeaderCells}
      <th style="border:1px solid #666;background:#d1fae5;padding:3px 2px;font-size:8px;text-align:center" rowspan="2">${trI18n('ทักษะโดยรวม')}</th>
    </tr>
    <tr style="background:#e5e7eb">${skillHeaderCells}
    </tr>
  </thead><tbody>${empRowsHtml}</tbody></table>
  <div style="margin-top:10px">
    <table style="width:100%"><thead>
      <tr style="background:#d1d5db">
        <th style="border:1px solid #666;padding:3px;font-size:9px;text-align:center" colspan="2" rowspan="2">${trI18n('ระดับความสามารถ')}</th>
        ${catGroups.map(g => `<th colspan="${g.skills.length}" style="border:1px solid #666;background:${g.color}18;color:${g.color};padding:3px 2px;font-size:8px;font-weight:800;text-align:center">${g.icon} ${g.label}</th>`).join('')}
        <th style="border:1px solid #666;background:#d1fae5;padding:3px 2px;font-size:9px;text-align:center" rowspan="2">${trI18n('ทักษะโดยรวม')}</th>
      </tr>
      <tr style="background:#e5e7eb">
        ${orderedDefs.map(s => `<th style="border:1px solid #666;background:#e5e7eb;padding:3px 2px;font-size:9px;text-align:center;writing-mode:vertical-rl;transform:rotate(180deg);height:70px;white-space:nowrap">${s.label}</th>`).join('')}
      </tr>
    </thead><tbody>
      ${summaryRowsHtml}
      <tr style="background:#f3f4f6;font-weight:700">
        <td colspan="2" style="border:1px solid #999;text-align:center;padding:2px;font-size:9px">${trI18n('รวมพนักงานทั้งหมด')}</td>
        ${orderedDefs.map(() => `<td style="text-align:center;border:1px solid #999;font-size:9px">${totalEmps}</td>`).join('')}
        <td style="text-align:center;border:1px solid #999;font-size:9px">${totalEmps}</td>
      </tr>
    </tbody></table>
  </div>
  <div style="margin-top:6px;font-size:8px;color:#555">พิมพ์วันที่ ${today} · จำนวนพนักงาน ${totalEmps} ${trI18n('คน')}</div>
</div>
<div style="text-align:right;font-size:8px;color:#666;margin-top:2px">${fullCode(docFormSync('multi_skill', { form_code: 'FM-PD1-017' }))}${docFormSync('multi_skill', {}).effective_date ? ' · Effective Date : ' + docFormSync('multi_skill', {}).effective_date : ''}</div>
<script>window.onload = () => { window.print(); }</script></body></html>`;
}

/* ใบประเมินรายบุคคล F-PRS-P1-119 (esc / tsLogoHtml / buildRadarSvg / buildIndividualSkillHtml)
   ย้ายไป src/lib/individualSkillPrint.js แล้ว (2026-08-06) — /operator เรียกใบเดียวกัน */

export function MultiSkillFormTab() {
  const vw = useWidth();
  const { role, lineId: userLineId, sections: scopeSecs = [], scopeIdx, signatureUrl: ctxSigUrl, fullName: ctxFullName } = useContext(UserContext);
  const canExport = can('report', 'export', role);

  const [skillDefs,     setSkillDefs]     = useState([]);
  const [employees,     setEmployees]     = useState([]);
  const [lines,         setLines]         = useState([]);
  const scope = useScopeOf(lines);            // 🔭 ขอบเขตของบัญชี — ของกลางตัวเดียวทั้งไฟล์
  const [loading,       setLoading]       = useState(false);
  /* 🔗 แท็บนี้ส่ง state ให้ <EmpScopeFilters> เขียนลง URL — ตัวเองแค่ "อ่านค่าเริ่มต้น" จากที่เดียวกัน */
  const pageScope = usePageScope();
  const [scopeSeed] = useState(() => scopeSeedOf(pageScope));
  const [filterLine,    setFilterLine]    = useState('');
  const [filterSection, setFilterSection] = useState(scopeSeed?.section ?? '');
  const [filterTeam,    setFilterTeam]    = useState(urlTeam);
  const [filterDept,    setFilterDept]    = useState(scopeSeed?.dept ?? '');

  // Header info inputs
  // 2026-09-07 ฝ่าย/ส่วน/แผนก เลือกจากผังองค์กร (org_divisions / org_nodes) แทนพิมพ์เอง — ส่วน/แผนก ยังถูก auto-fill จากไลน์ที่เลือกเหมือนเดิม
  const orgSectionsMS = useOrgSections();
  const deptsOfMS     = useOrgDepts();
  const [divisions, setDivisions] = useState(divisionsSync());
  useEffect(() => { let alive = true; loadDivisions().then(d => { if (alive) setDivisions(d || divisionsSync()); }); return () => { alive = false; }; }, []);
  const [dept,       setDept]       = useState('Production');
  const [section,    setSection]    = useState('');
  const [department, setDepartment] = useState('');
  const [headName,   setHeadName]   = useState('');
  const [maker,      setMaker]      = useState('');
  const [checker,    setChecker]    = useState('');
  const [approver,   setApprover]   = useState('');

  // Signature URLs per role slot
  const [makerSig,    setMakerSig]    = useState(null);
  const [checkerSig,  setCheckerSig]  = useState(null);
  const [approverSig, setApproverSig] = useState(null);

  /* ✍️ กฎคงที่ของ 3 ช่อง (13/11): ชื่อในช่องไม่ใช่คนที่ login = ช่องนั้นไม่มีลายเซ็น (ทุกทางที่เติมชื่อ — auto/เลือก/พิมพ์) */
  useEffect(() => { if (maker && !isSelfName(maker, ctxFullName)) setMakerSig(null); }, [maker, ctxFullName]);
  useEffect(() => { if (checker && !isSelfName(checker, ctxFullName)) setCheckerSig(null); }, [checker, ctxFullName]);
  useEffect(() => { if (approver && !isSelfName(approver, ctxFullName)) setApproverSig(null); }, [approver, ctxFullName]);

  // Auto-fill current user's name + signature into the matching slot on load
  useEffect(() => {
    if (!ctxFullName && !ctxSigUrl) return;
    if (['leader'].includes(role)) {
      if (ctxFullName) setMaker(n => n || ctxFullName);
      if (ctxSigUrl)  setMakerSig(ctxSigUrl);
    } else if (['supervisor'].includes(role)) {
      if (ctxFullName) setChecker(n => n || ctxFullName);
      if (ctxSigUrl)   setCheckerSig(ctxSigUrl);
    } else if (['manager', 'admin'].includes(role)) {
      if (ctxFullName) setApprover(n => n || ctxFullName);
      if (ctxSigUrl)   setApproverSig(ctxSigUrl);
    }
  }, [role, ctxFullName, ctxSigUrl]);

  useEffect(() => {
    loadLinesRes()
      .then(({ data }) => {
        setLines(data || []);
        const sid = seedLineId(scopeSeed, data); if (sid) setFilterLine(sid);
      });
    supabase.from('skill_definitions').select('*').order('sort_order')
      .then(({ data }) => setSkillDefs(data || []));
  }, []);

  useEffect(() => {
    if (!filterLine) return;
    const lineData = lines.find(l => String(l.id) === String(filterLine));
    if (lineData) {
      setSection(lineData.section || '');
      setDepartment(lineData.name || '');
    }
    supabase.from('profiles')
      .select('role, full_name, signature_url')
      .eq('line_id', filterLine)
      .in('role', ['supervisor', 'leader', 'manager'])
      .then(({ data }) => {
        if (!data) return;
        const sv  = data.find(p => p.role === 'supervisor');
        const ldr = data.find(p => p.role === 'leader');
        const mgr = data.find(p => p.role === 'manager');
        /* ✍️ ชื่อเติมจากหัวหน้าประจำไลน์ได้ แต่ลายเซ็นติดเฉพาะคนที่ export เอง (13/11 · คำสั่ง user · utils/selfSign.js)
           — เดิมดึงลายเซ็นของ leader/SV/manager ไปพิมพ์ทั้งที่เจ้าตัวไม่เคยเห็นใบ · ช่องคนอื่น = เซ็นมือบนกระดาษ */
        const ownSig = (p) => (isSelfName(p?.full_name, ctxFullName) ? (p.signature_url || null) : null);
        if (ldr) { setMaker(ldr.full_name || ''); setMakerSig(ownSig(ldr)); }
        if (sv)  { setChecker(sv.full_name || ''); setCheckerSig(ownSig(sv)); setHeadName(sv.full_name || ''); }
        if (mgr) { setApprover(mgr.full_name || ''); setApproverSig(ownSig(mgr)); }
      });
  }, [filterLine, lines]);

  // กรองด้วยไลน์ = ทั้งครอบครัวไลน์ (ตัวเอง + ไลน์หลัก + ไลน์ย่อย) — fallback id เดิมถ้า lines ยังไม่โหลด
  const lineFamilyIdsOf = (lineId) => {
    const ids = getLineFamilyIds(lines, Number(lineId));
    return ids.size ? [...ids] : [lineId];
  };

  const load = async () => {
    setLoading(true);
    const sel = 'id, name, employee_id_code, position, section, department, team, start_date, employee_skills(skill_name, score)';
    let q = onlyShopfloorStaff(supabase.from('employees').select(sel).eq('is_active', true));
    // leader/supervisor เห็นเฉพาะไลน์/ส่วนงานตัวเองเสมอ ไม่ว่า filter ที่เลือกไว้จะเป็นอะไร
    /* 🔭 ขอบเขตจากของกลาง (hook ด้านบน) */
    if (scope.lineIds?.length) q = q.in('line_id', scope.lineIds);
    else if (!scope.unlimited && scopeSecs.length) q = q.in('section', scopeSecs);
    if (filterLine) q = q.in('line_id', lineFamilyIdsOf(filterLine));
    else if (filterSection) q = q.eq('section', filterSection);
    if (filterTeam) q = q.eq('team', filterTeam);
    if (filterDept) q = q.eq('department', filterDept);
    q = q.order('name');
    /* 🔴 จำกัดขอบเขตแต่ตัดไม่ได้ = fail-closed ห้ามคิวรีทั้งโรงงาน (จอเขียนบอก) */
    const { data } = scope.blocked ? { data: [] } : await q;
    setEmployees(data || []);
    setLoading(false);
  };

  /* ?load=1 (จอวนหน้า) = กด "ดึงข้อมูล" ให้เองครั้งเดียว หลังทะเบียนไลน์โหลดแล้ว · ไม่มี = เหมือนเดิม (กดเอง) */
  const autoLoadRef = useRef(urlBool('load', false));
  useEffect(() => {
    if (!autoLoadRef.current || !lines.length) return;
    autoLoadRef.current = false;
    load();
  }, [lines]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePrint = async () => {
    // ใช้ชุดข้อมูลเดียวกับตารางบนจอ (msVisibleDefs + empLevelRows) — เดิมพิมพ์จาก skillDefs ทั้งหมด
    // และนับคนที่ไม่มี record เป็นระดับ 0 ("อยู่ระหว่างฝึกอบรม") ทำให้สรุปบนกระดาษไม่ตรงกับ preview
    const empRows = empLevelRows.map((r, i) => ({ ...r, index: i + 1 }));
    const levelCounts = MS_LEVELS.map(lv => [
      ...msVisibleDefs.map((_, si) => empRows.filter(r => r.levels[si] !== null && r.levels[si] === lv.level).length),
      empRows.filter(r => r.overall === lv.level).length,
    ]);
    const [mSig, cSig, aSig, logoData] = await Promise.all([
      makerSig    ? urlToDataUrl(makerSig)    : Promise.resolve(null),
      checkerSig  ? urlToDataUrl(checkerSig)  : Promise.resolve(null),
      approverSig ? urlToDataUrl(approverSig) : Promise.resolve(null),
      urlToDataUrl(docFormSync('multi_skill', {}).logo_url || tsLogoUrl),
    ]);
    const html = buildMultiSkillHtml({ empRows, levelCounts, skillDefs: msVisibleDefs, dept, section, department, headName, maker, checker, approver, totalEmps: empRows.length, makerSigUrl: mSig, checkerSigUrl: cSig, approverSigUrl: aSig, logoUrl: logoData });
    const w = window.open('', '_blank'); if (!w) { toast.error(trI18n("เบราว์เซอร์บล็อก popup — อนุญาต popup สำหรับเว็บนี้ก่อนพิมพ์")); return; }
    w.document.write(html);
    w.document.close();
  };

  const msLevelColor = (lv) => {
    const m = msStyle(lv);
    return { bg: m.bg || 'var(--bg3)', color: m.color || 'var(--muted)' };
  };

  const msCatGroups  = useMemo(() => groupSkillsByCategory(skillDefs), [skillDefs]);
  const msOrderedDefs = useMemo(() => msCatGroups.flatMap(g => g.skills), [msCatGroups]);

  // Filter to only skills where at least one employee has a record
  const msVisibleDefs = useMemo(() => msOrderedDefs.filter(s =>
    employees.some(emp => {
      const sm = {};
      (emp.employee_skills || []).forEach(sk => { sm[sk.skill_name] = sk.score; });
      return sm[s.name] !== undefined;
    })
  ), [msOrderedDefs, employees]);

  const msVisibleGroups = useMemo(() => msCatGroups
    .map(g => ({ ...g, skills: g.skills.filter(s => msVisibleDefs.find(v => v.name === s.name)) }))
    .filter(g => g.skills.length > 0),
  [msCatGroups, msVisibleDefs]);

  // Precompute per-employee levels once (avoids O(n*skills) recalculation on every render)
  const empLevelRows = useMemo(() => employees.map(emp => {
    const sm = Object.fromEntries((emp.employee_skills || []).map(s => [s.skill_name, s.score]));
    // null = N/A (no record or score=0), number = valid level
    const levels = msVisibleDefs.map(s => {
      const score = sm[s.name];
      if (score === undefined || score === 0) return null;
      return scoreToLevel(score);
    });
    const validLevels = levels.filter(l => l !== null && l > 0);
    const overall = validLevels.length
      ? Math.round(validLevels.reduce((a, b) => a + b, 0) / validLevels.length)
      : 0;
    return { emp, levels, overall };
  }), [employees, msVisibleDefs]);

  // Precompute summary counts (avoids O(levels*skills*employees) inline in JSX)
  const summaryCounts = useMemo(() => MS_LEVELS.map(lv => ({
    lv,
    counts: msVisibleDefs.map((_, si) => empLevelRows.filter(r => r.levels[si] !== null && r.levels[si] === lv.level).length),
    total:  empLevelRows.filter(r => r.overall === lv.level).length,
  })), [empLevelRows, msVisibleDefs]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <ScopeUnresolvedNote scope={scope} linesLoaded={lines.length > 0} />
      {/* Filters (UI-STANDARD 2026-09-24 — แถบกรองมาตรฐาน · gap ของ column แทน marginBottom) */}
      <FilterBar style={{ marginBottom: 0 }}>
        <EmpScopeFilters lines={lines} filterSection={filterSection} setFilterSection={setFilterSection} filterLine={filterLine} setFilterLine={setFilterLine} filterTeam={filterTeam} setFilterTeam={setFilterTeam} filterDept={filterDept} setFilterDept={setFilterDept} />
        {/* กรองช่าง/สายสนับสนุนออกเหมือนแท็บสกิล — ต้องเขียนบนจอ (กฎความซื่อสัตย์ของจอ) */}
        <span className="filter-count" title={trI18n('ใบประเมินทักษะออกให้พนักงานหน้างาน — ช่างและสายสนับสนุนไม่เข้าสูตร (กฎ staffKind.js)')}>
          {trI18n("ไม่รวม 🔧 ช่าง / 🗂️ สายสนับสนุน")}
        </span>
        <span className="spacer" />
        <button onClick={load} disabled={loading}
          style={{ padding: '0 20px', background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', borderRadius: 'var(--r-md)', fontWeight: 700, cursor: 'pointer', opacity: loading ? 0.6 : 1 }}>
          {loading ? trI18n('กำลังโหลด...') : trI18n('ดึงข้อมูล')}
        </button>
        {employees.length > 0 && (
          <CsvBtn onClick={() => {
            // header ต้องเป็น msVisibleDefs ชุดเดียวกับ levels ใน empLevelRows —
            // เดิมใช้ skill ทุกตัวเป็น header แต่ค่ามีเฉพาะตัวที่ visible → คอลัมน์เหลื่อมทั้งไฟล์
            downloadCSV(
              'csv_multi_skill',
              `multi_skill_${toLocalDateStr(new Date())}.csv`,
              ['รหัส', 'ชื่อ', 'ตำแหน่ง', trI18n("ส่วนงาน"), 'Team', 'อายุงาน', ...msVisibleDefs.map(s => s.label), 'ทักษะโดยรวม'],
              empLevelRows.map(({ emp, levels, overall }) => [
                emp.employee_id_code || '',
                emp.name || '',
                positionLabel(emp.position),
                emp.section || '',
                emp.team || '',
                calcServiceDuration(emp.start_date),
                ...levels.map(l => l ?? ''),
                overall || '',
              ])
            );
          }} />
        )}
      </FilterBar>

      {employees.length > 0 && (
        <>
          {/* Document header inputs */}
          <div className="card">
            <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--text2)', fontSize: 13 }}>{trI18n('ข้อมูลหัวเอกสาร')}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10 }}>
              {/* 2026-09-07 ฝ่าย/ส่วน/แผนก = <select> จากผังองค์กร (ค่าที่ auto-fill จากไลน์แต่ไม่อยู่ในผัง ยังโชว์เป็นตัวเลือกไม่หายเงียบ) · หัวหน้าแผนก = <PersonSelect> */}
              {[
                { label: trI18n("ฝ่าย"), val: dept,       set: setDept,       opts: divisions.map(d => d.label), plain: true },
                { label: trI18n("ส่วน"), val: section,    set: setSection,    opts: orgSectionsMS },
                { label: trI18n("แผนก"), val: department, set: setDepartment, opts: deptsOfMS(section) },
              ].map(({ label, val, set, opts, plain }) => (
                <div key={label}>
                  <span style={lbSt}>{label}</span>
                  <select value={val} onChange={e => set(e.target.value)} style={{ width: '100%', padding: '6px 10px', borderRadius: 'var(--ctl-r)', fontSize: 13, background: 'var(--bg3-surf)', border: '1px solid var(--border2)', color: 'var(--text)' }}>
                    <option value="">—</option>
                    {val && !opts.includes(val) && <option value={val}>{plain ? val : `${val} ⚠ ${trI18n("ไม่มีในผัง")}`}</option>}
                    {opts.map(o => <option key={o} value={o}>{trI18n(o)}</option>)}
                  </select>
                </div>
              ))}
              <div>
                <span style={lbSt}>{trI18n('หัวหน้าแผนก')}</span>
                <PersonSelect value={headName} roles={['supervisor']} lineIds={filterLine ? [filterLine] : undefined} placeholder={trI18n('ค้นชื่อหัวหน้าแผนก…')}
                  onChange={({ name }) => setHeadName(name)} inputStyle={{ padding: '6px 30px 6px 10px' }} />
              </div>
            </div>

            {/* Signature slots */}
            <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
              {[
                { label: sigLabelsOf('multi_skill', MS_SIG_DEFAULTS)[0], name: maker, setName: setMaker, sig: makerSig, setSig: setMakerSig, autoRole: 'leader' },
                { label: sigLabelsOf('multi_skill', MS_SIG_DEFAULTS)[1], name: checker, setName: setChecker, sig: checkerSig, setSig: setCheckerSig, autoRole: 'supervisor' },
                { label: sigLabelsOf('multi_skill', MS_SIG_DEFAULTS)[2], name: approver, setName: setApprover, sig: approverSig, setSig: setApproverSig, autoRole: 'manager/admin' },
              ].map(({ label, name, setName, sig, setSig, autoRole }) => (
                <div key={label} style={{ border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', padding: 10, background: 'var(--bg2-surf)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={lbSt}>{label}</span>
                    <span style={{ fontSize: 11, color: 'var(--muted)', background: 'var(--bg3)', borderRadius: 'var(--r-xs)', padding: '1px 5px' }}>{autoRole}</span>
                  </div>
                  {/* 2026-09-07 เลือกจาก profiles (<PersonSelect>) — role ตามช่องขึ้นก่อน · เลือกแล้วลายเซ็นตามมาเอง (พิมพ์เองยังได้แต่ติดป้าย) */}
                  <PersonSelect value={name} roles={autoRole.split('/')} lineIds={filterLine ? [filterLine] : undefined} placeholder={trI18n('ชื่อ-นามสกุล')}
                    style={{ marginBottom: 6 }} inputStyle={{ padding: '5px 30px 5px 8px', fontSize: 12 }}
                    onChange={({ name: nm, signature_url }) => { setName(nm); setSig(isSelfName(nm, ctxFullName) ? (signature_url || ctxSigUrl || null) : null); }} />
                  {sig ? (
                    <div style={{ position: 'relative' }}>
                      <img src={sig} alt="sig" style={{ width: '100%', height: 48, objectFit: 'contain', borderRadius: 4, background: '#fff', border: '1px solid var(--border2)' }} />
                      <button onClick={() => { if (sig?.startsWith('blob:')) URL.revokeObjectURL(sig); setSig(null); }}
                        style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(0,0,0,0.5)', border: 'none', color: '#fff', borderRadius: 'var(--r-md)', fontSize: 11, cursor: 'pointer', padding: '1px 5px' }}>✕</button>
                    </div>
                  ) : name && !isSelfName(name, ctxFullName) ? (
                    /* ✍️ ช่องของคนอื่น — ห้ามอัปโหลดรูปลายเซ็นแทนเจ้าตัว · เว้นไว้เซ็นมือบนใบพิมพ์ */
                    <div style={{ height: 48, border: '1px dashed var(--amber-line)', borderRadius: 'var(--r-xs)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: 'var(--amber)', textAlign: 'center', padding: '0 6px' }}>
                      {trI18n("ลายเซ็นใส่ได้เฉพาะเจ้าตัว — ใบพิมพ์จะเว้นช่องให้")} {name} {trI18n("เซ็นมือ")}
                    </div>
                  ) : (
                    <label style={{ display: 'block', cursor: 'pointer' }}>
                      <div style={{ height: 48, border: '1px dashed var(--border2)', borderRadius: 'var(--r-xs)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: 'var(--muted)' }}>
                        {trI18n('อัปโหลดลายเซ็น')}
                      </div>
                      <input type="file" accept="image/*" style={{ display: 'none' }} onChange={async e => {
                        const picked = e.target.files?.[0];
                        e.target.value = '';   // เลือกไฟล์เดิมซ้ำต้องยิง change อีกครั้ง
                        const file = await acceptImageFile(picked);   // ด่านรับรูปจุดเดียว (HEIC → JPEG)
                        if (!file) return;
                        // revoke ของเดิมก่อนสร้างใหม่ — blob URL ที่ไม่ revoke ตรึงไฟล์ในหน่วยความจำจนรีเฟรช
                        if (sig?.startsWith('blob:')) URL.revokeObjectURL(sig);
                        setSig(URL.createObjectURL(file));
                      }} />
                    </label>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Preview */}
          <div className="card" style={{ overflowX: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <span style={{ fontWeight: 700, fontSize: 15 }}>MULTI SKILL OF OPERATORS</span>
                <span style={{ color: 'var(--muted)', fontSize: 12, marginLeft: 10 }}>{employees.length} {trI18n('คน ·')} {skillDefs.length} {trI18n('ทักษะ')}</span>
              </div>
              {canExport && (
                <button onClick={handlePrint} style={{ padding: '7px 14px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'var(--blue-dim)', color: 'var(--blue)', border: '1px solid var(--blue-line)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  Export PDF
                </button>
              )}
            </div>

            {/* Legend */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
              {MS_LEVELS.map(lv => (
                <div key={lv.level} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 'var(--r-md)', background: lv.level > 0 ? lv.bg + "33" : 'var(--bg3)', border: `1px solid ${lv.level > 0 ? lv.border : 'var(--border)'}` }}>
                  <SkillGauge level={lv.level} size={20} />
                  <span style={{ fontSize: 11, color: lv.level > 0 ? lv.color : 'var(--muted)', fontWeight: lv.level > 0 ? 700 : 400 }}>
                    {lv.pct} · {trI18n(lv.label)}
                  </span>
                </div>
              ))}
            </div>

            {vw < 768 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {empLevelRows.map(({ emp, levels, overall }, i) => {
                  const mySkills = msVisibleDefs.filter((_, si) => levels[si] > 0);
                  if (mySkills.length === 0) return null;
                  return (
                    <div key={emp.id} className="card" style={{ padding: '10px 12px' }}>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                        <div style={{ width: 40, height: 40, borderRadius: 'var(--r-md)', background: 'var(--bg3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 16 }}>{(emp.name || '?')[0]}</div>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>{emp.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>{emp.employee_id_code} · {positionLabel(emp.position)}</div>
                        </div>
                        <div style={{ marginLeft: 'auto' }}><SkillGauge level={overall} size={32} /></div>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {mySkills.map((s, idx) => {
                          const si = msVisibleDefs.indexOf(s);
                          const lv = levels[si];
                          const m = msStyle(lv);
                          return (
                            <span key={s.name} style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-xs)', background: m.bg + '55', color: m.color, border: `1px solid ${tint(m.border, 'line')}` }}>
                              {trI18n(s.label)} L{lv}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
            <div ref={pinCols} className="table-sticky" style={{ overflowX: 'auto', position: 'relative' }}>
            <table style={{ minWidth: 220 + msVisibleDefs.length * 44, borderCollapse: 'collapse', fontSize: 12 }}>
              {/* หัว 2 แถว: ตรึงทั้ง <thead> — ตรึงราย th ที่ top 0 เท่ากัน = แถวชื่อทักษะเลื่อนมาทับแถวกลุ่ม */}
              <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                <tr>
                  <th rowSpan={2} style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)', width: 30, textAlign: 'center', position: 'sticky', left: 0, zIndex: 12 }}>#</th>
                  <th rowSpan={2} style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)', minWidth: 120, position: 'sticky', left: 'var(--pin-1, 30px)', zIndex: 12 }}>{trI18n('ชื่อ-สกุล')}</th>
                  <th rowSpan={2} style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)', minWidth: 80, position: 'sticky', left: 'var(--pin-2, 150px)', zIndex: 12 }}>{trI18n('ตำแหน่ง')}</th>
                  {msVisibleGroups.map(g => (
                    <th key={g.key} colSpan={g.skills.length} style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: `${tint(g.color, 'dim')}`, color: g.color, textAlign: 'center' }}>
                      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.04em' }}>{g.icon} {trI18n(g.label)}</div>
                      {g.desc && <div style={{ fontSize: 11, fontWeight: 400, color: g.color, opacity: 0.75, marginTop: 1 }}>{trI18n(g.desc)}</div>}
                    </th>
                  ))}
                  <th rowSpan={2} style={{ border: '1px solid var(--border2)', padding: '4px 3px', background: 'var(--green-dim)', color: 'var(--green)', width: 44, textAlign: 'center', fontSize: 11, verticalAlign: 'bottom' }}>{trI18n('ทักษะโดยรวม')}</th>
                </tr>
                <tr>
                  {msVisibleDefs.map((s, si) => {
                    const g = msVisibleGroups.find(g => g.skills.find(sk => sk.name === s.name));
                    const firstInGroup = g && g.skills[0].name === s.name;
                    return (
                      <th key={s.name} style={{
                        minWidth: 56, maxWidth: 70, textAlign: 'center', fontSize: 11, verticalAlign: 'bottom',
                        padding: '4px 3px 6px', border: '1px solid var(--border2)', background: 'var(--bg3)',
                        borderLeft: firstInGroup ? `2px solid ${tint(g.color, 'line')}` : undefined,
                      }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                          <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: s.color || (g?.color || '#888'), flexShrink: 0 }} />
                          <span style={{ wordBreak: 'break-word', lineHeight: 1.3, whiteSpace: 'normal' }}>{trI18n(s.label)}</span>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {empLevelRows.map(({ emp, levels, overall }, i) => (
                  <tr key={emp.id}>
                    <td style={{ border: '1px solid var(--border2)', textAlign: 'center', color: 'var(--muted)', fontSize: 11, position: 'sticky', left: 0, zIndex: 2, background: 'var(--bg)' }}>{i+1}</td>
                    <td style={{ border: '1px solid var(--border2)', padding: '3px 5px', fontWeight: 500, position: 'sticky', left: 'var(--pin-1, 30px)', zIndex: 2, background: 'var(--bg)' }}>{emp.name}</td>
                    <td style={{ border: '1px solid var(--border2)', padding: '3px 5px', fontSize: 11, color: 'var(--text2)', position: 'sticky', left: 'var(--pin-2, 150px)', zIndex: 2, background: 'var(--bg)' }}>{emp.position || ''}</td>
                    {levels.map((lv, si) => {
                      const s = msVisibleDefs[si];
                      const g = msVisibleGroups.find(g => g.skills.find(sk => sk.name === s.name));
                      const firstInGroup = g && g.skills[0].name === s.name;
                      return (
                        <td key={si} style={{ border: '1px solid var(--border2)', textAlign: 'center', padding: '4px 2px', borderLeft: firstInGroup ? `2px solid ${tint(g.color, 'dim')}` : undefined }}>
                          {lv === null
                            ? <span style={{ color: 'var(--border2)', fontSize: 11 }}>—</span>
                            : <SkillGauge level={lv} size={30} />}
                        </td>
                      );
                    })}
                    <td style={{ border: '1px solid var(--border2)', textAlign: 'center', padding: '4px 2px', background: overall > 0 ? msStyle(overall).bg + "22" : '' }}>
                      <SkillGauge level={overall} size={30} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            )}

            {/* Summary count table */}
            <div style={{ marginTop: 16 }}>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8, color: 'var(--text2)' }}>{trI18n('สรุปจำนวนพนักงานแยกตามระดับ')}</div>
              <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr>
                    <th rowSpan={2} style={{ border: '1px solid var(--border2)', padding: '4px 8px', background: 'var(--bg3)', minWidth: 60 }}>{trI18n('ระดับ')}</th>
                    <th rowSpan={2} style={{ border: '1px solid var(--border2)', padding: '4px 8px', background: 'var(--bg3)', minWidth: 120 }}>{trI18n('ความหมาย')}</th>
                    {msVisibleGroups.map(g => (
                      <th key={g.key} colSpan={g.skills.length} style={{ border: '1px solid var(--border2)', padding: '3px 4px', background: `${tint(g.color, 'dim')}`, color: g.color, textAlign: 'center', fontSize: 11, fontWeight: 800 }}>
                        {g.icon} {trI18n(g.label)}
                      </th>
                    ))}
                    <th rowSpan={2} style={{ border: '1px solid var(--border2)', padding: '4px 3px', background: 'var(--green-dim)', color: 'var(--green)', width: 68, textAlign: 'center', fontSize: 11 }}>{trI18n('รวม')}</th>
                  </tr>
                  <tr>
                    {msVisibleDefs.map(s => (
                      <th key={s.name} style={{ border: '1px solid var(--border2)', padding: '4px 3px', background: 'var(--bg3)', width: 44, textAlign: 'center', fontSize: 11 }}>{trI18n(s.label)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {summaryCounts.map(({ lv, counts, total }) => {
                    const c = msLevelColor(lv.level);
                    return (
                      <tr key={lv.level}>
                        <td style={{ border: '1px solid var(--border2)', textAlign: 'center', padding: '4px 6px', background: lv.level > 0 ? lv.bg + "33" : '' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                            <SkillGauge level={lv.level} size={22} />
                            <span style={{ fontSize: 11, color: 'var(--muted)' }}>{lv.pct}</span>
                          </div>
                        </td>
                        <td style={{ border: '1px solid var(--border2)', padding: '3px 8px', fontSize: 11, color: 'var(--text2)' }}>{trI18n(lv.label)}</td>
                        {counts.map((cnt, i) => (
                          <td key={i} style={{ border: '1px solid var(--border2)', textAlign: 'center', fontWeight: cnt > 0 ? 700 : 400, color: cnt > 0 ? (lv.level > 0 ? c.color : 'var(--muted)') : 'var(--muted)' }}>
                            {cnt || ''}
                          </td>
                        ))}
                        <td style={{ border: '1px solid var(--border2)', textAlign: 'center', fontWeight: 700, color: total > 0 ? 'var(--green)' : 'var(--muted)' }}>{total || ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </div>
          </div>
        </>
      )}

      {!loading && employees.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>
          {trI18n("เลือกไลน์และกด \"ดึงข้อมูล\" เพื่อแสดง")} Multi-Skill Matrix
        </div>
      )}
    </div>
  );
}
