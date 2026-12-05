/* ══ 🌍 CFO (act08) — ป้าย/ค่าคงที่ (ยกจากเว็บ TSAT4 Activity "CFO" 29/11 · ไฟล์ข้อมูลล้วน — แปล tr() ตอนวาดเท่านั้น) ══ */

export const ACT_CODE = 'act08';
export const PERM = ['act_cfo', 'manage'];      // has_perm('act_cfo:manage') ฝั่ง RLS ชุดเดียวกัน

/* ทีม CFO (เว็บเดิม act-teams.md): ผู้จัดทำ = admin · ตัวแทนหน่วยงาน = member + หน่วยงาน (1 คนดูแลได้หลายหน่วยงาน) */
export const TEAM_ROLES = [
  { value: 'chairman', label: 'ประธาน' },
  { value: 'vice',     label: 'รองประธาน' },
  { value: 'advisor',  label: 'ที่ปรึกษา' },
  { value: 'admin',    label: 'ผู้จัดทำ' },
  { value: 'member',   label: 'ตัวแทนหน่วยงาน' },
];
export const STATUS = [
  { value: 'Active',   label: 'ใช้งาน' },
  { value: 'Inactive', label: 'ปิด' },
];
/* สูตรปริมาณของกิจกรรม (calc) — ว่าง = กรอกปริมาณเอง */
export const CALCS = [
  { value: '',        label: 'กรอกปริมาณเอง' },
  { value: 'septic',  label: 'บ่อเกรอะ (คน × วัน → kg CH₄)' },
  { value: 'tkm',     label: 'ขนส่ง (ตัน × กม.)' },
  { value: 'km_fuel', label: 'ระยะทาง ÷ กม./ลิตร' },
  { value: 'usage',   label: 'Usage จาก SAP' },
];
export const SCOPES = [
  { value: 1, label: 'Scope 1', tone: 'green' },
  { value: 2, label: 'Scope 2', tone: 'blue' },
  { value: 3, label: 'Scope 3', tone: 'amber' },
];

/* สีของ Scope 1/2/3 บนกราฟ/การ์ด (token เท่านั้น) */
export const SCOPE_COLOR = ['var(--green)', 'var(--blue)', 'var(--amber)'];

/* ค่าตั้งต้น (act08_setting) ที่แก้ได้ในหน้า Setting → ค่าตั้งต้น · ข้อมูลบริษัท (company_*) แก้รอบ Fr-01 */
export const SETTING_KEYS = [
  { key: 'base_year',         label: 'ปีฐาน (ค.ศ.)',                       hint: 'ว่าง = เทียบกับปีก่อนหน้า' },
  { key: 'target_percent',    label: 'เป้าลดจากปีฐาน (%)',                  hint: 'ค่าเดิม 5' },
  { key: 'septic_bod',        label: 'บ่อเกรอะ: BOD (g/คน/วัน)' },
  { key: 'septic_b0',         label: 'บ่อเกรอะ: B0 (kg CH₄/kg BOD)' },
  { key: 'septic_mcf',        label: 'บ่อเกรอะ: MCF' },
  { key: 'septic_i',          label: 'บ่อเกรอะ: I' },
  { key: 's3_w_magnitude',    label: 'Fr-03.2 น้ำหนัก Magnitude (%)' },
  { key: 's3_w_influence',    label: 'Fr-03.2 น้ำหนัก Influence (%)' },
  { key: 's3_w_risk',         label: 'Fr-03.2 น้ำหนัก Risk (%)' },
  { key: 's3_w_opportunity',  label: 'Fr-03.2 น้ำหนัก Opportunity (%)' },
  { key: 's3_pass',           label: 'Fr-03.2 เกณฑ์มีนัยสำคัญ (คะแนน)' },
  { key: 's3_mag_bands',      label: 'Fr-03.2 ช่วง % Magnitude ระดับ 2–5', hint: 'เช่น 10,20,30,40' },
];

/* Detail Bar ของแต่ละส่วน (Sub Bar ?tab=) */
export const DASH_SECTIONS = [
  { key: 'strategy', label: 'กลยุทธ์' },
  { key: 'summary',  label: 'ภาพรวม' },
  { key: 'scope',    label: 'ความครบรายกิจกรรม' },
  { key: 'plan',     label: 'แผนงาน' },
  { key: 'team',     label: 'ทีม' },
];
export const SETTING_SECTIONS = [
  { key: 'strategy', label: 'กลยุทธ์' },
  { key: 'activity', label: 'กิจกรรม' },
  { key: 'meter',    label: 'มิเตอร์ไฟฟ้า' },   // 05/12 ทะเบียนบัญชีผู้ใช้ไฟ (บิลค่าไฟ Scope 2)
  { key: 'config',   label: 'ค่าตั้งต้น' },
  { key: 'plan',     label: 'แผนงาน' },
  { key: 'team',     label: 'ทีม' },     // 30/11 ลำดับท้าย แผนงาน → ทีม ตรงกับ Dashboard (user "เรียงชื่อเมนูหน้าให้ตรงกัน")
];

/* Edit Data (05/12 + บิลค่าไฟ Scope 2) */
export const EDIT_SECTIONS = [
  { key: 'entry', label: 'บันทึกรายเดือน' },
  { key: 'bill',  label: 'บิลค่าไฟ (Scope 2)' },
];
export const PROVIDERS = [
  { value: 'PEA',   label: 'กฟภ. (PEA)' },
  { value: 'MEA',   label: 'กฟน. (MEA)' },
  { value: 'OTHER', label: 'อื่นๆ' },
];

export const labelOf = (list, v) => list.find(x => x.value === v)?.label ?? v ?? '';

/* team_key = act08|ปี|รหัส|บทบาท|หน่วยงาน (ไม่ซ้ำ — ตัวแทนคนเดียวดูแลได้หลายหน่วยงาน) · ตรงกับที่ย้ายจากเว็บเดิม */
export const teamKey = (r) => ['act08', r.year, r.employee_code, r.role, r.department || ''].join('|');
