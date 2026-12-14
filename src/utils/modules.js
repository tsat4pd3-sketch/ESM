/* ══ 🧩 โมดูลต่อไซต์ (ระบบกรุ๊ปบน INET · ขั้น E3 · 2026-12-15) — ทะเบียนโมดูล "แหล่งเดียว" ══
   ไซต์ (บริษัท/โรงงาน) ปิดโมดูลที่ไม่ใช้ได้ · เปิดจริง = super user ให้สิทธิ์ใช้ (licensed) **และ** admin ไซต์เปิดไว้ (enabled)
   · โมดูลที่ปิด: เมนู/ลิงก์หาย · เข้าทาง URL = จอ "โมดูลนี้ปิดอยู่" · ปุ่ม/คีย์สิทธิ์ของโมดูลตอบ false (ฝั่งฐาน has_perm ด้วย)
   · หน้าที่ไม่อยู่ในทะเบียนนี้ = แกนระบบ เปิดเสมอ (Dashboard · เช็คชื่อ · Daily Report · ผู้ใช้/สิทธิ์ · ผัง · /group-admin …)
   · ข้อมูลเก่าไม่ลบ — เปิดกลับมาเห็นครบ
   🔴 ทะเบียนนี้ต้องตรงกับ `grp.modules` ใน inet/migrations/group/20261216a_grp_site_modules_main.sql ตัวต่อตัว (ด่าน modules.test.mjs)
   🔴 ระบบเดิม (Render · `IS_GROUP` false) = ไม่มีใครเรียก setModulesOff ⇒ moduleOn/permModuleOn คืน true เสมอ = พฤติกรรมเดิมเป๊ะ
   · perms = "ส่วนหน้าของคีย์สิทธิ์" (ก่อน `:` ตัวแรก) แบบตรงตัว — `qa` จับ `qa:manage` ไม่จับ `qa_x:…`
   📄 docs/GROUP-ADMIN-DESIGN.md §3 · docs/modules/group-platform.md §ขั้น E */

/** @type {ReadonlyArray<{key:string,label:string,pages:string[],perms:string[]}>} */
export const MODULES = Object.freeze([
  { key: 'maintenance', label: 'ซ่อมบำรุง (MO · PM · วิเคราะห์ · ทะเบียนอุปกรณ์)',
    pages: ['/mtn-repair', '/pm', '/mtn-analysis', '/mtn-layout', '/equipment'],
    perms: ['mtn_repair', 'pm', 'pm_coord', 'am', 'fixture_shim', 'fixture_point'] },
  { key: 'tpm', label: 'TPM', pages: ['/tpm'], perms: ['tpm'] },
  { key: 'energy', label: 'พลังงาน', pages: ['/energy', '/activity-energy'], perms: ['energy'] },
  { key: 'quality', label: 'คุณภาพ (QA · CQI-15)', pages: ['/qa', '/qa-setup', '/event-log'], perms: ['event_log'] },
  // ↑ คีย์ `qa:*` ไม่ผูกโมดูล — `qa:bin_decide`/`qa:dt_release` ใช้ในใบปัญหา/Daily Report (แกนระบบ) ปิดตามไม่ได้
  { key: 'pe_docs', label: 'เอกสาร PE (PFC · PFMEA · Control Plan)', pages: ['/pe-docs'], perms: ['pe'] },
  { key: 'npi', label: 'พาร์ทใหม่ NPI / New Model', pages: ['/npi', '/nm-board'], perms: ['npi'] },
  { key: 'rfq', label: 'ขอราคา RFQ (การตลาด)', pages: ['/rfq'], perms: ['rfq'] },
  { key: 'store', label: 'สโตร์ (วัตถุดิบ · ระหว่างผลิต · จัดซื้อ · การใช้)',
    pages: ['/store-dashboard', '/store-raw', '/store-semi', '/store-purchase', '/store-edp', '/store-usage'], perms: ['su'] },
  { key: 'logistic', label: 'โลจิสติกส์ (สต๊อกหน้าไลน์ · ขนส่ง · ความต้องการลูกค้า · แร็ค)',
    pages: ['/line-stock', '/transport', '/store-monitor', '/planner-sales', '/logistic-strategy', '/customer-demand', '/rack-center'],
    perms: ['line_stock', 'transport', 'rack_center', 'demand', 'shipping', 'delivery_point', 'wip_request', 'plating'] },
  { key: 'activities', label: 'กิจกรรม (100% · 5ส · SMART · KYT · Kaizen · QCC · Lean · CFO · CFP)',
    pages: ['/activity-100p', '/activity-5s', '/activity-smart', '/activity-kyt', '/activity-kaizen', '/activity-qcc', '/activity-lean', '/activity-cfo', '/activity-cfp', '/vsm'],
    perms: ['act_100p', 'act_5s', 'act_smf', 'act_kyt', 'act_kaizen', 'act_qcc', 'act_cfo', 'vsm'] },
  { key: 'workflow', label: 'e-Workflow · WI Builder', pages: ['/workflows', '/workflow-designer', '/wi-builder'], perms: ['wf', 'wi'] },
  { key: 'skills', label: 'ทักษะ · OJT · Workforce Insight', pages: ['/ojt-training', '/skills-report', '/workforce-insight'], perms: ['ojt'] },
  { key: 'executive', label: 'ผู้บริหาร & เดโม (Flow Tower · ESM Overview · Adoption · ดูงานต่างประเทศ)',
    pages: ['/flow-tower', '/esm-overview', '/adoption-outlook', '/overseas-travel'], perms: ['esm_overview'] },
]);

const PAGE_TO_MODULE = new Map(MODULES.flatMap((m) => m.pages.map((p) => [p, m.key])));
const PERM_TO_MODULE = new Map(MODULES.flatMap((m) => m.perms.map((p) => [p, m.key])));

const cleanPath = (path) => String(path || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';

/** โมดูลของหน้า (ตัด query/hash) · ไม่อยู่ในทะเบียน = null (แกนระบบ) */
export function moduleKeyOfPath(path) {
  return PAGE_TO_MODULE.get(cleanPath(path)) || null;
}

/** โมดูลของคีย์สิทธิ์: `page:/x` → หน้า · ที่เหลือ → ส่วนหน้าก่อน `:` ตัวแรก */
export function moduleKeyOfPerm(key) {
  const k = String(key || '');
  if (k.startsWith('page:')) return moduleKeyOfPath(k.slice(5));
  return PERM_TO_MODULE.get(k.split(':')[0]) || null;
}

let offSet = new Set();   // โมดูลที่ปิดของไซต์บัตรนี้ (ตั้งตอน loadPermissions ใน IS_GROUP เท่านั้น)

/** ตั้งชุดโมดูลที่ปิด (จาก RPC grp_my_modules) · ไม่ใช่ array = ไม่แตะของเดิม (อ่านไม่ได้ ≠ เปิดทุกอย่างกลางคัน) */
export function setModulesOff(keys) {
  if (!Array.isArray(keys)) return;
  offSet = new Set(keys.filter((k) => typeof k === 'string'));
}

export const moduleOn = (path) => { const m = moduleKeyOfPath(path); return !m || !offSet.has(m); };
export const permModuleOn = (key) => { const m = moduleKeyOfPerm(key); return !m || !offSet.has(m); };
export const moduleInfo = (key) => MODULES.find((m) => m.key === key) || null;
