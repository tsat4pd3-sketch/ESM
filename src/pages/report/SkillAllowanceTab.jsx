/* 📋 แท็บ `SkillAllowanceTab` ของหน้า /report (แยกจาก `src/pages/Report.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · สลับแท็บอยู่ที่ Report.jsx */
import { useContext, useState, useMemo, useEffect, useRef } from 'react';
import { CHECKIN_UNIT_COLS, logSectionOf, logTeamOf } from '../../utils/checkinUnit';
import { supabase } from '../../supabaseClient';
import { headScopeLineIds, lineHeadsOf } from '../../utils/lineHeads';   // 👨‍🔧 หัวหน้างานของไลน์ (หลายคน/หลายกะ)
import { buildScheduleMaps } from '../../utils/shiftAssign';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import { withDocFoot, siteCompanyName } from '../../utils/docForms';
import { can } from '../../utils/permissions';
import { getLineFamilyNames } from '../../utils/lineHierarchy';
import LineSelect from '../../components/LineSelect';
import { useOrgTeams } from '../../utils/useOrgSections';
import { LINE_COLUMNS } from '../../utils/useProductionLines';
import PersonSelect from '../../components/PersonSelect';
import CostCenterSelect from '../../components/CostCenterSelect';
import FilterBar from '../../components/FilterBar';
import { ALL } from '../../utils/filterLabels';
import { urlParam, urlBool } from '../../utils/urlInit';
import { tr as trI18n } from '../../utils/i18n';
import { getWorkDate } from '../../utils/workDate';
import { CsvBtn, THAI_MONTHS, downloadCSV, fetchAllRows, formLogo, urlPeriod, urlTeam, useScopeOf } from './shared';

const SHIFT_DEFS = [
  { key: 'day',   label: '01' },
  { key: 'night', label: '02' },
];

export function SkillAllowanceTab() {
  const teams = useOrgTeams(); // 2026-09-07 ทีม A/B/C จาก org_nodes (fallback A/B/C)
  const { role, lineId: userLineId, sections: scopeSecs = [], scopeIdx } = useContext(UserContext);
  const canExport = can('report', 'export', role);
  const today = new Date();
  const [year,   setYear]   = useState(today.getFullYear());
  const [month,  setMonth]  = useState(today.getMonth() + 1);
  const [period, setPeriod] = useState(() => urlPeriod(1)); // 1=วันที่ 1-15, 2=วันที่ 16-31
  const [line,   setLine]   = useState(() => urlParam('line') ?? '');
  const [section, setSection] = useState('');
  const [team,   setTeam]   = useState(urlTeam);
  const [lines,     setLines]     = useState([]);
  const scope = useScopeOf(lines);            // 🔭 ขอบเขตของบัญชี — ของกลางตัวเดียวทั้งไฟล์
  const [skillDefs, setSkillDefs] = useState([]);
  const [rows,   setRows]   = useState([]); // [{emp, shifts:{day:{},night:{}}}]
  const [loading, setLoading] = useState(false);

  const workTypes = useMemo(() => [...new Set(skillDefs.filter(sd => sd.category === 'allowance_skill' && sd.allowance_type).map(sd => sd.allowance_type))].sort(), [skillDefs]);
  const [workType,   setWorkType]   = useState(() => urlParam('wtype') ?? '');
  const [costCenter, setCostCenter] = useState('');
  const [rightsDay,   setRightsDay]   = useState('');
  const [rightsNight, setRightsNight] = useState('');
  const [signerHead,    setSignerHead]    = useState('');
  const [signerManager, setSignerManager] = useState('');
  const [signerTA,       setSignerTA]      = useState('');
  const [signerHRM,      setSignerHRM]     = useState('');

  useEffect(() => {
    // 🔸 จุดเดียวที่ยังยิงเอง — ต้องการ `head_name` ซึ่ง**ไม่ได้อยู่ใน LINE_COLUMNS** (ไม่มี dropdown ไหนใช้)
    //    ถ้าวันหลังมีหน้าที่ 2 ต้องการ head_name → เติมเข้า LINE_COLUMNS + bump คีย์ แล้วสลับมาใช้ loadLinesRes()
    supabase.from('production_lines').select(`${LINE_COLUMNS}, head_name`).order('name')
      .then(({ data }) => setLines(data || []));
    supabase.from('skill_definitions').select('category, allowance_type').eq('category', 'allowance_skill')
      .then(({ data }) => setSkillDefs(data || []));
  }, []);

  /* 👨‍🔧 หัวหน้างานของไลน์ที่เลือก — **ของจริงจากทะเบียนพนักงาน** (28/10 · feedback user)
     *"ไลน์นึงมีหัวหน้าได้ 2-3 คน แล้วแต่ว่ามีกี่กะ"* ⇒ `production_lines.head_name` ช่องเดียวตอบไม่ได้
     กฎอยู่ใน utils/lineHeads.js ที่เดียว (จอตั้งค่าไลน์ใช้ชุดเดียวกัน) */
  const [headEmps, setHeadEmps] = useState([]);
  const [headProfiles, setHeadProfiles] = useState([]);
  const [headSched, setHeadSched] = useState([]);
  const lineObjSel = useMemo(() => lines.find(l => l.name === line) || null, [lines, line]);
  useEffect(() => {
    let alive = true;                       // กฎข้อ 4: await แล้ว setState ต้องมี guard
    if (!lineObjSel) { setHeadEmps([]); setHeadProfiles([]); setHeadSched([]); return undefined; }
    /* 🔴 ต้องครอบไลน์ลูกด้วย — หัวหน้าที่ดูแลไลน์แม่อาจสังกัดไลน์ลูก (headScopeLineIds อธิบายไว้) */
    const ids = headScopeLineIds(lines, lineObjSel.id);
    (async () => {
      const [{ data: he }, { data: pf }, { data: sc }] = await Promise.all([
        supabase.from('employees').select('id, name, position, team, line_id').eq('is_active', true).in('line_id', ids),
        // บัญชีผู้ใช้ = ตอบ "ดูแลไลน์ไหน" เท่านั้น · role ไม่ใช่ตำแหน่งงาน (กฎ CLAUDE.md)
        supabase.from('profiles').select('full_name, role, team, line_id, employee_id').in('role', ['leader', 'supervisor']),
        supabase.from('shift_schedules').select('*').eq('work_date', getWorkDate()),
      ]);
      if (!alive) return;
      setHeadEmps(he || []); setHeadProfiles(pf || []); setHeadSched(sc || []);
    })();
    return () => { alive = false; };
  }, [lineObjSel, lines]);
  const headMaps = useMemo(() => buildScheduleMaps(headSched, lines), [headSched, lines]);
  const lineHeads = useMemo(() => lineHeadsOf({
    lineId: lineObjSel?.id, lines, employees: headEmps, profiles: headProfiles,
    maps: headSched.length ? headMaps : null,
    legacyName: lineObjSel?.head_name || '',
  }), [lineObjSel, lines, headEmps, headProfiles, headSched, headMaps]);
  /* ตัวเลือกที่ "ตรงกับใบที่กำลังออก" — เลือกทีมไว้ = เหลือหัวหน้าของทีมนั้น · ไม่เลือก = ทั้งหมด */
  const headChoices = useMemo(() => (
    team ? lineHeads.rows.filter(r => r.team === team) : lineHeads.rows
  ), [lineHeads, team]);

  // ดึง Cost Center และหัวหน้างาน จากไลน์ที่เลือกอัตโนมัติ (ยังแก้ไขเองได้ถ้าต้องการ)
  useEffect(() => {
    const lineObj = lines.find(l => l.name === line);
    // ไลน์ย่อยที่ไม่ได้ตั้ง cost center/หัวหน้าเอง → ตกทอดจากไลน์แม่ (pattern เดียวกับ MtnRepair)
    // เดิมไม่ fallback → HDF1/HDF2 ที่ยังไม่กรอก ทำให้ช่องหัวหน้าในใบค่าฝีมือโล่ง ทั้งที่ไลน์แม่มีชื่ออยู่
    const parentObj = lineObj?.parent_line_name ? lines.find(l => l.name === lineObj.parent_line_name) : null;
    setCostCenter(lineObj?.cost_center || parentObj?.cost_center || '');
  }, [line, lines]);

  /* 🔴 เติมชื่อหัวหน้าให้เองเฉพาะตอน "ไม่กำกวม" — ใบมีช่องเซ็นช่องเดียว
     เหลือคนเดียว (หรือเลือกทีมแล้วเหลือคนเดียว) = เติมให้ · มากกว่านั้น = **เว้นว่างแล้วให้คนเลือก**
     เดาให้เองตอนมี 2-4 คน = ใบถูกเซ็นชื่อผิดกะโดยไม่มีใครรู้ (ของเดิมเติมจาก head_name ช่องเดียวเสมอ) */
  useEffect(() => {
    if (headChoices.length === 1) { setSignerHead(headChoices[0].name); return; }
    if (!headChoices.length) { setSignerHead(lineHeads.legacyName || ''); return; }
    setSignerHead('');
  }, [headChoices, lineHeads.legacyName]);

  // ดึงชื่อผู้อนุมัติ ประจำส่วนงานอัตโนมัติ (ยังแก้ไขเองได้ถ้าต้องการ)
  useEffect(() => {
    const lineObj = lines.find(l => l.name === line);
    const sec = lineObj?.section;
    if (!sec) {
      setSignerManager(''); setSignerTA(''); setSignerHRM('');
      return;
    }
    supabase.from('section_signers').select('*').eq('section', sec).maybeSingle()
      .then(({ data }) => {
        setSignerManager(data?.manager_name || '');
        setSignerTA(data?.ta_name || '');
        setSignerHRM(data?.hrm_name || '');
      });
  }, [line, lines]);

  // ช่วงวันตามงวด
  const periodDays = () => {
    const daysInMonth = new Date(year, month, 0).getDate();
    if (period === 1) return Array.from({ length: 15 }, (_, i) => i + 1);       // 1-15
    return Array.from({ length: daysInMonth - 15 }, (_, i) => i + 16);           // 16-end
  };

  // mandatory scope: null = ไม่จำกัด · leader → ครอบครัวไลน์ตัวเอง · role ที่ถูกจำกัด sections → ไลน์ในส่วนงานที่อยู่ใน scope
  const scopedLineNames = useMemo(
    () => (scope.unlimited ? null : scope.names ? [...scope.names] : null),   // 🔭 ของกลาง (hook ด้านบน)
    [scope]);

  const load = async () => {
    if (!workType) { toast.error(trI18n("เลือก \"ประเภทงาน\" ก่อนดึงข้อมูล")); return; } // เดิม query ด้วย '' ได้ผลว่างโดยไม่บอกสาเหตุ
    setLoading(true);
    const days = periodDays();
    const startDate = `${year}-${String(month).padStart(2,'0')}-${String(days[0]).padStart(2,'0')}`;
    const endDate   = `${year}-${String(month).padStart(2,'0')}-${String(days[days.length-1]).padStart(2,'0')}`;

    // หา station ที่มี skill_allowance=true และตรงกับประเภทค่าฝีมือที่เลือก
    let stQ = supabase.from('workstations').select('id, station_name, line_name')
      .eq('skill_allowance', true)
      .eq('skill_allowance_type', workType);
    // mandatory scope ก่อน — จำกัดสถานีให้อยู่ในไลน์ที่ user ดูแลเท่านั้น (fail-closed ถ้า scope ว่าง)
    if (scopedLineNames) stQ = stQ.in('line_name', scopedLineNames.length ? scopedLineNames : ['__none__']);
    // เลือกไลน์ = ทั้งครอบครัวไลน์ (หลัก↔ย่อย) — สถานีค่าฝีมืออาจถูก set ไว้ที่ไลน์ย่อยของไลน์ที่เลือก
    if (line) {
      const fam = getLineFamilyNames(lines, line);
      stQ = stQ.in('line_name', fam.length ? fam : [line]);
    }
    const { data: stations } = await stQ;
    if (!stations?.length) { setRows([]); setLoading(false); return; }

    const stationIds = stations.map(s => String(s.id));

    // หาใบเซอร์ค่าฝีมือที่ผูกกับประเภทงานนี้ และพนักงานที่มีใบเซอร์นั้น (score > 0 = มี)
    const { data: certSkills } = await supabase
      .from('skill_definitions')
      .select('name')
      .eq('category', 'allowance_skill')
      .eq('allowance_type', workType);
    const certNames = (certSkills || []).map(s => s.name);

    let certifiedEmpIds = null; // null = ไม่มีใบเซอร์ผูกไว้ → ไม่กรอง (รองรับข้อมูลก่อนมีระบบใบเซอร์)
    if (certNames.length > 0) {
      const { data: certHolders } = await supabase
        .from('employee_skills')
        .select('employee_id')
        .in('skill_name', certNames)
        .gt('score', 0);
      certifiedEmpIds = new Set((certHolders || []).map(c => c.employee_id));
    }

    // logs ที่ qualify — แบ่งหน้าดึงให้ครบ (โดนตัดที่ 1000 = คนหายจากใบค่าฝีมือ = ไม่ได้เงิน)
    const logs = await fetchAllRows(() => supabase
      .from('daily_production_logs')
      .select(`work_date, employee_id, assigned_line, shift, ${CHECKIN_UNIT_COLS}, employees(employee_id_code, name, section, team)`)
      .gte('work_date', startDate)
      .lte('work_date', endDate)
      .eq('is_present', true)
      .eq('has_helmet', true)
      .eq('has_boots', true)
      .eq('has_gloves', true)
      .in('assigned_line', stationIds)
      .order('work_date').order('employee_id').order('id'));

    // group by employee, แยกตามกะ (day=กะ01 / night=กะ02)
    const empMap = {};
    (logs || []).forEach(log => {
      const empId = log.employee_id;
      const day   = parseInt(log.work_date.split('-')[2]);
      const shift = log.shift === 'night' ? 'night' : 'day';
      /* 📸 ทับด้วยสังกัด ณ วันนั้น — ใบย้อนหลังต้องขึ้นส่วนงาน/ทีมของตอนนั้น ไม่ใช่ของวันนี้ */
      if (!empMap[empId]) empMap[empId] = { emp: { ...log.employees, section: logSectionOf(log), team: logTeamOf(log) }, shifts: { day: {}, night: {} } };
      empMap[empId].shifts[shift][day] = true;
    });

    const result = Object.entries(empMap)
      .filter(([empId]) => certifiedEmpIds === null || certifiedEmpIds.has(empId))
      .map(([, r]) => r)
      .filter(r => section ? r.emp?.section === section : true)
      .filter(r => team ? r.emp?.team === team : true)
      .sort((a, b) => (a.emp?.name || '').localeCompare(b.emp?.name || '', 'th'));

    setRows(result);
    setLoading(false);
  };

  /* ?load=1 (จอวนหน้า) = กด "ดึงข้อมูล" ให้เองครั้งเดียว หลังทะเบียนไลน์โหลดแล้ว · ค่าฝีมือต้องมี ?wtype= ด้วย ไม่มี = ไม่โหลดเอง · ไม่มี = เหมือนเดิม (กดเอง) */
  const autoLoadRef = useRef(urlBool('load', false));
  useEffect(() => {
    if (!autoLoadRef.current || !lines.length || !workType) return;
    autoLoadRef.current = false;
    load();
  }, [lines, workType]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePrint = async () => {
    const days = periodDays();
    const dStr = `${days[0]}-${days[days.length-1]}`;
    const sectionLabel = section || (line ? `${trI18n("ไลน์")} ${line}` : 'ทุกไลน์');
    const logoDataUrl = await formLogo('skill_pay_summary');

    // จำนวนแถวทั้งหมด เทียบกับความสูงที่ 1 หน้า A4 แนวนอนรับได้
    // ถ้าเกินไม่มาก (<=25%) ให้ย่อขนาดตัวอักษร/ระยะห่างเพื่อให้พอดี 1 หน้า
    // ถ้าเกินมากกว่า 25% ปล่อยให้ไหลไปหน้า 2 ตามธรรมชาติ (thead/tfoot จะพิมพ์ซ้ำทุกหน้า)
    const rowCount = rows.length * SHIFT_DEFS.length + SHIFT_DEFS.length;
    const baseRows = 30;
    let scale = 1;
    if (rowCount > baseRows) {
      const overflowRatio = rowCount / baseRows;
      scale = overflowRatio <= 1.25 ? baseRows / rowCount : 0.8;
    }
    const fz   = (px) => `${Math.round(px * scale * 10) / 10}px`;
    const padV = (px) => `${Math.round(px * scale * 10) / 10}px`;

    const totalCols = 9 + days.length;
    const fixedColPct = { no: 3, idCard: 7, name: 14, shift: 3, total: 4, sigEmp: 8, taCheck: 9, sigTA: 7, note: 6 };
    const dayColPct = (100 - Object.values(fixedColPct).reduce((a,b)=>a+b,0)) / days.length;

    const colgroup = `
      <col style="width:${fixedColPct.no}%"/>
      <col style="width:${fixedColPct.idCard}%"/>
      <col style="width:${fixedColPct.name}%"/>
      <col style="width:${fixedColPct.shift}%"/>
      ${days.map(() => `<col style="width:${dayColPct}%"/>`).join('')}
      <col style="width:${fixedColPct.total}%"/>
      <col style="width:${fixedColPct.sigEmp}%"/>
      <col style="width:${fixedColPct.taCheck}%"/>
      <col style="width:${fixedColPct.sigTA}%"/>
      <col style="width:${fixedColPct.note}%"/>`;

    const tableRows = rows.map((r, i) => SHIFT_DEFS.map((sd, si) => {
      const dayCells = days.map(d =>
        `<td style="text-align:center;border:1px solid #333;font-size:${fz(11)};padding:${padV(2)} 2px">${r.shifts[sd.key][d] ? '1' : ''}</td>`
      ).join('');
      const total = Object.keys(r.shifts[sd.key]).length;
      return `
        <tr>
          ${si === 0 ? `
          <td rowspan="2" style="text-align:center;border:1px solid #333;font-size:${fz(11)};padding:${padV(2)} 2px">${i+1}</td>
          <td rowspan="2" style="border:1px solid #333;white-space:nowrap;padding:${padV(2)} 4px;font-size:${fz(11)}">${r.emp?.employee_id_code || ''}</td>
          <td rowspan="2" style="border:1px solid #333;padding:${padV(2)} 4px;font-size:${fz(11)};overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${r.emp?.name || ''}</td>` : ''}
          <td style="text-align:center;border:1px solid #333;font-size:${fz(11)};padding:${padV(2)} 2px">${sd.label}</td>
          ${dayCells}
          <td style="text-align:center;border:1px solid #333;font-weight:bold;font-size:${fz(11)};padding:${padV(2)} 2px">${total}</td>
          ${si === 0 ? `
          <td rowspan="2" style="border:1px solid #333"></td>
          <td rowspan="2" style="border:1px solid #333"></td>
          <td rowspan="2" style="border:1px solid #333"></td>
          <td rowspan="2" style="border:1px solid #333"></td>` : ''}
        </tr>`;
    }).join('')).join('');

    const sumRows = SHIFT_DEFS.map((sd, si) => {
      const daySumRow = days.map(d => {
        const cnt = rows.filter(r => r.shifts[sd.key][d]).length;
        return `<td style="text-align:center;border:1px solid #333;font-size:${fz(11)};padding:${padV(2)} 2px">${cnt || 0}</td>`;
      }).join('');
      const total = rows.reduce((s,r) => s + Object.keys(r.shifts[sd.key]).length, 0);
      return `
        <tr style="background:#f0f0f0;font-weight:bold">
          ${si === 0 ? `<td rowspan="2" colspan="3" style="text-align:center;border:1px solid #333;font-size:${fz(11)};padding:${padV(2)} 2px">รวม</td>` : ''}
          <td style="text-align:center;border:1px solid #333;font-size:${fz(11)};padding:${padV(2)} 2px">${sd.label}</td>
          ${daySumRow}
          <td style="text-align:center;border:1px solid #333;font-size:${fz(11)};padding:${padV(2)} 2px">${total}</td>
        </tr>`;
    }).join('');

    const headerBlock = `
      <div style="text-align:right;font-size:${fz(12)};margin-bottom:2px">${trI18n('ฟอร์ม 2')}</div>
      <table style="border:none;margin-bottom:${padV(6)};width:100%">
        <tr>
          <td style="border:1px solid #333;width:230px;padding:${padV(6)};vertical-align:middle">
            <div style="display:flex;align-items:center;gap:8px">
              <div style="width:${Math.round(44*scale)}px;flex-shrink:0">${logoDataUrl ? `<img src="${logoDataUrl}" style="width:${Math.round(40*scale)}px;height:auto"/>` : ''}</div>
              <div style="font-size:${fz(12)};font-weight:bold">${siteCompanyName(trI18n('บริษัทไทยซัมมิทโอโตโมทีฟ จำกัด'))}</div>
            </div>
          </td>
          <td style="border:none;text-align:center">
            <div style="font-size:${fz(16)};font-weight:bold">ใบสรุปการปฏิบัติงานค่าฝีมือประเภท${workType}</div>
          </td>
        </tr>
      </table>
      <div style="margin-bottom:2px;text-align:center;font-size:${fz(13)}">ประจำงวด วันที่ ${dStr} เดือน ${THAI_MONTHS[month]} ปี ${year + 543}</div>
      <div style="margin-bottom:${padV(8)};text-align:center;font-size:${fz(13)}">ส่วนงาน ${sectionLabel} Cost Center ${costCenter}</div>
      <div style="margin-bottom:${padV(8)};font-size:${fz(12)};line-height:1.6">
        สิทธิ์ที่ได้รับ &nbsp; กะ 01 &nbsp;&nbsp; ${rightsDay || '   '} &nbsp;&nbsp; คน<br/>
        &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; กะ 02 &nbsp;&nbsp; ${rightsNight || '   '} &nbsp;&nbsp; คน
      </div>`;

    const footerBlock = `
      <div style="margin-top:${padV(10)};font-size:${fz(11)};line-height:1.6">
        <strong>{trI18n('หมายเหตุ :')}</strong><br/>
        1. วันที่ 1-15 จะจ่ายในงวดวันที่ 22 ของทุกเดือน<br/>
        2. วันที่ 16-31 จะจ่ายในงวดวันที่ 7 ของทุกเดือน<br/>
        3. กรณีใบ Certification ขาดอายุจะถูกระงับการจ่ายค่าฝีมือ<br/>
        4. พนักงานมีสิทธิ์ได้รับค่าฝีมือต้องปฏิบัติงานครบ 8 ชั่วโมง / วัน<br/>
        5. หลักเกณฑ์การจ่ายค่าฝีมือ ตามประกาศที่ SVP.051/2566
      </div>
      <table style="margin-top:${padV(16)};width:100%">
        <tr>
          ${[
            ['หัวหน้างาน', signerHead],
            ['ผู้จัดการต้นสังกัด', signerManager],
            ['เจ้าหน้าที่ TA', signerTA],
            ['ผู้จัดการส่วน HRM', signerHRM],
          ].map(([label, name]) => `
            <td style="border:1px solid #333;width:25%;text-align:center;padding:${padV(8)} 4px;vertical-align:bottom">
              <div style="font-size:${fz(11)};margin-bottom:2px">${trI18n('บันทึกโดย')}</div>
              <div style="border-bottom:1px dotted #333;height:${Math.round(24*scale)}px;margin-bottom:4px"></div>
              <div style="font-size:${fz(11)}">${name ? `(${name})` : '( &nbsp; )'}</div>
              <div style="font-size:${fz(10)};color:#555">${label}</div>
            </td>`).join('')}
        </tr>
      </table>`;

    const html = `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8"/>
<title>ใบสรุปค่าฝีมือ ${THAI_MONTHS[month]} ${year + 543}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Sarabun', sans-serif; font-size: ${fz(13)}; background: #fff; color: #000; }
  table.main { border-collapse: collapse; width: 100%; table-layout: fixed; }
  th { border: 1px solid #333; background: #f0f0f0; text-align: center; padding: ${padV(3)} 2px; font-size: ${fz(11)}; }
  @media print {
    @page { size: A4 landscape; margin: 6mm; }
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
<table class="main">
  <colgroup>${colgroup}</colgroup>
  <thead>
    <tr><th colspan="${totalCols}" style="border:none;background:#fff;padding:0;text-align:left">${headerBlock}</th></tr>
    <tr>
      <th rowspan="2">${trI18n('ลำดับ')}</th>
      <th rowspan="2">${trI18n('เลขที่บัตรพนักงาน')}</th>
      <th rowspan="2">${trI18n('ชื่อ - สกุล')}</th>
      <th rowspan="2">${trI18n('กะ')}</th>
      <th colspan="${days.length}">เดือน ${THAI_MONTHS[month]}</th>
      <th rowspan="2">${trI18n('รวม')}</th>
      <th rowspan="2">${trI18n('ลายเซ็นพนักงาน')}</th>
      <th rowspan="2">${trI18n('TA ตรวจสอบการทำงาน')}</th>
      <th rowspan="2">${trI18n('ลายเซ็น TA')}</th>
      <th rowspan="2">${trI18n('หมายเหตุ')}</th>
    </tr>
    <tr>
      ${days.map(d => `<th>${d}</th>`).join('')}
    </tr>
  </thead>
  <tfoot>
    <tr><td colspan="${totalCols}" style="border:none;padding:0">${footerBlock}</td></tr>
  </tfoot>
  <tbody>
    ${tableRows}
    ${sumRows}
  </tbody>
</table>
<script>window.onload = () => { window.print(); }</script>
</body>
</html>`;

    const w = window.open('', '_blank');
    w.document.write(withDocFoot(html, 'skill_pay_summary'));
    w.document.close();
  };

  const days = periodDays();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Filters — UI-STANDARD 2026-09-24: ขอบเขต → ช่วงเวลา → spacer → ปุ่ม */}
      <FilterBar style={{ marginBottom: 0 }}>
        {/* 2026-09-07 อ่านทะเบียนไลน์ผ่าน <LineSelect> — คง pre-filter scope (scopedLineNames) เดิม */}
        <LineSelect lines={scopedLineNames ? lines.filter(l => scopedLineNames.includes(l.name)) : lines} value={line} placeholder={ALL.line}
          onChange={setLine} />
        <select value={team} onChange={e => setTeam(e.target.value)}>
          <option value="">{trI18n(ALL.team)}</option>
          {teams.map(t => <option key={t} value={t}>Team {t}</option>)}{/* 2026-09-07 ทีมจากผังองค์กร (useOrgTeams) */}
        </select>
        <span className="filter-label">{trI18n('ปี')}</span>
        <select value={year} onChange={e => setYear(Number(e.target.value))}>
          {[today.getFullYear()-1, today.getFullYear(), today.getFullYear()+1].map(y => (
            <option key={y} value={y}>{y + 543}</option>
          ))}
        </select>
        <span className="filter-label">{trI18n('เดือน')}</span>
        <select value={month} onChange={e => setMonth(Number(e.target.value))}>
          {THAI_MONTHS.slice(1).map((m, i) => <option key={i+1} value={i+1}>{trI18n(m)}</option>)}
        </select>
        <span className="filter-label">{trI18n('งวด')}</span>
        <select value={period} onChange={e => setPeriod(Number(e.target.value))}>
          <option value={1}>{trI18n('งวด 1 (วันที่ 1-15)')}</option>
          <option value={2}>{trI18n('งวด 2 (วันที่ 16-สิ้นเดือน)')}</option>
        </select>
        <span className="spacer" />
        <button onClick={load} disabled={loading}
          style={{ padding: '0 20px', background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', borderRadius: 'var(--r-md)', fontWeight: 700, cursor: 'pointer', opacity: loading ? 0.6 : 1 }}>
          {loading ? trI18n('กำลังโหลด...') : trI18n('ดึงข้อมูล')}
        </button>
        {rows.length > 0 && (
          <span className="filter-count" style={{ fontStyle: 'italic' }}>{trI18n('กด Export ด้านล่างเพื่อพิมพ์')}</span>
        )}
        {rows.length > 0 && (
          <CsvBtn onClick={() => {
            const daysArr = periodDays();
            const csvRows = [];
            rows.forEach(r => {
              SHIFT_DEFS.forEach(sd => {
                csvRows.push([
                  r.emp?.employee_id_code || '',
                  r.emp?.name || '',
                  r.emp?.section || '',
                  r.emp?.team || '',
                  sd.label,
                  ...daysArr.map(d => r.shifts[sd.key][d] ? '1' : ''),
                  Object.keys(r.shifts[sd.key]).length,
                ]);
              });
            });
            downloadCSV(
              'csv_skill_allowance',
              `skill_allowance_${year}_${String(month).padStart(2,'0')}_p${period}.csv`,
              ['รหัสพนักงาน', 'ชื่อ', trI18n("ส่วนงาน"), 'Team', trI18n("กะ"), ...daysArr.map(d => String(d)), 'รวมวัน'],
              csvRows
            );
          }} />
        )}
      </FilterBar>

      {/* รายละเอียดเอกสาร */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{trI18n('ประเภทงาน')}</div>
          <select value={workType} onChange={e => setWorkType(e.target.value)} style={{ width: 'auto', padding: '6px 10px', borderRadius: 'var(--ctl-r)', fontSize: 13 }}>
            <option value="">{trI18n('— เลือกประเภท —')}</option>
            {workTypes.map(w => <option key={w} value={w}>{trI18n(w)}</option>)}
          </select>
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>Cost Center</div>
          {/* 2026-09-08: <CostCenterSelect> จากทะเบียน cost_centers (Main) แทน input+datalist — ค่าพิมพ์หัวใบ ยัง override ได้
              history = รหัสที่ตั้งไว้ในทะเบียนไลน์ (ยังไม่ลงทะเบียนก็เลือกได้ กลุ่ม 📜) · เติมอัตโนมัติจากไลน์ที่เลือกเหมือนเดิม */}
          <CostCenterSelect value={costCenter} history={[...new Set(lines.map(l => l.cost_center).filter(Boolean))]}
            onChange={r => setCostCenter(r.code)} style={{ width: 200 }} inputStyle={{ padding: '6px 10px', fontSize: 13 }} />
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{trI18n('สิทธิ์ที่ได้รับ กะ 01 (คน)')}</div>
          <input value={rightsDay} onChange={e => setRightsDay(e.target.value)} placeholder="-"
            style={{ padding: '6px 10px', borderRadius: 'var(--ctl-r)', fontSize: 13, width: 70 }} />
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{trI18n('สิทธิ์ที่ได้รับ กะ 02 (คน)')}</div>
          <input value={rightsNight} onChange={e => setRightsNight(e.target.value)} placeholder="-"
            style={{ padding: '6px 10px', borderRadius: 'var(--ctl-r)', fontSize: 13, width: 70 }} />
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{trI18n('บันทึกโดย (หัวหน้างาน)')}</div>
          {/* 2026-09-07 เลือกคนจาก profiles ผ่าน <PersonSelect> (ค่า auto-fill เดิมยังโชว์ · พิมพ์เองได้พร้อมป้าย) */}
          <PersonSelect value={signerHead} roles={['supervisor', 'leader']} placeholder={trI18n('ค้นชื่อ…')} style={{ width: 200 }} onChange={({ name }) => setSignerHead(name)} />
          {/* 👨‍🔧 รายชื่อหัวหน้างานจริงของไลน์นี้ (28/10 · feedback user "ไลน์นึงมีหัวหน้าได้ 2-3 คน")
              🔴 ใบนี้มีช่องเซ็น "หัวหน้างาน" ช่องเดียว ⇒ มีหลายคน = **ให้คนเลือก ห้ามเดาให้** */}
          {headChoices.length > 1 && (
            <div style={{ marginTop: 5, maxWidth: 320 }}>
              <div style={{ fontSize: 11, color: 'var(--amber)' }}>
                ⚠️ {trI18n("ไลน์นี้มีหัวหน้างาน")} {headChoices.length} {trI18n('คน')}{team ? ` ${trI18n("ในทีม")} ${team}` : trI18n(" (ทุกกะ)")} — {trI18n("ใบมีช่องเซ็นช่องเดียว เลือกคนที่เซ็นใบนี้")}
                {!team ? trI18n(" · เลือก \"ทีม\" ที่แถบกรองด้านบน แล้วระบบจะเหลือเฉพาะหัวหน้าของกะนั้น") : ''}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                {headChoices.map(r => (
                  <button key={r.id} type="button" onClick={() => setSignerHead(r.name)}
                    title={`${r.name}${r.team ? ` · ${trI18n("ทีม")} ${r.team}` : ''}${r.shift ? ` · ${r.shift === 'day' ? trI18n('กะเช้า') : trI18n('กะดึก')}` : trI18n(' · ยังไม่รู้กะ')}`}
                    style={{ padding: '3px 9px', borderRadius: 'var(--r-md)', fontSize: 11.5, cursor: 'pointer',
                      border: `1px solid ${signerHead === r.name ? 'var(--accent)' : 'var(--border2)'}`,
                      background: signerHead === r.name ? 'var(--accent-dim)' : 'var(--bg3)',
                      color: 'var(--text)', fontWeight: signerHead === r.name ? 700 : 400 }}>
                    {r.name}{r.shift ? (r.shift === 'day' ? trI18n(" · เช้า") : trI18n(" · ดึก")) : r.team ? ` · ${trI18n("ทีม")} ${r.team}` : ''}
                  </button>
                ))}
              </div>
            </div>
          )}
          {/* ไม่มีใครในทะเบียน = บอกตรงๆ ว่าชื่อที่เห็นมาจากช่องพิมพ์เก่า (จอต้องไม่เงียบ) */}
          {line && !lineHeads.rows.length && (
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 5, maxWidth: 320 }}>
              ℹ️ {trI18n("ทะเบียนพนักงานยังไม่มีหัวหน้าไลน์/หัวหน้าแผนกของไลน์นี้")}
              {lineHeads.legacyName ? ` — ${trI18n("ที่เติมให้คือชื่อที่พิมพ์ไว้ในทะเบียนไลน์")} ("${lineHeads.legacyName}")` : ''}
              {trI18n(" · ตั้งตำแหน่ง+ทีม+ไลน์ ให้เขาที่ /operator แล้วจะเลือกตามกะได้")}
            </div>
          )}
          {/* 🔴 2 ทะเบียนไม่ตรงกัน — คนออกใบต้องรู้ว่าทำไมชื่อที่คาดว่าจะเห็นไม่ขึ้น (28/10) */}
          {lineHeads.conflicts.length > 0 && (
            <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 5, maxWidth: 320 }}>
              ⚠️ {lineHeads.conflicts.map(c => c.name).join(' · ')} — {trI18n("บัญชีผู้ใช้ตั้งเป็นหัวหน้าของไลน์นี้ แต่ทะเบียนพนักงานยังไม่ใช่ตำแหน่งหัวหน้า จึงไม่ขึ้นในรายชื่อ · แก้ที่")} /operator
            </div>
          )}
          {lineHeads.level === 'supervisor' && headChoices.length > 0 && (
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, maxWidth: 320 }}>
              ℹ️ {trI18n("ไลน์นี้ยังไม่มี \"หัวหน้าไลน์\" ในทะเบียน — ที่เห็นคือหัวหน้าแผนก")}
            </div>
          )}
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{trI18n('บันทึกโดย (ผู้จัดการต้นสังกัด)')}</div>
          {/* 2026-09-07 เลือกคนจาก profiles ผ่าน <PersonSelect> (ค่า auto-fill เดิมยังโชว์ · พิมพ์เองได้พร้อมป้าย) */}
          <PersonSelect value={signerManager} roles={['manager']} placeholder={trI18n('ค้นชื่อ…')} style={{ width: 200 }} onChange={({ name }) => setSignerManager(name)} />
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{trI18n('บันทึกโดย (เจ้าหน้าที่ TA)')}</div>
          {/* 2026-09-07 เลือกคนจาก profiles ผ่าน <PersonSelect> (ค่า auto-fill เดิมยังโชว์ · พิมพ์เองได้พร้อมป้าย) */}
          <PersonSelect value={signerTA} placeholder={trI18n('ค้นชื่อ…')} style={{ width: 200 }} onChange={({ name }) => setSignerTA(name)} />
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{trI18n('บันทึกโดย (ผู้จัดการส่วน HRM)')}</div>
          {/* 2026-09-07 เลือกคนจาก profiles ผ่าน <PersonSelect> (ค่า auto-fill เดิมยังโชว์ · พิมพ์เองได้พร้อมป้าย) */}
          <PersonSelect value={signerHRM} placeholder={trI18n('ค้นชื่อ…')} style={{ width: 200 }} onChange={({ name }) => setSignerHRM(name)} />
        </div>
      </div>

      {/* Preview table */}
      {rows.length > 0 && (
        <div className="card table-sticky" style={{ padding: 0, overflowX: 'auto' }}>
          <div style={{ padding: '12px 14px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <span style={{ fontWeight: 700, fontSize: 15 }}>{trI18n('ใบสรุปค่าฝีมือ')}</span>
              <span style={{ color: 'var(--muted)', fontSize: 12, marginLeft: 10 }}>
                {trI18n("งวดวันที่")} {days[0]}-{days[days.length-1]} {THAI_MONTHS[month]} {year + 543}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ background: 'var(--green-dim)', color: 'var(--green)', borderRadius: 'var(--r-md)', padding: '3px 10px', fontSize: 12, fontWeight: 700 }}>
                {rows.length} {trI18n("คน")}
              </span>
              {canExport && (
                <button onClick={handlePrint} style={{ padding: '7px 14px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'var(--blue-dim)', color: 'var(--blue)', border: '1px solid var(--blue-line)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  Export PDF
                </button>
              )}
            </div>
          </div>
          <table style={{ minWidth: 600, borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr>
                <th style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)', whiteSpace: 'nowrap' }}>{trI18n('ลำดับ')}</th>
                <th style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)', whiteSpace: 'nowrap' }}>{trI18n('รหัส')}</th>
                <th style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)', minWidth: 120 }}>{trI18n('ชื่อ - สกุล')}</th>
                <th style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)' }}>{trI18n('กะ')}</th>
                {days.map(d => (
                  <th key={d} style={{ border: '1px solid var(--border2)', padding: '4px 3px', background: 'var(--bg3)', width: 24, textAlign: 'center', fontSize: 11 }}>{trI18n(d)}</th>
                ))}
                <th style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)', textAlign: 'center' }}>{trI18n('รวม')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => SHIFT_DEFS.map((sd, si) => (
                <tr key={`${i}-${sd.key}`}>
                  {si === 0 && <td rowSpan={2} style={{ border: '1px solid var(--border2)', padding: '3px 6px', textAlign: 'center' }}>{i+1}</td>}
                  {si === 0 && <td rowSpan={2} style={{ border: '1px solid var(--border2)', padding: '3px 6px', whiteSpace: 'nowrap' }}>{r.emp?.employee_id_code}</td>}
                  {si === 0 && <td rowSpan={2} style={{ border: '1px solid var(--border2)', padding: '3px 6px' }}>{r.emp?.name}</td>}
                  <td style={{ border: '1px solid var(--border2)', padding: '3px 6px', textAlign: 'center' }}>{trI18n(sd.label)}</td>
                  {days.map(d => (
                    <td key={d} style={{ border: '1px solid var(--border2)', textAlign: 'center', color: 'var(--green)', fontWeight: 700 }}>
                      {r.shifts[sd.key][d] ? '1' : ''}
                    </td>
                  ))}
                  <td style={{ border: '1px solid var(--border2)', textAlign: 'center', fontWeight: 700, color: 'var(--accent)' }}>
                    {Object.keys(r.shifts[sd.key]).length}
                  </td>
                </tr>
              )))}
              {SHIFT_DEFS.map((sd, si) => (
                <tr key={`sum-${sd.key}`} style={{ background: 'var(--bg3)', fontWeight: 700 }}>
                  {si === 0 && <td rowSpan={2} colSpan={3} style={{ border: '1px solid var(--border2)', textAlign: 'center', padding: '3px 6px' }}>{trI18n('รวม')}</td>}
                  <td style={{ border: '1px solid var(--border2)', textAlign: 'center' }}>{trI18n(sd.label)}</td>
                  {days.map(d => (
                    <td key={d} style={{ border: '1px solid var(--border2)', textAlign: 'center', fontSize: 11 }}>
                      {rows.filter(r => r.shifts[sd.key][d]).length || ''}
                    </td>
                  ))}
                  <td style={{ border: '1px solid var(--border2)', textAlign: 'center' }}>
                    {rows.reduce((s,r) => s + Object.keys(r.shifts[sd.key]).length, 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && rows.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>
          {trI18n("เลือกเงื่อนไขและกด \"ดึงข้อมูล\" เพื่อแสดงข้อมูลค่าฝีมือ")}
        </div>
      )}
    </div>
  );
}
