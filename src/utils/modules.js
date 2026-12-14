/* ══ 🧩 โมดูลต่อไซต์ (ระบบกรุ๊ปบน INET · ขั้น E3 · 2026-12-15) — ทะเบียนโมดูล "แหล่งเดียว" ══
   ไซต์ (บริษัท/โรงงาน) ปิดโมดูลที่ไม่ใช้ได้ · เปิดจริง = super user ให้สิทธิ์ใช้ (licensed) **และ** admin ไซต์เปิดไว้ (enabled)
   · โมดูลที่ปิด: เมนู/ลิงก์หาย · เข้าทาง URL = จอ "โมดูลนี้ปิดอยู่" · ปุ่ม/คีย์สิทธิ์ของโมดูลตอบ false (ฝั่งฐาน has_perm ด้วย)
   · หน้าที่ไม่อยู่ในทะเบียนนี้ = แกนระบบ เปิดเสมอ (Dashboard · เช็คชื่อ · Daily Report · ผู้ใช้/สิทธิ์ · ผัง · /group-admin …)
   · ข้อมูลเก่าไม่ลบ — เปิดกลับมาเห็นครบ
   🔴 ทะเบียนนี้ต้องตรงกับ `grp.modules` ใน inet/migrations/group/20261216a_grp_site_modules_main.sql ตัวต่อตัว (ด่าน modules.test.mjs)
   🔴 ระบบเดิม (Render · `IS_GROUP` false) = ไม่มีใครเรียก setModulesOff ⇒ moduleOn/permModuleOn คืน true เสมอ = พฤติกรรมเดิมเป๊ะ
   · perms = "ส่วนหน้าของคีย์สิทธิ์" (ก่อน `:` ตัวแรก) แบบตรงตัว — `qa` จับ `qa:manage` ไม่จับ `qa_x:…`
   📄 docs/GROUP-ADMIN-DESIGN.md §3 · docs/modules/group-platform.md §ขั้น E */

/* จัดกลุ่มตาม business flow (user 16/12 "รายชื่อเยอะไป ต้องกรุ๊ปให้ได้ตาม business flow" · เลือกแบบ 7 กลุ่ม)
   flow หลัก: วางแผน·ผลิต (แกน เปิดเสมอ) → ① จัดหา & สโตร์ → ② จัดส่ง & ลูกค้า · ③ คุณภาพ & วิศวกรรม · ④ ซ่อมบำรุง & TPM
   สนับสนุน: ⑤ พัฒนาพาร์ทใหม่ · ⑥ ปรับปรุง & คน · ⑦ ผู้บริหาร & เดโม
   🔴 ห้ามผูกโมดูล: e-Workflow/WI (`wf`/`wi` — ใบอนุมัติ 4M วิ่งบน engine นี้) · `qa:*` (qa:bin_decide/dt_release ใช้ในใบปัญหา/Daily Report) */
/** @type {ReadonlyArray<{key:string,label:string,pages:string[],perms:string[]}>} */
export const MODULES = Object.freeze([
  { key: 'supply', label: 'จัดหา & สโตร์ (วัตถุดิบ · ระหว่างผลิต · จัดซื้อ · สต๊อกหน้าไลน์ · แร็ค · ชุบนอก)',
    pages: ['/store-dashboard', '/store-raw', '/store-semi', '/store-purchase', '/store-edp', '/store-usage', '/line-stock', '/store-monitor', '/rack-center'],
    perms: ['su', 'line_stock', 'rack_center', 'delivery_point', 'wip_request', 'plating'] },
  { key: 'delivery', label: 'จัดส่ง & ลูกค้า (ขนส่ง · Planner & Sales · ความต้องการลูกค้า · กลยุทธ์โลจิสติกส์)',
    pages: ['/transport', '/planner-sales', '/logistic-strategy', '/customer-demand'],
    perms: ['transport', 'demand', 'shipping'] },
  { key: 'quality', label: 'คุณภาพ & วิศวกรรม (QA · CQI-15 · PFC/PFMEA/Control Plan)',
    pages: ['/qa', '/qa-setup', '/event-log', '/pe-docs'],
    perms: ['event_log', 'pe'] },
  { key: 'maintenance', label: 'ซ่อมบำรุง & TPM (MO · PM · วิเคราะห์ · ทะเบียนอุปกรณ์ · TPM)',
    pages: ['/mtn-repair', '/pm', '/mtn-analysis', '/mtn-layout', '/equipment', '/tpm'],
    perms: ['mtn_repair', 'pm', 'pm_coord', 'am', 'fixture_shim', 'fixture_point', 'tpm'] },
  { key: 'npi', label: 'พัฒนาพาร์ทใหม่ (NPI · New Model · RFQ)',
    pages: ['/npi', '/nm-board', '/rfq'],
    perms: ['npi', 'rfq'] },
  { key: 'improve', label: 'ปรับปรุง & คน (กิจกรรม 100P · 5ส · SMART · KYT · Kaizen · QCC · Lean · CFO · CFP · พลังงาน · OJT · ทักษะ)',
    pages: ['/activity-100p', '/activity-5s', '/activity-smart', '/activity-kyt', '/activity-kaizen', '/activity-qcc', '/activity-lean', '/activity-cfo', '/activity-cfp',
      '/activity-energy', '/energy', '/vsm', '/ojt-training', '/skills-report', '/workforce-insight'],
    perms: ['act_100p', 'act_5s', 'act_smf', 'act_kyt', 'act_kaizen', 'act_qcc', 'act_cfo', 'vsm', 'energy', 'ojt'] },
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
