/* 🏢 orgUpper — กฎ + ตัวช่วยของ "ชั้นบน" ที่ทั้ง 4 แท็บของ /org-setup ใช้ร่วมกัน (2026-12-22)
 *
 * ที่มา (user 22/12): *"มันควรทำให้มันสอดคล้องกัน … ไม่มีเซกชันที่ใหญ่กว่าส่วน"* +
 *   *"ควรเห็นภาพกว้าง … บริหารจัดการได้ตั้งแต่ไทยซัมมิทกรุ๊ปแตกออกมา"*
 *   เดิมมีแค่แท็บมุมมองผังที่วาดชั้นบน (อ่านอย่างเดียว · สายเดียว) อีก 3 แท็บเริ่มที่ส่วนงาน
 *
 * 🔴 กฎ
 *   · ลำดับชั้น = `parent_id` เท่านั้น · รหัส (2110/2130/2140…) ใช้ "จับคู่กับทะเบียน" ห้ามแกะเลขเดาชั้น
 *   · โรงงานอยู่ใต้ **บริษัท หรือ SPG ก็ได้** — ผังจริงมีทั้งสองแบบ (user 17/12: TSAT แยกเป็น 3 บริษัท ไม่มี TSAT รวม)
 *   · "ยังไม่ลงผัง" = แถวที่ทะเบียน (`companies` · `cost_centers.plant_code`) มี แต่ผังไม่มี — โชว์เฉยๆ
 *     **ไม่ใช่โหนดจริง** (id ขึ้นต้น `reg:`) ห้ามส่งไปเขียน/นับ/ไล่สิทธิ์
 *   · ไฟล์นี้ pure · ห้าม import supabase
 */
import { UPPER_META, isUpperKind, nodeMap } from './orgLayers.js';
import { orgNodeCompare } from './listOrder.js';

/** ป้าย + เลเวลชั้นหน่วย — ต่อจาก UPPER_META เป็นบันไดเดียว 0→6 (ทุกแท็บอ่านจากที่นี่) */
export const UNIT_META = Object.freeze({
  section:    { th: 'ส่วนงาน', icon: '🏢', level: 4 },
  department: { th: 'แผนก',    icon: '🏭', level: 5 },
  line:       { th: 'กลุ่ม',    icon: '▦',  level: 6 },
});
export const ORG_LEVEL_META = Object.freeze({ ...UPPER_META, ...UNIT_META });

/** ชั้นแม่ที่รับได้ของชั้นบน + ส่วนงาน (ชั้นใต้ส่วนงานอยู่ที่ ORG_PARENT_KIND ใน orgNodeEdit.js) */
export const UPPER_PARENT_KINDS = Object.freeze({
  company_group: [],
  spg: ['company_group'],
  company: ['spg'],
  plant: ['company', 'spg'],
  section: ['plant'],
});
/** ชั้นที่กด ➕ เพิ่มใต้โหนดชั้นบนนี้ได้ */
export const upperChildKinds = (kind) => Object.keys(UPPER_PARENT_KINDS).filter((k) => UPPER_PARENT_KINDS[k].includes(kind));

const s = (v) => String(v ?? '').trim();
const isOn = (n) => !!n && n.is_active !== false;
const kindTh = (k) => ORG_LEVEL_META[k]?.th || k;

/** โหนดนี้เป็นแถวจากทะเบียนที่ยังไม่ลงผัง */
export const isRegistryGap = (n) => s(n?.id).startsWith('reg:');

/** สายชั้นบนของโหนด เรียงบน→ล่าง (รวมตัวเองถ้าเป็นชั้นบน) · ไม่ผูกชั้นบน = [] */
export function upperPath(nodeId, nodes) {
  const map = nodeMap(nodes);
  const out = [];
  const seen = new Set();
  let cur = nodeId == null ? null : map.get(String(nodeId));
  while (cur && !seen.has(String(cur.id)) && out.length < 16) {
    seen.add(String(cur.id));
    if (isUpperKind(cur.kind)) out.unshift(cur);
    cur = cur.parent_id == null ? null : map.get(String(cur.parent_id));
  }
  return out;
}

/** โหนดนี้อยู่ใต้ (หรือเป็น) โหนดชั้นบน upperId ไหม — upperId ว่าง = ไม่กรอง */
export function isUnderUpper(nodeId, upperId, nodes) {
  return !upperId || upperPath(nodeId, nodes).some((n) => String(n.id) === String(upperId));
}

/** ชั้นบนทั้งหมดเป็นแถวเรียงตามสาย `[{ node, depth }]` — แม่ที่หาไม่เจอ = ขึ้นเป็นราก (ห้ามหายเงียบ) */
export function upperRows(nodes) {
  const ups = (nodes || []).filter((n) => n && isUpperKind(n.kind)).sort(orgNodeCompare);
  const ids = new Set(ups.map((n) => String(n.id)));
  const out = [];
  const seen = new Set();
  const walk = (n, depth) => {
    if (seen.has(String(n.id))) return;
    seen.add(String(n.id));
    out.push({ node: n, depth });
    ups.filter((c) => s(c.parent_id) === String(n.id)).forEach((c) => walk(c, depth + 1));
  };
  ups.filter((n) => !ids.has(s(n.parent_id))).forEach((n) => walk(n, 0));
  ups.forEach((n) => walk(n, 0));          // วนกันเอง = ยังต้องเห็น
  return out;
}

/**
 * ผิดโครงชั้นบนไหม — ข้อความไทย / null · ใช้กับทุกคนรวม admin (เป็นเรื่องรูปผัง ไม่ใช่สิทธิ์)
 * form = { kind, parentId, editing, code? } — ไม่ส่ง `code` = ไม่ตรวจรหัส (เช่นตอนย้ายอย่างเดียว)
 */
export function upperShapeBlockReason(form = {}, nodes = []) {
  const { kind, parentId, editing = null } = form;
  const allow = UPPER_PARENT_KINDS[kind];
  if (!allow) return null;                                   // แผนก/กลุ่ม/ทีม = กฎเดิม
  const same = !!editing && s(editing.parent_id) === s(parentId);
  if (!same) {                                               // ของเดิมที่ไม่ได้ย้าย ไม่บังคับย้อนหลัง
    const parent = s(parentId) ? nodeMap(nodes).get(s(parentId)) : null;
    if (!s(parentId)) {
      if (kind !== 'company_group' && kind !== 'section') {
        return `${kindTh(kind)}ต้องอยู่ภายใต้ ${allow.map(kindTh).join(' หรือ ')} — เลือก "อยู่ภายใต้" ก่อน`;
      }
    } else if (!parent || !allow.includes(parent.kind)) {
      return `${kindTh(kind)}วางใต้หน่วยนี้ไม่ได้${allow.length ? ` — ต้องอยู่ภายใต้ ${allow.map(kindTh).join(' หรือ ')}` : ''}`;
    }
  }
  if (isUpperKind(kind) && 'code' in form) {
    const code = s(form.code);
    if (!code && kind !== 'company_group') return `กรอกรหัสของ${kindTh(kind)}ก่อน — ใช้จับคู่กับทะเบียนบริษัทและ Cost Center`;
    const dup = code && (nodes || []).find((n) => n?.kind === kind && s(n.code) === code && s(n.id) !== s(editing?.id));
    if (dup) return `รหัส ${code} มีอยู่แล้วที่ "${dup.name}"${isOn(dup) ? '' : ' (ปิดใช้งานอยู่ — เปิดกลับแทนการเพิ่มใหม่)'}`;
  }
  return null;
}

/** 🏭 "ตอนนี้ดูโรงงานไหน" ของจอที่มีแถวผูกหน่วยงาน (23/12 · คำสั่ง user)
 *  *"รักษาการ/activity rate ไม่ควรขึ้นข้ามแพล้น คลิกแพล้นไหนค่อยเห็น"* ·
 *  *"คลิก AMF ระดับ SPG ก็ไม่ควรขึ้น section แผนก กลุ่ม ให้ขึ้นลูกตัวเองพอ"*
 *  · `plant`  = เลือกโรงงานแล้ว ⇒ กรองแถวที่อยู่ใต้โรงงานนั้น (`inScope`)
 *  · `upper`  = เลือกชั้นเหนือโรงงาน (กลุ่ม/SPG/บริษัท) ⇒ ไม่โชว์ของชั้นหน่วย ให้เลือกลูกต่อ
 *  · `pick`   = ยังไม่เลือก + มีหลายโรงงาน ⇒ ยังไม่โชว์ (ไม่ปนข้ามโรงงาน)
 *  · `all`    = ยังไม่เลือก + โรงงานเดียว (ระบบเดิม) ⇒ เหมือนเดิมทุกอย่าง ไม่กรอง */
export function plantScope(selId, nodes = []) {
  const sel = selId == null ? null : (nodes || []).find((n) => s(n.id) === s(selId));
  if (sel?.kind === 'plant') {
    return { mode: 'plant', node: sel, inScope: (nodeId) => isUnderUpper(nodeId, sel.id, nodes) };
  }
  if (sel && isUpperKind(sel.kind)) return { mode: 'upper', node: sel, inScope: () => false };
  const plants = (nodes || []).filter((n) => n?.kind === 'plant' && isOn(n));
  return plants.length > 1
    ? { mode: 'pick', node: null, inScope: () => false }
    : { mode: 'all', node: null, inScope: () => true };
}

/** ลูกชั้นบนโดยตรงของโหนดชั้นบน (เปิดใช้อยู่) เรียงตามผัง */
export function upperChildren(id, nodes = []) {
  return (nodes || []).filter((n) => isOn(n) && isUpperKind(n.kind) && s(n.parent_id) === s(id)).sort(orgNodeCompare);
}

/** ปิดใช้งานชั้นบนที่ยังมีลูกเปิดอยู่ = ลูกหลุดสาย ⇒ คืนรายชื่อลูกที่ต้องย้าย/ปิดก่อน */
export function activeChildrenOfUpper(node, nodes) {
  if (!isUpperKind(node?.kind)) return [];
  return (nodes || []).filter((n) => isOn(n) && s(n.parent_id) === s(node.id));
}

/** รหัสของบริษัทที่ใช้เป็น code ในผัง (SAP 4 หลัก ก่อน · ไม่มีใช้ SAP B1) */
export const companyNodeCode = (c) => s(c?.sap_code) || s(c?.sap_b1_code);

/** แถว cost_centers → โรงงานไม่ซ้ำ `[{ company, plant_code, name }]`
 *  ชื่อโรงงานมาจากหมายเหตุที่บัญชีนำเข้า "SAP2027 <ชื่อโรงงาน> · …" · อ่านไม่ได้ = ใช้ชื่อย่อบริษัท ห้ามแต่งเอง */
export function plantsOfCostCenters(rows = []) {
  const m = new Map();
  for (const r of rows || []) {
    const code = s(r?.plant_code); const company = s(r?.company);
    if (!code || !company) continue;
    const k = `${company}|${code}`;
    if (!m.has(k)) m.set(k, { company, plant_code: code, name: '' });
    const hit = /^SAP2027 (\S+) · /.exec(s(r.note));
    if (hit && !m.get(k).name) m.get(k).name = hit[1];
  }
  return [...m.values()].map((p) => ({ ...p, name: p.name || p.company }))
    .sort((a, b) => a.plant_code.localeCompare(b.plant_code));
}

/**
 * แถว "ทะเบียนมี แต่ผังยังไม่มี" ในรูปเดียวกับโหนด (id `reg:…`) — ต่อท้ายของจริงในชั้นเดียวกัน
 *   · SPG   = companies.spg_no ที่ไม่มีโหนด spg รหัสนั้น
 *   · โรงงาน = plant_code ที่ไม่มีโหนด plant · วางใต้โหนดบริษัทถ้าผังเปิดใช้ ไม่งั้นวางใต้ SPG ตรงๆ
 *   · บริษัท = เฉพาะบริษัทที่ไม่มีโรงงานในทะเบียน และไม่มีโหนด (มีโรงงานแล้ว = เห็นผ่านโรงงาน)
 * มีกลุ่มบริษัทเปิดใช้ไม่ใช่ตัวเดียว = คืน [] (ไม่เดาว่าอยู่กลุ่มไหน)
 */
export function registryGaps({ nodes = [], companies = [], plants = [] } = {}) {
  const groups = nodes.filter((n) => n?.kind === 'company_group' && isOn(n));
  if (groups.length !== 1) return [];
  const find = (kind, code, onlyOn = false) => (code
    ? nodes.find((n) => n?.kind === kind && s(n.code) === code && (!onlyOn || isOn(n))) : null);
  const out = [];
  const push = (kind, code, name, parent_id) => {
    const g = { id: `reg:${kind}:${code}`, kind, code, name, parent_id, is_active: true, sort_order: 1e6 + out.length };
    out.push(g);
    return g;
  };
  const spgOf = new Map();
  const live = (companies || []).filter((c) => c?.is_active !== false && s(c?.spg_no));
  [...live].sort((a, b) => s(a.spg_no).localeCompare(s(b.spg_no))).forEach((c) => {
    const no = s(c.spg_no);
    if (!spgOf.has(no)) spgOf.set(no, find('spg', no, true) || find('spg', no) || push('spg', no, s(c.spg_name) || no, groups[0].id));
  });
  for (const c of live) {
    const spg = spgOf.get(s(c.spg_no));
    const code = companyNodeCode(c);
    const mine = (plants || []).filter((p) => p.company === s(c.code));
    const host = find('company', code, true) || spg;
    mine.forEach((p) => { if (!find('plant', p.plant_code)) push('plant', p.plant_code, p.name, host.id); });
    if (!mine.length && code && !find('company', code)) push('company', code, s(c.name) || s(c.code), spg.id);
  }
  return out;
}

/** สถานะของบริษัทในทะเบียนเทียบกับผัง — `{ state: 'in'|'part'|'out', node, inTree, total }` (total = จำนวนโรงงานในทะเบียน) */
export function companyTreeStatus(company, nodes = [], plants = []) {
  const on = (kind, code) => (code ? nodes.find((n) => n?.kind === kind && isOn(n) && s(n.code) === code) : null) || null;
  const mine = (plants || []).filter((p) => p.company === s(company?.code));
  const inTree = mine.filter((p) => on('plant', p.plant_code)).length;
  const node = on('company', companyNodeCode(company));
  const state = mine.length
    ? (inTree === mine.length ? 'in' : (inTree || node) ? 'part' : 'out')
    : (node ? 'in' : 'out');
  return { state, node, inTree, total: mine.length };
}
