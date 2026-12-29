/**
 * Role-permission helpers — shared across App.jsx (route/nav gating) and any
 * page that needs a role-gated action (e.g. "edit master data").
 * Backed by the `role_permissions` table (role, permission_key, allowed),
 * manageable from the ตั้งค่าโปรแกรม,ฐานข้อมูล > จัดการสิทธิ์ page.
 *
 * ⚠️ 'admin' always has access to everything, regardless of what's stored —
 * this is a hardcoded safety net so an admin can never lock themselves out
 * of the permissions page (or any other page) via a misconfigured table.
 */
import { supabase } from '../supabaseClient';
import { inEdition } from '../appEdition';
import { IS_GROUP } from '../appPlatform';
import { RP_CONFLICT_GROUP } from './sitePerms.js';
import { SAFETY_PATH, SAFETY_TABS } from './activityPages.js';
import { moduleOn, permModuleOn, setModulesOff } from './modules.js';
import { NO_APPOINT, appointedFor } from './appointments.js';

/** คีย์ upsert ของ role_permissions — ระบบกรุ๊ป (INET) มีชั้นไซต์ (ขั้น E2) ⇒ unique คนละชุด
 *  🔴 ทุกจุดที่ upsert role_permissions ต้องใช้ค่านี้ (ไม่งั้นบน INET = 42P10 ไม่เขียนเลยทั้งก้อน) */
export const RP_CONFLICT = IS_GROUP ? RP_CONFLICT_GROUP : 'role,permission_key';

let cache = null; // Map<`${role}:${permission_key}`, boolean>
let loadingPromise = null;

// แอดมินหน่วยงาน (department admin) — flag ต่อ user ซ้อนบน role เดิม (2026-08-03)
//   ตั้งจาก App.jsx ตอน fetchProfile (เหมือน setDrActorName) → hasPermission อ่าน bucket 'dept_admin' เพิ่ม
//   เก็บเป็น module-level กัน thread ผ่าน can() หลายร้อยจุด · ปรับสิทธิ์ bucket ที่ /permissions
let _deptAdmin = false;
export function setDeptAdmin(v) { _deptAdmin = !!v; }

/* 🖥️ บัญชีกลาง (`profiles.account_kind = 'shared'` — จอ TV / บัญชีประจำเครื่อง-กะ เช่น `maintenance`)
   **ห้ามลบอะไรทั้งนั้น** (2026-10-13 · คำสั่ง user + คำขอหน้างานทีม MTN "ไม่กดลบกันมั่ว")
   เหตุผล: บัญชีกลางไม่มีเจ้าของเป็นคน ⇒ ลบแล้ว**สอบกลับไม่ได้ว่าใครกด** (audit เขียนได้แค่ชื่อบัญชี)
   ส่วนช่างที่เป็นบัญชีของคน (`account_kind='person'`) สิทธิ์เดิมไม่เปลี่ยน
   🔴 เก็บเป็น module-level เหมือน `_deptAdmin` — เพื่อให้ `canDelete()` ทุกจุดที่เรียกอยู่แล้ว
      ถูกคุมทันทีโดยไม่ต้องไล่เติมพารามิเตอร์รายจุด (เติมมือ = ลืมจุดไหนก็หลุดเงียบ)
   ⚠️ ฝั่ง DB: `has_perm()` ของ **Main** ปฏิเสธคีย์ `%:delete` ของบัญชีกลางด้วย
      (migration `20261013_has_perm_shared_no_delete_main.sql`) — แต่ **ฝั่ง DR วิ่งด้วย `anon`
      ไม่มีด่าน DB** (known gap) ⇒ ใบ MO/ตาราง DR พึ่งด่านฝั่งจอตัวนี้เป็นหลัก */
let _sharedAccount = false;
export function setSharedAccount(v) { _sharedAccount = !!v; }
export function isSharedAccount() { return _sharedAccount; }

/* 🔧 เป็นหัวหน้า/วิศวกรของหน่วยช่างไหม — ใช้กับคีย์ `ai:assist_mtn` เท่านั้น (21/12)
   ตำแหน่ง = `profiles.position` (ที่ปฏิบัติงานจริง ไม่ใช่ตำแหน่ง HR) · ว่าง = ไม่ได้ (ธุรการ/ช่างที่เป็นแอดมินหน่วยงานไม่ได้)
   regex + ลิสต์ตำแหน่งต้องตรงกับ `can_ai_assist()` ฝั่ง Main (migration 20261221_ai_assist_mtn_heads_position_main.sql · มีเทส) */
const MTN_HOME = /(mtn|maint|ซ่อม)/i;
const MTN_HEAD_POS = ['engineer', 'line_leader', 'dept_head', 'section_head', 'manager'];
let _mtnHome = false;
export function setHomeSection(section, position) {
  _mtnHome = MTN_HOME.test(String(section ?? '')) && MTN_HEAD_POS.includes(position);
}

/* 👥 สิทธิ์กิจกรรมจากการแต่งตั้งประจำปี (26/12) — โหลดคู่กับ loadPermissions · กติกา `appointments.js`
   อ่านไม่ได้/ฐานยังไม่มีฟังก์ชัน = ไม่มีใครได้สิทธิ์เพิ่ม (สิทธิ์ตามตำแหน่งงานเหมือนเดิม จอไม่พัง)
   โหมดจำลองบทบาท (ViewAs) = ปิด (ไม่งั้นการแต่งตั้งของแอดมินเองปนเข้าไป) */
let _appoint = NO_APPOINT;
let _appointOff = false;
export function setAppointmentsOff(v) { _appointOff = !!v; }
export async function loadAppointments() {
  try {
    const { data, error } = await supabase.rpc('act_my_access');
    if (!error) _appoint = data?.acts ? data : NO_APPOINT;
  } catch { /* เน็ตหลุด — คงของเดิม */ }
  return _appoint;
}
export function clearAppointments() { _appoint = NO_APPOINT; }
const appoint = () => (_appointOff ? NO_APPOINT : _appoint);
const NOT_APPOINTED = { committee: false, lead: [], auditor: false };   // ตัวเดิมเสมอ — ใช้เป็น deps ของ hook ได้
/** การแต่งตั้งของฉันในกิจกรรมนี้ → { committee, lead: [ทีม/โครงการที่เป็นหัวหน้า], auditor } */
export function myAppointment(code) { return appoint().acts?.[code] || NOT_APPOINTED; }
/** รหัสพนักงานของฉัน (จากฐาน) — ใช้ดูว่าเป็นผู้รับผิดชอบข้อในแผนไหม · ไม่ได้ผูกพนักงาน = '' */
export function myEmployeeCode() { return String(appoint().code || '').trim().toUpperCase(); }
/** ทีม KYT ที่ฉันเป็นหัวหน้า (id ของ act04_group) */
export function myKytGroups() { return appoint().kyt_lead || NO_APPOINT.kyt_lead; }
/** ของที่ใช้ร่วมทุกกิจกรรม (กลยุทธ์ · แผนงาน act_task · ทีม act_team) = ตำแหน่งงานที่ถือ act_5s:manage หรือคณะกรรมการของกิจกรรมนั้น
    🔴 ห้ามใช้ canSeeded('act_5s','manage') กับกิจกรรมอื่น — คณะกรรมการ 5S จะเห็นปุ่มของกิจกรรมอื่นที่ฐานไม่ให้เขียน */
export function canActShared(code, role) {
  return (permModuleOn('act_5s:manage') && roleHas('act_5s:manage', role)) || myAppointment(code).committee;
}

export async function loadPermissions(forceRefresh = false) {
  if (cache && !forceRefresh) return cache;
  if (loadingPromise && !forceRefresh) return loadingPromise;
  loadingPromise = (async () => {
    /* 🏛️ ระบบกรุ๊ป (INET · ขั้น E2): สิทธิ์มี 2 ชั้น (แม่แบบกรุ๊ป → ไซต์ทับรายคีย์) ⇒ ขอชุดที่ฐานตัดสินแล้วสำหรับไซต์ของบัตรนี้
       (ตัวเดียวกับที่ has_perm ใช้ · จอไม่ต้องรู้เรื่องไซต์ · can()/hasPermission อ่าน Map เดิม)
       อ่านไม่ได้ = คืน cache เดิม เหมือนทางเดิม (ห้ามเขียนทับด้วย Map ว่าง) */
    if (IS_GROUP) {
      // 🧩 ขั้น E3: โมดูลที่ไซต์นี้ปิด (อ่านไม่ได้ = คงชุดเดิม · ฝั่งฐาน has_perm ยังกันอยู่)
      const mods = await supabase.rpc('grp_my_modules');
      if (!mods.error) setModulesOff(mods.data?.off);
      const { data, error } = await supabase.rpc('grp_my_permissions');
      const list = data?.rows;
      if (error || !Array.isArray(list) || list.length === 0) return cache || new Map();
      cache = new Map(list.map(r => [`${r.role}:${r.permission_key}`, r.allowed === true]));
      return cache;
    }
    // ⚠️ ต้องดึงแบบแบ่งหน้า (.range) — Supabase ตัดผลลัพธ์ที่ 1000 แถวโดย default
    // ตารางโต >1000 แถวแล้ว (1,135 แถว ณ 2026-08-03) → แถวที่ seed ทีหลัง (เช่น bucket dept_admin)
    // หายเงียบจาก cache = สิทธิ์ที่ตั้งใน DB ถูกต้องแต่ปุ่ม/เมนูไม่โผล่ (fail-closed) — บั๊กจริงที่เจอ
    const PAGE = 1000;
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      // ⚠️⚠️ ต้อง .order() ให้ครบคีย์ที่ unique เสมอเมื่อใช้ .range() แบ่งหน้า
      // PostgreSQL ไม่รับประกันลำดับแถวถ้าไม่สั่ง ORDER BY → พอมีคนกดแก้สิทธิ์ที่ /permissions
      // (UPDATE ทำให้แถวขยับตำแหน่งใน heap) ลำดับของหน้า 1 กับหน้า 2 จะไม่ต่อกัน
      // → **บางแถวไม่โผล่ในหน้าไหนเลย** = สิทธิ์มีอยู่ใน DB แต่ปุ่ม/เมนูไม่ขึ้น แบบสุ่มคนสุ่มรอบ
      // (เคสจริง 2026-08-19: planner_store มี line_stock:manage_rounds แต่ปุ่ม "+ เพิ่มรอบจัดส่ง" หาย)
      const { data, error } = await supabase.from('role_permissions')
        .select('role, permission_key, allowed')
        .order('role').order('permission_key')
        .range(from, from + PAGE - 1);
      // ⚠️ ห้ามเขียนทับ cache ด้วยผลลัพธ์ว่าง/บางส่วนตอน fetch ล้ม (network/RLS สะดุด) —
      // ถ้าหน้าไหนล้ม ให้คืน cache เดิมทั้งก้อน (Map ที่ขาดแถว = non-admin โดนล็อกเมนูค้างถาวร)
      if (error || !data) return cache || new Map();
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    if (rows.length === 0) return cache || new Map();
    cache = new Map(rows.map(r => [`${r.role}:${r.permission_key}`, r.allowed]));
    return cache;
  })().then(m => { loadingPromise = null; return m; })
    .catch(() => {
      // เผื่อ promise reject จริง — คืน cache เดิม ไม่ค้าง loadingPromise ที่ reject
      loadingPromise = null;
      return cache || new Map();
    });
  return loadingPromise;
}

/** ใช้แบบ sync หลังเรียก loadPermissions() แล้วครั้งหนึ่ง (เช่นตอน bootstrap ของ App) */
export function hasPermission(permissionKey, role) {
  /* 🧩 โมดูลที่ไซต์ปิด (ระบบกรุ๊ป · E3) — อยู่ก่อน admin bypass โดยตั้งใจ (ไม่มีใครข้าม · ตรงกับ has_perm ฝั่งฐาน)
     ระบบเดิม (ไม่ใช่ IS_GROUP) ไม่มีใครตั้งชุดปิด ⇒ คืน true เสมอ = พฤติกรรมเดิม · 📄 src/utils/modules.js */
  if (!permModuleOn(permissionKey)) return false;
  return roleHas(permissionKey, role) || appointedFor(appoint(), permissionKey);
}
/** มีข้อใดข้อหนึ่งในชุด (`perm` ของแท็บเป็นข้อความเดียวหรือเป็นชุดก็ได้) */
export const hasAnyPermission = (keys, role) => [].concat(keys).some(k => hasPermission(k, role));
/** สิทธิ์ตามตำแหน่งงานล้วน (ไม่นับการแต่งตั้ง) — คู่กับ has_role_perm ฝั่งฐาน */
export function roleHas(permissionKey, role) {
  if (role === 'admin') return true;
  if (!cache) return false; // ยังไม่โหลด → ปิดกั้นไว้ก่อน (fail closed)
  if (cache.get(`${role}:${permissionKey}`) === true) return true;
  // แอดมินหน่วยงาน — ได้สิทธิ์เพิ่มตาม bucket 'dept_admin' (คุมที่ /permissions)
  // bucket ให้ได้เฉพาะ "action" เท่านั้น — ห้ามปลดล็อกหน้า (page:*) เด็ดขาด แม้ข้อมูล seed จะหลุดมา
  // (migration หน้าใหม่ที่ seed ด้วย enum_range จะแจก page:* ให้ทุก role ในอีนัมรวม dept_admin ด้วย
  //  → บังคับกฎในโค้ดที่นี่ ไม่พึ่งความถูกต้องของ seed อย่างเดียว · QC audit 2026-08-03)
  if (_deptAdmin && !permissionKey.startsWith('page:') && cache.get(`dept_admin:${permissionKey}`) === true) return true;
  return false;
}

export function canAccessPage(path, role) {
  /* 🏷️ ด่านที่ 0 — "เว็บรุ่นนี้มีหน้านี้ไหม" (2026-10-29 · แยก frontend ของ New Model)
     🔴 **อยู่ก่อน admin bypass โดยตั้งใจ** — edition ตอบคนละคำถามกับสิทธิ์:
        สิทธิ์ = "คนนี้เข้าได้ไหม" (admin ข้ามได้) · edition = "เว็บนี้มีหน้านี้ไหม" (ไม่มีใครข้ามได้)
        ถ้าให้ admin ข้าม = เว็บ New Model เปิดจอของระบบแมสได้ = หมดเหตุผลที่แยกเว็บ
     รุ่นเต็ม (ทุก build ยกเว้น NM) `inEdition` คืนจริงเสมอ ⇒ พฤติกรรมเดิมเป๊ะ
     📄 `src/appEdition.js` */
  if (!inEdition(path)) return false;
  // 🧩 ด่านที่ 0.5 — ไซต์นี้ปิดโมดูลของหน้านี้ไหม (ระบบกรุ๊ป · E3 · ไม่มีใครข้าม เหมือน edition)
  if (!moduleOn(path)) return false;
  // ⚠️ ตัด query/hash ออกก่อนเสมอ — สิทธิ์ผูกกับ "หน้า" ไม่ใช่แท็บ
  //    ผู้เรียกที่ส่ง deep-link มา (`/qa?tab=ncr`, `/pm?tab=check`) เดิมจะได้ `page:/qa?tab=ncr`
  //    ซึ่งไม่มีวันตรงกับคีย์ใดเลย → คืน false เงียบๆ = ปุ่ม/ลิงก์หายไปทั้งที่ผู้ใช้มีสิทธิ์จริง
  //    (เจอตอนต่อ deep-link ให้กระดิ่งแจ้งเตือน — audit 2026-09-02)
  path = String(path || '').split(/[?#]/)[0];
  // Daily Checker = ศูนย์รวมแท็บ (PM Daily / LPA / ...) — เข้าได้ถ้ามีสิทธิ์แท็บใดแท็บหนึ่ง
  // (piggyback สิทธิ์เดิม ไม่ต้อง seed page:/daily-checker · แท็บใน DailyChecker.jsx โผล่ตามสิทธิ์ย่อย)
  if (path === '/daily-checker') {
    return hasPermission('page:/daily-checker', role)
        || hasPermission('page:/daily-pm', role)
        || hasPermission('page:/pm-check', role)   // แท็บ "บันทึกผลตรวจ AM" (19/11)
        || hasPermission('page:/pokayoke', role)
        || hasPermission('page:/lpa', role)
        || hasPermission('page:/bbs', role);
  }
  // 🗓️ Planning (03/12 · user ย้าย Forecast/Kanban/Monitoring จาก Planner & Sales เข้ามา) — เข้าได้ถ้ามีสิทธิ์หน้าเดิมหน้าใดหน้าหนึ่ง
  //    แท็บโผล่ตาม `perm` รายแท็บใน PRODUCTION_PLAN_TABS (navSubTabs.js) · ไม่ต้อง seed คีย์ใหม่
  // 🧰 Lean (10/12) รับเมนูย่อย VSM (ย้ายมาจาก /vsm) — คนที่มีแค่ `page:/vsm` ยังเข้าได้ (เห็นเฉพาะแท็บ VSM · LEAN_TABS.perm)
  if (path === '/activity-lean') {
    return hasPermission('page:/activity-lean', role) || hasPermission('page:/vsm', role);
  }
  // 🦺 Safety (26/12) มีกิจกรรมย่อยในหน้าเดียว — มีสิทธิ์กิจกรรมย่อยอันใดอันหนึ่งก็เข้าได้ (เห็นเฉพาะเมนูที่มีสิทธิ์ · SAFETY_TABS.perm)
  if (path === SAFETY_PATH) return SAFETY_TABS.some(t => hasPermission(t.perm, role));
  if (path === '/production-plan') {
    return hasAnyPermission(['page:/production-plan', 'page:/planner-sales', 'page:/monitoring'], role);   // monitoring = แท็บบอร์ดแผน-สต๊อก (27/12)
  }
  // ศูนย์ PM = ศูนย์รวมแท็บงานซ่อมบำรุงตามแผน (ตรวจ/แผน/ล่วงหน้า/ประสานงาน/ตั้งค่า)
  // piggyback สิทธิ์หน้าเดิมทั้ง 5 — ไม่ต้อง seed page:/pm · แท็บใน PmHub.jsx โผล่ตามสิทธิ์ย่อย
  if (path === '/pm') {
    return hasPermission('page:/pm', role)
        || hasPermission('page:/pm-check', role)
        || hasPermission('page:/pm-schedule', role)
        || hasPermission('page:/pm-forecast', role)
        || hasPermission('page:/pm-coordination', role)
        || hasPermission('page:/pm-setup', role);
  }
  /* 🏛️ OBEYA รับแท็บ 📌 งานค้างของส่วนงาน (/dept-dashboard เดิม · 23/09) — piggyback สิทธิ์เดิม
     คนที่มีสิทธิ์แค่ page:/dept-dashboard ยังเข้า /obeya ได้ (เห็นเฉพาะแท็บ 📌 · Obeya.jsx กรองแท็บด้วย hasPermission) */
  if (path === '/obeya') {
    return hasPermission('page:/obeya', role) || hasPermission('page:/dept-dashboard', role);
  }
  /* 👥 ฐานข้อมูลพนักงานรับแท็บ ➕ เพิ่มพนักงาน (หน้า /register เดิม · 13/11 · คำสั่ง user)
     piggyback สิทธิ์หน้าเดิม — คนที่มีแค่ `page:/register` ยังเข้า /operator ได้ (เห็นเฉพาะแท็บ ➕
     · operator.jsx กรองแท็บด้วย hasPermission ซ้ำอีกชั้น) ⇒ ไม่ต้อง seed อะไรใหม่ ไม่มีใครหลุดสิทธิ์
     (ตรวจทะเบียนจริง 13/11: ทุก role ที่มี page:/register มี page:/operator อยู่แล้ว) */
  if (path === '/operator') {
    return hasPermission('page:/operator', role) || hasPermission('page:/register', role);
  }
  /* 🧰 ศูนย์ทะเบียนอุปกรณ์ = ศูนย์รวมแท็บทะเบียนของช่าง (เครื่อง/แม่พิมพ์/JIG/อะไหล่)
     piggyback สิทธิ์หน้าเดิมทั้งหมด — ไม่ต้อง seed page:/equipment
     แท็บใน EquipmentHub.jsx โผล่ตามสิทธิ์ย่อย ⇒ คนที่เข้าฐานข้อมูลเครื่องจักรไม่ได้
     ก็ยังไม่เห็นแท็บนั้นเหมือนเดิม (ไม่มีข้อมูลใหม่หลุดให้ใคร) */
  /* 🧭 ESM Overview (11/12) = หน้าหลักนำเสนอที่ฝัง /live-benefits + /group-overview เป็นแท็บ
     piggyback สิทธิ์ 2 หน้าเดิม — ไม่ต้อง seed page:/esm-overview · แท็บ ② ③ ใน EsmOverview.jsx กรองตามสิทธิ์หน้าเดิมซ้ำ
     (ใครเคยเข้าหน้าใดหน้าหนึ่งได้ ก็ยังเข้าได้ · ไม่มีใครได้ข้อมูลเพิ่ม: แท็บ ① ④ เป็นเนื้อหานำเสนอ + ผังชุดเดียวกับ /factory-map) */
  if (path === '/esm-overview') {
    return hasPermission('page:/esm-overview', role)
        || hasPermission('page:/live-benefits', role)
        || hasPermission('page:/group-overview', role);
  }
  if (path === '/equipment') {
    return hasPermission('page:/equipment', role)
        || hasPermission('page:/machine-database', role)
        || hasPermission('page:/die-registry', role)
        || hasPermission('page:/fixture', role)
        || hasPermission('page:/mtn-repair', role);
  }
  /* 📷 /scan = ปลายทางของ QR ที่ติดเครื่อง — เป็น "ทางแยก" ล้วน ไม่มีข้อมูลของตัวเอง
     (โชว์เลข/ชื่อ/ไลน์ของเครื่อง แล้วลิงก์ไปหน้าที่ผู้ใช้มีสิทธิ์อยู่แล้ว · ปุ่มกรองด้วย canAccessPage ซ้ำอีกชั้น)
     ⇒ piggyback สิทธิ์ปลายทาง ไม่ต้อง seed `page:/scan` — ไม่งั้นคนส่อง QR จะเจอ "ไม่มีสิทธิ์"
        ทั้งที่กดเข้าหน้าปลายทางตรงๆ ได้อยู่แล้ว */
  if (path === '/scan') {
    return hasPermission('page:/scan', role)
        || hasPermission('page:/pm-check', role)
        || hasPermission('page:/mtn-repair', role)
        || hasPermission('page:/pm-setup', role)
        || hasPermission('page:/order-trace', role)
        || hasPermission('page:/qa', role);   // 2026-10-19 สแกนคัมบัง/MAT → ใบตรวจ QA
  }
  /* 🔁 ตั้งค่าจอวนหน้า — แอดมินหน่วยงาน (bucket dept_admin) ตั้งจอของส่วนงานตัวเองได้ (14/10 · คำสั่ง user)
     bucket แจกได้แค่ action ห้ามแจก page:* ⇒ piggyback คีย์ action แทนการแจก page:/display-rotation ให้ทุก role
     ขอบเขตว่าตั้งจอไหนได้ = canManageDisplay() + RLS fn_can_manage_display() */
  /* 👷 /people-board = ครึ่งหนึ่งของ /dashboard เดิม (แยกจอ 19/10) — ข้อมูลชุดเดียวกัน ⇒ piggyback page:/dashboard
     ไม่ต้อง seed คีย์ใหม่ (ใครเคยเห็นการ์ดคนบน /dashboard ก็ยังเห็นเหมือนเดิม) */
  if (path === '/people-board') {
    return hasPermission('page:/people-board', role) || hasPermission('page:/dashboard', role);
  }
  /* 🧩 ออกแบบใบงาน (e-Workflow · 13/11) — Key User = bucket dept_admin แจกได้แค่ action ห้ามแจก page:*
     ⇒ piggyback คีย์ action `wf:design` (pattern เดียวกับ /display-rotation) · ปุ่มแก้ในหน้าคุมด้วยคีย์เดียวกัน
     · ขอบเขต "ใบของส่วนงานไหน" ตัดสินฝั่ง DB (`wf_can_own`) */
  if (path === '/workflow-designer') {
    /* 08/12 แท็บ "ออกแบบแดชบอร์ด" ย้ายมาหน้านี้ ⇒ คนถือ wf:dash_design ต้องเข้าได้ (ไม่มีใครเสียทางสร้าง/จัดหน้าแดชบอร์ด) */
    return hasPermission('page:/workflow-designer', role) || hasPermission('wf:design', role) || hasPermission('wf:publish', role) || hasPermission('wf:dash_design', role);
  }
  /* 🔀 07/12 เคยรวมออกแบบใบงานเป็นแท็บใน /workflows ⇒ คนออกแบบใบงานได้สิทธิ์เข้า /workflows ด้วย — 08/12 แยกกลับแล้ว
     คงไว้ (ไม่ถอดทางเข้าใคร) · ห้ามใช้ canAccessPage('/workflow-designer') ตรงนี้ (จะลาก wf:dash_design มาขยายสิทธิ์ /workflows เงียบๆ) */
  if (path === '/workflows') {
    return hasPermission('page:/workflows', role) || hasPermission('page:/workflow-designer', role) || hasPermission('wf:design', role) || hasPermission('wf:publish', role);
  }
  /* 📦 Stock Management (16/11 · คำสั่ง user "รวมสต๊อกในไลน์กับ Monitoring แผน-สต๊อกเป็นหน้าเดียว")
     piggyback สิทธิ์ 2 หน้าเดิม — ไม่ seed คีย์ใหม่ ไม่มีใครได้/เสียสิทธิ์ (ทะเบียน 16/11: warehouse_delivery มีแค่ Monitoring ·
     document_control มีแค่สต๊อก) · แท็บใน LineStock.jsx กรองด้วย hasPermission ซ้ำอีกชั้น */
  /* 🏬 27/12 Store เหลือเมนูเดียว = รวมคนที่เคยเข้า Store Dashboard (`/heijunka` · `/store-monitor`) ด้วย
     แท็บ/หน้าย่อยกรองตามสิทธิ์หน้าเดิมทีละอัน (`LINE_STOCK_TABS` · `STORE_SUBS`) ⇒ ไม่มีใครเห็นมากกว่าเดิม · ไม่ต้อง seed */
  /* เมนูสโตร์เดิม = ทางเข้าหน้าเดียวกัน ⇒ ลิงก์เก่าในแจ้งเตือน/จอวนหน้า/บอท ต้องยังกดได้ (ไม่มีสิทธิ์ = กระดิ่งไม่พาไป) */
  if (path === '/store-dashboard') return hasAnyPermission(['page:/heijunka', 'page:/store-monitor'], role);
  if (['/store-raw', '/store-semi', '/store-purchase', '/store-edp'].includes(path)) return hasPermission('page:/line-stock', role);
  if (path === '/line-stock') {
    return hasAnyPermission(['page:/line-stock', 'page:/monitoring', 'page:/heijunka', 'page:/store-monitor'], role);
  }
  /* บอร์ด FG ของ Monitoring ย้ายมาเป็นแท็บของหน้านี้ (27/12) — แท็บอื่นยังใช้สิทธิ์หน้าเดิม */
  if (path === '/customer-demand') {
    return hasAnyPermission(['page:/customer-demand', 'page:/monitoring'], role);
  }
  /* 🤖 หัวหน้าช่าง (21/12) — เข้าหน้าได้ด้วยคีย์ action (มีผลเฉพาะบัญชีที่สังกัดหน่วยช่าง) · แท็บ/ทะเบียนที่เห็นกรองในหน้า */
  if (path === '/ai-assist') {
    return hasPermission('page:/ai-assist', role) || mtnHeadAi(role);
  }
  if (path === '/display-rotation') {
    return hasPermission('page:/display-rotation', role) || hasPermission('display_rotation:manage', role);
  }
  return hasPermission(`page:${path}`, role);
}

/**
 * สิทธิ์ระดับ action (Phase 0 — docs/PERMISSIONS-DESIGN.md)
 * key ในตาราง = `${resource}:${action}` เช่น 'products:create', 'four_m:approve_qa'
 * ใน component แนะนำใช้ hook usePerms() (src/utils/usePerms.js) แทนการเรียกตรง
 */
export function can(resource, action, role) {
  return hasPermission(`${resource}:${action}`, role);
}

/**
 * เช็คว่า permission key นี้ถูก seed ในระบบแล้วหรือยัง (มีอย่างน้อย 1 role ในตาราง)
 * ใช้เพื่อทำ feature ใหม่แบบ backward-compatible: ถ้ายังไม่ seed → ยังไม่เปิดใช้ (fallback ของเดิม)
 */
/**
 * role นี้ "ได้รับสิทธิ์นี้จริง" ในทะเบียน /permissions ไหม — **ไม่นับทางลัด admin**
 * (05/12 · user "ผมเป็น admin ผมคือผู้พัฒนา") ใช้ตอบคำถาม "งานนี้รอตำแหน่งเราไหม" (คิวงานของฉัน)
 * ไม่ใช่ "กดปุ่มได้ไหม" — กดได้ยังใช้ `can()`/`canSeeded()` ตามเดิม · admin ที่ถูกติ๊กให้ใน /permissions = ได้
 */
export function grantedToRole(resource, action, role) {
  const key = `${resource}:${action}`;
  if (!cache) return false;
  if (cache.get(`${role}:${key}`) === true) return true;
  return !!(_deptAdmin && cache.get(`dept_admin:${key}`) === true);
}

export function isActionSeeded(resource, action) {
  if (!cache) return false;
  const suffix = `:${resource}:${action}`;   // cache key = `${role}:${resource}:${action}`
  for (const k of cache.keys()) if (k.endsWith(suffix)) return true;
  return false;
}

/**
 * สิทธิ์ของ **ฟีเจอร์ใหม่** ที่เพิ่ง seed คีย์ลงทะเบียน — deploy-safe (2026-09-30)
 *   • ยังไม่ seed (โค้ดขึ้นก่อน migration) → ปิดไว้ก่อน = โหมดดูอย่างเดียว **จอไม่พัง**
 *   • seed แล้ว → ใช้สิทธิ์จาก /permissions ตามปกติ
 *   • admin ผ่านเสมอ — แบบแผนเดียวกับ `canDelete` ด้านล่าง (ไม่งั้น admin จะถูกล็อกออก
 *     ระหว่างที่ cache สิทธิ์ยังโหลดไม่เสร็จ ซึ่งดูเหมือนระบบพัง)
 * ⚠️ ใช้กับ "ฟีเจอร์ที่คีย์อาจยังไม่มีในทะเบียน" เท่านั้น — คีย์ที่ seed มานานแล้วใช้ `can()` ตรงๆ
 */
export function canSeeded(resource, action, role) {
  if (!permModuleOn(`${resource}:${action}`)) return false;   // 🧩 E3 · ก่อน admin เหมือน hasPermission
  if (role === 'admin') return true;
  if (appointedFor(appoint(), `${resource}:${action}`)) return true;
  return isActionSeeded(resource, action) && can(resource, action, role);
}

/* 🤖 ผู้ช่วย AI มี 2 ระดับ (21/12 · คำสั่ง user "เปิดให้หัวหน้าช่าง" แบบเฉพาะหัวหน้า) · 📄 docs/modules/ai-assist.md §สิทธิ์
   · เต็ม `ai:assist` = ทุกอย่าง (admin) · จำกัด `ai:assist_mtn` = หัวหน้าช่าง ไม่รวมคำแปล EN + ประเภท Downtime */
function mtnHeadAi(role) {
  return _mtnHome && !_sharedAccount && canSeeded('ai', 'assist_mtn', role);
}
export function canAiFull(role) { return canSeeded('ai', 'assist', role); }
export function canAiAssist(role) { return canAiFull(role) || mtnHeadAi(role); }

/**
 * สิทธิ์ "ลบ" แบบแยก — deploy-safe:
 *   • ถ้า `${resource}:delete` ถูก seed แล้ว → ใช้สิทธิ์ลบแยก (Admin ปรับรายบุคคลได้)
 *   • ถ้ายังไม่ seed (ก่อน apply migration) → fallback สิทธิ์เดิมที่เคยคุมการลบ (พฤติกรรมไม่เปลี่ยน)
 * เมื่อ seed ด้วยค่าเท่ากับผู้ถือสิทธิ์เดิม ผลลัพธ์เหมือนเดิมเป๊ะ แต่หลังจากนั้น Admin ปิดเฉพาะ role ได้
 */
export function canDelete(resource, fallbackAction, role) {
  /* 🖥️🔴 บัญชีกลางห้ามลบ — ต้องอยู่**ก่อน**ด่าน admin (บัญชี `ADMIN` ก็เป็นบัญชีกลาง
     ⇒ ย้ายบรรทัดนี้ลงไปใต้ admin = บัญชีกลางที่ถือ role admin ลบได้เหมือนเดิม = ด่านเสียเปล่า) */
  if (_sharedAccount) return false;
  if (!permModuleOn(`${resource}:delete`)) return false;   // 🧩 E3 · ก่อน admin เหมือน hasPermission
  if (role === 'admin') return true;
  return isActionSeeded(resource, 'delete')
    ? can(resource, 'delete', role)
    : can(resource, fallbackAction, role);
}

