/* ค่าคงที่/ตัวช่วยของหน้า /add-user — ย้ายออกจาก AddUser.jsx (2026-12-10 · แตกไฟล์ ย้ายโค้ดล้วน พฤติกรรมไม่เปลี่ยน) */
import { ROLE_OPTIONS, groupRolesByAxis } from '../../utils/roleMeta';
import { tr } from '../../utils/i18n';
import { positionOptions } from '../../utils/positions';
import { normSearch } from '../../components/SearchSelect';   // ตัว normalize คำค้นกลาง (ทนการสะกดไทย)

/* ทีมช่างซ่อม (profiles.mtn_teams) — เดิมมีหน้าที่เดียวคือ "แยกคิวใบแจ้งซ่อม MO ให้ถูกทีม"
   🔴 ตั้งแต่ 2026-10-04 ช่องนี้ยังเป็นตัวบอก **"อยู่ฝั่งช่าง หรือ ฝั่งผู้แจ้ง"** ของด่านล็อกช่องเซ็น
      ขั้น 6/7/8 ด้วย (`actorSideOf()` ใน `utils/mtnStepPerm.js`)

   ⚠️ เดิมซ่อนช่องนี้จาก `admin`/`manager` ด้วยเหตุผล "เห็นคิวทุกทีมอยู่แล้ว ไม่ต้องผูกทีม" —
      พอมีด่านฝั่ง เหตุผลนั้นใช้ไม่ได้อีก: **ผจก.ช่าง (role=manager) ที่ไม่ได้ผูกทีม จะถูกตีเป็น
      "ฝั่งผู้แจ้ง" ตาม sections แล้วกดช่อง "ผจก.ช่าง อนุมัติ" ไม่ได้ และไม่มีที่ให้แก้ในแอปเลย**
      (ตรวจเจอจริง 05/10: ศักดา กาละศรี role=manager · sections=[PD1] · mtn_teams ว่าง → wrong_side)
   ⇒ เปิดช่องให้ `manager`/`admin` ด้วย · ไม่ติ๊ก = ฝั่งผู้แจ้งตามเดิม (ไม่เปลี่ยนพฤติกรรมของคนที่ไม่ใช่ช่าง)
   ยังซ่อนจาก role หน้างาน (operator ฯลฯ) — คนกลุ่มนั้นไม่มีช่องเซ็นฝั่งช่างให้กดอยู่แล้ว */
export const MTN_TEAM_ROLES = ['mtn', 'engineer', 'leader', 'supervisor', 'manager', 'admin'];

export const isMtnTeamRole = (r) => MTN_TEAM_ROLES.includes(r);

// ชื่อ/สี/คำอธิบายชุดสิทธิ์ อ่านจาก src/utils/roleMeta.js ที่เดียว (ห้ามนิยามซ้ำในหน้า)
// desc = "ลักษณะ/ขอบเขตอำนาจ" ของ role เท่านั้น — ห้ามพิมพ์รายชื่อโมดูล/หน้า
// เพราะหน้าเข้าได้จริงเป็น data-driven จาก role_permissions (แสดงอัตโนมัติผ่าน accessSummaryForRole)
export const ROLES = ROLE_OPTIONS.map(r => ({ ...r, label: `${r.icon} ${r.label} (${r.en})` }));

// จัดกลุ่ม role ตามแกน (ระดับสิทธิ์ / หน่วยงาน / อุปกรณ์) — ทำให้เห็นชัดว่า role ไม่ใช่ "ตำแหน่งงาน"
//   เคสจริงที่เคยสับสน: "ส่วนวิศวกรรม" เป็นหน่วยงาน ไม่ใช่ตำแหน่งวิศวกร (วิศวกรแผนกช่างใช้ role ซ่อมบำรุง)
export const ROLE_GROUPS = groupRolesByAxis(ROLES);

// <optgroup> ของ role — ใช้ซ้ำทุก dropdown ที่เลือก role ในหน้านี้
export const RoleOptGroups = ({ withDesc = false }) => ROLE_GROUPS.map(g => (
  <optgroup key={g.axis} label={tr(g.label)}>
    {g.roles.map(r => <option key={r.value} value={r.value}>{tr(r.label)}{withDesc ? ` — ${r.desc}` : ''}</option>)}
  </optgroup>
));

// sections = ขอบเขต**การมองเห็น** (เลือกได้หลายอัน ทุก role) — ว่าง = เห็นทุกส่วนงาน
/* 🔴🔴 `profiles.section` (เดี่ยว) = **บ้านจริง** — คนละคำถามกับ `sections` (20/10 · คำสั่ง user
   "เหมือนการกรอกข้อมูลมันกลับไปกลับมา")
   เดิมบันทึกเป็น `form.sections[0]` เสมอ ⇒ **ติ๊กช่อง "เห็นข้อมูลของใคร" แล้วบ้านจริงเปลี่ยนตาม**
   วัดจริง 20/10: QC 13 บัญชี ทะเบียนพนักงานว่าสังกัด **QA** แต่ `profiles.section` กลายเป็น **PD3**
   (= พื้นที่ที่เขาไปตรวจ) เพราะติ๊ก PD3 ไว้ในช่องการมองเห็น
   ⇒ บ้านจริงของบัญชีของคน **อ่านจากทะเบียนพนักงานเท่านั้น** (สูตรเดียวกับ App.jsx: `emp.section ?? profile.section`)
     · บัญชีกลาง (ไม่ใช่คน) ไม่มีตัวตนในทะเบียน ⇒ เลือกเองได้ 1 ส่วนงาน (`homeSection`) */
/* 🗑️ ป้ายไทยของคอลัมน์ "ผู้กระทำ" ที่กันลบบัญชี (FK ไป profiles/auth.users แบบ NO ACTION) — edge delete-user
   คืน `${tbl}.${col}` ดิบ · ไม่มีในนี้ = โชว์ชื่อดิบ ห้ามซ่อน (ตารางใหม่ในอนาคตถูกนับเองฝั่ง DB) */
export const REF_LABEL = {
  'daily_production_logs.checked_by':      'ใบเช็คชื่อรายวัน (ผู้ตรวจ)',
  'four_m_logs.created_by':                'ใบ 4M (ผู้สร้าง)',
  'four_m_logs.sv_approved_by':            'ใบ 4M (หัวหน้าอนุมัติ)',
  'shift_schedules.created_by':            'ตารางกะ (ผู้ตั้ง)',
  'shift_overrides.created_by':            'สลับกะรายวัน (ผู้ตั้ง)',
  'operator_special_tasks.assigned_by':    'งานพิเศษพนักงาน (ผู้มอบ)',
  'role_permissions.updated_by':           'ตั้งค่าสิทธิ์ (ผู้แก้)',
  'employees.created_by':                  'ฐานพนักงาน (ผู้เพิ่ม)',
  'skill_level_up_requests.reviewed_by':   'คำขอขึ้นขั้นทักษะ (ผู้พิจารณา)',
  'cqi15_event_logs.reported_by':          'CQI-15 (ผู้รายงาน)',
  'cqi15_event_logs.created_by':           'CQI-15 (ผู้สร้าง)',
  'cqi15_event_approvals.approved_by':     'CQI-15 (ผู้อนุมัติ)',
  'cqi15_check_completions.completed_by':  'CQI-15 รายการตรวจ (ผู้ทำ)',
  'document_controls.updated_by':          'ทะเบียนเอกสาร (ผู้แก้)',
  'document_controls.issued_by':           'ทะเบียนเอกสาร (ผู้ออก)',
  'document_controls.approved_by':         'ทะเบียนเอกสาร (ผู้อนุมัติ)',
  'wip_buffer_points.updated_by':          'จุด WIP เดิม (ผู้แก้)',
};

export const emptyForm = { email: '', password: '', fullName: '', role: 'supervisor', position: '', sections: [], homeSection: '', respCcs: [], allUnits: false, mtnTeams: [], deptAdmin: false, lineId: '', team: '', notifyEmail: '', scopeDepth: 'unit',
  // ⚠️ บัญชีของคน ต้องผูกกับตัวตนใน `employees` — ทีม/ไลน์/ส่วนงาน อ่านจากที่นั่น ห้ามให้ admin กรอกเอง
  //    (เคสจริง: หัวหน้า 2 คนทีมสลับกัน เพราะ admin เดาตอนสร้างบัญชี → เช็คชื่อมองไม่เห็นกะตัวเอง)
  // บัญชีของหน่วยงาน/อุปกรณ์ (maintenance/warehouse1/Display) ไม่มีตัวตนใน employees และไม่ควรมี
  accountKind: 'person', employeeId: '' };

// flag "แอดมินหน่วยงาน" โผล่เฉพาะ role หน่วยงานสนับสนุน (indirect) — ไม่ใช่ admin (ได้ทุกอย่างแล้ว)
// / display (ดูอย่างเดียว) · role ฝ่ายผลิต (supervisor/leader) ก็ให้ตั้งได้ (หัวหน้าส่วน/ไลน์ = แอดมินของหน่วยตัวเอง)
export const DEPT_ADMIN_ELIGIBLE = (r) => r && r !== 'admin' && r !== 'display';

// คำอธิบายกะของแต่ละทีม (ดู CLAUDE.md "Shift Logic") — ทีมอื่นที่ไม่รู้จักแสดงชื่อเฉยๆ
export const TEAM_DESC = {
  A: '(ทำงานสลับกะกับ TEAM B)',
  B: '(ทำงานสลับกะกับ TEAM A)',
  C: '(เข้ากะเช้าตลอด ไม่สลับกะ)',
};

// ตำแหน่งงานจริงในโรงงาน (แสดงตัวตน/รายงาน/ลายเซ็น) — คนละมิติกับ role ซึ่งเป็น "ชุดสิทธิ์ใช้ระบบ"
// master list กลางใช้ร่วมทุกหน้า (src/utils/positions.js) — ห้าม hardcode ซ้ำ · ตำแหน่งใหม่เพิ่มเข้าตาราง positions ผ่านปุ่มในฟอร์ม (2026-09-07)
// ตัวเลือกตำแหน่ง — อ่านสดจาก cache ของ master (loadPositions() เรียกตอน mount) · [{value:key,label:ไทย,level}]
export const posOpts = () => positionOptions();

/* ค้นพนักงาน = ใช้ตัว normalize กลางของ picker (`normSearch` — ทนการสะกดไทย/ช่องว่าง/ขีด)
   ห้ามเขียนตัวเทียบเอง: ที่นี่เคยเทียบตรงๆ แล้วหาชื่อไม่เจอเพราะ ์ ตัวเดียว (23/09) */
export const nzThai = normSearch;

export const labelSt = {
  display: 'block', fontSize: 12, fontWeight: 600,
  color: 'var(--text2)', marginBottom: 6,
  letterSpacing: '0.05em', textTransform: 'uppercase',
};
