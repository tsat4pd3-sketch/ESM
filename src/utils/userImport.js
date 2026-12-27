/* ══ 📥 userImport — นำเข้าบัญชีผู้ใช้จาก CSV (1 ไฟล์ต่อบริษัท · 2026-12-24 · คำสั่ง user) ══════════════════
 * user: *"ทำเป็นตารางให้ใส่ข้อมูล … ทำ .csv ให้แต่ละบริษัทใส่ข้อมูลมาให้"* + เคาะ *"ให้ระบบสุ่มรหัส และต้องมีในทะเบียนพนักงานก่อน"*
 *
 * 🔴 แยก 4 แกน (docs/modules/group-platform.md §4 แกนของผู้ใช้) — ไฟล์นี้รับเฉพาะ:
 *    ตัวตน (รหัสพนักงาน · อีเมล login) · Role (ชุดสิทธิ์) · ตำแหน่งที่ปฏิบัติงาน (ว่างได้)
 *    **สังกัด (บริษัท/ส่วนงาน/แผนก/ไลน์/ทีมกะ) มาจากทะเบียนพนักงานเท่านั้น** — ไฟล์ไม่มีช่องให้ใส่ (ไม่มี 2 แหล่ง)
 *    **Authorization / Responsible ไม่อยู่ในไฟล์** (ให้สิทธิ์เพิ่ม = ตั้งทีละรายการในแผง 🔐)
 * 🔴 พนักงานต้องมีในทะเบียนก่อน (ไม่สร้างพนักงานให้) · ไม่มีสังกัดในผัง = ข้าม
 * 🔴 ห้ามตั้ง/แก้บัญชี admin ผ่านไฟล์ · แถวผิด = ข้ามพร้อมเหตุผล (ห้ามเงียบ)
 * 🔴 รหัสผ่านระบบสุ่ม (`genPassword`) · INET บังคับเปลี่ยนตอนเข้าครั้งแรกอยู่แล้ว (create-user · GRP_MODE)
 * ⚠️ pure — ไม่ยิง DB · เทส `__tests__/userImport.test.mjs`
 */
import { upperPath } from './orgUpper.js';

export const USER_IMPORT_HEADERS = ['รหัสพนักงาน', 'ชื่อ-สกุล (ช่วยอ่าน)', 'อีเมล login', 'ตำแหน่งที่ปฏิบัติงาน', 'ชุดสิทธิ์'];

/* หัวคอลัมน์ที่รับ (ไทย/อังกฤษ · ตัวพิมพ์/ช่องว่างไม่สน) */
const ALIASES = {
  empCode:  ['รหัสพนักงาน', 'employee code', 'employee id', 'emp code'],
  name:     ['ชื่อ-สกุล (ช่วยอ่าน)', 'ชื่อ-สกุล', 'ชื่อ', 'name', 'full name'],
  email:    ['อีเมล login', 'อีเมล', 'email', 'login email'],
  position: ['ตำแหน่งที่ปฏิบัติงาน', 'ตำแหน่ง', 'position'],
  role:     ['ชุดสิทธิ์', 'role'],
};
const norm = (s) => String(s ?? '').replace(/^﻿/, '').toLowerCase().replace(/\s+/g, ' ').trim();
const s = (v) => String(v ?? '').trim();

/** แยก CSV ตามมาตรฐาน (รองรับ "…" ข้ามบรรทัด/ลูกน้ำในช่อง · คั่นด้วย , หรือ tab) */
export function parseCsvRows(text) {
  const src = String(text ?? '').replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] || '';
  const sep = firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => s(x) !== ''));
}

/** ตารางนี้หน้าตาเป็นไฟล์บัญชีผู้ใช้ไหม (หัวต้องมีรหัสพนักงาน + อีเมล + ชุดสิทธิ์) */
export function isUserImportSheet(rows) {
  return (rows || []).slice(0, 5).some(r => {
    const h = (r || []).map(norm);
    return ['empCode', 'email', 'role'].every(k => ALIASES[k].some(a => h.includes(norm(a))));
  });
}

/** CSV → แถว `{ rowNo, empCode, name, email, position, role }` · หัวไม่ครบ = `{ error }` */
export function readUserImport(text) {
  const rows = parseCsvRows(text);
  const hi = rows.findIndex(r => isUserImportSheet([r]));
  if (hi < 0) return { error: `ไม่พบหัวคอลัมน์ที่ต้องมี: ${['รหัสพนักงาน', 'อีเมล login', 'ชุดสิทธิ์'].join(' · ')}`, rows: [] };
  const head = rows[hi].map(norm);
  const col = {};
  for (const [k, al] of Object.entries(ALIASES)) col[k] = head.findIndex(h => al.some(a => norm(a) === h));
  const get = (r, k) => (col[k] >= 0 ? s(r[col[k]]) : '');
  return {
    error: null,
    rows: rows.slice(hi + 1).map((r, i) => ({
      rowNo: hi + i + 2,   // เลขแถวตามที่คนเห็นใน Excel (หัว = แถว hi+1)
      empCode: get(r, 'empCode'), name: get(r, 'name'), email: get(r, 'email').toLowerCase(),
      position: get(r, 'position'), role: get(r, 'role').toLowerCase(),
    })),
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+$/;
const plantOfNode = (nodeId, nodes) => upperPath(nodeId, nodes || []).find(n => n.kind === 'plant' || n.kind === 'company') || null;

/**
 * ตัดสินทีละแถวว่า สร้างใหม่ / แก้ / ไม่เปลี่ยน / ผิด (ไม่เขียนอะไร)
 * @param rows แถวจาก `readUserImport`
 * @param ctx {
 *   employees: [{ id, employee_id_code, name, team, line_id, section, position, org_node_id }]   (เฉพาะที่ active)
 *   users: [{ id, email, role, position, employee_id, team, line_id, section, org_node_id }]       (บัญชีที่มีอยู่)
 *   roles: Set|string[]  ชุดสิทธิ์ที่ใช้ได้ · positionKeyOf(v) → key|'' · positionKeys: Set ของ key ที่มีจริง
 *   nodes: org_nodes ที่เห็น · allowedPlants: Set ของโรงงานที่ผู้นำเข้าดูแล (null = ไม่เช็ค · ระบบเดิม)
 * }
 * @returns [{ ...row, action:'create'|'update'|'same'|'error', reason, emp, user, plant, patch }]
 */
export function planUserImport(rows, ctx = {}) {
  const roles = new Set(ctx.roles || []);
  const empByCode = new Map((ctx.employees || []).map(e => [s(e.employee_id_code).toLowerCase(), e]));
  const userByEmail = new Map((ctx.users || []).filter(u => u.email).map(u => [s(u.email).toLowerCase(), u]));
  const userByEmp = new Map((ctx.users || []).filter(u => u.employee_id).map(u => [s(u.employee_id), u]));
  const seenEmail = new Map(); const seenCode = new Map();
  for (const r of rows || []) {
    if (r.email) seenEmail.set(r.email, (seenEmail.get(r.email) || 0) + 1);
    if (r.empCode) seenCode.set(r.empCode.toLowerCase(), (seenCode.get(r.empCode.toLowerCase()) || 0) + 1);
  }
  return (rows || []).map((r) => {
    const out = { ...r, action: 'error', reason: '', emp: null, user: null, plant: null, patch: null };
    const err = (reason) => ({ ...out, reason });
    if (!r.empCode) return err('ไม่มีรหัสพนักงาน');
    if (!r.email) return err('ไม่มีอีเมล login');
    if (!EMAIL_RE.test(r.email)) return err(`อีเมล "${r.email}" รูปแบบไม่ถูก`);
    if (seenEmail.get(r.email) > 1) return err('อีเมลนี้ซ้ำในไฟล์');
    if (seenCode.get(r.empCode.toLowerCase()) > 1) return err('รหัสพนักงานนี้ซ้ำในไฟล์');
    if (!r.role) return err('ไม่มีชุดสิทธิ์');
    if (r.role === 'admin') return err('ชุดสิทธิ์ admin ตั้งผ่านไฟล์ไม่ได้ — ผู้ดูแลระบบตั้งให้ทีละคน');
    if (!roles.has(r.role)) return err(`ไม่รู้จักชุดสิทธิ์ "${r.role}" — ดูรหัสในไฟล์ต้นแบบ`);

    const emp = empByCode.get(r.empCode.toLowerCase());
    if (!emp) return err(`รหัส ${r.empCode} ไม่มีในทะเบียนพนักงาน (ที่ยังทำงานอยู่) — เพิ่มที่ทะเบียนพนักงานก่อน`);
    out.emp = emp;
    if (!emp.org_node_id) return err('พนักงานยังไม่มีสังกัดในผังองค์กร — ตั้งที่ทะเบียนพนักงานก่อน');
    const plant = plantOfNode(emp.org_node_id, ctx.nodes);
    out.plant = plant;
    if (ctx.allowedPlants) {
      if (!plant) return err('หาโรงงานของสังกัดพนักงานไม่เจอ');
      if (!ctx.allowedPlants.has(s(plant.id))) return err(`พนักงานสังกัด ${plant.name || plant.code} — ไม่ใช่โรงงานที่คุณดูแล`);
    }

    let position = '';
    if (r.position) {
      const k = ctx.positionKeyOf ? ctx.positionKeyOf(r.position) : r.position;
      if (ctx.positionKeys && !ctx.positionKeys.has(k)) return err(`ไม่รู้จักตำแหน่ง "${r.position}" — ใช้ชื่อตามทะเบียนตำแหน่ง`);
      position = k;
    }
    if (r.role === 'leader' && (!emp.line_id || !emp.team)) return err('ชุดสิทธิ์ leader ต้องมีไลน์ + ทีมกะในทะเบียนพนักงาน');
    if (r.role === 'supervisor' && !emp.section) return err('ชุดสิทธิ์ supervisor ต้องมีส่วนงานในทะเบียนพนักงาน');

    const byEmail = userByEmail.get(r.email);
    const byEmp = userByEmp.get(s(emp.id));
    if (byEmp && (!byEmail || byEmp.id !== byEmail.id)) return err(`พนักงานคนนี้มีบัญชีอยู่แล้ว (${byEmp.email || 'อีกบัญชี'})`);
    if (byEmail) {
      out.user = byEmail;
      if (byEmail.role === 'admin') return err('บัญชีนี้เป็น admin — แก้ผ่านไฟล์ไม่ได้');
      if (byEmail.employee_id && s(byEmail.employee_id) !== s(emp.id)) return err('อีเมลนี้ผูกกับพนักงานคนอื่นอยู่แล้ว');
      const patch = {};
      if (byEmail.role !== r.role) patch.role = r.role;
      if (position && byEmail.position !== position) patch.position = position;
      if (s(byEmail.employee_id) !== s(emp.id)) { patch.employee_id = emp.id; patch.account_kind = 'person'; }
      return Object.keys(patch).length
        ? { ...out, action: 'update', patch }
        : { ...out, action: 'same' };
    }
    return { ...out, action: 'create', patch: { position: position || emp.position || null } };
  });
}

/** สรุปจำนวนต่อผล */
export const planSummary = (plan) => (plan || []).reduce((a, p) => { a[p.action] = (a[p.action] || 0) + 1; return a; },
  { create: 0, update: 0, same: 0, error: 0 });

/* รหัสผ่านสุ่ม — ตัดตัวที่อ่านสับสน (0/O · 1/l/I) · `rand(n)` คืน 0..n-1 (ส่งเข้ามาเพื่อเทส · จริงใช้ crypto) */
const PW_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
export function genPassword(rand, len = 10) {
  let out = '';
  for (let i = 0; i < len; i++) out += PW_CHARS[rand(PW_CHARS.length)];
  return out;
}
export const cryptoRand = (n) => {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0] % n;
};
