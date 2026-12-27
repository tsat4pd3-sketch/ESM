/* ══ ♻️ 5S — ป้าย/ค่าคงที่ (ยกจากระบบ Core 27/11 · ไฟล์ข้อมูลล้วน — แปล tr() ตอนวาดเท่านั้น) ══ */

export const ACT_CODE = 'act02';
export const PERM = ['act_5s', 'manage'];        // has_perm('act_5s:manage') ฝั่ง RLS ชุดเดียวกัน

export const AREA_TYPES = [
  { value: 'factory', label: 'โรงงาน' },
  { value: 'office',  label: 'สำนักงาน' },
];

export const ROLES = [
  { value: 'admin',    label: 'ผู้ประสานงาน' },
  { value: 'chairman', label: 'ประธาน' },
  { value: 'vice',     label: 'รองประธาน' },
  { value: 'advisor',  label: 'ที่ปรึกษา' },
  { value: 'standard', label: 'ทีมมาตรฐาน' },
  { value: 'academic', label: 'ทีมวิชาการ' },
  { value: 'auditor',  label: 'ทีมตรวจ' },
  { value: 'audit_lead',   label: 'หัวหน้าทีมตรวจ' },
  { value: 'audit_deputy', label: 'รองหัวหน้าทีมตรวจ' },
  { value: 'pr',       label: 'ประชาสัมพันธ์' },
  { value: 'owner',    label: 'ผู้รับผิดชอบพื้นที่' },
];

export const UNITS = [
  { value: 'standard', label: 'ทีมมาตรฐาน' },
  { value: 'academic', label: 'ทีมวิชาการ' },
  { value: 'pr',       label: 'ประชาสัมพันธ์' },
  { value: 'audit',    label: 'ทีมตรวจ' },
];

export const STATUS = [
  { value: 'Active',   label: 'ใช้งาน' },
  { value: 'Inactive', label: 'ปิด' },
];

export const S_GROUPS = ['1S', '2S', '3S', '4S', '5S'];
export const S_GROUP_LABEL = { '1S': 'สะสาง', '2S': 'สะดวก', '3S': 'สะอาด', '4S': 'สร้างมาตรฐาน', '5S': 'สร้างวินัย' };
export const AUDIT_TEAMS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
/* 05/12 รอบ 2: หัวหน้า/รองหัวหน้าทีมตรวจ A–I = ผู้ตรวจของทีมนั้นด้วย + วางแผนตรวจของทีมตัวเอง (policy `act02_audit_plan_team_write`) */
export const AUDITOR_ROLES = ['auditor', 'audit_lead', 'audit_deputy'];
export const isAuditorRole = (role) => AUDITOR_ROLES.includes(role);

/* Detail Bar ของแต่ละส่วน (Sub Bar ?tab=) — Setting รอบ 1 · Dashboard รอบ 2 (27/11) · Edit Data รอบถัดไป */
export const DASH_SECTIONS = [
  { key: 'strategy', label: 'กลยุทธ์' },
  { key: 'summary',  label: 'ภาพรวม' },
  { key: 'follow',   label: 'สถานะติดตาม' },   // 05/12 รอบตรวจ · Issue · ปัญหามาตรฐาน · อบรม (`follow5s.jsx`)
  { key: 'ranking',  label: 'อันดับ' },
  { key: 'auditor',  label: 'ผู้ตรวจ' },
  { key: 'schedule', label: 'แผนงาน' },
  { key: 'team',     label: 'ทีม' },
];
/* 28/11 (คำสั่ง user "เกณฑ์ผ่าน เปลี่ยนเป็น กลยุทธ์"): กลยุทธ์ = อัปโหลด PDF 16:9 ≤ 5 หน้า (ของกลาง useStrategySetting) · อยู่หน้าแรกแบบ Dashboard
   · 27/12 เกณฑ์ผ่านรายปี (act02_setting pass_self/pass_committee) กลับมาแก้ได้ที่ Setting › ตั้งค่ารายปี แถวเดียวกับไฟล์กลยุทธ์ */
/* 05/12 Edit Data: ตรวจประเมิน Self | Committee (ใบตรวจแยกประเภท) · Issue (ติดตามแก้ไข) · แจ้งปัญหามาตรฐาน (ทีมมาตรฐาน) · อบรมพนักงานใหม่ (ทีมวิชาการ) */
export const EDIT_SECTIONS = [
  { key: 'self',      label: 'ตรวจประเมิน: Self' },
  { key: 'committee', label: 'ตรวจประเมิน: Committee' },
  { key: 'issue',     label: 'Issue' },
  { key: 'std',       label: 'แจ้งปัญหามาตรฐาน' },
  { key: 'training',  label: 'อบรมพนักงานใหม่' },
];
export const AUDIT_SEC_TYPE = { self: 'SELF', committee: 'COMMITTEE' };
export const SETTING_SECTIONS = [
  { key: 'strategy',  label: 'ตั้งค่ารายปี' },   // 27/12 กลยุทธ์ + เกณฑ์ผ่านของปี (`useYear5s.jsx`)
  { key: 'area',      label: 'พื้นที่' },
  { key: 'checklist', label: 'หัวข้อตรวจ' },
  { key: 'plan',      label: 'แผนตรวจ' },
  { key: 'task',      label: 'แผนงาน' },     // 28/11 แผนงานกิจกรรม (act_task · Gantt ที่ Dashboard) — คนละอันกับแผนตรวจ
  { key: 'team',      label: 'ทีม' },
];

export const labelOf = (list, v) => list.find(x => x.value === v)?.label ?? v ?? '';

/* team_key = act02|ปี|รหัส|บทบาท|ทีม|พื้นที่ (ไม่ซ้ำ — คนเดียวกันมีได้หลายบทบาท) */
export const teamKey = (r) => ['act02', r.year, r.employee_code, r.role, r.team || '-', r.act_area || '-'].join('|');

/* หน่วยงานย่อยตามบทบาท (กติกาเดิมของ Core) · ประธาน/รอง/ผู้ดูแล เลือกเอง */
export const unitOfRole = (role, picked) =>
  ['standard', 'academic', 'pr'].includes(role) ? role : [...AUDITOR_ROLES, 'owner'].includes(role) ? 'audit' : (picked || null);

/* 👥 โครงทีม 5ส (29/11 คำสั่ง user): ส่วน 1 คณะกรรมการ (unit ว่าง) = ประธาน · รองประธาน · ผู้ประสานงาน · ที่ปรึกษา
   ส่วน 2 ทีมย่อย 4 ทีม = หัวหน้าทีม (chairman) · รองหัวหน้าทีม (vice) · สมาชิก (บทบาทประจำทีม)
   — ทีมตรวจประเมิน แบ่งสมาชิก 2 กลุ่ม: สมาชิกตรวจประเมิน (auditor · กลุ่ม A–I) + สมาชิกรับผิดชอบพื้นที่ (owner) */
export const TEAM_UNITS = [
  { value: '',         label: 'คณะกรรมการ' },
  { value: 'standard', label: 'ทีมมาตรฐาน' },
  { value: 'academic', label: 'ทีมวิชาการ' },
  { value: 'pr',       label: 'ทีมประชาสัมพันธ์' },
  { value: 'audit',    label: 'ทีมตรวจประเมิน' },
];
const MEMBER_ROLE = { standard: 'standard', academic: 'academic', pr: 'pr' };
/** ตัวเลือกบทบาทตามทีมที่เลือก */
export const rolesForUnit = (unit) => (!unit
  ? [{ value: 'chairman', label: 'ประธาน' }, { value: 'vice', label: 'รองประธาน' }, { value: 'admin', label: 'ผู้ประสานงาน' }, { value: 'advisor', label: 'ที่ปรึกษา' }]
  : [{ value: 'chairman', label: 'หัวหน้าทีม' }, { value: 'vice', label: 'รองหัวหน้าทีม' },
    ...(unit === 'audit'
      ? [{ value: 'auditor', label: 'สมาชิกตรวจประเมิน' }, { value: 'audit_lead', label: 'หัวหน้าทีมตรวจ (A–I)' }, { value: 'audit_deputy', label: 'รองหัวหน้าทีมตรวจ (A–I)' },
        { value: 'owner', label: 'สมาชิกรับผิดชอบพื้นที่' }]
      : [{ value: MEMBER_ROLE[unit] || 'standard', label: 'สมาชิก' }])]);
/** ป้ายบทบาทในตาราง (ตามทีม) */
export const roleLabel5 = (role, unit) => rolesForUnit(unit || '').find(r => r.value === role)?.label
  || ROLES.find(r => r.value === role)?.label || role;
