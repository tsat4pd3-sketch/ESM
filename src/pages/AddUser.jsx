import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { orgNodeCompare } from '../utils/listOrder';
import { supabase } from '../supabaseClient';
import { toast } from '../components/Toast';
import { loadLinesRes } from '../utils/useProductionLines';
import { effectiveSections as deriveSections, ccsForSections } from '../utils/scopePicker';
import { positionLabel, loadPositions, clearPositionsCache } from '../utils/positions';
import { loadPermissions } from '../utils/permissions';   // เช็คสิทธิ์ของ role ที่เลือก เพื่อเตือนเมื่อไม่ตรงกับระดับงาน
import { loadPmTeams } from '../utils/pmTeams';   // ทีมช่างซ่อมจากตาราง mtn_teams (data-driven) — เลิกวน MTN_TEAMS hardcode (2026-09-07)
import { checkWrite, checkWriteRows } from '../utils/dbWrite';
import { activitySummary, activitySummaryText } from '../utils/accountActivity';
import { STAFF_SHOPFLOOR } from '../utils/staffKind';   // 👥 หน้าไลน์ vs สายสนับสนุน
import { newEmployeeRow, findEmployeeByCode, isDuplicateEmployeeError, duplicateEmployeeText } from '../utils/employeeIdentity';   // 🪪 ตัวตนพนักงานใหม่ = ชุดเดียวกับ /register
import { orphanDepts, scopeIneffective, scopeTooWide } from '../utils/sectionScope';
import { needsScopeReview } from '../utils/scopeDepth';   // 🔭 เห็นกว้างแค่ไหน (คนละแกนกับ role)
import { buildOrgScope } from '../utils/orgScope';
/* 💰 ชั้นสิทธิ์ที่ 3 แกน Cost Center (16/10 · คำสั่ง user "เซ็ตได้ว่า user ไหน response กับ cost center
   ไหน ตามลำดับชั้น") — ทะเบียนรหัส/ลำดับชั้น/ข้อความบล็อก อยู่ใน `utils/ccScope.js` ที่เดียว */
import { attachCc, ccCoverage, unknownRespCcs, buildCcIndex } from '../utils/ccScope';

import PageHeader from '../components/PageHeader';
import Page from '../components/Page';
import FilterBar from '../components/FilterBar';
import { identityDiff, identityFallbacks, syncPatch, dualMeaningInfo } from '../utils/identitySync';
/* 🪪 "บัญชีไหนยังไม่รู้ว่าเป็นใคร" + ตัวเสนอคนในทะเบียน — กฎอยู่ใน utils/identityMatch.js (pure · มีเทส)
   🔴 ระบบ**ไม่เดา**ประเภทบัญชีให้ · ไฟล์นั้นแค่จัดคิว + เสนอตัวเลือก คนกดตัดสิน */
import { unlinkedTriage } from '../utils/identityMatch';
import { buildUserIssues, SEV_FIX } from '../utils/userIssues';   // 🩺 ต้องแก้ vs ข้อมูลประกอบ (A6 · 03/11)
import SearchInput from '../components/SearchInput';
import { ALL } from '../utils/filterLabels';
import NoticeBar from '../components/NoticeBar';
import SectionScopeSelect from '../components/SectionScopeSelect';
import { tr } from '../utils/i18n';
import { askConfirm } from '../utils/askConfirm';
import Icon from '../components/Icon';
import { IS_GROUP } from '../appPlatform';
import { plantsOf, isMultiPlant, plantName, orgChainOf, matchPlant, NO_PLANT, ccRowsForPlant } from '../utils/userPlant';   // 🏭 หลายโรงงาน (23/12)
import { fetchAllPages } from '../utils/fetchByIds';   // 🏭 เลือกไซต์ตอนสร้างบัญชี (เฉพาะระบบกรุ๊ปบน INET · ขั้น E6)
import { isMtnTeamRole, RoleOptGroups, emptyForm, DEPT_ADMIN_ELIGIBLE, posOpts, nzThai } from './addUser/shared';
import { renderIssueSummary } from './addUser/IssueSummary';
import { renderIdentityQueue } from './addUser/IdentityQueue';
import { renderScopeReview } from './addUser/ScopeReviewQueue';
import { renderTableIssueBanner, renderUserTable } from './addUser/UserTable';
import { renderRoleReference } from './addUser/RoleReference';
import { renderUserModal } from './addUser/UserModal';
import UserImportPanel from './addUser/UserImportPanel';   // 📥 24/12 นำเข้าบัญชีจาก CSV (ระบบกรุ๊ป)
import { ImportButton } from '../components/ImportKit';

export default function AddUser() {
  const [users,         setUsers]         = useState([]);
  const [lines,         setLines]         = useState([]);
  const [sectionOpts,   setSectionOpts]   = useState([]);
  const [teamOpts,      setTeamOpts]      = useState([]);
  const [fetchingUsers, setFetchingUsers] = useState(true);
  const [authErr, setAuthErr] = useState(null);   // 🔴 อ่านอีเมล login ไม่ได้ (admin-only) = ต้องเขียนบนจอ ห้ามโชว์ช่องว่าง
  const [showModal,     setShowModal]     = useState(false);
  const [showImport,    setShowImport]    = useState(false);   // 📥 นำเข้าบัญชีจาก CSV (IS_GROUP)
  const [modalMode,     setModalMode]     = useState('create');
  const [editingId,     setEditingId]     = useState(null);
  const [form,          setForm]          = useState(emptyForm);
  // ค้นหา/กรอง/เรียง — default เรียง "สร้างล่าสุดก่อน" (user ใหม่ขึ้นบนสุด หาเจอทันที)
  const [q,             setQ]             = useState('');
  const [filterRole,    setFilterRole]    = useState('');
  const [filterSection, setFilterSection] = useState('');
  const [filterPlant,   setFilterPlant]   = useState('');   // 🏭 ระบบกรุ๊ป: '' = ทุกโรงงาน · NO_PLANT = ไม่รู้โรงงาน
  const [usersErr,      setUsersErr]      = useState(null);
  const [sort,          setSort]          = useState({ key: 'created_at', dir: 'desc' });
  const [newPos,        setNewPos]        = useState(null);  // { key, label_th, level } = กำลังเพิ่มตำแหน่งใหม่เข้าทะเบียน positions (2026-09-07)
  const [newPosSaving,  setNewPosSaving]  = useState(false);
  const [loading,       setLoading]       = useState(false);
  /* 🏭 ระบบกรุ๊ป (ขั้น E6): super user / admin ไซต์ สร้างบัญชีให้โรงงานอื่นที่ตัวเองดูแล
     ค่าว่าง = โรงงานของผู้สร้าง (พฤติกรรมเดิม) · ด่านจริงอยู่ create-user + grp_user_target (DB) · ระบบเดิม (ไม่ใช่ IS_GROUP) ไม่โหลด/ไม่ส่ง */
  const [grpSites,      setGrpSites]      = useState(null);   // { mine, list: [{id,name,code}] }
  const [grpSite,       setGrpSite]       = useState('');
  const [message,       setMessage]       = useState(null);
  const [error,         setError]         = useState(null);
  const [resetPw,       setResetPw]       = useState(''); // ช่องตั้งรหัสใหม่ใน modal แก้ไข
  const [resetPwBusy,   setResetPwBusy]   = useState(false);
  /* 🗑️ ลบแล้วติดประวัติ (edge ตอบ 409 + blockers) — โชว์ว่าติดอะไรกี่แถว + ให้เลือกบัญชีที่จะรับโอนประวัติ
     (เฉพาะบัญชีซ้ำของคนเดียวกัน) · null = ไม่ติด/ยังไม่ได้กด */
  const [deleteBlock,   setDeleteBlock]   = useState(null);
  const [reassignTo,    setReassignTo]    = useState('');

  const [emps, setEmps] = useState([]);      // ฐานพนักงาน — ใช้เป็นตัวตนของบัญชีแบบ 'person'
  const [empSearch, setEmpSearch] = useState('');
  const [posVer, setPosVer] = useState(0);   // bump เมื่อ master ตำแหน่งโหลดเสร็จ → dropdown/ป้ายระดับ re-render
  const [deptOpts, setDeptOpts] = useState([]);   // แผนกจากผังองค์กร — ใช้ตอนเพิ่มคนเข้าฐานพนักงาน
  const [orphanDeptOpts, setOrphanDeptOpts] = useState([]);   // แผนกขึ้นตรงฝ่าย = ขอบเขตได้เหมือน section
  const [orgNodes, setOrgNodes] = useState({ sections: [], depts: [] });   // node ดิบ — ใช้ cascade ส่วนงาน→แผนกจากหน้านี้
  /* ผังทั้งต้น (ทุก kind) — ใช้สร้างทะเบียน Cost Center ของช่อง ④
     null = ยังโหลด 🔴 ต้องแยกจาก [] ให้ได้ ไม่งั้น "รหัสที่ตั้งไว้" จะดูเป็น "ผังไม่รู้จัก" ตอนเปิดจอ */
  const [orgAllNodes, setOrgAllNodes] = useState(null);
  /* ➕ เพิ่มคนเข้าฐานพนักงานจากหน้านี้เลย (2026-09-21 · เฟส 1 ของ docs/IDENTITY-NOTIFY-DESIGN.md)
     เดิม: คนที่ไม่มีในทะเบียน (QA/PE/ธุรการ/สโตร์) หาไม่เจอใน dropdown → admin กดได้ทางเดียวคือ
     "บัญชีหน่วยงาน" ⇒ 32 บัญชีของคนจริงถูกติดป้ายผิด · null = ยังไม่ได้กดปุ่ม */
  const [newEmp, setNewEmp] = useState(null);
  const [newEmpSaving, setNewEmpSaving] = useState(false);
  const [ccSearch, setCcSearch] = useState('');   // คำค้นในทะเบียน Cost Center (49 รหัส — ยาวเกินกวาดตา)

  useEffect(() => {
    // master ตำแหน่งงาน (positions) — ต้องโหลดก่อน positionLabel()/levelOfPosition() ถึงได้ค่าจาก DB
    // + mtn_teams (ทีมช่างซ่อม) โหลดพร้อมกัน — checkbox ทีมอ่านผ่าน pmTeamsSync() หลังโหลดเสร็จ
    Promise.all([loadPositions(), loadPermissions(), loadPmTeams()]).then(() => setPosVer(v => v + 1));
    // ⚠️ <LineSelect> ต้องการ parent_line_name (ลำดับชั้น) + section (กรอง scope) + is_active
    //    select แค่ id,name = ได้ลิสต์แบนไม่มีลำดับชั้น (กับดักที่เขียนไว้ในหัว LineSelect.jsx)
    loadLinesRes()
      .then(({ data }) => setLines(data || []));
    /* ⚠️ ต้อง select `parent_id` ด้วย — `orphanDepts()` ตัดสิน "แผนกขึ้นตรงฝ่าย" จาก `!parent_id`
       ไม่ดึงคอลัมน์มา = undefined ทุกแถว ⇒ **ทุกแผนกกลายเป็นขึ้นตรงฝ่ายหมด** (เกิดจริง 22/09:
       GOR · LWRBAR · BIG PRESS · HYDROFORM ติดป้าย 🏛️ ทั้งที่อยู่ใต้ส่วนงานผลิต) */
    /* ⚠️ ต้องมี `cost_center` + `ref_line_id` ด้วย — ช่อง ④ (CC ที่รับผิดชอบ) และ `buildOrgScope()`
       ใช้ 2 คอลัมน์นี้ผูกรหัส ↔ หน่วยงาน ↔ ไลน์ · ขาด = ทะเบียนรหัสว่างเปล่าแบบเงียบ */
    supabase.from('org_nodes').select('code, name, kind, parent_id, id, sort_order, cost_center, ref_line_id, division, inherit_scope').eq('is_active', true)
      .then(({ data }) => {
        const nodes = [...(data || [])].sort(orgNodeCompare);   // ลำดับผังมาตรฐาน (listOrder.js)
        setSectionOpts(nodes.filter(n => n.kind === 'section').map(n => n.code || n.name));
        setTeamOpts([...new Set(nodes.filter(n => n.kind === 'team').map(n => n.code || n.name))]);
        setDeptOpts([...new Set(nodes.filter(n => n.kind === 'department').map(n => n.code || n.name))]);
        /* 🔴 ขอบเขตต้องเลือก "แผนกขึ้นตรงฝ่าย" ได้ด้วย (2026-09-21 · feedback "ทำไม section ไม่ขึ้น")
           ผังองค์กรมี section แค่ PD1-4 / Planning&Store / TEST · หน่วยงานสนับสนุน (QA · MTN ·
           JIG MTN · DIE MTN) เป็น department ที่ `parent_id is null` = ขึ้นตรงฝ่าย ไม่มี section
           ⇒ เดิมช่องติ๊กมีแต่ section ⇒ บัญชีที่ scope = 'JIG MTN' (6 ใบ) / 'QA' (6 ใบ)
             **เปิดโมดัลมาแล้วไม่มีอะไรติ๊ก** ทั้งที่ตั้งไว้แล้ว = อ่านหน้าจอแล้วเข้าใจผิดว่ายังไม่ได้ตั้ง */
        setOrphanDeptOpts(orphanDepts(nodes.filter(n => n.kind === 'department'), nodes).map(n => n.code || n.name));
        setOrgNodes({ sections: nodes.filter(n => n.kind === 'section'), depts: nodes.filter(n => n.kind === 'department') });
        setOrgAllNodes(nodes);
      });
    /* 🏭 24/12 ดึงครบทุกหน้า (super user เห็นหลายโรงงาน = เกิน 1,000 ได้ · เดิมตัดเงียบ) · INET ขอ plant_node_id ไว้กรองตามโรงงานเป้าหมาย */
    fetchAllPages(() => supabase.from('employees')
      .select('id, employee_id_code, name, team, line_id, section, department, position, staff_kind, org_node_id' + (IS_GROUP ? ', plant_node_id' : ''))
      .eq('is_active', true).order('name'))
      .then(({ rows }) => setEmps(rows || []));
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    setFetchingUsers(true);
    /* 🏭 23/12 ระบบใหญ่ — บัญชีเกิน 1,000 = เดิมตัดเงียบที่เพดาน PostgREST ⇒ ดึงครบทุกหน้า (fetchAllPages)
       · `plant_node_id` มีเฉพาะฐาน INET (IS_GROUP) — ระบบเดิมห้ามขอ (ไม่มีคอลัมน์ = 400 ทั้งลิสต์) */
    const PROFILE_COLS = 'id, full_name, role, position, line_id, section, sections, resp_cost_centers, all_units, team, notify_email, employee_id, account_kind, scope_depth, scope_depth_src, org_node_id'
      + (IS_GROUP ? ', plant_node_id' : '');
    const { rows: profiles, error: profErr, truncated: profCut } = await fetchAllPages(() => supabase.from('profiles').select(PROFILE_COLS));
    setUsersErr(profErr ? profErr : (profCut ? tr('รายชื่อยาวเกินเพดานที่โหลด — บางบัญชีอาจไม่ขึ้น') : null));   // 🪪 org_node_id ต้องมา ไม่งั้น identityDiff() เทียบช่องนั้นไม่ได้แล้วเงียบ
    /* 🔴 get_auth_users() เป็น admin-only ฝั่ง DB (raise 'forbidden: admin only')
       ⇒ คนที่ /permissions ให้สิทธิ์เข้าหน้านี้แต่ไม่ใช่ role admin จะได้ลิสต์ที่ **ไม่มีอีเมลเลย**
       เดิมกลืน error ⇒ จอโกหกว่า "บัญชีพวกนี้ไม่มีอีเมล" · ต้องเขียนบนจอ (QC audit 08/10) */
    const { data: authUsers, error: eAuth } = await supabase.rpc('get_auth_users');
    setAuthErr(eAuth ? eAuth.message : null);

    const authMap = {};
    (authUsers || []).forEach(u => { authMap[u.id] = u; });

    // mtn_teams best-effort แยก query — คอลัมน์เพิ่งเพิ่ม (migration 20260722) ยังไม่ apply ก็ไม่พังลิสต์หลัก
    const mtnMap = {};
    const { rows: mtnRows, error: mtnErr } = await fetchAllPages(() => supabase.from('profiles').select('id, mtn_teams'));
    if (!mtnErr) (mtnRows || []).forEach(r => { mtnMap[r.id] = Array.isArray(r.mtn_teams) ? r.mtn_teams : []; });
    // is_dept_admin best-effort แยก query — คอลัมน์เพิ่งเพิ่ม (migration 20260803)
    const daMap = {};
    const { rows: daRows, error: daErr } = await fetchAllPages(() => supabase.from('profiles').select('id, is_dept_admin'));
    if (!daErr) (daRows || []).forEach(r => { daMap[r.id] = r.is_dept_admin === true; });

    setUsers((profiles || []).map(p => ({
      ...p,
      mtn_teams: mtnMap[p.id] || [],
      is_dept_admin: daMap[p.id] || false,
      email: authMap[p.id]?.email || '—',
      created_at: authMap[p.id]?.created_at || null,
      /* 🔴 ห้ามเขียน `|| null` ที่นี่ — undefined (อ่านไม่ได้/migration ยังไม่ลง) ต้องต่างจาก
         null (ไม่เคยเข้าเลย) ไม่งั้นจอชวนให้ลบบัญชีที่คนใช้อยู่ทุกวัน · กฎอยู่ utils/accountActivity.js */
      /* 🔴 RPC คืนแถวแต่ "ไม่มีคีย์" last_sign_in_at (migration 20261029 ยังไม่ apply — เกิดจริง 05/11: ทุกใบขึ้น
         "ไม่เคยเข้าใช้" ทั้งที่คนใช้อยู่ทุกวัน) ก็ต้องเป็น undefined เหมือนอ่านไม่ได้ · `?? null` ตีความคีย์ที่หายเป็น "ไม่เคยเข้า" */
      last_sign_in_at: authMap[p.id] && ('last_sign_in_at' in authMap[p.id]) ? authMap[p.id].last_sign_in_at : undefined,
    })));
    setFetchingUsers(false);
  };

  const setF = (key, val) => setForm(f => ({ ...f, [key]: val }));

  /* 💰 ดัชนีขอบเขต + ทะเบียน Cost Center — สร้างจากผัง/ไลน์ที่หน้านี้โหลดอยู่แล้ว **ไม่ยิงคิวรีเพิ่ม**
     ใช้ก้อนรวม `attachCc()` เพื่อกันการสลับดัชนี 2 ตัว (เหตุผลอยู่หัว `utils/ccScope.js`) */
  const ccReady = orgAllNodes !== null;
  const scopeIdx = useMemo(
    () => attachCc(buildOrgScope({ nodes: orgAllNodes || [], lines }), orgAllNodes || []),
    [orgAllNodes, lines],
  );
  /* เรียงแบบต้นไม้ (แม่ก่อนลูก) — ลำดับในแต่ละชั้นมาจาก sort_order ที่ /org-setup เพราะ `nodes`
     ถูก `.sort(orgNodeCompare)` ไว้ตอนโหลดแล้ว */
  const ccRowsAll = useMemo(() => scopeIdx.cc.catalogTree(), [scopeIdx]);
  /* 💰🔗 **ส่วนงาน/แผนก มีรหัส CC อยู่ในผังอยู่แล้ว — ต้องโชว์ให้เห็นว่าลิงก์กัน** (2026-10-22 · คำสั่ง user
     *"ตั้ง section แล้ว แต่ cc ไม่ขึ้น คือมันต้องลิงก์กันโดยธรรมชาติ"*)
     เดิมชิป 💰 ขึ้นเฉพาะบัญชีที่ **ติ๊กเอง** (`resp_cost_centers`) ⇒ แถวที่เหลืออ่านแล้วเหมือน "ไม่มี CC"
     ทั้งที่ส่วนงานของเขามีรหัสในผัง · ชั้นสิทธิ์ก็ใช้ส่วนงานนั้นตัดสินอยู่แล้ว
     🔴 ตกทอดจากโหนดแม่ด้วย (`ccOfNode`) — หน่วยที่ยังไม่ผูกรหัสเองต้องไม่กลายเป็น "ไม่มี" */
  const ccIdxNodes = useMemo(() => buildCcIndex(orgAllNodes || []), [orgAllNodes]);
  const ccOfUnitName = useCallback((name) => {
    const v = String(name || '').trim().toLowerCase();
    if (!v) return null;
    const n = (orgAllNodes || []).find(x => (x.kind === 'section' || x.kind === 'department')
      && [x.code, x.name].filter(Boolean).some(t => String(t).trim().toLowerCase() === v));
    return n ? (ccIdxNodes.ccOfNode(n.id)?.cc || null) : null;
  }, [orgAllNodes, ccIdxNodes]);
  const ccCov = useMemo(() => ccCoverage(scopeIdx, form.respCcs), [scopeIdx, form.respCcs]);
  /* รหัสที่ตั้งไว้แต่ผังไม่รู้จัก — เช็คได้เฉพาะเมื่อผังโหลดเสร็จ (ว่าง = ทะเบียนว่าง = ตะโกนผิด) */
  const ccUnknown = ccReady ? unknownRespCcs(scopeIdx, form.respCcs) : [];
  /* CC ที่ "ระบบอ่านได้เอง" จากพนักงานที่ผูกไว้ — ช่วยคนตั้งค่าไม่ต้องเดารหัส */
  const ccFromEmp = useMemo(() => {
    const emp = emps.find(e => String(e.id) === String(form.employeeId));
    if (!emp?.org_node_id) return null;
    const r = scopeIdx.cc.ccOfNode(emp.org_node_id);
    return r.cc ? { cc: r.cc, from: r.from?.name || r.from?.code || '', inherited: r.inherited } : null;
  }, [emps, form.employeeId, scopeIdx]);
  const toggleCc = (cc) => setF('respCcs', form.respCcs.includes(cc)
    ? form.respCcs.filter(x => x !== cc) : [...form.respCcs, cc]);

  /* 🧩 ③ + ④ ยุบเป็นช่องเดียว (2026-11-02 · คำสั่ง user "3 กับ 4 ควรรวมกัน · เลือก 4 ครอบคลุมอยู่แล้ว ตามผังองค์กร")
     `profiles.sections` (ขอบเขตที่เห็น) **derive** จาก CC ที่ติ๊ก — ไม่มีช่องติ๊กส่วนงานแยกอีก
     🔴 ไม่ติ๊ก CC เลย = ใช้ค่าเดิมเป๊ะ · ค่าเดิมที่แปลงเป็น CC ไม่ได้ = คงไว้ (ห้ามแคบลงเงียบ · utils/scopePicker.js) */
  /* 🔭 ขั้น 2 ของ docs/ORG-SCALE-GLOBAL-DESIGN.md — ค่าแนะนำของ ② มาจาก "โหนดที่พนักงานผูก × เลเวล"
     ยังเป็น **คำแนะนำ** เท่านั้น (ค่ามือชนะ) · วัด 02/11: สายผลิต 29 บัญชีที่ตำแหน่ง HR เป็นสมาชิก
     (operator/technician/engineer/clerk) แต่ถือชุดสิทธิ์หัวหน้า ⇒ ผังแนะนำแคบกว่าที่ตั้ง
     ⇒ จอต้องพูดว่า "ตำแหน่งในทะเบียนอาจไม่ตรงหน้าที่จริง" **ไม่ใช่** ชวนให้บีบขอบเขต */
  const nodesById = useMemo(() => Object.fromEntries((orgAllNodes || []).map(n => [String(n.id), n])), [orgAllNodes]);
  /* 🔄 รักษาการ/รับผิดชอบเพิ่มของบัญชีนี้ (`org_assignments` · จัดที่ /org-setup › มอบหมายหน่วย)
     คำสั่ง user 02/11: "ตำแหน่งจริงของ HR เป็นพื้นฐาน และเพิ่มความรับผิดชอบที่อาจรักษาการแทน"
     ⇒ ค่าแนะนำ ② = กว้างสุดระหว่างฐาน HR กับมอบหมายที่ยังมีผล · อ่านอย่างเดียวในจอนี้ */
  const [myAssignments, setMyAssignments] = useState([]);
  useEffect(() => {
    let alive = true;
    const pid = editingId;
    if (!pid) { setMyAssignments([]); return undefined; }
    supabase.from('org_assignments').select('id, org_node_id, kind, scope_depth, starts_on, ends_on')
      .eq('profile_id', pid)
      .then(({ data, error }) => { if (!alive) return; setMyAssignments(error ? [] : (data || [])); });
    return () => { alive = false; };
  }, [editingId]);
  const effSections = useMemo(
    () => deriveSections(ccIdxNodes, orgAllNodes || [], form.respCcs, form.sections),
    [ccIdxNodes, orgAllNodes, form.respCcs, form.sections]);
  const legacyUnmapped = useMemo(
    () => (orgAllNodes ? ccsForSections(ccIdxNodes, orgAllNodes, form.sections).unmapped : []),
    [ccIdxNodes, orgAllNodes, form.sections]);
  /* บัญชีเก่าที่ตั้ง sections ไว้แต่ยังไม่มี CC → ติ๊ก CC ให้เห็นบนจอว่า "ตั้งอยู่" (ครั้งเดียวต่อบัญชี)
     ไม่ทำ = เปิดจอมาต้นไม้ว่างทั้งที่ขอบเขตมีอยู่ = อ่านแล้วเข้าใจผิดว่ายังไม่ได้ตั้ง */
  const ccPrefilledFor = useRef(null);
  useEffect(() => {
    if (!orgAllNodes || !form.email) return;
    if (ccPrefilledFor.current === form.email) return;
    ccPrefilledFor.current = form.email;
    if (form.respCcs.length || !form.sections.length) return;
    const { ccs } = ccsForSections(ccIdxNodes, orgAllNodes, form.sections);
    if (ccs.length) setF('respCcs', ccs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgAllNodes, form.email]);

  /* + เพิ่มตำแหน่งใหม่ → insert positions (Main) ก่อน แล้วเลือกให้ — แทนช่อง "อื่นๆ (พิมพ์เอง)" เดิม (2026-09-07)
     ค่าที่พิมพ์เองไม่มีใน master → levelOfPosition() คืน null = คำเตือน AM/PM ไม่ทำงานเงียบๆ (Register.jsx ไม่มีช่องหนีอยู่แล้ว) */
  const addPosition = async () => {
    const key = String(newPos?.key || '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    const label = String(newPos?.label_th || '').trim();
    if (!key || !label) { setError('เพิ่มตำแหน่ง: กรอก key (a-z / ตัวเลข / _) และชื่อตำแหน่งภาษาไทย'); return; }
    if (!newPos?.level) { setError('เพิ่มตำแหน่ง: เลือกระดับงานของตำแหน่งนี้'); return; }
    if (posOpts().some(p => p.value === key)) { setF('position', key); setNewPos(null); return; }   // มีอยู่แล้ว = เลือกให้เลย
    setNewPosSaving(true);
    const ok = checkWrite(await supabase.from('positions').insert({ key, label_th: label, level: newPos.level, sort_order: 100 + posOpts().length }), tr("เพิ่มตำแหน่ง"));
    setNewPosSaving(false);
    if (!ok) return;
    clearPositionsCache();
    await loadPositions();       // ให้ positionLabel()/levelOfPosition() เห็นแถวใหม่ทันที
    setPosVer(v => v + 1);
    setError(null);
    setF('position', key);
    setNewPos(null);
  };
  /* ➕ เพิ่มคนนี้เข้าฐานพนักงาน แล้วผูกกับบัญชีทันที (เฟส 1 · 2026-09-21)
     ⚠️ สายสนับสนุน (QA/PE/ธุรการ/สโตร์) = `staff_kind: 'support'` + ไม่ต้องมีไลน์/ทีม
        → ไม่โผล่ในเช็คชื่อ/สกิล/กำลังคน (ตัวกรองอยู่ที่ src/utils/staffKind.js)
     ⚠️ `employee_id_code` เป็น not null — คนสายสนับสนุนที่ยังไม่มีรหัสจริงให้ออกรหัสชั่วคราวไปก่อน
        (แก้ทีหลังได้ที่ /operator) ห้ามปล่อยว่างเพราะ insert จะล้มเงียบๆ */
  const addEmployee = async () => {
    const name = String(newEmp?.name || '').trim();
    const code = String(newEmp?.employee_id_code || '').trim();
    if (!name) { setError('เพิ่มพนักงาน: กรอกชื่อ-นามสกุล'); return; }
    if (!code) { setError('เพิ่มพนักงาน: กรอกรหัสพนักงาน (ยังไม่มีรหัสจริงให้ใส่รหัสชั่วคราวไปก่อน)'); return; }
    /* รหัสซ้ำ = ระบบรู้อยู่แล้วว่าเป็นใคร ⇒ **ผูกให้เลย** ไม่ใช่บอกว่า "ซ้ำ" แล้วปล่อยคนงง
       (เกิดจริง 23/09: ค้นชื่อไม่เจอเพราะสะกดต่าง 1 ตัว → กดเพิ่ม → เจอ "รหัสซ้ำ" → ตัน) */
    const dup = emps.find(e => (e.employee_id_code || '').trim().toLowerCase() === code.toLowerCase());
    if (dup) {
      setForm(f => ({ ...f, employeeId: dup.id, fullName: dup.name || f.fullName }));
      setNewEmp(null);
      setError(null);
      setMessage(`${tr("รหัส")} ${code} ${tr("มีอยู่แล้วในฐานพนักงาน — ผูกบัญชีนี้กับ")} "${dup.name}" ${tr("ให้แล้ว (ตรวจชื่อให้ตรงก่อนบันทึก")})`);
      return;
    }
    /* 🔁 `emps` โหลดเฉพาะ is_active ⇒ คนที่ถูกปิดใช้งานไม่อยู่ในลิสต์ แต่รหัสยังอยู่ในฐาน (unique) — ถามฐานตรงก่อน insert
       (09/11 · employeeIdentity.js) · อ่านไม่ได้ = ไม่เพิ่ม (fail-closed) */
    setNewEmpSaving(true);
    const dupDb = await findEmployeeByCode(supabase, code);
    if (dupDb.error) { setNewEmpSaving(false); setError(`${tr("ตรวจรหัสซ้ำไม่ได้ — ยังไม่เพิ่ม")}: ${dupDb.error.message}`); return; }
    if (dupDb.row) { setNewEmpSaving(false); setError(duplicateEmployeeText(dupDb.row, { code })); return; }
    const { data: userData } = await supabase.auth.getUser();
    /* 🪪 ประกอบแถวที่ `utils/employeeIdentity.js` ที่เดียว — ทางเข้าอีกทางคือ /register
       ฟิลด์ที่ฟอร์มสั้นนี้ไม่มีช่อง (วันเริ่มงาน · ทีม · ไลน์ · รถรับส่ง · รูป) = `null`
       **ห้ามเดาค่าให้** — ไปเติมต่อที่ /operator (ค่าว่างคนเห็น ค่าที่ระบบเดาไม่มีใครรู้ว่าต้องแก้) */
    const row = newEmployeeRow({
      employeeIdCode: code,
      name,
      department: newEmp.department,
      section:    newEmp.section,
      orgSections: orgNodes.sections,
      orgDepts:    orgNodes.depts,
      staffKind:  newEmp.staff_kind,
      position:   form.position,
      createdBy:  userData?.user?.id,
    });
    const res = await supabase.from('employees').insert(row).select('id, employee_id_code, name, team, line_id, section, department, position').single();
    setNewEmpSaving(false);
    if (isDuplicateEmployeeError(res.error)) {   // สองคนกดพร้อมกันหลังด่านค้นหาผ่าน
      const again = await findEmployeeByCode(supabase, code);
      setError(duplicateEmployeeText(again.row, { code }));
      return;
    }
    if (!checkWrite(res, tr("เพิ่มพนักงานเข้าฐาน"))) return;
    const created = res.data;
    setEmps(prev => [...prev, created].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'th')));
    setForm(f => ({ ...f, employeeId: created.id, fullName: created.name || f.fullName }));
    setNewEmp(null);
    setError(null);
    setMessage(`${tr("เพิ่ม")} "${created.name}" ${tr("เข้าฐานพนักงานแล้ว และผูกกับบัญชีนี้ให้เรียบร้อย")}`);
  };

  const empById = useMemo(() => Object.fromEntries(emps.map(e => [e.id, e])), [emps]);
  /* 🩺 แถบ "งานค้างของทะเบียนบัญชี" — feedback user 19/10: *"กว่าจะเจอหน้าจอหลัก พวกแจ้งเตือนเต็มไปหมด"*
     5 แผงเดิมกางค้างไว้ทั้งหมด (29+6+15+1+10 รายการ) ⇒ ต้องเลื่อนยาวกว่าจะถึงตารางผู้ใช้
     🔴 **พับได้ แต่ห้ามหาย** — จำนวนทุกกองยังอยู่บนจอเป็นชิปเสมอ กดชิปแล้วกางกองนั้นตรงนั้น
        (กฎความซื่อสัตย์ของจอ: ข้อมูลไม่ครบ/มีงานค้าง ต้องเห็น ห้ามซ่อนเงียบ) */
  const [openWl, setOpenWl] = useState(null);   // คีย์กองที่กางอยู่ · null = พับหมด
  /* 🩺 จัดกลุ่มตามความรุนแรง (03/11 · ประชุม 02/11 A6 "หมายเหตุเยอะจนงงว่าอะไรผิดจริง")
     🔴 ตัวตัดสินแต่ละกองยังเป็นของกลางเดิมทุกตัว — `utils/userIssues.js` แค่จัด "ต้องแก้ / ข้อมูลประกอบ"
        + ประโยคเดียว "ผิดอะไร → ทางแก้" · ข้อมูลประกอบพับไว้แต่ตัวนับอยู่บนจอเสมอ */
  const [showInfoIssues, setShowInfoIssues] = useState(false);
  /* 🔎 ตารางกรองตามเรื่องค้าง (03/11 · user ส่งภาพ: "กดแล้วโชว์ไม่ตรงกับที่ให้แก้") — เดิมกดชิปแล้วกางลิสต์แยก
     แต่ตารางข้างล่างยังโชว์ทุกคน ⇒ ลิสต์กับตารางไม่ตรงกัน · ตอนนี้ตารางเป็นที่เดียวที่บอก "ใครค้างเรื่องนี้"
     null = ไม่กรอง · 'fix' = ทุกบัญชีที่ต้องแก้ · คีย์เรื่อง (USER_ISSUES.key) = เฉพาะเรื่องนั้น */
  const [tableIssue, setTableIssue] = useState(null);
  const onlyFixUsers = tableIssue != null;
  const setOnlyFixUsers = (v) => setTableIssue(cur => {
    const next = typeof v === 'function' ? v(cur != null) : v;
    return next ? 'fix' : null;
  });
  /* 🏭 23/12 — เห็นหลายโรงงาน (super / ผู้ดูหลายโรงงาน) = เลือกโรงงานแล้ว ตัวนับงานค้าง/คิว/ตาราง คิดเฉพาะโรงงานนั้น
     admin ไซต์ (เห็นโรงงานเดียว) / ระบบเดิม = `plantUsers === users` เหมือนเดิมทุกอย่าง */
  const plants = useMemo(() => plantsOf(orgAllNodes || []), [orgAllNodes]);
  const multiPlant = isMultiPlant(IS_GROUP, orgAllNodes || []);
  /* 🏭 ช่องติ๊ก Cost Center (④) — เห็นหลายโรงงาน = โชว์เฉพาะหน่วยใต้โรงงานของบัญชีที่กำลังแก้ (QA ของ P1/P2 ไม่ปน)
     ไม่รู้โรงงาน = ทุกแถวเหมือนเดิม (ไม่ซ่อนเงียบ) */
  const ccTargetPlant = !multiPlant ? null
    : (modalMode === 'edit' ? (users.find(u => u.id === editingId)?.plant_node_id || null) : (grpSite || grpSites?.mine || null));   // 24/12 สร้างให้โรงงานอื่น = CC ของโรงงานที่เลือก
  const ccRows = useMemo(() => ccRowsForPlant(ccRowsAll, ccTargetPlant, orgAllNodes || []), [ccRowsAll, ccTargetPlant, orgAllNodes]);
  const plantUsers = useMemo(() => (multiPlant && filterPlant ? users.filter(u => matchPlant(u, filterPlant)) : users),
    [users, multiPlant, filterPlant]);
  const issueIdx = useMemo(() => {
    const users = plantUsers;   // ⚠️ เงาชื่อเดิมโดยตั้งใจ — ตัวนับทุกตัวด้านล่างคิดจากชุดที่กรองโรงงานแล้ว
    const empOf = (u) => (u.employee_id ? empById[u.employee_id] : null);
    const tri = unlinkedTriage(users, emps);
    return buildUserIssues({
      toowide:  users.filter(scopeTooWide).map(u => u.id),
      ghost:    users.filter(scopeIneffective).map(u => u.id),
      unlinked: tri.personUnlinked.map(x => x.u.id),
      unknown:  tri.queue.map(x => x.u.id),
      review:   users.filter(needsScopeReview).map(u => u.id),
      fallback: users.map(u => ({ u, m: identityFallbacks(u, empOf(u)) })).filter(x => x.m.length)
        .map(x => ({ id: x.u.id, detail: x.m.map(m => m.label).join('/') })),
      mismatch: users.map(u => ({ u, d: identityDiff(u, empOf(u)) })).filter(x => x.d.length)
        .map(x => ({ id: x.u.id, detail: x.d.map(d => d.label).join('/') })),
      dual:     users.filter(u => dualMeaningInfo(u, empOf(u)).length).map(u => u.id),
    });
  }, [plantUsers, emps, empById]);
  /* ผลค้นพนักงาน — ถ้าคำค้นไม่ตรงใคร **ห้ามคืนลิสต์ว่าง** (ลิสต์ว่าง = คนอ่านสรุปว่า "ไม่มีคนนี้"
     แล้วไปสร้างซ้ำ — เกิดจริง 23/09) · คืนทุกคนแทน แล้วขึ้นป้ายบอกว่าไม่พบคำค้น */
  /* 🏭 24/12 (user: "ชื่อพนักงานควรกรองมาด้วยหลังเลือกบริษัท") — ระบบกรุ๊ป: ตัวเลือกพนักงาน = เฉพาะโรงงานเป้าหมาย
     (แก้ไข = โรงงานของบัญชีนั้น · สร้างให้โรงงานอื่น = ที่เลือก · สร้างปกติ = โรงงานตัวเอง) · ไม่รู้โรงงานเป้าหมาย = ไม่กรอง (เดิม) */
  const empTargetPlant = !IS_GROUP ? null
    : modalMode === 'edit' ? (users.find(u => u.id === editingId)?.plant_node_id || null)
    : (grpSite || grpSites?.mine || null);
  const empsInPlant = useMemo(() => (empTargetPlant
    ? emps.filter(e => String(e.plant_node_id) === String(empTargetPlant) || String(e.id) === String(form.employeeId))
    : emps), [emps, empTargetPlant, form.employeeId]);
  const empMatches = useMemo(() => {
    const q = nzThai(empSearch);
    if (!q) return empsInPlant;
    const hit = empsInPlant.filter(e => nzThai(e.name).includes(q) || nzThai(e.employee_id_code).includes(q));
    return hit.length ? hit : empsInPlant;
  }, [empsInPlant, empSearch]);
  const empSearchMissed = !!nzThai(empSearch) && !empsInPlant.some(e =>
    nzThai(e.name).includes(nzThai(empSearch)) || nzThai(e.employee_id_code).includes(nzThai(empSearch)));
  const lineName = (id) => lines.find(l => String(l.id) === String(id))?.name || '';
  /* 🪪 ค่าดิบในแถบ "ไม่ตรงกัน" ต้องอ่านออก — uuid ของผัง/คีย์ตำแหน่ง คนอ่านไม่รู้เรื่อง
     ไม่รู้จัก id = โชว์ค่าดิบไว้ ห้ามโชว์ "—" (คนจะนึกว่าว่าง ทั้งที่มีค่าแต่ชี้ไปที่ที่ลบไปแล้ว) */
  const idText = (key, v) => {
    if (v === null || v === undefined || v === '') return '—';
    if (key === 'line_id') return lineName(v) || `(${tr("ไลน์")} id ${v})`;
    if (key === 'position') return positionLabel(v) || String(v);
    if (key === 'org_node_id') {
      const n = [...(orgNodes.sections || []), ...(orgNodes.depts || [])].find(x => String(x.id) === String(v));
      return n ? (n.code || n.name) : `(${tr("หน่วย")} id ${String(v).slice(0, 8)}…)`;
    }
    return String(v);
  };
  /** ดึงตัวตนจากฐานพนักงานมาทับบัญชี — **เฉพาะช่องที่ต้องตรงกันจริง** (ทีม/ไลน์/ส่วนงาน)
   *  🔴 `position` / `org_node_id` ไม่อยู่ใน `IDENTITY_FIELDS` แล้ว (13/10 · คำสั่ง user)
   *     2 ฝั่งตอบคนละคำถาม — ตำแหน่งตามบริษัท vs ตำแหน่งที่ปฏิบัติงาน ⇒ **ทับ = ข้อมูลหาย** */
  const syncFromEmployee = async (u) => {
    const e = empById[u.employee_id];
    if (!e) return;
    /* 🔴 ค่าที่เขียนมาจาก `syncPatch()` ที่เดียว — **ช่องที่ฐานพนักงานว่าง ต้องไม่ถูกแตะ** (14/10)
       สูตรจริงคือ `emp.<f> ?? profile.<f>` ⇒ ช่องที่ฐานพนักงานว่าง ระบบใช้ค่าในบัญชีอยู่
       เขียน null ทับ = ค่าที่ใช้งานอยู่หายถาวร (ไม่มี audit ของ UPDATE) */
    const { data, error } = await supabase.from('profiles')
      .update(syncPatch(e))
      .eq('id', u.id).select('id');
    // RLS ปฏิเสธ update = 0 แถว ไม่ error → ต้องนับแถว ห้ามขึ้นว่าสำเร็จลอยๆ
    // ⚠️ ปุ่มนี้อยู่บนตาราง (modal ปิดอยู่) — setError แสดงเฉพาะใน modal ⇒ ต้องเป็น toast ไม่งั้นล้มเงียบ (QC 05/10)
    if (error || !data?.length) { toast.error((tr('อัปเดตไม่สำเร็จ') + ': ') + (error?.message || tr("ไม่มีสิทธิ์แก้บัญชีนี้"))); return; }
    setMessage(`${tr("อัปเดต")} "${u.full_name}" ${tr("ให้ตรงกับฐานพนักงานแล้ว")}`);
    fetchUsers();
  };

  /* 🔴 ขั้นย่อยหลังสร้าง/แก้บัญชี (QC 05/10) — **คืนข้อความ error (หรือ null) ให้ผู้เรียกรวบ** ห้าม setError เอง
     เดิม setError แล้วผู้เรียก setShowModal(false) + ข้อความเขียว "สำเร็จ" ⇒ error อยู่ใน modal ที่ปิดไปแล้ว = มองไม่เห็น
     ⇒ admin เข้าใจว่าผูกพนักงาน/ตั้งขอบเขต/แอดมินหน่วยงานแล้ว ทั้งที่ไม่ได้ตั้ง
     นับแถวด้วย — RLS ปฏิเสธ UPDATE = 0 แถว ไม่ error (กฎเขียน DB ข้อ 2) */
  const subStepErr = (label, { data, error }) => {
    if (error) return `${label}: ${error.message}`;
    if (!data?.length) return `${label}: ${tr("ไม่มีแถวถูกแก้ (ไม่มีสิทธิ์")}?)`;
    return null;
  };
  // เขียน mtn_teams แยก (คอลัมน์เพิ่ม 20260722 · create-user edge ยังไม่รู้จัก field นี้)
  //   role ที่ไม่เกี่ยวงานซ่อม → เคลียร์เป็น null · 42703 (ยังไม่ apply migration) = ข้ามได้ ไม่ใช่ความล้มเหลว
  const saveMtnTeams = async (id) => {
    if (!id) return null;
    const val = isMtnTeamRole(form.role) && form.mtnTeams.length ? form.mtnTeams : null;
    const res = await supabase.from('profiles').update({ mtn_teams: val }).eq('id', id).select('id');
    if (res.error?.code === '42703') return null;
    return subStepErr('ทีมช่างซ่อม', res);
  };

  // เขียน employee_id / account_kind แยก best-effort (create-user edge ยังไม่รู้จัก field พวกนี้)
  //   บัญชีหน่วยงาน = ไม่ผูกพนักงาน (employee_id null) โดยตั้งใจ
  const saveEmpLink = async (id) => {
    if (!id) return;
    const kind = form.accountKind || null;
    const eid  = kind === 'person' ? (form.employeeId || null) : null;
    const res = await supabase.from('profiles')
      .update({ employee_id: eid, account_kind: kind }).eq('id', id).select('id');
    // ⚠️ ห้ามเงียบ — ยังไม่ apply migration แล้วบอกว่าสำเร็จ = คนเข้าใจผิดว่าผูกแล้ว
    return subStepErr('ผูกกับพนักงาน', res);
  };

  /* 🔭 ความกว้างของขอบเขต — เขียนตามหลังตอน "สร้างบัญชีใหม่"
     (edge function create-user ยังไม่รู้จักคอลัมน์นี้ ⇒ แถวใหม่จะได้ default `unit` ของคอลัมน์ไปก่อน
      ซึ่ง**แคบ** = ปลอดภัยตาม deny-by-default · แล้วค่อยอัพเป็นค่าที่ admin เลือก)
     ⚠️ ห้ามเงียบเมื่อล้ม — บอกว่าสร้างสำเร็จทั้งที่ขอบเขตไม่ได้ตั้ง = คนเข้าใจผิดว่าคุมแล้ว */
  const saveScopeDepth = async (id) => {
    if (!id) return null;
    const res = await supabase.from('profiles')
      .update({ scope_depth: form.scopeDepth || 'unit', scope_depth_src: 'manual' })
      .eq('id', id).select('id');
    return subStepErr('ขอบเขตการมองเห็น', res);
  };

  /* 💰 Cost Center ที่รับผิดชอบ (ชั้นสิทธิ์ที่ 3 แกน CC · migration 20261016) — เขียนแยกทั้ง "สร้าง"
     และ "แก้" โดยตั้งใจ: edge function `create-user` ยังไม่รู้จักคอลัมน์นี้ และถ้าเอาไปใส่ก้อน
     update หลัก แล้วคอลัมน์ยังไม่ apply (42703) จะพาการแก้บัญชี**ทั้งก้อน**ล้มไปด้วย
     🔴 ว่าง = ถอยไปใช้ `profiles.section` เหมือนเดิม (ไม่ใช่ "แก้อะไรไม่ได้") — ดู `respScopesOf()` */
  const saveRespCcs = async (id) => {
    if (!id) return null;
    const res = await supabase.from('profiles')
      .update({ resp_cost_centers: form.respCcs || [] }).eq('id', id).select('id');
    if (res.error?.code === '42703') return 'Cost Center ที่รับผิดชอบ: ยังไม่ได้ apply migration 20261016';
    return subStepErr('Cost Center ที่รับผิดชอบ', res);
  };

  /* 🌐 ใบผ่านข้ามหน่วย **รายคน** (`profiles.all_units` · 13/11 audit role↔scope · คำสั่ง user)
     เดิมเป็นคีย์ `scope:all_units` ของ role ⇒ "manager/qa ทั้ง role แก้ได้ทั้งโรงงาน" — ถอดแล้ว ตั้งรายคนที่นี่แทน
     · ฝั่งจอ `UserContext.allUnits` · ฝั่ง DB `app_all_units()` อ่านช่องเดียวกัน · admin ไม่ต้องตั้ง
     🔴 trigger `protect_profile_role` กันคนตั้งให้ตัวเอง — เปลี่ยนได้เฉพาะ admin */
  const saveAllUnits = async (id) => {
    if (!id) return null;
    const res = await supabase.from('profiles')
      .update({ all_units: form.allUnits === true }).eq('id', id).select('id');
    if (res.error?.code === '42703') return 'ใบผ่านข้ามหน่วย: ยังไม่ได้ apply migration 20261113_role_scope_p1';
    return subStepErr('ใบผ่านข้ามหน่วย', res);
  };

  // เขียน is_dept_admin แยก best-effort (คอลัมน์เพิ่งเพิ่ม 20260803 · create-user edge ยังไม่รู้จัก field นี้)
  //   role ที่ไม่เข้าเกณฑ์ (admin/display) → false เสมอ · error (ยังไม่ apply migration) = เงียบ
  const saveDeptAdmin = async (id) => {
    if (!id) return null;
    const val = DEPT_ADMIN_ELIGIBLE(form.role) ? !!form.deptAdmin : false;
    // supabase-js ไม่ throw — try/catch เดิมไม่มีวันจับ · migration 20260803 apply แล้ว ไม่มีเหตุให้เงียบอีก
    const res = await supabase.from('profiles').update({ is_dept_admin: val }).eq('id', id).select('id');
    return subStepErr('แอดมินหน่วยงาน', res);
  };
  /* ── 🪪 คิว "บัญชีที่ยังไม่รู้ว่าเป็นใคร" — ปุ่มลัด 2 ทางจากในแถบ worklist (19/10) ────────
     ทางที่ 3 (ยังไม่มีชื่อในทะเบียนพนักงาน) ใช้ปุ่ม "แก้ไข" เปิดโมดัลเดิมที่มีปุ่มเพิ่มคนเข้าฐานอยู่แล้ว
     🔴 ทั้ง 2 ปุ่มนับแถวที่เขียนจริง — RLS ปฏิเสธ UPDATE = "สำเร็จ 0 แถว ไม่มี error" (กฎเหล็ก DB ข้อ 2) */
  const [triBusy, setTriBusy] = useState(null);   // id ที่กำลังเขียน (กันกดซ้ำ)
  const linkEmployee = async (u, emp) => {
    if (!u?.id || !emp?.id) return;
    /* 🔴 พนักงาน 1 คน = บัญชีเดียว (unique `profiles_employee_id_uniq`)
       เช็คก่อนเขียน แล้วบอกเป็นภาษาคน — เดิมปล่อยให้ชนแล้วเด้ง error ดิบจาก Postgres
       ("duplicate key value violates unique constraint …") ซึ่งคนอ่านไม่รู้ว่าต้องทำอะไรต่อ */
    const holder = users.find(x => x.employee_id === emp.id && x.id !== u.id);
    if (holder) {
      toast.error(`${emp.name} ${tr("ถูกผูกกับบัญชี")} "${holder.full_name || holder.email || '-'}" ${tr("อยู่แล้ว")}`
        + (' — ' + tr('พนักงาน 1 คนผูกได้บัญชีเดียว · ถ้าบัญชีนี้ซ้ำ ให้ลบหรือตั้งเป็นบัญชีกลางแทน')));
      return;
    }
    setTriBusy(u.id);
    const res = await supabase.from('profiles')
      .update({ employee_id: emp.id, account_kind: 'person' })
      .eq('id', u.id).select('id');
    /* ชนแม้เช็คแล้ว = จอถือรายชื่อเก่า (มีคนผูกไปเสี้ยววินาทีก่อน) — บอกให้รีเฟรช ห้ามโชว์ error ดิบ */
    if (res?.error?.code === '23505') {
      setTriBusy(null);
      toast.error(`${emp.name} ${tr("เพิ่งถูกผูกกับบัญชีอื่นไป — กดรีเฟรชแล้วดูใหม่อีกครั้ง")}`);
      fetchUsers();
      return;
    }
    const ok = checkWriteRows(res, tr("ผูกบัญชีกับพนักงาน"));
    setTriBusy(null);
    if (!ok) return;
    toast.success(`${tr("ผูก")} "${u.full_name || u.email}" ${tr("กับ")} ${emp.name} ${tr("แล้ว — ทีม/ไลน์/ส่วนงานจะอ่านจากฐานพนักงานต่อไป")}`);
    fetchUsers();
  };
  /** ติดป้าย "บัญชีกลาง" — ใช้ได้เฉพาะใบที่**ยังไม่ผูกตัวตน** (ผูกแล้วแปลว่าเป็นคน ต้องไปแก้ในโมดัล) */
  const markShared = async (u) => {
    if (!u?.id || u.employee_id) return;
    if (!await askConfirm(`${tr("ตั้ง")} "${u.full_name || u.email}" ${tr("เป็นบัญชีกลาง (จอ TV / ประจำเครื่อง")}) ?\n`
      + tr('บัญชีกลางไม่ผูกตัวตนพนักงาน และจะไม่ขึ้นในคิวนี้อีก'))) return;
    setTriBusy(u.id);
    const ok = checkWriteRows(await supabase.from('profiles')
      .update({ account_kind: 'shared' }).eq('id', u.id).select('id'), tr("ตั้งเป็นบัญชีกลาง"));
    setTriBusy(null);
    if (!ok) return;
    toast.success(tr("ตั้งเป็นบัญชีกลางแล้ว"));
    fetchUsers();
  };

  /** ผลรวมขั้นย่อย → ข้อความเขียวเฉพาะเมื่อครบทุกขั้น · ขาดขั้นไหน = toast แดงบอกรายขั้น (modal ปิดแล้วก็ยังเห็น) */
  const reportSubSteps = (okMsg, errs) => {
    const bad = errs.filter(Boolean);
    if (!bad.length) { setMessage(okMsg); return; }
    setMessage(null);
    toast.error(`${okMsg.replace(tr("สำเร็จ"), '')}${tr("แล้ว แต่บางส่วนตั้งไม่สำเร็จ")} — ${bad.join(' · ')} (${tr("เปิดแก้บัญชีนี้แล้วบันทึกซ้ำ")})`);
  };

  // ป้องกันบั๊ก fail-open: ถ้า supervisor/leader ไม่มี section/line_id ทุกหน้าที่กรองข้อมูลตาม
  // section/line_id จะข้าม condition แล้วโชว์ข้อมูลทุกไลน์ทุกแผนกเหมือน admin โดยไม่มีอะไรเตือน
  /* 🔴 บัญชีของคนต้องมีตัวตนเสมอ (2026-09-23 · เกิดจริง: บัญชี jennipha ถูกบันทึกโดย
     `account_kind='person'` แต่ `employee_id` และ `full_name` เป็น null ทั้งคู่
     ⇒ ลิสต์ผู้ใช้ขึ้น "ไม่ระบุชื่อ" · ทุกจอที่โชว์ชื่อผู้ทำ/ผู้อนุมัติได้ค่าว่างตามไปด้วย)
     เดิมช่องพนักงานมีดอกจัน * แต่ไม่มีตัวตรวจจริง — ชื่อที่พิมพ์ในช่องค้นไม่ได้ถูกบันทึกที่ไหนเลย */
  const validateIdentity = () => {
    if (form.accountKind === 'person' && !form.employeeId)
      return (tr('บัญชีของคนต้องผูกกับพนักงานในฐานข้อมูล — ถ้ายังไม่มีชื่อเขาในฐาน ให้กดปุ่ม') + ' ')
           + '"＋ ไม่มีชื่อในฐานพนักงาน — เพิ่มคนนี้เข้าฐาน" (ชื่อที่พิมพ์ในช่องค้นยังไม่ถูกบันทึก) '
           + '· ถ้านี่เป็นจอ TV หรือบัญชีประจำเครื่อง ให้เลือกประเภท "บัญชีกลาง (ไม่ใช่คน)" แทน';
    if (!form.accountKind)
      return 'เลือกประเภทบัญชีก่อน — บัญชีของคน (ต้องผูกตัวตน) หรือบัญชีกลาง (จอ TV / ประจำเครื่อง)';
    return null;
  };

  /** พนักงานที่ผูกกับบัญชีนี้ (บัญชีของคนเท่านั้น) — แหล่งความจริงของ "ตัวตน" */
  const linkedEmp = () => (form.accountKind === 'person' && form.employeeId ? empById[form.employeeId] : null);
  /** 🏠 บ้านจริงที่จะบันทึกลง `profiles.section` — **ทะเบียนพนักงานชนะ**
   *  (สูตรเดียวกับ `App.jsx`: `emp.section ?? ident.section` · 20/10)
   *  🔴 ห้ามกลับไปใช้ `form.sections[0]` — ช่องนั้นคือ "เห็นข้อมูลของใคร" คนละคำถามกับ "สังกัดหน่วยไหน" */
  const homeSectionForSave = () => (linkedEmp()?.section || form.homeSection || '') || null;

  const validateScope = () => {
    if (form.role === 'supervisor' && !effSections.length) return 'ชุดสิทธิ์ระดับส่วน ต้องติ๊กหน่วยที่ดูแล (③) อย่างน้อย 1 หน่วย ไม่งั้นจะเห็นข้อมูลทุกส่วนงานแบบไม่จำกัด';
    if (form.role === 'leader' && (!form.lineId || !form.team)) return 'ชุดสิทธิ์ระดับไลน์ ต้องกำหนดทั้งไลน์ผลิตและ Team ไม่งั้นจะเห็นข้อมูลทุกไลน์แบบไม่จำกัด';
    return null;
  };

  const openCreate = () => {
    setForm(emptyForm);
    setGrpSite('');
    setNewPos(null);
    setEditingId(null);
    setModalMode('create');
    setMessage(null);
    setError(null);
    setResetPw('');
    setShowModal(true);
  };

  const openEdit = (u) => {
    setDeleteBlock(null); setReassignTo('');
    setForm({
      email:       u.email,
      password:    '',
      fullName:    u.full_name    || '',
      role:        u.role         || 'supervisor',
      position:    u.position     || '',
      sections:    (u.sections?.length ? u.sections : (u.section ? [u.section] : [])),
      homeSection: u.section || '',      // บ้านจริงที่เก็บไว้ (บัญชีของคน: ทะเบียนพนักงานชนะตอนบันทึก)
      respCcs:     Array.isArray(u.resp_cost_centers) ? u.resp_cost_centers : [],
      allUnits:    u.all_units === true,
      scopeDepth:  u.scope_depth || 'unit',
      mtnTeams:    Array.isArray(u.mtn_teams) ? u.mtn_teams : [],
      deptAdmin:   u.is_dept_admin === true,
      lineId:      u.line_id      ? String(u.line_id) : '',
      team:        u.team         || '',
      notifyEmail: u.notify_email || '',
      accountKind: u.account_kind || (u.employee_id ? 'person' : ''),
      employeeId:  u.employee_id  || '',
    });
    setNewPos(null);   // ตำแหน่งนอก master ของ user เก่ายังโชว์ใน select พร้อมป้าย ⚠ (positionOptionsWith) — ไม่ต้องเปิดช่องพิมพ์เอง
    setEditingId(u.id);
    setModalMode('edit');
    setMessage(null);
    setError(null);
    setResetPw('');
    setShowModal(true);
  };

  useEffect(() => {
    if (!IS_GROUP || (!showModal && !showImport)) return;
    let live = true;
    /* 🏭 23/12 โหลดทั้งตอนสร้างและตอนแก้ไข — `all` = โรงงานที่ผู้ใช้คนนี้ดูแลได้ทั้งหมด (ใช้ย้ายโรงงานตอนแก้ไข)
       อ่านไม่ได้ = ไม่มีช่องโรงงาน (ไม่ใช่ "ย้ายได้ทุกที่") */
    supabase.rpc('grp_admin_overview').then(({ data, error: e }) => {
      if (!live) return;
      const plantSites = e ? [] : (data?.sites || []).filter((x) => x.kind === 'plant');
      setGrpSites(e ? { mine: null, list: [], all: [] }
        : { mine: data?.me?.my_site ?? null, list: plantSites.filter((x) => x.id !== data?.me?.my_site), all: plantSites });
    });
    return () => { live = false; };
  }, [showModal, showImport, modalMode]);

  const handleCreate = async () => {
    if (!form.email || !form.password) return setError('กรุณากรอก Email และรหัสผ่าน');
    const idErr = validateIdentity();
    if (idErr) return setError(idErr);
    const scopeErr = validateScope();
    if (scopeErr) return setError(scopeErr);
    setLoading(true);
    setMessage(null);
    setError(null);
    // สร้างให้ไซต์อื่น: ส่วนงาน/ไลน์/ทีมในฟอร์มเป็นของโรงงานผู้สร้าง ⇒ ไม่ส่ง · ไม่บันทึกค่าต่อท้าย (ให้ admin ไซต์นั้นตั้งต่อ)
    const otherSite = IS_GROUP && !!grpSite;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-user`,
        {
          method: 'POST',
          headers: {
            'Content-Type':  'application/json',
            'Authorization': `Bearer ${session.access_token}`,
            'apikey':        import.meta.env.VITE_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({
            email:        form.email,
            password:     form.password,
            role:         form.role,
            full_name:    form.fullName || null,
            position:     form.position || null,
            section:      homeSectionForSave(),
            sections:     effSections,   // 🧩 derive จาก CC ที่ติ๊ก (scopePicker.js)
            team:         form.team || null,
            line_id:      form.lineId ? Number(form.lineId) : null,
            notify_email: form.notifyEmail || null,
            /* 🏭 24/12 สร้างให้โรงงานอื่น: CC/พนักงานในฟอร์มกรองเป็นของโรงงานที่เลือกแล้ว ⇒ บันทึกได้ · เว้นไลน์ (ตัวเลือกไลน์ยังรวมทุกโรงงาน — ตามทะเบียนพนักงานแทน) */
            ...(otherSite ? { line_id: null, org_node_id: grpSite } : {}),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
      // create-user v14 เขียนโปรไฟล์ครบทุก field ในจังหวะเดียวแล้ว (ไม่มีจังหวะสองให้พลาด)
      // mtn_teams เขียนตามหลัง best-effort (edge ยังไม่รู้จัก field นี้)
      const subErrs = [
        await saveMtnTeams(data.user?.id),
        await saveDeptAdmin(data.user?.id),
        await saveEmpLink(data.user?.id),
        await saveScopeDepth(data.user?.id),
        await saveRespCcs(data.user?.id),
        await saveAllUnits(data.user?.id),
      ];
      reportSubSteps(`${tr("สร้าง")} user "${form.email}" (${form.role}) ${tr("สำเร็จ")}`, subErrs);
      setShowModal(false);
      fetchUsers();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // admin ตั้งรหัสผ่านใหม่ให้ user (ลืมรหัส/login ไม่ได้) — ผ่าน Edge Function reset-user-password
  // (admin-only ฝั่ง server + ห้ามใช้กับบัญชี admin — เจ้าตัวเปลี่ยนเองผ่านเมนูเปลี่ยนรหัสผ่าน)
  const handleResetPassword = async () => {
    const who = form.fullName || form.email;
    if (resetPw.length < 6) return setError('รหัสผ่านใหม่ต้องยาวอย่างน้อย 6 ตัวอักษร');
    if (!await askConfirm(`${tr("ตั้งรหัสผ่านใหม่ให้")} "${who}" ?\n\n${tr("รหัสเดิมจะใช้ไม่ได้ทันที — อย่าลืมแจ้งรหัสใหม่ให้เจ้าตัว")}`)) return;
    setResetPwBusy(true); setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/reset-user-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
          'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ user_id: editingId, new_password: resetPw }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'รีเซ็ตรหัสผ่านไม่สำเร็จ');
      setResetPw('');
      setMessage(`${tr("ตั้งรหัสผ่านใหม่ให้")} "${who}" ${tr("แล้ว — แจ้งรหัสใหม่ให้เจ้าตัวด้วย")}`);
      setShowModal(false);
    } catch (err) { setError(err.message); }
    finally { setResetPwBusy(false); }
  };

  /* ลบบัญชี · `moveTo` = id บัญชีที่จะรับโอนประวัติก่อนลบ (กดจากแผง deleteBlock หลังรอบแรกติด 409)
     🔴 ประวัติ "ใครตรวจ/ใครสร้าง" ห้ามหายเงียบ — edge ไม่ลบจนกว่าจะไม่มีอะไรผูก หรือสั่งโอนชัดๆ (edge-functions.md §delete-user) */
  const handleDelete = async (moveTo = null) => {
    const who = form.fullName || form.email;
    const dest = moveTo ? users.find(u => u.id === moveTo) : null;
    const ask = moveTo
      ? `${tr("โอนประวัติทั้งหมดของ")} "${who}" ${tr("ให้บัญชี")} "${dest?.full_name || dest?.email || moveTo}" ${tr("แล้วลบ")} "${who}" ${tr("ถาวร?\\n\\nใช้เฉพาะกรณีเป็นคนเดียวกัน — ประวัติ (ใครตรวจ/ใครสร้าง) จะกลายเป็นชื่อบัญชีปลายทาง กู้คืนไม่ได้")}`
      : `${tr("ลบผู้ใช้")} "${who}" ${tr("ถาวร?\\n\\nบัญชี login และสิทธิ์ทั้งหมดจะถูกลบ กู้คืนไม่ได้")}`;
    if (!await askConfirm(ask)) return;
    setLoading(true); setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-user`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
          'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify(moveTo ? { user_id: editingId, reassign_to: moveTo } : { user_id: editingId }),
      });
      const data = await res.json();
      if (res.status === 409 && Array.isArray(data.blockers) && data.blockers.length) {
        setDeleteBlock({ blockers: data.blockers });
        setError(null);
        return;
      }
      if (!res.ok) throw new Error(data.error || 'ลบไม่สำเร็จ');
      const movedN = (data.moved || []).reduce((s, m) => s + Number(m.n || 0), 0);
      setMessage(movedN
        ? `${tr("ลบผู้ใช้")} "${who}" ${tr("แล้ว · โอนประวัติ")} ${movedN} ${tr("รายการให้")} "${dest?.full_name || dest?.email || ''}"`
        : `${tr("ลบผู้ใช้")} "${who}" ${tr("แล้ว")}`);
      setDeleteBlock(null); setReassignTo('');
      setShowModal(false);
      fetchUsers();
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  const handleUpdate = async () => {
    const idErr = validateIdentity();
    if (idErr) return setError(idErr);
    const scopeErr = validateScope();
    if (scopeErr) return setError(scopeErr);
    setMessage(null);
    setError(null);
    setLoading(true);
    try {
      const { data: updRows, error: err } = await supabase.from('profiles').update({
        full_name:    form.fullName    || null,
        role:         form.role,
        position:     form.position    || null,
        section:      homeSectionForSave(),
        sections:     effSections.length ? effSections : null,   // 🧩 derive จาก CC ที่ติ๊ก (scopePicker.js)
        /* 🔭 ความกว้างที่ "คนเลือกเอง" — ต่างจาก legacy_open ที่ได้ all มาจากการเว้นว่าง
           (docs/ACCESS-CONTROL-STANDARDS.md §2 · ขอบเขตตัดสิทธิ์ให้แคบลงเท่านั้น ห้ามขยาย) */
        scope_depth:     form.scopeDepth || 'unit',
        scope_depth_src: 'manual',
        team:         form.team        || null,
        line_id:      form.lineId      ? Number(form.lineId) : null,
        notify_email: form.notifyEmail || null,
      }).eq('id', editingId).select('id');
      if (err) throw err;
      // RLS ปฏิเสธ = 0 แถว ไม่ error — ห้ามขึ้นเขียว (modal ยังเปิด ⇒ setError ผ่าน catch เห็นได้)
      if (!updRows?.length) throw new Error('บันทึกไม่สำเร็จ — ไม่มีสิทธิ์แก้บัญชีนี้ หรือบัญชีถูกลบไปแล้ว');
      const subErrs = [
        await saveMtnTeams(editingId),   // แยกเขียน กัน edit พังถ้ายังไม่ apply migration
        await saveDeptAdmin(editingId),  // (migration 20260803)
        await saveEmpLink(editingId),    // (migration 20260821)
        await saveRespCcs(editingId),    // (migration 20261016)
        await saveAllUnits(editingId),   // (migration 20261113 · ใบผ่านข้ามหน่วยรายคน)
      ];
      reportSubSteps('อัปเดตข้อมูลผู้ใช้สำเร็จ', subErrs);
      setShowModal(false);
      fetchUsers();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const norm = (v) => (v || '').toString().trim().toLowerCase();
  /* 🕵️ เวลาอ้างอิงของคอลัมน์ "เข้าใช้ล่าสุด" — จับครั้งเดียวต่อ render ให้ทุกแถวเทียบฐานเดียวกัน
     (ตัวตัดสินอยู่ utils/accountActivity.js และรับ now เข้าไป ไม่ไปอ่านนาฬิกาเอง) */
  const nowMs = Date.now();
  const actSum = useMemo(() => activitySummary(plantUsers, { now: nowMs }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plantUsers]);   // nowMs เปลี่ยนทุก render — ใส่ใน deps = คิดใหม่ทุกครั้งโดยเปล่าประโยชน์
  const actText = activitySummaryText(actSum);
  const toggleSort = (key) => setSort(prev => prev.key === key
    ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
    : { key, dir: key === 'created_at' ? 'desc' : 'asc' });

  const view = (() => {
    const kw = norm(q);
    let rows = plantUsers.filter(u => {
      if (tableIssue === 'fix' && !(issueIdx.byUser[u.id] || []).some(i => i.sev === SEV_FIX)) return false;
      if (tableIssue && tableIssue !== 'fix' && !(issueIdx.byUser[u.id] || []).some(i => i.key === tableIssue)) return false;
      if (filterRole && u.role !== filterRole) return false;
      if (filterSection) {
        const secs = u.sections?.length ? u.sections : (u.section ? [u.section] : []);
        if (!secs.includes(filterSection)) return false;
      }
      if (!kw) return true;
      return [u.full_name, u.email, u.position, u.section, ...(u.sections || [])].some(v => norm(v).includes(kw));
    });
    const val = (u) => {
      switch (sort.key) {
        case 'name':       return norm(u.full_name || u.email);
        case 'position':   return norm(u.position);
        case 'role':       return norm(u.role);
        case 'plant':      return norm(plantName(u.plant_node_id, orgAllNodes));
        case 'spg':        return norm(orgChainOf(u, orgAllNodes).spg);
        case 'company':    return norm(orgChainOf(u, orgAllNodes).company);
        case 'department': return norm(orgChainOf(u, orgAllNodes).department);
        case 'section':    return norm(u.sections?.length ? u.sections.join(',') : u.section);
        case 'line':       return norm(lines.find(l => l.id === u.line_id)?.name);
        case 'team':       return norm(u.team);
        case 'created_at': return u.created_at || '';
        // เรียง "เข้าใช้ล่าสุด": ไม่เคยเข้า/อ่านไม่ได้ ไปกองเดียวกันที่หัวลิสต์ (เป็นของที่ต้องสะสาง)
        case 'last_login':  return u.last_sign_in_at || '';
        default:           return '';
      }
    };
    rows.sort((a, b) => {
      const cmp = val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0;
      return sort.dir === 'asc' ? cmp : -cmp;
    });
    return rows;
  })();

  // หัวตารางกดเรียงได้ — ลูกศรบอกคอลัมน์+ทิศทางที่ใช้อยู่
  const Th = ({ label, sortKey, style }) => (
    <th onClick={() => toggleSort(sortKey)} title={tr('คลิกเพื่อเรียง')}
      style={{ ...style, cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}>
      {label} <span style={{ fontSize: 11, opacity: sort.key === sortKey ? 1 : 0.35 }}>
        {sort.key === sortKey ? (sort.dir === 'asc' ? '▲' : '▼') : '⇅'}
      </span>
    </th>
  );

  return (
    <Page>
      <PageHeader title={tr('จัดการผู้ใช้งาน')} icon="🔑" sub={tr('กำหนดสิทธิ์และสังกัด Section / Group / Team ของแต่ละ user')}
        actions={<>
          {IS_GROUP && <ImportButton k="user_accounts" tone="quiet" onClick={() => setShowImport(true)} />}
          <button type="button" className="pg-btn"
            onClick={openCreate} style={{ cursor: 'pointer' }}>
            {tr('เพิ่มผู้ใช้ใหม่')}
          </button>
        </>} />

      {message && (
        <NoticeBar tone="ok" style={{ marginBottom: 14 }}>
          {message}
        </NoticeBar>
      )}

      {/* Toolbar: ขอบเขต → ชุดสิทธิ์ → ค้นหา → ตัวนับ (UI-STANDARD 2026-09-24 · FilterBar คุมขนาดช่องเอง) */}
      <FilterBar style={{ marginBottom: 12 }}>
        {multiPlant && (
          /* 🏭 ระบบกรุ๊ป · เห็นหลายโรงงาน — เลือกโรงงานก่อน แล้วส่วนงาน (ชื่อซ้ำข้ามโรงงานได้ เช่น QA) จะไม่ปนกัน */
          <select value={filterPlant} onChange={e => setFilterPlant(e.target.value)} aria-label={tr('โรงงาน')}>
            <option value="">{tr(ALL.plant)}</option>
            {plants.map(pl => <option key={pl.id} value={pl.id}>{pl.name}{pl.code ? ` (${pl.code})` : ''}</option>)}
            <option value={NO_PLANT}>{tr('ไม่รู้โรงงาน')}</option>
          </select>
        )}
        <SectionScopeSelect lines={lines} value={filterSection} onChange={s => setFilterSection(s)} />
        <select value={filterRole} onChange={e => setFilterRole(e.target.value)}>
          <option value="">{tr(ALL.role)}</option>
          <RoleOptGroups />
        </select>
        <SearchInput value={q} onChange={setQ} fields={tr("ชื่อ / อีเมล / ตำแหน่ง")} />
        {(q || filterRole || filterSection || filterPlant || onlyFixUsers) && (
          <button onClick={() => { setQ(''); setFilterRole(''); setFilterSection(''); setFilterPlant(''); setOnlyFixUsers(false); }}
            style={{ padding: '8px 12px', borderRadius: 'var(--r-md)', fontSize: 12, border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--text2)', cursor: 'pointer' }}>
            {tr('ล้างตัวกรอง')}
          </button>
        )}
        <span className="spacer" />
        <span className="filter-count">
          {view.length === users.length ? `${tr("ทั้งหมด")} ${users.length} ${tr("คน")}` : `${tr("แสดง")} ${view.length} ${tr("จาก")} ${users.length} ${tr("คน")}`}
          {multiPlant && filterPlant && filterSection && <span style={{ marginLeft: 6, opacity: 0.7 }}>· {tr('ส่วนงานเฉพาะโรงงานที่เลือก')}</span>}
          <span style={{ marginLeft: 6, opacity: 0.7 }}>{tr('· ไม่มีการจำกัดจำนวน user')}</span>
        </span>
      </FilterBar>

      {/* 🔴 อ่านอีเมล login ไม่ได้ = ช่องอีเมลว่างทุกแถว · ต้องบอกว่า "อ่านไม่ได้" ไม่ใช่ "ไม่มี" (08/10) */}
      {usersErr && (
        <NoticeBar tone="warn" style={{ marginBottom: 10 }}>{tr('โหลดรายชื่อบัญชีไม่ครบ — ตัวเลข/ตารางด้านล่างอาจขาด')} · {String(usersErr)}</NoticeBar>
      )}
      {authErr && (
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--red)', padding: '8px 10px', marginBottom: 10,
          borderRadius: 'var(--r-md)', border: '1px solid var(--red-line)', background: 'var(--card-surf)' }}>
          ⚠ {tr("อ่านอีเมล login ไม่ได้ — ช่องอีเมลในตารางจะว่างทั้งหมด")} (<b>{tr('ไม่ได้หมายความว่าบัญชีไม่มีอีเมล')}</b>)
          <div style={{ fontWeight: 400, color: 'var(--text2)', marginTop: 2 }}>
            {tr("อีเมลอยู่ที่ `auth.users` ซึ่งอ่านได้เฉพาะ")} role <b>admin</b> {tr('· เหตุผลจากระบบ:')} {authErr}
          </div>
        </div>
      )}

      {/* 🕵️ บัญชีที่ไม่มีใครใช้ — ตอบคำถาม "ใบไหนลบ/ปิดได้" โดยไม่ต้องไปเปิด SQL Editor (29/10)
          🔴 ไม่เตือน ≠ ไม่มีปัญหา: อ่านไม่ได้ก็ต้องเขียน (activitySummaryText คุมข้อความให้แล้ว) */}
      {actText && (
        <div style={{ fontSize: 12, padding: '7px 10px', marginBottom: 10, borderRadius: 'var(--r-md)',
          border: '1px solid var(--border)', background: 'var(--card-surf)', boxShadow: 'var(--shadow-sm)' }}>
          <Icon glyph="🕵️" size="1em" /> <b>{tr('บัญชีที่ยังไม่มีการเข้าใช้')}</b> — {actText}
          <span style={{ color: 'var(--muted)' }}>
            {' '}{tr('· เรียงดูได้ที่คอลัมน์')} <b>{tr('เข้าใช้ล่าสุด')}</b>
          </span>
          <div style={{ color: 'var(--text2)', marginTop: 2 }}>
            ⚠️ {tr("บัญชี")} <b>{tr('จอ TV / บัญชีกลาง')}</b> {tr("ที่ยังไม่ได้ติดตั้งก็ขึ้น \"ไม่เคยเข้าใช้\" ด้วย — ดูชนิดบัญชีก่อนลบ")}
          </div>
        </div>
      )}

      {/* 🩺 แถบสรุปงานค้าง — จัดตามความรุนแรง (03/11 · ประชุม 02/11 A6)
          เดิม: ชิป 7 ก้อนสีส้มเท่ากันหมด ⇒ แอดมินแยกไม่ออกว่าอะไร "ผิดอยู่จริง" อะไรเป็นแค่ข้อมูลประกอบ
          ตอนนี้: บรรทัดสรุปตัวเลข → 🔴 ต้องแก้ (กางไว้) → ℹ️ ข้อมูลประกอบ (พับไว้ แต่ตัวนับอยู่บนจอเสมอ)
          · 1 บรรทัด/เรื่อง = "ผิดอะไร → ทางแก้ทางเดียว" (ข้อความอยู่ utils/userIssues.js ที่เดียว)
          · "ดูรายชื่อ" = กางกองรายละเอียดเดิมด้านล่าง (ปุ่มแก้รายบัญชีอยู่ที่นั่น) */}
      {!fetchingUsers && renderIssueSummary({ setTableIssue, tableIssue, setOnlyFixUsers, onlyFixUsers, setShowInfoIssues, showInfoIssues, openWl, setOpenWl, issueIdx })}

      {/* ── worklist: บัญชีที่ตัวตนไม่ตรงกับฐานพนักงาน / ยังไม่ระบุประเภท ──────────
          ⚠️ ห้ามซ่อนเงียบ — ข้อมูลไม่ตรงทำให้ "มองไม่เห็นกะตัวเอง" (Checkin กรองด้วย team ของบัญชี)
             เคสจริง: หัวหน้า 2 คนทีมสลับกัน เพราะ admin เดาตอนสร้างบัญชี */}
      {renderIdentityQueue({ emps, syncFromEmployee, users: plantUsers, empById, openWl, idText, triBusy, linkEmployee, openEdit, markShared })}

      {/* 📋 คิวทบทวนสิทธิ์ — ISO 27001 A.5.18 บังคับให้ทบทวนสิทธิ์เป็นรอบ
          `legacy_open` = บัญชีที่เห็นทั้งโรงงานเพราะ "ไม่เคยตั้งขอบเขต" ไม่ใช่เพราะมีคนตัดสินใจให้
          ⇒ แสดงเป็นตัวเลขให้ไล่เคลียร์จนหมดแล้วหายไปเอง (pattern เดียวกับ "ข้อมูลไม่ตรงผังองค์กร")
          🔴 ห้ามแก้ให้อัตโนมัติ — คนต้องเป็นคนตัดสินว่าใครควรเห็นแค่ไหน */}
      {renderScopeReview({ users: plantUsers, openWl })}

      {/* User Table */}
      <div id="user-table-anchor" style={{ scrollMarginTop: 12 }} />
      {tableIssue && renderTableIssueBanner({ issueIdx, tableIssue, setTableIssue })}
      {renderUserTable({ Th, fetchingUsers, users, tableIssue, q, filterRole, filterSection, view, lines, issueIdx, ccOfUnitName, nowMs, openEdit, chainOf: (u => orgChainOf(u, orgAllNodes)), showUpper: multiPlant })}

      {/* 📚 ตารางอ้างอิงชุดสิทธิ์ — หมวดที่เข้าได้ดึงจากตารางสิทธิ์จริง (role_permissions) ไม่ hardcode
          🔴 **พับเป็นค่าเริ่มต้น** (21/10 · user "มันรก ถ้าคนอยากดูค่อยกด show") — เป็นเอกสารอ้างอิง
             ไม่ใช่ของที่ต้องอ่านทุกครั้งที่เปิดหน้า · CollapseCard จำสถานะที่คนเลือกไว้ให้เอง */}
      {renderRoleReference()}

      {/* Create / Edit Modal */}
      {/* 📥 นำเข้าบัญชี — โรงงานที่นำเข้าได้ = ที่ผู้นำเข้าดูแล (grp_admin_overview) · อ่านไม่ได้ = ว่าง = ทุกแถวผิด (fail-closed) */}
      {IS_GROUP && showImport && (
        <UserImportPanel users={users} nodes={orgAllNodes || []}
          allowedPlantIds={grpSites ? (grpSites.all || []).map(x => x.id) : []}
          onClose={() => setShowImport(false)} onDone={fetchUsers} />
      )}
      {showModal && renderUserModal({ handleCreate, handleUpdate, setShowModal, setResetPw, handleResetPassword, resetPw, resetPwBusy, setEmpSearch, emps, setForm, empMatches, empSearchMissed, empSearch, newEmp, orgNodes, addEmployee, newEmpSaving, setNewEmp, newPos, setNewPos, addPosition, newPosSaving, sectionOpts, orphanDeptOpts, empById, teamOpts, lines, linkedEmp, orgAllNodes, myAssignments, nodesById, legacyUnmapped, homeSectionForSave, ccFromEmp, ccReady, ccSearch, setCcSearch, ccCov, ccRows, effSections, ccUnknown, toggleCc, form, setF, error, modalMode, users, editingId, deleteBlock, setReassignTo, handleDelete, reassignTo, loading, grpSites, grpSite, setGrpSite, editPlantName: multiPlant || IS_GROUP ? plantName(users.find(u => u.id === editingId)?.plant_node_id, orgAllNodes) : null })}
    </Page>
  );
}

