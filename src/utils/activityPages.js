/* ══ 🎯 หมวด "กิจกรรม" — ทะเบียนหน้ากิจกรรม (2026-11-25 · คำสั่ง user) ══════════════════════════════
   9 กิจกรรม × โครงเดียวกัน 3 ส่วน (Dashboard · Edit Data · Setting) — หน้าเดียว `src/pages/Activity.jsx` วาดทุกตัว
   · โครง UI ตามภาพของ user: ① Main Bar ② Sub Bar (กิจกรรม + 3 ส่วนเป็นข้อย่อย) ④ Header (ชื่อ + breadcrumb)
     → Detail Bar (แถวเดียว ◀ ▶) + Tool Bar (ค้นหา · เพิ่ม · แก้ไข · ลบ ตำแหน่งตายตัว) → ③ Card Dashboard
     · เลื่อน Card Dashboard แล้ว Header + Detail Bar + Tool Bar ค้างบนจอทั้งก้อน (`FULL_STICKY_GROUPS` ใน App.jsx)
   · 🔴 **ยังไม่มีฐานข้อมูล** (user 25/11 "ยังไม่เพิ่มฐานข้อมูล") — Detail Bar = ตัวอย่าง XXX·YYY·ZZZ ·
     ปุ่ม Tool Bar กดได้แต่ขึ้นข้อความว่ายังไม่เชื่อมฐานข้อมูล · การ์ดเขียนบนจอว่ายังไม่มีข้อมูล (ห้ามโชว์ 0)
   · ไฟล์นี้ข้อมูลล้วน (App.jsx/navSubTabs.js import ตอนโหลดแอป)                                        */

export const ACTIVITY_GROUP = 'กิจกรรม';

/* `code` = รหัสในตาราง `act_activity` (act01–act09 · คีย์ของ act_strategy ฯลฯ · 28/11)
   path ต้องตรงกับ `to:` ใน NAV_ITEMS (App.jsx) + PAGE_GROUPS (/permissions) — มีด่าน activityPages.test.mjs */
export const ACTIVITIES = [
  { key: '100p',     path: '/activity-100p',     code: 'act01', label: '100P' },
  { key: '5s',       path: '/activity-5s',       code: 'act02', label: '5S' },
  { key: 'smart',    path: '/activity-smart',    code: 'act03', label: 'Smart Factory' },
  { key: 'kaizen',   path: '/activity-kaizen',   code: 'act05', label: 'Kaizen' },   // คนละหน้ากับ /improvements เดิม (user เลือก 25/11 "หน้าใหม่ว่างแบบเดียวกัน")
  { key: 'qcc',      path: '/activity-qcc',      code: 'act06', label: 'QCC' },
  { key: 'lean',     path: '/activity-lean',     code: 'act07', label: 'Lean', audit: true },
  { key: 'cfo',      path: '/activity-cfo',      code: 'act08', label: 'CFO' },
  { key: 'cfp',      path: '/activity-cfp',      code: 'act09', label: 'CFP' },
  { key: 'safety',   path: '/activity-safety',   code: 'act11', label: 'Safety', audit: true },   // 26/12
  { key: 'energy',   path: '/activity-energy',   code: 'act10', label: 'Energy' },   // 29/11 คำสั่ง user "กิจกรรมสร้างเพิ่ม Energy" (คนละหน้ากับ /energy พลังงานไฟฟ้าของ MTN)
];

/* 3 ส่วนของทุกกิจกรรม = ข้อย่อยใน Sub Bar (`?tab=`) — แท็บแรก = ค่าตั้งต้น */
export const ACTIVITY_TABS = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'edit',      label: 'Edit Data' },
  { key: 'setting',   label: 'Setting' },
];

/* Detail Bar ของแต่ละส่วน (28/11 คำสั่ง user "กิจกรรมหน้าอื่นๆ จะมี 2 หน้าก่อน กลยุทธ์ ภาพรวม")
   Dashboard = กลยุทธ์ (PDF e-book) · ภาพรวม · Setting = กลยุทธ์ (อัปโหลด PDF) · Edit Data = ตัวอย่างวางโครงเดิม */
export const ACTIVITY_DASH_SECTIONS = [
  { key: 'strategy', label: 'กลยุทธ์' },
  { key: 'summary',  label: 'ภาพรวม' },
  { key: 'plan',     label: 'แผนงาน' },     // 28/11 Gantt (ตาราง act_task · ของกลาง PlanGantt)
  { key: 'team',     label: 'ทีม' },        // 29/11 ผังทีม (ตาราง act_team · ของกลาง TeamOrgChart)
];
export const ACTIVITY_SETTING_SECTIONS = [
  { key: 'strategy', label: 'กลยุทธ์' },
  { key: 'plan',     label: 'แผนงาน' },     // 28/11 เพิ่ม/แก้/ลบแผนงาน (ของกลาง usePlanSetting)
  { key: 'team',     label: 'ทีม' },        // 29/11 เพิ่ม/แก้/ลบทีม (ของกลาง useTeamSetting)
];

/* Edit Data — ตัวอย่างวางโครง (user เลือก 25/11) · เปลี่ยนเป็นรายการจริงตอนทำฐานข้อมูล */
export const ACTIVITY_SAMPLE_SECTIONS = [
  { key: 'xxx', label: 'XXX' },
  { key: 'yyy', label: 'YYY' },
  { key: 'zzz', label: 'ZZZ' },
];

/* ✅ ตรวจประเมินตามพื้นที่ (26/12 · คำสั่ง user "ตารางกลางใช้ร่วม แต่ไปแสดงบนกิจกรรมนั้นๆ ไม่ใช่ไปรวม")
   กิจกรรมที่ `audit: true` = ใบตรวจอยู่ในหน้าของตัวเอง (ตาราง chk_* ชุดเดียวกัน กรองด้วยรหัสกิจกรรม) — เปิดให้กิจกรรมอื่น = เติมธงนี้
   Dashboard › ภาพรวม = ผลตรวจ · Edit Data = ใบตรวจ + Issue (แทนตัวอย่าง XXX) · Setting › แบบตรวจ · `audit` = ส่วนที่ `activityAudit/AuditSection.jsx` วาด */
const AUDIT_SECTIONS = {
  dashboard: [...ACTIVITY_DASH_SECTIONS.map(s => (s.key === 'summary' ? { ...s, audit: 'result' } : s)), { key: 'people', label: 'คนกับกิจกรรม', audit: 'people' }],
  edit: [{ key: 'check', label: 'ตรวจตามพื้นที่', audit: 'check' }, { key: 'issue', label: 'Issue', audit: 'issue' }],
  setting: [...ACTIVITY_SETTING_SECTIONS.map(s => (s.key === 'strategy' ? { ...s, label: 'ตั้งค่ารายปี' } : s)), { key: 'form', label: 'แบบตรวจ', audit: 'form' }],   // กลยุทธ์ + เกณฑ์ของปี = แถวเดียว · สัปดาห์ที่ตรวจอยู่ในแบบตรวจ
};
const PLAIN_SECTIONS = { dashboard: ACTIVITY_DASH_SECTIONS, edit: ACTIVITY_SAMPLE_SECTIONS, setting: ACTIVITY_SETTING_SECTIONS };
/** หัวข้อใน Detail Bar ของกิจกรรม × ส่วน (หน้ากิจกรรมของกลาง) */
export const activitySections = (act, tab) => (act?.audit ? AUDIT_SECTIONS : PLAIN_SECTIONS)[tab] || ACTIVITY_SAMPLE_SECTIONS;

export const activityByPath = (path) => ACTIVITIES.find(a => a.path === path) || null;

/* 🧰 Lean (act07) มีเมนูย่อยที่ 4 = VSM (10/12 · คำสั่ง user "ย้ายหน้า VSM เข้าไปอยู่ใน activity lean ·
   สร้างเครื่องมือ lean tools ใน sub menu ของ vsm") — หน้า `src/pages/activityLean/ActivityLean.jsx`
   · `perm` รายแท็บ: 3 ส่วนเดิม = สิทธิ์หน้า Lean · VSM = สิทธิ์หน้า /vsm เดิม (piggyback ใน `canAccessPage` ไม่ seed คีย์ใหม่)
   · Detail Bar ของ VSM (`?sec=`) = เอกสาร VSM · สายธารสด (หน้า VSM เดิมทั้งดุ้น) + เครื่องมือ Lean จาก LEANTOOLS.xlsm
     (สูตร `src/lib/leanTools.js` · งานศึกษาเก็บ `lean_studies` MAIN · 📄 `docs/modules/lean-tools.md`) */
export const LEAN_PATH = '/activity-lean';
export const LEAN_TABS = [
  ...ACTIVITY_TABS.map(t => ({ ...t, perm: 'page:/activity-lean' })),
  { key: 'vsm', label: 'VSM', perm: 'page:/vsm' },
];
/* 🦺 Safety (act11) — กิจกรรมย่อยอยู่ในหน้าเดียว (26/12 · คำสั่ง user "KYT คือหนึ่งในกิจกรรม Safety" · "มันจะมีกิจกรรมอื่นๆ ใน Safety อีก")
   3 ส่วนแรก = Safety เอง (ตรวจตามพื้นที่ + ทีม/แผนงาน/กลยุทธ์ชุดเดียว) · ต่อท้าย = กิจกรรมย่อยละ 1 เมนู
   ➕ เพิ่มกิจกรรมย่อย = 1 แถวใน SAFETY_SUBS + 1 บรรทัดใน `BODY` ของ `pages/activitySafety/ActivitySafety.jsx` + คีย์สิทธิ์ใน PAGE_GROUPS
   · `perm` = สิทธิ์ของกิจกรรมย่อยเอง (คนที่มีแค่ KYT เข้า Safety ได้ เห็นเฉพาะ KYT) · `from` = ลิงก์หน้าเดิม เด้งมาที่นี่ */
export const SAFETY_PATH = '/activity-safety';
export const SAFETY_SUBS = [
  { key: 'kyt', label: 'KYT', perm: 'page:/activity-kyt', from: '/activity-kyt', sections: [
    { key: 'summary', label: 'ภาพรวม' },
    { key: 'works',   label: 'ผลงาน KYT' },
    { key: 'record',  label: 'บันทึก KYT รายเดือน' },
    { key: 'groups',  label: 'ทีม KYT รายแผนก' },
  ] },
];
export const SAFETY_TABS = [
  ...ACTIVITY_TABS.map(t => ({ ...t, perm: 'page:/activity-safety' })),
  ...SAFETY_SUBS.map(({ key, label, perm }) => ({ key, label, perm })),
];
export const LEAN_VSM_SECTIONS = [
  { key: 'doc',      label: 'เอกสาร VSM' },
  { key: 'live',     label: 'สายธารสด' },
  { key: 'takt',     label: 'Demand & Takt' },
  { key: 'study',    label: 'จับเวลา' },
  { key: 'proc',     label: 'ข้อมูล Process' },
  { key: 'balance',  label: 'Line Balance' },
  { key: 'yamazumi', label: 'Yamazumi' },
  { key: 'detail',   label: 'เจาะ Process' },
  { key: 'stdwork',  label: 'Standard Work' },
  { key: 'summary',  label: 'สรุป' },
];
