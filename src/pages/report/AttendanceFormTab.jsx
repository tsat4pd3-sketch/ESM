/* 📋 แท็บ `AttendanceFormTab` ของหน้า /report (แยกจาก `src/pages/Report.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · สลับแท็บอยู่ที่ Report.jsx */
import { useContext, useState, useEffect, useRef } from 'react';
import { sortLike } from '../../utils/listOrder';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { docFormSync, withDocFoot, siteCompanyName } from '../../utils/docForms';
import { can } from '../../utils/permissions';
import { loadCompanyCalendar, getDayType, isOtHolidayType } from '../../utils/companyCalendar';
import { otPeriodMeta } from '../../utils/otPeriods';
import { getLineFamilyIds } from '../../utils/lineHierarchy';
import { fetchAllPages } from '../../utils/fetchByIds';
import LineScopeSelect from '../../components/LineScopeSelect';
import { useOrgTeams, useOrgSections, useOrgDepts } from '../../utils/useOrgSections';
import { loadLinesRes } from '../../utils/useProductionLines';
import FilterBar from '../../components/FilterBar';
import { ALL } from '../../utils/filterLabels';
import { urlBool } from '../../utils/urlInit';
import NoticeBar from '../../components/NoticeBar';
import { tr as trI18n } from '../../utils/i18n';
import usePageScope from '../../utils/usePageScope';   // 🔗 ขอบเขตของหน้า = URL ที่เดียว ทุกแท็บใช้ร่วม (30/11)
import { CsvBtn, ScopeUnresolvedNote, THAI_MONTHS, downloadCSV, formLogo, lineNameOf, scopeSeedOf, urlPeriod, urlTeam, urlToDataUrl, useScopeOf } from './shared';

/* ══════════════════════════════════════════════════════════════
   📋 AttendanceFormTab — ใบบันทึกการมาทำงาน
   ══════════════════════════════════════════════════════════════ */
export function AttendanceFormTab() {
  const teams = useOrgTeams(); // 2026-09-07 ทีม A/B/C จาก org_nodes (fallback A/B/C)
  const { role, lineId: userLineId, sections: scopeSecs = [], scopeIdx } = useContext(UserContext);
  const canExport = can('report', 'export', role);
  const today   = new Date();
  const orgSectionList = useOrgSections();
  const deptsOf        = useOrgDepts();
  const [year,    setYear]    = useState(today.getFullYear());
  const [month,   setMonth]   = useState(today.getMonth() + 1);
  const pageScope = usePageScope();   // 🔗 เลือกแล้วเขียนลง URL ⇒ แท็บอื่น/กลับมาแท็บเดิม seed ต่อได้
  const [scopeSeed] = useState(() => scopeSeedOf(pageScope));   // ?scope= จากลิงก์ (จอวนหน้า) — แท็บนี้เก็บชื่อไลน์/ส่วนงาน/แผนก ตรงๆ
  const [period,  setPeriod]  = useState(() => urlPeriod(2)); // 1=1-15, 2=16-end
  const [line,    setLine]    = useState(scopeSeed?.line ?? '');
  const [dept,    setDept]    = useState(scopeSeed?.section ?? '');
  const [empDept, setEmpDept] = useState(scopeSeed?.dept ?? '');
  const [team,    setTeam]    = useState(urlTeam);
  /* เลขที่เอกสารของใบบันทึกการมาทำงาน — 🔴 ค่าตั้งต้นต้องมาจากทะเบียน (QC audit 08/10)
     เดิม hardcode `'F-HR-001'` แล้วพิมพ์ลงหัวใบ ขณะที่ **ท้ายใบเดียวกัน** ห่อด้วย
     `withDocFoot(html, 'attendance_record')` ที่อ่านจากทะเบียน ⇒ doc_control ตั้ง form_code ใหม่
     = หัวใบขึ้นเลขหนึ่ง ท้ายใบขึ้นอีกเลข บนกระดาษใบเดียวกัน · ช่องนี้ยังแก้รายใบได้เหมือนเดิม */
  const [formNo,  setFormNo]  = useState(() => docFormSync('attendance_record', { form_code: 'F-HR-001' }).form_code || 'F-HR-001');
  const [lines,   setLines]   = useState([]);
  const scope = useScopeOf(lines);            // 🔭 ขอบเขตของบัญชี — ของกลางตัวเดียวทั้งไฟล์
  const [empRows, setEmpRows] = useState([]); // [{emp, byDay:{d:{present,ot,leave}}}]
  const [loading, setLoading] = useState(false);
  // 🔴 อ่านไม่ครบ = ห้ามออกใบ (refactor รอบ A 04/12) — ใบนี้ใช้คิดค่าแรง/OT · batch ไหนอ่านพลาด
  //    เดิมวันมา/ลา/OT ของคนกลุ่มนั้นหายจากใบเงียบๆ ⇒ ตอนนี้ล้างตารางแล้วเขียนบอกบนจอแทน
  const [attLoadErr, setAttLoadErr] = useState('');
  const [calLoaded, setCalLoaded] = useState(false);

  useEffect(() => {
    loadLinesRes() // 2026-09-07 ครบคอลัมน์ให้ <LineSelect>
      .then(({ data }) => setLines(data || []));
    loadCompanyCalendar().then(() => setCalLoaded(true));
  }, []);

  const periodDays = () => {
    const dim = new Date(year, month, 0).getDate();
    if (period === 1) return Array.from({ length: 15 }, (_, i) => i + 1);
    return Array.from({ length: dim - 15 }, (_, i) => i + 16);
  };

  const dayDateStr = (day) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  // ถือว่าเป็น "วันหยุด" (เน้นสี) เมื่อ company_calendar ระบุ ot15/ot2 หรือเป็นวันอาทิตย์ (กรณียังไม่ตั้งค่าปฏิทิน)
  const isSunday = (day) => {
    if (calLoaded) return getDayType(dayDateStr(day)) !== 'working';
    return new Date(year, month - 1, day).getDay() === 0;
  };

  // ชั่วโมง OT จริงต่อวัน (ไม่ใช่การนับจำนวนวัน)
  // - วันทำงานปกติ: คิดเฉพาะช่วงเลย OT ต่อจากเวลางานปกติ — กะดึก 2 ชม. เสมอ, กะเช้า 2 ชม. (+3 ถ้ามี extended OT = 5)
  // - วันหยุด (company_calendar = ot15/ot2): มาทำงาน = OT ทั้งกะ ตามรูปแบบที่จองใน ot_night_bookings.ot_period
  //   (8 หรือ 10 ชม. — ดู src/utils/otPeriods.js) · จองเก่า/ไม่ระบุ = 8 ชม. (ห้ามเดา 10.5 — ไม่มีในกฎ)
  const otHoursForDay = (info, day) => {
    if (!info) return 0;
    const holiday = calLoaded && isOtHolidayType(getDayType(dayDateStr(day))); // ชม. OT วันหยุดเฉพาะ ot15/ot2 — shutdown75 มาทำงาน = ปกติ
    if (holiday) {
      if (!info.present) return 0;
      const meta = otPeriodMeta(info.otPeriod);
      return meta ? meta.hours : 8;
    }
    if (!info.ot) return 0;
    const isNight = info.shift === 'night';
    return isNight ? 2 : (info.extOt ? 5 : 2);
  };

  // น้ำหนักวันลาในคอลัมน์สรุป — ตาม legend ฟอร์ม: ลาครึ่งวัน = 0.5 · ลา 2 ชั่วโมง = 0.2 (ชม.×0.1) · เต็มวัน = 1
  const leaveWeight = (b) => {
    if (!b?.leave) return 0;
    if (b.leaveDur === 'half') return 0.5;
    if (b.leaveDur === 'hours') return Math.round((Number(b.leaveHours) || 0) * 0.1 * 10) / 10;
    return 1;
  };
  const sumLeave = (r, daysArr, type) =>
    Math.round(daysArr.reduce((s, d) => s + (r.byDay[d]?.leave === type ? leaveWeight(r.byDay[d]) : 0), 0) * 10) / 10;
  // ชั่วโมง OT รวมทั้งช่วง สำหรับพนักงาน 1 คน
  const sumOtHours = (r, daysArr) => daysArr.reduce((sum, d) => sum + otHoursForDay(r.byDay[d], d), 0);

  const load = async () => {
    setLoading(true);
    const days = periodDays();
    const pad = (n) => String(n).padStart(2, '0');
    const startDate = `${year}-${pad(month)}-${pad(days[0])}`;
    const endDate   = `${year}-${pad(month)}-${pad(days[days.length - 1])}`;

    // Step 1: get employees matching current filters from employees table (server-side)
    // เลือกไลน์ = ทั้งครอบครัวไลน์ (หลัก↔ย่อย) — พนักงานอาจผูกกับไลน์หลักแต่ทำงานไลน์ย่อย หรือกลับกัน
    const familyIds = line ? [...getLineFamilyIds(lines, line)] : [];
    /* 👥 รายงาน OT รายบุคคล = **ชั่วโมง OT ของคนคนนั้น** ⇒ ห้ามกรอง staff_kind (14/10)
       OT ของช่าง/ธุรการเป็น OT จริงที่ต้องจ่ายเงิน — กรอง = หายจากรายงานเงียบๆ
       (แกน "กำลังคนของไลน์" ยังกรองอยู่ที่แท็บสกิล/กำลังคน) */
    let empQ = supabase.from('employees')
      .select('id, name, employee_id_code, section, department, team, line_id, staff_kind');
    // mandatory scope ก่อน (leader → ครอบครัวไลน์ตัวเอง แบบเดียวกับแท็บอื่น, sections → เฉพาะส่วนงานใน scope) แล้วค่อย filter อิสระทับ
    /* 🔭 ขอบเขตจากของกลาง (hook ด้านบน) */
    if (scope.lineIds?.length)                     empQ = empQ.in('line_id', scope.lineIds);
    else if (!scope.unlimited && scopeSecs.length) empQ = empQ.in('section', scopeSecs);
    if (line && familyIds.length) empQ = empQ.in('line_id', familyIds);
    if (dept)           empQ = empQ.eq('section', dept);
    if (empDept)        empQ = empQ.eq('department', empDept);
    if (team)           empQ = empQ.eq('team', team);
    /* 🔴 จำกัดขอบเขตแต่ตัดไม่ได้ = fail-closed ห้ามคิวรีทั้งโรงงาน (จอเขียนบอก) */
    setAttLoadErr('');
    const { data: filteredEmps, error: empErr } = scope.blocked ? { data: [], error: null } : await empQ;
    if (empErr) { setEmpRows([]); setAttLoadErr(`${trI18n('รายชื่อพนักงาน')}: ${empErr.message}`); setLoading(false); return; }
    if (!filteredEmps?.length) { setEmpRows([]); setLoading(false); return; }

    const empMetaById = Object.fromEntries((filteredEmps || []).map(e => [e.id, e]));
    const empIds = filteredEmps.map(e => e.id);

    // Step 2: fetch logs in batches of 50 (50 emps × 15 days = 750 rows, safe under 1000 limit)
    // + การจอง OT วันหยุด (ot_period) เพื่อคิดชั่วโมง 8/10 ชม. ให้ถูกตามรูปแบบที่จอง
    const BATCH = 50;
    const allLogs = [];
    const allBookings = [];
    const batchErrs = [];
    for (let i = 0; i < empIds.length; i += BATCH) {
      const ids = empIds.slice(i, i + BATCH);
      const [{ data: batchLogs, error: logErr, truncated: logTrunc }, { data: batchBookings, error: bookErr }] = await Promise.all([
        /* 🔴 เพดาน 1,000 แถว — batch 50 คน × 1 เดือน ≈ 1,500 แถว (วัดจริง 11/11/26:
           daily_production_logs 4,338 แถว/เดือน) ⇒ ชนได้ · ขาดแล้ว "วันลา/OT" หายจากสรุป */
        fetchAllPages(() => supabase.from('daily_production_logs')
          .select('work_date, employee_id, is_present, has_ot, has_extended_ot, shift, leave_type, leave_duration, leave_period, leave_hours')
          .gte('work_date', startDate).lte('work_date', endDate).in('employee_id', ids),
          { orderBy: ['work_date', 'employee_id'] }).then(r => ({ data: r.rows, error: r.error, truncated: r.truncated })),
        supabase.from('ot_night_bookings')
          .select('work_date, employee_id, shift, ot_period')
          .gte('work_date', startDate).lte('work_date', endDate).in('employee_id', ids)
          .not('ot_period', 'is', null),
      ]);
      if (logErr)   batchErrs.push(`${trI18n('บันทึกเช็คชื่อ')}: ${logErr}`);
      if (logTrunc) batchErrs.push(trI18n('บันทึกเช็คชื่อเกินเพดานการอ่าน'));
      if (bookErr)  batchErrs.push(`${trI18n('การจอง OT')}: ${bookErr.message}`);
      allLogs.push(...(batchLogs || []));
      allBookings.push(...(batchBookings || []));
    }
    if (batchErrs.length) {
      setEmpRows([]);
      setAttLoadErr([...new Set(batchErrs)].join(' · '));
      setLoading(false);
      return;
    }
    // ot_period ต่อ (พนักงาน, วัน, กะ) — fallback แบบไม่ระบุกะเผื่อ shift ใน log กับ booking ไม่ตรงกัน
    const periodByKey = {};
    allBookings.forEach(b => {
      periodByKey[`${b.employee_id}|${b.work_date}|${b.shift}`] = b.ot_period;
      if (!periodByKey[`${b.employee_id}|${b.work_date}`]) periodByKey[`${b.employee_id}|${b.work_date}`] = b.ot_period;
    });

    // seed พนักงานทุกคนใน scope ก่อน — คนที่ไม่มี log เลยทั้งงวดต้องยังมีแถวในเอกสาร (เดิมหายทั้งแถว)
    const empMap = {};
    filteredEmps.forEach(e => { empMap[e.id] = { emp: e, byDay: {} }; });
    allLogs.forEach(log => {
      const id  = log.employee_id;
      const emp = empMetaById[id];
      if (!emp) return;
      const day = parseInt(log.work_date.split('-')[2]);
      if (!empMap[id]) empMap[id] = { emp, byDay: {} };
      empMap[id].byDay[day] = {
        present:     log.is_present,
        ot:          log.has_ot,
        extOt:       log.has_extended_ot,
        shift:       log.shift || 'day',
        leave:       log.leave_type || null,
        leaveDur:    log.leave_duration || null,
        leavePeriod: log.leave_period || null,
        leaveHours:  log.leave_hours || null,
        otPeriod:    periodByKey[`${id}|${log.work_date}|${log.shift || 'day'}`] || periodByKey[`${id}|${log.work_date}`] || null,
      };
    });

    const result = Object.values(empMap)
      .sort((a, b) => (a.emp.name || '').localeCompare(b.emp.name || '', 'th'));
    setEmpRows(result);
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
    const days    = periodDays();
    const dStr    = `${days[0]}-${days[days.length-1]}`;
    const deptLabel = dept || line || 'ทุกแผนก';
    const totalEmp  = empRows.length;

    const { data: { user } } = await supabase.auth.getUser();
    const { data: prof } = await supabase.from('profiles').select('signature_url').eq('id', user.id).single();
    const sigDataUrl = prof?.signature_url ? await urlToDataUrl(prof.signature_url) : null;
    const logoDataUrl = await formLogo('attendance_record');

    const thStyle = 'border:1px solid #000;background:#e8e8e8;text-align:center;font-size:8px;padding:1px 0;';
    const tdStyle = 'border:1px solid #000;text-align:center;font-size:9px;padding:0;height:14px;';
    const tdOTStyle = 'border:1px solid #000;text-align:center;font-size:8px;padding:0;height:12px;';

    const leaveCode = {'ลากิจ':'ก', 'ลาป่วย':'ป', 'ลาพักร้อน':'พ'};
    const slash = `<span style="font-size:12px;line-height:1">╱</span>`;

    // ช = first 4 hrs  (day 08:00-12:00 / night 22:30-02:30)
    // บ = second 4 hrs (day 13:00-17:30 / night 03:30-08:00)
    // อ = OT           (day 18:00-20:00 / night 20:00-22:00)
    //
    // leave_period: 'morning' = took leave in morning half (ช missing)
    //               'afternoon' = took leave in afternoon half (บ missing)
    //               null = full day leave or full day present
    const makeDayRow1 = (d, r) => {
      const sun  = isSunday(d);
      const sunBg = sun ? 'background:#fff8d0;' : '';
      const info  = r.byDay[d];
      if (!info) return `<td style="${tdStyle}${sunBg}"></td><td style="${tdStyle}${sunBg}"></td><td style="${tdStyle}${sunBg}"></td>`;

      const lc = info.leave ? (leaveCode[info.leave] || info.leave) : null;
      const leaveMark = lc ? `<span style="font-size:8px;color:#b00;font-weight:bold">${lc}</span>` : '';

      let markCh = '', markB = '', markO = '';

      if (info.present) {
        // Full present — both halves get slash
        // If half-day leave, one half gets leave code instead
        // leave_duration เป็น text 'full'|'half'|'hours' (เดิมเทียบ <= 0.5 กับ text = false เสมอ ลาครึ่งวันไม่เคยพิมพ์)
        if (info.leave && (info.leaveDur === 'half' || info.leaveDur === 'hours')) {
          if (info.leavePeriod === 'morning') {
            markCh = leaveMark;   // morning half: on leave
            markB  = slash;       // afternoon half: worked
          } else if (info.leavePeriod === 'afternoon') {
            markCh = slash;       // morning half: worked
            markB  = leaveMark;   // afternoon half: on leave
          } else {
            markCh = slash; markB = slash;
          }
        } else {
          markCh = slash; markB = slash;
        }
      } else if (info.leave) {
        // Full-day absence with leave code
        markCh = leaveMark; markB = leaveMark;
      } else {
        // ขาดงาน (มี log แต่ไม่มา ไม่ลา) — เขียน "ข" ให้ตรงกับ preview/CSV และคอลัมน์สรุป (เดิมเป็นช่องว่าง)
        const absentMark = `<span style="font-size:8px;font-weight:bold">ข</span>`;
        markCh = absentMark; markB = absentMark;
      }
      // OT mark — ใช้ชั่วโมงจริง (ครอบวันหยุดที่มาทำ OT ทั้งกะโดยไม่ติ๊ก has_ot ด้วย)
      if (otHoursForDay(info, d) > 0) markO = slash;

      return `<td style="${tdStyle}${sunBg}">${markCh}</td><td style="${tdStyle}${sunBg}">${markB}</td><td style="${tdStyle}${sunBg}">${markO}</td>`;
    };

    // Row 2: show actual OT hours (otHoursForDay — กะดึก 2 ชม. เสมอ / กะเช้า 2 ชม. หรือ 5 ชม.ถ้ามี extended OT)
    const makeDayRow2 = (d, r) => {
      const sun   = isSunday(d);
      const sunBg = sun ? 'background:#fff8d0;' : '';
      const info  = r.byDay[d];
      const hrs   = otHoursForDay(info, d);
      return `<td style="${tdOTStyle}${sunBg}"></td><td style="${tdOTStyle}${sunBg}"></td><td style="${tdOTStyle}${sunBg}">${hrs > 0 ? hrs : ''}</td>`;
    };

    const dayHeaderRow1 = days.map(d => {
      const sun = isSunday(d);
      const bg = sun ? 'background:#f5c842;' : '';
      return `<th colspan="3" style="${thStyle}${bg}">${d}</th>`;
    }).join('');

    const dayHeaderRow2 = days.map(d => {
      const sun = isSunday(d);
      const bg = sun ? 'background:#fff8d0;' : '';
      return `<th style="${thStyle}${bg}width:7px">ช</th><th style="${thStyle}${bg}width:7px">บ</th><th style="${thStyle}${bg}width:7px">อ</th>`;
    }).join('');

    const dayCols = days.map(() => `<col style="width:7px"/><col style="width:7px"/><col style="width:7px"/>`).join('');

    const empHtml = empRows.map((r, i) => {
      // นับตามน้ำหนักวันลา (ครึ่งวัน 0.5 / รายชั่วโมง ชม.×0.1) ตาม legend ท้ายฟอร์ม — เดิมนับเต็ม 1 เสมอ
      const cntSick     = sumLeave(r, days, trI18n("ลาป่วย"));
      const cntPersonal = sumLeave(r, days, 'ลากิจ');
      const cntVacation = sumLeave(r, days, 'ลาพักร้อน');
      const cntAbsent   = days.filter(d => { const b=r.byDay[d]; return b && !b.present && !b.leave; }).length;
      const totalOTHrs = sumOtHours(r, days);
      const fmt = v => v > 0 ? String(v) : '';

      return `
        <tr>
          <td rowspan="2" style="border:1px solid #000;text-align:center;font-size:9px;vertical-align:middle;padding:0">${i+1}</td>
          <td rowspan="2" style="border:1px solid #000;font-size:9px;padding:0 3px;vertical-align:middle">${r.emp.name || ''}</td>
          <td rowspan="2" style="border:1px solid #000;text-align:center;font-size:9px;padding:0;vertical-align:middle;white-space:nowrap">${r.emp.employee_id_code || ''}</td>
          ${days.map(d => makeDayRow1(d, r)).join('')}
          <td style="${tdStyle}">${fmt(0)}</td>
          <td style="${tdStyle}">${fmt(cntSick)}</td>
          <td style="${tdStyle}">${fmt(cntPersonal)}</td>
          <td style="${tdStyle}">${fmt(cntVacation)}</td>
          <td style="${tdStyle}">${fmt(0)}</td>
          <td style="${tdStyle}">${fmt(0)}</td>
          <td style="${tdStyle}">${fmt(cntAbsent)}</td>
          <td style="${tdStyle}">${fmt(0)}</td>
          <td style="${tdStyle}">${totalOTHrs > 0 ? totalOTHrs : ''}</td>
        </tr>
        <tr>
          ${days.map(d => makeDayRow2(d, r)).join('')}
          <td colspan="8" style="border:1px solid #000;font-size:7px;text-align:right;padding:0 3px;height:12px">${trI18n('→ จำนวน ชม. ที่ทำ OT')}</td>
          <td style="${tdOTStyle}">${totalOTHrs > 0 ? totalOTHrs : ''}</td>
        </tr>`;
    }).join('');

    const formNoStr = formNo || '';
    const html = `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8"/>
<title>ใบบันทึกการมาทำงาน ${THAI_MONTHS[month]} ${year+543}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap');
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:'Sarabun',sans-serif;font-size:10px;background:#fff;color:#000}
  table{border-collapse:collapse;width:100%}
  @media print{@page{size:A3 landscape;margin:5mm}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style>
</head>
<body style="padding:5mm">

<!-- HEADER TABLE -->
<table style="width:100%;border-collapse:collapse;margin-bottom:3px">
  <tr>
    <td style="width:60px;vertical-align:middle;padding:2px 4px;text-align:center">
      ${logoDataUrl ? `<img src="${logoDataUrl}" style="width:42px;height:auto;display:block;margin:0 auto"/>` : ''}
    </td>
    <td style="vertical-align:middle;padding:2px 8px">
      <div style="font-size:11px;font-weight:bold;text-align:center">${siteCompanyName(trI18n('บริษัท ไทยซัมมิท โอโตโมทีฟ จำกัด'))}</div>
      <div style="font-size:10px;font-weight:bold;text-align:center;margin-top:2px">${trI18n('ใบบันทึกการมาทำงาน - การหยุดงานของพนักงาน')}</div>
      <div style="font-size:10px;text-align:center;margin-top:2px">${deptLabel}</div>
    </td>
    <td style="width:48%;vertical-align:top;padding:0">
      <table style="width:100%;border-collapse:collapse;font-size:9px">
        <tr>
          <td colspan="3" style="border:1px solid #000;padding:1px 6px;text-align:right;font-size:8px;font-weight:bold">
            เลขที่เอกสาร: ${formNoStr}
          </td>
        </tr>
        <tr>
          <td style="border:1px solid #000;padding:2px 6px;text-align:center">เดือน ${THAI_MONTHS[month]} ${year+543}</td>
          <td style="border:1px solid #000;padding:2px 6px;text-align:center">งวด วันที่ ${dStr}</td>
          <td style="border:1px solid #000;padding:2px 6px;text-align:center">${trI18n('จำนวนพนักงาน')} <b>${totalEmp}</b> ${trI18n('คน')}</td>
        </tr>
        <tr>
          <td style="border:1px solid #000;height:52px;text-align:center;vertical-align:bottom;padding-bottom:2px;font-size:7px">
            ${sigDataUrl ? `<img src="${sigDataUrl}" style="max-height:36px;max-width:70px;object-fit:contain;display:block;margin:0 auto 2px"/>` : '<div style="height:36px"></div>'}
            หัวหน้าแผนก
          </td>
          <td style="border:1px solid #000;height:52px;text-align:center;vertical-align:bottom;padding-bottom:2px;font-size:7px">${trI18n('หัวหน้าส่วน')}</td>
          <td style="border:1px solid #000;height:52px;text-align:center;vertical-align:bottom;padding-bottom:2px;font-size:7px">${trI18n('ผู้จัดการ')}</td>
        </tr>
      </table>
    </td>
  </tr>
</table>

<!-- MAIN TABLE -->
<table style="width:100%;border-collapse:collapse;table-layout:fixed">
  <colgroup>
    <col style="width:16px"/>
    <col style="width:88px"/>
    <col style="width:52px"/>
    ${dayCols}
    <col style="width:13px"/>
    <col style="width:13px"/>
    <col style="width:13px"/>
    <col style="width:14px"/>
    <col style="width:14px"/>
    <col style="width:14px"/>
    <col style="width:13px"/>
    <col style="width:14px"/>
    <col style="width:16px"/>
  </colgroup>
  <thead>
    <tr>
      <th rowspan="2" style="${thStyle}">${trI18n('ลำดับ')}</th>
      <th rowspan="2" style="${thStyle}">${trI18n('ชื่อ - สกุล')}</th>
      <th rowspan="2" style="${thStyle}">${trI18n('เลขที่บัตร')}</th>
      ${dayHeaderRow1}
      <th rowspan="2" style="${thStyle}width:13px">${trI18n('ส')}</th>
      <th rowspan="2" style="${thStyle}width:13px">${trI18n('ป')}</th>
      <th rowspan="2" style="${thStyle}width:13px">${trI18n('ก')}</th>
      <th rowspan="2" style="${thStyle}width:14px">${trI18n('พ')}</th>
      <th rowspan="2" style="${thStyle}width:14px">${trI18n('กธ')}</th>
      <th rowspan="2" style="${thStyle}width:14px">${trI18n('บ')}</th>
      <th rowspan="2" style="${thStyle}width:13px">${trI18n('ข')}</th>
      <th rowspan="2" style="${thStyle}width:14px">${trI18n('พง')}</th>
      <th rowspan="2" style="${thStyle}width:16px">OT</th>
    </tr>
    <tr>
      ${dayHeaderRow2}
    </tr>
  </thead>
  <tbody>
    ${empHtml}
  </tbody>
</table>

<!-- FOOTER -->
<div style="margin-top:4px;font-size:8px;line-height:1.7;border-top:1px solid #666;padding-top:3px">
  หมายเหตุ * ส=มาสาย &nbsp; ป=ลาป่วย &nbsp; ก=ลากิจ &nbsp; พ=พักผ่อนประจำปี &nbsp; กธ=ลากิจธุระอันจำเป็น &nbsp; บ=ลาอุปสมบท &nbsp; ข=ขาดงาน &nbsp; พง=พักงาน<br/>
  * ช = ช่วงเช้า, บ = ช่วงบ่าย, อ = ช่วงโอที, มด = ไม่มา Meeting<br/>
  * ลา 2 ชั่วโมง = 0.2, ลาครึ่งวัน = 0.5
</div>

<script>window.onload = () => window.print();</script>
</body></html>`;

    const w = window.open('', '_blank');
    w.document.write(withDocFoot(html, 'attendance_record'));
    w.document.close();
  };

  const days = periodDays();
  // dropdown ไลน์/ส่วนงาน เหลือเฉพาะใน scope เท่านั้น
  const attLinesInScope = scope.linesIn;          // 🔭 ของกลาง (hook ด้านบน)
  const attAllSections = orgSectionList.length ? orgSectionList : sortLike(lines.map(l => l.section), orgSectionList);
  const attSections = scope.sectionsIn(attAllSections);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <ScopeUnresolvedNote scope={scope} linesLoaded={lines.length > 0} />
      {/* Filters — UI-STANDARD 2026-09-24: ขอบเขต → ช่วงเวลา → ช่องหัวเอกสาร → spacer → ปุ่ม */}
      <FilterBar style={{ marginBottom: 0 }}>
        {/* ขอบเขต = ช่องเดียว ส่วนงาน → กลุ่มไลน์ → ไลน์ (<LineScopeSelect> · 2026-10-02) — เลือกไลน์ = กรองตามไลน์อย่างเดียวเหมือนเดิม (ส่วนงานว่าง) */}
        {/* + แผนก (org department) อยู่ในต้นไม้เดียวกัน (02/10 · user: "ให้เลือกระดับแผนกได้") — เดิมเป็นช่องแยกถัดไป */}
        <LineScopeSelect lines={attLinesInScope} sections={attSections} section={dept} line={line} unit={empDept} pickDept
          onChange={(sec, ln, info) => { const { unit } = info; setDept(ln || unit ? '' : sec); setLine(ln); setEmpDept(unit || '');
            pageScope.set(sec, lineNameOf(attLinesInScope, ln), info); }} />
        <select value={team} onChange={e => setTeam(e.target.value)}>
          <option value="">{trI18n(ALL.team)}</option>
          {teams.map(t => <option key={t} value={t}>Team {t}</option>)}{/* 2026-09-07 ทีมจากผังองค์กร (useOrgTeams) */}
        </select>
        <span className="filter-label">{trI18n('ปี')}</span>
        <select value={year} onChange={e => setYear(Number(e.target.value))}>
          {[today.getFullYear()-1, today.getFullYear(), today.getFullYear()+1].map(y => (
            <option key={y} value={y}>{y+543}</option>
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
        {/* เลขที่เอกสาร = ค่าหัวใบพิมพ์ (ไม่ใช่ตัวกรองมุมมอง) ⇒ อยู่หลัง spacer ชิดปุ่ม (UI-STANDARD §3.5) */}
        <span className="filter-label">{trI18n('เลขที่เอกสาร')}</span>
        <input
          type="text"
          value={formNo}
          onChange={e => setFormNo(e.target.value)}
          placeholder={trI18n('เช่น F-HR-001')}
          style={{ width: 110 }}
        />
        <button onClick={load} disabled={loading}
          style={{ padding: '0 20px', background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', borderRadius: 'var(--r-md)', fontWeight: 700, cursor: 'pointer', opacity: loading ? 0.6 : 1 }}>
          {loading ? trI18n('กำลังโหลด...') : trI18n('ดึงข้อมูล')}
        </button>
        {empRows.length > 0 && (
          <span className="filter-count" style={{ fontStyle: 'italic' }}>{trI18n('กด Export ด้านล่างเพื่อพิมพ์')}</span>
        )}
        {empRows.length > 0 && (
          <CsvBtn onClick={() => {
            const daysArr = periodDays();
            downloadCSV(
              'csv_attendance_sheet',
              `attendance_${year}_${String(month).padStart(2,'0')}_p${period}.csv`,
              ['รหัสพนักงาน', 'ชื่อ', trI18n("ส่วนงาน"), 'Team', ...daysArr.map(d => isSunday(d) ? `${d}(${trI18n("หยุด")})` : String(d)), 'รวมวัน', 'OT (ชม.)'],
              empRows.map(r => {
                const totalP  = daysArr.filter(d => r.byDay[d]?.present).length;
                const totalOT = sumOtHours(r, daysArr);
                return [
                  r.emp.employee_id_code || '',
                  r.emp.name || '',
                  r.emp.section || '',
                  r.emp.team || '',
                  ...daysArr.map(d => {
                    const info = r.byDay[d];
                    if (!info) return '';
                    if (info.leave) return info.leave;
                    return info.present ? '✓' : 'ข';
                  }),
                  totalP,
                  totalOT || '',
                ];
              })
            );
          }} />
        )}
      </FilterBar>

      {/* Preview */}
      {empRows.length > 0 && (
        <div className="card table-sticky" style={{ padding: 0, overflowX: 'auto' }}>
          {calLoaded && days.every(d => getDayType(dayDateStr(d)) === 'working') && (
            <NoticeBar tone="warn" style={{ margin: '12px 14px 0' }}>
              {trI18n("งวดนี้ไม่มีวันหยุดในปฏิทินบริษัทเลย — ถ้าเดือนนี้มีวันหยุดจริง ให้ตั้งค่าที่ \"ปฏิทินบริษัท\" ก่อนพิมพ์ ไม่งั้นชั่วโมง OT วันหยุด (8/10 ชม.) จะถูกคิดแบบวันทำงานปกติ (2/5 ชม.")})
            </NoticeBar>
          )}
          <div style={{ padding: '12px 14px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontWeight: 700 }}>{trI18n('ใบบันทึกการมาทำงาน')}</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                {trI18n("งวดวันที่")} {days[0]}-{days[days.length-1]} {THAI_MONTHS[month]} {year+543} · {empRows.length} {trI18n("คน")}
              </span>
              {canExport && (
                <button onClick={handlePrint} style={{ padding: '7px 14px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'var(--blue-dim)', color: 'var(--blue)', border: '1px solid var(--blue-line)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  Export PDF
                </button>
              )}
            </div>
          </div>
          <table style={{ borderCollapse: 'collapse', fontSize: 11 }}>
            <thead>
              <tr>
                <th style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)', whiteSpace: 'nowrap' }}>#</th>
                <th style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)', minWidth: 100 }}>{trI18n('ชื่อ - สกุล')}</th>
                <th style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)' }}>{trI18n('รหัส')}</th>
                {days.map(d => (
                  <th key={d} style={{ border: '1px solid var(--border2)', padding: '4px 3px', background: isSunday(d) ? 'rgba(245,200,50,0.35)' : 'var(--bg3)', width: 22, textAlign: 'center', fontSize: 11 }}>{trI18n(d)}</th>
                ))}
                <th style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'var(--bg3)', textAlign: 'center' }}>{trI18n('รวม')}</th>
                <th style={{ border: '1px solid var(--border2)', padding: '4px 6px', background: 'rgba(255,150,50,0.15)', textAlign: 'center', color: '#c05000' }}>{trI18n('OT (ชม.)')}</th>
              </tr>
            </thead>
            <tbody>
              {empRows.map((r, i) => {
                const totalP = days.filter(d => r.byDay[d]?.present).length;
                const totalOT = sumOtHours(r, days);
                return (
                  <tr key={i}>
                    <td style={{ border: '1px solid var(--border2)', textAlign: 'center', padding: '3px 4px' }}>{i+1}</td>
                    <td style={{ border: '1px solid var(--border2)', padding: '3px 6px', whiteSpace: 'nowrap' }}>{r.emp.name}</td>
                    <td style={{ border: '1px solid var(--border2)', padding: '3px 6px', whiteSpace: 'nowrap' }}>{r.emp.employee_id_code}</td>
                    {days.map(d => {
                      const info = r.byDay[d];
                      const sunBg = isSunday(d) ? 'rgba(245,200,50,0.2)' : 'transparent';
                      return (
                        <td key={d} style={{ border: '1px solid var(--border2)', textAlign: 'center', background: sunBg }}>
                          {info?.present ? <span style={{ color: 'var(--green)', fontWeight: 700 }}>✓</span>
                            : info?.leave ? <span style={{ color: 'var(--amber)', fontSize: 11 }}>{info.leave}</span>
                            : ''}
                          {info?.ot ? <span style={{ color: '#c05000', fontSize: 11, display: 'block' }}>OT</span> : ''}
                        </td>
                      );
                    })}
                    <td style={{ border: '1px solid var(--border2)', textAlign: 'center', fontWeight: 700, color: 'var(--green)' }}>{totalP}</td>
                    <td style={{ border: '1px solid var(--border2)', textAlign: 'center', fontWeight: 700, color: '#c05000' }}>{totalOT || ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!loading && attLoadErr && (
        <NoticeBar tone="bad" style={{ marginBottom: 8 }}>
          {trI18n('โหลดข้อมูลไม่ครบ — ยังออกใบไม่ได้ (ใบนี้ใช้คิดค่าแรง/OT) · กด "ดึงข้อมูล" อีกครั้ง')}: {attLoadErr}
        </NoticeBar>
      )}
      {!loading && !attLoadErr && empRows.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>
          {trI18n("เลือกเงื่อนไขและกด \"ดึงข้อมูล\" เพื่อแสดงใบบันทึกการมาทำงาน")}
        </div>
      )}
    </div>
  );
}
