import { useContext, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { isOrphanDept } from '../utils/orgLayers.js';
import { supabase } from '../supabaseClient';
import { UserContext } from '../App';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import useTabParam, { useMergeParams } from '../utils/useTabParam';
import { useSearchParams } from 'react-router-dom';
import useProductionLines from '../utils/useProductionLines';
import { useLiveBoard } from '../utils/useLiveBoard';
import { LIVE } from '../utils/refreshRates';
import { fetchAllPages, fetchByIds } from '../utils/fetchByIds';
import { lineScope, inSectionScope } from '../utils/sectionScope';
import { orgKey, orgNodeCompare } from '../utils/listOrder';
import { loadPositions, loadWorkingPositions, applyWorkingPositions } from '../utils/positions';
import { buildScheduleMaps } from '../utils/shiftAssign';
import { getWorkDate } from '../utils/workDate';
import { mergeBorrowedEmployees } from '../utils/lineHelpers';
import { canSeeded } from '../utils/permissions';
import ManpowerBoardSetup from '../components/ManpowerBoardSetup';
import { canWriteUnit } from '../utils/writeScope';
import { buildManpowerBoard, lineFamilyDown, stationsOfLineFamily, lineDeptsOf, boardForLine } from '../utils/manpowerBoard';
import SectionScopeSelect from '../components/SectionScopeSelect';
import { tr as trI18n } from '../utils/i18n';
import { OrgTv } from './manpowerBoard/OrgTv';
import { OrgTab } from './manpowerBoard/OrgTab';
import { LayoutTab } from './manpowerBoard/LayoutTab';
import { StaffingTab } from './manpowerBoard/StaffingTab';
import { HistoryTab } from './manpowerBoard/HistoryTab';
import { FourMTab } from './manpowerBoard/FourMTab';
import Icon from '../components/Icon';
/* 👥 🔴 **บอร์ดนี้ไม่กรอง `staff_kind` เลย — เป็น "ผังองค์กร" ไม่ใช่ "จอนับกำลังคน"**
   (คำสั่ง user 20/10: *"ต้องขึ้นคนให้ครบ ให้ตรงผังก่อน"*)
   บอร์ดวาดแถวของตัวเองครบทุกชั้น: ผู้จัดการ/หัวหน้าส่วน · วิศวกร·เจ้าหน้าที่ · หัวหน้าแผนก ·
   หัวหน้ากลุ่ม · ช่าง · พนักงาน ⇒ กรองกลุ่มไหนออก = **แถวนั้นว่างทั้งที่มีคนอยู่จริง**
   เหตุการณ์จริง: backfill 14/10 ย้าย ผจก./หัวหน้าส่วน/หัวหน้าแผนก/วิศวกร/ธุรการ ไป `support`
   ⇒ ตัวกรองเดิมทำให้หัวผังของทุกส่วนงานขึ้น "ยังไม่มีผู้จัดการ/หัวหน้าส่วนในทะเบียน" เงียบๆ
   🔴 **ปลอดภัยเพราะตัวนับไม่ได้นับจาก "คนที่โหลดมา"** — `staffingOfDept()`/`opsTotal`/`present`
      นับจาก `cols[].ops` (แถวพนักงาน) เท่านั้น · ตำแหน่งสายสนับสนุนทุกตัว (manager/section_head/
      dept_head/engineer/officer/clerk/secretary) ตกแถวหัวผังหมด ไม่มีตัวไหนลงแถวพนักงาน
   🔴 **ห้ามใส่ตัวกรอง staff_kind กลับ** — มีด่าน `staffKindGuard.test.mjs` */
/* ═══════════════════════════════════════════════════════════════════════════════════════
   🧑‍🤝‍🧑 Manpower Control Board — /manpower-board (2026-10-06 · คำสั่ง user)

   แทนบอร์ดกระดาษหน้าไลน์ 3 แผ่น:
     🧑‍🤝‍🧑 ผังกำลังคน  — ผจก.ส่วน → หัวหน้าแผนก → หัวหน้ากลุ่มรายทีม → การ์ด skill พนักงาน + ช่องว่าง + ช่างประจำไลน์
     🗺️ ผัง LAYOUT   — รูปคนตามจุดงานบนผังไลน์ สีตามกะ (เขียว=กะเช้า · น้ำเงิน=กะดึก)
     🚦 ป้ายสถานะ 4M — MAN/MACHINE/METHOD/MATERIAL ของแต่ละแผนก วันนี้ "ปกติ/ผิดปกติ"

   🔴 อ่านอย่างเดียว — ไม่มีปุ่มเขียน · ย้ายคน/ตั้งจุดประจำ/ตั้ง std ทำที่หน้าเดิม
      (/operator · /line-setup · /management · /shift-organize) — บอร์ดนี้ "ตาม" ทะเบียนเอง
   🔴 กฎจัดผัง/ช่องว่าง/4M อยู่ใน `utils/manpowerBoard.js` ที่เดียว (มีเทส) — ห้ามคิดในหน้า
   ⚠️ ข้อมูลไม่ครบต้องเขียนบนจอ: ตารางกะยังไม่ตั้ง · std ไม่ได้ตั้ง · แผนกเปล่า · ตำแหน่งที่ระบบไม่รู้จัก
   ═══════════════════════════════════════════════════════════════════════════════════════ */

const EMP_COLS = 'id, name, employee_id_code, image_url, position, team, line_id, department, section, org_node_id, staff_kind, start_date';

export default function ManpowerBoard() {
  const { sections: scopeSecs = [], role, lineId: userLineId, section: homeSection, allUnits, respCostCenters, scopeIdx } = useContext(UserContext);
  const [tab, setTab] = useTabParam(['org', 'layout', 'fourm', 'staffing', 'history'], 'org');
  const [params] = useSearchParams();
  const merge = useMergeParams();
  const lines = useProductionLines();
  const [nodes, setNodes] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [skills, setSkills] = useState({ byEmp: {}, defs: {} });
  const [sched, setSched] = useState([]);
  const [attLogs, setAttLogs] = useState([]);
  const [fourM, setFourM] = useState([]);
  const [slotPlans, setSlotPlans] = useState([]);
  const [lineTechs, setLineTechs] = useState([]);
  const [stations, setStations] = useState([]);
  const [stationPlans, setStationPlans] = useState([]);
  const [homeByEmp, setHomeByEmp] = useState({});
  const [helpers, setHelpers] = useState([]);
  const [actingPos, setActingPos] = useState(null);   // 🧭 employee_id → ตำแหน่งที่ปฏิบัติงาน (null = ยังไม่โหลด)
  const [flexUnits, setFlexUnits] = useState([]);   // 🏃 คนวิ่งข้ามแผนก (employee_flex_units)
  const [setupOpen, setSetupOpen] = useState(false);
  const canSetup = canSeeded('manpower_board', 'edit', role);
  /* 🔐 ชั้น ③ — "ส่วนงานที่กำลังตั้งค่าเป็นของหน่วยงานเราไหม" (QC audit 20/10)
     `scopeSecs` = ขอบเขต "ที่เห็น" (**ว่าง = เห็นทั้งโรงงาน**) ⇒ เอามาตัดสินการแก้ไม่ได้ ·
     แผงตั้งค่าเขียน `station_slot_plans` / `manpower_slot_plans` / `line_technicians` /
     `employee_flex_units` ของส่วนงานนั้น และ RLS รู้แค่ `has_perm('manpower_board:edit')` ไม่รู้ขอบเขต */
  const wctx = useMemo(() => ({ role, section: homeSection, sections: scopeSecs, allUnits, respCostCenters, scopeIdx }),
    [role, homeSection, scopeSecs, allUnits, respCostCenters, scopeIdx]);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const workDate = getWorkDate();

  // ── master (ผัง + พนักงาน + skill) — โหลดครั้งเดียว ──
  useEffect(() => {
    let alive = true;
    (async () => {
      // รอทะเบียนตำแหน่งก่อนจัดแถว — ไม่งั้นรอบแรกจัดด้วยค่า default แล้วไม่จัดใหม่ (memo ไม่รู้ว่า cache เปลี่ยน)
      const [nRes, eRes, dRes, , actingMap] = await Promise.all([
        supabase.from('org_nodes').select('id, kind, name, code, parent_id, ref_line_id, sort_order, cost_center').eq('is_active', true),
        fetchAllPages(() => supabase.from('employees').select(EMP_COLS).eq('is_active', true)),
        supabase.from('skill_definitions').select('name, label, color, sort_order'),
        loadPositions(),
        /* 🧭 ตำแหน่ง "ที่ปฏิบัติงานจริง" จากบัญชี — บอร์ดนี้ตอบว่า *วันนี้ใครทำหน้าที่อะไร*
           จึงต้องจัดแถวด้วยงานที่ทำ ไม่ใช่ตำแหน่งที่บริษัทบรรจุ (คำสั่ง user 14/10)
           🔴 เป็น **fallback** — มีบัญชีแค่ 45 จาก 220 คน · อ่านไม่ได้ = Map ว่าง = พฤติกรรมเดิมเป๊ะ */
        loadWorkingPositions(),
      ]);
      if (!alive) return;
      const errs = [nRes.error?.message, eRes.error, dRes.error?.message].filter(Boolean);
      setNodes(nRes.data || []);
      /* ทับเฉพาะ `position` ที่ใช้จัดแถว — เก็บของเดิมไว้ที่ `company_position` ให้การ์ดเขียนบอกได้
         ⚠️ ค่าที่คำนวณตอนแสดงผลเท่านั้น **ห้ามเขียนกลับฐาน** (ดู utils/positions.js §ตำแหน่ง 2 ชั้น)
         🔴 เก็บ map ไว้ด้วย — **คนยืมตัวโหลดคนละรอบ ต้องทับด้วยชุดเดียวกัน** ไม่งั้นคนเดียวกัน
            โชว์ "ตำแหน่งที่ทำ" ตอนอยู่ไลน์ตัวเอง แต่โชว์ "ตำแหน่งที่บรรจุ" ตอนถูกยืมไปไลน์อื่น */
      setActingPos(actingMap || null);
      setEmployees(applyWorkingPositions(eRes.rows || [], actingMap));
      const sk = await fetchByIds((eRes.rows || []).map(e => e.id),
        (ids) => supabase.from('employee_skills').select('id, employee_id, skill_name, score, pending_level').in('employee_id', ids));
      if (!alive) return;
      if (sk.error) errs.push(sk.error);
      const byEmp = {};
      for (const r of sk.rows || []) (byEmp[r.employee_id] ||= []).push(r);
      for (const k in byEmp) byEmp[k].sort((a, b) => (b.score || 0) - (a.score || 0));
      setSkills({ byEmp, defs: Object.fromEntries((dRes.data || []).map(d => [d.name, d])) });
      if (errs.length) setErr(errs.join(' · '));
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  // ── ค่าตั้งบอร์ด (ช่องต่อทีม · ช่างประจำไลน์) — โหลดตอนเปิด + หลังแก้ในหน้าต่างตั้งค่า ──
  //    ตารางยังไม่ apply (42P01) = บอร์ดทำงานแบบเดิม (std) แต่ต้องเขียนบนจอ ห้ามเงียบ
  const loadSetup = useCallback(async () => {
    const [sp, lt, ws, ssp, hp, fu] = await Promise.all([
      supabase.from('manpower_slot_plans').select('id, org_node_id, team, slots'),
      supabase.from('line_technicians').select('id, employee_id, line_id'),
      fetchAllPages(() => supabase.from('workstations').select('id, line_id, line_name, station_name')),
      supabase.from('station_slot_plans').select('station_id, per_shift'),
      fetchAllPages(() => supabase.from('employee_home_positions').select('employee_id, station_id'), { orderBy: 'employee_id' }),
      supabase.from('employee_flex_units').select('id, employee_id, org_node_id, note, kind'),
    ]);
    const e = [sp.error?.message, lt.error?.message, ws.error, ssp.error?.message, hp.error, fu.error?.message].filter(Boolean);
    if (e.length) setErr(`${trI18n("ค่าตั้งบอร์ด")}: ${e.join(' · ')}`);
    setSlotPlans(sp.data || []);
    setLineTechs(lt.data || []);
    setStations(ws.rows || []);
    setStationPlans(ssp.data || []);
    setHomeByEmp(Object.fromEntries((hp.rows || []).map(h => [h.employee_id, h.station_id])));
    setFlexUnits(fu.data || []);
  }, []);
  useEffect(() => { loadSetup(); }, [loadSetup]);

  // ── ของวันนี้ (เช็คชื่อ · ตารางกะ · 4M · คนยืมตัว) — สดผ่าน realtime ──
  // ทะเบียนไลน์ผ่าน ref — ห้ามใส่ array ลง deps ของ useCallback ที่ยิง DB (กฎเหล็กข้อ 9)
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const lineCount = lines.length;
  const loadToday = useCallback(async () => {
    // 🤝 คนยืมตัว — ผ่าน mergeBorrowedEmployees() ตัวกลางเท่านั้น (UI §6.13) · ทั้ง 2 กะของวันงาน
    //    ไม่จำกัดขอบเขต (lineIds null + scopeSecs []) แล้วให้ buildManpowerBoard ตัดตามไลน์ของแต่ละแผนกเอง
    //    อ่านไม่ได้ = คืน [] + console.warn (ฟีเจอร์ "เติมคน" พังต้องไม่ทำให้บอร์ดหลักหาย)
    const hp = lineCount ? mergeBorrowedEmployees([], { lines: linesRef.current, columns: EMP_COLS, workDate }) : Promise.resolve([]);
    const [a, s, f, h] = await Promise.all([
      supabase.from('daily_production_logs').select('employee_id, shift, is_present, leave_type, assigned_line').eq('work_date', workDate),
      supabase.from('shift_schedules').select('*').eq('work_date', workDate),
      supabase.from('four_m_logs').select('id, line_name, line_id, category, description, status, created_at').eq('work_date', workDate),
      hp,
    ]);
    const e = [a.error, s.error, f.error].filter(Boolean).map(x => x.message);
    if (e.length) setErr(e.join(' · '));
    setAttLogs(a.data || []);
    setSched(s.data || []);
    setFourM(f.data || []);
    setHelpers(h || []);
  }, [workDate, lineCount]);
  useLiveBoard(loadToday, { tables: ['daily_production_logs', 'four_m_logs', 'line_helpers'], topic: 'manpower-board', client: supabase, tier: LIVE.BOARD });

  // ── ส่วนงานที่เลือกได้ (ตามผัง + scope ของ user) ──
  /* 🏛️ รวม **แผนกขึ้นตรงฝ่าย** (parent_id ว่าง — JIG MTN · QA) เป็นบอร์ดของตัวเองด้วย (20/10)
     เดิมกรองแค่ `kind === 'section'` ⇒ 2 หน่วยนี้ **เปิดบอร์ดไม่ได้เลย** คนในหน่วยไม่เคยขึ้นผัง
     (หลักเดียวกับ ORPHAN_SECTION ใน sectionScope.js — หน่วยจริง มี cost center ของตัวเอง) */
  /* 🔭 ขอบเขตของบัญชี (09/11 · user "แก้ manpower-board ให้ครบด้วยเลย") — แกนเดียวกับทุกจอ = `lineScope()`
     · `unlimited` (admin/ไม่จำกัด/ทะเบียนยังไม่โหลด) = พฤติกรรมเดิมเป๊ะ
     · ส่วนงานที่เลือกได้ = ส่วนงานที่ตั้งไว้ ∪ ส่วนงานของไลน์ในขอบเขต (หัวหน้าไลน์ที่ไม่ได้ตั้งส่วนงาน = ส่วนงานของไลน์ตัวเอง)
     · แผนก: ถ้าบัญชีไม่ได้ถือทั้งส่วนงาน = เหลือเฉพาะแผนกที่มีไลน์ในขอบเขต · `?dept=` นอกขอบเขต = ไม่สน (ห้ามเปิดแผนกนอกขอบเขตจากลิงก์) */
  const scopeKey = scopeSecs.join('|');
  const viewScope = useMemo(() => lineScope({ role, lineId: userLineId, sections: scopeSecs, lines, scopeIdx }),
    [role, userLineId, scopeKey, lines, scopeIdx]); // eslint-disable-line react-hooks/exhaustive-deps
  const scopeNames = useMemo(() => (viewScope.unlimited ? null : new Set(viewScope.names)), [viewScope]);
  const scopeSecKeys = useMemo(() => {
    if (!scopeNames) return null;
    const ks = new Set(scopeSecs);
    for (const l of lines) if (scopeNames.has(l.name) && l.section) ks.add(l.section);
    return ks;
  }, [scopeNames, lines, scopeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const sectionNodes = useMemo(() => nodes
    .filter(n => n.kind === 'section' || isOrphanDept(n, nodes))   // 🏢 ขึ้นตรง = ไม่มีแม่เป็นหน่วย (orgLayers · 04/11)
    .filter(n => (scopeSecKeys
      ? (scopeSecKeys.has(orgKey(n)) || scopeSecKeys.has(n.name))
      : (!scopeSecs.length || inSectionScope(scopeSecs, orgKey(n)) || inSectionScope(scopeSecs, n.name))))
    .sort(orgNodeCompare), [nodes, scopeSecs, scopeSecKeys]);
  const secParam = params.get('sec') || '';
  const section = sectionNodes.find(n => orgKey(n) === secParam) || (secParam && sectionNodes.find(n => n.name === secParam)) || sectionNodes[0] || null;
  const rawDeptParam = params.get('dept') || '';
  // 📺 โหมดจอ TV (ไม่เลื่อน · แบ่งหน้า) — `?tv=1|0` ชนะ · ไม่ระบุ = บัญชี display (จอแขวน) เปิดให้เอง
  const tvParam = params.get('tv');
  const tv = tvParam != null ? tvParam === '1' : role === 'display';

  const attendance = useMemo(() => {
    const m = {};
    for (const r of attLogs) { const cur = m[r.employee_id]; if (!cur || (!cur.is_present && r.is_present)) m[r.employee_id] = r; }
    return m;
  }, [attLogs]);
  const maps = useMemo(() => buildScheduleMaps(sched, lines), [sched, lines]);   // lines = ไลน์ลูกตกทอดกะจากไลน์แม่
  // 🧭 คนยืมตัวโหลดคนละรอบกับ master ⇒ ทับตำแหน่งที่นี่ (memo คิดใหม่เองเมื่อ map มาถึง)
  const helpersPos = useMemo(() => applyWorkingPositions(helpers, actingPos), [helpers, actingPos]);
  const board = useMemo(() => buildManpowerBoard({ section, nodes, employees, lines, maps, attendance, slotPlans, lineTechs, helpers: helpersPos, stations, stationPlans, homeByEmp, flexUnits }),
    [section, nodes, employees, lines, maps, attendance, slotPlans, lineTechs, helpersPos, stations, stationPlans, homeByEmp, flexUnits]);
  /* ถือ "ทั้งส่วนงาน" ไหม — ไม่จำกัด หรือส่วนงานนี้อยู่ในชุดที่ตั้งไว้ตรงๆ (ไม่ใช่แค่ได้มาจากไลน์ตัวเอง) */
  const wholeSection = !scopeNames || (!!section && scopeSecs.length > 0
    && (inSectionScope(scopeSecs, orgKey(section)) || inSectionScope(scopeSecs, section.name)));
  const allowedDepts = useMemo(() => (board?.depts || []).filter(d => wholeSection
    || (d.lines || []).some(l => scopeNames?.has(l.name))), [board, wholeSection, scopeNames]);
  const scopeHiddenDepts = (board?.depts?.length || 0) - allowedDepts.length;
  // `?dept=` ที่ไม่อยู่ในแผนกที่บัญชีเห็นได้ = ไม่สน · ไม่ถือทั้งส่วนงานและเหลือแผนกเดียว = ล็อกที่แผนกนั้น (แท็บแผน/ประวัติต้องไม่กางทั้งส่วนงาน)
  const deptParam = rawDeptParam && allowedDepts.some(d => d.key === rawDeptParam) ? rawDeptParam
    : (!wholeSection && allowedDepts.length === 1 ? allowedDepts[0].key : '');
  const deptIgnored = !!rawDeptParam && !!board && rawDeptParam !== deptParam;
  const deptNode = useMemo(() => (deptParam ? nodes.find(n => String(n.id) === deptParam) || null : null), [nodes, deptParam]);
  const depts = useMemo(() => allowedDepts.filter(d => !deptParam || d.key === deptParam), [allowedDepts, deptParam]);
  /* 🧩 กรองถึงไลน์ (`?lline=` · 23/11 user "ให้แท็บอื่นกรองถึงระดับไลน์ด้วย") — ผังกำลังคน · 4M · แผน vs มาจริง · ประวัติ
     ผ่าน `narrowDeptToLine()` ที่เดียว · 🔴 แท็บผัง LAYOUT ใช้ `depts` เดิม (ต้องเห็นรูปผังของไลน์แม่) */
  const llineName = params.get('lline') || '';
  const lineFam = useMemo(() => (llineName ? lineFamilyDown(lines, llineName) : []), [lines, llineName]);
  const lineFamKey = lineFam.map(l => l.id).join(',');
  // จุดงานของไลน์ที่เลือก (+ลูก) — คนที่วันนี้ยืนจุดเหล่านี้นับเป็นคนของไลน์ (ไม่ต้องย้ายสังกัด · user 23/11)
  const lineStationIds = useMemo(() => new Set(lineFam.length ? stationsOfLineFamily(lines, llineName, stations).map(st => String(st.id)) : []),
    [lineFamKey, llineName, stations]); // eslint-disable-line react-hooks/exhaustive-deps
  const lineDepts = useMemo(() => {
    return lineDeptsOf(depts, lineFam, llineName, { stationIds: lineStationIds });
  }, [depts, lineFamKey, llineName, lineStationIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const lineSelf = lineFam[0] || null;   // getLineFamily คืนตัวเองตัวแรก
  const lineBoard = useMemo(() => (lineFam.length ? boardForLine(board, lineDepts) : board), [board, lineDepts, lineFamKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const filters = (
    <>
      {/* 09/11 (คำสั่ง user "dropdown ไม่เหมือนดึงจากผังองค์กร"): ส่วนงาน + แผนก 2 ช่องแบน → ต้นไม้ผังช่องเดียว
          · หน่วยขึ้นตรงฝ่าย (QA · Tooling MTN) อยู่ในต้นไม้เป็น "แผนก" ⇒ เลือกแล้วเปิดบอร์ดของมันเอง (เหมือนเดิมที่นับเป็น section)
          · `?sec=`/`?dept=` ใน URL เท่าเดิม (dept = id โหนดแผนก) — ลิงก์เดิมยังใช้ได้ */}
      {/* 🧩 23/11 (user "ให้ช่องเลือกส่วนงานเลือกไลน์ลูกได้ด้วย") — `pickLine`: เลือกไลน์ ⇒ ส่วนงาน+แผนกที่ครอบไลน์นั้น + `?lline=`
          (แท็บผัง LAYOUT เปิดผังของไลน์นั้น — ไลน์ลูกไม่มีรูปผัง = ผังแม่ + เขียนบอก) · เลือกส่วนงาน/แผนก = ล้าง `?lline=` */}
      <SectionScopeSelect lines={scopeNames ? viewScope.lines : lines} pickDept pickLine line={params.get('lline') || ''}
        value={section ? orgKey(section) : ''} dept={deptNode ? orgKey(deptNode) : ''}
        allLabel={sectionNodes.length ? trI18n("— เลือกส่วนงาน —") : trI18n("— ไม่มีส่วนงานในขอบเขต —")} width={300}
        onChange={(sec, info) => {
          const deptOf = (unit) => {
            const cands = nodes.filter(n => n.kind === 'department' && orgKey(n) === unit);
            const orphan = cands.find(n => isOrphanDept(n, nodes));
            if (orphan) return { sec: orgKey(orphan), dept: null };   // หน่วยขึ้นตรง = บอร์ดของตัวเอง
            const under = cands.find(n => { const p = nodes.find(x => String(x.id) === String(n.parent_id)); return p && orgKey(p) === sec; }) || cands[0];
            return { sec: sec || null, dept: under ? String(under.id) : null };
          };
          if (info.kind === 'line') {
            const d = info.dept ? deptOf(info.dept) : { sec: sec || null, dept: null };
            merge({ ...d, lline: info.unit, ...(tab === 'layout' ? { lv: 'line' } : {}) });
            return;
          }
          if (info.kind !== 'department') { merge({ sec: sec || null, dept: null, lline: null }); return; }
          merge({ ...deptOf(info.unit), lline: null });
        }} />
      {(scopeHiddenDepts > 0 || deptIgnored || viewScope.unsure) && (
        <span style={{ fontSize: 12, fontWeight: 700, borderRadius: 'var(--r-md)', padding: '3px 8px', whiteSpace: 'nowrap',
          color: viewScope.unsure || deptIgnored ? 'var(--amber)' : 'var(--accent)',
          background: viewScope.unsure || deptIgnored ? 'var(--amber)1a' : 'var(--accent-dim)' }}>
          {viewScope.unsure ? trI18n("⚠ ตัดขอบเขตบัญชีไม่ได้ — แสดงตามที่ตั้งไว้")
            : deptIgnored ? trI18n("⚠ แผนกในลิงก์อยู่นอกขอบเขตของบัญชี — แสดงแผนกที่เห็นได้แทน")
            : `${trI18n("เฉพาะแผนกในขอบเขต · ซ่อน")} ${scopeHiddenDepts} ${trI18n("แผนก")}`}
        </span>
      )}
      <span className="spacer" />
      <span style={{ fontSize: 13, color: 'var(--muted)' }}>{trI18n('วันงาน')} {workDate}</span>
    </>
  );

  return (
    <Page>
      <PageHeader
        title="Manpower Control Board" icon="🧑‍🤝‍🧑"
        sub={trI18n('ผังกำลังคน · ผังจุดงาน · ป้ายสถานะ 4M ของส่วนงาน — อ่านอย่างเดียว ตามทะเบียนพนักงาน/ตารางกะ/เช็คชื่อวันนี้')}
        tabs={[
          { key: 'org', label: trI18n("ผังกำลังคน") },
          { key: 'layout', label: trI18n("ผัง LAYOUT") },
          { key: 'fourm', label: trI18n("ป้ายสถานะ 4M") },
          { key: 'staffing', label: trI18n("แผน vs มาจริง") },
          { key: 'history', label: trI18n("ประวัติการเปลี่ยนช่อง") },
        ]}
        tab={tab} onTab={setTab}
        filters={filters}
        actions={(<>
          {canSetup && section && (
            <button type="button" className="pg-btn" onClick={() => setSetupOpen(true)}
              style={{ padding: '7px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
                border: '1px solid var(--border2)', background: 'var(--bg2-surf)', color: 'var(--text2)' }}
              title={trI18n('ตั้งจำนวนช่องตำแหน่งต่อทีม + ผูกช่างประจำไลน์ (สิทธิ์ manpower_board:edit)')}>{trI18n('ตั้งค่าบอร์ด')}</button>
          )}
          <button type="button" className="pg-btn" onClick={() => merge({ tv: tv ? '0' : '1' })} aria-pressed={tv}
            style={{ padding: '7px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
              border: `1px solid ${tv ? 'var(--accent)' : 'var(--border2)'}`, background: tv ? 'var(--accent-dim)' : 'var(--bg2)', color: tv ? 'var(--accent)' : 'var(--text2)' }}
            title={trI18n('จอ TV ไม่มีเมาส์: ไม่เลื่อน แบ่งเป็นหน้า เปลี่ยนหน้าเองทุก 20 วิ (← → หรือรีโมตก็ได้)')}>
            {tv ? trI18n("ออกจากโหมดจอ TV") : trI18n("โหมดจอ TV")}
          </button>
        </>)}
      />
      {err && <div className="card" style={{ padding: 10, marginBottom: 12, borderLeft: '4px solid var(--red)', fontSize: 13 }}>{trI18n('⚠️ โหลดข้อมูลไม่ครบ —')} {err}</div>}
      {!loading && board && lineFam.length > 0 && tab !== 'layout' && (
        <LineFilterNotice lineName={llineName} lineSelf={lineSelf} depts={lineDepts} tab={tab}
          onParent={lineSelf?.parent_line_name ? () => merge({ lline: lineSelf.parent_line_name }) : null}
          onClear={() => merge({ lline: null })} />
      )}
      {loading ? <div style={{ padding: 24, color: 'var(--muted)' }}>{trI18n('กำลังโหลด…')}</div>
        : !board ? <div className="card" style={{ padding: 24 }}>{trI18n('ยังไม่มีส่วนงานในผังองค์กร (ตั้งที่ /org-setup)')}</div>
        : tab === 'org' ? (tv ? <OrgTv board={lineBoard} depts={lineDepts} skills={skills} /> : <OrgTab board={lineBoard} depts={lineDepts} skills={skills} />)
        : tab === 'layout' ? <LayoutTab board={board} depts={depts} lines={lines} attendance={attendance} maps={maps} tv={tv} stationPlans={stationPlans} skills={skills}
            employees={employees} scopeNames={scopeNames} allWs={stations} />
        : tab === 'staffing' ? <StaffingTab section={section} deptParam={deptParam} today={workDate} nodes={nodes} employees={employees} lines={lines}
            slotPlans={slotPlans} lineTechs={lineTechs} stations={stations} stationPlans={stationPlans} homeByEmp={homeByEmp} actingPos={actingPos}
            lineFam={lineFam} lineName={llineName} />
        : tab === 'history' ? <HistoryTab section={section} dept={deptParam ? (board?.depts || []).find(d => d.key === deptParam) || null : null} deptParam={deptParam} nodes={nodes} lines={lines} stations={stations} employees={employees}
            lineFam={lineFam} />
        : <FourMTab depts={lineDepts} logs={fourM} tv={tv} />}
      {setupOpen && section && (
        <ManpowerBoardSetup section={section} nodes={nodes} lines={lines} employees={employees}
          slotPlans={slotPlans} lineTechs={lineTechs} stations={stations} stationPlans={stationPlans} flexUnits={flexUnits}
          /* 🔴 หน้าแม่ที่มีกฎแล้วต้องส่งกฎลงแผงลูก — ส่งแค่ "เปิดได้ไหม" = แผงลูกเขียนข้ามหน่วยได้ */
          secWrite={canWriteUnit(wctx, section?.name, { unknownTarget: 'block' })}
          onChanged={loadSetup} onClose={() => setSetupOpen(false)} />
      )}
    </Page>
  );
}

/* 🧩 แถบบอกว่ากำลังกรองถึงไลน์ (แท็บที่ไม่ใช่ผัง LAYOUT) — ห้ามให้จอว่างโดยไม่บอกเหตุ (กฎความซื่อสัตย์ของจอ)
   ไลน์ไม่มีพนักงานสังกัดตรง (เช่น Line 60 — คนสังกัดไลน์แม่) = เขียนบอก + ปุ่มดูไลน์แม่ (user 23/11 เลือก "กรองตรง + บอกบนจอ") */
function LineFilterNotice({ lineName, lineSelf, depts, tab, onParent, onClear }) {
  const direct = depts.reduce((a, d) => a + (d.opsTotal || 0) + d.cols.reduce((x, c) => x + c.leaders.length, 0), 0);
  const deptOps = depts.reduce((a, d) => a + (d.lineFilter?.deptOps || 0), 0);
  const hiddenFlex = depts.reduce((a, d) => a + (d.lineFilter?.hiddenFlex || 0), 0);
  const stations = depts.reduce((a, d) => Math.max(a, d.lineFilter?.stations || 0), 0);
  const viaStation = depts.reduce((a, d) => a + (d.lineFilter?.viaStation || 0), 0);
  const empty = tab !== 'fourm' && tab !== 'history' && direct === 0;
  const btn = { fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 'var(--r-md)', cursor: 'pointer', border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text2)' };
  return (
    <div className="card" style={{ padding: '8px 12px', marginBottom: 12, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 13,
      borderLeft: `4px solid ${empty ? 'var(--amber)' : 'var(--accent)'}` }}>
      <span><Icon glyph="🧩" size="1em" /> {trI18n('กรองถึงไลน์')} <b>{lineName}</b></span>
      {!depts.length && <span style={{ color: 'var(--amber)' }}>{trI18n('— ไลน์นี้ไม่อยู่ในแผนกของส่วนงานที่เลือก')}</span>}
      {empty && depts.length > 0 && (
        <span style={{ color: 'var(--amber)' }}>
          {stations === 0
            ? <>{trI18n('— ไลน์นี้ยังไม่มีจุดงานของตัวเอง จึงยังรู้ไม่ได้ว่าวันนี้ใครทำงานที่ไลน์นี้')}{deptOps > 0 ? ` (${deptOps} ${trI18n('คนสังกัดไลน์แม่')}${lineSelf?.parent_line_name ? ` ${lineSelf.parent_line_name}` : ''})` : ''}
                {' · '}{trI18n('ผูกจุดงานให้ไลน์นี้ที่ /line-setup แล้วคนที่ถูกวางจุดของไลน์นี้จะขึ้นที่นี่')}</>
            : trI18n('— วันนี้ยังไม่มีใครถูกวางที่จุดงานของไลน์นี้ (วางจุดที่ /management)')}
        </span>
      )}
      {viaStation > 0 && <span style={{ color: 'var(--muted)', fontSize: 12 }}>· {viaStation} {trI18n('คนสังกัดไลน์แม่ วันนี้ยืนจุดงานของไลน์นี้')}</span>}
      {(tab === 'staffing') && <span style={{ color: 'var(--muted)', fontSize: 12 }}>{trI18n('· เทียบคนมาจริงกับ std ของไลน์ — ช่องตำแหน่งตั้งรายทีม แยกลงไลน์ไม่ได้ จึงไม่คิดช่องว่างอัตรากำลัง')}</span>}
      {(tab === 'org') && <span style={{ color: 'var(--muted)', fontSize: 12 }}>{trI18n('· ช่องว่างรายทีมแยกลงไลน์ไม่ได้ จึงไม่แสดง · หัวหน้าแผนก/ช่าง = ทั้งแผนก')}{hiddenFlex ? ` · ${trI18n('ซ่อนคนวิ่งข้ามแผนก')} ${hiddenFlex} ${trI18n('คน')}` : ''}</span>}
      <span className="spacer" style={{ flex: 1 }} />
      {onParent && <button type="button" className="pg-btn" style={btn} onClick={onParent}>{trI18n('ดูไลน์แม่')} {lineSelf?.parent_line_name}</button>}
      <button type="button" className="pg-btn" style={btn} onClick={onClear}>{trI18n('ล้างการกรองไลน์')}</button>
    </div>
  );
}
