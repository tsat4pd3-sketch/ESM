import { useState, useEffect, useMemo, useContext } from 'react';
import { isOrphanDept, isUpperKind } from '../utils/orgLayers.js';   // 🏢 แผนกขึ้นตรง = ไม่มีแม่เป็นหน่วย (04/11)
import { UPPER_PARENT_KINDS, upperPath, isUnderUpper, activeChildrenOfUpper, companyTreeStatus, ORG_LEVEL_META, plantScope, upperChildren } from '../utils/orgUpper.js';   // 🌐 ชั้นบน กฎเดียวทุกแท็บ (22/12)
import { orgNodeCompare } from '../utils/listOrder';
import useOrgRegistry from '../utils/useOrgRegistry';
import { supabase } from '../supabaseClient';
import { loadLinesRes } from '../utils/useProductionLines';
import { UserContext } from '../App';
import { can } from '../utils/permissions';
import ReadOnlyNote from '../components/ReadOnlyNote';
import { toast } from '../components/Toast';
import {
  loadOrgNodeRefs, orgRefBlockMessage, orgRefDeleteNote, orgRefDeactivateNote,
  orgRefKeyChange, renameOrgRefs, ORG_KIND_TH,
} from '../utils/orgNodeRefs';
import { loadDivisions, divisionsSync, divisionOfNode } from '../utils/orgDivisions';
/* 🔴 "แก้/ย้ายโหนดนี้ได้ไหม" = กฎเดียวใน src/utils/orgNodeEdit.js (ปุ่ม · ลิสต์แม่ · ด่านตอนบันทึก) */
import { canEditOrgNode, canAddOrgNodeUnder, orgSaveBlockReason, filterParentOptions } from '../utils/orgNodeEdit';
import { laborMeta, laborTypeOfNode } from '../utils/laborType';
import CostCenterRatePanel from '../components/CostCenterRatePanel';
import OrgAssignmentsPanel from '../components/OrgAssignmentsPanel';   // 👔 ใครคุมหน่วยไหน + รักษาการ
import LineSelect from '../components/LineSelect';
import PersonSelect from '../components/PersonSelect';
import CostCenterSelect from '../components/CostCenterSelect';
import SearchSelect from '../components/SearchSelect';
import Segmented from '../components/Segmented';
import SimpleMasterPanel from '../components/SimpleMasterPanel';   // 🏢 ทะเบียนบริษัทในกลุ่ม (25/11)
import { masterDeleteGuard } from '../utils/masterRefs';
import { invalidateCompanies } from '../utils/useCompanies';

import InfoMore from '../components/InfoMore';
import PageHeader from '../components/PageHeader';
import useTabParam from '../utils/useTabParam';
import OpenCloseFilter from '../components/OpenCloseFilter';
import OrgUpperPanel from '../components/OrgUpperPanel';   // 🌐 จัดการชั้นบน กลุ่มบริษัท→โรงงาน (22/12)
import OrgTreeView from '../components/OrgTreeView';   // 🌳 มุมมองผังต้นไม้ (22/10 · คำสั่ง user "อยากมีหน้าวาดผัง")
import Page from '../components/Page';
import useRowPick from '../components/RowPick';
import { IconButton, DeleteButton } from '../components/IconButton';
import NoticeBar from '../components/NoticeBar';
import Modal from '../components/Modal';
import { tr } from '../utils/i18n';
import { tint } from '../utils/statusTone';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)
import { askConfirm } from '../utils/askConfirm';
import Icon from '../components/Icon';
import EmptyState from '../components/EmptyState';
import BusyButton from '../components/BusyButton';
/* 🔴 ชั้นไหนมีพาเนล/ปุ่มเพิ่มบนจอ ต้องมีป้ายครบทุกชั้น — ขาดตัวไหน หัวโมดัลขึ้น "เพิ่ม undefined"
   (เกิดจริง 05/10 ตอนเพิ่มชั้นทีมแล้วลืมเติมที่นี่ · มีด่าน regressionGuards) */
const KIND_LABEL = { section: 'Section / ส่วน', department: 'Department / แผนก', line: 'Group / กลุ่ม', team: 'Team / ทีม',
  company_group: 'กลุ่มบริษัท', spg: 'กลุ่มธุรกิจ (SPG)', company: 'บริษัท', plant: 'โรงงาน (Plant)' };
const COST_CENTER_REQUIRED = ['section', 'department', 'line'];

export default function OrgSetup() {
  /* ⚠️ หน้านี้เคยเป็น admin-only ล้วน → หน่วยงานสนับสนุนที่ยังไม่มีแผนกในผัง
     (เคสจริง 2026-08-24: `Planning&Store` มี 0 แผนก) ติดทางตัน — ระบบบอกให้มาเพิ่มที่นี่
     แต่เข้าหน้านี้ไม่ได้ และ bucket `dept_admin` ปลดล็อก `page:*` ไม่ได้โดยดีไซน์
     → เปิดหน้าให้ role สนับสนุน "ดูได้" + ให้ผู้ถือ `org:manage_own_unit`
       **แก้ได้เฉพาะแผนก/กลุ่มใต้ส่วนงานของตัวเอง** (precedent เดียวกับ `shift_schedule:edit_dept`)
     ⚠️ "ส่วนงานของฉัน" = `profiles.section` (คอลัมน์เดี่ยว) ห้ามใช้ `sections[]` — sections[] เป็น scope ทั้งระบบ
     ⚠️ โครงบริษัทระดับ Section ยังเป็นของ admin เท่านั้น (เพิ่ม/แก้/ลบ section ไม่เปิดให้หน่วยงาน) */
  const { role, section: myUnit } = useContext(UserContext);
  const canDivisions = can('org', 'manage_divisions', role);
  /* 🔑 "แก้โครงระดับ Section ทั้งผัง" = คีย์ `org:manage` (seed ไว้ admin เท่านั้น · ปรับได้ที่ /permissions)
     เดิม hardcode `role === 'admin'` ⇒ แจกให้ใครเพิ่มไม่ได้ (กวาด role=== รอบ 30/11) · ชื่อตัวแปรคงไว้ให้ scopeCtx/orgNodeEdit เดิม */
  const isAdmin  = can('org', 'manage', role);
  const canOwn   = can('org', 'manage_own_unit', role);   // ผ่าน bucket dept_admin ได้
  const [nodes, setNodes] = useState([]);
  const [lines, setLines] = useState([]);
  const [loading, setLoading] = useState(true);
  /* 🕳️ 15/12 อ่านผัง/ทะเบียนไลน์/ผู้เซ็นไม่ได้ = อ่านไม่ได้ ไม่ใช่ "ยังไม่มี Section" (UI §6.55)
     เดิมกลืน error ⇒ จอบอกผังว่าง แล้วคนกดเพิ่มโหนดซ้ำ/ตรวจ CC ซ้ำกับลิสต์ว่าง ⇒ fail-closed ทั้งหน้า */
  const [loadErr, setLoadErr] = useState(null);
  const [selUpper, setSelUpper] = useState(null);     // โหนดชั้นบนที่เลือก → กรองส่วนงาน · null = ทุกโรงงาน
  const [selSection, setSelSection] = useState(null);
  const [selDept, setSelDept] = useState(null);
  const [selLine, setSelLine] = useState(null);   // กลุ่มที่เลือก → ไล่ลงชั้น "ทีม"
  const [modal, setModal] = useState(null); // { kind, parentId, editing }
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formCostCenter, setFormCostCenter] = useState('');
  const [formRefLineId, setFormRefLineId] = useState('');
  const [formLaborType, setFormLaborType] = useState('direct'); // section: direct/indirect
  const [formDivision, setFormDivision] = useState('');        // ฝ่าย — ติดที่ node ระดับบนสุด ลูกตกทอด
  const [divReady, setDivReady] = useState(0);
  const [saving, setSaving] = useState(false);
  // ผู้เซ็น/อนุมัติใบค่าฝีมือ ราย section (ย้ายมาจาก LineSetup) — เก็บใน section_signers keyed by production_lines.section
  const [signersMap, setSignersMap] = useState({});   // sectionKey → {manager_name, ta_name, hrm_name}
  const [plSecSet, setPlSecSet]     = useState(new Set()); // ค่าจริงของ production_lines.section (ไว้ resolve key ให้ตรงกับใบค่าฝีมือ)
  const [sgManager, setSgManager]   = useState('');
  const [sgTA, setSgTA]             = useState('');
  const [sgHRM, setSgHRM]           = useState('');
  const [sgSaving, setSgSaving]     = useState(false);

  useEffect(() => { fetchAll(); }, []);

  const fetchAll = async () => {
    setLoading(true);
    const [{ data: orgData, error: orgErr }, lineDataRes, { data: signerRows, error: signerErr }] = await Promise.all([
      supabase.from('org_nodes').select('*').order('sort_order'),
      loadLinesRes(),
      supabase.from('section_signers').select('*'),
    ]);
  /* 🔴 30/10 — เดิมแกะแค่ `{ data }` ⇒ ทะเบียนไลน์โหลดไม่สำเร็จแล้วได้ลิสต์ว่าง **เงียบ**
     (หน้างาน PD1 แจ้ง "MO ไม่มีให้เลือกไลน์" ทั้งที่ฐานข้อมูลมีครบ) · เก็บผลทั้งก้อนไว้อ่าน error ได้ */
  const lineData = lineDataRes?.error ? null : lineDataRes.data;
    setNodes(orgData || []);
    setLines(lineData || []);
    setPlSecSet(new Set((lineData || []).map(l => l.section).filter(Boolean)));
    const sm = {}; (signerRows || []).forEach(r => { sm[r.section] = r; });
    setSignersMap(sm);
    setLoadErr(orgErr || lineDataRes?.error || signerErr || null);
    setLoading(false);
  };

  const ORPHAN = '__ORPHAN__';
  /* 🏢 ส่วนงานใหม่เกิดใต้ Plant (20/11) — มี plant ที่เปิดใช้ "ตัวเดียว" เท่านั้น ⇒ ผูกให้
     หลายตัว/ไม่มี = ค่าเดิม (parent ว่าง) ห้ามเดาว่าเป็นโรงงานไหน · ส่วนงานยังเป็นรากของชั้นหน่วยเหมือนเดิม (orgLayers) */
  const soloPlantId = useMemo(() => {
    const ps = nodes.filter(n => n.kind === 'plant' && n.is_active !== false);
    return ps.length === 1 ? ps[0].id : null;
  }, [nodes]);
  const sections = useMemo(() => nodes.filter(n => n.kind === 'section'), [nodes]);
  /* 🌐 ชั้นบน (22/12) — ทะเบียนบริษัท/โรงงานเทียบผัง ใช้ร่วมทุกแท็บ · ส่วนงานที่โชว์ = ใต้โหนดชั้นบนที่เลือก */
  const registry = useOrgRegistry(nodes);
  const shownSections = useMemo(() => sections.filter(x => isUnderUpper(x.id, selUpper, nodes)), [sections, selUpper, nodes]);
  /* 🏭 23/12 คำสั่ง user — แผงที่มีแถวผูกหน่วย (รักษาการ · activity rate) เห็นเฉพาะโรงงานที่คลิก ·
     คลิกชั้นเหนือโรงงาน (กลุ่ม/SPG/บริษัท) = ไม่โชว์ช่อง ส่วน/แผนก/กลุ่ม ให้เห็นแค่ลูกของตัวเอง */
  const scope = useMemo(() => plantScope(selUpper, nodes), [selUpper, nodes]);
  const upperKids = useMemo(() => (scope.mode === 'upper' ? upperChildren(scope.node.id, nodes) : []), [scope, nodes]);
  /* 🔀 แท็บจัดการหน่วยงาน: กรองแค่ เปิด/ปิด (UI §6.73) · หน่วยที่ปิดแต่ยังมีลูกเปิดอยู่ต้องยังเห็นในฝั่ง "เปิด" ไม่งั้นไล่ลงไปหาลูกไม่ได้ */
  const [closedView, setClosedView] = useState(false);
  const isOpenNode = useMemo(() => {
    const keep = new Set(), byId = new Map(nodes.map(n => [n.id, n]));
    nodes.filter(n => n.is_active !== false).forEach(n => { for (let x = n; x && !keep.has(x.id); x = byId.get(x.parent_id)) keep.add(x.id); });
    return (n) => keep.has(n.id);
  }, [nodes]);
  const closedNodes = useMemo(() => nodes.filter(n => n.is_active === false && n.kind !== 'team'), [nodes]);
  const upperLabel = (id) => upperPath(id, nodes).map(n => n.name).join(' › ');
  const selPlantId = nodes.find(n => n.id === selUpper)?.kind === 'plant' ? selUpper : null;
  const allDepts = useMemo(() => nodes.filter(n => n.kind === 'department'), [nodes]);
  const orphanDepts = useMemo(() => nodes.filter(n => isOrphanDept(n, nodes)), [nodes]);
  const deptsOf = (sectionId) => sectionId === ORPHAN
    ? orphanDepts
    : nodes.filter(n => n.kind === 'department' && n.parent_id === sectionId);
  const linesOf = (deptId) => nodes.filter(n => n.kind === 'line' && n.parent_id === deptId);
  /* 🔴 ชั้น "ทีม" มีจริงในผัง (`org_nodes kind='team'`) และถูกใช้งานอยู่ — `useOrgTeams()` อ่านไปทำ
     ลิสต์ทีม/กะทั้งระบบ (ผังไม่มีทีม = ถอยไป A/B/C เดิม) · แต่เดิมหน้านี้มีแค่ 3 ชั้น
     ⇒ ทีมที่ seed ไว้ "มองไม่เห็นจากที่ไหนเลย" แล้วไปโผล่ตอนลบกลุ่มว่า "ยังมีหน่วยงานลูก 3 รายการ"
     (เคสจริง 05/10 · user ถามว่า "ลูกอยู่ไหน" — Assembly Line A1 / Spare Part มีทีม A/B/C อยู่ใต้)
     **ห้ามถอดพาเนลทีมออก** ถ้าไม่ย้ายการจัดการทีมไปไว้ที่อื่นก่อน ไม่งั้นกลับไปเป็นทางตันเหมือนเดิม */
  const allLines = useMemo(() => nodes.filter(n => n.kind === 'line'), [nodes]);
  /* แท็บทีม: จัดกลุ่มตามสายชั้นบนของแต่ละกลุ่ม (กลุ่มบริษัท › SPG › … › โรงงาน) */
  const teamGroups = useMemo(() => {
    const m = new Map();
    allLines.forEach(l => { const p = upperPath(l.id, nodes).map(n => n.name).join(' › '); if (!m.has(p)) m.set(p, []); m.get(p).push(l); });
    return [...m].map(([path, lines]) => ({ path, lines })).sort((a, b) => (a.path ? 0 : 1) - (b.path ? 0 : 1));
  }, [allLines, nodes]);
  const teamsOf = (lineId) => nodes.filter(n => n.kind === 'team' && n.parent_id === lineId);

  /* id ของ section ที่ผู้ใช้สังกัด — เทียบทั้ง code และ name (บาง section ไม่มี code) */
  const mySecId = useMemo(() => {
    if (!myUnit) return null;
    const k = String(myUnit).trim().toLowerCase();
    const hit = sections.find(x => String(x.code || '').trim().toLowerCase() === k
                               || String(x.name || '').trim().toLowerCase() === k);
    return hit ? hit.id : null;
  }, [sections, myUnit]);
  /* แก้ได้ไหม — admin ทำได้ทุก node · ผู้ถือ manage_own_unit ทำได้เฉพาะแผนก/กลุ่มใต้ส่วนงานตัวเอง
     (section เป็นโครงบริษัท ไม่เปิดให้หน่วยงานแก้ ป้องกันการเปลี่ยนชื่อ/ลบส่วนงานอื่นแล้ว cascade ทั้งระบบ) */
  const scopeCtx = useMemo(() => ({ nodes, isAdmin, canOwn, mySecId }), [nodes, isAdmin, canOwn, mySecId]);
  /* 🌳 แท็บ: มุมมองผัง (ภาพรวมทั้งต้นไม้ + รหัส CC ซ้อนชั้น) · จัดการหน่วยงาน (4 คอลัมน์เดิม)
     ค่าเริ่มต้น = มุมมองผัง เพราะคำถามที่คนถามบ่อยที่สุดคือ "หน่วยไหนอยู่ใต้หน่วยไหน" */
  const [tab, setTab] = useTabParam(['tree', 'manage', 'teams', 'companies'], 'tree');
  const canEditNode    = (node)   => canEditOrgNode(node, scopeCtx);
  const canAddDeptHere = (secId)  => canAddOrgNodeUnder('department', secId, scopeCtx);
  const canAddLineHere = (deptId) => canAddOrgNodeUnder('line', deptId, scopeCtx);
  const canAddTeamHere = (lineId) => canAddOrgNodeUnder('team', lineId, scopeCtx);
  /* 🔴 ชั้นที่หน้านี้มีปุ่ม ➕ ต้องตัดสินได้ครบ — ห้ามเป็นเชน ternary ลงท้าย `: false`
     (เพิ่มชั้นใหม่ 05/10 แล้วลืมต่อสาขา = ปุ่มโชว์ แต่กดบันทึกเด้ง "แก้ได้เฉพาะ…" เกิดจริง)
     ⇒ ชุดชั้น + กฎอยู่ที่ `ORG_PARENT_KIND` ใน utils/orgNodeEdit.js ที่เดียว · มีด่าน regressionGuards */

  // single source: cost center ระดับไลน์มาจาก production_lines (ตั้งที่หน้าจัดการไลน์) — org group node ที่ผูก ref_line_id ไม่เก็บซ้ำ
  const lineById = useMemo(() => Object.fromEntries(lines.map(l => [String(l.id), l])), [lines]);

  /* 🗂️ กลุ่มที่อยู่ใต้แผนกสายสนับสนุน "ไม่มีไลน์ผลิตให้ผูก" — ถามไปก็ตอบไม่ได้ (feedback user 24/09:
     *"ลูกของ indirect ไม่น่าต้องเลือกไลน์ผลิตนะ"* — เคสจริง: `Store Semi` ใต้ PLN & STO › STORE)
     `labor_type` ตั้งได้แค่ระดับ section/department ⇒ กลุ่มต้องไต่ขึ้นไปหาแม่ (laborTypeOfNode) */
  const modalParentLabor = useMemo(
    () => (modal?.kind === 'line' && modal.parentId ? laborTypeOfNode(modal.parentId, nodes) : null),
    [modal, nodes]);
  // รหัส cost center ที่มีใช้อยู่แล้ว (ผัง + ไลน์) — datalist ให้ reuse รหัสเดิม ไม่พิมพ์เพี้ยน (ยังไม่มี master cost_centers) 2026-09-07
  const ccCodes = useMemo(() => [...new Set([...nodes.map(n => n.cost_center), ...lines.map(l => l.cost_center)].map(c => String(c || '').trim()).filter(Boolean))].sort(), [nodes, lines]);
  const lineCostCenter = (node) => {
    if (node?.kind === 'line' && node.ref_line_id) { const pl = lineById[String(node.ref_line_id)]; if (pl) return pl.cost_center || ''; }
    return node?.cost_center || '';
  };
  const isLinkedLine = (node) => node?.kind === 'line' && !!node?.ref_line_id;

  const parentOptionsFor = (kind) => {
    /* 🌐 ชั้นบน + โรงงานของส่วนงาน — เฉพาะที่เปิดใช้ + แม่เดิมของแถวที่กำลังแก้ (ปิดไปแล้วก็ต้องเห็นว่าอยู่ไหน) */
    if (UPPER_PARENT_KINDS[kind]) return nodes
      .filter(n => UPPER_PARENT_KINDS[kind].includes(n.kind) && (n.is_active !== false || n.id === modal?.editing?.parent_id))
      .sort(orgNodeCompare).map(n => ({ id: n.id, label: upperLabel(n.id) }));
    if (kind === 'department') return sections.map(s => ({ id: s.id, label: s.name }));
    if (kind === 'line') return allDepts.map(d => {
      const sec = sections.find(s => s.id === d.parent_id);
      return { id: d.id, label: `${sec ? sec.name : tr('ขึ้นตรงฝ่าย')} > ${d.name}` };
    });
    if (kind === 'team') return allLines.map(l => {
      const dep = allDepts.find(d => d.id === l.parent_id);
      return { id: l.id, label: `${dep ? dep.name : tr('ไม่มีแผนก')} > ${l.name}` };
    });
    return [];
  };
  const PARENT_LABEL = { department: 'อยู่ภายใต้ Section', line: 'อยู่ภายใต้ Department', team: 'อยู่ภายใต้ Group',
    spg: 'อยู่ภายใต้ กลุ่มบริษัท', company: 'อยู่ภายใต้ SPG', plant: 'อยู่ภายใต้ บริษัท หรือ SPG', section: 'อยู่ภายใต้ โรงงาน' };
  /* ลิสต์ "อยู่ภายใต้" = ตัวกรองการดู (ด่านจริง = orgSaveBlockReason ตอนกดบันทึก) — กฎเดียวกันทั้งสองชั้น */
  const parentChoices = useMemo(
    () => filterParentOptions(modal?.kind, modal ? parentOptionsFor(modal.kind) : [], scopeCtx),
    [modal?.kind, modal?.editing, scopeCtx],  // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    /* ส่วนงานที่เลือกไว้หลุดจากตัวกรองชั้นบน = เลื่อนไปตัวแรกที่เห็น (ห้ามค้างหน่วยที่มองไม่เห็นในลิสต์) */
    if (selSection === ORPHAN || shownSections.some(x => x.id === selSection)) return;
    setSelSection(shownSections[0]?.id || null);
  }, [shownSections]); // eslint-disable-line

  const currentDepts = selSection ? deptsOf(selSection) : [];
  useEffect(() => {
    if (currentDepts.length && !currentDepts.some(d => d.id === selDept)) setSelDept(currentDepts[0].id);
    if (!currentDepts.length) setSelDept(null);
  }, [selSection, nodes]); // eslint-disable-line

  const currentLines = selDept ? linesOf(selDept) : [];
  const currentTeams = selLine ? teamsOf(selLine) : [];

  // key ของ section_signers = ค่าที่ production_lines.section ใช้ (= ค่าที่ใบค่าฝีมืออ้างถึง)
  // resolve จาก node.code / node.name โดยเทียบกับค่าจริงใน production_lines กันคีย์ผิดจนข้อมูลกำพร้า
  const secKeyOf = (node) => {
    if (!node) return '';
    if (node.code && plSecSet.has(node.code)) return node.code;
    if (node.name && plSecSet.has(node.name)) return node.name;
    return node.code || node.name || '';
  };
  // โหลดชื่อผู้เซ็นของ section ที่เลือกเข้าฟอร์ม
  useEffect(() => {
    const node = sections.find(s => s.id === selSection);
    const row = signersMap[secKeyOf(node)] || {};
    setSgManager(row.manager_name || ''); setSgTA(row.ta_name || ''); setSgHRM(row.hrm_name || '');
  }, [selSection, signersMap, plSecSet, sections]); // eslint-disable-line
  /* 🔒 ผู้เซ็นใบค่าฝีมือ = ชื่อที่ถูกพิมพ์ลงช่องลายเซ็นเอกสารจริง (audit 2026-09-03)
     เดิมไม่มีด่านเลย → role สนับสนุนที่เข้าหน้านี้ได้ (16 บัญชี) แก้ผู้อนุมัติของส่วนงานอื่นได้
     admin = ทุกส่วนงาน · ผู้ถือ org:manage_own_unit = เฉพาะส่วนงานตัวเอง (หลักเดียวกับ isMyUnit ของตารางกะ) */
  const canEditSigners = (secId) => isAdmin || (canOwn && !!mySecId && secId === mySecId);
  const saveSigners = async () => {
    const node = sections.find(s => s.id === selSection);
    const key = secKeyOf(node);
    if (!key) return toast.error(tr("ส่วนงานนี้ยังไม่มี Code/ชื่อ — ตั้งก่อนบันทึกผู้เซ็น"));
    if (!canEditSigners(selSection)) return toast.error(tr("แก้ผู้เซ็นได้เฉพาะส่วนงานของตัวเอง"));
    setSgSaving(true);
    const row = { section: key, manager_name: sgManager || null, ta_name: sgTA || null, hrm_name: sgHRM || null, updated_at: new Date().toISOString() };
    // ⚠️ นับแถวที่เขียนจริง — RLS ปฏิเสธแล้วเงียบ (คืน 200 ไม่มี error) จะขึ้น toast เขียวทั้งที่ไม่ได้บันทึก
    const { data: wrote, error } = await supabase.from('section_signers')
      .upsert(row, { onConflict: 'section' }).select('section');
    if (error) toast.error(error.code === '42501' ? tr("ไม่มีสิทธิ์แก้ผู้เซ็นใบค่าฝีมือ") : 'Error: ' + error.message);
    else if (!wrote?.length) toast.error(tr("บันทึกไม่สำเร็จ — ไม่มีสิทธิ์แก้ผู้เซ็นของส่วนงานนี้"));
    else { setSignersMap(m => ({ ...m, [key]: row })); toast.success(tr("บันทึกผู้เซ็นแล้ว")); }
    setSgSaving(false);
  };

  useEffect(() => { loadDivisions().then(() => setDivReady(v => v + 1)); }, []);

  /* prefill = แถวจากทะเบียนที่ยังไม่ลงผัง (ชั้นบน) — เติมชื่อ/รหัสให้ แก้ได้ก่อนบันทึก */
  const openCreate = (kind, parentId, prefill = null) => {
    setFormName(prefill?.name || ''); setFormCode(prefill?.code || ''); setFormCostCenter(''); setFormRefLineId('');
    setFormLaborType('direct'); setFormDivision('');
    setModal({ kind, parentId, editing: null });
  };
  const openEdit = (node) => {
    setFormName(node.name); setFormCode(node.code || ''); setFormCostCenter(lineCostCenter(node));
    setFormRefLineId(node.ref_line_id ? String(node.ref_line_id) : '');
    setFormLaborType(node.labor_type || 'direct'); setFormDivision(node.division || '');
    setModal({ kind: node.kind, parentId: node.parent_id, editing: node });
  };

  const handleSave = async () => {
    if (!formName.trim()) return toast.error(tr("กรุณากรอกชื่อ"));
    /* guard ชั้นสอง — ซ่อนปุ่ม/กรองลิสต์อย่างเดียวไม่พอ (โมดัลอาจเปิดค้างไว้ตอนสิทธิ์เปลี่ยน)
       🔴 รวม "ปลายทาง" ด้วย — payload เขียน parent_id ตัวใหม่ เช็คแต่แถวเดิม = ย้ายออกนอกส่วนงานได้ */
    const block = orgSaveBlockReason({ kind: modal.kind, parentId: modal.parentId, editing: modal.editing, code: formCode }, scopeCtx);
    if (block) return toast.error(block);
    // group/line node ที่ผูก production_lines → cost center มาจาก production_lines (single source) ไม่บังคับ/ไม่เช็คซ้ำ
    const linkedLine = modal.kind === 'line' && !!formRefLineId;
    const linkedCC = linkedLine ? (lineById[String(formRefLineId)]?.cost_center || '') : '';
    if (COST_CENTER_REQUIRED.includes(modal.kind) && !linkedLine && !formCostCenter.trim()) {
      return toast.error(tr("กรุณากรอก Cost Center"));
    }
    if (!linkedLine && formCostCenter.trim()) {
      const dup = nodes.find(n =>
        n.is_active && n.cost_center && n.cost_center.trim() === formCostCenter.trim() && n.id !== modal.editing?.id
      );
      if (dup) return toast.error(`Cost Center ${tr("นี้ถูกใช้แล้วที่")} "${dup.name}" — ${tr("กรุณาเปลี่ยนเลข")}`);
    }
    /* 🔴 เปลี่ยน "คีย์" ของโหนด = สำเนาชื่อในทะเบียนอื่นชี้ของที่ไม่มีอยู่แล้ว (05/10)
         คีย์ = `code || name` · กลุ่มใช้ "ชื่อ" (ดู src/utils/orgNodeRefs.js)
       ⇒ ถามก่อน แล้วไล่เปลี่ยนตามให้ในคราวเดียว · ไม่เปลี่ยนตาม = คนหลุดหน่วยงานเงียบๆ
         (เคยต้องตามเก็บด้วย migration: 20261004_employees_department_typos_main.sql) */
    const editNode = modal.editing;
    const keyChg = editNode ? orgRefKeyChange(editNode, formName.trim(), formCode.trim() || null) : null;
    let cascade = null;
    if (keyChg) {
      const refs = await loadOrgNodeRefs(supabase, editNode, nodes);
      if (refs.partial) return toast.error(tr("ยังไม่บันทึก — ตรวจไม่ครบว่ามีใครอ้างชื่อเดิมอยู่ · ลองใหม่อีกครั้ง"));
      const affected = (refs.textEmp || 0) + (refs.textProf || 0);
      if (affected) {
        if (!await askConfirm(`${tr("เปลี่ยน")} "${keyChg.from}" → "${keyChg.to}" ?\n\n`
          + `${tr("ทะเบียนที่ยังอ้างชื่อเดิม")} ${affected} ${tr("รายการจะถูกเปลี่ยนตามให้ด้วย")}\n`
          + ('(' + tr('ถ้าไม่เปลี่ยนตาม คนเหล่านั้นจะหลุดจากหน่วยงานนี้เงียบๆ') + ')'))) return;
        cascade = keyChg;
      }
    }
    setSaving(true);
    const payload = {
      kind: modal.kind,
      name: formName.trim(),
      code: formCode.trim() || null,
      cost_center: linkedLine ? (linkedCC || null) : (formCostCenter.trim() || null),
      parent_id: modal.parentId || null, // department เลือก "ขึ้นตรงฝ่าย" ได้ = parent_id null
      ref_line_id: modal.kind === 'line' && formRefLineId ? Number(formRefLineId) : null,
      // ประเภทแรงงาน — ตั้งได้ทั้ง section และ department (ช่างส่วนใหญ่อยู่ระดับแผนก)
      // พนักงาน derive จาก department ก่อน แล้ว section
      ...(['section', 'department'].includes(modal.kind) ? { labor_type: formLaborType } : {}),
      // ฝ่าย — ติดที่ node ระดับบนสุดพอ ลูกตกทอดขึ้นไปหาเอง (ดู divisionOfNode)
      ...(['section', 'department'].includes(modal.kind) && canDivisions ? { division: formDivision || null } : {}),
    };
    /* นับแถว (QC 05/10 · กฎเขียน DB ข้อ 2) — RLS ปฏิเสธ UPDATE = 0 แถว ไม่ error
       ⇒ เดิมขึ้น "แก้ไขสำเร็จ" ทั้งที่ไม่ได้แก้ · ⚠️ สำคัญขึ้นอีกตั้งแต่ 05/10 เพราะ RLS เขียนของ
         org_nodes ผูก has_perm('org:manage'/'org:manage_own_unit') แล้ว = ปฏิเสธได้จริง */
    const { data: wrote, error } = editNode
      ? await supabase.from('org_nodes').update(payload).eq('id', editNode.id).select('id')
      : await supabase.from('org_nodes').insert({ ...payload, sort_order: nodes.length + 1 }).select('id');
    if (error)        { setSaving(false); return toast.error((tr('บันทึกไม่สำเร็จ') + ': ') + error.message); }
    if (!wrote?.length) { setSaving(false); return toast.error(tr("บันทึกไม่สำเร็จ — ไม่มีสิทธิ์แก้ หรือรายการนี้ถูกลบไปแล้ว")); }
    // ไล่เปลี่ยน "สำเนาชื่อ" ตามคีย์ใหม่ — เขียนไม่ได้ต้องบอกว่าชื่อไม่ตรงกันแล้ว ห้าม toast เขียวทับ
    const casc = cascade ? await renameOrgRefs(supabase, editNode, cascade.from, cascade.to, nodes) : null;
    setSaving(false);
    if (casc?.failed.length) {
      toast.error(`${tr("เปลี่ยนชื่อในผังแล้ว แต่ทะเบียนแก้ตามไม่ได้")} (${casc.failed[0]})`
        + (' — ' + tr('ชื่อจะไม่ตรงกันจนแก้ที่หน้าพนักงาน')));
    } else if (casc) {
      toast.success(`${tr("แก้ไขสำเร็จ · เปลี่ยนชื่อตามให้ในทะเบียนอื่น")} ${casc.rows} ${tr("รายการ")}`
        // 🔴 คีย์ชนกับโหนดต่างชั้น ⇒ ไม่ไล่เปลี่ยนให้ (อาจเป็นของอีกโหนด) — ต้องบอก ห้ามเงียบ
        + (casc.skipped?.length ? ` · ${tr("ไม่ได้เปลี่ยน")} ${casc.skipped.join(', ')} (${tr("ชื่อชนกับหน่วยต่างชั้น — แก้เองที่หน้านั้น")})` : ''));
    } else {
      toast.success(editNode ? tr("แก้ไขสำเร็จ") : tr("เพิ่มสำเร็จ"));
    }
    setModal(null);
    fetchAll();
  };

  const toggleActive = async (node) => {
    // ยืนยันเฉพาะตอน "ปิดใช้งาน" (กระทบ dropdown/การอ้างอิงทั้งระบบ) — เปิดกลับไม่ต้องถาม
    /* 🔴 บอกจำนวนคน/บัญชีที่ผูกอยู่ก่อนปิด — เดิมถามลอยๆ คนกดไม่รู้ว่ากระทบใคร
       (เคสจริง 05/10: กลุ่มที่คนผูกอยู่ 35 คนหายจาก dropdown แล้วหน้าเช็คชื่อว่างเปล่า) */
    if (node.is_active) {
      const kidsOn = activeChildrenOfUpper(node, nodes);   // 🌐 ปิดชั้นบนทั้งที่ยังมีลูก = ลูกหลุดสาย
      if (kidsOn.length) {
        return toast.error(`${tr("ปิดไม่ได้")}: "${node.name}" ${tr("ยังมีหน่วยที่เปิดใช้อยู่ข้างใต้")} ${kidsOn.length} ${tr("รายการ")} — ${kidsOn.slice(0, 6).map(c => c.name).join(', ')}`
          + tr(" · ย้ายไปไว้ใต้หน่วยอื่นก่อน"));
      }
      const refs = await loadOrgNodeRefs(supabase, node, nodes);
      if (!await askConfirm(`${tr("ปิดใช้งาน")} "${node.name}" ?\n\n${tr("จะหายจาก dropdown/การเลือกในหน้าอื่น (ข้อมูลเดิมยังอยู่ เปิดกลับได้")})`
        + orgRefDeactivateNote(refs))) return;
    }
    const { data: wrote, error } = await supabase.from('org_nodes')
      .update({ is_active: !node.is_active }).eq('id', node.id).select('id');
    if (error) return toast.error(error.message);
    if (!wrote?.length) return toast.error(`${node.is_active ? tr('ปิด') : tr('เปิด')}${tr("ใช้งานไม่สำเร็จ — ไม่มีสิทธิ์แก้ หรือรายการนี้ถูกลบไปแล้ว")}`);
    fetchAll();
  };

  const handleDelete = async (node) => {
    // ไม่มี id = แถวเพี้ยน · ยิง delete ไม่ได้อยู่แล้ว และนับของที่อ้างถึงก็เชื่อไม่ได้ ⇒ ไม่แตะเลย
    if (!node?.id) return toast.error(tr("ลบไม่ได้: แถวนี้ไม่มี id — รีเฟรชหน้าแล้วลองใหม่"));
    // กันลบทั้งที่ยังมีลูก — เดิม confirm บอก "ลบลูกทั้งหมด" แต่โค้ดลบแค่ node เดียว (พึ่ง cascade)
    // ถ้าไม่มี cascade ลูกจะกำพร้า parent_id ค้าง · ให้ย้าย/ลบลูกก่อน หรือกด "ปิดใช้งาน" แทน
    /* 🔴 บอกให้ได้ว่า "ลูกคือใคร" — เดิมบอกแค่จำนวน ผู้ใช้เลยหาไม่เจอว่าต้องไปลบอะไรที่ไหน
       (user ถามตรง ๆ 05/10: "ลูกอยู่ไหน" — ลูกของกลุ่มคือ *ทีม* ซึ่งตอนนั้นยังไม่มีพาเนลให้เห็น) */
    const children = nodes.filter(n => n.parent_id === node.id);
    if (children.length > 0) {
      const kinds = [...new Set(children.map(c => ORG_KIND_TH[c.kind] || c.kind))].join('/');
      const names = children.slice(0, 6).map(c => c.name).join(', ')
                  + (children.length > 6 ? ` …${tr("อีก")} ${children.length - 6}` : '');
      return toast.error(`${tr("ลบไม่ได้")}: "${node.name}" ${tr("ยังมี")}${kinds}${tr("ลูก")} ${children.length} ${tr("รายการ")} — ${names}`
        + tr(" · ย้าย/ลบลูกก่อน หรือกด \"ปิดใช้งาน\" แทน"));
    }
    /* 🔴 relate table ไม่ได้มีแค่ "ลูกในผัง" — ตารางอื่นชี้โหนดนี้อยู่ด้วย (05/10 วัดจริง)
         employees.org_node_id 308 แถว · profiles.org_node_id 72 · org_assignments 4
         + สำเนาชื่อแบบ text (employees.section/department/group_name/team · profiles.section/team/sections[])
       เดิมเช็คแค่ลูก ⇒ ลบ "DIE MTN" (ไม่มีลูก) = พนักงาน 9 คนถูก set null เงียบ ·
       ลบกลุ่ม "APRON ASSY" = 35 คนเหลือชื่อกลุ่มที่ไม่มีอยู่ในผัง · ดู src/utils/orgNodeRefs.js */
    const refs = await loadOrgNodeRefs(supabase, node, nodes);
    const blocked = orgRefBlockMessage(node, refs);
    if (blocked) return toast.error(blocked);
    if (!await askConfirm(`${tr("ลบ")} "${node.name}" ?` + orgRefDeleteNote(refs)
      + tr("\n\n(ถ้าเคยผูกกับข้อมูลอื่นแนะนำ \"ปิดใช้งาน\" แทนการลบ)"))) return;
    const { data: gone, error } = await supabase.from('org_nodes').delete().eq('id', node.id).select('id');
    // FK ฝั่ง DB เป็น restrict แล้ว (migration 20261005) — ด่านชั้นสองกันกรณีมีคนผูกเพิ่มระหว่างที่เปิดจอค้าง
    if (error) return toast.error(error.code === '23503'
      ? `${tr("ลบไม่ได้: ยังมีข้อมูลอื่นผูกกับ")} "${node.name}" ${tr("อยู่ (เพิ่งถูกผูกเพิ่ม?) — รีเฟรชแล้วลองอีกครั้ง")}`
      : (tr('ลบไม่สำเร็จ') + ': ') + error.message);
    if (!gone?.length) return toast.error(tr("ลบไม่สำเร็จ — ไม่มีสิทธิ์ลบ หรือรายการนี้ถูกลบไปแล้ว"));
    toast.success(tr("ลบสำเร็จ"));
    if (selUpper === node.id) setSelUpper(null);
    if (node.kind === 'section' && selSection === node.id) setSelSection(null);
    if (node.kind === 'department' && selDept === node.id) setSelDept(null);
    if (node.kind === 'line' && selLine === node.id) setSelLine(null);
    fetchAll();
  };

  /* ☑️ คลิกหน่วย = ไล่ลง + เลือก · แก้ไข/ลบ/ปิดใช้ อยู่บน Tool Bar (UI §6.75) · มือถือ = ปุ่มท้ายแถวแบบเดิม */
  const pick = useRowPick(tab === 'teams' ? nodes.filter(n => n.kind === 'team' && n.parent_id === selLine) : closedView ? closedNodes : nodes.filter(n => n.kind !== 'team' && isOpenNode(n)));
  const pickCls = (n) => (pick.picked?.id === n.id ? 'row-pick picked' : undefined);
  const pickLock = { disabled: !!pick.picked && !canEditNode(pick.picked), why: 'ไม่มีสิทธิ์แก้หน่วยงานนี้' };

  const colStyle = { flex: 1, minWidth: 240, display: 'flex', flexDirection: 'column' };
  const itemStyle = (active) => ({
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    padding: '9px 12px', borderRadius: 8, cursor: 'pointer', marginBottom: 4,
    background: active ? 'var(--blue-dim)' : 'var(--bg2)',
    border: `1px solid ${active ? 'var(--accent)' : 'var(--border2)'}`,
  });

  return (
    <Page>
      <PageHeader title={tr('แผนผังองค์กร')}
        tabs={[{ key: 'tree', label: 'มุมมองผัง' }, { key: 'manage', label: 'จัดการหน่วยงาน' },
               { key: 'teams', label: 'ทีม (จัดกะ)' }, { key: 'companies', label: 'บริษัทในกลุ่ม' }]}
        tab={tab} onTab={setTab}
        tools={[{ key: 'refresh', onClick: fetchAll },
          ...(['manage', 'teams'].includes(tab) && (isAdmin || canOwn) ? [
            pick.tool('edit', openEdit, pickLock), pick.tool('delete', handleDelete, pickLock),
            pick.tool('toggle', toggleActive, { ...pickLock, label: pick.picked?.is_active === false ? 'เปิดใช้งาน' : 'ปิดใช้งาน' }),
          ].filter(Boolean) : [])]} />

      {/* ซ่อนปุ่มได้ ห้ามซ่อนเหตุผล (UI-CONVENTIONS §6.9) — ต้องรู้ว่าแก้อะไรได้/ไม่ได้ และต้องไปขอใคร */}
      {!isAdmin && (
        canOwn && mySecId ? (
          <NoticeBar tone="ok" style={{ marginBottom: 14 }}>
            {tr("คุณแก้ได้เฉพาะ")} <b>{tr("แผนก/กลุ่มใต้ส่วนงาน")} "{myUnit}"</b> {tr("ของตัวเอง — ส่วนงานอื่นและโครงระดับ Section เป็นของผู้ดูแลระบบ")}
          </NoticeBar>
        ) : canOwn && !mySecId ? (
          <div style={{ marginBottom: 14, padding: '9px 12px', borderRadius: 'var(--r-md)', border: '1px solid var(--amber-line)', background: 'var(--amber-dim)', fontSize: 12, color: 'var(--amber)', lineHeight: 1.6 }}>
            ⚠️ {tr("บัญชีคุณมีสิทธิ์แก้ผังของหน่วยงานตัวเอง แต่")} <b>{tr('ยังไม่ได้ตั้งว่าสังกัดส่วนงานไหน')}</b> {tr("จึงยังแก้อะไรไม่ได้")}
            <div style={{ color: 'var(--muted)' }}>{tr('ให้ผู้ดูแลระบบตั้งช่อง')} <b>Section</b> {tr('ให้บัญชีนี้ที่')} <b>{tr('ตั้งค่า → จัดการผู้ใช้งาน')}</b>{myUnit ? '' : tr(' (ตอนนี้ว่างอยู่)')}</div>
          </div>
        ) : (
          <ReadOnlyNote permKey="org:manage_own_unit" what={tr("แก้ผังองค์กรของหน่วยงานตัวเอง")} />
        )
      )}

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('กำลังโหลด...')}</div>
      ) : loadErr ? (
        <EmptyState kind="error" error={loadErr} onRetry={fetchAll} />
      ) : tab === 'tree' ? (
        <OrgTreeView nodes={nodes} registry={registry} scopeCtx={scopeCtx} canEdit={isAdmin || canOwn} onChanged={fetchAll} />
      ) : tab === 'companies' ? (
        /* 🏢 ทะเบียนบริษัทในกลุ่ม (25/11 · template Com Code) — ตาราง Main `companies` ไม่มี FK
           · org_nodes(company).code / cost_centers.company / รหัสพนักงาน 3 หลักแรก อ้างด้วยข้อความ ⇒ ด่านนับปลายทางก่อนลบ
           · สิทธิ์เขียน = org:manage_divisions (คีย์เดียวกับ RLS) · คอลัมน์ "ในผัง" = เทียบกับ org_nodes จริง (22/12) */
        <>
          <div style={{ marginBottom: 12, padding: '9px 12px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)',
                        background: 'var(--bg3-surf)', fontSize: 12, color: 'var(--text2)', lineHeight: 1.7 }}>
            <Icon glyph="🏢" size="1em" /> <b>{tr('ทะเบียนบริษัทในกลุ่ม TSG ตาม template Com Code')}</b> — SPG → {tr('บริษัท')} (SAP 4 {tr('หลัก')} / SAP B1 3 {tr('หลัก')})
            <div style={{ color: 'var(--muted)' }}>
              {tr('รหัสพนักงาน 7 หลัก =')} <b>Com Code 3 {tr('หลัก')}</b> + running 4 {tr('หลัก')} ({tr('เช่น')} <code>1100161</code> = TSA <code>110</code> + 0161)
              · {tr('ชื่อย่อ (code) ต้องตรงกับช่อง company ในทะเบียน Cost Center · รหัส SAP ต้องตรงกับ code ของโหนดบริษัทในผัง')}
            </div>
          </div>
          <SimpleMasterPanel client={supabase} toolbar table="companies" keyCol="code" canManage={canDivisions}
            onBeforeDelete={masterDeleteGuard(supabase, 'companies', r => r?.name || r?.code)}
            onChanged={() => { invalidateCompanies(); registry.reload(); }}
            extraCols={[{ key: 'tree', label: tr('ในผัง'), render: c => <TreeStatus company={c} nodes={nodes} registry={registry} /> }]}
            emptyText={tr('ยังไม่มีบริษัทในทะเบียน — รัน migration 20261125_companies_registry_main.sql (MAIN) ก่อน')}
            help={tr('แก้รหัส/ชื่อย่อแล้วต้องไล่แก้ cost_centers.company และโหนดบริษัทในผังด้วย (ไม่ผูก FK) · ปิดใช้ = ไม่โผล่ให้เลือกใหม่')}
            fields={[
              { key: 'spg_no', label: 'SPG', required: true, placeholder: '2000', width: 70, mono: true },
              { key: 'spg_name', label: tr("ชื่อ SPG"), required: true, placeholder: 'Automotive Metal Forming - AMF' },
              { key: 'name', label: tr("ชื่อบริษัท"), placeholder: 'Thai Summit Autoparts Industry' },
              { key: 'sap_code', label: 'SAP', placeholder: '2100', width: 70, mono: true },
              { key: 'sap_b1_code', label: 'SAP B1', placeholder: '600', width: 70, mono: true },
              { key: 'com_code', label: 'Com Code', placeholder: '210', width: 80, mono: true },
              { key: 'note', label: tr("หมายเหตุ") },
            ]} />
        </>
      ) : tab === 'teams' ? (
        /* 👥 ทีม — แยกออกจากแถวผังองค์กร (22/10 · user: "ระดับ team ไว้ set กะ ไม่มีอยู่ใน organize จริง")
           🔴 ห้ามถอดแท็บนี้ทิ้ง: ทีมเป็นลูกของกลุ่มใน `org_nodes` จริง ถ้าไม่มีที่ให้เห็น
              จะกลับไปเป็นทางตันเหมือน 05/10 (ลบกลุ่มไม่ได้ แล้วหาไม่เจอว่าลูกอยู่ไหน)
           ใช้ CRUD ชุดเดียวกับแท็บจัดการหน่วยงาน (openCreate/openEdit/handleDelete) ไม่ได้ก๊อปตรรกะใหม่ */
        <>
          <div style={{ marginBottom: 12, padding: '9px 12px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)',
                        background: 'var(--bg3-surf)', fontSize: 12, color: 'var(--text2)', lineHeight: 1.7 }}>
            <Icon glyph="👥" size="1em" /> <b>{tr('ทีม A/B/C ใช้สำหรับจัดกะการทำงาน — ไม่ใช่ชั้นในผังองค์กร')}</b> {tr("จึงไม่ปรากฏในมุมมองผังและใบ")} export
            <div style={{ color: 'var(--muted)' }}>
              {tr("ค่าที่บันทึกคือช่อง")} <b>Code</b> {tr('(เช่น')} <code>A</code>) {tr("ซึ่งตรงกับ")} <code>employees.team</code> ·
              {tr("ตารางกะใช้ที่")} <b>{tr('ตารางกะการทำงาน')}</b> ({'/shift-organize'})
            </div>
          </div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            <div style={colStyle} className="card">
              <strong style={{ fontSize: 13, color: 'var(--text2)', display: 'block', marginBottom: 10 }}>
                {tr("เลือกกลุ่ม")}
              </strong>
              <div style={{ maxHeight: 'calc(100vh - 320px)', overflowY: 'auto' }}>
                {teamGroups.map(g => (<div key={g.path}>
                  {/* 🌐 หัวสายชั้นบน (22/12) — เดิมบอกแค่ ส่วน › แผนก ไม่รู้ว่าเป็นของโรงงานไหน */}
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)', margin: '6px 0' }}>
                    {g.path || tr('ยังไม่ผูกโรงงาน')} <span style={{ color: 'var(--muted)', fontWeight: 400 }}>({g.lines.length} {tr('กลุ่ม')})</span>
                  </div>
                  {g.lines.map(l => {
                  const dept = nodes.find(n => n.id === l.parent_id);
                  const sec = dept ? nodes.find(n => n.id === dept.parent_id) : null;
                  return (
                    <div key={l.id} className={tab === 'manage' ? pickCls(l) : undefined} style={itemStyle(selLine === l.id)} onClick={() => { setSelLine(l.id); pick.set(l.id); }}>
                      <NodeLabel node={l} meta={
                        <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                          {' '}· {[sec?.name, dept?.name].filter(Boolean).join(' › ') || tr("ไม่มีหน่วยแม่")}
                          {teamsOf(l.id).length > 0 ? ` · ${teamsOf(l.id).length} ${tr("ทีม")}` : ''}
                        </span>} />
                    </div>
                  );
                  })}
                </div>))}
                {!allLines.length && <Empty text={tr("ยังไม่มีกลุ่มในผัง")} />}
              </div>
            </div>
            <div style={colStyle} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong style={{ fontSize: 13, color: 'var(--text2)' }}>{tr('TEAM / ทีม')}</strong>
                {canAddTeamHere(selLine) && (
                  <button className="tbtn" onClick={() => selLine && openCreate('team', selLine)} disabled={!selLine} style={addBtnSt}><Icon glyph="➕" size="1em" /></button>
                )}
              </div>
              {!selLine ? <Empty text={tr("เลือกกลุ่มก่อน")} /> : currentTeams.map(t => (
                <div key={t.id} {...pick.row(t)} style={itemStyle(false)}>
                  <NodeLabel node={t} meta={t.code && t.code !== t.name && <span style={{ fontSize: 11, color: 'var(--muted)' }}> ({t.code})</span>} />
                  {canEditNode(t) && !pick.on && <RowActions node={t} onEdit={openEdit} onToggle={toggleActive} onDelete={handleDelete} />}
                </div>
              ))}
              {selLine && !currentTeams.length && <Empty text={tr("ยังไม่มีทีมในกลุ่มนี้")} />}
            </div>
          </div>
        </>
      ) : (
        <>
        <div style={{ marginBottom: 10 }}><OpenCloseFilter closed={closedView} onChange={setClosedView} /></div>
        {closedView ? (
          <div className="card" style={{ padding: 16 }}>
            {!closedNodes.length ? <Empty text={tr('ไม่มีหน่วยงานที่ปิดใช้งาน')} /> : closedNodes.map(n => (
              <div key={n.id} {...pick.row(n)} style={{ ...itemStyle(false), cursor: pick.on ? 'pointer' : 'default' }}>
                <NodeLabel node={n}>
                  <span key="k" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr(ORG_LEVEL_META[n.kind]?.th || n.kind)}{nodes.find(x => x.id === n.parent_id)?.name ? ` · ${tr('ใต้')} ${nodes.find(x => x.id === n.parent_id).name}` : ''}</span>
                </NodeLabel>
                {canEditNode(n) && !pick.on && <RowActions node={n} onEdit={openEdit} onToggle={toggleActive} onDelete={handleDelete} />}
              </div>
            ))}
          </div>
        ) : (
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          {/* 🌐 ชั้นบน เลเวล 0–3 — เพิ่ม/แก้ได้เฉพาะ org:manage (กฎเดียวกับส่วนงาน) · คนอื่นใช้กรองดูได้ */}
          <OrgUpperPanel nodes={nodes} registry={registry} selected={selUpper} onSelect={id => { setSelUpper(id); pick.set(id); }} canManage={isAdmin}
            sectionCountOf={id => sections.filter(x => isUnderUpper(x.id, id, nodes)).length}
            onAdd={openCreate}
            renderActions={n => !pick.on && <RowActions node={n} onEdit={openEdit} onToggle={toggleActive} onDelete={handleDelete} />} />

          {scope.mode === 'upper' ? (
            <div className="card" style={{ flexBasis: '100%', width: '100%', padding: 16 }}>
              <strong style={{ fontSize: 13, color: 'var(--text2)' }}>
                {scope.node.name} · {tr(ORG_LEVEL_META[scope.node.kind]?.th || scope.node.kind)} <LevelNo kind={scope.node.kind} /> — {tr('ลูกโดยตรง')}
              </strong>
              <div style={{ fontSize: 11, color: 'var(--muted)', margin: '4px 0 10px' }}>
                {tr('ชั้นนี้ไม่มีส่วน/แผนก/กลุ่มของตัวเอง — คลิกลูกเพื่อไล่ลง · ส่วนงานจัดที่ชั้นโรงงาน')}
              </div>
              {upperKids.length === 0
                ? <Empty text={tr('ยังไม่มีลูกในผัง — เพิ่มจากปุ่ม + ในแถวด้านบน')} />
                : <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {upperKids.map(k => (
                      <button key={k.id} className="tbtn" onClick={() => setSelUpper(k.id)}
                        style={{ padding: '8px 12px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)',
                          background: 'var(--bg2-surf)', color: 'var(--text)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                        <Icon glyph={ORG_LEVEL_META[k.kind]?.icon || '•'} size="1em" /> {k.name}
                        <span style={{ fontWeight: 600, color: 'var(--muted)', marginLeft: 6 }}>{tr(ORG_LEVEL_META[k.kind]?.th || k.kind)} · {tr('เลเวล')} {ORG_LEVEL_META[k.kind]?.level}</span>
                      </button>
                    ))}
                  </div>}
            </div>
          ) : (<>
          {/* Sections */}
          <div style={colStyle} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ fontSize: 13, color: 'var(--text2)' }}>{tr('SECTION / ส่วน')} <LevelNo kind="section" /></strong>
              {isAdmin && <button className="tbtn" onClick={() => openCreate('section', selPlantId || soloPlantId)} style={addBtnSt}><Icon glyph="➕" size="1em" /></button>}
            </div>
            <div style={{ maxHeight: 'calc(100vh - 280px)', overflowY: 'auto' }}>
            {/* กรองแล้วต้องบอกว่าซ่อนกี่รายการ */}
            {shownSections.length < sections.length && (
              <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
                {tr('ใต้')} {upperLabel(selUpper)} · {tr('ซ่อนส่วนงานของหน่วยอื่น')} {sections.length - shownSections.length} {tr('รายการ')}
              </div>
            )}
            {shownSections.filter(isOpenNode).map(s => (
              <div key={s.id} className={pickCls(s)} style={itemStyle(selSection === s.id)} onClick={() => { setSelSection(s.id); pick.set(s.id); }}>
                <NodeLabel node={s} meta={<span style={{ fontSize: 11, color: 'var(--muted)' }}> ({deptsOf(s.id).length} {tr("แผนก")})</span>}>
                  {s.cost_center && <CostBadge key="cc" code={s.cost_center} />}
                  {s.labor_type && <LaborBadge key="lb" type={s.labor_type} />}
                  {(s.division || divisionOfNode(s.id, nodes)) && <DivBadge key="dv" node={s} nodes={nodes} />}
                  {!upperPath(s.id, nodes).length && <span key="np" style={{ fontSize: 11, color: 'var(--amber)', whiteSpace: 'nowrap' }}>{tr('ยังไม่ผูกโรงงาน')}</span>}
                </NodeLabel>
                {canEditNode(s) && !pick.on && <RowActions node={s} onEdit={openEdit} onToggle={toggleActive} onDelete={handleDelete} />}
              </div>
            ))}
            {!shownSections.length && <Empty text={tr("ยังไม่มี Section")} />}
            <div style={itemStyle(selSection === ORPHAN)} onClick={() => { setSelSection(ORPHAN); pick.set(null); }}>
              <span style={{ fontSize: 13, color: 'var(--text2)' }}>
                {tr("ขึ้นตรงฝ่าย (ไม่มี")} Section)
                <span style={{ fontSize: 11, color: 'var(--muted)' }}> ({orphanDepts.length} {tr("แผนก")})</span>
              </span>
            </div>
            </div>
          </div>

          {/* Departments */}
          <div style={colStyle} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ fontSize: 13, color: 'var(--text2)' }}>{tr('DEPARTMENT / แผนก')} <LevelNo kind="department" /></strong>
              {(selSection === ORPHAN ? isAdmin : canAddDeptHere(selSection)) && (
                <button className="tbtn" onClick={() => selSection && openCreate('department', selSection === ORPHAN ? null : selSection)} disabled={!selSection} style={addBtnSt}><Icon glyph="➕" size="1em" /></button>
              )}
            </div>
            {!selSection ? <Empty text={tr("เลือก Section ก่อน")} /> : currentDepts.filter(isOpenNode).map(d => (
              <div key={d.id} className={pickCls(d)} style={itemStyle(selDept === d.id)} onClick={() => { setSelDept(d.id); pick.set(d.id); }}>
                <NodeLabel node={d} meta={<span style={{ fontSize: 11, color: 'var(--muted)' }}> ({linesOf(d.id).length} {tr("กลุ่ม")})</span>}>
                  {d.cost_center && <CostBadge key="cc" code={d.cost_center} />}
                  {d.labor_type && <LaborBadge key="lb" type={d.labor_type} />}
                  {(d.division || divisionOfNode(d.id, nodes)) && <DivBadge key="dv" node={d} nodes={nodes} />}
                </NodeLabel>
                {canEditNode(d) && !pick.on && <RowActions node={d} onEdit={openEdit} onToggle={toggleActive} onDelete={handleDelete} />}
              </div>
            ))}
            {selSection && !currentDepts.length && <Empty text={tr("ยังไม่มีแผนกในนี้")} />}
          </div>

          {/* Lines */}
          <div style={colStyle} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ fontSize: 13, color: 'var(--text2)' }}>{tr('GROUP / กลุ่ม')} <LevelNo kind="line" /></strong>
              {canAddLineHere(selDept) && (
                <button className="tbtn" onClick={() => selDept && openCreate('line', selDept)} disabled={!selDept} style={addBtnSt}><Icon glyph="➕" size="1em" /></button>
              )}
            </div>
            {!selDept ? <Empty text={tr("เลือกแผนกก่อน")} /> : currentLines.filter(isOpenNode).map(l => (
              <div key={l.id} className={tab === 'manage' ? pickCls(l) : undefined} style={itemStyle(selLine === l.id)} onClick={() => { setSelLine(l.id); pick.set(l.id); }}>
                {/* จำนวนทีมใต้กลุ่ม — เห็นตั้งแต่ก่อนกด จะได้รู้ว่าทำไมลบไม่ได้ */}
                <NodeLabel node={l} meta={teamsOf(l.id).length > 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}> ({teamsOf(l.id).length} {tr("ทีม")})</span>}>
                  {!l.ref_line_id && <span key="nr" style={{ fontSize: 11, color: 'var(--amber)', whiteSpace: 'nowrap' }}>{tr('(ไม่ผูก production_lines)')}</span>}
                  {lineCostCenter(l) && <CostBadge key="cc" code={lineCostCenter(l)} />}
                </NodeLabel>
                {canEditNode(l) && !pick.on && <RowActions node={l} onEdit={openEdit} onToggle={toggleActive} onDelete={handleDelete} />}
              </div>
            ))}
            {selDept && !currentLines.length && <Empty text={tr("ยังไม่มีกลุ่มในแผนกนี้")} />}
          </div>


          {/* ✍️ ผู้เซ็น/อนุมัติใบค่าฝีมือ ราย section (ย้ายมาจาก LineSetup — เป็นข้อมูลราย "ส่วนงาน") */}
          {selSection && selSection !== ORPHAN && (() => {
            const node = sections.find(s => s.id === selSection);
            if (!node) return null;
            const key = secKeyOf(node);
            const sgEdit = canEditSigners(selSection);
            return (
              <div className="card" style={{ flexBasis: '100%', width: '100%', padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 8 }}>
                  <strong style={{ fontSize: 13, color: 'var(--text2)' }}>{<><Icon glyph="✍️" size="1em" /> {tr('ผู้เซ็น/อนุมัติใบค่าฝีมือ — ส่วน')}</>} {node.name}{key ? ` (${key})` : ''}</strong>
                  {sgEdit && (
                    <BusyButton bare onClick={saveSigners} busy={sgSaving} busyLabel={tr('กำลังบันทึก...')} disabled={!key}
                      style={{ padding: '7px 18px', background: sgSaving || !key ? 'var(--muted)' : 'var(--accent)', color: 'var(--accent-ink)', border: 'none', borderRadius: 'var(--r-md)', fontWeight: 700, fontSize: 13, cursor: sgSaving || !key ? 'default' : 'pointer' }}>
                      {tr('บันทึก')}
                    </BusyButton>
                  )}
                </div>
                {/* ซ่อนปุ่มได้ ห้ามซ่อนเหตุผล — §6.9 */}
                {!sgEdit && <ReadOnlyNote role={role} permKey="org:manage_own_unit" compact
                  what={tr("แก้ผู้เซ็นใบค่าฝีมือของส่วนงานนี้")}
                  hint={tr('ชื่อที่ตั้งตรงนี้ถูกพิมพ์ลงช่องลายเซ็นในใบสรุปค่าฝีมือจริง — แอดมินหน่วยงานแก้ได้เฉพาะส่วนงานของตัวเอง')} />}
                <InfoMore size={11} style={{ marginBottom: 10 }} id="org_signers"
                  lead={<>{tr('ใช้ดึงชื่อลงช่องลายเซ็น “ใบสรุปค่าฝีมือ” อัตโนมัติ')}</>}>
                  {tr("ตั้งครั้งเดียวต่อส่วนงาน ใช้ร่วมทุกไลน์ในส่วนนี้ (หัวหน้างานรายไลน์ตั้งที่หน้าจัดการไลน์")})
                </InfoMore>
                {!key && <div style={{ fontSize: 11, color: 'var(--amber)', marginBottom: 8 }}>{tr('⚠ ส่วนนี้ยังไม่มี Code/ชื่อที่ตรงกับ production_lines.section — ใบค่าฝีมืออาจดึงไม่เจอ')}</div>}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 10 }}>
                  {/* 2026-09-07: ผู้เซ็นเลือกจากทะเบียนผู้ใช้ผ่าน <PersonSelect> (allowFree — HR/TA อาจไม่มีบัญชี ESM · เก็บ snapshot ชื่อเหมือนเดิม) */}
                  <div><label style={labelSt}>{tr('ผู้จัดการต้นสังกัด')}</label><PersonSelect value={sgManager} onChange={({ name }) => setSgManager(name)} disabled={!sgEdit} style={{ marginTop: 4 }} inputStyle={sgEdit ? undefined : { opacity: 0.6 }} /></div>
                  <div><label style={labelSt}>{tr('เจ้าหน้าที่ TA')}</label><PersonSelect value={sgTA} onChange={({ name }) => setSgTA(name)} disabled={!sgEdit} style={{ marginTop: 4 }} inputStyle={sgEdit ? undefined : { opacity: 0.6 }} /></div>
                  <div><label style={labelSt}>{tr('ผู้จัดการส่วน HRM')}</label><PersonSelect value={sgHRM} onChange={({ name }) => setSgHRM(name)} disabled={!sgEdit} style={{ marginTop: 4 }} inputStyle={sgEdit ? undefined : { opacity: 0.6 }} /></div>
                </div>
              </div>
            );
          })()}
          </>)}

          {/* 👔 ใครคุมหน่วยไหน + รักษาการ (2026-09-24) — ผังจริงพบว่า 7/14 ส่วนหัวหน้าเป็นรักษาการ */}
          <div style={{ flexBasis: '100%', width: '100%' }}>
            <OrgAssignmentsPanel nodes={nodes} scope={scope} />
          </div>

          {/* 💰 Activity Rate ต่อ Cost Center (DL/OH/DP บาท/ชม.) — ใช้คิด cost saving ในโปรเจคปรับปรุง (2026-08-11) */}
          <div style={{ flexBasis: '100%', width: '100%' }}>
            <CostCenterRatePanel nodes={nodes} lines={lines} scope={scope} />
          </div>
        </div>
        )}
        </>
      )}

      {modal && (
        <Modal title={modal.editing ? `${tr("แก้ไข")} ${tr(KIND_LABEL[modal.kind])}` : `${tr("เพิ่ม")} ${tr(KIND_LABEL[modal.kind])}`}
          width={560} busy={saving} onClose={() => setModal(null)}
          footer={<>
                <BusyButton bare onClick={handleSave} busy={saving} busyLabel={tr('กำลังบันทึก...')} style={{ flex: 2, padding: 11, background: saving ? 'var(--muted)' : 'var(--amber)', color: 'var(--accent-ink)', border: 'none', borderRadius: 'var(--r-md)', fontWeight: 700, cursor: saving ? 'default' : 'pointer' }}>
                  {tr('บันทึก')}
                </BusyButton>
                <button type="button" className="pg-btn sm" onClick={() => setModal(null)} style={{ flex: 1 }}>
                  {tr('ยกเลิก')}
                </button>
          </>}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={labelSt}>{tr('ชื่อ')}</label>
                <input type="text" value={formName} onChange={e => setFormName(e.target.value)} placeholder={tr('เช่น PD5 / HYDROFORM LASERCUT / LINE E / Team D')} />
              </div>
              {modal.kind !== 'company_group' && (
                <div>
                  <label style={labelSt}>{tr(PARENT_LABEL[modal.kind])}</label>
                  <SearchSelect value={modal.parentId ?? ''}
                    placeholder={UPPER_PARENT_KINDS[modal.kind] ? (modal.kind === 'section' ? tr('ยังไม่ผูกโรงงาน') : tr('— เลือก —')) : (isAdmin && modal.kind === 'department' ? tr('ขึ้นตรงฝ่าย — ไม่อยู่ใต้ Section ใด') : tr('— เลือก —'))}
                    options={[
                      ...(UPPER_PARENT_KINDS[modal.kind] ? [{ id: '', label: modal.kind === 'section' ? tr('ยังไม่ผูกโรงงาน') : tr('— เลือก —') }] : []),
                      ...(isAdmin && modal.kind === 'department' ? [{ id: '', label: tr('ขึ้นตรงฝ่าย — ไม่อยู่ใต้ Section ใด') }] : []),
                      ...parentChoices.rows.map(o => ({ id: o.id, label: tr(o.label) })),
                    ]}
                    /* 🔴 รับเฉพาะที่เลือกจากลิสต์ (opt) — พิมพ์ค้นแล้วกดบันทึก ช่องส่ง id ว่าง = โหนดหลุดจากแม่เงียบๆ */
                    onChange={({ id, opt }) => { if (opt) setModal(m => ({ ...m, parentId: id || null })); }} />
                  {/* 🔴 กรองแถวออกแล้วต้องเขียนบนจอว่าซ่อนกี่รายการ — ไม่งั้นดูเหมือนผังมีแค่นี้ */}
                  {parentChoices.hidden > 0 && (
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, lineHeight: 1.45 }}>
                      {tr("ซ่อน")} {parentChoices.hidden} {tr("รายการที่อยู่นอกส่วนงานของคุณ — ย้ายข้ามส่วนงานต้องให้ admin ทำ")}
                    </div>
                  )}
                </div>
              )}
              <div>
                {/* 🔴 ชั้น "ทีม" ใช้ `code` เป็นคีย์จับคู่จริง — ทะเบียนพนักงานเก็บ 'A'/'B'/'C' ไม่ใช่ "Team A"
                    (ดู src/utils/orgNodeRefs.js) ⇒ เว้นว่าง = dropdown ทีมได้ชื่อเต็มมา แล้วไม่ตรงกับคนที่มีอยู่ */}
                <label style={labelSt}>
                  Code {isUpperKind(modal.kind) ? tr("(ต้องตรงกับทะเบียน — SPG 4 หลัก / SAP บริษัท / รหัสโรงงานใน Cost Center)") : modal.kind === 'team' ? tr("(ค่าที่บันทึกในทะเบียนพนักงาน เช่น A / B / C)") : tr("(ใช้อ้างอิงค่าเดิมในระบบ — ไม่บังคับ)")}
                </label>
                <input type="text" value={formCode} onChange={e => setFormCode(e.target.value)}
                  placeholder={isUpperKind(modal.kind) ? '' : modal.kind === 'team' ? tr('เช่น A') : tr('เช่น PD5 / A')} />
                {modal.kind === 'team' && !formCode.trim() && (
                  <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 4, lineHeight: 1.45 }}>
                    ⚠️ {tr("ไม่ใส่ Code = ตัวเลือกทีมจะใช้ชื่อเต็ม")} <b>"{formName.trim() || tr("ชื่อทีม")}"</b> {tr("ซึ่ง")}
                    <b> {tr('ไม่ตรงกับทีมที่พนักงานถูกบันทึกไว้')}</b> ({tr("ของเดิมเก็บเป็น")} A / B / C)
                  </div>
                )}
              </div>
              {/* ชั้นบนห้ามมี Cost Center — การตกทอดทุกชนิดหยุดที่ชั้นบน (orgLayers.js) */}
              {!isUpperKind(modal.kind) && <div>
                <label style={labelSt}>
                  Cost Center {modal.kind === 'line' && formRefLineId ? tr("(จากไลน์ที่ผูก)") : COST_CENTER_REQUIRED.includes(modal.kind) ? tr("(บังคับ)") : tr("(ไม่บังคับ)")}
                </label>
                {modal.kind === 'line' && formRefLineId ? (
                  <>
                    <input type="text" value={lineById[String(formRefLineId)]?.cost_center || ''} readOnly disabled
                      placeholder={tr('— ยังไม่ได้ตั้งที่หน้าจัดการไลน์ —')} style={{ opacity: 0.7, cursor: 'not-allowed' }} />
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{tr('single source — cost center ของไลน์มาจากหน้า')} <strong>{tr('จัดการไลน์')}</strong> {tr('(แก้ที่นั่นที่เดียว)')}</div>
                  </>
                ) : (
                  <>
                    {/* 2026-09-08: เลือกจากทะเบียน cost_centers ผ่าน <CostCenterSelect> (แทน input+datalist) — รหัสใหม่ตั้งที่แผง 💰 ทะเบียน Cost Center ด้านล่างก่อน
                        history = รหัสที่มีใช้แล้วในผัง/ไลน์ → ยังไม่ลงทะเบียนก็เลือกได้ (กลุ่ม 📜 + ป้าย ⚠) ไม่บล็อกของเดิม */}
                    <CostCenterSelect value={formCostCenter} history={ccCodes} onChange={r => setFormCostCenter(r.code)} />
                  </>
                )}
              </div>}
              {['section', 'department'].includes(modal.kind) && (
                <div>
                  <label style={labelSt}>{tr('ประเภทแรงงาน (Direct/Indirect)')}</label>
                  <Segmented size="sm" value={formLaborType} onChange={setFormLaborType}
                    options={[
                      { value: 'direct', label: 'Direct — ฝ่ายผลิต' },
                      { value: 'indirect', label: 'Indirect — สนับสนุน' },
                    ]} />
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                    {tr("พนักงานใน")}{modal.kind === 'section' ? tr("ส่วน") : tr("แผนก")}{tr('นี้จะถูกจัดเป็นประเภทนี้อัตโนมัติ')}{modal.kind === 'section' ? tr(" (แผนกตั้งทับได้)") : tr(" (ช่างส่วนใหญ่อยู่ระดับแผนก)")}
                  </div>
                </div>
              )}
              {['section', 'department'].includes(modal.kind) && (
                <div>
                  <label style={labelSt}>{tr('ฝ่าย (Division)')}</label>
                  {/* gate ด้วย org:manage_divisions — คีย์เดียวกับ RLS ของตาราง org_divisions (ห้ามลงทะเบียน key ที่โค้ดไม่ใช้) */}
                  <SearchSelect value={formDivision} disabled={!canDivisions}
                    placeholder={tr('— ตกทอดจากตัวแม่ / ยังไม่ระบุ —')}
                    options={[{ id: '', label: tr('— ตกทอดจากตัวแม่ / ยังไม่ระบุ —') }, ...divisionsSync().map(d => ({ id: d.code, label: tr(d.label) }))]}
                    onChange={({ id, opt }) => { if (opt) setFormDivision(id); }} />
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                    {tr("ใช้แยก “สกิลของฝ่ายไหน” — ติดที่ตัวบนสุดพอ ตัวลูกตกทอดเอง")}
                    {/* ส่วนงานมีแม่เป็น Plant แล้ว (20/11) แต่ชั้นบนไม่มีป้ายฝ่ายให้ตกทอด ⇒ ไม่ใช่ "ปล่อยว่างได้" */}
                    {modal.kind !== 'section' && modal.parentId ? tr(" (ตัวนี้มีแม่อยู่แล้ว ปล่อยว่างได้)") : ''}
                    {!canDivisions && tr(" · ต้องมีสิทธิ์ org:manage_divisions ถึงแก้ได้")}
                  </div>
                </div>
              )}
              {modal.kind === 'line' && (() => {
                /* 🔴 ซ่อนได้เฉพาะตอน "ยังไม่มีค่า" — ถ้ามีค่าอยู่แล้วต้องโชว์เสมอ
                   ซ่อนช่องที่มีข้อมูลอยู่ = ข้อมูลถูกเก็บไว้แต่มองไม่เห็นและแก้ไม่ได้
                   (บทเรียนเดียวกับทะเบียนพนักงานที่เผลอกรองสายสนับสนุนออก 23/09) */
                const supportUnit = modalParentLabor === 'indirect';
                if (supportUnit && !formRefLineId) return (
                  <div style={{ fontSize: 11, color: 'var(--muted)', background: 'var(--bg3-surf)',
                                border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', padding: '8px 10px' }}>
                    {tr("อยู่ใต้หน่วยงาน")} <b>{tr('สายสนับสนุน (Indirect)')}</b> — {tr("ไม่ต้องผูกไลน์ผลิต")}
                    <div style={{ marginTop: 2 }}>{tr('ถ้าหน่วยนี้มีไลน์ผลิตจริง ให้แก้ประเภทที่แผนกแม่เป็น Direct ก่อน')}</div>
                  </div>
                );
                return (
                  <div>
                    <label style={labelSt}>{tr('ผูกกับไลน์ผลิตจริง (production_lines)')}</label>
                    <LineSelect lines={lines} value={formRefLineId} valueKey="id" includeSupport
                      placeholder={tr('— ไม่ผูก —')} onChange={setFormRefLineId} />
                    {supportUnit && (
                      <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 4 }}>
                        ⚠️ {tr("หน่วยแม่เป็นสายสนับสนุน (Indirect) แต่กลุ่มนี้ผูกไลน์ผลิตไว้ — ตรวจว่าตั้งใจไหม")}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
        </Modal>
      )}
    </Page>
  );
}

/** เลเวลข้างหัวคอลัมน์ — เลขเดียวกับแท็บมุมมองผัง (orgUpper.ORG_LEVEL_META) */
function LevelNo({ kind }) {
  return <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>{tr('เลเวล')} {ORG_LEVEL_META[kind].level}</span>;
}

/** แท็บบริษัทในกลุ่ม: บริษัทนี้อยู่ในผังหรือยัง — นับโรงงานจากทะเบียน Cost Center */
function TreeStatus({ company, nodes, registry }) {
  if (registry.failed) return <span style={{ fontSize: 11, color: 'var(--amber)' }}>{tr('อ่านทะเบียนไม่ได้')}</span>;
  if (registry.loading) return <span style={{ fontSize: 11, color: 'var(--muted)' }}>…</span>;
  const st = companyTreeStatus(company, nodes, registry.plants);
  const color = { in: 'var(--green)', part: 'var(--amber)', out: 'var(--muted)' }[st.state];
  return (
    <span style={{ fontSize: 11, fontWeight: 700, color, whiteSpace: 'nowrap' }}>
      {st.state === 'out' ? tr('ยังไม่ลงผัง') : st.state === 'in' ? tr('อยู่ในผัง') : tr('ลงผังบางส่วน')}
      {st.total > 0 && ` · ${tr('โรงงาน')} ${st.inTree}/${st.total}`}
    </span>
  );
}

function RowActions({ node, onEdit, onToggle, onDelete }) {
  // ปุ่มกล่อง 30×30 ชุดเดียวกัน (IconButton) — เดิมเป็นอีโมจิเปล่า 13px ถังขยะเล็กจนดูไม่ออก (user 06/10)
  return (
    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }} onClick={e => e.stopPropagation()}>
      <IconButton onClick={() => onEdit(node)} title={`${tr("แก้ไข")} ${node.name}`}><Icon glyph="✏️" size="1em" /></IconButton>
      <IconButton onClick={() => onToggle(node)} title={node.is_active ? tr('ปิดใช้งาน') : tr('เปิดใช้งาน')}>{node.is_active ? '🟢' : '⚪'}</IconButton>
      <DeleteButton onClick={() => onDelete(node)} title={`${tr("ลบ")} ${node.name}`} />
    </div>
  );
}

/** ชื่อหน่วย 1 บรรทัด + ป้ายอีกบรรทัด (ป้ายแต่ละอันไม่ตัดกลางคำ)
 *  เดิมชื่อ+จำนวน+ป้าย 3 อันอยู่ใน <span> เดียว ⇒ ตัดบรรทัดกลางป้าย "🏭 ฝ่ายผลิต" ขาดเป็น 2 ท่อน (user 06/10) */
function NodeLabel({ node, meta, children }) {
  const badges = [children].flat().filter(Boolean);
  return (
    <div style={{ minWidth: 0, flex: 1, color: node.is_active ? 'var(--text)' : 'var(--muted)' }}>
      <div style={{ fontSize: 13, textDecoration: node.is_active ? 'none' : 'line-through', display: 'flex', gap: 4 }}>
        <span data-tip={node.name} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.name}</span><span className="node-meta" style={{ flexShrink: 0 }}>{meta}</span>
      </div>
      {badges.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 3 }}>{badges}</div>}
    </div>
  );
}

function CostBadge({ code }) {
  return (
    <span style={{ fontSize: 11, padding: '1px 6px', borderRadius: 'var(--r-xs)', background: 'var(--bg3-surf)', color: 'var(--muted)', border: '1px solid var(--border2)', whiteSpace: 'nowrap' }}>
      {code}
    </span>
  );
}

/** ป้ายฝ่าย — ตัวที่ไม่ได้ติดเองจะโชว์ค่าที่ตกทอดจากแม่แบบจาง (ให้เห็นว่าผลลัพธ์จริงคืออะไร) */
function DivBadge({ node, nodes }) {
  const own = node.division || null;
  const eff = own || divisionOfNode(node.id, nodes);
  if (!eff) return null;
  const m = divisionsSync().find(d => d.code === eff);
  return (
    <span data-tip={own ? tr('ติดป้ายที่ตัวนี้เอง') : tr('ตกทอดจากตัวแม่')}
      style={{
        fontSize: 11, padding: '1px 6px', borderRadius: 'var(--r-pill)', whiteSpace: 'nowrap',
        border: `1px solid ${m?.color ? tint(m.color, own ? 'line' : 'dim') : 'var(--border)'}`,
        color: m?.color || 'var(--muted)', opacity: own ? 1 : 0.6,
      }}>
      <Icon glyph={m?.icon} size="1em" /> {tr(m?.label) || eff}{own ? '' : tr(" (ตกทอด)")}
    </span>
  );
}

function LaborBadge({ type }) {
  if (!type) return null;
  const m = laborMeta(type);
  return (
    <span style={{ fontSize: 11, padding: '1px 6px', borderRadius: 'var(--r-xs)', background: `${tint(m.color, 'dim')}`, color: m.color, border: `1px solid ${tint(m.color, 'line')}`, fontWeight: 600, whiteSpace: 'nowrap' }}>
      <Icon glyph={m.icon} size="1em" />{tr(m.short)}
    </span>
  );
}

/* ลิสต์ว่างจริง/ยังไม่ได้เลือก — อ่านไม่ได้ถูกดักทั้งหน้าที่ `loadErr` แล้ว (ของกลาง <EmptyState> · UI §6.55) */
function Empty({ text }) {
  return <EmptyState kind="none" noneText={text} />;
}

const addBtnSt = { padding: '4px 10px', borderRadius: 6, border: '1px solid var(--border2)', background: 'var(--bg3)', cursor: 'pointer', fontSize: 13 };
const labelSt = {
  display: 'block', fontSize: 12, fontWeight: 600,
  color: 'var(--text2)', marginBottom: 6,
  letterSpacing: '0.05em', textTransform: 'uppercase',
};
