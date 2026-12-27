/* ══ 🧩 wfSchema — กฎกลางของ e-Workflow (ใบงานที่ user สร้างเอง · 2026-11-13) ══════════════════
   📄 docs/E-WORKFLOW-DESIGN.md · docs/modules/e-workflow.md
   ไฟล์นี้ = ทะเบียนชนิดช่อง / ชนิดขั้น / กฎหาผู้อนุมัติ + ตัวตรวจ (pure · ไม่ยิง DB)
   🔴 ตัวตรวจฝั่งจอ = บอกผู้ใช้ทันที · ตัวตัดสินจริงอยู่ฝั่ง DB (`wf_check_data` / `wf_request_publish`)
      ⇒ แก้กฎที่นี่ต้องแก้ฟังก์ชัน SQL ให้ตรงกัน (migration 20261113b_e_workflow_phase1_main.sql)
   🔴 ช่องที่รับ "คน / เครื่อง / MAT / ไลน์" = picker กลางเท่านั้น (UI §5.1.2) — `picker` บอกหน้าว่าวาดด้วยตัวไหน
   🔴 ไม่มีชนิดช่อง "สูตร/สคริปต์" (สูตรเป็นของ utils กลาง · E-WORKFLOW-DESIGN §6.1)
   ═══════════════════════════════════════════════════════════════════════════════════════ */

export const FIELD_TYPES = [
  { type: 'text',     label: 'ข้อความสั้น' },
  { type: 'textarea', label: 'ข้อความยาว' },
  { type: 'number',   label: 'ตัวเลข' },
  { type: 'date',     label: 'วันที่' },
  { type: 'yesno',    label: 'ใช่ / ไม่ใช่' },
  { type: 'select',   label: 'ตัวเลือก (เลือก 1)', hasOptions: true },
  { type: 'person',   label: 'ชื่อคน (ทะเบียน)',     picker: 'PersonSelect' },
  { type: 'machine',  label: 'เครื่องจักร (ทะเบียน)', picker: 'MachineSelect' },
  { type: 'mat',      label: 'MAT / พาร์ท (ทะเบียน)', picker: 'ProductSelect' },
  { type: 'line',     label: 'ไลน์ผลิต (ทะเบียน)',   picker: 'LineSelect' },
  // 30/11 (ร่างจริง IO-GL / PM Machine: กรอก Costcenter เป็นตัวเลข · สร้างช่องเครื่องจักรซ้ำ 4 ช่อง)
  { type: 'cost_center',   label: 'Cost Center (ทะเบียน)',          picker: 'CostCenterSelect' },
  { type: 'machine_multi', label: 'เครื่องจักร หลายเครื่อง (ทะเบียน)', picker: 'MachineSelect', multi: true },
  { type: 'heading',  label: 'หัวข้อคั่น (ไม่เก็บค่า)', display: true },
  // 🧩 26/11 ตารางตรวจ (คน × วัน) — ใช้ได้เฉพาะใบที่ผูกเอกสาร "ใบตรวจแบบตาราง" · ข้อมูลอยู่ wf_grid_* ไม่อยู่ใน data ของใบ (utils/checkGrid.js)
  { type: 'checkgrid', label: 'ตารางตรวจ (คน × วัน)', display: true, gridOnly: true },
];
export const FIELD_TYPE_MAP = Object.fromEntries(FIELD_TYPES.map(t => [t.type, t]));

import { validateBinding } from './wfBound.js';
import { validateGrid } from './checkGrid.js';

export const STEP_KINDS = [
  { kind: 'approve', label: 'อนุมัติ (อนุมัติ/ตีกลับ/ส่งกลับแก้ได้)', hint: 'ผู้รับตัดสินได้ 3 ทาง: อนุมัติ · ตีกลับ (จบใบ) · ส่งกลับให้ผู้เปิดแก้' },
  { kind: 'ack',     label: 'รับทราบ (กดรับทราบอย่างเดียว)', hint: 'ผู้รับกดได้ปุ่มเดียว "รับทราบ" — ตีกลับ/ส่งกลับไม่ได้ ใช้กับขั้นที่แค่ต้องให้รู้' },
];

/** เตือน (ไม่บล็อก) — ชื่อขั้นบอกว่า "อนุมัติ" แต่ตั้งเป็น "รับทราบ" (ร่างจริง IO-GL 30/11) */
export function stepKindWarning(step) {
  const label = String(step?.label || '');
  if ((step?.kind || 'approve') === 'ack' && /อนุมัติ|approve/i.test(label)) return 'ชื่อขั้นบอกว่า "อนุมัติ" แต่ตั้งเป็น "รับทราบ" — ผู้รับจะตีกลับใบไม่ได้';
  return null;
}

/* กฎหาผู้อนุมัติ — ต้องตรงกับ `wf_resolve()` ฝั่ง DB */
export const ASSIGNEE_RULES = [
  { rule: 'perm_in_line', label: 'คนที่ถือสิทธิ์ (คีย์) ที่ดูแลไลน์ของใบ (ใบรอบเอกสารเท่านั้น)', hint: 'ไลน์ = คนที่ผูกไลน์นี้/ไลน์แม่ (ไม่เจอ = ทั้งส่วนงาน) · ส่วนงาน = ทุกคนในส่วนงานของไลน์', boundOnly: true },
  { rule: 'perm_in_unit', label: 'คนที่ถือสิทธิ์ (คีย์) ในส่วนงาน', hint: 'ทุกคนที่ถือคีย์นี้ในส่วนงานที่เลือก ได้งานพร้อมกัน — ใครกดก่อนก็ได้' },
  { rule: 'creator_head', label: 'หัวหน้าของผู้เปิดใบ (ตามผังองค์กร)', hint: 'ไล่ผังองค์กรขึ้นไปหาหัวหน้า/รักษาการ (ตั้งที่ /org-setup)' },
  { rule: 'person',       label: 'ระบุตัวคน', hint: 'คนย้ายงานแล้ว flow ค้าง — ใช้เท่าที่จำเป็น' },
  { rule: 'creator',      label: 'ผู้เปิดใบเอง (ขั้นรับทราบเท่านั้น)' },
];
export const RULE_LABEL = Object.fromEntries(ASSIGNEE_RULES.map(r => [r.rule, r.label]));

/* 🙋 ตัวเลือกผู้อนุมัติแบบภาษาคน (30/11 · user "ใช้งานยาก ต้องแกะเอง") — เป็นแค่ "ทางลัด" ไปยังกฎข้างบน
   ค่าที่เก็บยังเป็น assignee เดิม ({ rule, perm, unit, levels }) ⇒ ไม่แตะ wf_resolve
   🔴 ตัวเลือกที่ผูกคีย์สิทธิ์ใช้คีย์เดียวกับปุ่มอนุมัติจริง · ส่วนงาน 'QA' ไม่มีในผัง = พรีวิวจะขึ้น "ไม่มีใครรับ" (ไม่เงียบ)
   `custom` = เลือกสิทธิ์ + ส่วนงานเอง (แบบเดิม) · กฎ perm_in_line (ใบรอบเอกสาร) ตกเป็น custom เสมอ */
export const APPROVER_PRESETS = [
  /* 🔗 ใบ 4M (30/11) — คนถือคีย์ในไลน์ของใบ + หัวหน้าระดับส่วนงาน (บัญชีไม่ผูกไลน์) = ใกล้ปุ่มเดิม (canWriteLine) · `wf_line_candidates` match 'scope' */
  { id: 'sv_line', label: 'หัวหน้างานของไลน์ในใบ (+ หัวหน้าระดับส่วนงาน)', hint: 'เหมือนปุ่มอนุมัติ 4M เดิม — คนที่ผูกไลน์นั้น/ไลน์แม่ และหัวหน้าที่ดูแลทั้งส่วนงานของไลน์', recordOnly: true,
    assignee: { rule: 'perm_in_line', perm: 'four_m:approve_sv', match: 'scope' } },
  { id: 'sv_own',  label: 'หัวหน้างานในส่วนงานของผู้เปิดใบ', hint: 'คนที่อนุมัติ 4M ขั้นหัวหน้างานได้ ในส่วนงานเดียวกับผู้เปิดใบ', assignee: { rule: 'perm_in_unit', perm: 'four_m:approve_sv', unit: 'instance' } },
  { id: 'qa',      label: 'QA', hint: 'คนในส่วนงาน QA ที่อนุมัติ 4M ขั้น QA ได้', assignee: { rule: 'perm_in_unit', perm: 'four_m:approve_qa', unit: 'QA' } },
  { id: 'head1',   label: 'หัวหน้าตามผังองค์กร', hint: 'หัวหน้า/รักษาการของหน่วยผู้เปิดใบ (ตั้งที่ /org-setup)', assignee: { rule: 'creator_head', levels: 1 } },
  { id: 'head2',   label: 'หัวหน้าของหัวหน้า (ผังองค์กรชั้นที่ 2)', hint: 'ไล่ผังขึ้นไปอีกชั้น', assignee: { rule: 'creator_head', levels: 2 } },
  { id: 'person',  label: 'ระบุชื่อคน', hint: 'คนย้ายงานแล้วใบจะค้าง — ใช้เท่าที่จำเป็น', assignee: { rule: 'person' } },
  { id: 'creator', label: 'ผู้เปิดใบเอง (ใช้กับขั้น "รับทราบ")', assignee: { rule: 'creator' } },
  { id: 'custom',  label: 'กำหนดเอง (เลือกสิทธิ์ + ส่วนงาน)', custom: true },
];

/** ป้าย "ใครทำขั้นนี้" ภาษาคน — ตรงกับตัวเลือก = ป้ายตัวเลือก · กำหนดเอง = ป้ายกฎเดิม (ใช้ในแถบขั้น · จอ /workflows) */
export function assigneeLabel(a) {
  const id = presetOf(a);
  if (id && id !== 'custom') return APPROVER_PRESETS.find(p => p.id === id)?.label || null;
  return RULE_LABEL[a?.rule] || null;
}

/** assignee นี้ตรงกับตัวเลือกไหน · ยังไม่ได้เลือก = '' · ไม่ตรงตัวใด = 'custom' */
export function presetOf(a) {
  if (!a?.rule) return '';
  if (a.rule === 'person') return 'person';
  if (a.rule === 'creator') return 'creator';
  if (a.rule === 'creator_head') return (a.levels || 1) === 2 ? 'head2' : (a.levels || 1) === 1 ? 'head1' : 'custom';
  const hit = APPROVER_PRESETS.find(p => p.assignee?.rule === a.rule && p.assignee.perm === a.perm && (p.assignee.unit || 'instance') === (a.unit || 'instance')
    && (a.rule !== 'perm_in_line' || (p.assignee.match || 'line') === (a.match || 'line')));
  return hit ? hit.id : 'custom';
}

/* 🔗 ใบงานระบบที่ผูก "ตัวเอกสาร" ทีละใบ (record · 30/11) — ระบบเปิดใบงานเองเมื่อเอกสารเข้าคิว
   ปรับได้เฉพาะ "ใครอนุมัติ" · โครงขั้นตายตัว (สถานะของเอกสารผูกกับลำดับขั้น) · ตรงกับด่านใน `wf_request_publish` */
export const RECORD_DEF_KEYS = Object.freeze(['four_m', 'wi_doc', 'su_booking', 'su_request']);   // wi_doc = WI (/wi-builder · 01/12) · su_* = Store Usage (/store-usage · 04/12)
export const RECORD_STEP_KEYS = Object.freeze({ four_m: ['sv', 'qa'], wi_doc: ['check', 'approve'], su_booking: ['head', 'mgr', 'gm'], su_request: ['head'] });
export const isRecordFlow = (flow) => !!flow?.record;

const KEY_RE = /^[a-z][a-z0-9_]{1,39}$/;
const isBlank = (v) => v == null || String(v).trim() === '';

/** ตรวจคำตอบตามฟอร์ม — คืนข้อความผิดข้อแรก หรือ null (ตรรกะเดียวกับ `wf_check_data`) */
export function checkData(form, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return 'ข้อมูลฟอร์มไม่ถูกต้อง';
  const [first] = dataIssues(form, data);
  return first ? `${ISSUE_TEXT[first.kind]}: ${first.name}` : null;
}
const ISSUE_TEXT = { required: 'กรุณากรอก', number: 'ต้องเป็นตัวเลข', option: 'ค่าที่เลือกไม่อยู่ในตัวเลือก' };

/** ช่องที่ผิดทั้งหมด (จอใช้ขึ้นข้อความใต้ช่อง · UI §6.63) → [{ key, name, kind: 'required'|'number'|'option' }] */
export function dataIssues(form, data) {
  const out = [];
  for (const f of form?.fields || []) {
    if (FIELD_TYPE_MAP[f.type]?.display) continue;
    const raw = data[f.key];
    // ช่องหลายค่า (array) — นับเฉพาะค่าที่ไม่ว่าง (ตรงกับ wf_check_data · 20261130)
    const v = Array.isArray(raw)
      ? (raw.filter(x => !isBlank(x)).map(x => String(x).trim()).join(',') || null)
      : (isBlank(raw) ? null : String(raw).trim());
    const name = f.label || f.key;
    if (f.required && v == null) out.push({ key: f.key, name, kind: 'required' });
    if (v != null && f.type === 'number' && !/^-?[0-9]+(\.[0-9]+)?$/.test(v)) out.push({ key: f.key, name, kind: 'number' });
    if (v != null && f.type === 'select' && !(f.options || []).includes(v)) out.push({ key: f.key, name, kind: 'option' });
  }
  return out;
}

/** ตรวจนิยามก่อนส่งขอเผยแพร่ — คืน [ข้อความ] (ว่าง = ผ่าน) · ตรงกับด่านใน `wf_request_publish` + เพิ่มด่านที่จอเห็นก่อน */
export function validateDef(def = {}) { return validateDefDetailed(def).map(e => e.msg); }

/** เหมือน validateDef แต่บอก "ผิดที่ส่วนไหน ข้อไหน" ให้หน้าออกแบบขึ้นข้อความใต้ช่อง (30/11)
 *  where: 'info' | 'advanced' | 'field' | 'step' | 'roles' | 'binding' · i = ลำดับช่อง/ขั้น (0-based) */
export function validateDefDetailed({ key, name, ownerSection, form, flow, startRoles } = {}) {
  const bound = !!flow?.binding;   // ใบรอบเอกสาร (25/11) — ระบบเปิดใบเอง ไม่มีฟอร์ม/role เปิดใบ
  const record = isRecordFlow(flow);   // ใบผูกตัวเอกสาร (4M · 30/11) — ระบบเปิดเอง ไม่มีฟอร์ม/role เปิดใบ
  const out = [];
  let where = 'info'; let idx = null;
  const errs = { push: (...m) => m.forEach(msg => out.push({ where, i: idx, msg })) };
  where = 'advanced';
  if (!KEY_RE.test(String(key || ''))) errs.push('รหัสใบงาน (key) ต้องเป็นอังกฤษตัวเล็ก/ตัวเลข/_ ขึ้นต้นด้วยตัวอักษร 2–40 ตัว');
  where = 'info';
  if (isBlank(name)) errs.push('ต้องตั้งชื่อใบงาน');
  if (isBlank(ownerSection)) errs.push('ต้องระบุส่วนงานเจ้าของใบ');
  const fields = form?.fields || [];
  where = 'field';
  if (!bound && !record && !fields.filter(f => !FIELD_TYPE_MAP[f.type]?.display).length) errs.push('ฟอร์มยังไม่มีช่องกรอก');
  const seen = new Set();
  fields.forEach((f, i) => {
    idx = i;
    const at = `ช่องที่ ${i + 1}`;
    if (!KEY_RE.test(String(f.key || ''))) errs.push(`${at}: รหัสช่องต้องเป็นอังกฤษตัวเล็ก/ตัวเลข/_`);
    else if (seen.has(f.key)) errs.push(`${at}: รหัสช่อง "${f.key}" ซ้ำ`);
    seen.add(f.key);
    if (!FIELD_TYPE_MAP[f.type]) errs.push(`${at}: ชนิดช่องไม่รู้จัก`);
    if (isBlank(f.label)) errs.push(`${at}: ต้องมีชื่อช่อง`);
    if (f.type === 'select' && !(f.options || []).filter(o => !isBlank(o)).length) errs.push(`${at}: ตัวเลือกยังว่าง`);
  });
  idx = null; where = 'step';
  const steps = flow?.steps || [];
  if (!steps.length) errs.push('ต้องมีอย่างน้อย 1 ขั้น');
  const sk = new Set();
  steps.forEach((s, i) => {
    idx = i;
    const at = `ขั้นที่ ${i + 1}`;
    if (!KEY_RE.test(String(s.key || ''))) errs.push(`${at}: รหัสขั้นต้องเป็นอังกฤษตัวเล็ก/ตัวเลข/_`);
    else if (sk.has(s.key)) errs.push(`${at}: รหัสขั้น "${s.key}" ซ้ำ`);
    sk.add(s.key);
    if (isBlank(s.label)) errs.push(`${at}: ต้องมีชื่อขั้น`);
    const a = s.assignee || {};
    if (!RULE_LABEL[a.rule]) errs.push(`${at}: ยังไม่ได้ตั้งผู้อนุมัติ`);
    if (a.rule === 'creator' && (s.kind || 'approve') === 'approve') errs.push(`${at}: ขั้นอนุมัติ ให้ผู้เปิดใบอนุมัติเองไม่ได้`);
    if (a.rule === 'perm_in_unit' && isBlank(a.perm)) errs.push(`${at}: ยังไม่ได้เลือกคีย์สิทธิ์`);
    if (a.rule === 'perm_in_unit' && isBlank(a.unit)) errs.push(`${at}: ยังไม่ได้เลือกส่วนงาน`);
    if (a.rule === 'person' && isBlank(a.profile_id)) errs.push(`${at}: ยังไม่ได้เลือกคน`);
    if (a.rule === 'perm_in_line' && isBlank(a.perm)) errs.push(`${at}: ยังไม่ได้เลือกคีย์สิทธิ์`);
    if (a.rule === 'perm_in_line' && !bound && flow?.record !== 'four_m') errs.push(`${at}: กฎ "ตามไลน์" ใช้ได้เฉพาะใบที่ผูกเอกสาร`);
    const we = whenError(s, fields, flow);
    if (we) errs.push(`${at}: ${we}`);
  });
  idx = null;
  if (steps.some(hasWhen) && !steps.some(st => !hasWhen(st) && !st.skip_if)) errs.push('มีเงื่อนไขแยกทางแล้ว ต้องมีอย่างน้อย 1 ขั้นที่ไม่มีเงื่อนไข (ทุกใบต้องผ่านผู้อนุมัติอย่างน้อย 1 ขั้น)');
  if (record) {
    const want = RECORD_STEP_KEYS[flow.record] || [];
    if (steps.length !== want.length || steps.some((st, i) => st.key !== want[i])) errs.push(`โครงขั้นของใบนี้ตายตัว (${want.join(' → ')}) — ปรับได้เฉพาะผู้อนุมัติ`);
  }
  idx = null; where = 'roles';
  if (!bound && !record && !(startRoles || []).length) errs.push('ยังไม่ได้เลือกว่า role ไหนเปิดใบได้');
  where = 'binding';
  if (bound) errs.push(...validateBinding(flow.binding, steps));
  // 🧩 ใบตรวจแบบตาราง: ตารางตรวจ 1 ช่องพอดี · ไม่แยกกะ (ตรงกับด่านใน wf_request_publish · 20261126)
  const grids = fields.filter(f => f.type === 'checkgrid');
  if (flow?.binding?.subject === 'grid') {
    if (grids.length !== 1) errs.push(`ใบตรวจแบบตารางต้องมีช่อง "ตารางตรวจ" 1 ช่องพอดี (ตอนนี้ ${grids.length} ช่อง)`);
    if (flow.binding.perShift) errs.push('ใบตรวจแบบตารางยังไม่รองรับแยกกะ');
    grids.forEach(g => errs.push(...validateGrid(g)));
  } else if (grids.length) errs.push('ช่อง "ตารางตรวจ" ใช้ได้เฉพาะใบที่ผูกเอกสาร "ใบตรวจแบบตาราง"');
  return out;
}

/** รหัสใบงานอัตโนมัติ (30/11) — user ไม่ต้องตั้งเอง (ร่างจริงตั้ง "rev00" เพราะเข้าใจว่าเป็นเลข Revision)
 *  `now` รับเป็นพารามิเตอร์ (ด่านเทสนาฬิกา +400 วัน) */
export function autoDefKey(now = Date.now(), rand = Math.random) {
  return `wf_${Math.floor(now / 1000).toString(36)}${Math.floor(rand() * 36 * 36).toString(36).padStart(2, '0')}`;
}

/** รหัสช่องซ้ำ (ร่างจริง PM Machine มี f1 สองช่อง) → ตั้งใหม่ให้ไม่ซ้ำ · ใช้กับร่างที่ยังไม่เคยเผยแพร่เท่านั้น
 *  คืน { fields, changed } — ไม่แตะช่องที่ไม่ซ้ำ */
export function dedupeFieldKeys(fields = []) {
  const seen = new Set(); let changed = 0;
  const out = fields.map(f => {
    if (f?.key && !seen.has(f.key) && KEY_RE.test(f.key)) { seen.add(f.key); return f; }
    changed += 1;
    const key = nextKey('f', [...seen].map(k => ({ key: k })).concat(fields));
    seen.add(key);
    return { ...f, key };
  });
  return { fields: out, changed };
}

/** รหัสช่อง/ขั้นใหม่ที่ไม่ซ้ำ (f1, f2 …) */
export function nextKey(prefix, list) {
  const used = new Set((list || []).map(x => x.key));
  for (let i = 1; i < 1000; i += 1) if (!used.has(`${prefix}${i}`)) return `${prefix}${i}`;
  return `${prefix}${Date.now()}`;
}

/* 🔀 แตกทางตามเงื่อนไข (03/12 · user "A + แตกทางตามเงื่อนไข") — ขั้นมี `when` = ทำเฉพาะเมื่อค่าช่องตรง
   🔴 ตรรกะต้องตรงกับ DB: `wf_step_applies` / `wf_next_step` / `wf_check_when` (migration 20261203_wf_branch_when_main.sql)
   ผังที่จอวาดเป็น "แยกทาง" = ขั้นติดกันที่ `when` อ้างช่องเดียวกัน (op eq) — เก็บเป็นขั้นเส้นตรงเดิม ไม่เพิ่มโครงข้อมูล */
export const WHEN_OPS = [{ op: 'eq', label: 'เท่ากับ' }, { op: 'ne', label: 'ไม่เท่ากับ' }];
export const WHEN_FIELD_TYPES = ['select', 'yesno'];
export const hasWhen = (st) => !!st?.when && typeof st.when === 'object';

/** ค่าที่เลือกได้ของช่องเงื่อนไข: [{ value, label }] */
export function whenValues(field) {
  if (field?.type === 'yesno') return [{ value: 'yes', label: 'ใช่' }, { value: 'no', label: 'ไม่ใช่' }];
  if (field?.type === 'select') return (field.options || []).filter(o => !isBlank(o)).map(o => ({ value: o, label: o }));
  return [];
}

/** ขั้นนี้ต้องทำไหม ตามข้อมูลใบ (= wf_step_applies) · skip_if เดิมเทียบค่าตรงตัว (ใบ 4M) */
export function stepApplies(step, data = {}) {
  if (!step) return false;
  const d = data || {};
  if (step.skip_if && Object.prototype.hasOwnProperty.call(d, step.skip_if.field) && d[step.skip_if.field] === step.skip_if.eq) return false;
  if (!hasWhen(step)) return true;
  const v = String(d[step.when.field] ?? '').trim();
  const want = String(step.when.value ?? '');
  if (step.when.op === 'ne') return v !== want;
  if (step.when.op === 'eq') return v === want;
  return false;
}

/** ตำแหน่งขั้นถัดไปที่ต้องทำ ตั้งแต่ `from` · ไม่เหลือ = null (= wf_next_step) */
export function nextStep(steps = [], data = {}, from = 0) {
  for (let k = Math.max(0, from | 0); k < steps.length; k += 1) if (stepApplies(steps[k], data)) return k;
  return null;
}

/** ข้อผิดของเงื่อนไขในขั้นเดียว (= ข้อความใน wf_check_when ไม่รวมชื่อขั้น) · ไม่มีเงื่อนไข = null */
export function whenError(step, fields = [], flow = {}) {
  if (!hasWhen(step)) return null;
  if (flow?.binding || flow?.record) return 'ตั้งเงื่อนไขแยกทางได้เฉพาะใบฟอร์มทั่วไป';
  const f = fields.find(x => x.key === step.when.field);
  if (!f) return 'เงื่อนไขอ้างช่องที่ไม่มีในฟอร์ม';
  if (!WHEN_FIELD_TYPES.includes(f.type)) return 'เงื่อนไขใช้ได้กับช่อง "ตัวเลือก" หรือ "ใช่/ไม่ใช่" เท่านั้น';
  if (!WHEN_OPS.some(o => o.op === step.when.op)) return 'รูปแบบเงื่อนไขไม่ถูกต้อง';
  if (isBlank(step.when.value)) return 'ยังไม่ได้เลือกค่าของเงื่อนไข';
  if (!whenValues(f).some(o => o.value === step.when.value)) return `ค่าเงื่อนไข "${step.when.value}" ไม่อยู่ในตัวเลือกของช่อง`;
  return null;
}

/** จัดขั้นเส้นตรงเป็น "โหนดผัง": { kind:'step', i } หรือ { kind:'branch', field, start, end, paths:[{ value, items:[i…] }] }
 *  แยกทาง = ขั้นติดกันที่ when.op = eq อ้างช่องเดียวกัน · ลำดับทาง = ลำดับที่ค่าโผล่ครั้งแรก */
export function flowNodes(steps = []) {
  const out = [];
  for (let i = 0; i < steps.length; i += 1) {
    const w = steps[i]?.when;
    if (!hasWhen(steps[i]) || w.op !== 'eq') { out.push({ kind: 'step', i }); continue; }
    const last = out[out.length - 1];
    if (last?.kind === 'branch' && last.field === w.field && last.end === i - 1) {
      last.end = i;
      const p = last.paths.find(x => x.value === w.value);
      if (p) p.items.push(i); else last.paths.push({ value: w.value, items: [i] });
    } else out.push({ kind: 'branch', field: w.field, start: i, end: i, paths: [{ value: w.value, items: [i] }] });
  }
  return out;
}

/** วางขั้นลงผัง (ลากวาง/ปุ่มเพิ่ม) — ตัวเดียวที่ตัดสินตำแหน่ง + เงื่อนไขของขั้นที่ย้าย/เพิ่ม
 *  `from` = ตำแหน่งขั้นเดิมที่ย้าย (null = ขั้นใหม่ `fresh`) · `target` อ้างผังก่อนย้าย:
 *    { main: g }                       ช่องว่างที่ g ของเส้นหลัก (0..จำนวนโหนด) → ถอดเงื่อนไข
 *    { branch: b, value, at }          ทาง `value` ของกล่องแยกทางโหนดที่ b ช่องที่ at → when = { field, eq, value }
 *  คืน { steps, index } · เป้าไม่ถูกต้อง = คืนของเดิม index -1 */
export function placeStep(steps = [], from, target, fresh) {
  const nodes = flowNodes(steps);
  let flat; let when = null;
  if (Number.isInteger(target?.main)) {
    const g = target.main;
    if (g < 0 || g > nodes.length) return { steps, index: -1 };
    flat = g < nodes.length ? (nodes[g].kind === 'branch' ? nodes[g].start : nodes[g].i) : steps.length;
  } else if (Number.isInteger(target?.branch)) {
    const b = nodes[target.branch];
    if (b?.kind !== 'branch' || isBlank(target.value)) return { steps, index: -1 };
    const items = b.paths.find(p => p.value === target.value)?.items || [];
    const j = Number.isInteger(target.at) ? Math.max(0, target.at) : items.length;
    flat = j < items.length ? items[j] : items.length ? items[items.length - 1] + 1 : b.end + 1;
    when = { field: b.field, op: 'eq', value: target.value };
  } else return { steps, index: -1 };
  const moving = from == null ? fresh : steps[from];
  if (!moving || (from != null && (from < 0 || from >= steps.length))) return { steps, index: -1 };
  const rest = { ...moving }; delete rest.when;
  const item = when ? { ...rest, when } : rest;
  const out = from == null ? [...steps] : steps.filter((_, k) => k !== from);
  const at = from != null && flat > from ? flat - 1 : flat;
  out.splice(at, 0, item);
  return { steps: out, index: at };
}

/* 🧲 ลากวางออกแบบฟอร์ม (03/12 · user "อยากให้สร้าง workflow ง่ายๆ แบบ Mendix" → "drag&drop ออกแบบหน้าฟอร์ม")
   สูตรย้าย/แทรกช่องอยู่ที่นี่ที่เดียว — `WfFormBuilder` เรียกใช้ ห้ามเขียนสลับลำดับเองในคอมโพเนนต์ */

/** ย้ายรายการจากตำแหน่ง `from` ไป "ช่องว่างก่อนตำแหน่ง `to`" (0..length · นับตามลำดับเดิมก่อนย้าย)
 *  ตำแหน่งนอกช่วง/ไม่เปลี่ยน = คืนอาร์เรย์เดิม (ตัวเดิม) */
export function moveItem(arr = [], from, to) {
  const n = arr.length;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= n || to < 0 || to > n) return arr;
  const dest = to > from ? to - 1 : to;
  if (dest === from) return arr;
  const a = [...arr];
  const [x] = a.splice(from, 1);
  a.splice(dest, 0, x);
  return a;
}

/** ตำแหน่งใหม่ของรายการที่ถูกย้ายด้วย moveItem (ให้กรอบ "ช่องที่เลือกอยู่" ตามไปด้วย) */
export function movedIndex(n, from, to) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= n || to < 0 || to > n) return from;
  return to > from ? to - 1 : to;
}

/** แทรกช่องใหม่ชนิด `type` ที่ตำแหน่ง `at` (ไม่ระบุ/นอกช่วง = ท้ายสุด) · คืน { fields, index }
 *  `make` = ตัวสร้างช่องพิเศษ (ตารางตรวจใช้ emptyGrid ของ checkGrid.js) · ชนิดไม่รู้จัก = ไม่แทรก */
export function insertField(fields = [], type, at, make) {
  if (!FIELD_TYPE_MAP[type]) return { fields, index: -1 };
  const base = make ? make() : { type, label: '', required: false };
  const key = base.key && !fields.some(f => f.key === base.key) ? base.key : nextKey(type === 'checkgrid' ? 'grid' : 'f', fields);
  const f = { ...base, key };
  const i = Number.isInteger(at) && at >= 0 && at <= fields.length ? at : fields.length;
  const out = [...fields];
  out.splice(i, 0, f);
  return { fields: out, index: i };
}

/* 🧪 แม่แบบ "4M Change" (13/11 · user "ลองอย่าง flow ของ 4M") — ใบทดลองในตัวสร้าง **ไม่ใช่ใบ 4M จริง**
   (ใบ 4M จริงยังเดินที่ /report แบบเดิม · การเอา flow เดิมเข้าตัวสร้างต้องออกแบบแยก E-WORKFLOW-DESIGN §7.5)
   ขั้นอนุมัติใช้คีย์เดียวกับปุ่มอนุมัติ 4M จริง (four_m:approve_sv / approve_qa) */
export const TEMPLATE_4M = Object.freeze({
  name: 'ทดลอง 4M Change (แม่แบบ)',
  form: {
    fields: [
      { key: 'category', type: 'select', label: 'หมวด 4M', required: true, options: ['Man', 'Machine', 'Method', 'Material'] },
      { key: 'line', type: 'line', label: 'ไลน์', required: true },
      { key: 'mat', type: 'mat', label: 'พาร์ท (MAT)' },
      { key: 'detail', type: 'textarea', label: 'รายละเอียดการเปลี่ยนแปลง', required: true },
      { key: 'requires_qa_note', type: 'heading', label: 'ส่วน QA จะตรวจในขั้นที่ 2' },
    ],
  },
  flow: {
    onReturn: 'first',
    steps: [
      { key: 'sv', label: 'หัวหน้างานอนุมัติ', kind: 'approve', assignee: { rule: 'perm_in_unit', perm: 'four_m:approve_sv', unit: 'instance' } },
      { key: 'qa', label: 'QA อนุมัติ', kind: 'approve', assignee: { rule: 'perm_in_unit', perm: 'four_m:approve_qa', unit: 'QA' } },
    ],
  },
  startRoles: ['leader', 'supervisor'],
});
